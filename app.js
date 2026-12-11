// Catalan vault – WebXR AR guidelines for Meta Quest (passthrough, immersive-ar). Version 2.
// - Floor: Quest floor / Space Setup floor / touched floor; floor grid + room outline
// - Placement: touch floor marks A and D; two anchors (A, D) keep it fixed and are saved
// - Scale: 1:1 for building, 1:2 / 1:5 / 1:10 for previewing
// - As-built check: touch two corners of a laid tile -> deviation vs the Rhino design
// Geometry: vault_guides.json (meters, Rhino axes: X span, Y width, Z up).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ARButton } from 'three/addons/webxr/ARButton.js';

const K = { anchors: 'vaultAR.anchors.v2', adjust: 'vaultAR.adjust.v2', row: 'vaultAR.row',
            results: 'vaultAR.asbuilt.v1', scale: 'vaultAR.scale' };
const STEPS_MM = [1, 5, 10];
const SCALES = [1, 2, 5, 10];
const TOL = { okMM: 5, okDeg: 1, warnMM: 10, warnDeg: 2 };     // tile check thresholds
const PALETTE = [0x00ff78, 0x00c8ff, 0xff3cdc, 0xffe600];
const STATUS_COLOR = { OK: 0x2ee66b, CHECK: 0xffb020, FIX: 0xff3b30 };

// ---------- data ----------
const params = new URLSearchParams(location.search);
if (params.has('emulate')) {                       // desktop testing with Meta's WebXR emulator
  const { XRDevice, metaQuest3 } = await import('https://esm.sh/iwer@2');
  const dev = new XRDevice(metaQuest3); dev.installRuntime({ forceInstall: true }); window.__xrDevice = dev;
}
const data = await (await fetch('vault_guides.json')).json();
const toV = ([x, y, z]) => new THREE.Vector3(x, z, -y);          // Rhino (Z up) -> WebXR (Y up)
const toR = v => new THREE.Vector3(v.x, -v.z, v.y);               // WebXR -> Rhino
const NROWS = data.rows;
const mA = toV(data.setout.A), mD = toV(data.setout.D);
const mMid = mA.clone().add(mD).multiplyScalar(0.5);
const AD_MM = mA.distanceTo(mD) * 1000;
document.getElementById('adDist').textContent = AD_MM.toFixed(1);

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
scene.add(new THREE.HemisphereLight(0xffffff, 0x555555, 2));
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const model = new THREE.Group(); model.matrixAutoUpdate = false; scene.add(model);
const UP = new THREE.Vector3(0, 1, 0);
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

// ---------- helpers ----------
function rods(segments, radius, color, opacity = 1) {
  const geo = new THREE.CylinderGeometry(radius, radius, 1, 6, 1, true);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, segments.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  segments.forEach(([a, b], i) => {
    const d = new THREE.Vector3().subVectors(b, a);
    q.setFromUnitVectors(UP, d.clone().normalize());
    s.set(1, Math.max(d.length(), 1e-6), 1);
    m.compose(a.clone().addScaledVector(d, 0.5), q, s);
    mesh.setMatrixAt(i, m);
  });
  mesh.count = segments.length;
  return mesh;
}

function label(text, color = '#ffffff', h = 0.035) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.65)'; g.beginPath(); g.roundRect(4, 4, 248, 88, 18); g.fill();
  g.fillStyle = color; g.font = 'bold 52px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 50);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(h * 256 / 96, h, 1); sp.renderOrder = 10;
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
    const sp = label(t.name);
    sp.position.copy(outC).addScaledVector(outC.clone().sub(inC).normalize(), 0.03);
    labels.add(sp);
  }
  const color = PALETTE[(r - 1) % PALETTE.length];
  const fillGeo = new THREE.BufferGeometry();
  fillGeo.setAttribute('position', new THREE.Float32BufferAttribute(fillPos, 3));
  const current = new THREE.Group();
  current.add(rods(segs, 0.0015, color));
  current.add(new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })));
  const done = rods(segs, 0.0008, 0x2fae63, 0.45);
  const ghost = rods(segs, 0.0006, 0xffffff, 0.18);
  model.add(current, done, ghost, labels);
  rows.push({ current, done, ghost, labels });
}

// set-out marks A-D + foot lines (part of the model)
{
  const so = Object.fromEntries(Object.entries(data.setout).map(([k, v]) => [k, toV(v)]));
  const segs = [[so.A, so.B], [so.C, so.D]];
  for (const p of Object.values(so)) {
    segs.push([p.clone().add(new THREE.Vector3(-0.06, 0, 0)), p.clone().add(new THREE.Vector3(0.06, 0, 0))]);
    segs.push([p.clone().add(new THREE.Vector3(0, 0, -0.06)), p.clone().add(new THREE.Vector3(0, 0, 0.06))]);
  }
  model.add(rods(segs, 0.002, 0xff3b30));
  for (const [k, p] of Object.entries(so)) {
    const sp = label(k, '#ff6b60', 0.05); sp.position.copy(p).add(new THREE.Vector3(0, 0.05, 0)); model.add(sp);
  }
}

// as-built (measured) edges, drawn inside the model so they stay with it
const asbuiltGroup = new THREE.Group(); model.add(asbuiltGroup);

// ---------- world helpers: floor grid, room outline, anchor markers ----------
const floorGrid = new THREE.Group(); scene.add(floorGrid);
{
  const g1 = new THREE.GridHelper(8, 80, 0x6fa8ff, 0x6fa8ff);
  g1.material.transparent = true; g1.material.opacity = 0.18; g1.material.depthWrite = false;
  const g2 = new THREE.GridHelper(8, 8, 0x9cc4ff, 0x9cc4ff);
  g2.material.transparent = true; g2.material.opacity = 0.45; g2.material.depthWrite = false;
  floorGrid.add(g1, g2);
}
const roomGroup = new THREE.Group(); scene.add(roomGroup);
const markers = {};
for (const k of ['A', 'D']) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x2ee66b });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.003, 8, 32), mat); ring.rotation.x = Math.PI / 2;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.25, 6), mat); pole.position.y = 0.125;
  const cap = label('anchor ' + k, '#2ee66b', 0.035); cap.position.y = 0.29;
  g.add(ring, pole, cap); g.userData.mat = mat; g.visible = false;
  scene.add(g); markers[k] = g;
}

// ---------- state ----------
const S = {
  row: Math.min(NROWS, Math.max(1, +localStorage.getItem(K.row) || 1)),
  showAll: false, labels: true, grid: true, stepIdx: 1,
  scaleIdx: Math.max(0, SCALES.indexOf(+localStorage.getItem(K.scale) || 1)),
  mode: 'idle', tmp: null,
  floorY: 0, floorSrc: 'Quest floor', floorTouched: false,
  pa: null, pd: null, aligned: false, tracked: false,
  msg: 'Desktop preview. Enter AR on the Quest to place the vault.',
  last: null, inXR: false,
};
let adjust = loadMatrix(K.adjust);
let anchors = { A: null, D: null }, pendingAnchors = null;
let refSpace = null, session = null, boundedSpace = null, boundsDrawn = false;
let results = JSON.parse(localStorage.getItem(K.results) || '[]');

function loadMatrix(key) {
  const a = JSON.parse(localStorage.getItem(key) || 'null');
  return a ? new THREE.Matrix4().fromArray(a) : new THREE.Matrix4();
}
function saveAdjust() { localStorage.setItem(K.adjust, JSON.stringify(adjust.toArray())); }

// ---------- placement maths ----------
function solve(rA, rD) {
  // yaw + translation putting model points A, D onto rA, rD (no scaling)
  const ang = Math.atan2(mD.z - mA.z, mD.x - mA.x) - Math.atan2(rD.z - rA.z, rD.x - rA.x);
  const q = new THREE.Quaternion().setFromAxisAngle(UP, ang);
  const floorY = (rA.y + rD.y) / 2;
  const midR = new THREE.Vector3((rA.x + rD.x) / 2, floorY, (rA.z + rD.z) / 2);
  const midM = mA.clone().add(mD).multiplyScalar(0.5).applyQuaternion(q);
  return new THREE.Matrix4().compose(midR.sub(midM), q, new THREE.Vector3(1, 1, 1));
}
function scaleMat() {
  const s = 1 / SCALES[S.scaleIdx];
  return new THREE.Matrix4().makeTranslation(mMid.x, mMid.y, mMid.z)
    .multiply(new THREE.Matrix4().makeScale(s, s, s))
    .multiply(new THREE.Matrix4().makeTranslation(-mMid.x, -mMid.y, -mMid.z));
}
function updatePlacement() {
  if (!S.inXR) {                                   // desktop preview at the origin
    model.matrix.copy(scaleMat()); model.visible = true;
  } else if (S.pa && S.pd) {
    const base = solve(S.pa, S.pd);
    model.matrix.copy(base.clone().multiply(adjust).multiply(scaleMat())); model.visible = true;
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); base.decompose(p, q, s);
    floorGrid.quaternion.copy(q);
    const mid = S.pa.clone().add(S.pd).multiplyScalar(0.5);
    floorGrid.position.set(mid.x, S.floorY + 0.002, mid.z);
  } else {
    model.visible = false;
    floorGrid.position.set(0, S.floorY + 0.002, 0);
  }
  model.matrixWorldNeedsUpdate = true;
  floorGrid.visible = S.grid && S.inXR;
  roomGroup.visible = S.grid && S.inXR;
  for (const [k, p] of [['A', S.pa], ['D', S.pd]]) {
    const g = markers[k]; g.visible = S.inXR && !!p;
    if (p) g.position.copy(p);
    g.userData.mat.color.set(anchors[k] ? (S.tracked ? 0x2ee66b : 0xffb020) : 0x9aa3ad);
  }
}

// ---------- rows ----------
function applyRows() {
  rows.forEach((g, i) => {
    const r = i + 1;
    g.current.visible = r === S.row;
    g.labels.visible = r === S.row && S.labels;
    g.done.visible = r < S.row;
    g.ghost.visible = r > S.row && S.showAll;
  });
  localStorage.setItem(K.row, S.row);
  document.getElementById('rowLabel').textContent = `Row ${S.row} / ${NROWS}`;
  document.getElementById('all').textContent = S.showAll ? 'Hide later rows' : 'Show all';
  document.getElementById('scaleBtn').textContent = `Scale 1:${SCALES[S.scaleIdx]}`;
  drawMenu();
}

// ---------- messages ----------
function msg(t) { S.msg = t; document.getElementById('status').textContent = t; drawMenu(); }

// ---------- actions ----------
function act(id) {
  switch (id) {
    case 'align': S.mode = 'A'; msg('ALIGN: put the yellow tip ball on floor mark A, pull the trigger.'); break;
    case 'floor': S.mode = 'F'; msg('FLOOR: touch the floor with the tip ball, pull the trigger.'); break;
    case 'floorAuto':
      S.floorTouched = false; S.floorSrc = 'Quest floor'; S.floorY = 0;
      msg('Floor: automatic (Space Setup floor if available, else Quest floor). Re-align to apply.'); break;
    case 'measure':
      if (!S.aligned) { msg('Align first (A–D), then measure tiles.'); break; }
      if (SCALES[S.scaleIdx] !== 1) { msg('Measuring only works at scale 1:1.'); break; }
      S.mode = 'M1'; msg('CHECK TILE: touch one TOP corner of the laid tile (on its side edge), trigger.'); break;
    case 'scale':
      S.scaleIdx = (S.scaleIdx + 1) % SCALES.length; localStorage.setItem(K.scale, SCALES[S.scaleIdx]);
      msg(SCALES[S.scaleIdx] === 1 ? 'Scale 1:1 – real size, for building.' :
        `PREVIEW 1:${SCALES[S.scaleIdx]} – not for building or measuring.`);
      applyRows(); break;
    case 'rowPrev': S.row = Math.max(1, S.row - 1); applyRows(); break;
    case 'rowNext': S.row = Math.min(NROWS, S.row + 1); applyRows(); break;
    case 'all': S.showAll = !S.showAll; applyRows(); break;
    case 'labels': S.labels = !S.labels; applyRows(); break;
    case 'grid': S.grid = !S.grid; drawMenu(); break;
    case 'step': S.stepIdx = (S.stepIdx + 1) % STEPS_MM.length; drawMenu(); break;
    case 'undo':
      if (results.length) { const r = results.pop(); saveResults(); msg(`Deleted check of ${r.tile}.`); }
      else msg('No checks to delete.');
      break;
  }
}

function capture(p) {
  if (S.mode === 'A') { S.tmp = p.clone(); S.mode = 'D'; msg('Got A. Now put the tip ball on floor mark D, pull the trigger.'); return; }
  if (S.mode === 'D') {
    const a = S.tmp, d = p;
    const err = Math.hypot(d.x - a.x, d.z - a.z) * 1000 - AD_MM;
    S.pa = new THREE.Vector3(a.x, S.floorY, a.z);
    S.pd = new THREE.Vector3(d.x, S.floorY, d.z);
    for (const k of ['A', 'D']) { anchors[k]?.delete?.(); anchors[k] = null; }
    adjust.identity(); saveAdjust();
    S.aligned = true; S.mode = 'idle';
    pendingAnchors = { A: S.pa.clone(), D: S.pd.clone() };
    msg(`Aligned on the ${S.floorSrc}. A–D measured ${err >= 0 ? '+' : ''}${err.toFixed(0)} mm vs model` +
      (Math.abs(err) > 20 ? ' – CHECK your floor marks and align again.' : '. Saving anchors…'));
    return;
  }
  if (S.mode === 'F') {
    S.floorY = p.y; S.floorSrc = 'touched floor'; S.floorTouched = true; S.mode = 'idle';
    if (S.aligned) {
      S.pa.y = S.floorY; S.pd.y = S.floorY;
      for (const k of ['A', 'D']) { anchors[k]?.delete?.(); anchors[k] = null; }
      pendingAnchors = { A: S.pa.clone(), D: S.pd.clone() };
    }
    msg(`Floor set at the touched height (${(p.y * 1000).toFixed(0)} mm vs Quest floor).`);
    return;
  }
  if (S.mode === 'M1') { S.tmp = p.clone(); S.mode = 'M2'; msg('Now touch the OTHER top corner on the SAME side edge, trigger.'); return; }
  if (S.mode === 'M2') { S.mode = 'idle'; evaluate(S.tmp, p); }
}

// ---------- as-built check ----------
function evaluate(w1, w2) {
  const inv = model.matrix.clone().invert();
  const p1 = toR(w1.clone().applyMatrix4(inv)), p2 = toR(w2.clone().applyMatrix4(inv));   // Rhino metres
  let best = null;
  for (const t of data.tiles) {
    const c = t.c.map(a => new THREE.Vector3(...a));
    for (const [i, j, side] of [[0, 1, 'Y-'], [3, 2, 'Y+']]) {
      const dl = c[i].z <= c[j].z ? c[i] : c[j], du = c[i].z <= c[j].z ? c[j] : c[i];
      const a = p1.distanceTo(dl) + p2.distanceTo(du), b = p1.distanceTo(du) + p2.distanceTo(dl);
      const cost = Math.min(a, b);
      if (!best || cost < best.cost) best = { t, side, dl, du, ml: a <= b ? p1 : p2, mu: a <= b ? p2 : p1, cost };
    }
  }
  if (!best || best.cost > 0.3) { msg('No tile matched those two points. Touch two top corners of a laid tile.'); return; }
  const { t, side, dl, du, ml, mu } = best;
  const mm = v => v * 1000;
  const dMid = ml.clone().add(mu).multiplyScalar(0.5).sub(dl.clone().add(du).multiplyScalar(0.5));
  const tilt = (lo, hi) => THREE.MathUtils.radToDeg(Math.atan2(hi.z - lo.z, Math.hypot(hi.x - lo.x, hi.y - lo.y)));
  const twist = (lo, hi) => THREE.MathUtils.radToDeg(Math.atan2(hi.y - lo.y, Math.hypot(hi.x - lo.x, hi.z - lo.z)));
  const r = {
    tile: t.name, side, time: new Date().toISOString(),
    design: { lower: dl.toArray(), upper: du.toArray() }, measured: { lower: ml.toArray(), upper: mu.toArray() },
    dx: mm(dMid.x), dy: mm(dMid.y), dz: mm(dMid.z),
    tiltDesign: tilt(dl, du), tiltMeasured: tilt(ml, mu),
    dTilt: tilt(ml, mu) - tilt(dl, du), dTwist: twist(ml, mu) - twist(dl, du),
    edgeMM: mm(ml.distanceTo(mu)), edgeDesignMM: mm(dl.distanceTo(du)),
  };
  const pos = Math.max(Math.abs(r.dx), Math.abs(r.dy), Math.abs(r.dz));
  const ang = Math.max(Math.abs(r.dTilt), Math.abs(r.dTwist));
  r.status = pos <= TOL.okMM && ang <= TOL.okDeg ? 'OK' : pos <= TOL.warnMM && ang <= TOL.warnDeg ? 'CHECK' : 'FIX';
  const fix = [];
  if (Math.abs(r.dx) > TOL.okMM) fix.push(`move ${Math.abs(r.dx).toFixed(0)} mm toward the ${r.dx > 0 ? 'A–B' : 'C–D'} foot`);
  if (Math.abs(r.dy) > TOL.okMM) fix.push(`move ${Math.abs(r.dy).toFixed(0)} mm toward the ${r.dy > 0 ? 'A–C' : 'B–D'} side`);
  if (Math.abs(r.dz) > TOL.okMM) fix.push(`${r.dz > 0 ? 'lower' : 'raise'} it ${Math.abs(r.dz).toFixed(0)} mm`);
  if (Math.abs(r.dTilt) > TOL.okDeg) fix.push(`make it ${r.dTilt > 0 ? 'flatter' : 'steeper'} by ${Math.abs(r.dTilt).toFixed(1)}°`);
  if (Math.abs(r.dTwist) > TOL.okDeg) fix.push(`untwist ${Math.abs(r.dTwist).toFixed(1)}°`);
  r.advice = fix.length ? fix.join('; ') : 'within tolerance';
  results = results.filter(x => !(x.tile === r.tile && x.side === r.side));
  results.push(r); saveResults();
  S.last = r;
  msg(`${r.tile} ${r.status}: X ${sg(r.dx)} Y ${sg(r.dy)} Z ${sg(r.dz)} mm, angle ${sg(r.dTilt, 1)}°. ` +
    (fix.length ? 'Fix: ' + r.advice + '.' : 'Good.'));
  return r;
}
const sg = (v, d = 0) => (v >= 0 ? '+' : '') + v.toFixed(d);

function saveResults() {
  localStorage.setItem(K.results, JSON.stringify(results));
  drawAsBuilt(); renderTable();
}
function drawAsBuilt() {
  asbuiltGroup.clear();
  for (const status of ['OK', 'CHECK', 'FIX']) {
    const segs = results.filter(r => r.status === status)
      .map(r => [toV(r.measured.lower), toV(r.measured.upper)]);
    if (segs.length) asbuiltGroup.add(rods(segs, 0.003, STATUS_COLOR[status]));
  }
  for (const r of results) {
    const p = toV(r.measured.upper);
    const sp = label(`${r.tile} ${r.status}`, '#' + STATUS_COLOR[r.status].toString(16).padStart(6, '0'), 0.03);
    sp.position.copy(p).add(new THREE.Vector3(0, 0.04, 0)); asbuiltGroup.add(sp);
  }
}

// ---------- results table + CSV (2D page) ----------
function renderTable() {
  const tb = document.getElementById('results');
  document.getElementById('resCount').textContent = results.length;
  tb.innerHTML = results.slice().reverse().map(r =>
    `<tr class="${r.status}"><td>${r.tile}</td><td>${r.status}</td><td>${sg(r.dx)}</td><td>${sg(r.dy)}</td>` +
    `<td>${sg(r.dz)}</td><td>${sg(r.dTilt, 1)}</td><td>${r.advice}</td></tr>`).join('');
}
function csv() {
  const h = ['tile', 'side', 'status', 'dx_mm', 'dy_mm', 'dz_mm', 'd_tilt_deg', 'd_twist_deg', 'tilt_design_deg',
    'tilt_measured_deg', 'edge_mm', 'edge_design_mm',
    'design_lower_x', 'design_lower_y', 'design_lower_z', 'design_upper_x', 'design_upper_y', 'design_upper_z',
    'measured_lower_x', 'measured_lower_y', 'measured_lower_z', 'measured_upper_x', 'measured_upper_y', 'measured_upper_z',
    'advice', 'time'];
  const f = v => (v * 1000).toFixed(1);
  const lines = results.map(r => [r.tile, r.side, r.status, r.dx.toFixed(1), r.dy.toFixed(1), r.dz.toFixed(1),
    r.dTilt.toFixed(2), r.dTwist.toFixed(2), r.tiltDesign.toFixed(2), r.tiltMeasured.toFixed(2),
    r.edgeMM.toFixed(1), r.edgeDesignMM.toFixed(1),
    ...r.design.lower.map(f), ...r.design.upper.map(f), ...r.measured.lower.map(f), ...r.measured.upper.map(f),
    `"${r.advice}"`, r.time].join(','));
  return [h.join(','), ...lines].join('\n');
}
document.getElementById('csvBtn').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv()], { type: 'text/csv' }));
  a.download = 'vault_asbuilt.csv'; a.click();
};
document.getElementById('clearBtn').onclick = () => {
  if (confirm('Delete all tile checks stored on this device?')) { results = []; saveResults(); }
};
document.getElementById('prev').onclick = () => act('rowPrev');
document.getElementById('next').onclick = () => act('rowNext');
document.getElementById('all').onclick = () => act('all');
document.getElementById('scaleBtn').onclick = () => act('scale');

// ---------- in-headset menu (on the left controller, pointed at with the right) ----------
const MW = 512, MH = 760, SH = 250, BH = (MH - SH) / 6;
const BUTTONS = [
  ['align', () => 'Align A–D'], ['measure', () => 'Check tile'],
  ['floor', () => 'Set floor (touch)'], ['floorAuto', () => 'Floor: auto'],
  ['rowPrev', () => '◀ Row'], ['rowNext', () => 'Row ▶'],
  ['scale', () => `Scale 1:${SCALES[S.scaleIdx]}`], ['all', () => S.showAll ? 'Hide later rows' : 'Show all rows'],
  ['grid', () => S.grid ? 'Floor/room: on' : 'Floor/room: off'], ['labels', () => S.labels ? 'Labels: on' : 'Labels: off'],
  ['step', () => `Nudge ${STEPS_MM[S.stepIdx]} mm`], ['undo', () => 'Delete last check'],
];
const menuCanvas = document.createElement('canvas'); menuCanvas.width = MW; menuCanvas.height = MH;
const menuTex = new THREE.CanvasTexture(menuCanvas); menuTex.colorSpace = THREE.SRGBColorSpace;
const menu = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16 * MH / MW),
  new THREE.MeshBasicMaterial({ map: menuTex, transparent: true, depthTest: false }));
menu.renderOrder = 20;
let hover = -1;
function drawMenu() {
  const g = menuCanvas.getContext('2d');
  g.clearRect(0, 0, MW, MH);
  g.fillStyle = 'rgba(10,12,14,0.9)'; g.beginPath(); g.roundRect(0, 0, MW, MH, 22); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 30px system-ui, sans-serif';
  g.fillText(`Row ${S.row}/${NROWS}   Scale 1:${SCALES[S.scaleIdx]}`, 18, 40);
  g.font = '20px system-ui, sans-serif'; g.fillStyle = '#9fb0c0';
  const anc = anchors.A && anchors.D ? (S.tracked ? 'anchors OK' : 'anchors lost') : (S.aligned ? 'not anchored' : 'not aligned');
  g.fillText(`Floor: ${S.floorSrc} · ${anc}`, 18, 70);
  g.fillStyle = SCALES[S.scaleIdx] === 1 ? '#e6edf3' : '#ffb020'; g.font = '21px system-ui, sans-serif';
  let y = 102, line = '';
  for (const w of S.msg.split(' ')) {
    if (g.measureText(line + w).width > MW - 36) { g.fillText(line, 18, y); line = ''; y += 26; if (y > SH - 10) break; }
    line += w + ' ';
  }
  if (y <= SH - 10) g.fillText(line, 18, y);
  BUTTONS.forEach(([id, txt], i) => {
    const cx = (i % 2) * (MW / 2), cy = SH + Math.floor(i / 2) * BH;
    g.fillStyle = i === hover ? '#2f6fd6' : (S.mode !== 'idle' && id === modeButton() ? '#7a5a10' : '#262c33');
    g.beginPath(); g.roundRect(cx + 8, cy + 6, MW / 2 - 16, BH - 12, 12); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 24px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(txt(), cx + MW / 4, cy + BH / 2);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  });
  menuTex.needsUpdate = true;
}
function modeButton() { return { A: 'align', D: 'align', F: 'floor', M1: 'measure', M2: 'measure' }[S.mode]; }

// ---------- controllers ----------
const TIP = new THREE.Vector3(0, 0, -0.035);
const raycaster = new THREE.Raycaster();
const controllers = [0, 1].map(i => {
  const c = renderer.xr.getController(i);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.006, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe600 }));
  tip.position.copy(TIP);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0008, 0.035, 6), new THREE.MeshBasicMaterial({ color: 0xffe600 }));
  stem.rotation.x = Math.PI / 2; stem.position.set(0, 0, -0.0175);
  const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.0006, 0.0006, 1, 6), new THREE.MeshBasicMaterial({ color: 0x6fa8ff }));
  ray.rotation.x = Math.PI / 2; ray.visible = false;
  c.add(tip, stem, ray);
  c.userData = { tip, ray };
  c.addEventListener('connected', e => {
    c.userData.hand = e.data.handedness;
    if (e.data.handedness === 'left') { menu.position.set(0, 0.1, -0.06); menu.rotation.x = -0.7; c.add(menu); drawMenu(); }
  });
  c.addEventListener('disconnected', () => { if (menu.parent === c) c.remove(menu); });
  c.addEventListener('select', () => {
    if (c.userData.hand === 'right' && hover >= 0) { act(BUTTONS[hover][0]); return; }
    if (S.mode !== 'idle') capture(c.userData.tip.getWorldPosition(new THREE.Vector3()));
  });
  scene.add(c);
  return c;
});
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

// gamepad shortcuts
const prevBtn = new Map();
function pressed(key, now) { const was = prevBtn.get(key); prevBtn.set(key, now); return now && !was; }
function pollInput() {
  for (const src of session.inputSources) {
    const gp = src.gamepad; if (!gp) continue;
    const h = src.handedness, b = gp.buttons, ax = gp.axes, sx = ax[2] || 0, sy = ax[3] || 0;
    if (h === 'right') {
      if (pressed('rA', b[4]?.pressed)) act('align');
      if (pressed('rB', b[5]?.pressed)) act('measure');
      if (pressed('rR', sx > 0.7)) act('rowNext');
      if (pressed('rL', sx < -0.7)) act('rowPrev');
    } else if (h === 'left') {
      if (pressed('lX', b[4]?.pressed)) act('step');
      if (pressed('lY', b[5]?.pressed)) act('labels');
      if (!S.aligned) continue;
      const grip = b[1]?.pressed, st = STEPS_MM[S.stepIdx] / 1000;
      let d = null;
      if (grip) {
        if (pressed('lRotR', sx > 0.7)) d = new THREE.Matrix4().makeRotationY(-0.1 * Math.PI / 180);
        if (pressed('lRotL', sx < -0.7)) d = new THREE.Matrix4().makeRotationY(0.1 * Math.PI / 180);
        if (d) d = new THREE.Matrix4().makeTranslation(mMid.x, mMid.y, mMid.z).multiply(d)
          .multiply(new THREE.Matrix4().makeTranslation(-mMid.x, -mMid.y, -mMid.z));
      } else {
        if (pressed('lR', sx > 0.7)) d = new THREE.Matrix4().makeTranslation(st, 0, 0);
        if (pressed('lL', sx < -0.7)) d = new THREE.Matrix4().makeTranslation(-st, 0, 0);
        if (pressed('lU', sy < -0.7)) d = new THREE.Matrix4().makeTranslation(0, 0, -st);
        if (pressed('lD', sy > 0.7)) d = new THREE.Matrix4().makeTranslation(0, 0, st);
      }
      if (d) { adjust.multiply(d); saveAdjust(); msg(grip ? 'Rotated 0.1°.' : `Moved ${STEPS_MM[S.stepIdx]} mm.`); }
    }
  }
}

// ---------- anchors ----------
async function createAnchors(frame) {
  const req = pendingAnchors; pendingAnchors = null;
  if (!frame.createAnchor) { msg('Placed. (No anchor support here – re-align with A if it shifts.)'); return; }
  try {
    const mk = p => frame.createAnchor(new XRRigidTransform({ x: p.x, y: p.y, z: p.z }), refSpace);
    const [a, d] = await Promise.all([mk(req.A), mk(req.D)]);
    anchors = { A: a, D: d };
    if (a.requestPersistentHandle) {
      const old = JSON.parse(localStorage.getItem(K.anchors) || 'null');
      if (old && session.deletePersistentAnchor)
        for (const u of [old.A, old.D]) { try { await session.deletePersistentAnchor(u); } catch (e) { } }
      const saved = { A: await a.requestPersistentHandle(), D: await d.requestPersistentHandle() };
      localStorage.setItem(K.anchors, JSON.stringify(saved));
      msg('Anchored at A and D and saved. It will come back here next time.');
    } else msg('Anchored at A and D (not saved between visits on this browser).');
  } catch (e) { msg('Placed, but anchors failed: ' + e.message); }
}
async function restoreAnchors() {
  const saved = JSON.parse(localStorage.getItem(K.anchors) || 'null');
  if (!saved || !session.restorePersistentAnchor) return false;
  try {
    const [a, d] = await Promise.all([session.restorePersistentAnchor(saved.A), session.restorePersistentAnchor(saved.D)]);
    anchors = { A: a, D: d };
    msg('Restored the saved position (anchors A, D). Use "Align A–D" to redo it.');
    return true;
  } catch (e) { msg('Saved anchors not found in this room. Press A to align.'); return false; }
}

// ---------- room: Space Setup planes + Quest boundary ----------
function drawRoom(frame) {
  roomGroup.clear();
  if (frame.detectedPlanes) {
    for (const plane of frame.detectedPlanes) {
      const pose = frame.getPose(plane.planeSpace, refSpace); if (!pose) continue;
      const m = new THREE.Matrix4().fromArray(pose.transform.matrix);
      const pts = plane.polygon.map(p => new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(m));
      const segs = pts.map((p, i) => [p, pts[(i + 1) % pts.length]]);
      const isFloor = plane.semanticLabel === 'floor';
      roomGroup.add(rods(segs, 0.004, isFloor ? 0x6fa8ff : 0xb68cff, 0.8));
      if (isFloor && !S.floorTouched && !S.aligned) { S.floorY = pts[0].y; S.floorSrc = 'Space Setup floor'; }
    }
  }
  if (boundedSpace && boundedSpace.boundsGeometry?.length) {
    const pose = frame.getPose(boundedSpace, refSpace);
    if (pose) {
      const m = new THREE.Matrix4().fromArray(pose.transform.matrix);
      const pts = boundedSpace.boundsGeometry.map(p => new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(m));
      roomGroup.add(rods(pts.map((p, i) => [p, pts[(i + 1) % pts.length]]), 0.004, 0x00e0c0, 0.8));
    }
  }
}

// ---------- session ----------
const sessionInit = { requiredFeatures: ['local-floor'],
  optionalFeatures: ['anchors', 'plane-detection', 'bounded-floor', 'hand-tracking'] };
document.getElementById('arSlot').appendChild(ARButton.createButton(renderer, sessionInit));

renderer.xr.addEventListener('sessionstart', async () => {
  session = renderer.xr.getSession(); refSpace = renderer.xr.getReferenceSpace();
  S.inXR = true; S.aligned = false; S.pa = S.pd = null; S.tracked = false; S.mode = 'idle';
  anchors = { A: null, D: null }; boundedSpace = null;
  if (!S.floorTouched) { S.floorY = 0; S.floorSrc = 'Quest floor'; }
  session.requestReferenceSpace('bounded-floor').then(s => { boundedSpace = s; }).catch(() => { });
  msg('Press A (or "Align A–D") and touch floor marks A and D.');
  await restoreAnchors();
});
renderer.xr.addEventListener('sessionend', () => {
  session = null; S.inXR = false; S.mode = 'idle'; hover = -1;
  msg('Desktop preview. Enter AR on the Quest to place the vault.');
});

let frameNo = 0;
renderer.setAnimationLoop((t, frame) => {
  if (frame && session) {
    frameNo++;
    pollInput(); updatePointer();
    if (anchors.A && anchors.D) {
      const a = frame.getPose(anchors.A.anchorSpace, refSpace), d = frame.getPose(anchors.D.anchorSpace, refSpace);
      const tracked = !!(a && d);
      if (tracked !== S.tracked) { S.tracked = tracked; drawMenu(); }
      if (tracked) {
        S.pa = v3(a.transform.position); S.pd = v3(d.transform.position);
        S.floorY = (S.pa.y + S.pd.y) / 2;
        if (!S.aligned) { S.aligned = true; drawMenu(); }
      }
    }
    if (pendingAnchors && S.aligned) createAnchors(frame);
    if (frameNo % 90 === 1) drawRoom(frame);
  } else orbit.update();
  updatePlacement();
  renderer.render(scene, camera);
});

applyRows(); drawAsBuilt(); renderTable(); msg(S.msg);
window.__vault = { data, rows, model, solve, mA, mD, controllers, act, capture, evaluate, csv,
  get state() { return { ...S, anchors: !!(anchors.A && anchors.D), results: results.length }; } };
