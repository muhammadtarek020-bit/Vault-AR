// Catalan Vault AR – laptop control app.
// Live link to the Quest page (6-digit code), remote control of placement/rows/checks,
// settings editor, 3D overview of the vault with check status, per-tile deviation heat map,
// results list and exports for Rhino.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VERSION, toV, STATUS_COLOR, loadSettings, saveSettings, loadData, tileInfo, heatMesh,
  checksJSON, checksCSV, download } from './core.js?v=3';
import { host } from './sync.js?v=3';
import { createLaptopVoice, VOICES } from './laptopvoice.js?v=10';
const MODELS = { sonnet: { label: 'Sonnet 5.5 – fast (default)' }, haiku: { label: 'Haiku 5.5 – fastest, simpler answers' }, opus: { label: 'Opus 5.5 – deepest, slowest' } };   // same keys as assistant.js

const $ = id => document.getElementById(id);
const data = await loadData();
let settings = loadSettings();
let results = JSON.parse(localStorage.getItem('vaultAR.desk.checks') || '[]');
let hs = null, selected = null, localRow = 1, gotSettings = false;
const fmt = (v, d = 1) => (v >= 0 ? '+' : '') + Number(v).toFixed(d);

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
  if (s !== 'connected') { hs = null; gotSettings = false; renderState(); }
}
try {
  link = await host(code, {
    onStatus: linkStatus,
    onJoin: c => { c.send({ type: 'hello' }); setTimeout(() => { lv?.announce(); c.send({ type: 'claudeModel', model: localStorage.getItem('vaultAR.desk.model') || 'sonnet' }); }, 300); },
    onMessage: m => {
      if (m.type === 'state') { hs = m.state; if (!gotSettings && hs.settings) { settings = { ...settings, ...hs.settings }; saveSettings(settings); fillSettings(); gotSettings = true; } renderState(); }
      if (m.type === 'results') { results = m.results; saveLocal(); if (selected && !results.find(r => r.tile === selected)) selected = null; refreshAll(); }
      if (m.type === 'pose') { onPose(m); return; }
      if (m.type === 'chat') { chat.push(m); renderChat(); }
      if (m.type === 'tts') lv?.request(m);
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
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x12161b);
const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 50);
camera.position.set(2.6, 2.0, 2.2);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.5, -0.6); controls.update();
scene.add(new THREE.HemisphereLight(0xffffff, 0x3a4048, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(2, 4, 3); scene.add(sun);
const grid = new THREE.GridHelper(10, 100, 0x2c343d, 0x222930);   // 10 m: also covers the floor around you in the headset view grid.position.set(0, 0, -0.595); scene.add(grid);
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

function colorTiles() {
  const row = hs?.row ?? localRow;
  const byTile = Object.fromEntries(results.map(r => [r.tile, r]));
  for (const [name, mesh] of tileMeshes) {
    const t = mesh.userData.tile, r = byTile[name], mat = mesh.material, em = mesh.userData.edges.material;
    if (r) { mat.color.set(STATUS_COLOR[r.status]); mat.opacity = 0.35; }
    else if (t.row === row) { mat.color.set(0x3d8bfd); mat.opacity = 0.55; }
    else if (t.row < row) { mat.color.set(0x8a95a1); mat.opacity = 0.45; }
    else { mat.color.set(0x6b7580); mat.opacity = 0.12; }
    const sel = name === selected;
    em.color.set(sel ? 0xffffff : 0x9aa5b1); em.opacity = sel ? 1 : (t.row <= row || r ? 0.5 : 0.15);
  }
  heatGroup.clear();
  for (const r of results) { const m = heatMesh(data, r, settings, 0.003); if (m) { m.material.opacity = r.tile === selected ? 1 : 0.8; heatGroup.add(m); } }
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
  renderer.setSize(w, h); camera.aspect = w / h;
  camera.fov = Math.min(75, 2 * Math.atan(Math.tan(20 * Math.PI / 180) * Math.max(1, 1.6 / camera.aspect)) * 180 / Math.PI);   // keep the whole vault in a narrow half
  camera.updateProjectionMatrix();
}).observe(view);
renderer.setAnimationLoop(() => { controls.update(); tipLive.forEach(m => { m.userData.v = m.visible; m.visible = false; }); renderer.render(scene, camera); tipLive.forEach(m => { m.visible = m.userData.v; }); renderHeadsetView(); });

// ---------- layout: side-panel tabs, hide/show panel, draggable divider ----------
function showPane(name) {
  document.querySelectorAll('#railTabs button').forEach(b => b.classList.toggle('on', b.dataset.pane === name));
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.dataset.pane === name));
  localStorage.setItem('vaultAR.desk.pane', name);
}
document.querySelectorAll('#railTabs button').forEach(b => { b.onclick = () => showPane(b.dataset.pane); });
showPane(localStorage.getItem('vaultAR.desk.pane') || 'setup');
const setRail = open => { $('workbody').classList.toggle('norail', !open); localStorage.setItem('vaultAR.desk.rail', open ? '1' : '0'); };
$('railClose').onclick = () => setRail(false); $('railOpen').onclick = () => setRail(true);
setRail(localStorage.getItem('vaultAR.desk.rail') !== '0');
const mainEl = $('split');
// Two layouts: 'side' (vault | headset view) and 'top' (headset view strip on top, vault below).
// In 'top' the strip height follows the shape of the picture (cast or live view), so it fills the width without gaps,
// until you drag the divider yourself; double-click the divider to go back to automatic.
const lay = { mode: localStorage.getItem('vaultAR.desk.layout') === 'side' ? 'side' : 'top',   // default: headset view on top
  f: +localStorage.getItem('vaultAR.desk.split') || 0.5, t: +localStorage.getItem('vaultAR.desk.top') || 0, aspect: 16 / 9 };
function applyLayout() {
  const top = lay.mode === 'top';
  mainEl.classList.toggle('stacked', top);
  if (top) {
    const H = mainEl.clientHeight, W = mainEl.clientWidth, bar = document.querySelector('.hsbar').offsetHeight;
    const auto = (W / lay.aspect + bar) / H;                 // strip height that fits the picture exactly
    const t = Math.min(lay.t ? 0.85 : 0.7, Math.max(0.25, lay.t || auto));   // automatic height leaves the vault at least 30%
    mainEl.style.gridTemplateColumns = ''; mainEl.style.gridTemplateRows = `${Math.round(t * H)}px 6px minmax(0, 1fr)`;
  } else {
    const f = Math.min(0.78, Math.max(0.25, lay.f));
    mainEl.style.gridTemplateRows = ''; mainEl.style.gridTemplateColumns = `${f}fr 6px ${1 - f}fr`;
  }
  $('layoutBtn').innerHTML = top ? '&#9707; Side by side' : '&#11026; Cast on top';
}
const setSplit = f => { lay.f = f; localStorage.setItem('vaultAR.desk.split', f); applyLayout(); };
const setTop = t => { lay.t = t; localStorage.setItem('vaultAR.desk.top', t); applyLayout(); };
function setPictureAspect(a) { if (a > 0.5 && a < 5 && Math.abs(a - lay.aspect) > 0.02) { lay.aspect = a; if (lay.mode === 'top' && !lay.t) applyLayout(); } }
$('layoutBtn').onclick = () => { lay.mode = lay.mode === 'top' ? 'side' : 'top'; localStorage.setItem('vaultAR.desk.layout', lay.mode); applyLayout(); };
new ResizeObserver(() => { if (lay.mode === 'top') applyLayout(); }).observe(document.body);
applyLayout();
$('divider').onpointerdown = e => {
  const d = $('divider'); d.setPointerCapture(e.pointerId); d.classList.add('drag');
  d.onpointermove = ev => { const r = mainEl.getBoundingClientRect(); lay.mode === 'top' ? setTop((ev.clientY - r.top) / r.height) : setSplit((ev.clientX - r.left) / r.width); };
  d.onpointerup = () => { d.classList.remove('drag'); d.onpointermove = d.onpointerup = null; };
};
$('divider').ondblclick = () => (lay.mode === 'top' ? setTop(0) : setSplit(0.5));   // top: back to automatic height

// ---------- headset view (right half) ----------
// The Quest sends its head and controller poses in vault coordinates ~24 times a second; this view draws the same
// vault from exactly where your eyes are. The avatar (headset + controllers) is drawn in the left overview only.
const hsLive = $('hsLive');
const hsRenderer = new THREE.WebGLRenderer({ antialias: true });
hsRenderer.setPixelRatio(devicePixelRatio);
hsLive.prepend(hsRenderer.domElement);
const hsCam = new THREE.PerspectiveCamera(75, 1, 0.02, 50);
camera.layers.enable(1);                                   // left view also sees the avatar (layer 1)
const avatar = new THREE.Group(); scene.add(avatar); avatar.visible = false;
const onLayer1 = o => { o.traverse(c => c.layers.set(1)); return o; };
const headMesh = onLayer1(new THREE.Group());
headMesh.add(new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.09, 0.1), new THREE.MeshLambertMaterial({ color: 0xe7ecf1 })));
{ // view direction: a small frustum in front of the eyes
  const d = 0.45, w = 0.3, hh = 0.2, c = [0, 0, -0.05];
  const pts = [[-w, -hh], [w, -hh], [w, hh], [-w, hh]].map(([x, y]) => new THREE.Vector3(x * d, y * d, -d));
  const seg = []; for (let i = 0; i < 4; i++) seg.push(new THREE.Vector3(...c), pts[i], pts[i], pts[(i + 1) % 4]);
  headMesh.add(onLayer1(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg), new THREE.LineBasicMaterial({ color: 0x3d8bfd }))));
}
avatar.add(headMesh);
const ctlMeshes = [0, 1].map(() => {
  const g = onLayer1(new THREE.Group());
  g.add(onLayer1(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.1), new THREE.MeshLambertMaterial({ color: 0x9aa5b1 }))));
  g.add(onLayer1(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -0.25)]), new THREE.LineBasicMaterial({ color: 0x6fa8ff }))));
  avatar.add(g); g.visible = false; return g;
});
const tipMarks = [0, 1].map(() => { const m = onLayer1(new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe600 }))); scene.add(m); m.visible = false; return m; });
// in the headset view, show the controller tips (layer 0) so people can follow what you touch
const tipLive = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.006, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe600 })); scene.add(m); m.visible = false; return m; });

const pose = { t: 0, got: false, aligned: false, n: 0, rate: 0, rateT: performance.now(),
  pos: new THREE.Vector3(), quat: new THREE.Quaternion(), tPos: new THREE.Vector3(), tQuat: new THREE.Quaternion(), ctl: [] };
function onPose(m) {
  pose.t = performance.now(); pose.aligned = m.aligned; pose.n++;
  pose.tPos.fromArray(m.head, 0); pose.tQuat.fromArray(m.head, 3);
  if (!pose.got) { pose.pos.copy(pose.tPos); pose.quat.copy(pose.tQuat); pose.got = true; }
  hsCam.fov = Math.min(78, m.fov || 75); hsCam.updateProjectionMatrix();
  pose.ctl = m.ctl || [];
}
function updateHeadsetView() {
  const now = performance.now(), age = now - pose.t;
  if (now - pose.rateT > 1000) { pose.rate = pose.n; pose.n = 0; pose.rateT = now; }
  const live = pose.got && age < 1500 && connected() && (hs ? hs.inXR : true);   // poses alone prove the headset is in AR
  const show = live && pose.aligned;
  if (show) {
    pose.pos.lerp(pose.tPos, 0.45); pose.quat.slerp(pose.tQuat, 0.45);
    hsCam.position.copy(pose.pos); hsCam.quaternion.copy(pose.quat);
    headMesh.position.copy(pose.pos); headMesh.quaternion.copy(pose.quat);
  }
  avatar.visible = show;
  for (let i = 0; i < 2; i++) {
    const c = show ? pose.ctl[i] : null;
    ctlMeshes[i].visible = tipMarks[i].visible = tipLive[i].visible = !!c;
    if (c) { ctlMeshes[i].position.fromArray(c.p, 0); ctlMeshes[i].quaternion.fromArray(c.p, 3); tipMarks[i].position.fromArray(c.t); tipLive[i].position.fromArray(c.t); }
  }
  $('hsDot').classList.toggle('on', !!show);
  $('hsWait').style.display = show ? 'none' : '';
  $('hsNote').style.display = show ? '' : 'none';
  const [title, text] = !connected() || !hs ? ['Waiting for the headset', 'Connect the Quest with the code on the left and press <b>Enter AR</b>. This half then shows what you are looking at, live.']
    : !hs.inXR ? ['Headset connected', 'Press <b>Enter AR</b> on the Quest to start the live view.']
    : !pose.got || age >= 1500 ? ['Starting the live view…', 'If this stays, reload the AR page on the Quest (it needs the latest version).']
    : ['Align the vault first', 'Touch the four floor marks (<b>Align A·B·C·D</b>). The live view follows your eyes as soon as the vault is placed.'];
  if (!show) { $('hsWaitTitle').textContent = title; $('hsWaitText').innerHTML = text; }
  $('hsInfo').textContent = show ? `live · ${pose.rate} updates/s` : live ? 'headset in AR · not aligned' : connected() ? 'headset connected' : 'waiting for the headset';
  return show;
}
new ResizeObserver(() => {
  const w = hsLive.clientWidth, h = hsLive.clientHeight; if (!w || !h) return;
  hsRenderer.setSize(w, h); hsCam.aspect = w / h; hsCam.updateProjectionMatrix();
}).observe(hsLive);
const hsBg = new THREE.Color(0x07090c), deskBg = scene.background;
function renderHeadsetView() {
  const show = updateHeadsetView();
  if (!show || $('hsLive').hidden) return;
  tipMarks.forEach(m => { m.userData.v = m.visible; m.visible = false; });
  scene.background = hsBg; hsRenderer.render(scene, hsCam); scene.background = deskBg;
  tipMarks.forEach(m => { m.visible = m.userData.v; });
}
// tips for the left view are the yellow balls on layer 1; hide the headset-view ones there

// source switch, full screen, Meta cast (screen capture of the casting page)
function setSource(src) {
  document.querySelectorAll('#hsSrc button').forEach(b => b.classList.toggle('on', b.dataset.src === src));
  $('hsLive').hidden = src !== 'live'; $('hsCast').hidden = src !== 'cast';
  try { if (src === 'live') setPictureAspect(16 / 9); else if (cast.crop) setPictureAspect((cast.crop.x1 - cast.crop.x0) / (cast.crop.y1 - cast.crop.y0)); } catch (e) { }   // cast is set up further down
  localStorage.setItem('vaultAR.desk.hsSrc', src);
}
document.querySelectorAll('#hsSrc button').forEach(b => { b.onclick = () => setSource(b.dataset.src); });
setSource(localStorage.getItem('vaultAR.desk.hsSrc') === 'cast' ? 'cast' : 'live');
$('hsFull').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : $('hs').requestFullscreen().catch(() => { }); };
$('castOpen').onclick = () => window.open('https://www.oculus.com/casting', 'metacast', 'width=1000,height=700');
// The cast arrives as a window capture (iPhone mirror). It often has black bars around the real Quest picture,
// so the picture's area is found automatically and scaled to FILL the half (or FIT, to see all of it).
// Scroll zooms, drag pans, double-click resets.
let castStream = null;
const cv = $('castVideo'), castBox = $('hsCast');
const cast = { fill: localStorage.getItem('vaultAR.desk.castFit') !== '1', crop: null, size: '', zoom: 1, panX: 0, panY: 0, timer: 0 };
const probe = document.createElement('canvas'), pg = probe.getContext('2d', { willReadFrequently: true });
function findPicture() {                       // bounding box of non-black pixels, grown over time (dark scenes don't shrink it)
  const vw = cv.videoWidth, vh = cv.videoHeight; if (!vw || !vh) return;
  if (cast.size !== vw + 'x' + vh) { cast.size = vw + 'x' + vh; cast.crop = null; }   // phone rotated: start again
  const W = 192, H = Math.max(1, Math.round(W * vh / vw)); probe.width = W; probe.height = H;
  pg.drawImage(cv, 0, 0, W, H); const d = pg.getImageData(0, 0, W, H).data;
  const rows = new Array(H).fill(0), cols = new Array(W).fill(0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (d[i] + d[i + 1] + d[i + 2] > 60) { rows[y]++; cols[x]++; } }
  const first = (arr, min) => arr.findIndex(v => v > min), last = (arr, min) => arr.length - 1 - [...arr].reverse().findIndex(v => v > min);
  const y0 = first(rows, W * 0.01), x0 = first(cols, H * 0.01); if (y0 < 0 || x0 < 0) return;   // all black: keep what we had
  const y1 = last(rows, W * 0.01), x1 = last(cols, H * 0.01), k = vw / W;
  const box = { x0: x0 * k, y0: y0 * k, x1: (x1 + 1) * k, y1: (y1 + 1) * k };
  const c = cast.crop;
  const grown = !c ? box : { x0: Math.min(c.x0, box.x0), y0: Math.min(c.y0, box.y0), x1: Math.max(c.x1, box.x1), y1: Math.max(c.y1, box.y1) };
  if (!c || Object.keys(grown).some(key => Math.abs(grown[key] - c[key]) > 2)) { cast.crop = grown; layoutCast(); }
  if (castStream && !$('hsCast').hidden) setPictureAspect((cast.crop.x1 - cast.crop.x0) / (cast.crop.y1 - cast.crop.y0));
}
function layoutCast() {
  const vw = cv.videoWidth, vh = cv.videoHeight, W = castBox.clientWidth, H = castBox.clientHeight; if (!vw || !W) return;
  const c = cast.crop || { x0: 0, y0: 0, x1: vw, y1: vh }, cw = c.x1 - c.x0, ch = c.y1 - c.y0;
  const s = (cast.fill ? Math.max(W / cw, H / ch) : Math.min(W / cw, H / ch)) * cast.zoom;
  cv.style.width = vw * s + 'px'; cv.style.height = vh * s + 'px';
  cv.style.left = (W / 2 - (c.x0 + cw / 2) * s + cast.panX) + 'px'; cv.style.top = (H / 2 - (c.y0 + ch / 2) * s + cast.panY) + 'px';
  $('castFit').textContent = cast.fill ? 'Fit whole picture' : 'Fill (no gaps)';
}
new ResizeObserver(layoutCast).observe(castBox);
cv.addEventListener('loadedmetadata', layoutCast); cv.addEventListener('resize', () => { findPicture(); layoutCast(); });
const resetCastView = () => { cast.crop = null; cast.zoom = 1; cast.panX = cast.panY = 0; findPicture(); layoutCast(); };
$('castReset').onclick = resetCastView; cv.ondblclick = resetCastView;
$('castFit').onclick = () => { cast.fill = !cast.fill; cast.zoom = 1; cast.panX = cast.panY = 0; localStorage.setItem('vaultAR.desk.castFit', cast.fill ? '0' : '1'); layoutCast(); };
castBox.addEventListener('wheel', e => {
  if (!castStream) return; e.preventDefault();
  const f = e.deltaY < 0 ? 1.1 : 1 / 1.1, r = castBox.getBoundingClientRect(), mx = e.clientX - r.left - r.width / 2, my = e.clientY - r.top - r.height / 2;
  const z = Math.min(6, Math.max(0.5, cast.zoom * f)), g = z / cast.zoom;
  cast.panX = mx - (mx - cast.panX) * g; cast.panY = my - (my - cast.panY) * g; cast.zoom = z; layoutCast();
}, { passive: false });
cv.onpointerdown = e => {
  cv.setPointerCapture(e.pointerId); cv.classList.add('drag'); let lx = e.clientX, ly = e.clientY;
  cv.onpointermove = ev => { cast.panX += ev.clientX - lx; cast.panY += ev.clientY - ly; lx = ev.clientX; ly = ev.clientY; layoutCast(); };
  cv.onpointerup = () => { cv.classList.remove('drag'); cv.onpointermove = cv.onpointerup = null; };
};
function stopCast() {
  castStream?.getTracks().forEach(tr => tr.stop()); castStream = null; clearInterval(cast.timer);
  cv.srcObject = null; $('castHelp').style.display = ''; $('castTools').style.display = 'none'; $('castHint').style.display = 'none';
}
$('castPick').onclick = async () => {
  try {
    castStream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false, preferCurrentTab: false, selfBrowserSurface: 'exclude', surfaceSwitching: 'include' });
    cv.srcObject = castStream; $('castHelp').style.display = 'none'; $('castTools').style.display = 'flex';
    $('castHint').style.display = ''; setTimeout(() => { $('castHint').style.display = 'none'; }, 6000);
    castStream.getVideoTracks()[0].onended = stopCast;
    cast.crop = null; cast.size = ''; cast.zoom = 1; cast.panX = cast.panY = 0;
    clearInterval(cast.timer); cast.timer = setInterval(findPicture, 700);
  } catch (e) { if (e.name !== 'NotAllowedError') toast('Could not show the cast: ' + e.message); }
};
$('castStop').onclick = stopCast;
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
function select(name) { selected = name; refreshAll(); if (name) showPane('checks'); }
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
  $('dTouch').textContent = (r.touchMM <= 4 ? 'good ' : 'poor ') + '±' + r.touchMM + ' mm';
  $('dAdvice').innerHTML = r.status === 'OK'
    ? `<b style="color:var(--ok)">No correction needed.</b> ${r.next ? 'Continue with <b>' + r.next + '</b>.' : ''}`
    : `<b style="color:${r.status === 'FIX' ? 'var(--fix)' : 'var(--check)'}">Fix:</b> ${r.advice}.<br><span class="hint">Worst point: ${r.where}.</span>`;
  drawHeat(r);
}
function renderTable() {
  $('nChecks').textContent = results.length;
  const rows = results.slice().sort((a, b) => a.row - b.row || a.col - b.col);
  $('tbody').innerHTML = rows.length ? rows.map(r => `<tr data-t="${r.tile}" class="${r.tile === selected ? 'sel' : ''}"><td>${r.tile}</td>` +
    `<td><span class="badge ${r.status}">${r.status}</span></td><td>${r.maxMM}</td><td>${fmt(r.dAngle)}</td><td>${fmt(r.dx, 0)}</td><td>${fmt(r.dy, 0)}</td><td>${fmt(r.dz, 0)}</td>` +
    `<td><button class="x" data-del="${r.id}" title="delete">✕</button></td></tr>`).join('')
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
  $('xrPill').textContent = 'headset: ' + (on ? (hs.inXR ? 'in AR' : 'page open') : '–'); $('xrPill').className = 'pill ' + (on && hs.inXR ? 'on' : '');
  $('lockPill').textContent = 'placement: ' + (on ? (hs.locked ? 'LOCKED' : hs.aligned ? 'aligned, unlocked' : 'not aligned') : '–');
  $('lockPill').className = 'pill ' + (on ? (hs.locked ? 'on' : hs.aligned ? 'warn' : 'bad') : '');
  $('sXR').textContent = on ? (hs.inXR ? 'yes' : 'no – press Enter AR on the Quest') : '–';
  $('sAligned').textContent = on ? (hs.aligned ? (hs.locked ? 'yes, locked' : 'yes') : 'no') : '–';
  $('sAnchors').textContent = on ? `${hs.tracked} / ${hs.anchors || 4} tracked` : '–';
  $('sRes').textContent = on && hs.residuals ? hs.residuals.map((v, i) => `${hs.fitKeys?.[i] ?? ''} ${v}`).join(' · ') + ' mm' : '–';
  $('sMode').textContent = on ? hs.mode : '–';
  $('claudeInfo').textContent = on ? 'Headset: ' + (hs.claudeKey ? 'key set, ready' : 'no key yet – press Send to headset') + (hs.tts ? ' · voice: ' + (hs.tts === 'laptop' ? 'natural (from this laptop)' : hs.tts === 'none' ? 'waiting for the natural voice on this laptop' : hs.tts) : '') + (hs.claudeModel ? ' · model: ' + (MODELS[hs.claudeModel]?.label.split(' –')[0] || hs.claudeModel) : '') + (hs.claudeModel === 'opus' && hs.claudeFast === false ? ' · fast mode not available on this key' : '') + (hs.music ? ' · music ' + hs.music : '') + (hs.ttsError ? ' · last voice problem: ' + hs.ttsError : '') : 'Headset: not connected';
  $('sVoice').textContent = on ? (hs.voice === 'on' ? 'listening' + (hs.heard ? ' · heard: "' + hs.heard + '"' : '') : (hs.voiceStatus || 'off')) : '–';
  $('sMsg').textContent = on ? hs.msg : (connected() ? 'Connected – waiting for status…' : 'Waiting for the headset…');
  $('lockBtn').textContent = on && hs.locked ? 'Unlock' : 'Lock';
  $('allBtn').textContent = on && hs.showAll ? 'Hide later rows' : 'Show all rows';
  $('labelsBtn').textContent = 'Labels: ' + (on ? (hs.labels ? 'on' : 'off') : '–');
  $('gridBtn').textContent = 'Floor grid: ' + (on ? (hs.grid ? 'on' : 'off') : '–');
  $('scaleBtn').textContent = 'Scale 1:' + (on ? hs.scale : 1);
  const row = hs?.row ?? localRow;
  $('rowLabel').textContent = `Row ${row} / ${data.rows}`;
  $('tipInfo').textContent = on ? 'Tip offset (mm): ' + ['left', 'right'].map(h => `${h} ${(hs.settings?.tip?.[h] || []).map(v => (v * 1000).toFixed(0)).join(', ')}`).join(' · ') : '';
  colorTiles();
}
function refreshAll() { renderTable(); renderDetail(); colorTiles(); }

document.querySelectorAll('[data-act]').forEach(b => b.onclick = () => send({ type: 'act', id: b.dataset.act }));
document.querySelectorAll('[data-act2]').forEach(b => b.onclick = () => send({ type: b.dataset.act2 }));
document.querySelectorAll('[data-nudge]').forEach(b => b.onclick = () => {
  const [sx, sy] = b.dataset.nudge.split(',').map(Number), st = +$('step').value;
  send({ type: 'nudge', dx: sx * st, dz: sy * st });
});
document.querySelectorAll('[data-rot]').forEach(b => b.onclick = () => send({ type: 'nudge', rot: +b.dataset.rot * +$('rstep').value }));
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

fillSettings(); renderState(); refreshAll();
window.__desk = { data, select, get results() { return results; }, get hs() { return hs; }, get link() { return link; }, code, VERSION };
