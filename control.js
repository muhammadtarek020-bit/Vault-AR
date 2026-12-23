// Catalan Vault AR – laptop control app.
// Live link to the Quest page (6-digit code), remote control of placement/rows/checks,
// settings editor, 3D overview of the vault with check status, per-tile deviation heat map,
// results list and exports for Rhino.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VERSION, toV, loadSettings, saveSettings, loadData, tileInfo, heatMesh, heatRGB, heatColor,
  checksJSON, checksCSV, download } from './core.js?v=8';
import { host } from './sync.js?v=6';
import { LIVE_VOICES, LIVE_ACCENTS } from './live.js?v=3';
import { createLaptopVoice, VOICES } from './laptopvoice.js?v=13';
import * as AN from './analysis.js?v=7';
import { icon, initRail, frameView, makeStudio, clayTiles, dimensions, CLAY } from './studio.js?v=13';
import { createCompare, compareStats, compareCSV, drawDots } from './compare.js?v=1';
import { calm } from './fx.js?v=3';
import { createPeople } from './people.js?v=2';
import { openStore, tilePaths, pathsCSV, motionJSON, createReplay } from './motion.js?v=3';
import { createCamera, createBodyRecorder, placeBody, bodyJSON } from './body.js?v=2';
import { createGhost } from './ghost.js?v=1';
const MODELS = { sonnet: { label: 'Sonnet 5.5 – fast (default)' }, haiku: { label: 'Haiku 5.5 – fastest, simpler answers' }, opus: { label: 'Opus 5.5 – deepest, slowest' } };   // same keys as assistant.js

const $ = id => document.getElementById(id);
const data = await loadData();
let settings = loadSettings();
let results = JSON.parse(localStorage.getItem('vaultAR.desk.checks') || '[]');
let hs = null, selected = null, localRow = 1, gotSettings = false;
const fmt = (v, d = 1) => (v >= 0 ? '+' : '') + Number(v).toFixed(d);
const geo = AN.geometry(data);                                   // unrolled surface + arch section
let bodyRec = null;                                              // the camera's side of a recording (body.js)
let replay = null;                                               // the movement recording being shown (motion.js)
let shown = 'accuracy';                                          // what the right strip shows: accuracy | compare

// ---------- link ----------
let code = localStorage.getItem('vaultAR.desk.code');
if (!/^\d{6}$/.test(code || '')) { code = String(Math.floor(100000 + Math.random() * 900000)); localStorage.setItem('vaultAR.desk.code', code); }
$('code').textContent = code.slice(0, 3) + ' ' + code.slice(3);
$('newCode').onclick = () => {
  if (!confirm('Make a new code? The Quest will need the new code to connect.')) return;
  localStorage.removeItem('vaultAR.desk.code'); location.reload();
};
let link = null, lv = null;
function linkStatus(s) {
  const p = $('linkPill');
  const txt = { waiting: 'Waiting for headset', connected: 'Headset connected', reconnecting: 'Reconnecting…',
    'code-in-use': 'Code in use – another window open?', error: 'Link error – retrying' }[s] || s;
  p.textContent = txt; p.className = 'pill ' + (s === 'connected' ? 'on' : s === 'waiting' ? 'warn' : s === 'reconnecting' ? 'warn' : 'bad');
  const tag = $('linkTag'); if (tag) { tag.textContent = s === 'connected' ? 'connected' : s === 'waiting' ? 'waiting' : s; tag.className = 'tag ' + p.className; }
  if (s === 'connected') studio.scan();
  if (s !== 'connected') { hs = null; gotSettings = false; renderState(); }
}
try {
  link = await host(code, {
    onStatus: linkStatus,
    onJoin: c => { c.send({ type: 'hello' }); setTimeout(() => { lv?.announce(); c.send({ type: 'claudeModel', model: localStorage.getItem('vaultAR.desk.model') || 'sonnet' }); try { c.send({ type: 'struct', struct: STRUCT }); } catch (e) { } }, 300); },
    onMessage: m => {
      if (m.type === 'state') { hs = m.state; if (!gotSettings && hs.settings) { settings = { ...settings, ...hs.settings }; saveSettings(settings); fillSettings(); gotSettings = true; setTimeout(() => applyTolerances(false), 0); } if (!hs.recording) bodyRec?.stop(); renderState(); }
      if (m.type === 'recClock') bodyRec?.clock(m.id, m.t);
      if (m.type === 'results') { results = m.results; saveLocal(); if (selected && !results.find(r => r.tile === selected)) selected = null; refreshAll(); }
      if (m.type === 'recPart') recPart(m);
      if (m.type === 'chat') { chat.push(m); renderChat(); }
      if (m.type === 'struct') receiveStruct(m.struct);
      if (m.type === 'open') openFor(String(m.url || ''));
      if (m.type === 'note') { chat.push({ q: String(m.title), a: String(m.text) }); renderChat(); }
      if (m.type === 'note') card(String(m.title), String(m.text), 'Copy', async b => { try { await navigator.clipboard.writeText(String(m.text)); b.textContent = 'Copied'; } catch (e) { b.textContent = 'Select the text and copy it'; } });
      if (m.type === 'tts') lv?.request(m);
      if (m.type === 'ttsCancel') lv?.cancel();
      if (m.type === 'drift') { const d = m.drift; toast(`Drift at mark ${d.mark}: <b>${d.sideMM.toFixed(0)} mm</b> sideways, ${d.upMM >= 0 ? '+' : ''}${d.upMM.toFixed(0)} mm up/down${d.mm > 5 ? ' – <b>the vault has moved: put it back and lock again</b>' : ' – it is holding still'}.`); }
      if (m.type === 'check') { toast(`${m.result.summary}<br><b>${m.result.status === 'OK' ? 'OK – continue' + (m.result.next ? ' with ' + m.result.next : '') : 'Fix: ' + m.result.advice}</b>`); selected = m.result.tile; }
    },
  });
} catch (e) { linkStatus('error'); }
const send = m => link?.send(m);
// ---------- Claude in the headset ----------
const KEYSTORE = 'vaultAR.desk.claudeKey';
lv = createLaptopVoice({ send, onStatus: s => { $('voiceInfo').textContent = 'Natural voice: ' + (s ? s.tts.text : 'off – the headset can only show answers as text'); } });
// keep the laptop screen on while the headset is connected: a sleeping laptop cannot make the voice
let wakeLock = null;
async function keepAwake() { try { if (link?.connected && !wakeLock && document.visibilityState === 'visible') { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.onrelease = () => { wakeLock = null; }; } } catch (e) { } }
setInterval(keepAwake, 5000); document.addEventListener('visibilitychange', keepAwake);
$('voicePick').innerHTML = Object.entries(VOICES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('voicePick').value = lv.voice;
$('voicePick').onchange = () => { lv.setVoice($('voicePick').value); lv.preview('Hello sir. This is how I will sound in the headset.').catch(() => { }); };
$('modelPick').innerHTML = Object.entries(MODELS).map(([k, m]) => `<option value="${k}">${m.label}</option>`).join('');
$('modelPick').value = localStorage.getItem('vaultAR.desk.model') || 'sonnet';
$('modelPick').onchange = () => { localStorage.setItem('vaultAR.desk.model', $('modelPick').value); send({ type: 'claudeModel', model: $('modelPick').value }); };
$('naturalOn').checked = lv.enabled;
$('naturalOn').onchange = () => lv.setEnabled($('naturalOn').checked);
$('voiceTest').onclick = () => { if (!link?.connected) { toast('Connect the headset first.'); return; } send({ type: 'ask', text: 'Say one short friendly sentence to test your voice.' }); };
// live voice: the key and the chosen voice go to the headset, which talks to Google itself
const LIVESTORE = 'vaultAR.desk.geminiKey';
$('livePick').innerHTML = Object.entries(LIVE_VOICES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('livePick').value = localStorage.getItem('vaultAR.desk.liveVoice') || 'Charon';
$('accentPick').innerHTML = Object.entries(LIVE_ACCENTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('accentPick').value = localStorage.getItem('vaultAR.desk.liveAccent') || 'en-GB';
$('accentPick').onchange = () => { localStorage.setItem('vaultAR.desk.liveAccent', $('accentPick').value); send({ type: 'liveKey', accent: $('accentPick').value }); };
$('livePick').onchange = () => { localStorage.setItem('vaultAR.desk.liveVoice', $('livePick').value); send({ type: 'liveKey', voice: $('livePick').value }); };
$('liveKey').value = localStorage.getItem(LIVESTORE) || '';
$('sendLive').onclick = () => {
  const key = $('liveKey').value.trim(); if (!key) { toast('Paste the Google key first.'); return; }
  localStorage.setItem(LIVESTORE, key);
  if (!link?.connected) { toast('Key saved on the laptop. Connect the headset, then press Send again.'); return; }
  send({ type: 'liveKey', key, voice: $('livePick').value, accent: $('accentPick').value }); toast('Key sent to the headset.');
};
$('forgetLive').onclick = () => { localStorage.removeItem(LIVESTORE); $('liveKey').value = ''; send({ type: 'liveKey', key: '' }); toast('Google key removed from the laptop and the connected headset.'); };
// things she opens or writes for you: they stay on the screen until you close them
function card(title, body, button, action) {
  const t = $('toast'); clearTimeout(toastT); t.textContent = '';
  const h = document.createElement('b'), p = document.createElement('div'), row = document.createElement('div'), go = document.createElement('button'), x = document.createElement('button');
  h.textContent = title; p.textContent = body; p.className = 'note'; row.className = 'btns'; go.className = 'primary'; go.textContent = button; x.textContent = 'Close';
  go.onclick = () => action(go); x.onclick = () => { t.style.display = 'none'; };
  row.append(go, x); t.append(h, p, row); t.style.display = 'block';
}
function openFor(url) {
  if (!/^(https?:\/\/|mailto:)/i.test(url || '')) return;
  const w = window.open(url, '_blank'); if (w) w.opener = null;
  send({ type: 'opened', ok: !!w });
  if (!w) card('Open this page?', url, 'Open', () => { window.open(url, '_blank', 'noopener'); $('toast').style.display = 'none'; });
}
let chat = [];
function renderChat() {
  const esc = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  document.getElementById('chatLog').innerHTML = chat.slice(-20).reverse().map(c => `<p style="margin:6px 0"><b>You:</b> ${esc(c.q)}<br><b>Reply:</b> ${esc(c.a)}${c.secs != null ? ` <span style="opacity:.6">(started speaking after ${c.secs} s)</span>` : ''}</p>`).join('');
}
document.getElementById('claudeKey').value = localStorage.getItem(KEYSTORE) || '';
document.getElementById('sendKey').onclick = () => {
  const k = document.getElementById('claudeKey').value.trim();
  if (!k) { toast('Paste the API key first.'); return; }
  localStorage.setItem(KEYSTORE, k);
  if (!link) { toast('Key saved on the laptop. Connect the headset, then press Send again.'); return; }
  send({ type: 'claudeKey', key: k }); toast('Key sent to the headset.');
};
document.getElementById('forgetKey').onclick = () => { send({ type: 'claudeKey', key: '' }); toast('Key removed from the headset.'); };
const askNow = () => { const i = document.getElementById('askText'); if (!i.value.trim()) return; if (!link) { toast('Connect the headset first.'); return; } send({ type: 'ask', text: i.value.trim() }); i.value = ''; };
document.getElementById('askBtn').onclick = askNow;
document.getElementById('askText').onkeydown = e => { if (e.key === 'Enter') askNow(); };
const connected = () => !!link?.connected;

// ---------- 3D view ----------
const view = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
view.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 50);
camera.position.set(2.6, 2.0, 2.2);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.5, -0.6);
const studio = makeStudio(renderer, camera, controls); scene.add(studio.group);
function sprite(text, color, h = 0.07) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = color; g.font = '600 84px Geist, Segoe UI'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 70);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false })); sp.scale.set(h, h, 1); return sp;
}
const marks = studio.marks = new THREE.Group(); scene.add(marks);
for (const [k, p] of Object.entries(data.setoutV)) {
  const s = sprite(k, '#ffffff'); s.position.copy(p).add(new THREE.Vector3(0, 0.06, 0)); marks.add(s);
  const m = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.03, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.copy(p).setY(0.001); marks.add(m);
}
const footMat = new THREE.LineBasicMaterial({ color: 0xffffff });
for (const [a, b] of [['A', 'B'], ['C', 'D']]) marks.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([data.setoutV[a], data.setoutV[b]]), footMat));

const tileMeshes = clayTiles(data);
for (const mesh of tileMeshes.values()) {
  scene.add(mesh);
}
studio.tiles = [...tileMeshes.values()]; studio.dims = dimensions(data); scene.add(studio.dims);
studio.onRow = () => renderState(); studio.pick = name => { if (people.hover) return; select(name); };   // Strength: a click puts the load there
const heatGroup = new THREE.Group(); scene.add(heatGroup);

const scaleKey = () => `<i class="ramp" style="background:linear-gradient(90deg,${[0, settings.okMM, settings.warnMM, settings.warnMM * 2].map(v => `${AN.rgb(heatRGB(v, settings))} ${v / settings.warnMM * 50}%`).join()})"></i>0 to ${settings.warnMM * 2} mm off`;
const exact = () => results.filter(r => r.by !== 'finger');          // finger checks are about 11 mm rough: they would make the AR vault look worse than it is
let vaults = null, hand = null;                                  // the three vaults side by side (compare.js)
let tintTiles = localStorage.getItem('vaultAR.desk.tint') !== '0';
function colorTiles() {
  const row = studio.demo ?? hs?.row ?? localRow;
  const byTile = Object.fromEntries(results.map(r => [r.tile, r]));
  const mapMode = tintTiles && results.length && shown === 'accuracy';
  const comparing = shown === 'compare' && !!vaults; if (vaults) vaults.group.visible = comparing;
  studio.solid = !replay; studio.dims.visible = studio.solid && !comparing; studio.selected = selected; studio.paint(row);
  for (const [name, mesh] of tileMeshes) {
    const r = byTile[name], mat = mesh.material; mesh.visible = !comparing;
    if (mapMode && r) {
      mesh.userData.to.copy(heatColor(r.maxMM, settings)); mat.opacity = 1;
    }
    else if (mapMode) mesh.userData.to.set(CLAY.plain);
    if (mapMode) mesh.userData.uHot.value = 0;
    mesh.userData.uMap.value = mapMode ? 1 : 0; mat.depthWrite = true;
    if (replay) { const there = replay.placed.has(name); mat.opacity = there ? 1 : 0.1; mat.depthWrite = there; mesh.userData.uHot.value = 0; }      // the vault grows as it did on the day
  }
  heatGroup.clear();
  if (!mapMode) for (const r of results) { const m = heatMesh(data, r, settings, 0.003); if (m) { m.material.opacity = r.tile === selected ? 1 : 0.8; heatGroup.add(m); } }
  heatGroup.visible = !comparing;
  const key = (col, t) => `<i style="background:${col}"></i>${t}`;
  $('legend3d').innerHTML = comparing ? `${scaleKey()}${vaults.t < 1 ? key(CLAY.plain, 'Hidden in the photos') : ''}${vaults.times > 1 ? ` · differences drawn ${vaults.times} times bigger` : ''}`
    : mapMode ? scaleKey() + key(CLAY.plain, 'Not checked')
    : key(studio.palette().laid, 'Laid') + key(studio.palette().row, 'Row to lay now') + (studio.building ? '' : key(studio.palette().later, 'Still to lay'));
}

let replayT = 0;
renderer.setAnimationLoop(t => { replay?.tick(Math.min(1, (t - replayT) / 1000)); replayT = t; studio.update(t); drawPeople(t); renderer.render(scene, camera); });
// view buttons
const VIEWS = { home: [[2.6, 2.0, 2.2], [0, 0.5, -0.6]], side: [[0, 0.62, 3.1], [0, 0.6, -0.6]], top: [[0, 3.6, -0.58], [0, 0, -0.6]] };
function setView(k) { const [p, t] = VIEWS[k]; studio.fly(p, t); }
$('viewReset').onclick = () => { setView('home'); studio.whole(); }; $('viewSide').onclick = () => setView('side'); $('viewTop').onclick = () => setView('top');
// people beside the vault: the button works for this picture and for the headset
const people = createPeople(data, { calm }); scene.add(people.group);
let peopleHs = null; const mouse = new THREE.Raycaster(), aim = new THREE.Vector2(9, 9); let press = null, onScene = false;
people.onError = () => { $('viewPeople').classList.remove('on'); toast('The people could not be loaded. Check the internet and try again.'); };
const showPeople = on => { if (on && !people.on) studio.fly([1.4, 1.7, 5.6], [0.05, 0.75, -0.3]); people.show(on); $('viewPeople').classList.toggle('on', on); };
$('viewPeople').onclick = () => { showPeople(!people.on); if (connected()) send({ type: 'people', on: people.on }); };
addEventListener('pointermove', e => { onScene = e.target === renderer.domElement && !e.buttons; aim.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); }, { passive: true });
renderer.domElement.addEventListener('pointerdown', e => { press = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => { if (press && people.hover && Math.hypot(e.clientX - press[0], e.clientY - press[1]) < 6) people.play(people.hover); press = null; });
const drawPeople = t => { mouse.setFromCamera(aim, camera); people.update(t, camera, { ray: onScene ? mouse : null, row: hs?.row ?? localRow, quiet: shown !== 'accuracy' }); if (people.hover) renderer.domElement.style.cursor = 'pointer'; };
$('viewMap').classList.toggle('on', tintTiles);
$('viewMap').onclick = () => { tintTiles = !tintTiles; localStorage.setItem('vaultAR.desk.tint', tintTiles ? '1' : '0'); $('viewMap').classList.toggle('on', tintTiles); colorTiles(); };

// ---------- heat map (2D) ----------
function drawHeat(r) {
  const cv = $('heat'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  const t = data.byName[r.tile], info = tileInfo(t);
  const flipU = info.c[0].z > info.c[1].z;           // left = lower end
  const flipV = info.c[0].y > info.c[3].y;           // bottom = A–C side
  const x0 = 70, y0 = 40, w = W - 110, h = Math.min(H - 130, w * (r.nv - 1) / (r.nu - 1) * 1.6);
  const img = g.createImageData(w, h);
  const val = (i, j) => r.dev[j * r.nu + i];
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    let u = px / (w - 1), v = 1 - py / (h - 1);
    if (flipU) u = 1 - u; if (flipV) v = 1 - v;
    const fi = u * (r.nu - 1), fj = v * (r.nv - 1), i = Math.min(r.nu - 2, Math.floor(fi)), j = Math.min(r.nv - 2, Math.floor(fj));
    const a = fi - i, b = fj - j;
    const d = val(i, j) * (1 - a) * (1 - b) + val(i + 1, j) * a * (1 - b) + val(i + 1, j + 1) * a * b + val(i, j + 1) * (1 - a) * b;
    const c = heatRGB(d, settings), k = (py * w + px) * 4;
    img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255;
  }
  g.putImageData(img, x0, y0);
  // 50 mm grid
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1;
  const L = (r.nu - 1) * r.spacing, Wd = (r.nv - 1) * r.spacing;
  for (let s = 50; s < L; s += 50) { const x = x0 + w * s / L; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + h); g.stroke(); }
  for (let s = 50; s < Wd; s += 50) { const y = y0 + h * s / Wd; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + w, y); g.stroke(); }
  g.strokeStyle = '#f7f4f0'; g.lineWidth = 2; g.strokeRect(x0, y0, w, h);
  // worst point
  let mk = 0; r.dev.forEach((d, k) => { if (d > r.dev[mk]) mk = k; });
  let mu = (mk % r.nu) / (r.nu - 1), mv = Math.floor(mk / r.nu) / (r.nv - 1);
  if (flipU) mu = 1 - mu; if (flipV) mv = 1 - mv;
  const wx = x0 + mu * w, wy = y0 + (1 - mv) * h;
  g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(wx, wy, 11, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#fff'; g.font = '600 20px Geist, Segoe UI'; g.textAlign = wx > x0 + w / 2 ? 'right' : 'left';
  g.fillText(`${r.maxMM} mm`, wx + (wx > x0 + w / 2 ? -16 : 16), wy - 14);
  // corner values (signed: + = above the design surface)
  g.font = '600 17px Geist, Segoe UI'; g.fillStyle = '#0b0e12';
  const corner = (i, j, x, y, al) => { const k = j * r.nu + i; g.textAlign = al; g.fillText(fmt(r.devN[k]), x, y); };
  const I = u => (flipU ? 1 - u : u) * (r.nu - 1), J = v => (flipV ? 1 - v : v) * (r.nv - 1);
  corner(I(0), J(1), x0 + 6, y0 + 22, 'left'); corner(I(1), J(1), x0 + w - 6, y0 + 22, 'right');
  corner(I(0), J(0), x0 + 6, y0 + h - 8, 'left'); corner(I(1), J(0), x0 + w - 6, y0 + h - 8, 'right');
  // labels
  g.fillStyle = '#d6cfc8'; g.font = '16px Geist, Segoe UI'; g.textAlign = 'center';
  g.fillText('B–D side', x0 + w / 2, y0 - 12); g.fillText('A–C side', x0 + w / 2, y0 + h + 22);
  g.save(); g.translate(x0 - 18, y0 + h / 2); g.rotate(-Math.PI / 2); g.fillText('lower end', 0, 0); g.restore();
  g.save(); g.translate(x0 + w + 22, y0 + h / 2); g.rotate(Math.PI / 2); g.fillText('upper end', 0, 0); g.restore();
  // legend
  const ly = y0 + h + 46, lw = w, max = settings.warnMM * 2;
  for (let px = 0; px < lw; px++) { const c = heatRGB(px / lw * max, settings); g.fillStyle = `rgb(${c.join(',')})`; g.fillRect(x0 + px, ly, 1, 14); }
  g.fillStyle = '#d6cfc8'; g.font = '14px Geist, Segoe UI'; g.textAlign = 'center';
  for (const v of [0, settings.okMM, settings.warnMM, max]) g.fillText(v + ' mm', x0 + lw * v / max, ly + 32);
  g.textAlign = 'left'; g.fillText('deviation from design (numbers at corners: + above / − below the design face)', x0, ly + 52);
}

// ---------- panels ----------
function select(name) { selected = name; refreshAll(); }

// ---------- right strip: what is shown ----------
function show(what) {
  shown = what;
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('sel', p.dataset.pane === what));
  document.querySelectorAll('[data-show]').forEach(b => b.classList.toggle('sel', b.dataset.show === what));
  $('viewMap').hidden = what !== 'accuracy'; document.querySelector('.panel.right').classList.toggle('wide', what !== 'accuracy'); frameView(camera, renderer);
  if (what === 'compare') openCompare(); showReplay(); refreshAll();
}
document.querySelectorAll('[data-show]').forEach(b => b.onclick = () => show(b.dataset.show));

// the accuracy map
let hits = [];
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const side = r => { const m = mean(r.devN); return Math.abs(m) < 0.5 ? 'level with the design' : `${Math.abs(m).toFixed(1)} mm ${m > 0 ? 'above' : 'below'} the design`; };
function mapNote(n) {
  const r = n && results.find(x => x.tile === n);
  $('mapHover').innerHTML = !n ? 'This is the vault unrolled flat. The colour and the number are the worst distance from the design in mm. Click a tile to see how it moved.'
    : r ? `<b>${n}</b> <span class="badge ${r.status}">${r.status}</span> ${side(r)}, moved ${AN.magnitude(r).toFixed(1)} mm` : `<b>${n}</b> is not checked yet`;
}
function renderMap() {
  if (shown !== 'accuracy') return;
  hits = AN.drawMap($('mapCanvas'), geo, results, selected, settings, heatRGB); mapNote(selected);
  const st = AN.mapStats(results, data), sure = AN.mapStats(exact(), data), quick = results.length - exact().length;
  $('mapStats').innerHTML = [['Tiles checked', st.checked], ['Average', sure.meanDev], ['Worst', sure.worst ? `${sure.worst.maxMM} mm` : '–']].map(([k, v]) => `<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('');
  const v = $('mapVerdict'), n = (c, one, many) => `<b>${c} ${c > 1 ? many : one}</b>`;
  if (!results.length) { v.className = 'verdict'; v.innerHTML = 'No tiles checked yet. In the headset press <b>Check tile</b> and touch the lower and the upper corner on one side of a laid tile. It then appears here in colour.'; }
  else if (st.FIX) { v.className = 'verdict bad'; v.innerHTML = `${n(st.FIX, 'tile needs fixing.', 'tiles need fixing.')} ${st.FIX > 4 ? 'The list below shows which.' : 'Click ' + results.filter(r => r.status === 'FIX').map(r => r.tile).join(', ') + ' to see what to do.'}`; }
  else if (st.CHECK) { v.className = 'verdict warn'; v.innerHTML = `${n(st.CHECK, 'tile is close to the limit.', 'tiles are close to the limit.')} The rest are fine.`; }
  else { v.className = 'verdict good'; v.innerHTML = '<b>All checked tiles are within tolerance.</b>'; }
  if (quick) v.innerHTML += ` ${quick} ${quick > 1 ? 'tiles were' : 'tile was'} only checked with a finger, good to about 1 cm. Check ${quick > 1 ? 'them' : 'it'} with the controller to count ${quick > 1 ? 'them' : 'it'} in the average.`;
}
const mapCv = $('mapCanvas'), mapTile = e => { const r = mapCv.getBoundingClientRect(); return AN.pickHit(hits, e.clientX - r.left, e.clientY - r.top); };
mapCv.onclick = e => { const n = mapTile(e); if (n) select(n === selected ? null : n); };
mapCv.onmousemove = e => mapNote(mapTile(e) || selected); mapCv.onmouseleave = () => mapNote(selected);

// ---------- the three vaults: hand-built, perfect, AR-built ----------
let dots = [], glide = 0, handLoad = null;
const loadHand = () => handLoad ??= fetch('handbuilt.json?v=1').then(r => { if (!r.ok) throw new Error('handbuilt.json ' + r.status); return r.json(); }).then(h => { hand = h; })
  .catch(e => { handLoad = null; console.error(e); toast('The scan of the hand-built vault could not be loaded. Check the internet and open this tab again.'); });
const WHERE = ['The hand-built vault, as scanned', 'The perfect vault, as designed', 'The AR-built vault, as checked so far'];
function openCompare() {
  studio.fly([0.75, 1.15, 3.15], [0, 0.55, -0.6]); if (vaults) return;
  loadHand().then(() => { if (!hand || vaults) return; vaults = createCompare(THREE, data, hand, heatColor); scene.add(vaults.group); vaults.set(+$('cmpAt').value, 1); refreshAll(); });
}
function slideTo(v, times) {
  cancelAnimationFrame(glide); const from = vaults?.t ?? 0, k0 = vaults?.times ?? 1, k1 = times ?? k0, t0 = performance.now(), put = (x, k) => { $('cmpAt').value = x; vaults?.set(x, k); markCompare(x); };
  if (calm || !vaults) { put(v, k1); colorTiles(); return; }
  glide = requestAnimationFrame(function step(now) { const f = Math.min(1, Math.max(0, now - t0) / 900), e = f * f * (3 - 2 * f); put(from + (v - from) * e, k0 + (k1 - k0) * e); if (f < 1) glide = requestAnimationFrame(step); else colorTiles(); });
}
function markCompare(x) { const n = Math.round(x); $('cmpAt').setAttribute('aria-valuetext', WHERE[n]); document.querySelectorAll('[data-vault]').forEach(b => { const on = +b.dataset.vault === n; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); }); }
$('cmpAt').oninput = e => { cancelAnimationFrame(glide); vaults?.set(+e.target.value, Math.round(vaults.times)); markCompare(+e.target.value); }; $('cmpAt').onchange = () => colorTiles();
document.querySelectorAll('[data-vault]').forEach(b => b.onclick = () => slideTo(+b.dataset.vault));
$('cmpBig').onclick = () => { const on = $('cmpBig').getAttribute('aria-pressed') !== 'true'; $('cmpBig').setAttribute('aria-pressed', on); $('cmpBig').classList.toggle('primary', on); slideTo(+$('cmpAt').value, on ? 5 : 1); };
$('cmpCsv').onclick = () => hand && download('vault_comparison.csv', compareCSV(compareStats(hand, exact()), data), 'text/csv');
function renderCompare() {
  if (shown !== 'compare' || !hand) return; const st = compareStats(hand, exact()), mm = v => v == null ? '–' : v.toFixed(1) + ' mm', n = st.sameAR.n, a = st.sameHand.avg, b = st.sameAR.avg;
  dots = drawDots($('cmpDots'), st, settings, heatRGB, selected); dotNote(selected);
  $('cmpStats').innerHTML = statHTML([['Hand-built, average', mm(st.hand.avg)], ['AR-built, average', mm(st.ar.avg)], ['AR tiles checked', `${exact().length} / ${data.tiles.length}`]]);
  const v = $('cmpVerdict'), early = n < 20 ? ` That is only ${n} tile${n > 1 ? 's' : ''} so far, so it is an early result.` : '';
  if (!n) { v.className = 'verdict'; v.innerHTML = `The hand-built vault is <b>${mm(st.hand.avg)}</b> away from the perfect one on average. ${exact().length ? 'The AR tiles checked so far are where the photos could not see the hand-built vault, so they cannot be compared yet.' : 'The AR-built vault appears here when you check its first tiles in the headset.'}`; return; }
  const better = b < a; v.className = 'verdict ' + (better ? 'good' : 'warn');
  v.innerHTML = `<b>${better ? 'The AR-built vault is closer to the design.' : 'The AR-built vault is not closer yet.'}</b> At the same ${n} place${n > 1 ? 's' : ''} it is ${mm(b)} off, the hand-built one ${mm(a)}${better && b >= 0.5 ? `: ${(a / b).toFixed(1)} times closer` : ''}.${early}`;
}
const dotAt = e => { const r = $('cmpDots').getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return dots.map(d => [Math.hypot(d.x - x, d.y - y), d]).filter(d => d[0] < 14).sort((p, q) => p[0] - q[0])[0]?.[1].n; };
function dotNote(name) {
  if (!name || !hand) { $('cmpNote').textContent = 'Each dot is one tile, placed by its worst corner. The green band is within tolerance. Point at a dot, or click a tile.'; return; }
  const { H, A } = compareStats(hand, exact()), say = (M, none) => M.has(name) ? `${M.get(name).worst.toFixed(1)} mm` : none; $('cmpNote').innerHTML = `<b>${name}</b> worst corner: hand-built ${say(H, 'hidden in the photos')}, AR-built ${say(A, 'not checked yet')}`;
}
$('cmpDots').onmousemove = e => dotNote(dotAt(e) || selected); $('cmpDots').onmouseleave = () => dotNote(selected); $('cmpDots').onclick = e => { const n = dotAt(e); if (n) select(n === selected ? null : n); };

// material: drives the look of the tiles and the deviation tolerances
const presetOf = key => ({ material: key, tol: (AN.MATERIALS[key] || AN.MATERIALS.tile).tol.slice() });
const STRUCT = { ...presetOf('tile'), ...JSON.parse(localStorage.getItem('vaultAR.desk.struct') || '{}') };
$('material').innerHTML = Object.entries(AN.MATERIALS).map(([k, m]) => `<option value="${k}">${m.label}</option>`).join('');
const fillStruct = () => {
  const m = AN.MATERIALS[STRUCT.material];
  $('material').value = STRUCT.material; $('matNote').textContent = m.note; $('matTag').textContent = m.label.split(' (')[0].replace('…', '');
  [$('mOk').value, $('mWarn').value, $('mOkDeg').value, $('mWarnDeg').value] = STRUCT.tol;
};
// the tolerances belong to the material: copy them into the check settings and send them to the headset
function applyTolerances(announce) {
  const [okMM, warnMM, okDeg, warnDeg] = STRUCT.tol;
  if (settings.okMM === okMM && settings.warnMM === warnMM && settings.okDeg === okDeg && settings.warnDeg === warnDeg) return;
  Object.assign(settings, { okMM, warnMM: Math.max(okMM, warnMM), okDeg, warnDeg: Math.max(okDeg, warnDeg) }); saveSettings(settings); fillSettings();
  const { tip, ...rest } = settings; send({ type: 'settings', settings: rest });
  if (announce) toast(`Tolerances for ${AN.MATERIALS[STRUCT.material].label}: OK ≤ ${okMM} mm / ${okDeg}°, CHECK ≤ ${warnMM} mm / ${warnDeg}°` + (connected() ? ' – sent to the headset.' : '. Sent when the headset connects.'));
  refreshAll();
}
const saveStruct = (push = true) => {
  localStorage.setItem('vaultAR.desk.struct', JSON.stringify(STRUCT)); studio.material(STRUCT.material); fillStruct(); colorTiles();
  if (push) send({ type: 'struct', struct: STRUCT });             // keep the headset's menu in step
};
// the material was changed from the menu in the headset
function receiveStruct(s) {
  if (!s || !AN.MATERIALS[s.material]) return;
  const matChanged = s.material !== STRUCT.material, tolChanged = String(s.tol) !== String(STRUCT.tol);
  Object.assign(STRUCT, s, { tol: (s.tol || STRUCT.tol).slice() });
  saveStruct(false);
  if (tolChanged) applyTolerances(false);
  if (matChanged) toast(`Headset changed the material to <b>${AN.MATERIALS[s.material].label}</b>.`);
}
const num = (id, min) => { const v = parseFloat($(id).value); return isFinite(v) && v >= min ? v : null; };
$('material').onchange = () => { Object.assign(STRUCT, presetOf($('material').value)); saveStruct(); applyTolerances(true); };
['mOk', 'mWarn', 'mOkDeg', 'mWarnDeg'].forEach((id, i) => { $(id).onchange = () => { const v = num(id, 0.1); if (v) STRUCT.tol[i] = v; saveStruct(); applyTolerances(true); }; });
fillStruct();
const statHTML = cells => cells.map(([k, v]) => `<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('');

let panelW = 0;                                                   // only a new width needs a new drawing
new ResizeObserver(([e]) => { if (e.contentRect.width === panelW) return; panelW = e.contentRect.width; if (shown === 'accuracy') renderMap(); else renderCompare(); }).observe(document.querySelector('.panel.right'));

let recs = [], open = null, asked = 0;
const rail = initRail('vaultAR.desk.section', 'link', () => { frameView(camera, renderer); showReplay(); });
// ---------- movement recordings: fetched from the headset piece by piece, replayed over the vault ----------
const motion = openStore('vaultAR.desk.motion'), GONE = 'vaultAR.desk.recGone';
const gone = () => JSON.parse(localStorage.getItem(GONE) || '[]'), clockText = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
bodyRec = createBodyRecorder(openStore('vaultAR.desk.body'), e => toast('The body movement could not be saved: ' + (e?.message || e)));
const CAM_HINT = $('camInfo').textContent, cam = createCamera($('camVideo'), $('camDraw'), { onBody: js => bodyRec.add(js), onStatus: s => { const t = s + (bodyRec.on && cam.on ? ' Recording.' : ''); if ($('camInfo').textContent !== t) $('camInfo').textContent = t; showCam(); } });
const showCam = () => { $('camView').hidden = !cam.on; $('camBtn').textContent = cam.on ? 'Turn off the camera' : 'Turn on the camera'; };
$('camBtn').onclick = async () => {
  if (cam.on) { cam.stop(); showCam(); $('camInfo').textContent = CAM_HINT; return; }
  $('camBtn').disabled = true;
  try { await cam.start(); } catch (e) { $('camInfo').textContent = e.name === 'NotAllowedError' ? 'The browser blocked the camera. Allow it with the camera button beside the web address, then try again.' : e.name === 'NotFoundError' ? 'No camera was found on this laptop.' : e.name === 'NotReadableError' ? 'Another program is using the camera. Close it, then try again.' : 'The body tracking could not start: ' + (e?.message || e); }
  $('camBtn').disabled = false; showCam();
};
const recFail = e => { asked = 0; toast('The recording could not be saved on this laptop: ' + (e?.message || e)); };
async function listRecs() {
  recs = (await motion.recs()).sort((a, b) => b.start - a.start); const done = recs.filter(r => r.done), pick = $('recPick'), was = pick.value;
  pick.innerHTML = done.map(r => `<option value="${r.id}">${new Date(r.start).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${clockText(r.secs)}</option>`).join('');
  if (done.some(r => r.id === was)) pick.value = was; $('recEmpty').hidden = !!done.length; $('recBody').hidden = !done.length; await openRec();
}
// ask for the next missing piece; the answer asks for the one after it. No answer in 5 s: ask again
async function fetchRecs() {
  if (!connected() || !hs?.recs || performance.now() - asked < 5000) return; asked = performance.now();
  for (const { id, n } of hs.recs) {
    if (gone().includes(id)) { send({ type: 'recDelete', id }); continue; }
    if (recs.find(r => r.id === id)?.done) continue;
    const i = await motion.count(id); if (i < n) { send({ type: 'recGet', id, i }); return; }
  }
  asked = 0;
}
async function recPart({ rec, i, buf }) {
  if (ArrayBuffer.isView(buf)) buf = buf.slice().buffer;             // the link hands over a message above 16 KB as a view
  if (!(buf instanceof ArrayBuffer) || gone().includes(rec.id)) return; const last = i === rec.n - 1; asked = performance.now();
  try { await motion.save({ ...rec, done: last }, i, buf); } catch (e) { recFail(e); return; }
  $('recInfo').textContent = last ? 'The recording is on this laptop.' : `Copying the recording from the headset: ${Math.round((i + 1) / rec.n * 100)} %`;
  if (!last) { send({ type: 'recGet', id: rec.id, i: i + 1 }); return; }
  await listRecs(); $('recPick').value = rec.id; await openRec(); toast('The movement recording is on this laptop. Open Movement to see it.'); asked = 0; fetchRecs();
}
async function openRec() {
  const rec = recs.find(r => r.id === $('recPick').value); if (rec?.id === open?.rec.id) return; closeReplay(); open = null; if (!rec) return;
  const [F, seen] = await Promise.all([motion.frames(rec.id), bodyRec.load(rec.id)]); if ($('recPick').value !== rec.id) return; open = { rec, F, ...tilePaths(F, rec.events, data), body: seen && placeBody(seen, F) };
  $('recCam').hidden = !seen; $('recCam').textContent = !open.body ? 'The camera saw you, but the body could not be lined up: your hands were not seen by the camera and the headset at the same time for long enough.' : `Body: lined up with your hands to about ${Math.round(open.body.error * 100)} cm.${open.body.sure ? '' : ' That is uncertain. Face the camera and move both hands more.'}`;
  const n = open.paths.length, lost = open.missing.length, guess = open.paths.filter(p => !p.sure).map(p => p.tile); $('recCsv').disabled = !n;
  $('recPaths').textContent = n || lost ? `${n} tile path${n === 1 ? '' : 's'}.${guess.length ? ` Not certain for ${guess.join(', ')}: check each tile right after laying it.` : ''}${lost ? ` No hand was seen laying ${open.missing.join(', ')}.` : ''}` : 'No tile was checked in this recording, so there are no tile paths.';
  showReplay();
}
function closeReplay() { if (!replay) return; replay.dispose(); replay = null; colorTiles(); }
function showReplay() {
  const want = open && shown === 'accuracy' && document.querySelector('.sec[data-sec="motion"]').classList.contains('sel');
  if (!want) return closeReplay(); if (replay) return;
  let count = -1; replay = createReplay(open.rec, open.F, open, data, r => {
    $('recTime').value = r.t; const now = open.paths.find(p => r.t >= p.from && r.t < p.to); $('recTime').setAttribute('aria-valuetext', clockText(r.t));
    $('recNote').textContent = `${clockText(r.t)} of ${clockText(r.end)}${now ? ' · laying ' + now.tile : ''}`; $('recPlay').textContent = r.playing ? 'Pause' : 'Play';
    document.querySelectorAll('[data-rec-speed]').forEach(b => { const on = +b.dataset.recSpeed === r.speed; b.classList.toggle('primary', on); b.setAttribute('aria-pressed', on); });
    if (r.placed.size !== count) { count = r.placed.size; if (replay) colorTiles(); }
  }, createGhost(open.F, open.body?.J, { calm, onError: e => { console.error(e); toast('The builder could not be loaded. Check the internet and open the recording again.'); } }));
  studio.fly([1.4, 1.7, 5.6], [0.05, 0.75, -0.3]);
  scene.add(replay.group); $('recTime').max = replay.end; replay.seek(0); colorTiles();
}
$('recPick').onchange = () => openRec().catch(recFail);
$('recPlay').onclick = () => { if (!replay) return; if (!replay.playing && replay.t >= replay.end) replay.t = 0; replay.playing = !replay.playing; replay.seek(replay.t); };
$('recTime').oninput = e => { if (replay) { replay.playing = false; replay.seek(+e.target.value); } };
document.querySelectorAll('[data-rec-speed]').forEach(b => b.onclick = () => { if (replay) { replay.speed = +b.dataset.recSpeed; replay.seek(replay.t); } });
$('recCsv').onclick = () => open && download('vault_robot_paths.csv', pathsCSV(open.paths), 'text/csv');
$('recJson').onclick = () => open && download('vault_movement.json', motionJSON(open.rec, open.F, open, open.body && bodyJSON(open.body.J)));
$('recDelete').onclick = async () => {
  if (!open || !confirm('Delete this recording here and on the headset? It cannot be brought back.')) return;
  const id = open.rec.id; localStorage.setItem(GONE, JSON.stringify([...gone(), id])); send({ type: 'recDelete', id });
  try { await motion.remove(id); await bodyRec.remove(id); await listRecs(); } catch (e) { recFail(e); }
};
listRecs().then(() => setInterval(() => fetchRecs().catch(recFail), 2000)).catch(recFail);
function renderDetail() {
  const r = results.find(x => x.tile === selected);
  $('detailEmpty').style.display = r ? 'none' : ''; $('detailBody').style.display = r ? '' : 'none';
  if (!r) {
    if (selected) $('detailEmpty').textContent = `${selected}: not checked yet.`;
    return;
  }
  $('dTile').textContent = r.tile; $('dStatus').textContent = r.status; $('dStatus').className = 'badge ' + r.status;
  $('dTime').textContent = new Date(r.time).toLocaleString();
  $('dX').textContent = fmt(r.dx) + ' mm'; $('dY').textContent = fmt(r.dy) + ' mm'; $('dZ').textContent = fmt(r.dz) + ' mm';
  $('aD').textContent = r.angleDesign.toFixed(1) + '°'; $('aM').textContent = r.angleMeasured.toFixed(1) + '°';
  $('aDelta').textContent = `${fmt(r.dAngle)}° / ${r.dTwist == null ? '–' : fmt(r.dTwist) + '°'}`;
  $('dMax').textContent = r.maxMM + ' mm'; $('dRms').textContent = r.rmsMM + ' mm';
  $('dTouch').textContent = (r.touchMM <= 4 ? 'good ' : 'poor ') + '±' + r.touchMM + ' mm' + (r.badTouch ? ' – a touch slipped ' + r.slipMM + ' mm' : '');
  $('dUnc').textContent = r.uncMM != null ? `±${r.uncMM} mm${r.sure === false ? ' – borderline' : ''}` : '– (older check)';
  $('dUnc').style.color = r.sure === false ? 'var(--check)' : '';
  $('dWarp').textContent = r.warpMM != null ? fmt(r.warpMM) + ' mm' : (r.nCorners < 4 ? 'not measured' : '–');
  $('dPlaced').textContent = r.placed === 'free' ? 'placed by you' : r.placed === 'quick' ? 'quick placement' : r.placed === 'marks' ? 'A·B·C·D marks' : '–';
  $('dUncNote').innerHTML = r.uncParts ? 'Precision is made of: ' + Object.entries(r.uncParts).map(([k, v]) => `${k} ±${v}`).join(', ') + ' mm' +
    (r.uncNotes?.length ? '. <b>' + r.uncNotes.join('; ') + '.</b>' : '.') +
    (r.sure === false ? ' The result is within the precision of a tolerance limit, so it could be either side: measure again.' : '') : '';
  $('dAdvice').innerHTML = r.status === 'OK'
    ? `<b style="color:var(--ok)">No correction needed.</b> ${r.next ? 'Continue with <b>' + r.next + '</b>.' : ''}`
    : `<b style="color:${r.status === 'FIX' ? 'var(--fix)' : 'var(--check)'}">Fix:</b> ${r.advice}.<br><span class="hint">Worst point: ${r.where}.</span>`;
  drawHeat(r);
}
function renderTable() {
  $('nChecks').textContent = results.length;
  const rows = results.slice().sort((a, b) => a.row - b.row || a.col - b.col);
  $('tbody').innerHTML = rows.length ? rows.map(r => `<tr data-t="${r.tile}" class="${r.tile === selected ? 'sel' : ''}"><td>${r.tile}</td>` +
    `<td><span class="badge ${r.status}">${r.status}</span>${r.sure === false ? ' ?' : ''}</td><td>${r.maxMM}${r.uncMM != null ? ' ±' + r.uncMM : ''}</td><td>${fmt(r.dAngle)}</td><td>${fmt(r.dx, 0)}</td><td>${fmt(r.dy, 0)}</td><td>${fmt(r.dz, 0)}</td>` +
    `<td><button class="x" data-del="${r.id}" title="Delete" aria-label="Delete check">${icon('x')}</button></td></tr>`).join('')
    : '<tr><td colspan="8" class="empty">No tile checks yet.</td></tr>';
}
$('tbody').onclick = e => {
  const del = e.target.closest('[data-del]');
  if (del) { const id = del.dataset.del; results = results.filter(r => r.id !== id); saveLocal(); send({ type: 'delete', id }); refreshAll(); return; }
  const tr = e.target.closest('tr[data-t]'); if (tr) select(tr.dataset.t);
};
function renderState() {
  const on = connected() && hs;
  document.querySelectorAll('button.r').forEach(b => { b.disabled = !on; });
  $('xrPill').textContent = 'Headset ' + (on ? (hs.inXR ? 'in AR' : 'page open') : '–'); $('xrPill').className = 'pill ' + (on && hs.inXR ? 'on' : '');
  $('lockPill').textContent = 'Placement ' + (on ? (hs.locked ? 'locked' : hs.aligned ? 'aligned, unlocked' : 'not aligned') : '–');
  $('lockPill').className = 'pill ' + (on ? (hs.locked ? 'on' : hs.aligned ? 'warn' : 'bad') : '');
  $('sXR').textContent = on ? (hs.inXR ? 'yes' : 'no – press Enter AR on the Quest') : '–';
  $('sAligned').textContent = on ? (hs.aligned ? (hs.locked ? 'yes, locked' : 'yes') : 'no') : '–';
  {
    const parts = [];
    if (on && hs.aligned) parts.push(hs.placedBy === 'marks' ? `marks fit ±${hs.alignErr} mm` : 'placed by you');
    if (on && hs.tipRMS != null) parts.push(`tip ±${hs.tipRMS} mm`);
    if (on && hs.drift) parts.push(`drift ${hs.drift.mm} mm (${Math.round((Date.now() - hs.drift.t) / 60000)} min ago)`);
    $('sAcc').textContent = parts.length ? parts.join(' · ') : '–';
    $('sAcc').style.color = on && hs.drift && hs.drift.mm > 5 ? 'var(--check)' : '';
  }
  $('sAnchors').textContent = on ? `${hs.tracked} / ${hs.anchors || 4} tracked` : '–';
  $('sRes').textContent = on && hs.residuals ? hs.residuals.map((v, i) => `${hs.fitKeys?.[i] ?? ''} ${v}`).join(' · ') + ' mm' : '–';
  $('sMode').textContent = on ? hs.mode : '–';
  $('claudeInfo').textContent = on ? 'Headset: ' + (hs.claudeKey ? 'key set, ready' : 'no key yet – press Send to headset') + (hs.tts ? ' · voice: ' + (hs.tts === 'laptop' ? 'natural (from this laptop)' : hs.tts === 'none' ? 'waiting for the natural voice on this laptop' : hs.tts) : '') + (hs.claudeModel ? ' · model: ' + (MODELS[hs.claudeModel]?.label.split(' –')[0] || hs.claudeModel) : '') + (hs.claudeModel === 'opus' && hs.claudeFast === false ? ' · fast mode not available on this key' : '') + (hs.music ? ' · music ' + hs.music : '') + (hs.ttsError ? ' · last voice problem: ' + hs.ttsError : '') : 'Headset: not connected';
  if (on) for (const [id, v] of [['livePick', hs.liveVoice], ['accentPick', hs.liveAccent]]) if (v && document.activeElement !== $(id)) $(id).value = v;      // changed in the headset, by voice for example
  $('liveInfo').textContent = 'Headset: ' + (!on ? 'not connected' : !hs.liveKey ? 'no Google key yet' : hs.voice === 'on' ? hs.liveStatus || 'key set' : 'key set – press Enable voice in the headset');
  $('sVoice').textContent = 'Voice: ' + (on ? (hs.voice === 'on' ? 'listening' + (hs.heard ? ' · heard: "' + hs.heard + '"' : '') : (hs.voiceStatus || 'off')) : '–');
  $('sMsg').textContent = on ? hs.msg : (connected() ? 'Connected – waiting for status…' : 'Waiting for the headset…');
  $('lockBtn').textContent = on && hs.locked ? 'Unlock' : 'Lock';
  $('allBtn').textContent = on && hs.showAll ? 'Hide later rows' : 'Show all rows';
  $('recBtn').textContent = on && hs.recording ? 'Stop recording' : 'Record movement';
  $('labelsBtn').textContent = 'Labels: ' + (on ? (hs.labels ? 'on' : 'off') : '–');
  if (on && hs.people !== peopleHs) { if (peopleHs !== null || hs.people) showPeople(!!hs.people); peopleHs = hs.people; }
  $('gridBtn').textContent = 'Floor grid: ' + (on ? (hs.grid ? 'on' : 'off') : '–');
  if (document.activeElement !== $('scalePick')) $('scalePick').value = String(on ? hs.scale : 1);
  $('sHeight').textContent = on && hs.height != null ? (hs.height > 0 ? '+' : '') + hs.height + ' mm' : on ? 'update the Quest page' : '–';
  const row = studio.demo === null ? hs?.row ?? localRow : Math.max(1, studio.demo);
  $('rowLabel').textContent = `Row ${row} / ${data.rows}`;
  $('tipInfo').textContent = on ? 'Tip offset (mm): ' + ['left', 'right'].map(h => `${h} ${(hs.settings?.tip?.[h] || []).map(v => (v * 1000).toFixed(0)).join(', ')}`).join(' · ') : '';
  colorTiles();
}
function refreshAll() { renderTable(); renderDetail(); if (vaults && shown === 'compare') vaults.results(exact(), settings); colorTiles(); renderMap(); renderCompare(); }

document.querySelectorAll('[data-act]').forEach(b => b.onclick = () => send({ type: 'act', id: b.dataset.act }));
document.querySelectorAll('[data-act2]').forEach(b => b.onclick = () => send({ type: b.dataset.act2 }));
document.querySelectorAll('[data-nudge]').forEach(b => b.onclick = () => {
  const [sx, sy] = b.dataset.nudge.split(',').map(Number), st = +$('step').value;
  send({ type: 'nudge', dx: sx * st, dz: sy * st });
});
document.querySelectorAll('[data-rot]').forEach(b => b.onclick = () => send({ type: 'nudge', rot: +b.dataset.rot * +$('rstep').value }));
document.querySelectorAll('[data-hgt]').forEach(b => b.onclick = () => send({ type: 'nudge', dy: +b.dataset.hgt * +$('step').value }));
$('scalePick').onchange = () => send({ type: 'setScale', scale: +$('scalePick').value });
const setRow = r => { studio.demo = null; r = Math.max(1, Math.min(data.rows, r)); if (connected() && hs) send({ type: 'row', row: r }); else { localRow = r; renderState(); } };
$('rowPrev').onclick = () => setRow((hs?.row ?? localRow) - 1);
$('rowNext').onclick = () => setRow((hs?.row ?? localRow) + 1);

// settings
const FIELDS = ['okMM', 'warnMM', 'okDeg', 'warnDeg', 'cloudMM', 'holdMM', 'captureFrames'];
function fillSettings() { FIELDS.forEach(f => { $(f).value = settings[f]; }); }
$('saveSettings').onclick = () => {
  FIELDS.forEach(f => { const v = parseFloat($(f).value); if (isFinite(v) && v > 0) settings[f] = v; });
  if (settings.warnMM < settings.okMM) settings.warnMM = settings.okMM;
  if (settings.warnDeg < settings.okDeg) settings.warnDeg = settings.okDeg;
  STRUCT.tol = [settings.okMM, settings.warnMM, settings.okDeg, settings.warnDeg]; localStorage.setItem('vaultAR.desk.struct', JSON.stringify(STRUCT)); fillStruct();
  saveSettings(settings); fillSettings();
  const { tip, ...rest } = settings;
  send({ type: 'settings', settings: rest });
  toast(connected() ? 'Settings saved and sent to the headset.' : 'Settings saved here. They are sent when the headset connects.');
  refreshAll();
};

// results storage / files
function saveLocal() { localStorage.setItem('vaultAR.desk.checks', JSON.stringify(results)); }
$('exportJson').onclick = () => download('vault_checks.json', checksJSON(data, results, settings));
$('exportCsv').onclick = () => download('vault_checks.csv', checksCSV(results), 'text/csv');
$('importJson').onclick = () => $('file').click();
$('file').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    results = (j.checks || []).map(({ design_corners, ...r }) => r); saveLocal(); selected = null; refreshAll();
    toast(`Imported ${results.length} checks from ${f.name}.`);
  } catch (err) { toast('Could not read that file: ' + err.message); }
  e.target.value = '';
};
$('clearAll').onclick = () => {
  if (!confirm('Delete all tile checks here' + (connected() ? ' and on the headset' : '') + '?')) return;
  results = []; saveLocal(); send({ type: 'clear' }); selected = null; refreshAll();
};

let toastT = null;
function toast(html) { const t = $('toast'); t.innerHTML = html; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => { t.style.display = 'none'; }, 7000); }

fillSettings(); applyTolerances(false); studio.material(STRUCT.material, false); renderState(); show(shown);
studio.intro(...VIEWS.home);      // start page, then the vault is scanned in the dark and the light comes up
window.__desk = { people, get replay() { return replay; }, get rec() { return open; }, bodyRec, cam, studio, renderer, scene, camera, data, geo, AN, show, select, get results() { return results; }, get hs() { return hs; }, get link() { return link; }, code, VERSION };
