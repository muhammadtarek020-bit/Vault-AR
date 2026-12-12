// Catalan Vault AR – Quest page (WebXR immersive-ar, passthrough). v3
// - Placement: touch the 4 floor marks A, B (first foot line) and C, D (second foot line);
//   4 anchors hold it, saved between visits; Lock freezes the placement.
// - Accuracy: averaged touches, best fit over 4 marks, physical-tip (pivot) calibration.
// - Tile check: touch 3 top corners of a laid tile -> rigid fit -> design point cloud compared
//   point by point with the measured tile; heat map + X/Y/Z/angle deviations + fix advice.
// - Live link to the laptop app (Catalan Vault AR) with a 6-digit code.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ARButton } from 'three/addons/webxr/ARButton.js';
import { VERSION, toV, toR, UP, SETOUT_KEYS, STATUS_COLOR, loadSettings, saveSettings, loadData, fitFloor,
  solvePivot, evaluateCheck, heatMesh, checksJSON, checksCSV, download } from './core.js?v=3';
import { join } from './sync.js?v=3';
import { createVoice, resultKeys, numberKeys, tileKeys } from './voice.js?v=4';

const K = { anchors: 'vaultAR.anchors.v3', adjust: 'vaultAR.adjust.v3', row: 'vaultAR.row', locked: 'vaultAR.locked',
            results: 'vaultAR.checks.v3', scale: 'vaultAR.scale', link: 'vaultAR.linkCode' };
const STEPS_MM = [1, 5, 10];
const SCALES = [1, 2, 5, 10];
const PALETTE = [0x00ff78, 0x00c8ff, 0xff3cdc, 0xffe600];
const PROMPT = {
  A: 'Touch mark A – start of the FIRST foot line.',
  B: 'Touch mark B – other end of the first foot line (1190 mm from A).',
  C: 'Touch mark C – start of the SECOND foot line (opposite A).',
  D: 'Touch mark D – other end of the second foot line.',
};

// ---------- data ----------
const params = new URLSearchParams(location.search);
if (params.has('emulate')) {
  const { XRDevice, metaQuest3 } = await import('https://esm.sh/iwer@2');
  const dev = new XRDevice(metaQuest3); dev.installRuntime({ forceInstall: true }); window.__xrDevice = dev;
}
const data = await loadData();
const NROWS = data.rows;
const mS = data.setoutV;                                   // model set-out marks (three space)
const mMid = SETOUT_KEYS.reduce((a, k) => a.add(mS[k]), new THREE.Vector3()).multiplyScalar(0.25);
const dist = (a, b) => (mS[a].distanceTo(mS[b]) * 1000).toFixed(1);
document.getElementById('dims').textContent =
  `A–B ${dist('A', 'B')} · C–D ${dist('C', 'D')} · A–C ${dist('A', 'C')} · B–D ${dist('B', 'D')} · diagonals A–D ${dist('A', 'D')} / B–C ${dist('B', 'C')} mm`;
document.getElementById('ver').textContent = VERSION;

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0x000000, 0);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.01, 50);
camera.position.set(2.4, 1.7, 1.6);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 0.5, -0.6); orbit.update();
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});
const model = new THREE.Group(); model.matrixAutoUpdate = false; scene.add(model);
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

function rods(segments, radius, color, opacity = 1) {
  const geo = new THREE.CylinderGeometry(radius, radius, 1, 6, 1, true);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, segments.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  segments.forEach(([a, b], i) => {
    const d = new THREE.Vector3().subVectors(b, a);
    q.setFromUnitVectors(UP, d.clone().normalize()); s.set(1, Math.max(d.length(), 1e-6), 1);
    m.compose(a.clone().addScaledVector(d, 0.5), q, s); mesh.setMatrixAt(i, m);
  });
  mesh.count = segments.length;
  return mesh;
}
function label(text, color = '#ffffff', h = 0.035) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.65)'; g.beginPath(); g.roundRect(4, 4, 312, 88, 18); g.fill();
  g.fillStyle = color; g.font = 'bold 50px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 160, 50);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(h * 320 / 96, h, 1); sp.renderOrder = 10;
  return sp;
}
const v3 = p => new THREE.Vector3(p.x, p.y, p.z);

// ---------- tile rows ----------
const rows = [];
for (let r = 1; r <= NROWS; r++) {
  const tiles = data.tiles.filter(t => t.row === r);
  const segs = [], fillPos = [], labels = new THREE.Group();
  for (const t of tiles) {
    const p = t.c.map(toV);
    for (const [i, j] of EDGES) segs.push([p[i], p[j]]);
    fillPos.push(...[p[0], p[1], p[2], p[0], p[2], p[3]].flatMap(v => [v.x, v.y, v.z]));
    const outC = p.slice(0, 4).reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(0.25);
    const inC = p.slice(4, 8).reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(0.25);
    const sp = label(t.name); sp.position.copy(outC).addScaledVector(outC.clone().sub(inC).normalize(), 0.03);
    labels.add(sp);
  }
  const color = PALETTE[(r - 1) % PALETTE.length];
  const fillGeo = new THREE.BufferGeometry();
  fillGeo.setAttribute('position', new THREE.Float32BufferAttribute(fillPos, 3));
  const current = new THREE.Group();
  current.add(rods(segs, 0.0015, color));
  current.add(new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })));
  const done = rods(segs, 0.0008, 0x2fae63, 0.45), ghost = rods(segs, 0.0006, 0xffffff, 0.18);
  model.add(current, done, ghost, labels);
  rows.push({ current, done, ghost, labels });
}
{ // set-out marks and foot lines
  const segs = [[mS.A, mS.B], [mS.C, mS.D]];
  for (const p of Object.values(mS)) {
    segs.push([p.clone().add(new THREE.Vector3(-0.06, 0, 0)), p.clone().add(new THREE.Vector3(0.06, 0, 0))]);
    segs.push([p.clone().add(new THREE.Vector3(0, 0, -0.06)), p.clone().add(new THREE.Vector3(0, 0, 0.06))]);
  }
  model.add(rods(segs, 0.002, 0xff3b30));
  for (const [k, p] of Object.entries(mS)) { const sp = label(k, '#ff6b60', 0.05); sp.position.copy(p).add(new THREE.Vector3(0, 0.05, 0)); model.add(sp); }
}
const heatGroup = new THREE.Group(); model.add(heatGroup);

// ---------- world helpers ----------
const floorGrid = new THREE.Group(); scene.add(floorGrid);
for (const [div, op] of [[80, 0.16], [8, 0.42]]) {
  const g = new THREE.GridHelper(8, div, 0x6fa8ff, 0x6fa8ff);
  g.material.transparent = true; g.material.opacity = op; g.material.depthWrite = false; floorGrid.add(g);
}
const roomGroup = new THREE.Group(); scene.add(roomGroup);
const markers = {};
for (const k of SETOUT_KEYS) {
  const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0x2ee66b });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.003, 8, 32), mat); ring.rotation.x = Math.PI / 2;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.22, 6), mat); pole.position.y = 0.11;
  const cap = label('anchor ' + k, '#2ee66b', 0.03); cap.position.y = 0.26;
  g.add(ring, pole, cap); g.userData.mat = mat; g.visible = false; scene.add(g); markers[k] = g;
}

// ---------- state ----------
let settings = loadSettings();
const S = {
  row: Math.min(NROWS, Math.max(1, +localStorage.getItem(K.row) || 1)),
  showAll: false, labels: true, grid: true, stepIdx: 1,
  scaleIdx: Math.max(0, SCALES.indexOf(+localStorage.getItem(K.scale) || 1)),
  locked: localStorage.getItem(K.locked) === '1',
  mode: 'idle', tmp: [], world: {}, fit: null, tracked: 0, inXR: false,
  cap: null, pivot: null, msg: 'Desktop preview. Enter AR on the Quest to place the vault.', link: 'off',
};
let adjust = (() => { const a = JSON.parse(localStorage.getItem(K.adjust) || 'null'); return a ? new THREE.Matrix4().fromArray(a) : new THREE.Matrix4(); })();
const saveAdjust = () => localStorage.setItem(K.adjust, JSON.stringify(adjust.toArray()));
let anchors = {}, pendingAnchors = null, refSpace = null, session = null, boundedSpace = null;
let results = JSON.parse(localStorage.getItem(K.results) || '[]');
let link = null, dirty = true, lastState = '';

// ---------- voice control ----------
const voice = createVoice({
  onCommand: id => voiceCommand(id),
  onStatus: s => { S.voice = s; document.getElementById('voiceStatus').textContent = s; document.getElementById('voiceBtn').textContent = voice?.on ? 'Turn voice off' : 'Enable voice'; drawMenu(); dirty = true; },
  onHeard: t => { S.heard = t; dirty = true; },
});
const speak = keys => { if (voice.on) voice.say(keys); };
function nextUnchecked() {
  const done = new Set(results.filter(r => r.status === 'OK').map(r => r.tile));
  return data.tiles.find(t => t.row >= S.row && !done.has(t.name))?.name ?? null;
}
function voiceMark() {
  if ((S.mode !== 'align' && S.mode !== 'check') || S.cap) return;      // a stray "mark" does nothing
  const c = controllers.find(c => c.userData.hand === 'right') || controllers.find(c => c.userData.hand);
  if (!c) return;
  S.cap = { c, samples: [], skip: 4 }; c.userData.ballMat.color.set(0xff3b30);
}
function voiceCommand(id) {
  switch (id) {
    case 'check':
      if (!S.fit) return speak(['align_first']);
      act('measure'); return speak(SCALES[S.scaleIdx] === 1 ? ['checking'] : ['sorry']);
    case 'align': act('align'); return speak(S.locked ? ['locked_first'] : ['aligning']);
    case 'mark': return voiceMark();
    case 'rowNext': act('rowNext'); return speak(['row', ...numberKeys(S.row)]);
    case 'rowPrev': act('rowPrev'); return speak(['row', ...numberKeys(S.row)]);
    case 'lock':
      if (!S.locked && !S.fit) return speak(['align_first']);
      if (!S.locked) act('lock'); return speak(['locked']);
    case 'unlock': if (S.locked) act('lock'); return speak(['unlocked']);
    case 'showAll': if (!S.showAll) act('all'); return speak(['showing_all']);
    case 'hideRows': if (S.showAll) act('all'); return speak(['hiding']);
    case 'labelsOn': if (!S.labels) act('labels'); return speak(['labels_on']);
    case 'labelsOff': if (S.labels) act('labels'); return speak(['labels_off']);
    case 'repeat': { const r = results.at(-1); return speak(r ? resultKeys(r) : ['nothing_repeat']); }
    case 'next': {
      const r = results.at(-1), name = r?.status === 'OK' && r.next ? r.next : nextUnchecked();
      return speak(name ? ['next_tile', ...tileKeys(name).slice(1)] : ['nothing_next']);
    }
    case 'cancel': act('cancel'); return speak(['cancelled']);
  }
}
async function toggleVoice() {
  if (voice.on) { voice.stop(); localStorage.setItem('vaultAR.voice', '0'); return; }
  try { await voice.start(); localStorage.setItem('vaultAR.voice', '1'); }
  catch (e) { voice.stop(); S.voice = 'could not start: ' + (e.message || e); document.getElementById('voiceStatus').textContent = S.voice; msg('Voice could not start: allow the microphone for this page and try again.'); }
}
document.getElementById('voiceBtn').onclick = toggleVoice;

// ---------- placement ----------
function refit() {
  const keys = SETOUT_KEYS.filter(k => S.world[k]);
  if (keys.length < 2) return;
  S.fit = fitFloor(keys.map(k => mS[k]), keys.map(k => S.world[k]));
  S.fit.keys = keys;
}
function scaleMat() {
  const s = 1 / SCALES[S.scaleIdx];
  return new THREE.Matrix4().makeTranslation(mMid.x, mMid.y, mMid.z).multiply(new THREE.Matrix4().makeScale(s, s, s))
    .multiply(new THREE.Matrix4().makeTranslation(-mMid.x, -mMid.y, -mMid.z));
}
function updatePlacement() {
  if (!S.inXR) { model.matrix.copy(scaleMat()); model.visible = true; }
  else if (S.fit) {
    model.matrix.copy(S.fit.M.clone().multiply(adjust).multiply(scaleMat())); model.visible = true;
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); S.fit.M.decompose(p, q, s);
    floorGrid.quaternion.copy(q); floorGrid.position.copy(mMid.clone().applyMatrix4(S.fit.M)).setY(S.fit.floorY + 0.002);
  } else { model.visible = false; floorGrid.position.set(0, 0.002, 0); }
  model.matrixWorldNeedsUpdate = true;
  floorGrid.visible = roomGroup.visible = S.grid && S.inXR;
  for (const k of SETOUT_KEYS) {
    const g = markers[k], p = S.world[k];
    g.visible = S.inXR && !!p; if (p) g.position.copy(p);
    g.userData.mat.color.set(anchors[k] ? (anchors[k].tracked ? 0x2ee66b : 0xffb020) : 0x9aa3ad);
  }
}

// ---------- rows / UI ----------
function applyRows() {
  rows.forEach((g, i) => {
    const r = i + 1;
    g.current.visible = r === S.row; g.labels.visible = r === S.row && S.labels;
    g.done.visible = r < S.row; g.ghost.visible = r > S.row && S.showAll;
  });
  localStorage.setItem(K.row, S.row);
  document.getElementById('rowLabel').textContent = `Row ${S.row} / ${NROWS}`;
  document.getElementById('all').textContent = S.showAll ? 'Hide later rows' : 'Show all';
  document.getElementById('scaleBtn').textContent = `Scale 1:${SCALES[S.scaleIdx]}`;
  drawMenu(); dirty = true;
}
function msg(t) { S.msg = t; document.getElementById('status').textContent = t; drawMenu(); dirty = true; }
const blockedIfLocked = () => { if (S.locked) { msg('Placement is LOCKED. Unlock it first (menu or laptop).'); return true; } return false; };

function act(id) {
  switch (id) {
    case 'align':
      if (blockedIfLocked()) break;
      S.mode = 'align'; S.tmp = []; msg('ALIGN (1/4): ' + PROMPT.A + ' Hold the tip still and pull the trigger.'); break;
    case 'measure':
      if (!S.fit) { msg('Align first (A, B, C, D), then check tiles.'); break; }
      if (SCALES[S.scaleIdx] !== 1) { msg('Checks only work at scale 1:1.'); break; }
      S.mode = 'check'; S.tmp = []; msg('CHECK TILE (1/3): touch a TOP corner of the tile you laid, trigger.'); break;
    case 'tip':
      S.mode = 'tip'; msg('TIP CALIBRATION: put the physical tip on a fixed point (tape cross), pull the trigger, then tilt the controller around that point in all directions for 6 s without the tip sliding.'); break;
    case 'lock':
      if (!S.locked && !S.fit) { msg('Align first, then lock.'); break; }
      S.locked = !S.locked; localStorage.setItem(K.locked, S.locked ? '1' : '0');
      msg(S.locked ? 'LOCKED. The vault stays on the 4 anchors; aligning and nudging are disabled.' : 'Unlocked – you can align and nudge again.');
      break;
    case 'cancel': S.mode = 'idle'; S.tmp = []; S.cap = S.pivot = null; msg('Cancelled.'); break;
    case 'scale':
      S.scaleIdx = (S.scaleIdx + 1) % SCALES.length; localStorage.setItem(K.scale, SCALES[S.scaleIdx]);
      msg(SCALES[S.scaleIdx] === 1 ? 'Scale 1:1 – real size, for building.' : `PREVIEW 1:${SCALES[S.scaleIdx]} – not for building or checking.`);
      applyRows(); break;
    case 'rowPrev': S.row = Math.max(1, S.row - 1); applyRows(); break;
    case 'rowNext': S.row = Math.min(NROWS, S.row + 1); applyRows(); break;
    case 'all': S.showAll = !S.showAll; applyRows(); break;
    case 'labels': S.labels = !S.labels; applyRows(); break;
    case 'grid': S.grid = !S.grid; drawMenu(); dirty = true; break;
    case 'step': S.stepIdx = (S.stepIdx + 1) % STEPS_MM.length; drawMenu(); dirty = true; break;
    case 'undo':
      if (results.length) { const r = results.pop(); saveResults(); msg(`Deleted check of ${r.tile}.`); } else msg('No checks to delete.');
      break;
  }
}
function nudge(dx, dz, rotDeg = 0) {
  if (!S.fit || blockedIfLocked()) return;
  let d;
  if (rotDeg) d = new THREE.Matrix4().makeTranslation(mMid.x, 0, mMid.z).multiply(new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(rotDeg)))
    .multiply(new THREE.Matrix4().makeTranslation(-mMid.x, 0, -mMid.z));
  else d = new THREE.Matrix4().makeTranslation(dx, 0, dz);
  adjust.multiply(d); saveAdjust();
  msg(rotDeg ? `Rotated ${rotDeg > 0 ? '+' : ''}${rotDeg}°.` : `Moved ${(Math.hypot(dx, dz) * 1000).toFixed(0)} mm.`);
}

// called with an averaged tip position (world space)
function capture(p) {
  if (S.mode === 'align') {
    S.tmp.push(p.clone());
    const n = S.tmp.length;
    if (n < 4) { msg(`ALIGN (${n + 1}/4): ` + PROMPT[SETOUT_KEYS[n]]); speak([['mark_b', 'mark_c', 'mark_d'][n - 1]]); return; }
    const fit = fitFloor(SETOUT_KEYS.map(k => mS[k]), S.tmp);
    S.world = {};
    SETOUT_KEYS.forEach((k, i) => { S.world[k] = new THREE.Vector3(S.tmp[i].x, fit.floorY, S.tmp[i].z); });   // flat, level floor
    refit();
    for (const k of SETOUT_KEYS) anchors[k]?.anchor?.delete?.();
    anchors = {}; adjust.identity(); saveAdjust();
    S.mode = 'idle'; S.tmp = [];
    pendingAnchors = { ...S.world };
    const res = fit.residuals.map((r, i) => `${SETOUT_KEYS[i]} ${r.xy.toFixed(0)}`).join(', ');
    const worst = Math.max(...fit.residuals.map(r => r.xy)), level = Math.max(...fit.residuals.map(r => Math.abs(r.dz)));
    msg(`Aligned on 4 marks. Fit error (mm): ${res}. Floor level ±${level.toFixed(0)} mm.` +
      (worst > 15 ? ' LARGE ERROR – check the tape marks / which mark is which, and align again.' : ' Saving 4 anchors…'));
    speak(['aligned', 'largest_error', ...numberKeys(worst), 'mm', ...(worst > 15 ? ['check_marks'] : [])]);
    return;
  }
  if (S.mode === 'check') {
    const local = toR(p.clone().applyMatrix4(model.matrix.clone().invert()));
    S.tmp.push(local);
    if (S.tmp.length < 3) { msg(`CHECK TILE (${S.tmp.length + 1}/3): touch ANOTHER top corner of the same tile, trigger.`); speak([S.tmp.length === 1 ? 'corner2' : 'corner3']); return; }
    const r = evaluateCheck(data, S.tmp, settings, results);
    S.mode = 'idle'; S.tmp = [];
    if (r.error) { msg(r.error); speak(['no_tile']); return; }
    speak(resultKeys(r));
    results = results.filter(x => x.tile !== r.tile); results.push(r); saveResults();
    let t = r.summary + (r.status === 'OK' ? ` No correction needed.${r.next ? ' Continue with ' + r.next + '.' : ''}` : ' FIX: ' + r.advice + '.');
    if (r.touchMM > 4) t += ` (Touches inconsistent by ${r.touchMM} mm – check again to confirm.)`;
    msg(t); link?.send({ type: 'check', result: r });
  }
}

function saveResults() {
  localStorage.setItem(K.results, JSON.stringify(results));
  drawHeat(); renderTable(); link?.send({ type: 'results', results });
}
function drawHeat() {
  heatGroup.clear();
  for (const r of results) {
    const m = heatMesh(data, r, settings); if (!m) continue;
    heatGroup.add(m);
    const c = new THREE.Vector3(); m.geometry.computeBoundingBox(); m.geometry.boundingBox.getCenter(c);
    const sp = label(`${r.tile} ${r.status}`, '#' + STATUS_COLOR[r.status].toString(16).padStart(6, '0'), 0.028);
    sp.position.copy(c).add(new THREE.Vector3(0, 0.05, 0)); heatGroup.add(sp);
  }
}
function renderTable() {
  document.getElementById('resCount').textContent = results.length;
  const f = v => (v >= 0 ? '+' : '') + v;
  document.getElementById('results').innerHTML = results.slice().reverse().map(r =>
    `<tr class="${r.status}"><td>${r.tile}</td><td>${r.status}</td><td>${f(r.dx)}</td><td>${f(r.dy)}</td><td>${f(r.dz)}</td>` +
    `<td>${f(r.dAngle)}</td><td>${r.maxMM}</td><td>${r.advice}</td></tr>`).join('');
}
document.getElementById('jsonBtn').onclick = () => download('vault_checks.json', checksJSON(data, results, settings));
document.getElementById('csvBtn').onclick = () => download('vault_checks.csv', checksCSV(results), 'text/csv');
document.getElementById('clearBtn').onclick = () => { if (confirm('Delete all tile checks stored on this headset?')) { results = []; saveResults(); } };
document.getElementById('prev').onclick = () => act('rowPrev');
document.getElementById('next').onclick = () => act('rowNext');
document.getElementById('all').onclick = () => act('all');
document.getElementById('scaleBtn').onclick = () => act('scale');

// ---------- in-headset menu ----------
const MW = 512, MH = 780, SH = 270, BH = (MH - SH) / 6;
const BUTTONS = [
  ['align', () => 'Align A·B·C·D'], ['measure', () => 'Check tile'],
  ['lock', () => S.locked ? 'Unlock' : 'Lock placement'], ['tip', () => 'Calibrate tip'],
  ['rowPrev', () => '◀ Row'], ['rowNext', () => 'Row ▶'],
  ['scale', () => `Scale 1:${SCALES[S.scaleIdx]}`], ['all', () => S.showAll ? 'Hide later rows' : 'Show all rows'],
  ['grid', () => S.grid ? 'Floor grid: on' : 'Floor grid: off'], ['labels', () => S.labels ? 'Labels: on' : 'Labels: off'],
  ['step', () => `Nudge ${STEPS_MM[S.stepIdx]} mm`], [() => S.mode !== 'idle' ? 'cancel' : 'undo', () => S.mode !== 'idle' ? 'Cancel' : 'Delete last check'],
];
const btnId = b => typeof b[0] === 'function' ? b[0]() : b[0];
const menuCanvas = document.createElement('canvas'); menuCanvas.width = MW; menuCanvas.height = MH;
const menuTex = new THREE.CanvasTexture(menuCanvas); menuTex.colorSpace = THREE.SRGBColorSpace;
const menu = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16 * MH / MW), new THREE.MeshBasicMaterial({ map: menuTex, transparent: true, depthTest: false }));
menu.renderOrder = 20;
let hover = -1;
function drawMenu() {
  const g = menuCanvas.getContext('2d');
  g.clearRect(0, 0, MW, MH);
  g.fillStyle = 'rgba(10,12,14,0.9)'; g.beginPath(); g.roundRect(0, 0, MW, MH, 22); g.fill();
  g.fillStyle = S.locked ? '#ff8a80' : '#fff'; g.font = 'bold 28px system-ui, sans-serif';
  g.fillText(`Row ${S.row}/${NROWS}  ·  1:${SCALES[S.scaleIdx]}  ·  ${S.locked ? 'LOCKED' : 'unlocked'}`, 18, 38);
  g.font = '20px system-ui, sans-serif'; g.fillStyle = '#9fb0c0';
  const nA = SETOUT_KEYS.filter(k => anchors[k]).length;
  g.fillText(`Anchors ${S.tracked}/${nA || 4} · laptop: ${S.link} · voice: ${voice.on ? 'on' : 'off'}`, 18, 68);
  g.fillStyle = SCALES[S.scaleIdx] === 1 ? '#e6edf3' : '#ffb020'; g.font = '21px system-ui, sans-serif';
  let y = 100, line = '';
  for (const w of S.msg.split(' ')) {
    if (g.measureText(line + w).width > MW - 36) { if (y > SH - 14) break; g.fillText(line, 18, y); line = ''; y += 26; }
    line += w + ' ';
  }
  if (y <= SH - 14) g.fillText(line, 18, y);
  BUTTONS.forEach((b, i) => {
    const id = btnId(b), cx = (i % 2) * (MW / 2), cy = SH + Math.floor(i / 2) * BH;
    const active = { align: 'align', measure: 'check', tip: 'tip' }[id] === S.mode;
    g.fillStyle = i === hover ? '#2f6fd6' : active ? '#7a5a10' : (id === 'lock' && S.locked) ? '#6a2a2a' : '#262c33';
    g.beginPath(); g.roundRect(cx + 8, cy + 6, MW / 2 - 16, BH - 12, 12); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 24px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(b[1](), cx + MW / 4, cy + BH / 2); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  });
  menuTex.needsUpdate = true;
}

// ---------- controllers ----------
const raycaster = new THREE.Raycaster();
const controllers = [0, 1].map(i => {
  const c = renderer.xr.getController(i);
  const ballMat = new THREE.MeshBasicMaterial({ color: 0xffe600 });
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.005, 16, 12), ballMat);
  const stem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xffe600 }));
  const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.0006, 0.0006, 1, 6), new THREE.MeshBasicMaterial({ color: 0x6fa8ff }));
  ray.rotation.x = Math.PI / 2; ray.visible = false;
  c.add(tip, stem, ray);
  c.userData = { tip, stem, ray, ballMat, hand: null };
  c.addEventListener('connected', e => {
    c.userData.hand = e.data.handedness; setTip(c);
    if (e.data.handedness === 'left') { menu.position.set(0, 0.1, -0.06); menu.rotation.x = -0.7; c.add(menu); drawMenu(); }
  });
  c.addEventListener('disconnected', () => { if (menu.parent === c) c.remove(menu); });
  c.addEventListener('select', () => {
    if (c.userData.hand === 'right' && hover >= 0) { act(btnId(BUTTONS[hover])); return; }
    if (S.mode === 'tip') { S.pivot = { c, mats: [], t0: performance.now() }; msg('Keep the tip on the point and tilt the controller around it…'); return; }
    if (S.mode !== 'idle' && !S.cap) { S.cap = { c, samples: [], skip: 8 }; c.userData.ballMat.color.set(0xff3b30); }
  });
  scene.add(c);
  return c;
});
function setTip(c) {
  const o = settings.tip[c.userData.hand] || [0, 0, -0.035];
  c.userData.tip.position.fromArray(o);
  c.userData.stem.geometry.setFromPoints([new THREE.Vector3(), new THREE.Vector3().fromArray(o)]);
}
const tipWorld = c => c.userData.tip.getWorldPosition(new THREE.Vector3());

function updateCapture() {
  if (S.cap) {
    const cap = S.cap;
    if (cap.skip > 0) cap.skip--; else cap.samples.push(tipWorld(cap.c));
    if (cap.samples.length >= settings.captureFrames) {
      S.cap = null; cap.c.userData.ballMat.color.set(0xffe600);
      const mean = cap.samples.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / cap.samples.length);
      const spread = Math.sqrt(cap.samples.reduce((s, p) => s + p.distanceToSquared(mean), 0) / cap.samples.length) * 1000;
      if (spread > settings.holdMM) { msg(`Hand moved (±${spread.toFixed(1)} mm). Hold the tip still and pull the trigger again (or say "mark").`); speak(['hold_still']); }
      else capture(mean);
    }
  }
  if (S.pivot) {
    const pv = S.pivot;
    pv.c.updateMatrixWorld(); pv.mats.push(pv.c.matrixWorld.clone());
    if (performance.now() - pv.t0 > 6000) {
      S.pivot = null; S.mode = 'idle';
      const r = solvePivot(pv.mats);
      if (!r || r.spreadDeg < 25) msg('Not enough tilting. Run Calibrate tip again and tilt the controller further (about 30–45° each way).');
      else if (r.rmsMM > 4) msg(`The tip slid (±${r.rmsMM.toFixed(1)} mm). Run Calibrate tip again keeping the tip fixed.`);
      else {
        settings.tip[pv.c.userData.hand] = r.offset.toArray().map(x => +x.toFixed(5)); saveSettings(settings);
        controllers.forEach(c => c.userData.hand && setTip(c));
        msg(`Tip calibrated (${pv.c.userData.hand}): ±${r.rmsMM.toFixed(1)} mm. The yellow ball now sits on your physical tip – touch marks and tiles with it.`);
      }
    }
  }
}
function updatePointer() {
  const right = controllers.find(c => c.userData.hand === 'right');
  let h = -1;
  if (right && menu.parent) {
    raycaster.setFromXRController(right);
    const hit = raycaster.intersectObject(menu, false)[0];
    right.userData.ray.visible = !!hit;
    if (hit) {
      right.userData.ray.scale.set(1, hit.distance, 1); right.userData.ray.position.set(0, 0, -hit.distance / 2);
      const px = hit.uv.x * MW, py = (1 - hit.uv.y) * MH;
      if (py > SH) h = Math.floor((py - SH) / BH) * 2 + Math.floor(px / (MW / 2));
      if (h >= BUTTONS.length) h = -1;
    }
  }
  if (h !== hover) { hover = h; drawMenu(); }
}
const prevBtn = new Map();
const pressed = (key, now) => { const was = prevBtn.get(key); prevBtn.set(key, now); return now && !was; };
function pollInput() {
  for (const src of session.inputSources) {
    const gp = src.gamepad; if (!gp) continue;
    const b = gp.buttons, sx = gp.axes[2] || 0, sy = gp.axes[3] || 0;
    if (src.handedness === 'right') {
      if (pressed('rA', b[4]?.pressed)) act('align');
      if (pressed('rB', b[5]?.pressed)) act('measure');
      if (pressed('rR', sx > 0.7)) act('rowNext');
      if (pressed('rL', sx < -0.7)) act('rowPrev');
    } else if (src.handedness === 'left') {
      if (pressed('lX', b[4]?.pressed)) act('step');
      if (pressed('lY', b[5]?.pressed)) act('labels');
      if (pressed('lStick', b[3]?.pressed)) act('lock');
      const grip = b[1]?.pressed, st = STEPS_MM[S.stepIdx] / 1000;
      if (grip) {
        if (pressed('lRotR', sx > 0.7)) nudge(0, 0, -0.1);
        if (pressed('lRotL', sx < -0.7)) nudge(0, 0, 0.1);
      } else {
        if (pressed('lR', sx > 0.7)) nudge(st, 0);
        if (pressed('lL', sx < -0.7)) nudge(-st, 0);
        if (pressed('lU', sy < -0.7)) nudge(0, -st);
        if (pressed('lD', sy > 0.7)) nudge(0, st);
      }
    }
  }
}

// ---------- anchors ----------
async function createAnchors(frame) {
  const req = pendingAnchors; pendingAnchors = null;
  const base = S.msg.replace(' Saving 4 anchors…', '');
  if (!frame.createAnchor) { msg(base + ' (No anchor support here – re-align if it shifts.)'); return; }
  try {
    const made = await Promise.all(SETOUT_KEYS.map(k => frame.createAnchor(new XRRigidTransform({ x: req[k].x, y: req[k].y, z: req[k].z }), refSpace)));
    anchors = {}; SETOUT_KEYS.forEach((k, i) => { anchors[k] = { anchor: made[i], tracked: true }; });
    if (made[0].requestPersistentHandle) {
      const old = JSON.parse(localStorage.getItem(K.anchors) || 'null');
      if (old && session.deletePersistentAnchor) for (const u of Object.values(old)) { try { await session.deletePersistentAnchor(u); } catch (e) { } }
      const saved = {};
      for (const k of SETOUT_KEYS) saved[k] = await anchors[k].anchor.requestPersistentHandle();
      localStorage.setItem(K.anchors, JSON.stringify(saved));
      msg(base + ' 4 anchors saved – press Lock placement to freeze it.');
    } else msg(base + ' Anchored (not saved between visits here).');
  } catch (e) { msg('Placed, but anchors failed: ' + e.message); }
}
async function restoreAnchors() {
  const saved = JSON.parse(localStorage.getItem(K.anchors) || 'null');
  if (!saved || !session.restorePersistentAnchor) return;
  const got = await Promise.allSettled(SETOUT_KEYS.map(k => session.restorePersistentAnchor(saved[k])));
  anchors = {};
  got.forEach((g, i) => { if (g.status === 'fulfilled') anchors[SETOUT_KEYS[i]] = { anchor: g.value, tracked: false }; });
  const n = Object.keys(anchors).length;
  if (n >= 2) msg(`Restored the saved placement (${n}/4 anchors)${S.locked ? ' – LOCKED' : ''}.`);
  else msg('Saved anchors not found in this room. Align A, B, C, D.');
}

// ---------- room (Space Setup planes + boundary) ----------
function drawRoom(frame) {
  roomGroup.clear();
  if (frame.detectedPlanes) for (const plane of frame.detectedPlanes) {
    const pose = frame.getPose(plane.planeSpace, refSpace); if (!pose) continue;
    const m = new THREE.Matrix4().fromArray(pose.transform.matrix);
    const pts = plane.polygon.map(p => new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(m));
    roomGroup.add(rods(pts.map((p, i) => [p, pts[(i + 1) % pts.length]]), 0.004, plane.semanticLabel === 'floor' ? 0x6fa8ff : 0xb68cff, 0.8));
  }
  if (boundedSpace?.boundsGeometry?.length) {
    const pose = frame.getPose(boundedSpace, refSpace);
    if (pose) {
      const m = new THREE.Matrix4().fromArray(pose.transform.matrix);
      const pts = boundedSpace.boundsGeometry.map(p => new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(m));
      roomGroup.add(rods(pts.map((p, i) => [p, pts[(i + 1) % pts.length]]), 0.004, 0x00e0c0, 0.8));
    }
  }
}

// ---------- laptop link ----------
function state() {
  return { version: VERSION, inXR: S.inXR, aligned: !!S.fit, locked: S.locked, tracked: S.tracked,
    anchors: SETOUT_KEYS.filter(k => anchors[k]).length, mode: S.mode, msg: S.msg, row: S.row, nrows: NROWS,
    scale: SCALES[S.scaleIdx], showAll: S.showAll, labels: S.labels, grid: S.grid, step: STEPS_MM[S.stepIdx],
    residuals: S.fit?.residuals?.map(r => +r.xy.toFixed(1)) ?? null, fitKeys: S.fit?.keys ?? null, settings,
    voice: voice.on ? 'on' : 'off', voiceStatus: S.voice || 'off', heard: S.heard || '' };
}
function onLinkMessage(m) {
  switch (m.type) {
    case 'hello': link.send({ type: 'state', state: state() }); link.send({ type: 'results', results }); break;
    case 'act': act(m.id); break;
    case 'row': S.row = Math.min(NROWS, Math.max(1, m.row)); applyRows(); break;
    case 'nudge': nudge((m.dx || 0) / 1000, (m.dz || 0) / 1000, m.rot || 0); break;
    case 'settings':
      settings = { ...settings, ...m.settings, tip: settings.tip }; saveSettings(settings); drawHeat();
      msg('Settings updated from the laptop.'); break;
    case 'delete': results = results.filter(r => r.id !== m.id); saveResults(); break;
    case 'clear': results = []; saveResults(); break;
    case 'resetNudge': if (!blockedIfLocked()) { adjust.identity(); saveAdjust(); msg('Nudges reset.'); } break;
  }
}
function setLink(s) {
  S.link = s; drawMenu(); dirty = true;
  const el = document.getElementById('linkStatus');
  el.textContent = { connecting: 'connecting…', connected: 'connected ✔', lost: 'connection lost – retrying', 'laptop-offline': 'laptop app not open – retrying', error: 'error – retrying', off: 'not connected' }[s] || s;
  el.className = s === 'connected' ? 'ok' : '';
  if (s === 'connected') { link?.send({ type: 'state', state: state() }); link?.send({ type: 'results', results }); }
}
async function connectLaptop(code) {
  link?.stop?.(); link = null;
  code = (code || '').replace(/\D/g, '');
  if (code.length !== 6) { setLink('off'); return; }
  localStorage.setItem(K.link, code);
  try { link = await join(code, { onMessage: onLinkMessage, onStatus: setLink }); } catch (e) { setLink('error'); }
}
document.getElementById('linkBtn').onclick = () => connectLaptop(document.getElementById('linkCode').value);
document.getElementById('linkCode').value = localStorage.getItem(K.link) || '';
setInterval(() => {
  if (!link?.connected) return;
  const s = JSON.stringify(state());
  if (dirty || s !== lastState) { link.send({ type: 'state', state: JSON.parse(s) }); lastState = s; dirty = false; }
}, 400);

// ---------- session ----------
const sessionInit = { requiredFeatures: ['local-floor'], optionalFeatures: ['anchors', 'plane-detection', 'bounded-floor', 'hand-tracking'] };
document.getElementById('arSlot').appendChild(ARButton.createButton(renderer, sessionInit));
renderer.xr.addEventListener('sessionstart', async () => {
  session = renderer.xr.getSession(); refSpace = renderer.xr.getReferenceSpace();
  S.inXR = true; S.fit = null; S.world = {}; S.tracked = 0; S.mode = 'idle'; anchors = {}; boundedSpace = null;
  session.requestReferenceSpace('bounded-floor').then(s => { boundedSpace = s; }).catch(() => { });
  msg('Press A (or "Align A·B·C·D") and touch the 4 floor marks.');
  if (localStorage.getItem('vaultAR.voice') === '1' && !voice.on) voice.start().catch(() => { });
  await restoreAnchors();
});
renderer.xr.addEventListener('sessionend', () => {
  session = null; S.inXR = false; S.mode = 'idle'; S.cap = S.pivot = null; hover = -1;
  msg('Desktop preview. Enter AR on the Quest to place the vault.');
});
let frameNo = 0;
renderer.setAnimationLoop((t, frame) => {
  if (frame && session) {
    frameNo++;
    pollInput(); updatePointer(); updateCapture();
    let tracked = 0;
    for (const k of SETOUT_KEYS) {
      const a = anchors[k]; if (!a) continue;
      const pose = frame.getPose(a.anchor.anchorSpace, refSpace);
      a.tracked = !!pose;
      if (pose) { S.world[k] = v3(pose.transform.position); tracked++; }
    }
    if (tracked) refit();                       // otherwise keep the last placement (it does not move)
    if (tracked !== S.tracked) { S.tracked = tracked; drawMenu(); dirty = true; }
    if (pendingAnchors && S.fit) createAnchors(frame);
    if (frameNo % 90 === 1) drawRoom(frame);
  } else orbit.update();
  updatePlacement();
  renderer.render(scene, camera);
});

applyRows(); drawHeat(); renderTable(); msg(S.msg);
if (localStorage.getItem(K.link)) connectLaptop(localStorage.getItem(K.link));
window.__vault = { data, model, mS, act, capture, nudge, controllers, connectLaptop, voice, voiceCommand,
  get results() { return results; }, get settings() { return settings; }, get S() { return S; }, get link() { return link; } };
