// Catalan Vault AR – laptop control app.
// Live link to the Quest page (6-digit code), remote control of placement/rows/checks,
// settings editor, 3D overview of the vault with check status, per-tile deviation heat map,
// results list and exports for Rhino.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VERSION, toV, STATUS_COLOR, loadSettings, saveSettings, loadData, tileInfo, heatMesh,
  checksJSON, checksCSV, download } from './core.js?v=6';
import { host } from './sync.js?v=3';
import { createLaptopVoice, VOICES } from './laptopvoice.js?v=12';
import * as AN from './analysis.js?v=2';
const MODELS = { sonnet: { label: 'Sonnet 5.5 – fast (default)' }, haiku: { label: 'Haiku 5.5 – fastest, simpler answers' }, opus: { label: 'Opus 5.5 – deepest, slowest' } };   // same keys as assistant.js

const $ = id => document.getElementById(id);
const data = await loadData();
let settings = loadSettings();
let results = JSON.parse(localStorage.getItem('vaultAR.desk.checks') || '[]');
let hs = null, selected = null, localRow = 1, gotSettings = false;
const fmt = (v, d = 1) => (v >= 0 ? '+' : '') + Number(v).toFixed(d);
const geo = AN.geometry(data);                                   // unrolled surface + arch section
let shown = localStorage.getItem('vaultAR.desk.show') || 'status';   // what the right strip shows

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
  const txt = { waiting: 'waiting for headset', connected: 'headset connected', reconnecting: 'reconnecting…',
    'code-in-use': 'code already in use – another window open?', error: 'link error – retrying' }[s] || s;
  p.textContent = txt; p.className = 'pill ' + (s === 'connected' ? 'on' : s === 'waiting' ? 'warn' : s === 'reconnecting' ? 'warn' : 'bad');
  const tag = $('linkTag'); if (tag) { tag.textContent = s === 'connected' ? 'connected' : s === 'waiting' ? 'waiting' : s; tag.className = 'tag ' + p.className; }
  if (s !== 'connected') { hs = null; gotSettings = false; renderState(); }
}
try {
  link = await host(code, {
    onStatus: linkStatus,
    onJoin: c => { c.send({ type: 'hello' }); setTimeout(() => { lv?.announce(); c.send({ type: 'claudeModel', model: localStorage.getItem('vaultAR.desk.model') || 'sonnet' }); try { c.send({ type: 'struct', struct: STRUCT }); } catch (e) { } }, 300); },
    onMessage: m => {
      if (m.type === 'state') { hs = m.state; if (!gotSettings && hs.settings) { settings = { ...settings, ...hs.settings }; saveSettings(settings); fillSettings(); gotSettings = true; setTimeout(() => applyTolerances(false), 0); } renderState(); }
      if (m.type === 'results') { results = m.results; saveLocal(); if (selected && !results.find(r => r.tile === selected)) selected = null; refreshAll(); }
      if (m.type === 'chat') { chat.push(m); renderChat(); }
      if (m.type === 'struct') receiveStruct(m.struct);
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
let chat = [];
function renderChat() {
  const esc = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  document.getElementById('chatLog').innerHTML = chat.slice(-20).reverse().map(c => `<p style="margin:6px 0"><b>You:</b> ${esc(c.q)}<br><b>Claude:</b> ${esc(c.a)}${c.secs != null ? ` <span style="opacity:.6">(started speaking after ${c.secs} s)</span>` : ''}</p>`).join('');
}
document.getElementById('claudeKey').value = localStorage.getItem(KEYSTORE) || '';
document.getElementById('sendKey').onclick = () => {
  const k = document.getElementById('claudeKey').value.trim();
  if (!k) { toast('Paste the API key first.'); return; }
  localStorage.setItem(KEYSTORE, k);
  if (!link) { toast('Key saved on the laptop. Connect the headset, then press Send again.'); return; }
  send({ type: 'claudeKey', key: k }); toast('Key sent to the headset.');
};
{
  const box = document.getElementById('spotifyId');
  box.value = localStorage.getItem('vaultAR.desk.spotifyId') || '';
  document.getElementById('sendSpotify').onclick = () => {
    const id = box.value.trim();
    if (!/^[0-9a-f]{32}$/i.test(id)) { toast('That does not look like a Client ID (32 letters/numbers, from the Spotify app page).'); return; }
    localStorage.setItem('vaultAR.desk.spotifyId', id);
    if (!hs) { toast('Saved on the laptop. Connect the headset, then press Send again.'); return; }
    send({ type: 'spotifyId', id }); toast('Client ID sent. In the headset press <b>Connect Spotify</b> and log in once.');
  };
}
document.getElementById('forgetKey').onclick = () => { send({ type: 'claudeKey', key: '' }); toast('Key removed from the headset.'); };
const askNow = () => { const i = document.getElementById('askText'); if (!i.value.trim()) return; if (!link) { toast('Connect the headset first.'); return; } send({ type: 'ask', text: i.value.trim() }); i.value = ''; };
document.getElementById('askBtn').onclick = askNow;
document.getElementById('askText').onkeydown = e => { if (e.key === 'Enter') askNow(); };
const connected = () => !!link?.connected;

// ---------- 3D view ----------
const view = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(devicePixelRatio);
view.prepend(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 50);
camera.position.set(2.6, 2.0, 2.2);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.5, -0.6); controls.update();
scene.add(new THREE.HemisphereLight(0xffffff, 0x3a4048, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(2, 4, 3); scene.add(sun);
// floor grid: turquoise every 10 cm, white every 50 cm, centred under the vault
const gridFine = new THREE.GridHelper(6, 60, 0x2ee6d6, 0x2ee6d6); gridFine.material.transparent = true; gridFine.material.opacity = 0.22;
const grid = new THREE.GridHelper(6, 12, 0xffffff, 0xffffff); grid.material.transparent = true; grid.material.opacity = 0.45;
for (const g of [gridFine, grid]) { g.position.set(0, 0, -0.595); g.material.depthWrite = false; scene.add(g); }
function sprite(text, color, h = 0.07) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = color; g.font = 'bold 96px Segoe UI'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 70);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false })); sp.scale.set(h, h, 1); return sp;
}
for (const [k, p] of Object.entries(data.setoutV)) {
  const s = sprite(k, '#ff6b60'); s.position.copy(p).add(new THREE.Vector3(0, 0.06, 0)); scene.add(s);
  const m = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.03, 24), new THREE.MeshBasicMaterial({ color: 0xff4b3e, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.copy(p).setY(0.001); scene.add(m);
}
const footMat = new THREE.LineBasicMaterial({ color: 0xff4b3e });
for (const [a, b] of [['A', 'B'], ['C', 'D']]) scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([data.setoutV[a], data.setoutV[b]]), footMat));

const FACES = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
const tileMeshes = new Map();
for (const t of data.tiles) {
  const p = t.c.map(toV), pos = [];
  for (const [a, b, c, d] of FACES) pos.push(...[p[a], p[b], p[c], p[a], p[c], p[d]].flatMap(v => v.toArray()));
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x6b7580, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x9aa5b1, transparent: true, opacity: 0.5 }));
  mesh.add(edges); mesh.userData = { tile: t, edges }; scene.add(mesh); tileMeshes.set(t.name, mesh);
}
const heatGroup = new THREE.Group(); scene.add(heatGroup);

const networkGroup = new THREE.Group(); scene.add(networkGroup);
let tintTiles = localStorage.getItem('vaultAR.desk.tint') !== '0';
function colorTiles() {
  const row = hs?.row ?? localRow;
  const byTile = Object.fromEntries(results.map(r => [r.tile, r]));
  const mapMode = tintTiles && ['status', 'heat', 'colour', 'magnitude'].includes(shown) ? shown : null;
  const structural = shown === 'tna' || shown === 'load';
  for (const [name, mesh] of tileMeshes) {
    const t = mesh.userData.tile, r = byTile[name], mat = mesh.material, em = mesh.userData.edges.material;
    if (structural) { mat.color.set(0x8a95a1); mat.opacity = 0.16; }
    else if (mapMode && r) {
      const c = mapMode === 'status' ? AN.STATUS_RGB[r.status] : mapMode === 'colour' ? AN.divRGB(r.devN.reduce((a, v) => a + v, 0) / r.devN.length, settings)
        : AN.heatRGB(mapMode === 'magnitude' ? AN.magnitude(r) : r.maxMM, settings);
      mat.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace); mat.opacity = 0.9;
    }
    else if (mapMode) { mat.color.set(0x4a535d); mat.opacity = 0.25; }
    else if (r) { mat.color.set(STATUS_COLOR[r.status]); mat.opacity = 0.35; }
    else if (t.row === row) { mat.color.set(0x3d8bfd); mat.opacity = 0.55; }
    else if (t.row < row) { mat.color.set(0x8a95a1); mat.opacity = 0.45; }
    else { mat.color.set(0x6b7580); mat.opacity = 0.12; }
    const sel = name === selected;
    em.color.set(sel ? 0xffffff : 0x9aa5b1); em.opacity = sel ? 1 : (mapMode || structural || t.row <= row || r ? 0.5 : 0.15);
  }
  heatGroup.clear();
  if (!mapMode && !structural) for (const r of results) { const m = heatMesh(data, r, settings, 0.003); if (m) { m.material.opacity = r.tile === selected ? 1 : 0.8; heatGroup.add(m); } }
  heatGroup.visible = !structural;
  $('legend3d').style.display = mapMode || structural ? 'none' : '';
  const badge = $('mapBadge');
  badge.style.display = mapMode || structural ? 'block' : 'none';
  badge.textContent = mapMode ? AN.MAPS[mapMode].title + ' on the tiles' : structural ? 'Thrust network: lines of thrust in every strip of the vault' : '';
}
// thrust network in 3D: the line of thrust repeated across the width + cross ties
function drawNetwork(line, col = 0xffd60a) {
  networkGroup.clear();
  if (!line) return;
  const ys = Array.from({ length: 8 }, (_, i) => geo.yMin + geo.width * i / 7);
  const mat = new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.95 });
  const tie = new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.35 });
  for (const y of ys) networkGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(line.pts.map(p => toV([p[0], y, p[1]]))), mat));
  for (let k = 0; k < line.pts.length; k += 5) networkGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ys.map(y => toV([line.pts[k][0], y, line.pts[k][1]]))), tie));
  networkGroup.renderOrder = 5;
}
// picking
let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
  const rect = renderer.domElement.getBoundingClientRect();
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1), camera);
  const hit = ray.intersectObjects([...tileMeshes.values()], false)[0];
  if (hit) select(hit.object.userData.tile.name);
});
new ResizeObserver(() => {
  const w = view.clientWidth, h = view.clientHeight;
  renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
}).observe(view);
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
// view buttons
const VIEWS = { home: [[2.6, 2.0, 2.2], [0, 0.5, -0.6]], side: [[0, 0.62, 3.1], [0, 0.6, -0.6]], top: [[0, 3.6, -0.58], [0, 0, -0.6]] };
function setView(k) { const [p, t] = VIEWS[k]; camera.position.set(...p); controls.target.set(...t); controls.update(); }
$('viewReset').onclick = () => setView('home'); $('viewSide').onclick = () => setView('side'); $('viewTop').onclick = () => setView('top');
$('viewMap').classList.toggle('on', tintTiles);
$('viewMap').onclick = () => { tintTiles = !tintTiles; localStorage.setItem('vaultAR.desk.tint', tintTiles ? '1' : '0'); $('viewMap').classList.toggle('on', tintTiles); colorTiles(); };

// ---------- heat map (2D) ----------
const STOPS = () => [[0, [46, 230, 107]], [settings.okMM, [255, 214, 10]], [settings.warnMM, [255, 140, 0]], [settings.warnMM * 2, [255, 59, 48]]];
function heatRGB(mm, stops) {
  mm = Math.abs(mm);
  for (let i = 1; i < stops.length; i++) if (mm <= stops[i][0]) {
    const [a, ca] = stops[i - 1], [b, cb] = stops[i], f = (mm - a) / (b - a || 1);
    return ca.map((v, k) => v + (cb[k] - v) * f);
  }
  return stops[stops.length - 1][1];
}
function drawHeat(r) {
  const cv = $('heat'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  const t = data.byName[r.tile], info = tileInfo(t);
  const flipU = info.c[0].z > info.c[1].z;           // left = lower end
  const flipV = info.c[0].y > info.c[3].y;           // bottom = A–C side
  const x0 = 70, y0 = 40, w = W - 110, h = Math.min(H - 130, w * (r.nv - 1) / (r.nu - 1) * 1.6);
  const stops = STOPS(), img = g.createImageData(w, h);
  const val = (i, j) => r.dev[j * r.nu + i];
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    let u = px / (w - 1), v = 1 - py / (h - 1);
    if (flipU) u = 1 - u; if (flipV) v = 1 - v;
    const fi = u * (r.nu - 1), fj = v * (r.nv - 1), i = Math.min(r.nu - 2, Math.floor(fi)), j = Math.min(r.nv - 2, Math.floor(fj));
    const a = fi - i, b = fj - j;
    const d = val(i, j) * (1 - a) * (1 - b) + val(i + 1, j) * a * (1 - b) + val(i + 1, j + 1) * a * b + val(i, j + 1) * (1 - a) * b;
    const c = heatRGB(d, stops), k = (py * w + px) * 4;
    img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255;
  }
  g.putImageData(img, x0, y0);
  // 50 mm grid
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1;
  const L = (r.nu - 1) * r.spacing, Wd = (r.nv - 1) * r.spacing;
  for (let s = 50; s < L; s += 50) { const x = x0 + w * s / L; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + h); g.stroke(); }
  for (let s = 50; s < Wd; s += 50) { const y = y0 + h * s / Wd; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + w, y); g.stroke(); }
  g.strokeStyle = '#e7ecf1'; g.lineWidth = 2; g.strokeRect(x0, y0, w, h);
  // worst point
  let mk = 0; r.dev.forEach((d, k) => { if (d > r.dev[mk]) mk = k; });
  let mu = (mk % r.nu) / (r.nu - 1), mv = Math.floor(mk / r.nu) / (r.nv - 1);
  if (flipU) mu = 1 - mu; if (flipV) mv = 1 - mv;
  const wx = x0 + mu * w, wy = y0 + (1 - mv) * h;
  g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(wx, wy, 11, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#fff'; g.font = '600 20px Segoe UI'; g.textAlign = wx > x0 + w / 2 ? 'right' : 'left';
  g.fillText(`${r.maxMM} mm`, wx + (wx > x0 + w / 2 ? -16 : 16), wy - 14);
  // corner values (signed: + = above the design surface)
  g.font = '600 17px Segoe UI'; g.fillStyle = '#0b0e12';
  const corner = (i, j, x, y, al) => { const k = j * r.nu + i; g.textAlign = al; g.fillText(fmt(r.devN[k]), x, y); };
  const I = u => (flipU ? 1 - u : u) * (r.nu - 1), J = v => (flipV ? 1 - v : v) * (r.nv - 1);
  corner(I(0), J(1), x0 + 6, y0 + 22, 'left'); corner(I(1), J(1), x0 + w - 6, y0 + 22, 'right');
  corner(I(0), J(0), x0 + 6, y0 + h - 8, 'left'); corner(I(1), J(0), x0 + w - 6, y0 + h - 8, 'right');
  // labels
  g.fillStyle = '#8d99a6'; g.font = '16px Segoe UI'; g.textAlign = 'center';
  g.fillText('B–D side', x0 + w / 2, y0 - 12); g.fillText('A–C side', x0 + w / 2, y0 + h + 22);
  g.save(); g.translate(x0 - 18, y0 + h / 2); g.rotate(-Math.PI / 2); g.fillText('lower end', 0, 0); g.restore();
  g.save(); g.translate(x0 + w + 22, y0 + h / 2); g.rotate(Math.PI / 2); g.fillText('upper end', 0, 0); g.restore();
  // legend
  const ly = y0 + h + 46, lw = w, max = settings.warnMM * 2;
  for (let px = 0; px < lw; px++) { const c = heatRGB(px / lw * max, stops); g.fillStyle = `rgb(${c.join(',')})`; g.fillRect(x0 + px, ly, 1, 14); }
  g.fillStyle = '#8d99a6'; g.font = '14px Segoe UI'; g.textAlign = 'center';
  for (const v of [0, settings.okMM, settings.warnMM, max]) g.fillText(v + ' mm', x0 + lw * v / max, ly + 32);
  g.textAlign = 'left'; g.fillText('deviation from design (numbers at corners: + above / − below the design face)', x0, ly + 52);
}

// ---------- panels ----------
function select(name) { selected = name; refreshAll(); }

// ---------- right strip: what is shown ----------
const MAP_MODES = ['status', 'heat', 'colour', 'magnitude'];
function show(what) {
  shown = what; localStorage.setItem('vaultAR.desk.show', what);
  const pane = MAP_MODES.includes(what) ? 'map' : what;
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('sel', p.dataset.pane === pane));
  document.querySelectorAll('[data-show]').forEach(b => b.classList.toggle('sel', b.dataset.show === what));
  $('viewMap').style.display = MAP_MODES.includes(what) ? '' : 'none';
  if (what === 'tna' || what === 'load') structure(); else drawNetwork(null);
  refreshAll();
}
document.querySelectorAll('[data-show]').forEach(b => b.onclick = () => show(b.dataset.show));

// surface maps
let hits = [];
function renderMap() {
  if (!MAP_MODES.includes(shown)) return;
  const m = AN.MAPS[shown]; $('mapTitle').textContent = m.title; $('mapWhat').textContent = m.what;
  hits = AN.drawMap($('mapCanvas'), geo, shown, results, settings, selected);
  const st = AN.mapStats(results, data, shown);
  const cells = shown === 'status' ? [['Tiles checked', st.checked], ['OK', st.OK], ['CHECK', st.CHECK], ['FIX', st.FIX], ['Mean deviation', st.meanDev], ['Worst', st.maxDev]]
    : shown === 'heat' ? [['Tiles checked', st.checked], ['Mean deviation', st.meanDev], ['Worst', st.maxDev]]
    : shown === 'colour' ? [['Tiles checked', st.checked], ['Highest above', st.above], ['Deepest below', st.below]]
    : [['Tiles checked', st.checked], ['Mean displacement', st.meanMag], ['Largest', st.maxMag]];
  $('mapStats').innerHTML = cells.map(([k, v]) => `<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('');
  const v = $('mapVerdict');
  if (!results.length) { v.className = 'verdict'; v.innerHTML = 'No tiles checked yet. In the headset press <b>Check tile</b> and touch the 4 top corners of a laid tile – it appears here in colour.'; }
  else if (st.FIX) { v.className = 'verdict bad'; v.innerHTML = `<b>${st.FIX} tile${st.FIX > 1 ? 's need' : ' needs'} fixing</b> – click one to see what to do.`; }
  else if (st.CHECK) { v.className = 'verdict warn'; v.innerHTML = `<b>${st.CHECK} tile${st.CHECK > 1 ? 's are' : ' is'} close to the limit</b>, the rest are within tolerance.`; }
  else { v.className = 'verdict good'; v.innerHTML = '<b>All checked tiles are within tolerance.</b>'; }
}
const mapCv = $('mapCanvas');
mapCv.onclick = e => { const r = mapCv.getBoundingClientRect(), n = AN.pickHit(hits, e.clientX - r.left, e.clientY - r.top); if (n) select(n); };
mapCv.onmousemove = e => {
  const r = mapCv.getBoundingClientRect(), n = AN.pickHit(hits, e.clientX - r.left, e.clientY - r.top);
  const c = n && results.find(x => x.tile === n);
  $('mapHover').innerHTML = !n ? 'The vault surface unrolled flat: left = A–B foot, right = C–D foot, crown in the middle. Click a tile to see it.'
    : c ? `<b>${n}</b> · <span class="badge ${c.status}">${c.status}</span> worst ${c.maxMM} mm · moved ${AN.magnitude(c).toFixed(1)} mm (X ${fmt(c.dx)} Y ${fmt(c.dy)} Z ${fmt(c.dz)}) · ${c.advice}`
    : `<b>${n}</b> · not checked yet`;
};

// thrust network + load
// material: drives density, thickness, strength, joints and the deviation tolerances
const tileLayer = +(geo.thick * 1000).toFixed(1);
const presetOf = key => { const m = AN.MATERIALS[key] || AN.MATERIALS.tile; return { material: key, layerMM: m.layerMM ?? tileLayer, density: m.density, fc: m.fc, joint: m.joint, ft: AN.JOINTS[m.joint].ft, tol: m.tol.slice() }; };
const STRUCT = { ...presetOf('tile'), layers: 1, loadRow: 3, loadKg: 5, ...JSON.parse(localStorage.getItem('vaultAR.desk.struct') || '{}') };
if (STRUCT.thick == null || STRUCT.layers) STRUCT.thick = +(STRUCT.layers * STRUCT.layerMM).toFixed(1);
$('material').innerHTML = Object.entries(AN.MATERIALS).map(([k, m]) => `<option value="${k}">${m.label}</option>`).join('');
$('joint').innerHTML = Object.entries(AN.JOINTS).map(([k, j]) => `<option value="${k}">${j.label}</option>`).join('');
$('loadRow').innerHTML = Array.from({ length: data.rows }, (_, i) => `<option value="${i + 1}">row ${i + 1}</option>`).join('');
const fillStruct = () => {
  const m = AN.MATERIALS[STRUCT.material];
  $('material').value = STRUCT.material; $('matNote').textContent = m.note; $('matTag').textContent = m.label.split(' (')[0].replace('…', '');
  $('layers').value = String(STRUCT.layers); $('layerMM').value = STRUCT.layerMM; $('thick').value = STRUCT.thick; $('density').value = STRUCT.density;
  $('fc').value = STRUCT.fc; $('ft').value = STRUCT.ft; $('joint').value = STRUCT.joint;
  [$('mOk').value, $('mWarn').value, $('mOkDeg').value, $('mWarnDeg').value] = STRUCT.tol;
  $('loadRow').value = STRUCT.loadRow; $('loadKg').value = STRUCT.loadKg;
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
  localStorage.setItem('vaultAR.desk.struct', JSON.stringify(STRUCT)); capCache = null; fillStruct(); if (shown === 'tna' || shown === 'load') structure();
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
$('loadRow').onchange = () => { STRUCT.loadRow = +$('loadRow').value; saveStruct(); };
$('loadKg').onchange = () => { const v = num('loadKg', 0); if (v != null) STRUCT.loadKg = v; saveStruct(); };
fillStruct();let capCache = null;
const kg = N => N * geo.width / 9.81;                            // N per m strip -> kg over the full width
const force = N => N >= 1000 ? (N / 1000).toFixed(2) + ' kN' : N >= 10 ? N.toFixed(0) + ' N' : N.toFixed(1) + ' N';   // total over the width
const stress = kPa => kPa >= 1000 ? (kPa / 1000).toFixed(2) + ' MPa' : kPa >= 1 ? kPa.toFixed(0) + ' kPa' : (kPa * 1000).toFixed(0) + ' Pa';
const statHTML = cells => cells.map(([k, v]) => `<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('');
function structure() {
  const A = AN.archSetup(geo, { thickMM: STRUCT.thick, density: STRUCT.density, fc: STRUCT.fc, ft: STRUCT.ft });
  const matName = AN.MATERIALS[STRUCT.material].label.split(' (')[0], jointName = AN.JOINTS[STRUCT.joint].label.split(' (')[0].split(' –')[0].toLowerCase();
  const self = AN.analyse(A);
  if (shown === 'tna') {
    AN.drawSection($('tnaCanvas'), A, self, { height: 290 });
    AN.drawForce($('forceCanvas'), A, self);
    const L = self.best || self.crit;
    $('tnaStats').innerHTML = statHTML([
      ['Material', matName], ['Thickness', STRUCT.thick + ' mm'], ['Self-weight', kg(A.Wself) < 10 ? kg(A.Wself).toFixed(2) + ' kg' : kg(A.Wself).toFixed(0) + ' kg'],
      ['Safety factor (shape)', self.gsf.toFixed(2)], ['Strength used', self.crushUse != null ? (self.crushUse * 100).toFixed(self.crushUse < 0.01 ? 2 : 0) + ' %' : '–'], ['Joints', jointName],
      ['Thrust H min', self.minH ? force(self.minH.H * geo.width) : '–'], ['Thrust H max', self.maxH ? force(self.maxH.H * geo.width) : '–'],
      ['Needs at least', self.tMinMM.toFixed(1) + ' mm'],
      ['Push on each foot', L ? force(L.H * geo.width) + ' sideways' : '–'], ['Weight on each foot', L ? force(L.V * geo.width) : '–'],
      ['Stress (average)', self.maxStressKPa ? stress(self.maxStressKPa) : '–'],
    ]);
    const v = $('tnaVerdict');
    if (self.safe && self.geomSafe && self.gsf >= 2) { v.className = 'verdict good'; v.innerHTML = `<b>Safe under its own weight</b> – the shape alone gives a safety factor of ${self.gsf.toFixed(2)}, and the ${matName.toLowerCase()} uses only ${(self.crushUse * 100).toFixed(1)} % of its strength.`; }
    else if (self.safe && self.geomSafe) { v.className = 'verdict warn'; v.innerHTML = `<b>Stands, but with little margin</b> (safety factor ${self.gsf.toFixed(2)}; about 2 or more is usual). Lines of thrust fit between the green (lowest thrust) and red (highest thrust) dashed lines.${A.Mt ? ` The ${jointName} joints add some extra help.` : ''}`; }
    else if (self.safe) { v.className = 'verdict warn'; v.innerHTML = `<b>Stands only because the joints are connected</b> (${jointName}). With dry joints no line of thrust would fit in ${STRUCT.thick} mm – the shape needs ${self.tMinMM.toFixed(1)} mm. Where the line leaves the material the joints work in bending; if they fail (humidity, peeling glue) it would fold.`; }
    else if (self.crushLimited) { v.className = 'verdict bad'; v.innerHTML = `<b>The ${matName.toLowerCase()} would crush</b> – a line of thrust exists, but the force is more than ${STRUCT.fc} MPa × ${STRUCT.thick} mm can take. Use a thicker or stronger material.`; }
    else { v.className = 'verdict bad'; v.innerHTML = `<b>No line of thrust fits inside ${STRUCT.thick} mm</b>${A.Mt ? `, even with the ${jointName} joints` : ''}. This shape needs at least <b>${self.tMinMM.toFixed(1)} mm</b> with dry joints (safety factor now ${self.gsf.toFixed(2)}). Add layers or use stronger connections (glue).`; }    drawNetwork(L, self.safe ? 0xffd60a : 0xff4b3e);
  }
  if (shown === 'load') {
    if (!capCache) capCache = Array.from({ length: data.rows }, (_, i) => { const k = AN.jointOfRow(A, data, i + 1); if (k == null) return null; const foot = k <= 2 || k >= A.N - 2; return { row: i + 1, k, foot, kg: foot ? Infinity : kg(AN.capacityAt(A, k)) }; }).filter(Boolean);
    AN.drawCapacity($('capCanvas'), capCache, STRUCT.loadRow);
    const k = AN.jointOfRow(A, data, STRUCT.loadRow), W = STRUCT.loadKg * 9.81 / geo.width;
    const res = AN.analyse(A, { k, W });
    AN.drawSection($('loadCanvas'), A, res, { height: 260, point: { k, label: `${STRUCT.loadKg} kg on row ${STRUCT.loadRow}` }, showRange: false });
    const capHere = capCache.find(c => c.row === STRUCT.loadRow)?.kg ?? 0, weakest = capCache.filter(c => !c.foot).reduce((a, c) => (!a || c.kg < a.kg ? c : a), null), onFoot = capCache.find(c => c.row === STRUCT.loadRow)?.foot;
    $('loadStats').innerHTML = statHTML([
      ['Test load', STRUCT.loadKg + ' kg'], ['Most on row ' + STRUCT.loadRow, onFoot ? 'on the foot' : capHere.toFixed(1) + ' kg'], ['Weakest row', weakest ? `row ${weakest.row}: ${weakest.kg.toFixed(1)} kg` : '–'],
      ['Material', matName], ['Self-weight', kg(A.Wself) < 10 ? kg(A.Wself).toFixed(2) + ' kg' : kg(A.Wself).toFixed(0) + ' kg'], ['Strength used', res.crushUse != null ? (res.crushUse * 100).toFixed(res.crushUse < 0.01 ? 2 : 0) + ' %' : '–'],
    ]);
    const v = $('loadVerdict');
    if (!self.safe) { v.className = 'verdict bad'; v.innerHTML = `<b>Already at the limit under its own weight</b> in ${matName.toLowerCase()} at ${STRUCT.thick} mm, so it has no spare capacity for extra load. Add layers, or choose glued joints / a stronger material in the Material card.`; }
    else if (onFoot) { v.className = 'verdict good'; v.innerHTML = `<b>Row ${STRUCT.loadRow} sits on the foot</b> – a load there goes straight into the floor and does not bend the arch. Put the test load on a row higher up.`; }
    else if (res.safe) { v.className = 'verdict ' + (STRUCT.loadKg <= capHere / 2 ? 'good' : 'warn'); v.innerHTML = `<b>${STRUCT.loadKg} kg on row ${STRUCT.loadRow} is carried</b> – a line of thrust still fits (yellow). It would collapse at about <b>${capHere.toFixed(1)} kg</b> there${STRUCT.loadKg > capHere / 2 ? '; that is less than a safety factor of 2 – keep loads smaller' : ''}.`; }
    else { v.className = 'verdict bad'; v.innerHTML = `<b>${STRUCT.loadKg} kg on row ${STRUCT.loadRow} is too much</b> – ${res.crushLimited ? 'the material would crush under it' : 'no line of thrust fits any more (the red line leaves the material), so it would fold at hinges'}. Limit there: about <b>${capHere.toFixed(1)} kg</b>.`; }
    drawNetwork(res.best || res.crit, res.safe ? 0xffd60a : 0xff4b3e);
  }
}
$('capCanvas').onclick = e => {
  if (!capCache?.length) return;
  const r = $('capCanvas').getBoundingClientRect(), bw = (r.width - 50) / capCache.length, i = Math.floor((e.clientX - r.left - 40) / bw);
  if (capCache[i]) { STRUCT.loadRow = capCache[i].row; fillStruct(); localStorage.setItem('vaultAR.desk.struct', JSON.stringify(STRUCT)); structure(); }
};
new ResizeObserver(() => { if (MAP_MODES.includes(shown)) renderMap(); else if (shown === 'tna' || shown === 'load') structure(); }).observe(document.querySelector('aside.right'));

// left strip: remember which sections are open
const OPEN = JSON.parse(localStorage.getItem('vaultAR.desk.open') || '{}');
document.querySelectorAll('details[data-sec]').forEach(d => {
  if (d.dataset.sec in OPEN) d.open = OPEN[d.dataset.sec];
  d.ontoggle = () => { OPEN[d.dataset.sec] = d.open; localStorage.setItem('vaultAR.desk.open', JSON.stringify(OPEN)); };
});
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
  $('aDelta').textContent = `${fmt(r.dAngle)}° / ${fmt(r.dTwist)}°`;
  $('dMax').textContent = r.maxMM + ' mm'; $('dRms').textContent = r.rmsMM + ' mm';
  $('dTouch').textContent = (r.touchMM <= 4 ? 'good ' : 'poor ') + '±' + r.touchMM + ' mm' + (r.badTouch ? ' – a touch slipped ' + r.slipMM + ' mm' : '');
  $('dUnc').textContent = r.uncMM != null ? `±${r.uncMM} mm${r.sure === false ? ' – borderline' : ''}` : '– (older check)';
  $('dUnc').style.color = r.sure === false ? 'var(--check)' : '';
  $('dWarp').textContent = r.warpMM != null ? fmt(r.warpMM) + ' mm' : (r.nCorners === 3 ? 'only 3 corners' : '–');
  $('dPlaced').textContent = r.placed === 'free' ? 'placed by you' : r.placed === 'quick' ? 'quick placement ⚠' : r.placed === 'marks' ? 'A·B·C·D marks' : '–';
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
    `<td><button class="x" data-del="${r.id}" title="delete">✕</button></td></tr>`).join('')
    : '<tr><td colspan="8" class="empty">No tile checks yet.</td></tr>';
}
$('tbody').onclick = e => {
  const del = e.target.closest('[data-del]');
  if (del) { const id = del.dataset.del; results = results.filter(r => r.id !== id); saveLocal(); send({ type: 'delete', id }); refreshAll(); return; }
  const tr = e.target.closest('tr[data-t]'); if (tr) select(tr.dataset.t);
};
function renderState() {
  { const el = document.getElementById('spotifyInfo'); if (el) el.textContent = 'Headset: ' + (!hs ? 'not connected' : hs.spotify || 'old page – reload it'); }
  const on = connected() && hs;
  document.querySelectorAll('button.r').forEach(b => { b.disabled = !on; });
  $('xrPill').textContent = 'headset: ' + (on ? (hs.inXR ? 'in AR' : 'page open') : '–'); $('xrPill').className = 'pill ' + (on && hs.inXR ? 'on' : '');
  $('lockPill').textContent = 'placement: ' + (on ? (hs.locked ? 'LOCKED' : hs.aligned ? 'aligned, unlocked' : 'not aligned') : '–');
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
  $('sVoice').textContent = 'Voice: ' + (on ? (hs.voice === 'on' ? 'listening' + (hs.heard ? ' · heard: "' + hs.heard + '"' : '') : (hs.voiceStatus || 'off')) : '–');
  $('sMsg').textContent = on ? hs.msg : (connected() ? 'Connected – waiting for status…' : 'Waiting for the headset…');
  $('lockBtn').textContent = on && hs.locked ? 'Unlock' : 'Lock';
  $('allBtn').textContent = on && hs.showAll ? 'Hide later rows' : 'Show all rows';
  $('labelsBtn').textContent = 'Labels: ' + (on ? (hs.labels ? 'on' : 'off') : '–');
  $('gridBtn').textContent = 'Floor grid: ' + (on ? (hs.grid ? 'on' : 'off') : '–');
  if (document.activeElement !== $('scalePick')) $('scalePick').value = String(on ? hs.scale : 1);
  $('sHeight').textContent = on && hs.height != null ? (hs.height > 0 ? '+' : '') + hs.height + ' mm' : on ? 'update the Quest page' : '–';
  const row = hs?.row ?? localRow;
  $('rowLabel').textContent = `Row ${row} / ${data.rows}`;
  $('tipInfo').textContent = on ? 'Tip offset (mm): ' + ['left', 'right'].map(h => `${h} ${(hs.settings?.tip?.[h] || []).map(v => (v * 1000).toFixed(0)).join(', ')}`).join(' · ') : '';
  colorTiles();
}
function refreshAll() { renderTable(); renderDetail(); colorTiles(); renderMap(); }

document.querySelectorAll('[data-act]').forEach(b => b.onclick = () => send({ type: 'act', id: b.dataset.act }));
document.querySelectorAll('[data-act2]').forEach(b => b.onclick = () => send({ type: b.dataset.act2 }));
document.querySelectorAll('[data-nudge]').forEach(b => b.onclick = () => {
  const [sx, sy] = b.dataset.nudge.split(',').map(Number), st = +$('step').value;
  send({ type: 'nudge', dx: sx * st, dz: sy * st });
});
document.querySelectorAll('[data-rot]').forEach(b => b.onclick = () => send({ type: 'nudge', rot: +b.dataset.rot * +$('rstep').value }));
document.querySelectorAll('[data-hgt]').forEach(b => b.onclick = () => send({ type: 'nudge', dy: +b.dataset.hgt * +$('step').value }));
$('scalePick').onchange = () => send({ type: 'setScale', scale: +$('scalePick').value });
const setRow = r => { r = Math.max(1, Math.min(data.rows, r)); if (connected() && hs) send({ type: 'row', row: r }); else { localRow = r; renderState(); } };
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

fillSettings(); applyTolerances(false); renderState(); show(shown);
window.__desk = { data, geo, AN, show, structure, select, get results() { return results; }, get hs() { return hs; }, get link() { return link; }, code, VERSION };
