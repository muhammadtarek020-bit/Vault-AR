// Catalan Vault AR – shared maths for the Quest page and the laptop app.
// Rhino axes, metres: X along the span, Y across the width (A–C side at Y=0), Z up.
// three.js / WebXR axes: toV(x,y,z) = (x, z, -y).
import * as THREE from 'three';

export const VERSION = 'v4';
export const toV = ([x, y, z]) => new THREE.Vector3(x, z, -y);
export const toR = v => new THREE.Vector3(v.x, -v.z, v.y);
export const UP = new THREE.Vector3(0, 1, 0);
export const SETOUT_KEYS = ['A', 'B', 'C', 'D'];
export const STATUS_COLOR = { OK: 0x2ee66b, CHECK: 0xffb020, FIX: 0xff3b30 };
export const DEFAULTS = {
  okMM: 5, warnMM: 10, okDeg: 1, warnDeg: 2,   // tile check tolerances
  cloudMM: 10,                                  // point-cloud spacing on the tile face (same as Rhino)
  holdMM: 3, captureFrames: 30,                 // averaged touches: max hand jitter, frames averaged
  tip: { left: [0, 0, -0.09], right: [0, 0, -0.09] },     // touch point in controller space (m): 9 cm in front
};
const OLD_TIP = '0,0,-0.035';                   // the earlier default – replaced by the longer one unless it was calibrated
const SKEY = 'vaultAR.settings.v3';
export function loadSettings() {
  const s = JSON.parse(localStorage.getItem(SKEY) || '{}');
  const tip = { ...DEFAULTS.tip, ...(s.tip || {}) };
  for (const h of ['left', 'right']) if (String(tip[h]) === OLD_TIP && s.tipRMS == null) tip[h] = DEFAULTS.tip[h];
  return { ...DEFAULTS, ...s, tip };
}
export function saveSettings(s) { localStorage.setItem(SKEY, JSON.stringify(s)); }

export async function loadData(url = 'vault_guides.json') {
  const data = await (await fetch(url)).json();
  data.tiles.sort((a, b) => a.row - b.row || a.col - b.col);
  data.byName = Object.fromEntries(data.tiles.map(t => [t.name, t]));
  data.setoutV = Object.fromEntries(SETOUT_KEYS.map(k => [k, toV(data.setout[k])]));
  return data;
}

const avg = pts => pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
const deg = THREE.MathUtils.radToDeg;

// ---------- design point cloud on the tile's outer (top) face ----------
// Grid index k = j*nu + i, i along the 28 cm length (corner 0 -> 1), j across (corner 0 -> 3).
export function tileCloud(t, spacingMM) {
  const c = t.c.slice(0, 4).map(a => new THREE.Vector3(...a));
  const L = c[0].distanceTo(c[1]) * 1000, W = c[0].distanceTo(c[3]) * 1000;
  const nu = Math.max(2, Math.round(L / spacingMM) + 1), nv = Math.max(2, Math.round(W / spacingMM) + 1);
  const pts = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const u = i / (nu - 1), v = j / (nv - 1);
    pts.push(new THREE.Vector3()
      .addScaledVector(c[0], (1 - u) * (1 - v)).addScaledVector(c[1], u * (1 - v))
      .addScaledVector(c[2], u * v).addScaledVector(c[3], (1 - u) * v));
  }
  return { nu, nv, pts };
}

export function tileInfo(t) {
  const c = t.c.map(a => new THREE.Vector3(...a));
  const outC = avg(c.slice(0, 4)), inC = avg(c.slice(4));
  const eL = c[1].clone().sub(c[0]).normalize(), eW = c[3].clone().sub(c[0]).normalize();
  const n = eL.clone().cross(eW).normalize();
  if (n.dot(outC.clone().sub(inC)) < 0) n.negate();
  return { c, outC, n, eL, eW };
}
export const faceTilt = n => deg(Math.acos(Math.min(1, Math.abs(n.z))));          // face vs horizontal plane
export const axisTilt = e => deg(Math.atan2(e.z, Math.hypot(e.x, e.y)));         // signed slope of an axis

// ---------- linear algebra ----------
function jacobiEig(A) {
  const n = A.length, a = A.map(r => r.slice());
  const V = A.map((r, i) => r.map((_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] ** 2;
    if (off < 1e-24) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-30) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const kp = a[k][p], kq = a[k][q]; a[k][p] = c * kp - s * kq; a[k][q] = s * kp + c * kq; }
      for (let k = 0; k < n; k++) { const pk = a[p][k], qk = a[q][k]; a[p][k] = c * pk - s * qk; a[q][k] = s * pk + c * qk; }
      for (let k = 0; k < n; k++) { const kp = V[k][p], kq = V[k][q]; V[k][p] = c * kp - s * kq; V[k][q] = s * kp + c * kq; }
    }
  }
  return { vals: a.map((r, i) => r[i]), V };
}
function solveLinear(A, b) {                       // Gaussian elimination with partial pivoting
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-12) return null;
    for (let r = 0; r < n; r++) if (r !== c) {
      const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

// Best rigid motion (rotation + translation, no scale) taking points P onto Q (Horn's quaternion method).
export function rigidFit(P, Q) {
  const pc = avg(P.map(p => p.clone())), qc = avg(Q.map(q => q.clone()));
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  P.forEach((p0, k) => {
    const p = p0.clone().sub(pc).toArray(), q = Q[k].clone().sub(qc).toArray();
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) S[a][b] += p[a] * q[b];
  });
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S;
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx],
             [yz - zy, xx - yy - zz, xy + yx, zx + xz],
             [zx - xz, xy + yx, -xx + yy - zz, yz + zy],
             [xy - yx, zx + xz, yz + zy, -xx - yy + zz]];
  const { vals, V } = jacobiEig(N);
  const m = vals.indexOf(Math.max(...vals));
  const q = new THREE.Quaternion(V[1][m], V[2][m], V[3][m], V[0][m]).normalize();
  const M = new THREE.Matrix4().makeRotationFromQuaternion(q);
  M.setPosition(qc.clone().sub(pc.clone().applyQuaternion(q)));
  const rms = Math.sqrt(P.reduce((s, p, k) => s + p.clone().applyMatrix4(M).distanceToSquared(Q[k]), 0) / P.length);
  return { M, q, rms };
}

// Horizontal placement from floor marks: yaw + translation, floor = mean height (flat, level floor).
// modelPts / worldPts: three-space Vector3 (model marks lie at y = 0).
export function fitFloor(modelPts, worldPts) {
  const n = modelPts.length;
  const cm = avg(modelPts.map(p => p.clone())), cw = avg(worldPts.map(p => p.clone()));
  let sc = 0, ss = 0;
  for (let i = 0; i < n; i++) {
    const mx = modelPts[i].x - cm.x, mz = modelPts[i].z - cm.z, wx = worldPts[i].x - cw.x, wz = worldPts[i].z - cw.z;
    sc += mx * wx + mz * wz; ss += mx * wz - mz * wx;
  }
  const a = n >= 2 ? Math.atan2(ss, sc) : 0;
  const q = new THREE.Quaternion().setFromAxisAngle(UP, -a);
  const cmR = new THREE.Vector3(cm.x, 0, cm.z).applyQuaternion(q);
  const floorY = cw.y;
  const M = new THREE.Matrix4().compose(new THREE.Vector3(cw.x - cmR.x, floorY, cw.z - cmR.z), q, new THREE.Vector3(1, 1, 1));
  const residuals = modelPts.map((p, i) => {
    const w = p.clone().applyMatrix4(M);
    return { xy: Math.hypot(w.x - worldPts[i].x, w.z - worldPts[i].z) * 1000, dz: (worldPts[i].y - floorY) * 1000 };
  });
  return { M, residuals, floorY, yawDeg: deg(a) };
}

// Pivot calibration: controller poses while the physical tip stays on one point.
// Solves R_i*o + t_i = p  (o = tip in controller space, p = the point in the room).
export function solvePivot(mats) {
  const AtA = Array.from({ length: 6 }, () => Array(6).fill(0)), Atb = Array(6).fill(0);
  for (const m of mats) {
    const e = m.elements;
    for (let r = 0; r < 3; r++) {
      const row = [e[r], e[4 + r], e[8 + r], r === 0 ? -1 : 0, r === 1 ? -1 : 0, r === 2 ? -1 : 0], rhs = -e[12 + r];
      for (let i = 0; i < 6; i++) { Atb[i] += row[i] * rhs; for (let j = 0; j < 6; j++) AtA[i][j] += row[i] * row[j]; }
    }
  }
  const x = solveLinear(AtA, Atb);
  if (!x) return null;
  const o = new THREE.Vector3(x[0], x[1], x[2]), p = new THREE.Vector3(x[3], x[4], x[5]);
  let s = 0, spread = 0;
  const z0 = new THREE.Vector3(0, 0, 1).transformDirection(mats[0]);
  for (const m of mats) {
    s += o.clone().applyMatrix4(m).distanceToSquared(p);
    spread = Math.max(spread, z0.angleTo(new THREE.Vector3(0, 0, 1).transformDirection(m)));
  }
  return { offset: o, point: p, rmsMM: Math.sqrt(s / mats.length) * 1000, spreadDeg: deg(spread) };
}

// ---------- tile check ----------
const PERMS = { 2: [[0, 1], [1, 0], [3, 2], [2, 3]], 3: [], 4: [] };      // 2 touches: the lower and the upper corner of one side
for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) {
  if (a === b || b === c || a === c) continue;
  PERMS[3].push([a, b, c]);
  for (let d = 0; d < 4; d++) if (d !== a && d !== b && d !== c) PERMS[4].push([a, b, c, d]);
}
export function identifyTile(data, pts) {
  let best = null;
  for (const t of data.tiles) {
    const c = t.c.slice(0, 4).map(a => new THREE.Vector3(...a));
    for (const map of PERMS[pts.length]) {
      let cost = 0;
      for (let k = 0; k < pts.length; k++) cost += pts[k].distanceTo(c[map[k]]);
      if (!best || cost < best.cost) best = { tile: t, map, cost };
    }
  }
  return best;
}

// millimetres -> colour, the same on both pages: green at 0, yellow at the OK limit, orange at the CHECK limit, red from twice that
export function heatRGB(mm, s) {
  const stops = [[0, [46, 230, 107]], [s.okMM, [255, 214, 10]], [s.warnMM, [255, 140, 0]], [s.warnMM * 2, [255, 59, 48]]];
  mm = Math.abs(mm);
  for (let i = 1; i < stops.length; i++) if (mm <= stops[i][0]) {
    const [a, ca] = stops[i - 1], [b, cb] = stops[i], f = (mm - a) / (b - a || 1);
    return ca.map((v, k) => v + (cb[k] - v) * f);
  }
  return stops[3][1];
}
export const heatColor = (mm, s) => { const [r, g, b] = heatRGB(mm, s); return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace); };

const fmt = (v, d = 0) => (v >= 0 ? '+' : '') + v.toFixed(d);
// How sure is a measurement? Typical error (mm) from each source, combined as a root-sum-square.
//   q: { touchMM: [per-touch hand spread], tipMM: tip calibration (null = not calibrated), alignMM: A·B·C·D fit error
//        (null = quick placement), driftMM: last drift check (null = none) }
export function uncertainty(fitMM, q = {}) {
  const spreads = q.touchMM?.length ? q.touchMM : [1.5];
  const parts = {
    hand: Math.sqrt(spreads.reduce((a, v) => a + v * v, 0) / spreads.length),
    corners: fitMM,
    tip: q.tipMM ?? 3,
    alignment: q.alignMM ?? 20,
    drift: q.driftMM ?? 0,
  };
  const total = Math.sqrt(Object.values(parts).reduce((a, v) => a + v * v, 0));
  const notes = [];
  if (q.tipMM == null) notes.push('yellow tip placed by eye (assumed ±3 mm)');
  if (q.alignMM == null) notes.push('placement not known (assumed ±20 mm)');
  if (q.driftMM == null) notes.push('no drift check in the last 30 min');
  return { total, parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, +v.toFixed(1)])), notes };
}

// pts: touched TOP corners of a laid tile, Rhino metres (vault coordinates). q: measurement quality (see uncertainty)
// 2 touches (lower and upper corner of one side) are enough because the size of every tile is known: they give its position and its angle.
// They cannot show a tilt to the side or a twisted tile; that needs 3 or 4.
export function evaluateCheck(data, pts, s, results = [], q = {}) {
  const two = pts.length === 2, id = identifyTile(data, pts);
  if (!id || id.cost / pts.length > (two ? 0.05 : 0.12)) return { error: two ? 'No tile matched those touches. Touch the LOWER and the UPPER corner on the same side of the tile.' : 'No tile matched those corners. Touch the top corners of the tile you laid.' };
  const t = id.tile, info = tileInfo(t);
  const P = id.map.map(i => info.c[i]), lengthOff = two ? (pts[0].distanceTo(pts[1]) - P[0].distanceTo(P[1])) * 1000 : 0;
  if (Math.abs(lengthOff) > 15) return { error: `The two touches are ${Math.abs(lengthOff).toFixed(0)} mm too ${lengthOff > 0 ? 'far apart' : 'close together'} for tile ${t.name}. Check it again.` };
  const from = [...P], to = [...pts];
  if (two) {                                                                              // a third point to the side, as level across as in the design
    const along = pts[1].clone().sub(pts[0]).normalize(), side = info.eW.clone().addScaledVector(along, -info.eW.dot(along)).normalize();
    const along0 = P[1].clone().sub(P[0]).normalize(), side0 = info.eW.clone().addScaledVector(along0, -info.eW.dot(along0)).normalize();
    from.push(P[0].clone().add(P[1]).multiplyScalar(0.5).addScaledVector(side0, 0.14)); to.push(pts[0].clone().add(pts[1]).multiplyScalar(0.5).addScaledVector(side, 0.14));
  }
  const { M, rms } = rigidFit(from, to);
  const R3 = new THREE.Matrix3().setFromMatrix4(M);
  const nM = info.n.clone().applyMatrix3(R3).normalize();
  const eLM = info.eL.clone().applyMatrix3(R3).normalize(), eWM = info.eW.clone().applyMatrix3(R3).normalize();

  const cloud = tileCloud(t, s.cloudMM);
  const dev = [], devN = [];
  let maxMM = 0, maxK = 0, sum2 = 0;
  cloud.pts.forEach((g, k) => {
    const d = g.clone().applyMatrix4(M).sub(g);
    const mag = d.length() * 1000;
    dev.push(+mag.toFixed(1)); devN.push(+(d.dot(info.n) * 1000).toFixed(1));
    sum2 += mag * mag;
    if (mag > maxMM) { maxMM = mag; maxK = k; }
  });
  const dC = info.outC.clone().applyMatrix4(M).sub(info.outC).multiplyScalar(1000);
  const angleDesign = faceTilt(info.n), angleMeasured = faceTilt(nM);
  const dAngle = angleMeasured - angleDesign;
  const dTwist = two ? null : axisTilt(eWM) - axisTilt(info.eW);

  // where is the worst point
  const i = maxK % cloud.nu, j = Math.floor(maxK / cloud.nu), u = i / (cloud.nu - 1), v = j / (cloud.nu > 0 ? cloud.nv - 1 : 1);
  const lowAt0 = info.c[0].z <= info.c[1].z;
  const along = u < 0.34 ? (lowAt0 ? 'lower end' : 'upper end') : u > 0.66 ? (lowAt0 ? 'upper end' : 'lower end') : 'middle';
  const side0 = info.c[0].y <= info.c[3].y ? 'A–C side' : 'B–D side', side1 = side0 === 'A–C side' ? 'B–D side' : 'A–C side';
  const across = v < 0.34 ? side0 : v > 0.66 ? side1 : 'centre';
  const where = `${along}, ${across}`;

  const ang = Math.max(Math.abs(dAngle), Math.abs(dTwist));
  const status = maxMM <= s.okMM && ang <= s.okDeg ? 'OK' : maxMM <= s.warnMM && ang <= s.warnDeg ? 'CHECK' : 'FIX';
  const fix = [];
  if (Math.abs(dC.x) > s.okMM) fix.push(`move ${Math.abs(dC.x).toFixed(0)} mm toward the ${dC.x > 0 ? 'A–B' : 'C–D'} foot`);
  if (Math.abs(dC.y) > s.okMM) fix.push(`move ${Math.abs(dC.y).toFixed(0)} mm toward the ${dC.y > 0 ? 'A–C' : 'B–D'} side`);
  if (Math.abs(dC.z) > s.okMM) fix.push(`${dC.z > 0 ? 'lower' : 'raise'} it ${Math.abs(dC.z).toFixed(0)} mm`);
  if (Math.abs(dAngle) > s.okDeg) fix.push(`make it ${dAngle > 0 ? 'flatter' : 'steeper'} by ${Math.abs(dAngle).toFixed(1)}°`);
  if (Math.abs(dTwist) > s.okDeg) {
    const highSide = (dTwist > 0) === (info.c[3].y > info.c[0].y) ? 'B–D' : 'A–C';
    fix.push(`lower the ${highSide} side by ${Math.abs(dTwist).toFixed(1)}°`);
  }
  // 4th corner: per-corner residuals (a bad touch shows up) and warp (is the tile flat like the design?)
  // residual of each touched corner after the fit: the part along the tile's face can only come from a touch that slipped
  // (or a tile cut to a different size); the part across the face is warp (or a touch that pressed in / stopped short)
  const corners = P.map((dp, k) => {
    const d = pts[k].clone().sub(dp.clone().applyMatrix4(M)), dn = d.dot(nM);
    return { corner: id.map[k], mm: +(d.length() * 1000).toFixed(1), inPlaneMM: +(Math.sqrt(Math.max(0, d.lengthSq() - dn * dn)) * 1000).toFixed(1) };
  });
  const slipMM = two ? Math.abs(lengthOff) : Math.max(...corners.map(c => c.inPlaneMM));
  let warpMM = null;
  if (pts.length === 4) {
    const Q = []; id.map.forEach((ci, k) => { Q[ci] = pts[k]; });
    const w = (A, n) => A[0].clone().add(A[2]).sub(A[1]).sub(A[3]).multiplyScalar(0.5).dot(n);
    warpMM = +((w(Q, nM) - w(info.c, info.n)) * 1000).toFixed(1);
  }
  const badTouch = slipMM > (two ? 6 : 3);
  let status2 = status;
  if (warpMM != null && Math.abs(warpMM) > s.okMM) {
    status2 = Math.abs(warpMM) > s.warnMM ? 'FIX' : (status === 'OK' ? 'CHECK' : status);
    fix.push(`the tile is twisted: one diagonal sits ${Math.abs(warpMM).toFixed(0)} mm above the other (4th corner) – press it flat or use a flatter piece`);
  }
  if (status2 !== 'OK' && !fix.length) fix.push(`worst point (${where}) is ${maxMM.toFixed(0)} mm off – rotate it into the guide`);

  // how sure are we? compare the result with the uncertainty
  const inPlaneRms = Math.sqrt(corners.reduce((a, c) => a + c.inPlaneMM ** 2, 0) / corners.length);   // across-the-face part is warp, already reported
  const U = uncertainty(inPlaneRms, q), unc = U.total;
  const eff = Math.max(maxMM, Math.abs(warpMM || 0));                // worst of position error and twist
  const sure = status2 === 'OK' ? eff + unc <= s.okMM : status2 === 'FIX' ? eff - unc > s.warnMM : eff - unc > s.okMM && eff + unc <= s.warnMM;

  const done = new Set(results.filter(r => r.status === 'OK').map(r => r.tile)); done.add(status2 === 'OK' ? t.name : '');
  const idx = data.tiles.indexOf(t);
  const next = status2 === 'OK' ? (data.tiles.slice(idx + 1).find(x => !done.has(x.name)) || null)?.name ?? null : null;

  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    tile: t.name, row: t.row, col: t.col, time: new Date().toISOString(), status: status2,
    nCorners: pts.length, corners, warpMM, slipMM: +slipMM.toFixed(1), badTouch, uncMM: +unc.toFixed(1), uncParts: U.parts, uncNotes: U.notes, sure,
    placed: q.placed || (q.alignMM == null ? 'quick' : 'marks'),
    dx: +dC.x.toFixed(1), dy: +dC.y.toFixed(1), dz: +dC.z.toFixed(1),
    angleDesign: +angleDesign.toFixed(2), angleMeasured: +angleMeasured.toFixed(2),
    dAngle: +dAngle.toFixed(2), dTwist: two ? null : +dTwist.toFixed(2),
    maxMM: +maxMM.toFixed(1), rmsMM: +Math.sqrt(sum2 / cloud.pts.length).toFixed(1), where,
    touchMM: +(rms * 1000).toFixed(1),
    advice: fix.length ? fix.join('; ') : 'within tolerance',
    next, M: M.elements.map(x => +x.toFixed(7)), nu: cloud.nu, nv: cloud.nv, spacing: s.cloudMM,
    dev, devN, touched: pts.map(p => p.toArray().map(x => +x.toFixed(5))),
    summary: `${t.name} ${status2}${sure ? '' : ' (borderline)'}: X ${fmt(dC.x)} Y ${fmt(dC.y)} Z ${fmt(dC.z)} mm, angle ${fmt(dAngle, 1)}°, worst ${maxMM.toFixed(0)} ± ${unc.toFixed(0)} mm (${where})${warpMM != null ? `, warp ${fmt(warpMM)} mm` : ''}.`,
  };
}

// heat-map mesh of a check (in model / three space): the measured tile face, coloured by deviation
export function heatMesh(data, r, s, offset = 0.0015) {
  const t = data.byName[r.tile]; if (!t) return null;
  const cloud = tileCloud(t, r.spacing), M = new THREE.Matrix4().fromArray(r.M);
  const n = tileInfo(t).n.applyMatrix3(new THREE.Matrix3().setFromMatrix4(M)).normalize();
  const pos = [], col = [], idx = [];
  cloud.pts.forEach((g, k) => {
    const p = g.clone().applyMatrix4(M).addScaledVector(n, offset + Math.max(0, -(r.devN?.[k] ?? 0)) / 1000);      // a tile that sits too deep is drawn on the design tile, or that would hide its colour
    pos.push(...toV(p.toArray()).toArray());
    col.push(...heatColor(r.dev[k], s).toArray());
  });
  for (let j = 0; j < cloud.nv - 1; j++) for (let i = 0; i < cloud.nu - 1; i++) {
    const a = j * cloud.nu + i, b = a + 1, c = a + cloud.nu, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
}

// ---------- exports ----------
export function checksJSON(data, results, s) {
  return JSON.stringify({
    app: 'Catalan Vault AR', version: VERSION, units: 'metres, Rhino axes (X span, Y width, Z up); deviations in mm',
    tolerances: { okMM: s.okMM, warnMM: s.warnMM, okDeg: s.okDeg, warnDeg: s.warnDeg },
    checks: results.map(r => ({ ...r, design_corners: data.byName[r.tile]?.c })),
  }, null, 1);
}
export function checksCSV(results) {
  const h = ['tile', 'row', 'col', 'status', 'dx_mm', 'dy_mm', 'dz_mm', 'angle_design_deg', 'angle_measured_deg', 'd_angle_deg',
    'd_twist_deg', 'max_dev_mm', 'rms_dev_mm', 'worst_at', 'touch_rms_mm', 'uncertainty_mm', 'sure', 'corners', 'warp_mm', 'placed', 'advice', 'time'];
  return [h.join(','), ...results.map(r => [r.tile, r.row, r.col, r.status, r.dx, r.dy, r.dz, r.angleDesign, r.angleMeasured,
    r.dAngle, r.dTwist, r.maxMM, r.rmsMM, `"${r.where}"`, r.touchMM, r.uncMM ?? '', r.sure ?? '', r.nCorners ?? 3, r.warpMM ?? '', r.placed ?? '', `"${r.advice}"`, r.time].join(','))].join('\n');
}
export function download(name, text, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
