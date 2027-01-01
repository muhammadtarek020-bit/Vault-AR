// Catalan Vault AR – laptop control app.
// Live link to the Quest page (6-digit code), remote control of placement/rows/checks,
// settings editor, 3D overview of the vault with check status, per-tile deviation heat map,
// results list and exports for Rhino.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VERSION, toV, loadSettings, saveSettings, loadData, tileInfo, heatMesh, heatRGB, heatColor,
  checksJSON, checksCSV, download } from './core.js?v=8';
import { host } from './sync.js?v=7';
import { LIVE_VOICES, LIVE_ACCENTS, LIVE_LANGS } from './live.js?v=9';
import { createLaptopVoice, VOICES } from './laptopvoice.js?v=13';
import * as AN from './analysis.js?v=9';
import { icon, initRail, frameView, makeStudio, clayTiles, dimensions, CLAY } from './studio.js?v=16';
import { createCompare, compareStats, compareCSV, drawDots } from './compare.js?v=1';
import { simulate, makePlayer, ASSUMED } from './collapse.js?v=2';
import { calm } from './fx.js?v=3';
import { createPeople } from './people.js?v=4';
import { openStore, tilePaths, pathsCSV, motionJSON, createReplay } from './motion.js?v=3';
import { createCamera, createBodyRecorder, placeBody, bodyJSON } from './body.js?v=2';
import { createGhost } from './ghost.js?v=3';
import { SIZE, SIZES, setSize, STEPS, TILES, OUT, placing, stepOn, layOrder, archName, checkedCount, loadForm, progressText, formCSV, createForm } from './formwork.js?v=12';
const MODELS = { sonnet: { label: 'Sonnet 5.5 – fast (default)' }, haiku: { label: 'Haiku 5.5 – fastest, simpler answers' }, opus: { label: 'Opus 5.5 – deepest, slowest' } };   // same keys as assistant.js

const $ = id => document.getElementById(id);
const data = await loadData('vault_guides.json?v=2'); let FORM = await loadForm().catch(e => { console.warn(e); return null; });      // both before the link: nothing below may wait, or a message from the headset finds the page half ready
let settings = loadSettings();
let results = JSON.parse(localStorage.getItem('vaultAR.desk.checks') || '[]');
layOrder(data); let hs = null, selected = null, localRow = 8, gotSettings = false;
const fmt = (v, d = 1) => (v >= 0 ? '+' : '') + Number(v).toFixed(d);
const geo = AN.geometry(data);                                   // unrolled surface + arch section
let bodyRec = null;                                              // the camera's side of a recording (body.js)
let replay = null;                                               // the movement recording being shown (motion.js)
let shown = 'accuracy';                                          // what the right strip shows: accuracy | compare | strength

// ---------- link ----------
let code = localStorage.getItem('vaultAR.desk.code');
if (!/^\d{6}$/.test(code || '')) { code = String(Math.floor(100000 + Math.random() * 900000)); localStorage.setItem('vaultAR.desk.code', code); }
$('code').textContent = code.slice(0, 3) + ' ' + code.slice(3);
$('newCode').onclick = () => {
  if (!confirm('Make a new code? The Quest will need the new code to connect.')) return;
  localStorage.removeItem('vaultAR.desk.code'); location.reload();
};
let link = null, lv = null, phone = null;                         // phone: the phone camera, it only has to know the vault size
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
    onMessage: (m, from) => {
      if (m.type === 'camera') { link.send(m); if (m.hello) { from?.send({ type: 'vaultSize', size: SIZE }); phone = from; toast('The phone camera is connected.'); } return; }                       // the phone camera talks to the headset through this page
      if (m.type === 'state') { hs = m.state; if (hs.size) resize(hs.size); if (!gotSettings && hs.settings) { settings = { ...settings, ...hs.settings }; saveSettings(settings); fillSettings(); gotSettings = true; setTimeout(() => applyTolerances(false), 0); } if (!hs.recording) bodyRec?.stop(); renderState(); }
      if (m.type === 'formChecks') { formChecks = m.checks; saveForm(); }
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
$('livePick').value = localStorage.getItem('vaultAR.desk.liveVoice2') || 'Butler';
$('accentPick').innerHTML = Object.entries(LIVE_ACCENTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('accentPick').value = localStorage.getItem('vaultAR.desk.liveAccent') || 'en-GB';
$('accentPick').onchange = () => { localStorage.setItem('vaultAR.desk.liveAccent', $('accentPick').value); send({ type: 'liveKey', accent: $('accentPick').value }); };
$('langPick').innerHTML = Object.entries(LIVE_LANGS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('langPick').value = localStorage.getItem('vaultAR.desk.liveLang') || 'en';
const accentFits = () => { $('accentPick').disabled = $('langPick').value !== 'en'; }; accentFits();      // accents exist for English only
$('langPick').onchange = () => { localStorage.setItem('vaultAR.desk.liveLang', $('langPick').value); accentFits(); send({ type: 'liveKey', lang: $('langPick').value }); };
$('livePick').onchange = () => { localStorage.setItem('vaultAR.desk.liveVoice2', $('livePick').value); send({ type: 'liveKey', voice: $('livePick').value }); };
$('liveKey').value = localStorage.getItem(LIVESTORE) || '';
$('sendLive').onclick = () => {
  const key = $('liveKey').value.trim(); if (!key) { toast('Paste the Google key first.'); return; }
  localStorage.setItem(LIVESTORE, key);
  if (!link?.connected) { toast('Key saved on the laptop. Connect the headset, then press Send again.'); return; }
  send({ type: 'liveKey', key, voice: $('livePick').value, accent: $('accentPick').value, lang: $('langPick').value }); toast('Key sent to the headset.');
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
  const c = document.createElement('canvas'), g = c.getContext('2d'), F = '600 84px Geist, Segoe UI'; g.font = F; const W = c.width = Math.max(128, Math.ceil(g.measureText(text).width) + 24); c.height = 128;
  g.fillStyle = color; g.font = F; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, 70);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false })); sp.scale.set(h * W / 128, h, 1); return sp;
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
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true }));
  mesh.add(edges); mesh.userData.edges = edges; scene.add(mesh);
}
studio.tiles = [...tileMeshes.values()]; studio.dims = dimensions(data); scene.add(studio.dims);
studio.onRow = () => renderState(); studio.pick = name => { if (people.hover) return; if (shown !== 'strength') select(name); else if (name) changeLoad(touched, { row: data.byName[name].row }); };   // Strength: a click puts the load there
const heatGroup = new THREE.Group(); scene.add(heatGroup);

// the cardboard formwork, in the same place as the vault (formwork.js)
let form = FORM && createForm(FORM, { label: sprite, solid: true }); if (form) scene.add(form.group);
let formChecks = JSON.parse(localStorage.getItem('vaultAR.desk.form6') || '[]'), localFw = FORM ? Math.min(OUT, +localStorage.getItem('vaultAR.desk.fw') || 0) : 0;
let opening = true; addEventListener('opening-over', () => { opening = false; colorTiles(); });      // the opening shows the vault alone
const fwNow = () => FORM && studio.demo === null ? hs?.fw ?? localFw : 0;
function setForm(fw, row) {
  if (connected() && hs) send({ type: 'form', step: fw }); else { localFw = fw; localStorage.setItem('vaultAR.desk.fw', fw); if (row) localRow = row; studio.demo = null; renderState(); }
}
function saveForm() { localStorage.setItem('vaultAR.desk.form6', JSON.stringify(formChecks)); renderForm(); }
function renderForm() {
  form?.results(formChecks); $('nForm').textContent = formChecks.length; $('formCard').hidden = !fwNow() && !formChecks.length;
  $('formNow').textContent = placing(fwNow()) ? `${STEPS[fwNow()].name}: ${progressText(FORM, fwNow(), formChecks) || 'nothing to check in this step'}` : 'Off = distance from the design in mm.';
  $('formBody').innerHTML = formChecks.length ? formChecks.slice().reverse().map(c => `<tr title="${c.advice}"><td>${c.id}</td><td><span class="badge ${c.status}">${c.status}</span>${c.by || !c.sure ? ' ?' : ''}</td><td>${c.maxMM} ±${c.uncMM}</td><td>${fmt(c.dx, 0)}</td><td>${fmt(c.dy, 0)}</td><td>${fmt(c.dz, 0)}</td></tr>`).join('') : '<tr><td colspan="6" class="empty">No formwork checks yet.</td></tr>';
}
function renderSize() {
  $('size').value = SIZE; $('sizeNow').textContent = `${SIZES[SIZE]}, ${data.laying.length} tiles`; $('size').setAttribute('aria-valuetext', $('sizeNow').textContent);
  $('formPick').innerHTML = '<option value="0">Not shown</option>' + STEPS.map((s, i) => s && `<option value="${i}">${i}. ${s.name}</option>`).filter(Boolean).join(''); $('formPick').disabled = !FORM;
}
// quarter, half, three quarters, full. With the headset connected it decides, and this page follows
let sizing = 0;
async function resize(n) {
  if (!SIZES[n] || n === (sizing || SIZE)) return;
  sizing = n; let F; try { F = await loadForm(n); } catch (e) { if (sizing === n) { sizing = 0; renderSize(); toast('The vault size could not be changed. Check the internet and try again.'); } return; }
  if (sizing !== n) return; sizing = 0;
  setSize(n); layOrder(data); if (form) { wipe(form.group); scene.remove(form.group); } FORM = F; form = createForm(F, { label: sprite, solid: true }); scene.add(form.group);
  if (!data.order.includes(localRow)) localRow = data.order[0]; if (selected && !data.laying.some(t => t.name === selected)) selected = null;
  if (phone?.open) phone.send({ type: 'vaultSize', size: n }); studio.whole(); renderSize(); refreshAll();
}
renderSize();
$('size').oninput = () => { $('sizeNow').textContent = SIZES[$('size').value]; };
$('size').onchange = () => { const n = +$('size').value; if (connected() && hs?.size) { send({ type: 'size', size: n }); setTimeout(renderSize, 3000); } else { if (connected() && hs) toast('Refresh the page in the Oculus too: it does not know the vault size yet.'); if (n === SIZE) renderSize(); else resize(n); } };
$('formPick').onchange = () => setForm(+$('formPick').value);
$('formCsv').onclick = () => download('formwork_checks.csv', formCSV(formChecks), 'text/csv');
$('formClear').onclick = () => { if (!confirm('Delete all formwork checks here' + (connected() ? ' and on the headset' : '') + '?')) return; formChecks = []; saveForm(); send({ type: 'formClear' }); };

const networkGroup = new THREE.Group(); scene.add(networkGroup);
const scaleKey = () => `<i class="ramp" style="background:linear-gradient(90deg,${[0, settings.okMM, settings.warnMM, settings.warnMM * 2].map(v => `${AN.rgb(heatRGB(v, settings))} ${v / settings.warnMM * 50}%`).join()})"></i>0 to ${settings.warnMM * 2} mm off`;
const exact = () => results.filter(r => r.by !== 'finger');          // finger checks are about 11 mm rough: they would make the AR vault look worse than it is
let vaults = null, hand = null;                                  // the three vaults side by side (compare.js)
let tintTiles = localStorage.getItem('vaultAR.desk.tint') !== '0';
function colorTiles() {
  const row = studio.demo ?? data.order.indexOf(hs?.row ?? localRow) + 1;      // its turn in the building order
  const byTile = Object.fromEntries(results.map(r => [r.tile, r]));
  const mapMode = tintTiles && results.length && shown === 'accuracy';
  const wood = shown === 'accuracy' && !replay && !opening ? fwNow() : 0, hideTiles = placing(wood), part = shown === 'accuracy' && !replay && !opening; form?.show(wood);      // part: only the tiles of the chosen size; Strength and Compare show the whole vault
  const structural = shown === 'strength', see = film ? 1 : 0.2, comparing = shown === 'compare' && !!vaults; if (vaults) vaults.group.visible = comparing;
  studio.solid = !structural && !replay; studio.dims.visible = studio.solid && !comparing && !hideTiles && (SIZE === 4 || !part); studio.selected = structural ? null : selected; studio.paint(row);
  for (const [name, mesh] of tileMeshes) {
    const r = byTile[name], mat = mesh.material, em = mesh.userData.edges.material; mesh.visible = !comparing && !hideTiles && (!part || mesh.userData.tile.lay <= data.order.length);
    if (structural) mat.opacity = see;
    else if (mapMode && r) {
      mesh.userData.to.copy(heatColor(r.maxMM, settings)); mat.opacity = 1;
    }
    else if (mapMode) mesh.userData.to.set(CLAY.plain);
    if (mapMode || structural) mesh.userData.uHot.value = 0;
    mesh.userData.uMap.value = mapMode ? 1 : 0; mat.depthWrite = !structural || !!film;
    if (replay && !structural) { const there = replay.placed.has(name); mat.opacity = there ? 1 : 0.1; mat.depthWrite = there; mesh.userData.uHot.value = 0; }      // the vault grows as it did on the day
    const sel = name === selected;
    em.opacity = sel ? 1 : 0.3; mesh.userData.edges.visible = structural && !film;
  }
  heatGroup.clear();
  if (!mapMode && !structural) for (const r of results) { const m = heatMesh(data, r, settings, 0.003); if (m) { m.material.opacity = r.tile === selected ? 1 : 0.8; heatGroup.add(m); } }
  heatGroup.visible = !structural && !comparing && !hideTiles;
  const key = (col, t) => `<i style="background:${col}"></i>${t}`;
  $('legend3d').innerHTML = structural ? film ? 'Calculated from weight, gravity and friction' : forceKey()
    : comparing ? `${scaleKey()}${vaults.t < 1 ? key(CLAY.plain, 'Hidden in the photos') : ''}${vaults.times > 1 ? ` · differences drawn ${vaults.times} times bigger` : ''}`
    : hideTiles ? key('#ffc061', 'This step') + key('#c99a62', 'Already placed') + key('#ffffff', 'Points to check')
    : mapMode ? scaleKey() + key(CLAY.plain, 'Not checked')
    : key(studio.palette().laid, 'Laid') + key(studio.palette().row, 'Arch to lay now') + (studio.building ? '' : key(studio.palette().later, 'Still to lay'));
}
// thrust network in 3D: the line of thrust repeated across the width + cross ties
function drawNetwork(line, col = 0xffd60a) {
  wipe(networkGroup);
  if (!line) return;
  const ys = Array.from({ length: 8 }, (_, i) => geo.yMin + geo.width * i / 7);
  const mat = new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.95 });
  const tie = new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.35 });
  for (const y of ys) networkGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(line.pts.map(p => toV([p[0], y, p[1]]))), mat));
  for (let k = 0; k < line.pts.length; k += 5) networkGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ys.map(y => toV([line.pts[k][0], y, line.pts[k][1]]))), tie));
  networkGroup.renderOrder = 5;
}
// compression or tension in 3D: both faces of the vault coloured by their stress. In compression, light runs down the way the force goes, from the top of the push to the feet
const clock = { value: 0 }, holo = flow => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: clock, uFlow: { value: flow && !calm ? 1 : 0 } },
  vertexShader: 'attribute vec4 tint; attribute vec2 way; varying vec4 vTint; varying vec2 vWay; void main() { vTint = tint; vWay = way; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float uTime, uFlow; varying vec4 vTint; varying vec2 vWay;
    void main() {
      vec2 d = abs(fract(vWay / 0.07 + 0.5) - 0.5) / fwidth(vWay / 0.07); float grid = 1.0 - min(min(d.x, d.y), 1.0);
      float run = uFlow * pow(0.5 + 0.5 * cos((vWay.x * 2.2 - uTime * 0.5) * 6.2832), 10.0);
      gl_FragColor = vec4(mix(vTint.rgb, vec3(1.0), run * 0.55), clamp(vTint.a * (0.72 + 0.28 * grid) + vTint.a * run * 0.5, 0.0, 1.0)); }` });
function drawFaces(A, st, mode) {
  wipe(networkGroup); const N = A.N, sign = mode === 'press' ? 1 : -1, top = Math.max(st[mode].v, 1e-6), s = [0]; for (let i = 1; i <= N; i++) s.push(s[i - 1] + Math.hypot(A.c[i][0] - A.c[i - 1][0], A.c[i][1] - A.c[i - 1][1]));
  const high = st.S.indexOf(Math.min(...st.S)), mat = holo(mode === 'press');                              // where the arch is pushed least, the force parts to both feet
  for (const [f, side] of [[st.out, 1], [st.inn, -1]]) {
    const pos = [], tint = [], way = [], idx = [];
    A.c.forEach(([x, z], k) => { const [r, g, b, a] = AN.stressColor(mode, sign * f[k], top, STRUCT.ft * 1000), off = side * (geo.thick / 2 + 0.004);
      for (const y of [geo.yMin, geo.yMax]) { pos.push(...toV([x + off * A.Nn[k][0], y, z + off * A.Nn[k][1]]).toArray()); tint.push(r / 255, g / 255, b / 255, a); way.push(Math.abs(s[k] - s[high]), y - geo.yMin); } if (k) idx.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k - 1, 2 * k + 1, 2 * k); });
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 4)); q.setAttribute('way', new THREE.Float32BufferAttribute(way, 2)); q.setIndex(idx);
    const m = new THREE.Mesh(q, mat); m.renderOrder = side > 0 ? 4 : 3; networkGroup.add(m);
  }
  const p = st[mode]; if (p.v <= 0) return;                                                              // the hardest place, marked with its number
  const off = p.side * (geo.thick / 2 + 0.006), [x, z] = A.c[p.k], at = y => toV([x + off * A.Nn[p.k][0], y, z + off * A.Nn[p.k][1]]);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([at(geo.yMin), at(geo.yMax)]), new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true })), tag = weightLabel(stress(p.v)); line.renderOrder = 6;
  tag.position.copy(at(geo.yMin - 0.13)); networkGroup.add(line, tag);
}

let replayT = 0;
renderer.setAnimationLoop(t => { clock.value = t / 1000 % 3600; replay?.tick(Math.min(1, (t - replayT) / 1000)); replayT = t; studio.update(t); drawPeople(t); renderer.render(scene, camera); });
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
  if (what === 'strength') { renderLoads(); structure(); physics().catch(() => {}); } else { stopFilm(); drawNetwork(null); wipe(loadGroup); wipe(hingeGroup); wipe(probeGroup); }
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
  $('cmpStats').innerHTML = statHTML([['Hand-built, average', mm(st.hand.avg)], ['AR-built, average', mm(st.ar.avg)], ['AR tiles checked', `${checkedCount(data, exact())} / ${data.laying.length}`]]);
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

// material: drives density, thickness, strength, joints and the deviation tolerances
const tileLayer = +(geo.thick * 1000).toFixed(1);
const presetOf = key => { const m = AN.MATERIALS[key] || AN.MATERIALS.tile; return { material: key, layerMM: m.layerMM ?? tileLayer, density: m.density, fc: m.fc, joint: m.joint, ft: AN.JOINTS[m.joint].ft, tol: m.tol.slice() }; };
const kept = JSON.parse(localStorage.getItem('vaultAR.desk.struct') || '{}'), STRUCT = { ...presetOf(kept.material || 'tile'), layers: 1, loadRow: 3, loadKg: 5, ...kept };
if (STRUCT.thick == null || STRUCT.layers) STRUCT.thick = +(STRUCT.layers * STRUCT.layerMM).toFixed(1);
$('material').innerHTML = Object.entries(AN.MATERIALS).map(([k, m]) => `<option value="${k}">${m.label}</option>`).join('');
$('joint').innerHTML = Object.entries(AN.JOINTS).map(([k, j]) => `<option value="${k}">${j.label}</option>`).join('');
const fillStruct = () => {
  const m = AN.MATERIALS[STRUCT.material];
  $('material').value = STRUCT.material; $('matNote').textContent = m.note; $('matTag').textContent = m.label.split(' (')[0].replace('…', '');
  $('layers').value = String(STRUCT.layers); $('layerMM').value = STRUCT.layerMM; $('thick').value = STRUCT.thick; $('density').value = STRUCT.density;
  $('fc').value = STRUCT.fc; $('ft').value = STRUCT.ft; $('joint').value = STRUCT.joint;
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
  localStorage.setItem('vaultAR.desk.struct', JSON.stringify(STRUCT)); stopFilm(); studio.material(STRUCT.material); fillStruct(); colorTiles(); if (shown === 'strength') { renderLoads(); structure(); }
  if (push) send({ type: 'struct', struct: STRUCT });             // keep the headset's menu in step
};
// the material / layers / test load were changed from the menu in the headset
function receiveStruct(s) {
  if (!s || !AN.MATERIALS[s.material]) return;
  const matChanged = s.material !== STRUCT.material, tolChanged = String(s.tol) !== String(STRUCT.tol);
  Object.assign(STRUCT, s, { tol: (s.tol || STRUCT.tol).slice() });
  saveStruct(false);
  if (tolChanged) applyTolerances(false);
  if (matChanged) toast(`Headset changed the material to <b>${AN.MATERIALS[s.material].label}</b>.`);
}
const num = (id, min) => { const v = parseFloat($(id).value); return isFinite(v) && v >= min ? v : null; };
$('material').onchange = () => { Object.assign(STRUCT, presetOf($('material').value)); if (!STRUCT.layers) STRUCT.layers = 1; STRUCT.thick = +(STRUCT.layers * STRUCT.layerMM).toFixed(1); saveStruct(); applyTolerances(true); };
$('layers').onchange = () => { STRUCT.layers = +$('layers').value; if (STRUCT.layers) STRUCT.thick = +(STRUCT.layers * STRUCT.layerMM).toFixed(1); saveStruct(); };
$('layerMM').onchange = () => { const v = num('layerMM', 0.5); if (v) { STRUCT.layerMM = v; if (STRUCT.layers) STRUCT.thick = +(STRUCT.layers * v).toFixed(1); } saveStruct(); };
$('thick').onchange = () => { const v = num('thick', 1); if (v) { STRUCT.thick = v; STRUCT.layers = 0; } saveStruct(); };
$('density').onchange = () => { const v = num('density', 5); if (v) STRUCT.density = v; saveStruct(); };
$('fc').onchange = () => { const v = num('fc', 0.01); if (v) STRUCT.fc = v; saveStruct(); };
$('ft').onchange = () => { const v = num('ft', 0); if (v != null) STRUCT.ft = v; saveStruct(); };
$('joint').onchange = () => { STRUCT.joint = $('joint').value; STRUCT.ft = AN.JOINTS[STRUCT.joint].ft; saveStruct(); };
['mOk', 'mWarn', 'mOkDeg', 'mWarnDeg'].forEach((id, i) => { $(id).onchange = () => { const v = num(id, 0.1); if (v) STRUCT.tol[i] = v; saveStruct(); applyTolerances(true); }; });
fillStruct();
const kg = N => N * geo.width / 9.81;                            // N per m strip -> kg over the full width
const force = N => N >= 1000 ? (N / 1000).toFixed(2) + ' kN' : N >= 10 ? N.toFixed(0) + ' N' : N.toFixed(1) + ' N';   // total over the width
const stress = kPa => kPa >= 1000 ? (kPa / 1000).toFixed(2) + ' MPa' : kPa >= 1 ? kPa.toFixed(0) + ' kPa' : (kPa * 1000).toFixed(0) + ' Pa';
const kgText = v => v >= 100 ? v.toFixed(0) + ' kg' : v.toFixed(1) + ' kg';
const statHTML = cells => cells.map(([k, v]) => `<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('');

// ---------- strength: loads on the vault ----------
const allLoads = () => [{ row: STRUCT.loadRow, kg: STRUCT.loadKg }, ...(STRUCT.more || [])], MAX_LOADS = 4;
let touched = 0, base = null, ST = null, film = null;
function setLoads(list, done = true) {
  ({ row: STRUCT.loadRow, kg: STRUCT.loadKg } = list[0]); STRUCT.more = list.slice(1); touched = Math.min(touched, list.length - 1); stopFilm();
  if (done) { localStorage.setItem('vaultAR.desk.struct', JSON.stringify(STRUCT)); send({ type: 'struct', struct: STRUCT }); renderLoads(); }
  structure();
}
const changeLoad = (i, part, done) => { touched = i; setLoads(allLoads().map((l, n) => n === i ? { ...l, ...part } : l), done); };
// what the vault can carry depends only on the material, so it is worked out once
function strengthBase() {
  const key = [STRUCT.thick, STRUCT.density, STRUCT.fc, STRUCT.ft].join(); if (base?.key === key) return base;
  const A = AN.archSetup(geo, { thickMM: STRUCT.thick, density: STRUCT.density, fc: STRUCT.fc, ft: STRUCT.ft });
  const caps = Array.from({ length: data.rows }, (_, i) => { const k = AN.jointOfRow(A, data, i + 1), foot = k <= 2 || k >= A.N - 2; const most = foot ? Infinity : kg(AN.capacityAt(A, k)); return { row: i + 1, foot, k, kg: most, crack: foot || !STRUCT.ft ? most : Math.min(most, kg(AN.firstCrack(A, { k, W: 1 }))) }; });
  return base = { key, A, self: AN.analyse(A), caps, weakest: caps.reduce((a, c) => c.kg < a.kg ? c : a) };
}
function renderLoads() {
  const { caps, weakest } = strengthBase();
  $('loads').innerHTML = allLoads().map((l, i, all) => {
    const cap = caps[l.row - 1], top = Math.max(l.kg, (cap.foot ? weakest.kg * 3 : cap.kg * 1.5), 1), step = top > 200 ? 5 : top > 40 ? 0.5 : 0.1, max = Math.ceil(top / step / 10) * step * 10;
    return `<div class="load" data-i="${i}"><select aria-label="Row of load ${i + 1}">${caps.map(c => `<option value="${c.row}"${c.row === l.row ? ' selected' : ''}>Row ${c.row}</option>`).join('')}</select>` +
      `<input type="range" min="0" max="${max}" step="${step}" value="${l.kg}" aria-label="Weight of load ${i + 1}"><label><input type="number" min="0" step="0.1" value="${l.kg}" aria-label="Weight of load ${i + 1} in kg">kg</label>` +
      (all.length > 1 ? `<button class="x" title="Remove this load" aria-label="Remove load ${i + 1}">${icon('x')}</button>` : '') + '</div>';
  }).join('');
  $('addLoad').hidden = allLoads().length >= MAX_LOADS;
}
const loadIndex = e => +e.target.closest('.load').dataset.i;
$('loads').oninput = e => { if (e.target.type !== 'range') return; e.target.parentElement.querySelector('[type=number]').value = e.target.value; changeLoad(loadIndex(e), { kg: +e.target.value }, false); };
$('loads').onchange = e => { const v = parseFloat(e.target.value); changeLoad(loadIndex(e), e.target.tagName === 'SELECT' ? { row: v } : { kg: isFinite(v) && v >= 0 ? Math.min(v, 1e5) : 0 }); };
$('loads').onclick = e => { if (e.target.closest('.x')) { const i = loadIndex(e); setLoads(allLoads().filter((_, n) => n !== i)); } };
$('addLoad').onclick = () => { const used = allLoads().map(l => l.row), row = [7, 4, 10, 8, 6].find(r => !used.includes(r)) ?? 7; touched = used.length; setLoads([...allLoads(), { row, kg: Math.max(0.1, +(strengthBase().caps[row - 1].kg / 4).toFixed(1)) }]); };

// the loads in 3D: an iron bar across the row with its weight written above it; thrust lines and hinges belong to the same drawing
const loadGroup = new THREE.Group(), hingeGroup = new THREE.Group(); scene.add(loadGroup, hingeGroup);
const iron = new THREE.MeshStandardMaterial({ color: 0x38322e, roughness: 0.45, metalness: 0.3 }), midY = geo.yMin + geo.width / 2;
function weightLabel(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 80; const g = c.getContext('2d'); g.font = '500 50px Geist, Segoe UI'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.lineJoin = 'round'; g.strokeStyle = 'rgba(35,31,28,.85)'; g.strokeText(text, 128, 42); g.fillStyle = '#fff'; g.fillText(text, 128, 42);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false })); s.scale.set(0.29, 0.09, 1); s.renderOrder = 6; return s;
}
const wipe = g => { g.traverse(o => { if (o !== g) { o.geometry?.dispose(); o.material?.map?.dispose(); if (o.material !== iron) o.material?.dispose(); } }); g.clear(); };
function drawLoads(A, loads, hinges, color) {
  wipe(loadGroup); wipe(hingeGroup);
  for (const l of loads) if (l.kg > 0) {
    const [x, z] = A.c[l.k], [tx, tz] = A.T[l.k], s = Math.min(0.15, 0.035 + 0.02 * Math.sqrt(l.kg)), lift = Math.min(0.1, Math.abs(tz / tx) * s / 2), top = geo.thick / 2 / Math.max(0.3, tx) + lift;
    const c = toV([x, midY, z + top + s / 2]), bar = new THREE.Mesh(new THREE.BoxGeometry(s, s, geo.width).translate(c.x, c.y, c.z), iron), tag = weightLabel(`${+l.kg.toFixed(1)} kg`);
    bar.castShadow = true; bar.userData = { c, k: l.k, s }; tag.position.copy(toV([x, midY, z + top + s + 0.07])); loadGroup.add(bar, tag);
  }
  for (const q of hinges) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, geo.width, 12).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }));
    rod.position.copy(toV([A.c[q.k][0] + q.side * A.h * A.Nn[q.k][0], midY, A.c[q.k][1] + q.side * A.h * A.Nn[q.k][1]])); rod.renderOrder = 6; hingeGroup.add(rod);
  }
}
function structure() {
  const { A, self, caps, weakest } = strengthBase(), loads = AN.loadsOf(A, data, STRUCT), on = loads.filter(l => !l.foot && l.kg > 0);
  const lim = on.length && self.safe ? AN.limit(A, on) : null, f = lim ? lim.factor : Infinity, now = AN.analyse(A, on), fails = !self.safe || f < 1;
  const hinges = fails && lim ? lim.hinges : [], L = fails && lim ? lim.line : now.best || now.crit;
  const st = AN.stresses(A, on), glued = STRUCT.ft > 0, crack = on.length ? AN.firstCrack(A, on) : Infinity, cracked = st.pull.v > STRUCT.ft * 1000 + 1e-6, risky = !fails && glued && cracked && !now.geomSafe, total = on.reduce((a, l) => a + l.kg, 0);
  const level = fails ? 'bad' : !risky && (lim ? f : self.gsf) >= 2 ? 'good' : 'warn', color = AN.rgb(AN.RESULT[level]);
  ST = { A, on, lim, st, L, hinges, fails, loads: loads.filter(l => l.kg > 0), cracked, color };
  const matName = AN.MATERIALS[STRUCT.material].label.split(' (')[0], one = on.length === 1 ? on[0] : null, cap = one && caps[one.row - 1].kg;
  const limitText = one ? `Row ${one.row} can carry <b>${kgText(cap)}</b>` : `These loads together can be <b>${f >= 10 ? f.toFixed(0) : f.toFixed(1)} times</b> as heavy before it fails`;
  const v = $('strVerdict'); v.className = 'verdict ' + level;
  v.innerHTML = !self.safe ? (self.crushLimited ? `<b>The ${matName.toLowerCase()} would crush.</b> The force is more than ${STRUCT.fc} MPa can take at ${STRUCT.thick} mm. Choose a thicker or stronger material under Material.`
      : `<b>It cannot stand.</b> At ${STRUCT.thick} mm with these joints it falls under its own weight. Add layers or choose stronger joints under Material.`)
    : !on.length ? `<b>It stands under its own weight.</b> ${loads.some(l => l.foot && l.kg > 0) ? 'This load sits on the foot, so it goes straight into the floor. Move it to a higher row to test the vault.' : 'Give a load some weight to test it.'}`
    : fails ? `<b>It fails.</b> ${one ? `${limitText}, so ${kgText(one.kg)} is too much.` : `These loads together are <b>${(1 / f).toFixed(1)} times</b> too heavy.`} ${lim.hinges.length ? mode === 'thrust' ? 'The dots show where it opens like a hinge.' : 'Thrust shows where it opens like a hinge.' : 'The material would crush there.'}`
    : risky ? `<b>Stands, but joints crack.</b> ${crack > 0 ? `The first one cracks at <b>${kgText(total * crack)}</b>, so stay below that.` : 'They crack even without a load.'} Cracked mortar may not hold until ${kgText(total * f)}.`
    : level === 'warn' ? `<b>Safe, but with little margin.</b> ${limitText}${one ? `, so ${kgText(cap - one.kg)} is left` : ''}.` : `<b>Safe.</b> ${limitText}${one ? `, so ${kgText(cap - one.kg)} is left` : ''}.`;
  if (self.safe && !self.geomSafe) v.innerHTML += ' It stands only because the joints hold: with dry joints it would fall.';
  $('failBtn').hidden = !lim?.hinges.length;
  const read = (id, big, small, tone = '') => { $(id).innerHTML = `${big}<small>${small}</small>`; $(id).className = tone; };
  read('rCarry', !self.safe ? 'Nothing' : on.length ? kgText(total * f) : kgText(weakest.kg), !self.safe ? 'falls by itself' : on.length ? 'then it collapses' : `on row ${weakest.row}, the weakest`, fails ? 'bad' : '');
  const lowest = caps.reduce((a, c) => c.crack < a.crack ? c : a);
  read('rCrack', !glued ? 'No glue' : crack === 0 ? 'Already' : on.length ? kgText(total * crack) : kgText(lowest.crack), !glued ? 'joints just open' : on.length ? 'then a joint opens' : `on row ${lowest.row}, the weakest`, glued && cracked ? 'warn' : '');
  read('rPress', stress(st.press.v), `${share(st.press.v / (STRUCT.fc * 1000))} of the strength`, st.press.v > STRUCT.fc * 1000 ? 'bad' : '');
  read('rPull', st.pull.v > 0 ? stress(st.pull.v) : 'None', st.pull.v <= 0 ? 'pressed everywhere' : glued ? `${share(st.pull.v / (STRUCT.ft * 1000))} of the joints` : 'dry joints open here', st.pull.v > 0 && cracked ? 'warn' : '');
  drawGraphs(); AN.drawCapacity($('capCanvas'), caps, loads, color); $('capNote').textContent = 'The most each row can carry on its own, in kg.' + (glued ? ' The brighter part ends where the first joint cracks.' : '') + ' The white line is the load on it now. Click a bar to move the load.';
  if ($('strMore').open) {
    const P = now.best || now.crit, weight = N => kg(N) < 10 ? kg(N).toFixed(2) + ' kg' : kg(N).toFixed(0) + ' kg'; AN.drawForce($('forceCanvas'), A, now);
    $('strStats').innerHTML = statHTML([['Material', matName], ['Thickness', STRUCT.thick + ' mm'], ['Vault weight', weight(A.Wself)],
      ['Weakest row', weakest.kg ? `${weakest.row}: ${kgText(weakest.kg)}` : '–'], ['Shape safety, dry', self.gsf.toFixed(1)], ['Thinnest that stands', self.tMinMM.toFixed(1) + ' mm'],
      ['Push on each foot', P ? force(P.H * geo.width) : '–'], ['Lowest push', now.minH ? force(now.minH.H * geo.width) : '–'], ['Highest push', now.maxH ? force(now.maxH.H * geo.width) : '–'],
      ['Highest press', force(Math.max(...st.S) * geo.width)], ['Lowest press', force(Math.min(...st.S) * geo.width)], ['Joints', AN.JOINTS[STRUCT.joint].label.split(' – ')[0].split(' (')[0]]]);
  }
  if (!film) { const c = new THREE.Color(`rgb(${AN.RESULT[level]})`); mode === 'thrust' ? drawNetwork(L, c) : drawFaces(A, st, mode); drawLoads(A, loads, mode === 'thrust' ? hinges : [], c); }
  if (!film && shown === 'strength') $('legend3d').innerHTML = forceKey();
}
const share = f => (f * 100).toFixed(f < 0.1 ? 1 : 0) + ' %';
// ---------- thrust | compression | tension: one drawing and one graph, pointing at them reads the value there ----------
let mode = 'thrust', probe = null, grow = 1; const probeGroup = new THREE.Group(); scene.add(probeGroup);
const HELP = { thrust: 'The arch straightened out. The line must stay between the two edges. When it touches them in four places, the vault folds.',
  press: 'How hard the material is pressed together. The outer face is above the middle line, the inner face below it.',
  pull: 'Where the arch is pulled apart. The outer face is above the middle line, the inner face below it. Past the dashed line, a joint cracks.' };
function forceKey() {
  if (mode === 'thrust' || !ST) return 'The lines show how the weight travels to the floor. Click the vault to move the load';
  const v = ST.st[mode].v; if (v <= 0) return 'No tension: every joint is pressed together';
  return `<i class="ramp ${mode}"></i>0 to ${stress(mode === 'pull' && STRUCT.ft ? Math.min(v, STRUCT.ft * 1000) : v)}` + (mode === 'pull' && ST.cracked ? `<i style="background:${AN.rgb(AN.RESULT.bad)}"></i>${STRUCT.ft ? 'A joint cracks here' : 'A dry joint opens here'}` : '');
}
function drawGraphs() {
  if (!ST) return; const { A, L, hinges, loads, color, st, fails, cracked } = ST, stressed = mode !== 'thrust';
  ST.spots = AN.drawSection($('secCanvas'), A, L, { loads, hinges: stressed ? [] : hinges, color, stress: stressed ? st : null, mode, probe });
  if (stressed) AN.drawStress($('useCanvas'), st, mode, STRUCT.ft * 1000, { probe, grow }); else if (L) AN.drawUse($('useCanvas'), L, hinges, color, { probe, grow });
  $('useNote').textContent = mode === 'thrust' && fails ? 'Drawn at the moment it fails. ' + HELP.thrust : mode === 'pull' && !STRUCT.ft ? 'Where the arch is pulled apart. Dry joints hold no tension, so they open wherever this is above zero.' : HELP[mode] + (!stressed || !cracked ? '' : mode === 'press' ? ' Joints are open here, so the real pressure near them is higher.' : ' After the first crack the numbers are only a guide.');
  if (probe == null) { $('probeNote').innerHTML = 'Point at the drawing or the graph to read any place.'; return; }
  const row = ST.rowOf ??= A.c.map((_, k) => strengthBase().caps.reduce((a, c) => Math.abs(c.k - k) < Math.abs(a.k - k) ? c : a).row), face = v => v >= 0 ? `${stress(v)} pressed` : `${stress(-v)} <b>pulled</b>`;
  $('probeNote').innerHTML = `<b>Row ${row[probe]}</b> · outer face ${face(st.out[probe])} · inner face ${face(st.inn[probe])} · force ${force(st.S[probe] * geo.width)}`;
}
function setProbe(k) {
  if (k === probe || film) return; probe = k; wipe(probeGroup); drawGraphs(); if (k == null) return;
  const { A } = ST, ring = [[1, geo.yMin], [1, geo.yMax], [-1, geo.yMax], [-1, geo.yMin], [1, geo.yMin]].map(([s, y]) => toV([A.c[k][0] + s * (geo.thick / 2 + 0.012) * A.Nn[k][0], y, A.c[k][1] + s * (geo.thick / 2 + 0.012) * A.Nn[k][1]]));
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ring), new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true })); l.renderOrder = 7; probeGroup.add(l);
}
$('useCanvas').onpointermove = e => ST && setProbe(AN.graphJoint($('useCanvas'), e.clientX, ST.A.N));
$('secCanvas').onpointermove = e => { if (!ST?.spots) return; const b = $('secCanvas').getBoundingClientRect(), d = ST.spots.map(p => Math.hypot(p[0] - e.clientX + b.left, p[1] - e.clientY + b.top)), m = Math.min(...d); setProbe(m < 40 ? d.indexOf(m) : null); };
$('useCanvas').onpointerleave = $('secCanvas').onpointerleave = () => setProbe(null);
let growing = 0;
function setMode(m, redraw = true) {
  mode = m; document.querySelectorAll('[data-mode]').forEach(b => { b.classList.toggle('sel', b.dataset.mode === m); b.setAttribute('aria-pressed', b.dataset.mode === m); }); if (!redraw) return;
  stopFilm(); const mine = ++growing, t0 = performance.now(); grow = calm ? 1 : 0; structure();
  if (!calm) requestAnimationFrame(function step() { if (mine !== growing) return; const f = Math.min(1, (performance.now() - t0) / 600); grow = 1 - (1 - f) ** 3; drawGraphs(); if (f < 1) requestAnimationFrame(step); });      // the curve grows out of the middle line
}
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
$('strMore').ontoggle = () => { if (shown === 'strength') structure(); };
$('capCanvas').onclick = e => { const r = $('capCanvas').getBoundingClientRect(), row = Math.floor((e.clientX - r.left - 8) / ((r.width - 16) / data.rows)) + 1; if (row >= 1 && row <= data.rows) changeLoad(touched, { row }); };

// ---------- the failure film: calculated first (collapse.js), then played ----------
let engine = null, run = 0;
const physics = () => engine ??= import('https://unpkg.com/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs').then(async m => { const R = m.World ? m : m.default; await R.init(); return R; }).catch(e => { engine = null; throw e; });
function filmBar(f) {
  $('filmTime').max = f.end; $('filmTime').value = f.t; $('filmTime').setAttribute('aria-valuetext', f.t.toFixed(2) + ' seconds'); $('filmNote').textContent = `${f.t.toFixed(2)} s · ${f.phase}`;
  const word = f.playing ? 'Pause' : 'Play'; if ($('filmPlay').textContent !== word) $('filmPlay').textContent = word;
  document.querySelectorAll('[data-speed]').forEach(b => { const now = +b.dataset.speed === f.speed; if (b.getAttribute('aria-pressed') !== String(now)) { b.classList.toggle('primary', now); b.setAttribute('aria-pressed', now); } });
}
async function playFilm() {
  const { A, on, lim } = ST; if (!lim?.hinges.length) return; const mine = ++run, btn = $('failBtn'); btn.disabled = true; btn.textContent = 'Calculating…';
  const over = ASSUMED.over, heavy = on.map(l => ({ ...l, kg: l.kg * lim.factor })), pls = on.map(l => ({ ...l, kg: l.kg * lim.factor * over, W: l.W * lim.factor * over })), mech = AN.mechanism(A, lim.hinges, pls);
  growing++; grow = 1; setProbe(null); setMode('thrust', false);
  wipe(networkGroup); drawLoads(A, heavy, lim.hinges, new THREE.Color(`rgb(${AN.RESULT.bad})`));
  loadGroup.remove(...loadGroup.children.filter(o => o.isSprite)); const red = AN.rgb(AN.RESULT.bad);
  AN.drawSection($('secCanvas'), A, lim.line, { loads: heavy, hinges: lim.hinges, color: red }); AN.drawUse($('useCanvas'), lim.line, lim.hinges, red); $('useNote').textContent = 'Drawn at the moment it fails. ' + HELP.thrust;
  const along = ({ x, y }) => { let best = [Infinity, 0]; for (let i = 0; i < A.N; i++) { const a = A.c[i], b = A.c[i + 1], ux = b[0] - a[0], uz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (y - a[1]) * uz) / (ux * ux + uz * uz))), d = Math.hypot(a[0] + t * ux - x, a[1] + t * uz - y); if (d < best[0]) best = [d, i + t]; } return best[1]; };
  const tm = [...tileMeshes.values()], tiles = tm.map(m => { const { c, tile } = m.userData; return { pts: tile.c.map(p => toV(p).toArray()), c: c.toArray(), k: along(c), col: tile.col, len: tile.len_mm / 1000 }; });
  const bm = loadGroup.children.slice(), bars = bm.map((m, i) => ({ c: m.userData.c.toArray(), s: m.userData.s, width: geo.width, k: m.userData.k, kg: pls[i].kg }));
  try {
    const R = await physics(); if (mine !== run) return;
    const sim = await simulate(R, { A, hinges: lim.hinges, pls, mech, tiles, bars }, () => new Promise(r => setTimeout(() => r(mine === run), 0))); if (mine !== run) return;
    film = makePlayer(sim, [...tm, ...bm], hingeGroup.children, calm, filmBar); studio.collapse(film); colorTiles(); $('film').hidden = false; filmBar(film);
    studio.fly([1.15, 1.0, 3.1], [0, 0.5, -0.6], 1400); btn.disabled = false; btn.textContent = 'Build it again'; $('strVerdict').className = 'verdict bad';
    $('strVerdict').innerHTML = `<b>${on.length === 1 ? `Row ${on[0].row} fails at ${kgText(heavy[0].kg)}.` : `It fails when the loads reach ${kgText(heavy.reduce((a, l) => a + l.kg, 0))} in total.`}</b> It folds at 4 hinges for ${sim.letGo.toFixed(1)} s, then comes apart. Everything lies still after ${sim.end.toFixed(1)} s.`;
  } catch (e) { if (mine !== run) return; console.error(e); btn.disabled = false; stopFilm(); structure(); toast('The collapse could not be calculated. It needs the internet the first time.'); }
}
function stopFilm() {
  run++; $('failBtn').disabled = false; $('failBtn').textContent = 'Show how it fails'; $('film').hidden = true;
  if (!film) return; film = null; studio.collapse(null); wipe(loadGroup); wipe(hingeGroup); colorTiles();
}
$('failBtn').onclick = () => { if (film) { stopFilm(); structure(); } else playFilm(); };
$('filmPlay').onclick = () => film?.playing ? film.pause() : film?.play();
$('filmTime').oninput = e => film?.seek(+e.target.value);
document.querySelectorAll('[data-speed]').forEach(b => b.onclick = () => film?.play(+b.dataset.speed));
let panelW = 0;                                                   // only a new width needs a new drawing
new ResizeObserver(([e]) => { if (e.contentRect.width === panelW) return; panelW = e.contentRect.width; if (shown === 'accuracy') renderMap(); else if (shown === 'compare') renderCompare(); else structure(); }).observe(document.querySelector('.panel.right'));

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
  if (on) for (const [id, v] of [['livePick', hs.liveVoice], ['accentPick', hs.liveAccent], ['langPick', hs.liveLang]]) if (v && document.activeElement !== $(id)) { $(id).value = v; accentFits(); }      // changed in the headset, by voice for example
  $('liveInfo').textContent = 'Headset: ' + (!on ? 'not connected' : !hs.liveKey ? 'no Google key yet' : hs.voice === 'on' ? hs.liveStatus || 'key set' : 'key set – press Enable voice in the headset');
  $('sVoice').textContent = 'Voice: ' + (on ? (hs.voice === 'on' ? 'listening' + (hs.heard ? ' · heard: "' + hs.heard + '"' : '') : (hs.voiceStatus || 'off')) : '–');
  $('sMsg').textContent = on ? hs.msg : (connected() ? 'Connected – waiting for status…' : 'Waiting for the headset…');
  $('lockBtn').textContent = on && hs.locked ? 'Unlock' : 'Lock';
  $('allBtn').textContent = fwNow() > 0 && fwNow() < OUT ? (on && hs.showAll ? 'Hide the tiles' : 'Show the tiles') : on && hs.showAll ? 'Hide later arches' : 'Show all arches';
  $('recBtn').textContent = on && hs.recording ? 'Stop recording' : 'Record movement';
  document.querySelectorAll('[data-act=measure]').forEach(b => { b.textContent = placing(fwNow()) ? 'Check point' : 'Check tile'; });
  $('labelsBtn').textContent = 'Labels: ' + (on ? (hs.labels ? 'on' : 'off') : '–');
  if (on && hs.people !== peopleHs) { if (peopleHs !== null || hs.people) showPeople(!!hs.people); peopleHs = hs.people; }
  $('gridBtn').textContent = 'Floor grid: ' + (on ? (hs.grid ? 'on' : 'off') : '–');
  if (document.activeElement !== $('scalePick')) $('scalePick').value = String(on ? hs.scale : 1);
  $('sHeight').textContent = on && hs.height != null ? (hs.height > 0 ? '+' : '') + hs.height + ' mm' : on ? 'update the Quest page' : '–';
  const row = studio.demo === null ? hs?.row ?? localRow : data.order[Math.max(1, Math.min(studio.demo, data.order.length)) - 1];
  const fw = fwNow(); $('rowLabel').textContent = placing(fw) || fw === OUT ? STEPS[fw].name : archName(row);
  if (document.activeElement !== $('formPick')) $('formPick').value = fw;
  $('formSay').textContent = fw ? STEPS[fw].say : 'Shows the formwork here and in the headset, in the same place as the vault.'; renderForm();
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
const setRow = r => { studio.demo = null; if (!data.order.includes(r)) r = data.order[0]; if (connected() && hs) send({ type: 'row', row: r }); else { localRow = r; renderState(); } };
const go = d => { if (!fwNow()) return setRow(stepOn(0, hs?.row ?? localRow, d, data.order).row); if (connected() && hs) return send({ type: 'act', id: d > 0 ? 'rowNext' : 'rowPrev' }); const n = stepOn(localFw, localRow, d, data.order); setForm(n.fw, n.row); };      // formwork steps, then rows
$('rowPrev').onclick = () => go(-1);
$('rowNext').onclick = () => go(1);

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
studio.intro(...VIEWS.home); if (calm) { opening = false; colorTiles(); }      // start page, then the vault is scanned in the dark and the light comes up
window.__desk = { people, get replay() { return replay; }, get rec() { return open; }, bodyRec, cam, studio, renderer, scene, camera, data, geo, AN, show, structure, select, get results() { return results; }, get hs() { return hs; }, get link() { return link; }, code, VERSION };
