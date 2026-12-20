// Catalan Vault AR – analyses for the laptop app.
//  1. Surface maps: the vault surface unrolled flat (s = distance along the arch from the A–B foot, y = across the width),
//     every tile drawn in place and coloured by its measured deviation (status, heat, signed colour, magnitude).
//  2. Thrust network / load: the vault is a barrel (same arch across the whole width), so its thrust network is a family
//     of identical parallel arches. Each 1 m strip is analysed with limit analysis (Heyman: masonry has no tensile strength,
//     does not slide, does not crush): the vault is safe if a line of thrust in equilibrium with the loads fits inside
//     the tile thickness. Rhino axes, metres: X along the span, Y across, Z up.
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
const lerpStops = (v, stops) => {
  for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) {
    const [a, ca] = stops[i - 1], [b, cb] = stops[i], f = clamp((v - a) / (b - a || 1), 0, 1);
    return ca.map((x, k) => Math.round(x + (cb[k] - x) * f));
  }
  return stops.at(-1)[1];
};
export const heatStops = s => [[0, [46, 230, 107]], [s.okMM, [255, 214, 10]], [s.warnMM, [255, 140, 0]], [s.warnMM * 2, [255, 59, 48]]];
export const heatRGB = (mm, s) => lerpStops(Math.abs(mm), heatStops(s));
export const divRGB = (mm, s) => { const R = s.warnMM * 2; return lerpStops(clamp(mm, -R, R), [[-R, [37, 99, 235]], [-R / 2, [96, 165, 250]], [0, [236, 239, 243]], [R / 2, [248, 113, 113]], [R, [220, 38, 38]]]); };
export const STATUS_RGB = { OK: [46, 230, 107], CHECK: [255, 176, 32], FIX: [255, 75, 62] };
export const rgb = c => `rgb(${c.join(',')})`;
export const magnitude = r => Math.hypot(r.dx, r.dy, r.dz);

// ---------------- surface maps ----------------
export const MAPS = {
  status: { title: 'Deviation map', what: 'Each laid tile coloured OK / CHECK / FIX, with its worst point in mm.' },
  heat: { title: 'Heat map', what: 'Deviation of every measured point (10 mm grid) on every checked tile – how far the laid surface is from the design.' },
  colour: { title: 'Colour map', what: 'Signed deviation of every point: red = tile sits ABOVE the design surface, blue = BELOW it.' },
  magnitude: { title: 'Magnitude map', what: 'Size of each tile’s displacement (colour) and its direction on the surface (arrow, exaggerated).' },
};
const fitCanvas = (cv, h) => {
  const dpr = devicePixelRatio || 1, w = cv.clientWidth || 400;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = h + 'px';
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g, w, h };
};
// draws the unrolled vault; returns hit polygons (canvas px) for picking
export function drawMap(cv, geo, mode, results, s, selected) {
  const byTile = Object.fromEntries(results.map(r => [r.tile, r]));
  const w0 = cv.clientWidth || 400, mx = 34, top = 30, mapW = w0 - mx * 2, k = mapW / geo.S, mapH = geo.width * k;
  const { g, w } = fitCanvas(cv, top + mapH + 92);
  const X = sv => mx + sv * k, Y = yv => top + (geo.yMax - yv) * k;          // top = B–D side, bottom = A–C side
  g.clearRect(0, 0, w, top + mapH + 92);
  const hits = [];
  const quad = (pts, fill) => { g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.closePath(); g.fillStyle = fill; g.fill(); };
  for (const T of geo.tiles) {
    const P = T.poly.map(([sv, yv]) => [X(sv), Y(yv)]), r = byTile[T.t.name];
    hits.push({ name: T.t.name, P });
    if (!r) quad(P, '#6b635c');
    else if (mode === 'status') quad(P, rgb(STATUS_RGB[r.status]));
    else if (mode === 'magnitude') quad(P, rgb(heatRGB(magnitude(r), s)));
    else {                                         // heat / colour: every cloud cell
      const vals = mode === 'heat' ? r.dev : r.devN, col = mode === 'heat' ? heatRGB : divRGB;
      const at = (u, v) => [0, 1].map(d => P[0][d] * (1 - u) * (1 - v) + P[1][d] * u * (1 - v) + P[2][d] * u * v + P[3][d] * (1 - u) * v);
      for (let j = 0; j < r.nv - 1; j++) for (let i = 0; i < r.nu - 1; i++) {
        const u0 = i / (r.nu - 1), u1 = (i + 1) / (r.nu - 1), v0 = j / (r.nv - 1), v1 = (j + 1) / (r.nv - 1);
        const val = (vals[j * r.nu + i] + vals[j * r.nu + i + 1] + vals[(j + 1) * r.nu + i] + vals[(j + 1) * r.nu + i + 1]) / 4;
        quad([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)].map(p => [p[0] - 0.2, p[1] - 0.2]).map((p, n) => [p[0] + (n === 1 || n === 2 ? 0.4 : 0), p[1] + (n >= 2 ? 0.4 : 0)]), rgb(col(val, s)));
      }
    }
    g.beginPath(); P.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.closePath();
    g.strokeStyle = T.t.name === selected ? '#ffffff' : 'rgba(10,12,15,.9)'; g.lineWidth = T.t.name === selected ? 2.5 : 1; g.stroke();
    const cx = P.reduce((a, p) => a + p[0], 0) / 4, cy = P.reduce((a, p) => a + p[1], 0) / 4, tw = Math.abs(P[1][0] - P[0][0]) || Math.abs(P[2][0] - P[1][0]);
    if (r && mode === 'status' && tw > 16) { g.fillStyle = '#0b0e12'; g.font = '600 10px Figtree, Segoe UI'; g.textAlign = 'center'; g.fillText(Math.round(r.maxMM), cx, cy + 3.5); }
    if (r && mode === 'magnitude') {               // arrow: in-surface displacement, exaggerated
      const ds = r.dx * T.tan[0] + r.dz * T.tan[1], ex = 1.6;     // px per mm
      const ax = ds * ex, ay = -r.dy * ex, L = Math.hypot(ax, ay);
      if (L > 2) {
        g.strokeStyle = g.fillStyle = '#0b0e12'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + ax, cy + ay); g.stroke();
        const a = Math.atan2(ay, ax); g.beginPath(); g.moveTo(cx + ax, cy + ay); g.lineTo(cx + ax - 6 * Math.cos(a - 0.45), cy + ay - 6 * Math.sin(a - 0.45)); g.lineTo(cx + ax - 6 * Math.cos(a + 0.45), cy + ay - 6 * Math.sin(a + 0.45)); g.fill();
      } else { g.fillStyle = '#0b0e12'; g.beginPath(); g.arc(cx, cy, 1.8, 0, 7); g.fill(); }
    }
  }
  // axes
  g.fillStyle = '#d6cfc8'; g.font = '11.5px Figtree, Segoe UI'; g.textAlign = 'center';
  g.fillText('B–D side', mx + mapW / 2, top - 9); g.fillText('A–C side', mx + mapW / 2, top + mapH + 15);
  g.save(); g.translate(mx - 10, top + mapH / 2); g.rotate(-Math.PI / 2); g.fillText('A–B foot', 0, 0); g.restore();
  g.save(); g.translate(mx + mapW + 12, top + mapH / 2); g.rotate(Math.PI / 2); g.fillText('C–D foot', 0, 0); g.restore();
  // legend
  const ly = top + mapH + 32, lw = mapW;
  if (mode === 'status') {
    let x = mx; for (const [k2, c] of [['OK', STATUS_RGB.OK], ['CHECK', STATUS_RGB.CHECK], ['FIX', STATUS_RGB.FIX], ['not checked', [107, 99, 92]]]) {
      g.fillStyle = rgb(c); g.fillRect(x, ly, 12, 12); g.fillStyle = '#f7f4f0'; g.textAlign = 'left'; g.fillText(k2, x + 16, ly + 10.5); x += g.measureText(k2).width + 36;
    }
    g.fillStyle = '#d6cfc8'; g.fillText('number on a tile = its worst point (mm)', mx, ly + 30);
  } else {
    const max = s.warnMM * 2, div = mode === 'colour';
    for (let px = 0; px < lw; px++) { const v = div ? -max + 2 * max * px / lw : max * px / lw; g.fillStyle = rgb(div ? divRGB(v, s) : heatRGB(v, s)); g.fillRect(mx + px, ly, 1, 12); }
    g.fillStyle = '#d6cfc8'; g.textAlign = 'center';
    const ticks = div ? [-max, -s.warnMM, 0, s.warnMM, max] : [0, s.okMM, s.warnMM, max];
    for (const v of ticks) g.fillText((div && v > 0 ? '+' : '') + v + ' mm', mx + lw * (div ? (v + max) / (2 * max) : v / max), ly + 26);
    g.textAlign = 'left';
    g.fillText(div ? 'blue = below the design surface · red = above it' : mode === 'magnitude' ? 'arrow = direction the tile moved on the surface (1 mm ≈ 1.6 px)' : 'grey = not checked yet', mx, ly + 44);
  }
  return hits;
}
export function pickHit(hits, x, y) {
  const inside = (P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  return hits.find(h => inside(h.P))?.name ?? null;
}
export function mapStats(results, data, mode) {
  const n = results.length, c = { OK: 0, CHECK: 0, FIX: 0 };
  results.forEach(r => c[r.status]++);
  const all = results.flatMap(r => r.dev), sgn = results.flatMap(r => r.devN), mags = results.map(magnitude);
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const worst = results.slice().sort((a, b) => b.maxMM - a.maxMM)[0];
  return {
    checked: `${n} / ${data.tiles.length}`, OK: c.OK, CHECK: c.CHECK, FIX: c.FIX,
    meanDev: n ? mean(all).toFixed(1) + ' mm' : '–', maxDev: worst ? `${worst.maxMM} mm (${worst.tile})` : '–',
    above: n ? Math.max(...sgn).toFixed(1) + ' mm' : '–', below: n ? Math.min(...sgn).toFixed(1) + ' mm' : '–',
    meanMag: n ? mean(mags).toFixed(1) + ' mm' : '–', maxMag: n ? Math.max(...mags).toFixed(1) + ' mm' : '–',
  };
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
  tile: { label: 'Catalan tile (rasilla)', density: 1800, layerMM: null, fc: 10, joint: 'mortar', tol: [5, 10, 1, 2],
    note: 'Thin fired-clay tiles laid with fast-setting gypsum, then mortar. Heavy and stiff; holds by compression.' },
  clay: { label: 'Clay (unfired / air-dried)', density: 1700, layerMM: 15, fc: 2, joint: 'slip', tol: [3, 6, 1, 2],
    note: 'Heavy and weak until fired; joints with slip are weak, so it behaves almost like dry masonry. Shrinks about 5–8 % while drying, so deviation grows.' },
  cardboard: { label: 'Cardboard (corrugated)', density: 150, layerMM: 4, fc: 1, joint: 'hotglue', tol: [2, 4, 1.5, 3],
    note: 'Very light; glued joints carry bending, so it rarely fails by thrust. It fails by crushing, buckling and humidity. Soft edges: expect 2–4 mm.' },
  wood: { label: 'Wood (plywood / MDF)', density: 600, layerMM: 6, fc: 25, joint: 'glue', tol: [1, 2, 0.5, 1],
    note: 'Light, strong and cut precisely (laser / CNC), so tolerances are tight. Glued joints make it work as a stiff shell.' },
  foam: { label: 'Foam (XPS / EPS)', density: 30, layerMM: 20, fc: 0.2, joint: 'tape', tol: [2, 5, 1, 2],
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
// prefix sums of loads left of each joint (optionally + a point load W at joint jP, line load across the width)
function prefix(A, pl) {
  const { N, loads, c } = A, Ak = new Float64Array(N + 1), Bk = new Float64Array(N + 1);
  const all = pl && pl.W > 0 ? [...loads, { x: c[pl.k][0], z: c[pl.k][1], W: pl.W, left: pl.k + 1 }] : loads;
  for (const l of all) for (let k = l.left; k <= N; k++) { Ak[k] += l.W; Bk[k] += l.W * l.x; }
  return { Ak, Bk, Wall: all.reduce((a, l) => a + l.W, 0) };
}
// feasible range of the left support eccentricity e0 for given H, V (null if none)
function e0Range(A, P, H, V, h) {
  const { c, T, Nn, N } = A, c0 = c[0], n0 = Nn[0], q = n0[0] * V - n0[1] * H;
  const e0max = h + (A.Mt || 0) / Math.max(Math.hypot(H, V), 1e-9);
  let lo = -e0max, hi = e0max;
  for (let k = 0; k <= N; k++) {
    const Rx = H, Rz = V - P.Ak[k];
    if (Rx * T[k][0] + Rz * T[k][1] <= 0) return null;          // tension across the joint
    if (Rx * Rx + Rz * Rz > A.Nmax * A.Nmax) return null;           // the material crushes
    if (k === 0) continue;
    const ck = c[k], D = Math.abs(Nn[k][0] * Rz - Nn[k][1] * Rx), lim = h * D + (A.Mt || 0);
    const M0 = (c0[0] - ck[0]) * V - (c0[1] - ck[1]) * H - (P.Bk[k] - ck[0] * P.Ak[k]);
    if (Math.abs(q) < 1e-12) { if (Math.abs(M0) > lim) return null; continue; }
    let a = (-lim - M0) / q, b = (lim - M0) / q; if (a > b) [a, b] = [b, a];
    if (a > lo) lo = a; if (b < hi) hi = b; if (lo > hi) return null;
  }
  return [lo, hi];
}
// search the (H, V) plane. want: 'any' | 'best' | 'minH' | 'maxH'
function search(A, P, h, want, nH = 150, nV = 120) {
  let best = null;
  const Hlo = P.Wall * 0.01, Hhi = P.Wall * 4;
  const scan = (h0, h1, v0, v1, nh, nv) => {
    for (let i = 0; i < nh; i++) {
      const H = h0 * Math.pow(h1 / h0, i / (nh - 1));
      for (let j = 0; j < nv; j++) {
        const V = v0 + (v1 - v0) * j / (nv - 1), r = e0Range(A, P, H, V, h); if (!r) continue;
        const cand = { H, V, e0: (r[0] + r[1]) / 2, margin: r[1] - r[0] };
        if (want === 'any') return cand;
        if (!best || (want === 'best' && cand.margin > best.margin) || (want === 'minH' && H < best.H) || (want === 'maxH' && H > best.H)) best = cand;
      }
    }
    return null;
  };
  const hit = scan(Hlo, Hhi, 0, P.Wall, nH, nV);
  if (want === 'any') return hit;
  if (best) {                                       // refine around the best cell
    const f = Math.pow(Hhi / Hlo, 2 / (nH - 1)), dv = 2 * P.Wall / (nV - 1);
    scan(Math.max(Hlo / 2, best.H / f), best.H * f, Math.max(0, best.V - dv), Math.min(P.Wall, best.V + dv), 30, 30);
  }
  return best;
}
export function thrustLine(A, P, cand) {            // points of the line of thrust at each joint + forces
  const { c, Nn, N } = A, c0 = c[0], n0 = Nn[0], q = n0[0] * cand.V - n0[1] * cand.H;
  const pts = [], ecc = [], forces = [];
  for (let k = 0; k <= N; k++) {
    const Rx = cand.H, Rz = cand.V - P.Ak[k], ck = c[k];
    const D = Nn[k][0] * Rz - Nn[k][1] * Rx;
    const M = k === 0 ? cand.e0 * q : (c0[0] - ck[0]) * cand.V - (c0[1] - ck[1]) * cand.H - (P.Bk[k] - ck[0] * P.Ak[k]) + cand.e0 * q;
    const e = k === 0 ? cand.e0 : M / D;
    pts.push([ck[0] + e * Nn[k][0], ck[1] + e * Nn[k][1]]); ecc.push(e); forces.push(Math.hypot(Rx, Rz));
  }
  return { pts, ecc, forces };
}
function minHalfThickness(A, P) {                   // smallest h for which some line of thrust fits
  if (!search(A, P, 0.5, 'any', 90, 70)) return Infinity;
  let lo = 0, hi = 0.5;
  for (let it = 0; it < 22; it++) { const m = (lo + hi) / 2; if (search(A, P, m, 'any', 110, 90)) hi = m; else lo = m; }
  return hi;
}
// self-weight (+ optional line load) analysis
export function analyse(A, pl = null) {
  const P = prefix(A, pl);
  const hMin = minHalfThickness({ ...A, Mt: 0, Nmax: Infinity }, P);                  // pure geometry: no tension, no crushing
  const best = search(A, P, A.h, 'best'), minH = search(A, P, A.h, 'minH'), maxH = search(A, P, A.h, 'maxH');
  const crit = isFinite(hMin) ? search(A, P, hMin * 1.002, 'best', 110, 90) : null;
  const line = cand => cand ? { ...cand, ...thrustLine(A, P, cand) } : null;
  const geomSafe = !!search({ ...A, Mt: 0, Nmax: Infinity }, P, A.h, 'any');
  const crushLimited = !best && !!search({ ...A, Nmax: Infinity }, P, A.h, 'any');     // would stand if the material did not crush
  const out = { P, geomSafe, crushLimited, safe: !!best, gsf: isFinite(hMin) ? A.h / hMin : 0, tMinMM: isFinite(hMin) ? 2 * hMin * 1000 : Infinity,
    best: line(best), minH: line(minH), maxH: line(maxH), crit: line(crit) };
  const show = out.best || out.crit;
  if (show) {
    const maxF = Math.max(...show.forces);
    out.maxStressKPa = maxF / (A.t * 1) / 1000;                     // average stress in the section (per m width)
    out.crushUse = isFinite(A.fc) ? out.maxStressKPa / (A.fc * 1000) : 0;   // fraction of the compressive strength used
  }
  return out;
}
// largest line load (across the full width) at joint k that still leaves an admissible line of thrust
export function capacityAt(A, k) {
  const ok = W => !!search(A, prefix(A, { k, W }), A.h, 'any', 100, 80);
  if (!ok(0)) return 0;
  let lo = 0, hi = A.Wself; while (ok(hi) && hi < A.Wself * 20000) { lo = hi; hi *= 2; }
  for (let it = 0; it < 16; it++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; }
  return lo;                                                        // N per m width
}
export const jointOfRow = (A, data, row) => {
  const ts = data.tiles.filter(t => t.row === row); if (!ts.length) return null;
  const x = ts.reduce((a, t) => a + t.c.slice(0, 4).reduce((b, c) => b + c[0], 0) / 4, 0) / ts.length;
  let best = 0; A.c.forEach((p, k) => { if (Math.abs(p[0] - x) < Math.abs(A.c[best][0] - x)) best = k; }); return best;
};

// ---------------- drawings for the thrust network ----------------
export function drawSection(cv, A, res, opts = {}) {
  const { g, w, h } = fitCanvas(cv, opts.height || 300);
  g.clearRect(0, 0, w, h);
  const xs = A.c.map(p => p[0]), zs = A.c.map(p => p[1]);
  const x0 = Math.min(...xs) - 0.08, x1 = Math.max(...xs) + 0.08, z1 = Math.max(...zs) + 0.12;
  const k = Math.min((w - 20) / (x1 - x0), (h - 40) / (z1 + 0.05)), ox = (w - (x1 - x0) * k) / 2;
  const X = x => ox + (x - x0) * k, Y = z => h - 24 - z * k;
  const F = Math.max(1, Math.round(16 / (A.t * k)));            // thickness drawn F times thicker so the line inside it can be seen
  // floor
  g.strokeStyle = '#8f8880'; g.lineWidth = 1; g.beginPath(); g.moveTo(10, Y(0)); g.lineTo(w - 10, Y(0)); g.stroke();
  // section (extrados / intrados of the analysed thickness)
  const off = s => A.c.map((p, i) => [p[0] + s * F * A.h * A.Nn[i][0], p[1] + s * F * A.h * A.Nn[i][1]]);
  const ext = off(1), int = off(-1);
  g.beginPath(); ext.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); int.slice().reverse().forEach(p => g.lineTo(X(p[0]), Y(p[1]))); g.closePath();
  g.fillStyle = 'rgba(141,153,166,.35)'; g.fill(); g.strokeStyle = '#d6cfc8'; g.lineWidth = 1; g.stroke();
  // loads (every 8th segment) as arrows
  g.strokeStyle = g.fillStyle = 'rgba(125,180,255,.55)'; g.lineWidth = 1;
  A.loads.forEach((l, i) => { if (i % 8) return; const x = X(l.x), y = Y(l.z) - 26; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 18); g.stroke(); g.beginPath(); g.moveTo(x, y + 20); g.lineTo(x - 3, y + 14); g.lineTo(x + 3, y + 14); g.fill(); });
  if (opts.point) { const p = A.c[opts.point.k], x = X(p[0]), y = Y(p[1]); g.strokeStyle = g.fillStyle = '#ffb020'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y - 48); g.lineTo(x, y - 8); g.stroke(); g.beginPath(); g.moveTo(x, y - 4); g.lineTo(x - 6, y - 14); g.lineTo(x + 6, y - 14); g.fill(); g.font = '600 11.5px Figtree, Segoe UI'; g.textAlign = 'center'; const tw = g.measureText(opts.point.label).width; g.fillStyle = 'rgba(15,18,22,.9)'; g.fillRect(x - tw / 2 - 4, y - 67, tw + 8, 17); g.fillStyle = '#ffb020'; g.fillText(opts.point.label, x, y - 54); }
  const line = (L, col, wd, dash = []) => { if (!L) return; g.setLineDash(dash); g.strokeStyle = col; g.lineWidth = wd; const P2 = A.c.map((c, i) => [c[0] + F * L.ecc[i] * A.Nn[i][0], c[1] + F * L.ecc[i] * A.Nn[i][1]]); g.beginPath(); P2.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.stroke(); g.setLineDash([]); };
  if (opts.showRange !== false) { line(res.minH, '#2ee66b', 1.4, [5, 4]); line(res.maxH, '#ff6b60', 1.4, [5, 4]); }
  line(res.best || res.crit, res.best ? '#ffd60a' : '#ff4b3e', 2.4);
  // legend
  g.font = '11.5px Figtree, Segoe UI'; g.textAlign = 'left'; let lx = 10;
  const leg = (col, txt, dash) => { g.setLineDash(dash || []); g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(lx, 14); g.lineTo(lx + 18, 14); g.stroke(); g.setLineDash([]); g.fillStyle = '#f7f4f0'; g.fillText(txt, lx + 22, 18); lx += 30 + g.measureText(txt).width; };
  if (res.best) { leg('#ffd60a', 'line of thrust'); if (opts.showRange !== false) { leg('#2ee66b', 'min thrust', [5, 4]); leg('#ff6b60', 'max thrust', [5, 4]); } }
  else if (res.crit) leg('#ff4b3e', `best line – needs ${res.tMinMM.toFixed(1)} mm`);
  if (F > 1) { g.fillStyle = '#d6cfc8'; g.textAlign = 'right'; g.fillText(`thickness and line offsets drawn ×${F}`, w - 10, h - 6); }
  return { X, Y };
}
export function drawForce(cv, A, res) {
  const L = res.best || res.crit, { g, w, h } = fitCanvas(cv, 230);
  g.clearRect(0, 0, w, h); if (!L) return;
  const P = res.P, top = L.V, bot = L.V - P.Wall;                   // load line from +V (left reaction) down to −V_right
  const k = Math.min((h - 40) / (top - bot), (w - 120) / Math.max(L.H, 1e-6));
  const lx = Math.min(w - 110, (w + L.H * k) / 2 + 30), Yv = v => 20 + (top - v) * k, px = lx - L.H * k, py = Yv(0);
  // rays from the pole to every 4th division of the load line
  g.strokeStyle = 'rgba(255,214,10,.55)'; g.lineWidth = 1;
  for (let i = 0; i <= A.N; i += 4) { g.beginPath(); g.moveTo(px, py); g.lineTo(lx, Yv(L.V - P.Ak[i])); g.stroke(); }
  g.strokeStyle = '#ffd60a'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(px, py); g.lineTo(lx, Yv(L.V - P.Ak[A.N])); g.stroke();
  g.beginPath(); g.moveTo(px, py); g.lineTo(lx, Yv(L.V)); g.stroke();
  // load line
  g.strokeStyle = '#7db4ff'; g.lineWidth = 3; g.beginPath(); g.moveTo(lx, Yv(top)); g.lineTo(lx, Yv(bot)); g.stroke();
  g.strokeStyle = '#2ee66b'; g.lineWidth = 2; g.beginPath(); g.moveTo(px, py); g.lineTo(lx, py); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(px, py, 3.5, 0, 7); g.fill();
  g.font = '11.5px Figtree, Segoe UI'; g.fillStyle = '#f7f4f0'; g.textAlign = 'center';
  g.textAlign = 'right'; g.fillText(`pole · H = ${(L.H / 1000).toFixed(2)} kN/m`, px - 8, py + 4);
  g.textAlign = 'left'; g.fillText('weight ' + (P.Wall / 1000).toFixed(2) + ' kN/m', lx + 8, Yv((top + bot) / 2));
  g.fillStyle = '#d6cfc8'; g.fillText('force diagram (per 1 m strip): rays = forces in the arch', 10, h - 8);
}
export function drawCapacity(cv, caps, sel, unit = 'kg') {
  const { g, w, h } = fitCanvas(cv, 210); g.clearRect(0, 0, w, h);
  if (!caps.length) return;
  const real = caps.filter(c => !c.foot), max = Math.max(...real.map(c => c.kg), 1), bw = (w - 50) / caps.length, low = Math.min(...real.map(q => q.kg));
  g.font = '10.5px Figtree, Segoe UI'; g.textAlign = 'center';
  caps.forEach((c, i) => {
    const x = 40 + i * bw;
    if (c.foot) { g.fillStyle = '#8f8880'; g.fillText('foot', x + bw / 2, h - 34); g.fillStyle = '#d6cfc8'; g.fillText(c.row, x + bw / 2, h - 14); return; }
    const bh = (h - 56) * c.kg / max, y = h - 28 - bh;
    g.fillStyle = c.row === sel ? '#ffffff' : c.kg === low ? '#ff6b60' : '#8f8880';
    g.fillRect(x + 3, y, bw - 6, bh);
    g.fillStyle = '#f7f4f0'; g.fillText(c.kg >= 100 ? Math.round(c.kg) : c.kg.toFixed(1), x + bw / 2, y - 4);
    g.fillStyle = '#d6cfc8'; g.fillText(c.row, x + bw / 2, h - 14);
  });
  g.textAlign = 'left'; g.fillStyle = '#d6cfc8'; g.fillText(`row where the load is put  ·  bars = largest load (${unit})`, 40, h - 1);
}
