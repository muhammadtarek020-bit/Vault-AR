// Catalan vault – WebXR AR guidelines for Meta Quest (passthrough, immersive-ar).
// Geometry comes from vault_guides.json (exported from Rhino, meters, Rhino axes: Z up).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ARButton } from 'three/addons/webxr/ARButton.js';

const ANCHOR_KEY = 'vaultAR.anchorUUID';
const ROW_KEY = 'vaultAR.row';
const STEPS_MM = [1, 5, 10];
const PALETTE = [0x00ff78, 0x00c8ff, 0xff3cdc, 0xffe600];

// ---------- data ----------
const params = new URLSearchParams(location.search);
if (params.has('emulate')) {                       // desktop testing with Meta's WebXR emulator
  const { XRDevice, metaQuest3 } = await import('https://esm.sh/iwer@2');
  const dev = new XRDevice(metaQuest3); dev.installRuntime({ forceInstall: true }); window.__xrDevice = dev;
}
const data = await (await fetch('vault_guides.json')).json();
const toV = ([x, y, z]) => new THREE.Vector3(x, z, -y);      // Rhino (Z up) -> three/WebXR (Y up)
const NROWS = data.rows;
const mA = toV(data.setout.A), mD = toV(data.setout.D);
document.getElementById('adDist').textContent = (mA.distanceTo(mD) * 1000).toFixed(1);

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
const grid = new THREE.GridHelper(6, 60, 0x55606b, 0x353c44); scene.add(grid);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// model root: its matrix is the vault's placement in the real room
const model = new THREE.Group();
model.matrixAutoUpdate = false;
scene.add(model);

// ---------- helpers ----------
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
const UP = new THREE.Vector3(0, 1, 0);

function rods(segments, radius, color, opacity = 1) {
  // thick lines: one thin cylinder per segment (1-px GL lines are hard to see in the headset)
  const geo = new THREE.CylinderGeometry(radius, radius, 1, 6, 1, true);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
  const mesh = new THREE.InstancedMesh(geo, mat, segments.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  segments.forEach(([a, b], i) => {
    const d = new THREE.Vector3().subVectors(b, a);
    q.setFromUnitVectors(UP, d.clone().normalize());
    s.set(1, d.length(), 1);
    m.compose(a.clone().addScaledVector(d, 0.5), q, s);
    mesh.setMatrixAt(i, m);
  });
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

// ---------- build rows ----------
const rows = [];   // per row: { current, done, ghost, labels }
for (let r = 1; r <= NROWS; r++) {
  const tiles = data.tiles.filter(t => t.row === r);
  const segs = [];
  const fillPos = [];
  const labels = new THREE.Group();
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

// set-out marks A-D and the foot lines (always shown)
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

// ---------- row state ----------
let row = Math.min(NROWS, Math.max(1, +localStorage.getItem(ROW_KEY) || 1));
let showAll = false, showLabels = true;
function applyRows() {
  rows.forEach((g, i) => {
    const r = i + 1;
    g.current.visible = r === row;
    g.labels.visible = r === row && showLabels;
    g.done.visible = r < row;
    g.ghost.visible = r > row && showAll;
  });
  localStorage.setItem(ROW_KEY, row);
  document.getElementById('rowLabel').textContent = `Row ${row} / ${NROWS}`;
  document.getElementById('all').textContent = showAll ? 'Hide later rows' : 'Show all';
  hud();
}
document.getElementById('prev').onclick = () => { row = Math.max(1, row - 1); applyRows(); };
document.getElementById('next').onclick = () => { row = Math.min(NROWS, row + 1); applyRows(); };
document.getElementById('all').onclick = () => { showAll = !showAll; applyRows(); };

// ---------- status + in-headset HUD ----------
let statusText = 'Desktop preview. Enter AR on the Quest to place the vault.';
const hudCanvas = document.createElement('canvas'); hudCanvas.width = 640; hudCanvas.height = 300;
const hudTex = new THREE.CanvasTexture(hudCanvas); hudTex.colorSpace = THREE.SRGBColorSpace;
const hudMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.094),
  new THREE.MeshBasicMaterial({ map: hudTex, transparent: true, depthTest: false }));
hudMesh.renderOrder = 20;
let stepIdx = 1;
function status(t) { statusText = t; document.getElementById('status').textContent = t; hud(); }
function hud() {
  const g = hudCanvas.getContext('2d');
  g.clearRect(0, 0, 640, 300);
  g.fillStyle = 'rgba(10,12,14,0.85)'; g.beginPath(); g.roundRect(0, 0, 640, 300, 24); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 40px system-ui, sans-serif';
  g.fillText(`Row ${row} / ${NROWS}${showAll ? '  (all)' : ''}`, 24, 56);
  g.font = '28px system-ui, sans-serif'; g.fillStyle = '#cfd6dd';
  const words = statusText.split(' '); let line = '', y = 104;
  for (const w of words) {
    if (g.measureText(line + w).width > 590) { g.fillText(line, 24, y); line = ''; y += 36; }
    line += w + ' ';
  }
  g.fillText(line, 24, y);
  g.fillStyle = '#8f99a3'; g.font = '24px system-ui, sans-serif';
  g.fillText(`A: align  B: all rows  stick: rows  nudge ${STEPS_MM[stepIdx]} mm`, 24, 280);
  hudTex.needsUpdate = true;
}

// ---------- placement (calibration, anchors) ----------
let placed = false;
const M = new THREE.Matrix4();          // current placement of the model in the reference space
let anchor = null, pendingAnchor = false, anchorTimer = 0;
let mode = 'idle', pA = null;
let refSpace = null, session = null;

function setPlacement(m) {
  M.copy(m); model.matrix.copy(M); model.matrixWorldNeedsUpdate = true; placed = true; model.visible = true;
}

function solve(rA, rD) {
  // yaw + translation that puts model points A, D onto the touched points (no scaling: real size)
  const ang = Math.atan2(mD.z - mA.z, mD.x - mA.x) - Math.atan2(rD.z - rA.z, rD.x - rA.x);
  const q = new THREE.Quaternion().setFromAxisAngle(UP, ang);
  const floorY = (rA.y + rD.y) / 2;
  const midR = new THREE.Vector3((rA.x + rD.x) / 2, floorY, (rA.z + rD.z) / 2);
  const midM = mA.clone().add(mD).multiplyScalar(0.5).applyQuaternion(q);
  return new THREE.Matrix4().compose(midR.sub(midM), q, new THREE.Vector3(1, 1, 1));
}

function scheduleAnchor(delayMs = 0) { anchorTimer = performance.now() + delayMs; pendingAnchor = true; }

async function makeAnchor(frame) {
  pendingAnchor = false;
  if (!frame.createAnchor) { status('Placed. (This browser has no anchors – re-align with A if it shifts.)'); return; }
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  M.decompose(p, q, s);
  try {
    const a = await frame.createAnchor(new XRRigidTransform(p, { x: q.x, y: q.y, z: q.z, w: q.w }), refSpace);
    if (anchor && anchor.delete) anchor.delete();
    anchor = a;
    if (a.requestPersistentHandle) {
      const old = localStorage.getItem(ANCHOR_KEY);
      if (old && session.deletePersistentAnchor) { try { await session.deletePersistentAnchor(old); } catch (e) { } }
      localStorage.setItem(ANCHOR_KEY, await a.requestPersistentHandle());
      status('Placed and saved. It will come back here next time.');
    } else status('Placed and anchored (not saved between visits on this browser).');
  } catch (e) { status('Placed, but anchor failed: ' + e.message); }
}

// controllers: tip ball for touching floor marks
const TIP = new THREE.Vector3(0, 0, -0.035);
const controllers = [0, 1].map(i => {
  const c = renderer.xr.getController(i);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.006, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe600 }));
  tip.position.copy(TIP);
  const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0008, 0.035, 6),
    new THREE.MeshBasicMaterial({ color: 0xffe600 }));
  ray.rotation.x = Math.PI / 2; ray.position.set(0, 0, -0.0175);
  c.add(tip, ray);
  c.userData.tip = tip;
  c.addEventListener('connected', e => {
    c.userData.hand = e.data.handedness;
    if (e.data.handedness === 'left') { hudMesh.position.set(0, 0.07, -0.06); hudMesh.rotation.x = -0.6; c.add(hudMesh); }
  });
  c.addEventListener('select', () => onTrigger(c));
  scene.add(c);
  return c;
});

function onTrigger(c) {
  if (mode === 'idle') return;
  const p = c.userData.tip.getWorldPosition(new THREE.Vector3());
  if (mode === 'A') { pA = p; mode = 'D'; status('Got A. Now touch mark D with the tip ball and pull the trigger.'); return; }
  if (mode === 'D') {
    const err = (Math.hypot(p.x - pA.x, p.z - pA.z) - Math.hypot(mD.x - mA.x, mD.z - mA.z)) * 1000;
    setPlacement(solve(pA, p)); mode = 'idle';
    status(`Aligned. A–D measured ${err >= 0 ? '+' : ''}${err.toFixed(0)} mm vs model` +
      (Math.abs(err) > 20 ? ' – CHECK the floor marks or touch again (A).' : '.'));
    scheduleAnchor();
  }
}
function startAlign() { mode = 'A'; status('Align: touch mark A with the yellow tip ball, pull the trigger.'); }

// ---------- gamepad buttons ----------
const prevBtn = new Map();
function pressed(key, now) { const was = prevBtn.get(key); prevBtn.set(key, now); return now && !was; }
function pollInput() {
  if (!session) return;
  for (const src of session.inputSources) {
    const gp = src.gamepad; if (!gp) continue;
    const h = src.handedness, b = gp.buttons, ax = gp.axes;
    const sx = ax[2] || 0, sy = ax[3] || 0;
    if (h === 'right') {
      if (pressed('rA', b[4]?.pressed)) startAlign();
      if (pressed('rB', b[5]?.pressed)) { showAll = !showAll; applyRows(); }
      if (pressed('rR', sx > 0.7)) { row = Math.min(NROWS, row + 1); applyRows(); }
      if (pressed('rL', sx < -0.7)) { row = Math.max(1, row - 1); applyRows(); }
    } else if (h === 'left') {
      if (pressed('lX', b[4]?.pressed)) { stepIdx = (stepIdx + 1) % STEPS_MM.length; hud(); }
      if (pressed('lY', b[5]?.pressed)) { showLabels = !showLabels; applyRows(); }
      if (!placed) continue;
      const grip = b[1]?.pressed, st = STEPS_MM[stepIdx] / 1000;
      let d = null;
      if (grip) {
        if (pressed('lRotR', sx > 0.7)) d = new THREE.Matrix4().makeRotationY(-0.1 * Math.PI / 180);
        if (pressed('lRotL', sx < -0.7)) d = new THREE.Matrix4().makeRotationY(0.1 * Math.PI / 180);
      } else {
        // nudge in the vault's own axes: Rhino X (span) and Rhino Y (width = -z here)
        if (pressed('lR', sx > 0.7)) d = new THREE.Matrix4().makeTranslation(st, 0, 0);
        if (pressed('lL', sx < -0.7)) d = new THREE.Matrix4().makeTranslation(-st, 0, 0);
        if (pressed('lU', sy < -0.7)) d = new THREE.Matrix4().makeTranslation(0, 0, -st);
        if (pressed('lD', sy > 0.7)) d = new THREE.Matrix4().makeTranslation(0, 0, st);
      }
      if (d) {
        if (grip) {   // rotate about the middle of the A–D diagonal
          const mid = mA.clone().add(mD).multiplyScalar(0.5);
          d = new THREE.Matrix4().makeTranslation(mid.x, mid.y, mid.z).multiply(d)
            .multiply(new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z));
        }
        anchor = null;                                     // follow M directly until re-anchored
        setPlacement(M.clone().multiply(d));
        status(grip ? 'Rotated 0.1°.' : `Moved ${STEPS_MM[stepIdx]} mm.`);
        scheduleAnchor(1500);
      }
    }
  }
}

// ---------- session ----------
const sessionInit = { requiredFeatures: ['local-floor'], optionalFeatures: ['anchors', 'hand-tracking'] };
document.getElementById('arSlot').appendChild(ARButton.createButton(renderer, sessionInit));

renderer.xr.addEventListener('sessionstart', async () => {
  session = renderer.xr.getSession();
  refSpace = renderer.xr.getReferenceSpace();
  grid.visible = false;
  model.visible = false; placed = false; anchor = null; M.identity();
  status('Press A on the right controller to align to the floor marks.');
  const uuid = localStorage.getItem(ANCHOR_KEY);
  if (uuid && session.restorePersistentAnchor) {
    try {
      anchor = await session.restorePersistentAnchor(uuid);
      status('Restored the saved position. Press A to re-align if needed.');
    } catch (e) { status('Saved position not found here. Press A to align.'); }
  }
});
renderer.xr.addEventListener('sessionend', () => {
  session = null; grid.visible = true; model.matrix.identity(); model.visible = true; placed = false;
  status('Desktop preview. Enter AR on the Quest to place the vault.');
});

renderer.setAnimationLoop((t, frame) => {
  if (frame) {
    pollInput();
    if (anchor) {
      const pose = frame.getPose(anchor.anchorSpace, refSpace);
      if (pose) {
        M.fromArray(pose.transform.matrix);
        model.matrix.copy(M); model.matrixWorldNeedsUpdate = true; placed = true; model.visible = true;
      }
    }
    if (pendingAnchor && placed && performance.now() >= anchorTimer) makeAnchor(frame);
  } else orbit.update();
  renderer.render(scene, camera);
});

applyRows();
status(statusText);
window.__vault = { data, rows, model, solve, setPlacement, mA, mD, controllers, startAlign, onTrigger,
  get state() { return { mode, placed, anchor: !!anchor, saved: localStorage.getItem(ANCHOR_KEY), status: statusText }; } };
