// Catalan Vault AR – seeing printed codes with the headset's camera. Pure maths, no page: where a code is in the room, to the millimetre.
// Camera axes: x right, y down, z forward. Code axes: x right, y down on the paper, z into the paper. Head axes (WebXR): x right, y up, z back.
// A pose is { R: 9 numbers (rows), t: [x, y, z] } in metres and maps a point of the thing into the room (or into the camera).
export const mul = (A, B) => [0, 1, 2].flatMap(i => [0, 1, 2].map(j => A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]));
export const rot = (R, p) => [R[0] * p[0] + R[1] * p[1] + R[2] * p[2], R[3] * p[0] + R[4] * p[1] + R[5] * p[2], R[6] * p[0] + R[7] * p[1] + R[8] * p[2]];
const T = R => [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = v => Math.hypot(...v), unit = v => v.map(x => x / len(v));
export const apply = (P, p) => rot(P.R, p).map((x, i) => x + P.t[i]);
export const join = (A, B) => ({ R: mul(A.R, B.R), t: apply(A, B.t) });
export const inverse = P => { const R = T(P.R); return { R, t: rot(R, P.t).map(x => -x) }; };
export const turnBy = w => { const a = len(w); if (a < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1]; const [x, y, z] = w.map(v => v / a), c = Math.cos(a), s = Math.sin(a), d = 1 - c; return [c + x * x * d, x * y * d - z * s, x * z * d + y * s, y * x * d + z * s, c + y * y * d, y * z * d - x * s, z * x * d - y * s, z * y * d + x * s, c + z * z * d]; };
export const angleOf = R => Math.acos(Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2))) * 180 / Math.PI;
export const fromQuaternion = (q, p) => { const { x, y, z, w } = q; return { R: [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], t: [p.x, p.y, p.z] }; };
const nudge = (P, v, o) => ({ R: mul(P.R, turnBy([v[o], v[o + 1], v[o + 2]])), t: [P.t[0] + v[o + 3], P.t[1] + v[o + 4], P.t[2] + v[o + 5]] });

function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-14) return null; [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
// least squares (Levenberg–Marquardt): f(x) gives the misses in pixels; a miss far larger than the others counts less (Huber)
function fit(f, n, step, soft = 2, rounds = 60) {
  let x = Array(n).fill(0), r = f(x), L = 1e-3; const w = v => Math.abs(v) <= soft ? 1 : soft / Math.abs(v), cost = r => r.reduce((s, v) => s + (Math.abs(v) <= soft ? v * v : soft * (2 * Math.abs(v) - soft)), 0); let c = cost(r);
  for (let it = 0; it < rounds; it++) {
    const J = step.map((h, j) => { const y = x.slice(); y[j] += h; const q = f(y); return q.map((v, i) => (v - r[i]) / h); }), W = r.map(w);
    const A = J.map(a => J.map(b => { let s = 0; for (let i = 0; i < r.length; i++) s += a[i] * b[i] * W[i]; return s; })), g = J.map(a => { let s = 0; for (let i = 0; i < r.length; i++) s -= a[i] * r[i] * W[i]; return s; });
    let better = false;
    for (let k = 0; k < 8 && !better; k++) {
      const d = solve(A.map((a, i) => a.map((v, j) => i === j ? v * (1 + L) + 1e-12 : v)), g); if (!d) { L *= 10; continue; }
      const y = x.map((v, i) => v + d[i]), q = f(y), e = cost(q); if (e < c) { better = c - e > 1e-9 * c; x = y; r = q; c = e; L = Math.max(1e-9, L / 5); if (!better) return { x, r }; } else L *= 6;
    }
    if (!better) break;
  }
  return { x, r };
}
const rms = r => Math.sqrt(r.reduce((s, v) => s + v * v, 0) / (r.length / 2));      // per corner, pixels

// lens: { f, cx, cy, k1, k2 }
export const project = (K, p) => { const x = p[0] / p[2], y = p[1] / p[2], q = x * x + y * y, d = 1 + q * (K.k1 + q * K.k2); return [K.f * x * d + K.cx, K.f * y * d + K.cy]; };
const flat = (K, [u, v]) => { const a = (u - K.cx) / K.f, b = (v - K.cy) / K.f; let x = a, y = b; for (let i = 0; i < 8; i++) { const q = x * x + y * y, d = 1 + q * (K.k1 + q * K.k2); x = a / d; y = b / d; } return [x, y]; };
const miss = (K, P, pts, px) => pts.flatMap((p, i) => { const c = apply(P, p); if (c[2] < 0.02) return [1e3, 1e3]; const q = project(K, c); return [q[0] - px[i][0], q[1] - px[i][1]]; });

// corners of a code of the given size, in the order the reader gives them
export const square = (s, x = 0, y = 0) => [[x - s / 2, y - s / 2, 0], [x + s / 2, y - s / 2, 0], [x + s / 2, y + s / 2, 0], [x - s / 2, y + s / 2, 0]];
// pose of flat points in front of the camera. A small flat code seen from far can be read two ways (tilted left or right): both are returned, best first
export function poseOf(K, pts, px) {
  const A = [], b = []; px.map(p => flat(K, p)).forEach(([u, v], i) => { const [x, y] = pts[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(u, v); });
  const h = solve(A[0].map((_, i) => A[0].map((_, j) => A.reduce((s, r) => s + r[i] * r[j], 0))), A[0].map((_, i) => A.reduce((s, r, k) => s + r[i] * b[k], 0))); if (!h) return [];
  const a = [h[0], h[3], h[6]], c = [h[1], h[4], h[7]], s = 2 / (len(a) + len(c)), r1 = unit(a), r3 = unit(cross(r1, c)), r2 = cross(r3, r1), t = [h[2] * s, h[5] * s, s], first = { R: T([...r1, ...r2, ...r3]), t };
  const go = P => { const o = fit(v => miss(K, nudge(P, v, 0), pts, px), 6, [1e-5, 1e-5, 1e-5, 1e-6, 1e-6, 1e-6], 1e9, 30); return { ...nudge(P, o.x, 0), px: rms(o.r) }; };
  const one = go(first), view = unit(one.t), n = [one.R[2], one.R[5], one.R[8]], ax = cross(n, view), ang = Math.asin(Math.min(1, len(ax))), two = len(ax) > 1e-3 ? go({ R: mul(turnBy(unit(ax).map(x => x * 2 * ang)), one.R), t: one.t }) : one;
  return [one, two].sort((x, y) => x.px - y.px);
}
// pose in the room of points seen in several pictures. looks: [{ head: pose of the head, px }]; like: the orientation expected (picks between the two readings)
export function placeOf(cam, pts, looks, like) {
  const both = poseOf(cam.K, pts, looks[0].px).map(p => join(join(looks[0].head, cam.eye), p)); if (!both.length) return null;
  const start = like ? both.sort((a, b) => angleOf(mul(T(like.R), a.R)) - angleOf(mul(T(like.R), b.R)))[0] : both[0], eyes = looks.map(l => inverse(join(l.head, cam.eye)));
  const o = fit(v => { const P = nudge(start, v, 0); return looks.flatMap((l, i) => miss(cam.K, join(eyes[i], P), pts, l.px)); }, 6, [1e-5, 1e-5, 1e-5, 1e-6, 1e-6, 1e-6]); return { ...nudge(start, o.x, 0), px: rms(o.r) };
}
// one-time setup: from looks at the same printed sheet, find the lens and where the camera sits in the headset
export function setUp(looks, width, height) {
  let best = null;
  for (const f of [0.55, 0.68, 0.85]) {
    const K = { f: f * width, cx: width / 2, cy: height / 2, k1: 0, k2: 0 }, eye = { R: [1, 0, 0, 0, -1, 0, 0, 0, -1], t: [-0.03, -0.02, -0.06] };
    const l = looks[0], p = poseOf(K, l.pts, l.px)[0]; if (!p) continue; const sheet = join(join(l.head, eye), p), heads = looks.map(l => inverse(l.head));
    const unpack = v => ({ K: { f: K.f + v[0], cx: K.cx + v[1], cy: K.cy + v[2], k1: v[3], k2: v[4] }, eye: nudge(eye, v, 5), sheet: nudge(sheet, v, 11) });
    const o = fit(v => { const u = unpack(v), back = inverse(u.eye); return looks.flatMap((l, i) => miss(u.K, join(back, join(heads[i], u.sheet)), l.pts, l.px)); }, 17, [0.01, 0.01, 0.01, 1e-5, 1e-5, ...Array(2).fill([1e-5, 1e-5, 1e-5, 1e-6, 1e-6, 1e-6]).flat()]);
    const r = { ...unpack(o.x), px: rms(o.r), width, height }; if (!best || r.px < best.px) best = r;
  }
  return best;
}
// the lens of a camera that does not know where it is (a phone): from looks at the same flat sheet. With `from` (a usual lens), one look is enough: the numbers are fitted, but held near that lens
export function lensOf(looks, width, height, from) {
  let best = null; const n = 5, long = Math.max(width, height);
  for (const f of from ? [from.f] : [0.65, 0.8, 1]) {
    const K = from || { f: f * long, cx: width / 2, cy: height / 2, k1: 0, k2: 0 }, at = looks.map(l => poseOf(K, l.pts, l.px)[0]); if (at.some(p => !p)) continue;
    const lens = v => ({ f: K.f + v[0], cx: K.cx + v[1], cy: K.cy + v[2], k1: K.k1 + v[3], k2: K.k2 + v[4] }), usual = from ? [0.06 * long, 0.006 * long, 0.006 * long, 0.06, 0.06] : [];      // how far lenses differ from the usual one
    const o = fit(v => { const k = lens(v); return looks.flatMap((l, i) => miss(k, nudge(at[i], v, n + 6 * i), l.pts, l.px)).concat(usual.map((s, i) => v[i] / s * long / 2800)); }, n + 6 * looks.length, [0.01, 0.01, 0.01, 1e-5, 1e-5].concat(looks.flatMap(() => [1e-5, 1e-5, 1e-5, 1e-6, 1e-6, 1e-6])));
    const r = { K: lens(o.x), px: rms(o.r), at: looks.map((_, i) => nudge(at[i], o.x, n + 6 * i)) }; if (!best || r.px < best.px) best = r;
  }
  return best;
}
// one code read alone, as a tile sticker would be, while the other codes of the sheet say where the camera is, as fixed codes on the base would. looks: [{ codes: [{ c, px }] }]; returns its place on the sheet
export function readAlone(K, c, looks, scale = 1) {
  const size = SHEET.size * scale, spot = c => square(size, c.x * scale, c.y * scale), real = { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [c.x * scale, c.y * scale, 0] };
  const seen = looks.map(l => { const rest = l.codes.filter(k => k.c !== c), p = poseOf(K, rest.flatMap(k => spot(k.c)), rest.flatMap(k => k.px))[0]; return p && { head: inverse(p), px: l.codes.find(k => k.c === c).px }; }); if (seen.some(x => !x)) return null;
  const got = placeOf({ K, eye: { R: real.R, t: [0, 0, 0] } }, square(size), seen, real); return got && { mm: tileError(real, got), deg: angleOf(got.R) };
}
// the reader finds corners to the nearest pixel. This fits a line to each edge of the code and crosses them: about a tenth of a pixel
export function sharpen(corners, img) {
  const { width: w, height: h, data: d } = img, at = (x, y) => { const i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) return null; const a = x - i, b = y - j, g = k => d[k * 4] * 0.299 + d[k * 4 + 1] * 0.587 + d[k * 4 + 2] * 0.114, o = j * w + i; return (g(o) * (1 - a) + g(o + 1) * a) * (1 - b) + (g(o + w) * (1 - a) + g(o + w + 1) * a) * b; };
  let c = corners.map(p => [p.x ?? p[0], p.y ?? p[1]]);
  for (let pass = 0; pass < 2; pass++) {
    const lines = c.map((p, i) => {
      const q = c[(i + 1) % 4], L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L, nx = uy, ny = -ux, R = Math.max(2, Math.min(5, L / 16)), n = Math.max(12, Math.min(60, Math.round(L / 2))), hit = [];   // n points out of the code
      for (let k = 0; k < n; k++) {
        const s = L * (0.06 + 0.88 * k / (n - 1)), x = p[0] + ux * s, y = p[1] + uy * s; let sum = 0, pos = 0, low = null;
        for (let e = -R; e <= R; e += 0.5) { const v = at(x + nx * e, y + ny * e); if (v == null) return null; if (low != null) { const g = Math.max(0, v - low); sum += g; pos += g * (e - 0.25); } low = v; }      // black inside, white outside
        if (sum > 20) hit.push([x + nx * pos / sum, y + ny * pos / sum]);
      }
      let use = hit; for (let r = 0, l; r < 3; r++) { if (use.length < 6) return null; const mx = use.reduce((s, a) => s + a[0], 0) / use.length, my = use.reduce((s, a) => s + a[1], 0) / use.length; let xx = 0, xy = 0, yy = 0; for (const [a, b] of use) { xx += (a - mx) ** 2; xy += (a - mx) * (b - my); yy += (b - my) ** 2; } const t = 0.5 * Math.atan2(2 * xy, xx - yy); l = [mx, my, Math.cos(t), Math.sin(t)]; if (r === 2) return l; use = use.filter(([a, b]) => Math.abs((a - mx) * l[3] - (b - my) * l[2]) < (r ? 0.5 : 1.2)); }
    });
    if (lines.some(l => !l)) return null;
    const next = c.map((p, i) => { const a = lines[(i + 3) % 4], b = lines[i], D = a[2] * b[3] - a[3] * b[2], t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / D; return [a[0] + a[2] * t, a[1] + a[3] * t]; });
    if (next.some((p, i) => !(Math.hypot(p[0] - c[i][0], p[1] - c[i][1]) < 6))) return null; c = next;
  }
  return c;
}
// how far a tile (half sizes in metres) would seem moved if its code is read as `got` instead of `real`: the worst corner, mm
export const tileError = (real, got, a = 0.14, b = 0.07) => Math.max(...[[-a, -b, 0], [a, -b, 0], [a, b, 0], [-a, b, 0]].map(p => len(apply(real, p).map((x, i) => x - apply(got, p)[i])))) * 1000;
// the test sheet: 6 codes of 80 mm on A4, position of their centres from the middle of the sheet (m)
export const SHEET = { size: 0.08, dictionary: 'ARUCO_MIP_36h12', codes: [240, 241, 242, 243, 244, 245].map((id, i) => ({ id, x: i % 2 ? 0.045 : -0.045, y: (Math.floor(i / 2) - 1) * 0.09 })) };
