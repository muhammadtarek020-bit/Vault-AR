// Catalan Vault AR – analyses for the laptop app and the headset.
//  1. Accuracy map: the vault surface unrolled flat (s = distance along the arch from the A–B foot, y = across the width),
//     every checked tile in its result colour with its worst distance from the design.
//  2. Strength: the vault is a barrel (same arch across the whole width), so each 1 m strip is analysed as an arch with limit analysis
//     (Heyman: masonry has no tensile strength, does not slide): it stands if a line of thrust in equilibrium with the loads fits inside
//     the tiles. Found exactly with a linear programme, not by trial. Rhino axes, metres: X along the span, Y across, Z up.
//  3. Compression and tension: the same strip as an elastic arch with fixed feet and no cracks yet (what Karamba calculates): the stress on
//     the outer and the inner face at every joint, and the load at which the first joint is pulled past its strength.
const G = 9.81;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------- geometry ----------------
const cumLen = P => { const s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return s; };
function project(P, S, q) {                       // nearest point on polyline P (cumulative lengths S) to q=[x,z]
  let best = { d: Infinity };
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1], ux = b[0] - a[0], uz = b[1] - a[1], L2 = ux * ux + uz * uz || 1e-12;
    const t = clamp(((q[0] - a[0]) * ux + (q[1] - a[1]) * uz) / L2, 0, 1), p = [a[0] + t * ux, a[1] + t * uz];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < best.d) best = { d, p, s: S[i] + t * Math.sqrt(L2), i, tan: [ux / Math.sqrt(L2), uz / Math.sqrt(L2)] };
  }
  return best;
}
function resample(P, n) {
  const S = cumLen(P), L = S.at(-1), out = [];
  for (let k = 0, i = 0; k <= n; k++) {
    const s = L * k / n; while (i < P.length - 2 && S[i + 1] < s) i++;
    const f = (s - S[i]) / ((S[i + 1] - S[i]) || 1);
    out.push([P[i][0] + f * (P[i + 1][0] - P[i][0]), P[i][1] + f * (P[i + 1][1] - P[i][1])]);
  }
  return out;
}
export function geometry(data) {
  const profile = idx => {
    const pts = [];
    for (const t of data.tiles) for (const i of idx) { const c = t.c[i]; if (!pts.some(p => Math.hypot(p[0] - c[0], p[1] - c[2]) < 0.003)) pts.push([c[0], c[2]]); }
    return pts.sort((a, b) => a[0] - b[0]);
  };
  const outer = profile([0, 1, 2, 3]), inner = profile([4, 5, 6, 7]);
  const oS = cumLen(outer), iS = cumLen(inner);
  const thick = outer.reduce((a, q) => a + project(inner, iS, q).d, 0) / outer.length;
  const mid = outer.map(q => { const p = project(inner, iS, q).p; return [(q[0] + p[0]) / 2, (q[1] + p[1]) / 2]; }).sort((a, b) => a[0] - b[0]);
  const ys = data.tiles.flatMap(t => t.c.map(c => c[1]));
  const yMin = Math.min(...ys), yMax = Math.max(...ys);
  const tiles = data.tiles.map(t => {
    const pr = t.c.slice(0, 4).map(c => project(outer, oS, [c[0], c[2]]));
    const cen = t.c.slice(0, 4).reduce((a, c) => [a[0] + c[0] / 4, a[1] + c[2] / 4], [0, 0]);
    return { t, poly: pr.map((p, i) => [p.s, t.c[i][1]]), tan: project(outer, oS, cen).tan };
  });
  return { outer, inner, mid, thick, yMin, yMax, width: yMax - yMin, S: oS.at(-1), tiles };
}

// ---------------- colours ----------------
export const STATUS_RGB = { OK: [46, 230, 107], CHECK: [255, 176, 32], FIX: [255, 75, 62] };
export const rgb = c => `rgb(${c.join(',')})`;
export const magnitude = r => Math.hypot(r.dx, r.dy, r.dz);

// colours of a result, the same everywhere
export const RESULT = { good: STATUS_RGB.OK, warn: STATUS_RGB.CHECK, bad: STATUS_RGB.FIX };

// ---------------- the accuracy map ----------------
const fitCanvas = (cv, h) => {
  const dpr = devicePixelRatio || 1, w = cv.clientWidth || 400;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = h + 'px';
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g, w, h };
};
// the vault unrolled flat, each checked tile coloured by its worst point, with the number in mm; the chosen tile shows which way it moved.
// Returns the tile outlines (canvas px) for picking.
export function drawMap(cv, geo, results, selected, s, heatRGB) {
  const byTile = Object.fromEntries(results.map(r => [r.tile, r]));
  const w0 = cv.clientWidth || 400, mx = 26, top = 28, mapW = w0 - mx * 2, k = mapW / geo.S, ky = k * 1.6, mapH = geo.width * ky;   // a little wider than true, so the numbers fit
  const { g, w, h } = fitCanvas(cv, top + mapH + 78);
  const X = sv => mx + sv * k, Y = yv => top + (geo.yMax - yv) * ky;         // top = B–D side, bottom = A–C side
  g.clearRect(0, 0, w, h);
  const hits = [], trace = P => { g.beginPath(); P.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.closePath(); };
  let chosen = null;
  for (const T of geo.tiles) {
    const P = T.poly.map(([sv, yv]) => [X(sv), Y(yv)]), r = byTile[T.t.name]; hits.push({ name: T.t.name, P });
    trace(P); if (r) { g.fillStyle = rgb(heatRGB(r.maxMM, s).map(Math.round)); g.fill(); g.strokeStyle = 'rgba(20,14,10,.9)'; } else { g.fillStyle = 'rgba(255,255,255,.05)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.22)'; }
    g.lineWidth = 1; g.stroke();
    const cx = P.reduce((a, p) => a + p[0], 0) / 4, cy = P.reduce((a, p) => a + p[1], 0) / 4;
    if (r && T.t.name !== selected) { g.fillStyle = '#231f1c'; g.font = '600 10.5px Geist, Segoe UI'; g.textAlign = 'center'; g.fillText(Math.round(r.maxMM), cx, cy + 4); }
    if (T.t.name === selected) chosen = { P, r, T, cx, cy };
  }
  if (chosen) {
    const { P, r, T, cx, cy } = chosen; trace(P); g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.stroke();
    const ax = r ? (r.dx * T.tan[0] + r.dz * T.tan[1]) * 2 : 0, ay = r ? -r.dy * 2 : 0, L = Math.hypot(ax, ay);
    if (L > 4) {
      const a = Math.atan2(ay, ax), ex = cx + ax, ey = cy + ay, head = d => [ex - 8 * Math.cos(a + d), ey - 8 * Math.sin(a + d)];
      for (const [col, wd] of [['#231f1c', 5], ['#fff', 2.5]]) { g.strokeStyle = col; g.lineWidth = wd; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(cx, cy); g.lineTo(ex, ey); g.moveTo(...head(0.5)); g.lineTo(ex, ey); g.lineTo(...head(-0.5)); g.stroke(); }
      g.lineCap = 'butt'; g.lineJoin = 'miter';
    }
  }
  g.fillStyle = '#d6cfc8'; g.font = '12px Geist, Segoe UI'; g.textAlign = 'center';
  g.fillText('B–D side', mx + mapW / 2, 18); g.fillText('A–C side', mx + mapW / 2, top + mapH + 17);
  for (const [x, a, t] of [[14, -1, 'A–B foot'], [w - 12, 1, 'C–D foot']]) { g.save(); g.translate(x, top + mapH / 2); g.rotate(a * Math.PI / 2); g.fillText(t, 0, 0); g.restore(); }
  const long = mapW * 0.6, end = s.warnMM * 2, y = h - 34;                                                                       // the colour scale in mm
  for (let i = 0; i < long; i++) { g.fillStyle = rgb(heatRGB(i / long * end, s).map(Math.round)); g.fillRect(mx + i, y, 1.5, 8); }
  g.fillStyle = '#f7f4f0'; for (const v of [0, s.okMM, s.warnMM, end]) { g.textAlign = v ? 'center' : 'left'; g.fillText(v === end ? `${v} mm` : v, mx + long * v / end, y + 24); }
  g.textAlign = 'right'; g.fillText('Not checked', mx + mapW, y + 9); g.beginPath(); g.roundRect(mx + mapW - g.measureText('Not checked').width - 18.5, y - 1.5, 12, 12, 3); g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1; g.stroke();
  return hits;
}
export function pickHit(hits, x, y) {
  const inside = (P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  return hits.find(h => inside(h.P))?.name ?? null;
}
export function mapStats(results, data) {
  if (data.laying) results = results.filter(r => data.laying.some(t => t.name === r.tile));      // the quarter test: results of other tiles do not count
  const n = results.length, c = { OK: 0, CHECK: 0, FIX: 0 }; results.forEach(r => c[r.status]++);
  const all = results.flatMap(r => r.dev), worst = results.reduce((a, r) => (!a || r.maxMM > a.maxMM ? r : a), null);
  return { checked: `${n} / ${(data.laying ?? data.tiles).length}`, ...c, meanDev: n ? (all.reduce((x, y) => x + y, 0) / all.length).toFixed(1) + ' mm' : '–', worst };
}

// ---------------- materials ----------------
// Typical values for small models. layerMM = one sheet / tile; fc = compressive strength; joints = how pieces are connected,
// ft = tensile strength of that connection (lets a joint carry some bending); tol = deviation limits for tile checks.
export const JOINTS = {
  dry: { label: 'Dry – just stacked, no glue', ft: 0 },
  mortar: { label: 'Mortar / gypsum plaster', ft: 0.15 },
  slip: { label: 'Clay slip', ft: 0.05 },
  glue: { label: 'Glue (PVA / wood glue)', ft: 0.5 },
  hotglue: { label: 'Hot glue', ft: 0.2 },
  tape: { label: 'Tape', ft: 0.03 },
};
export const MATERIALS = {
  tile: { label: 'Catalan tile (rasilla)', density: 1800, layerMM: 14, fc: 10, joint: 'mortar', tol: [5, 10, 1, 2],
    note: 'Thin fired-clay tiles laid with fast-setting gypsum, then mortar. Heavy and stiff; holds by compression.' },
  clay: { label: 'Clay (unfired / air-dried)', density: 1700, layerMM: 15, fc: 2, joint: 'slip', tol: [3, 6, 1, 2],
    note: 'Heavy and weak until fired; joints with slip are weak, so it behaves almost like dry masonry. Shrinks about 5–8 % while drying, so deviation grows.' },
  cardboard: { label: 'Cardboard (corrugated)', density: 150, layerMM: 4, fc: 1, joint: 'hotglue', tol: [2, 4, 1.5, 3],
    note: 'Very light; glued joints carry bending, so it rarely fails by thrust. It fails by crushing, buckling and humidity. Soft edges: expect 2–4 mm.' },
  wood: { label: 'Wood (plywood / MDF)', density: 600, layerMM: 6, fc: 25, joint: 'glue', tol: [1, 2, 0.5, 1],
    note: 'Light, strong and cut precisely (laser / CNC), so tolerances are tight. Glued joints make it work as a stiff shell.' },
  foam: { label: 'Foam (XPS / EPS)', density: 30, layerMM: 10, fc: 0.2, joint: 'tape', tol: [2, 5, 1, 2],
    note: 'Extremely light but soft: it dents and crushes under point loads long before the arch shape matters. Hot-wire cut edges are about ±2 mm.' },
  custom: { label: 'Custom…', density: 1000, layerMM: 10, fc: 5, joint: 'dry', tol: [3, 6, 1, 2], note: 'Set your own values below.' },
};

// ---------------- thrust line analysis ----------------
// joints k = 0..N on the centre line (normal sections); loads w_i on segment i (between joints i and i+1).
export function archSetup(geo, { thickMM, density, fc = Infinity, ft = 0, N = 80 }) {
  const t = thickMM / 1000, c = resample(geo.mid, N);
  const T = c.map((_, k) => { const a = c[Math.max(0, k - 1)], b = c[Math.min(N, k + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; });
  const Nn = T.map(([tx, tz]) => [-tz, tx]);       // outward normal (towards the extrados)
  const loads = [];
  for (let i = 0; i < N; i++) {
    const L = Math.hypot(c[i + 1][0] - c[i][0], c[i + 1][1] - c[i][1]);
    loads.push({ x: (c[i][0] + c[i + 1][0]) / 2, z: (c[i][1] + c[i + 1][1]) / 2, W: density * G * t * L, left: i + 1 });   // N per m width
  }
  // joint bending strength (per m width): a glued joint can carry M = ft·t²/6 even where the thrust line leaves the section;
  // crushing: the force across a joint may not exceed fc·t/2 per m width (eccentric load on half the section)
  const Mt = ft * 1e6 * t * t / 6, Nmax = isFinite(fc) ? fc * 1e6 * t / 2 : Infinity;
  return { c, T, Nn, loads, t, h: t / 2, N, Wself: loads.reduce((a, l) => a + l.W, 0), width: geo.width, thickMM, density, Mt, Nmax, fc, ft };
}
// prefix sums of the loads left of each joint. pls = one load { k, W } or a list: lines across the full width at joint k, W in N per m width
export const listOf = pls => (Array.isArray(pls) ? pls : pls ? [pls] : []).filter(l => l.W > 0);
function sums(N, loads) {
  const Ak = new Float64Array(N + 1), Bk = new Float64Array(N + 1);
  for (const l of loads) for (let k = l.left; k <= N; k++) { Ak[k] += l.W; Bk[k] += l.W * l.x; }
  return { Ak, Bk, Wall: loads.reduce((a, l) => a + l.W, 0) };
}
const asLoads = (A, pls) => listOf(pls).map(l => ({ x: A.c[l.k][0], W: l.W, left: l.k + 1 }));
const prefix = (A, pls) => sums(A.N, [...A.loads, ...asLoads(A, pls)]);

// exact linear programme: max c·x with row·x <= last entry of the row (simplex on the dual, which has only 4 equations)
function lp(c, rows) {
  const n = c.length, m = rows.length, W = m + n, T = [], B = [], cost = [...rows.map(r => r[n]), ...Array(n).fill(1e6)];
  for (let i = 0; i < n; i++) { const s = c[i] < 0 ? -1 : 1; T.push([...rows.map(r => s * r[i]), ...Array.from({ length: n }, (_, j) => +(j === i)), s * c[i]]); B.push(m + i); }
  for (let it = 0; it < 2000; it++) {
    let e = -1, low = -1e-8;
    for (let j = 0; j < W; j++) { let z = cost[j]; for (let i = 0; i < n; i++) z -= cost[B[i]] * T[i][j]; if (z < low) { e = j; low = z; if (it > 300) break; } }   // after 300 steps: first candidate, so it cannot go round in circles
    if (e < 0) {
      if (B.some((b, i) => b >= m && T[i][W] > 1e-7)) return null;                       // no upper limit
      const x = c.map((ci, i) => { let z = 0; for (let k = 0; k < n; k++) z += cost[B[k]] * T[k][m + i]; return ci < 0 ? -z : z; });
      return { x, act: B.map((b, i) => [b, T[i][W]]).filter(q => q[1] > 1e-9).map(q => q[0]) };
    }
    let l = -1, best = Infinity; for (let i = 0; i < n; i++) if (T[i][e] > 1e-11) { const q = T[i][W] / T[i][e]; if (q < best - 1e-13) { best = q; l = i; } }
    if (l < 0) return null;                                                              // nothing satisfies all the rows
    const p = T[l][e]; for (let j = 0; j <= W; j++) T[l][j] /= p;
    for (let i = 0; i < n; i++) if (i !== l) { const f = T[i][e]; if (f) for (let j = 0; j <= W; j++) T[i][j] -= f * T[l][j]; }
    B[l] = e;
  }
  return null;
}
// The unknowns of a line of thrust are H, V and m0 (push, left reaction and moment at the left foot), in units of the self-weight w.
// At every joint: S = force pressing on the joint, M = moment about its middle. The rules: |M| <= u·(h·S + Mt), S >= 0, S <= Nmax.
// The 4th unknown is the load factor (grow = loads that are raised) or, without grow, the spare room left at the tightest joint.
function rules(A, P, { u = 1, Mt = A.Mt, Nmax = A.Nmax, grow = null } = {}) {
  const { c, T, N, h } = A, w = A.Wself, rows = [], [x0, z0] = c[0];
  for (let k = 0; k <= N; k++) {
    const [x, z] = c[k], [tx, tz] = T[k], a = P.Ak[k] / w, b = P.Bk[k] / w, p = grow ? grow.Ak[k] : 0, q = grow ? grow.Bk[k] : 0;
    const S = [tx, tz, 0, -tz * p], S0 = -tz * a, M = [z - z0, x0 - x, 1, x * p - q], M0 = x * a - b;
    for (const s of [1, -1]) rows.push([...M.map((v, i) => s * v - u * h * S[i] + (i === 3 && !grow ? 1 : 0)), u * (h * S0 + Mt / w) - s * M0]);
    rows.push([...S.map(v => -v), S0], [...S, (isFinite(Nmax) ? Nmax / w : 1e4) - S0]);
  }
  rows.push([0, 0, 0, 1, 1e4], [1, 0, 0, 0, 1e4]);
  return rows;
}
const candOf = (A, x) => { const n0 = A.Nn[0], H = x[0] * A.Wself, V = x[1] * A.Wself; return { H, V, e0: x[2] * A.Wself / (n0[0] * V - n0[1] * H) }; };
export function thrustLine(A, P, cand) {            // points of the line of thrust at each joint + forces; use = how much of the room to the edge is used (1 = at the limit)
  const { c, Nn, N } = A, c0 = c[0], n0 = Nn[0], q = n0[0] * cand.V - n0[1] * cand.H;
  const pts = [], ecc = [], forces = [], use = [];
  for (let k = 0; k <= N; k++) {
    const Rx = cand.H, Rz = cand.V - P.Ak[k], ck = c[k];
    const D = Nn[k][0] * Rz - Nn[k][1] * Rx;
    const M = k === 0 ? cand.e0 * q : (c0[0] - ck[0]) * cand.V - (c0[1] - ck[1]) * cand.H - (P.Bk[k] - ck[0] * P.Ak[k]) + cand.e0 * q;
    const e = k === 0 ? cand.e0 : M / D;
    pts.push([ck[0] + e * Nn[k][0], ck[1] + e * Nn[k][1]]); ecc.push(e); forces.push(Math.hypot(Rx, Rz)); use.push(Math.abs(M) / Math.max(A.h * Math.abs(D) + A.Mt, 1e-9));
  }
  return { pts, ecc, forces, use };
}
// the line of thrust that stays furthest from the edges: each round solves for the most room, then tightens u to the new line
function centred(A, P, o = {}) {
  const Mt = o.Mt ?? A.Mt; let u = 60, found = null;
  for (let i = 0; i < 40; i++) {
    const r = lp([0, 0, 0, 1], rules(A, P, { ...o, u })); if (!r || r.x[3] < 0) break;
    const cand = candOf(A, r.x), next = Math.max(...thrustLine({ ...A, Mt }, P, cand).use);
    if (found && next > found.u - 1e-7) break;
    found = { u: next, cand }; u = next;
  }
  return found;
}
// raise the loads together until no line of thrust fits: factor, and the joints where the line then touches the edge (the hinges; side 1 = outer face)
export function limit(A, pls) {
  const list = asLoads(A, pls), W = list.reduce((a, l) => a + l.W, 0); if (!W) return null;
  const grow = sums(A.N, list.map(l => ({ ...l, W: l.W / W }))), self = prefix(A), r = lp([0, 0, 0, 1], rules(A, self, { grow }));
  if (!r || r.x[3] <= 1e-9) return { factor: 0, hinges: [], crush: false, line: null };
  const factor = r.x[3] * A.Wself / W, P = prefix(A, listOf(pls).map(l => ({ ...l, W: l.W * factor })));
  const act = r.act.filter(b => b < 4 * (A.N + 1)).sort((a, b) => a - b), hinges = act.filter(b => b % 4 < 2).map(b => ({ k: b >> 2, side: b % 4 ? 1 : -1 }));
  const folds = hinges.length === 4 && hinges.every((q, i) => !i || q.side !== hinges[i - 1].side);
  return { factor, hinges: folds ? hinges : [], crush: act.some(b => b % 4 === 3), P, line: thrustLine(A, P, candOf(A, r.x)) };
}
export const capacityAt = (A, k) => limit(A, { k, W: 1 }).factor;      // largest single load at joint k, N per m width
// elastic arch with fixed feet: of all lines in balance with the loads, the one with the least energy in bending and pressing.
// S = force pressing on each joint and M = moment (per m width, M > 0 presses the inner face); out / inn = stress on the two faces in kPa, + pressed, − pulled
export function stresses(A, pls = null) {
  const P = prefix(A, pls), { c, T, N, t } = A, [x0, z0] = c[0], I = t ** 3 / 12;
  const at = (H, V, m) => c.map(([x, z], k) => [H * (z - z0) + V * (x0 - x) + m, T[k][0] * H + T[k][1] * V]);
  const own = c.map(([x], k) => [x * P.Ak[k] - P.Bk[k], -T[k][1] * P.Ak[k]]), unit = [at(1, 0, 0), at(0, 1, 0), at(0, 0, 1)];
  const energy = (a, b) => a.reduce((s, v, k) => s + (k && k < N ? 1 : 0.5) * (v[0] * b[k][0] / I + v[1] * b[k][1] / t), 0);
  const m = unit.map(a => [...unit.map(b => energy(a, b)), -energy(a, own)]);
  for (let i = 0; i < 3; i++) for (let r = 0; r < 3; r++) if (r !== i) { const q = m[r][i] / m[i][i]; for (let j = i; j < 4; j++) m[r][j] -= q * m[i][j]; }
  const x = m.map((r, i) => r[3] / r[i]), all = own.map((o, k) => [0, 1].map(j => o[j] + x.reduce((s, v, i) => s + v * unit[i][k][j], 0)));
  const M = all.map(a => a[0]), S = all.map(a => a[1]), face = s => S.map((n, k) => (n / t + s * 6 * M[k] / (t * t)) / 1000), out = face(-1), inn = face(1);
  const peak = sign => [out, inn].flatMap((f, i) => f.map((v, k) => ({ v: sign * v, k, side: i ? -1 : 1 }))).reduce((a, b) => b.v > a.v ? b : a);
  return { S, M, out, inn, press: peak(1), pull: peak(-1) };          // the hardest pressed and the hardest pulled place: v (kPa), joint, side (1 = outer face)
}
// how many times the loads can be raised before a joint is pulled past its strength (stress grows in step with the load)
export function firstCrack(A, pls) {
  const a = stresses(A), b = stresses(A, pls), ft = A.ft * 1000; let f = Infinity;
  for (const q of ['out', 'inn']) a[q].forEach((v, k) => { const d = v - b[q][k]; if (v < -ft) f = 0; else if (d > 1e-9) f = Math.min(f, (v + ft) / d); }); return f;
}
// self-weight (+ loads) analysis
export function analyse(A, pls = null) {
  const P = prefix(A, pls), dry = centred(A, P, { Mt: 0, Nmax: Infinity }), free = centred(A, P, { Nmax: Infinity });
  const real = isFinite(A.Nmax) ? centred(A, P) : free, fits = f => !!f && f.u <= 1 + 1e-6, safe = fits(real);
  const line = cand => cand ? { ...cand, ...thrustLine(A, P, cand) } : null;
  const end = s => { const r = safe && lp([s, 0, 0, 0], rules(A, P).map(q => [q[0], q[1], q[2], 0, q[4]])); return r ? line(candOf(A, r.x)) : null; };
  const out = { P, safe, geomSafe: fits(dry), crushLimited: !safe && fits(free), use: free ? free.u : Infinity, gsf: dry ? 1 / dry.u : 0, tMinMM: dry ? dry.u * A.thickMM : Infinity,
    best: safe ? line(real.cand) : null, crit: free ? line(free.cand) : null, minH: end(-1), maxH: end(1) };
  const show = out.best || out.crit;
  if (show) {
    const maxF = Math.max(...show.forces);
    out.maxStressKPa = maxF / (A.t * 1) / 1000;                     // average stress in the section (per m width)
    out.crushUse = isFinite(A.fc) ? out.maxStressKPa / (A.fc * 1000) : 0;   // fraction of the compressive strength used
  }
  return out;
}
// The fold: between the 4 hinges the arch moves as 3 stiff pieces. at(a) turns the first piece by the angle a and returns a move
// { th, x, z } (turn about the origin, then shift) for any joint, and where the hinges are. Only the start of this movement follows from the calculation.
export function mechanism(A, hinges, pls) {
  const Q = hinges.map(({ k, side }) => [A.c[k][0] + side * A.h * A.Nn[k][0], A.c[k][1] + side * A.h * A.Nn[k][1]]), [a0, b0, c0, d0] = Q, K = hinges.map(q => q.k);
  const len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]), dir = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]);
  const move = (th, p, to) => ({ th, x: to[0] - p[0] * Math.cos(th) + p[1] * Math.sin(th), z: to[1] - p[0] * Math.sin(th) - p[1] * Math.cos(th) });
  const put = (m, p) => [p[0] * Math.cos(m.th) - p[1] * Math.sin(m.th) + m.x, p[0] * Math.sin(m.th) + p[1] * Math.cos(m.th) + m.z], still = { th: 0, x: 0, z: 0 };
  const r1 = len(b0, c0), r2 = len(c0, d0), side = Math.sign((d0[0] - b0[0]) * (c0[1] - b0[1]) - (d0[1] - b0[1]) * (c0[0] - b0[0])) || 1;
  const pose = a => {
    const m1 = move(a, a0, a0), b = put(m1, b0), d = len(b, d0); if (d > r1 + r2 || d < Math.abs(r1 - r2)) return null;
    const t = (r1 * r1 - r2 * r2 + d * d) / (2 * d), up = side * Math.sqrt(Math.max(0, r1 * r1 - t * t)), ux = (d0[0] - b[0]) / d, uz = (d0[1] - b[1]) / d, c = [b[0] + t * ux - up * uz, b[1] + t * uz + up * ux];
    const m2 = move(dir(b, c) - dir(b0, c0), b0, b), m3 = move(dir(d0, c) - dir(d0, c0), d0, d0);
    return { of: k => k <= K[0] || k > K[3] ? still : k <= K[1] ? m1 : k <= K[2] ? m2 : m3, pts: [a0, b, c, d0] };
  };
  const work = a => { const p = pose(a); return p ? listOf(pls).reduce((s, l) => s + l.W * (put(p.of(l.k), A.c[l.k])[1] - A.c[l.k][1]), 0) : 1; };
  const sign = work(1e-4) < work(-1e-4) ? 1 : -1;                    // the way in which the loads go down
  let max = 0; for (let a = 0.005; a < 1.2; a += 0.005) { const p = pose(sign * a); if (!p || p.pts.some(q => q[1] < -0.02)) break; max = a; if (Q.some((q, i) => q[1] - p.pts[i][1] > 0.22)) break; }
  return { at: a => pose(sign * a), max, put };
}
export const jointOfRow = (A, data, row) => {
  const ts = data.tiles.filter(t => t.row === row); if (!ts.length) return null;
  const x = ts.reduce((a, t) => a + t.c.slice(0, 4).reduce((b, c) => b + c[0], 0) / 4, 0) / ts.length;
  let best = 0; A.c.forEach((p, k) => { if (Math.abs(p[0] - x) < Math.abs(A.c[best][0] - x)) best = k; }); return best;
};

// the loads of the app's settings on their joints: { row, kg, k, W (N per m width), foot (goes straight into the floor) }
export const loadsOf = (A, data, s) => [{ row: s.loadRow, kg: s.loadKg }, ...(s.more || [])].map(l => { const k = jointOfRow(A, data, l.row); return { ...l, k, W: l.kg * G / A.width, foot: k <= 2 || k >= A.N - 2 }; });

// ---------------- drawings for the strength analysis ----------------
// compression and tension have their own colours; green, amber and red stay for results, so red here means: more than the joint can hold
export const FORCE = { press: [88, 200, 255], pull: [214, 130, 255] };
export function stressColor(mode, v, top, ft) {                    // v = stress of this kind in kPa, top = the highest one; returns [r, g, b, a]
  if (v <= 0) return [...FORCE[mode], 0]; if (mode === 'pull' && v > ft) return [...RESULT.bad, 0.95];
  const f = clamp(v / top, 0, 1), hot = Math.max(0, f - 0.6) / 0.4 * (mode === 'press' ? 0.6 : 0.25); return [...FORCE[mode].map(c => Math.round(c + (255 - c) * hot)), 0.12 + 0.83 * f];
}
const rgba = ([r, g, b, a]) => `rgba(${r},${g},${b},${a})`, kPa = v => v >= 1000 ? +(v / 1000).toFixed(1) + ' MPa' : (v >= 10 ? Math.round(v) : +v.toFixed(1)) + ' kPa';
const glow = (g, color, width, draw) => { g.save(); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = color; g.lineWidth = width; g.shadowColor = color; g.shadowBlur = 10; g.beginPath(); draw(); g.stroke(); g.restore(); };
const corners = (g, w, h) => { g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.beginPath(); for (const [x, y, a, b] of [[8.5, 8.5, 1, 1], [w - 8.5, 8.5, -1, 1], [8.5, h - 8.5, 1, -1], [w - 8.5, h - 8.5, -1, -1]]) { g.moveTo(x + 9 * a, y); g.lineTo(x, y); g.lineTo(x, y + 9 * b); } g.stroke(); };
const dot = (g, x, y, color) => { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fillStyle = color; g.fill(); g.strokeStyle = '#231f1c'; g.lineWidth = 2; g.stroke(); };
// the arch from the side: with the line of thrust and the hinges, or (stress) coloured by how hard each part is pressed or pulled.
// Returns where each joint is drawn, for pointing at it
export function drawSection(cv, A, L, { loads = [], hinges = [], color = '#f7f4f0', height = 208, stress = null, mode = 'press', probe = null } = {}) {
  const { g, w, h } = fitCanvas(cv, height);
  const xs = A.c.map(p => p[0]), z1 = Math.max(...A.c.map(p => p[1])), x0 = Math.min(...xs) - 0.1, x1 = Math.max(...xs) + 0.1;
  const k = Math.min((w - 16) / (x1 - x0), (h - 106) / z1), ox = (w - (x1 - x0) * k) / 2, X = x => ox + (x - x0) * k, Y = z => h - 36 - z * k;
  const F = Math.max(1, Math.round((stress ? 20 : 16) / (A.t * k)));            // thickness drawn F times thicker so what happens inside it can be seen
  const at = (i, e) => [X(A.c[i][0] + F * e * A.Nn[i][0]), Y(A.c[i][1] + F * e * A.Nn[i][1])], path = P => P.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p));
  g.clearRect(0, 0, w, h); corners(g, w, h); g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 1; g.beginPath(); g.moveTo(16, Y(0)); g.lineTo(w - 16, Y(0)); g.stroke();
  const outline = () => { g.beginPath(); path(A.c.map((_, i) => at(i, A.h))); A.c.map((_, i) => at(i, -A.h)).reverse().forEach(p => g.lineTo(...p)); g.closePath(); }; outline(); g.fillStyle = 'rgba(255,255,255,.07)'; g.fill();
  if (stress) {
    const sign = mode === 'press' ? 1 : -1, top = Math.max(stress[mode].v, 1e-6), n = 8;
    for (let i = 0; i < A.N; i++) for (let j = 0; j < n; j++) {
      const e = f => A.h * (2 * f / n - 1), f = (j + 0.5) / n, v = sign * ((stress.inn[i] + stress.inn[i + 1]) / 2 * (1 - f) + (stress.out[i] + stress.out[i + 1]) / 2 * f); if (v <= 0) continue;
      g.fillStyle = rgba(stressColor(mode, v, top, A.ft * 1000)); g.beginPath(); path([at(i, e(j)), at(i + 1, e(j)), at(i + 1, e(j + 1)), at(i, e(j + 1))]); g.fill();
    }
  }
  outline(); g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1; g.stroke();
  if (L && !stress) glow(g, color, 2.5, () => path(L.use.map((u, i) => at(i, Math.sign(L.ecc[i]) * Math.min(u, 2) * A.h))));   // drawn so that the edge is the limit, also where joints hold some bending
  for (const q of hinges) dot(g, ...at(q.k, q.side * A.h), color);
  if (stress && stress[mode].v > 0) { const q = stress[mode], [x, y] = at(q.k, q.side * A.h); g.beginPath(); g.arc(x, y, 7, 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
  if (probe != null) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); path([at(probe, A.h * 1.6), at(probe, -A.h * 1.6)]); g.stroke(); }
  g.font = '600 12px Geist, Segoe UI'; g.textAlign = 'center';
  let px = -99, up = 0;
  for (const l of [...loads].sort((a, b) => a.k - b.k)) { const [x, y] = at(l.k, A.h), b = y - 10; up = x - px < 46 ? (up + 15) % 45 : 0; px = x;   // labels of neighbours stand above each other
    g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, b - 22 - up); g.lineTo(x, b - 4); g.stroke(); g.beginPath(); g.moveTo(x, b + 2); g.lineTo(x - 5, b - 7); g.lineTo(x + 5, b - 7); g.fill(); g.fillText(`${+l.kg.toFixed(1)} kg`, clamp(x, 24, w - 24), b - 28 - up); }
  g.fillStyle = '#d6cfc8'; g.font = '12px Geist, Segoe UI'; g.textAlign = 'left'; g.fillText('A–B foot', 18, h - 16); g.textAlign = 'right'; g.fillText('C–D foot', w - 18, h - 16);
  if (F > 1) { g.textAlign = 'center'; g.fillText(`thickness drawn ×${F}`, w / 2, h - 16); }
  return A.c.map((_, i) => at(i, 0));
}
// the graphs: the arch straightened out, A–B foot on the left. All three share this frame; X(i) = joint i
const GRAPH = 184, inset = 14;
function graph(cv, N) {
  const { g, w, h } = fitCanvas(cv, GRAPH), x0 = inset, x1 = w - inset, X = i => x0 + (x1 - x0) * i / N; g.clearRect(0, 0, w, h); corners(g, w, h);
  g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 1; g.beginPath(); for (let i = 0; i <= N; i += N / 8) { g.moveTo(X(i), 30); g.lineTo(X(i), h - 44); } g.stroke();
  g.font = '12px Geist, Segoe UI'; g.fillStyle = '#d6cfc8'; g.textAlign = 'center'; g.fillText('crown', w / 2, h - 15); g.textAlign = 'left'; g.fillText('A–B foot', x0 + 4, h - 15); g.textAlign = 'right'; g.fillText('C–D foot', x1 - 4, h - 15);
  return { g, w, h, x0, x1, X, mid: (h - 14) / 2 };
}
const cursor = (g, x, top, bottom, ys) => { g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, top); g.lineTo(x, bottom); g.stroke(); for (const y of ys) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fillStyle = '#fff'; g.fill(); } };
export const graphJoint = (cv, clientX, N) => { const r = cv.getBoundingClientRect(); return clamp(Math.round((clientX - r.left - inset) / (r.width - 2 * inset) * N), 0, N); };
// thrust: the line has to stay between the outer and the inner edge of the tiles
export function drawUse(cv, L, hinges, color, { probe = null, grow = 1 } = {}) {
  const N = L.use.length - 1, { g, w, h, x0, x1, X, mid } = graph(cv, N), Y = v => mid - clamp(v, -1.3, 1.3) * (mid - 40), val = i => Y(Math.sign(L.ecc[i]) * L.use[i] * grow);
  g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x0, Y(1), x1 - x0, Y(-1) - Y(1)); g.lineWidth = 1;
  for (const v of [1, 0, -1]) { g.strokeStyle = v ? 'rgba(255,255,255,.5)' : 'rgba(255,255,255,.22)'; g.setLineDash(v ? [] : [4, 4]); g.beginPath(); g.moveTo(x0, Y(v)); g.lineTo(x1, Y(v)); g.stroke(); } g.setLineDash([]);
  glow(g, color, 2.5, () => L.use.forEach((_, i) => i ? g.lineTo(X(i), val(i)) : g.moveTo(X(i), val(i))));
  for (const q of hinges) dot(g, X(q.k), Y(q.side), color);
  g.font = '12px Geist, Segoe UI'; g.fillStyle = '#d6cfc8'; g.textAlign = 'center'; g.fillText('outer edge', w / 2, Y(1) - 9); g.fillText('inner edge', w / 2, Y(-1) + 18);
  if (probe != null) cursor(g, X(probe), 24, h - 40, [val(probe)]);
}
// compression or tension along the arch: the outer face above the middle line, the inner face below it, in the same scale
export function drawStress(cv, st, mode, ft, { probe = null, grow = 1 } = {}) {
  const N = st.S.length - 1, { g, w, h, x0, x1, X, mid } = graph(cv, N), pull = mode === 'pull', sign = pull ? -1 : 1, peak = st[mode], limit = pull && ft > 0 ? ft : 0;
  const top = Math.max(peak.v, limit) * 1.12 || 1, room = mid - 30, val = (f, i) => Math.max(0, sign * f[i]) * grow, Y = (v, s) => mid - s * v / top * room;
  for (const [f, s] of [[st.out, 1], [st.inn, -1]]) {
    const shape = () => { g.beginPath(); g.moveTo(X(0), mid); f.forEach((_, i) => g.lineTo(X(i), Y(val(f, i), s))); g.lineTo(X(N), mid); g.closePath(); }, fill = c => { const q = g.createLinearGradient(0, mid, 0, Y(top, s)); q.addColorStop(0, rgba([...c, 0.1])); q.addColorStop(1, rgba([...c, 0.75])); return q; };
    const line = c => glow(g, rgb(c), 2, () => f.forEach((_, i) => { const y = Y(val(f, i), s); i ? g.lineTo(X(i), y) : g.moveTo(X(i), y); }));
    shape(); g.fillStyle = fill(FORCE[mode]); g.fill(); line(FORCE[mode]);
    if (pull && peak.v > ft) { g.save(); g.beginPath(); const y = Y(ft, s); g.rect(x0, s > 0 ? 0 : y, x1 - x0, s > 0 ? y : h - y); g.clip(); shape(); g.fillStyle = fill(RESULT.bad); g.fill(); f.forEach((_, i) => { if (i && (val(f, i) > ft || val(f, i - 1) > ft)) { g.strokeStyle = rgb(RESULT.bad); g.lineWidth = 2; g.beginPath(); g.moveTo(X(i - 1), Y(val(f, i - 1), s)); g.lineTo(X(i), Y(val(f, i), s)); g.stroke(); } }); g.restore(); }   // the part the joints cannot hold
    if (limit) { g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x0, Y(limit, s)); g.lineTo(x1, Y(limit, s)); g.stroke(); g.setLineDash([]); }
  }
  g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, mid); g.lineTo(x1, mid); g.stroke();
  g.font = '12px Geist, Segoe UI'; g.fillStyle = '#d6cfc8'; g.textAlign = 'left'; g.fillText('outer face', x0 + 14, 24); g.fillText('inner face', x0 + 14, h - 36);
  if (limit) { g.textAlign = 'right'; g.fillText(`cracks at ${kPa(limit)}`, x1 - 14, 24); }
  if (peak.v > 0) { const x = X(peak.k), y = Y(peak.v * grow, peak.side); g.beginPath(); g.arc(x, y, 4, 0, 7); g.fillStyle = '#fff'; g.fill(); if (probe == null) { g.font = '600 13px Geist, Segoe UI'; const t = kPa(peak.v), tw = g.measureText(t).width, right = x + tw + 14 < x1; g.textAlign = right ? 'left' : 'right'; g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = 'rgba(35,31,28,.9)'; const tx = x + (right ? 9 : -9), ty = y + (peak.side > 0 ? 14 : -5); g.strokeText(t, tx, ty); g.fillText(t, tx, ty); } }
  if (probe != null) cursor(g, X(probe), 30, h - 44, [Y(val(st.out, probe), 1), Y(val(st.inn, probe), -1)]);
}
// load graph: the most each row can carry, with the loads now on it as white lines. The full colour ends where the first joint cracks
export function drawCapacity(cv, caps, loads, color) {
  const { g, w, h } = fitCanvas(cv, 200); g.clearRect(0, 0, w, h); corners(g, w, h);
  const real = caps.filter(c => !c.foot), low = Math.min(...real.map(c => c.kg)), max = Math.max(low * 2.6, 1e-6), bw = (w - 32) / caps.length, Y = v => h - 40 - Math.min(v, max) / max * (h - 76);
  g.font = '12px Geist, Segoe UI'; g.textAlign = 'center';
  caps.forEach((c, i) => {
    const x = 16 + i * bw, here = loads.filter(l => l.row === c.row).reduce((a, l) => a + l.kg, 0); g.fillStyle = '#d6cfc8'; g.fillText(c.row, x + bw / 2, h - 24);
    if (c.foot) { g.fillText('foot', x + bw / 2, h - 44); return; }
    const y = Y(c.kg), split = Y(c.crack ?? c.kg); g.fillStyle = here ? color : 'rgba(255,255,255,.4)'; g.globalAlpha = 0.4; g.beginPath(); g.roundRect(x + 3, y, bw - 6, h - 40 - y, [4, 4, 0, 0]); g.fill();
    g.globalAlpha = here ? 1 : 0.7; g.save(); g.clip(); g.fillRect(x, split, bw, h); g.restore(); g.globalAlpha = 1;
    g.fillStyle = '#f7f4f0'; g.font = '11px Geist, Segoe UI'; g.fillText(c.kg >= 100 ? Math.round(c.kg) : +c.kg.toFixed(1), x + bw / 2, y - 6); g.font = '12px Geist, Segoe UI';
    if (here) { g.strokeStyle = '#231f1c'; g.lineWidth = 5; for (const p of [0, 1]) { g.beginPath(); g.moveTo(x, Y(here)); g.lineTo(x + bw, Y(here)); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 2.5; } }
  });
  g.fillStyle = '#d6cfc8'; g.fillText('row', w / 2, h - 9);
}
// force diagram: the pull of the weight on the line of thrust, the classic graphic-statics drawing
export function drawForce(cv, A, res) {
  const L = res.best || res.crit, { g, w, h } = fitCanvas(cv, 230);
  g.clearRect(0, 0, w, h); if (!L) return;
  const P = res.P, top = L.V, bot = L.V - P.Wall;                   // load line from +V (left reaction) down to −V_right
  const k = Math.min((h - 40) / (top - bot), (w - 120) / Math.max(L.H, 1e-6));
  const lx = Math.min(w - 110, (w + L.H * k) / 2 + 30), Yv = v => 20 + (top - v) * k, px = lx - L.H * k, py = Yv(0);
  // rays from the pole to every 4th division of the load line
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1;
  for (let i = 0; i <= A.N; i += 4) { g.beginPath(); g.moveTo(px, py); g.lineTo(lx, Yv(L.V - P.Ak[i])); g.stroke(); }
  g.strokeStyle = '#f7f4f0'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(px, py); g.lineTo(lx, Yv(L.V - P.Ak[A.N])); g.stroke();
  g.beginPath(); g.moveTo(px, py); g.lineTo(lx, Yv(L.V)); g.stroke();
  // load line
  g.strokeStyle = '#7db4ff'; g.lineWidth = 3; g.beginPath(); g.moveTo(lx, Yv(top)); g.lineTo(lx, Yv(bot)); g.stroke();
  g.strokeStyle = '#d6cfc8'; g.lineWidth = 2; g.beginPath(); g.moveTo(px, py); g.lineTo(lx, py); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(px, py, 3.5, 0, 7); g.fill();
  g.font = '11.5px Geist, Segoe UI'; g.fillStyle = '#f7f4f0'; g.textAlign = 'center';
  g.textAlign = 'right'; g.fillText(`pole · H = ${(L.H / 1000).toFixed(2)} kN/m`, px - 8, py + 4);
  g.textAlign = 'left'; g.fillText('weight ' + (P.Wall / 1000).toFixed(2) + ' kN/m', lx + 8, Yv((top + bot) / 2));
  g.fillStyle = '#d6cfc8'; g.fillText('force diagram (per 1 m strip): rays = forces in the arch', 10, h - 8);
}
