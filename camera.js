// The no-touch check: one phone that stands still reads the printed codes. Pure maths (phone.html uses it, tests/camera.test.mjs checks it).
// The floor codes say where the camera is. A tile is taken to lie in the designed surface (on the form, or held by its neighbours), and one picture shows how far it has slid and turned.
import { square, poseOf, lensOf, inverse, rot, apply, mul, angleOf } from './vision.js?v=3';
const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0), len = a => Math.hypot(...a), unit = a => a.map(x => x / len(a)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const TILE_CODE = 0.08, FAR_MM = 60;                              // printed size of a tile code (m) · further off than this is not lying in its place

// floor strips, vault axes (metres): 8 codes of 150 mm outside each foot, the strip's inner edge against the end of the cardboard base, on the floor
export const BASE = { edge: 1.18, down: 0.007, y0: 0, y1: 1.19, size: 0.15, out: [0.1, 0.3], ys: [0.1675, 0.4525, 0.7375, 1.0225], wide: 0.4, from: 0.025, long: 1.14 };      // both strips fit on one A0 sheet
export function strip(side) {                                             // side 0: A-B, 1: C-D. Codes 200-207 and 208-215
  const s = side ? 1 : -1, codes = new Map(); let id = side ? 208 : 200;
  for (const o of BASE.out) for (const y of BASE.ys) codes.set(id++, square(BASE.size).map(([a, b]) => [s * (BASE.edge + o) + s * b, y + s * a, 0]));      // paper up points to the vault
  return { codes, z: -BASE.down };      // down: the board thickness of the base (tools/make-two-arches.mjs)
}
// the outer face of a tile in its place: middle, two directions along its edges, and out
export function surfaceOf(tile) {
  const c = tile.c.slice(0, 4), o = [0, 1, 2].map(i => c.reduce((s, p) => s + p[i], 0) / 4), a = unit(sub(c[1], c[0])), n = unit(cross(a, sub(c[3], c[0])));
  return { o, a, b: cross(n, a), n, half: [len(sub(c[1], c[0])) / 2, len(sub(c[3], c[0])) / 2], c };
}
// the four corners of a code, met with a known flat surface: how far it slid (x, y), how much it turned, how big it looks and how square it is
export function onSurface(K, cam, f, size, px) {                         // cam: surface axes -> camera
  const eye = inverse(cam), q = px.map(p => { const [u, v] = K.flat(p), d = rot(eye.R, [u, v, 1]), k = dot(sub(f.o, eye.t), f.n) / dot(d, f.n), w = sub(eye.t.map((x, i) => x + k * d[i]), f.o); return [dot(w, f.a), dot(w, f.b)]; });
  const x = q.reduce((s, p) => s + p[0] / 4, 0), y = q.reduce((s, p) => s + p[1] / 4, 0), way = Math.sign(q.reduce((s, p, i) => { const r = q[(i + 1) % 4]; return s + p[0] * r[1] - p[1] * r[0]; }, 0));
  let S = 0, C = 0; q.forEach((p, i) => { const r = q[(i + 1) % 4], t = 4 * Math.atan2(r[1] - p[1], r[0] - p[0]); S += Math.sin(t); C += Math.cos(t); });                // a code may be stuck on in any of the four directions
  const turn = Math.atan2(S, C) / 4, side = q.reduce((s, p, i) => s + Math.hypot(p[0] - q[(i + 1) % 4][0], p[1] - q[(i + 1) % 4][1]) / 4, 0);
  const a0 = Math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0]), a = turn + Math.round((a0 - turn) / (Math.PI / 2)) * Math.PI / 2, h = side / 2, ideal = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([u, v]) => [x + Math.cos(a) * u - Math.sin(a) * v * way, y + Math.sin(a) * u + Math.cos(a) * v * way]);
  return { x, y, turn, scale: side / size, off: Math.max(...q.map((p, i) => Math.hypot(p[0] - ideal[i][0], p[1] - ideal[i][1]))) };
}
// where the tile's corners are now, and the worst of them in mm
export function moved(f, r) {
  const at = p => { const d = sub(p, f.o), u = dot(d, f.a), v = dot(d, f.b), n = dot(d, f.n), x = r.x + Math.cos(r.turn) * u - Math.sin(r.turn) * v, y = r.y + Math.sin(r.turn) * u + Math.cos(r.turn) * v; return f.o.map((o, i) => o + f.a[i] * x + f.b[i] * y + f.n[i] * n); };
  const c = f.c.map(at); return { c, mm: Math.max(...c.map((p, i) => len(sub(p, f.c[i])))) * 1000 };
}
const flat = K => ({ ...K, flat: ([u, v]) => { const a = (u - K.cx) / K.f, b = (v - K.cy) / K.f; let x = a, y = b; for (let i = 0; i < 8; i++) { const q = x * x + y * y, d = 1 + q * (K.k1 + q * K.k2); x = a / d; y = b / d; } return [x, y]; } });

// remembers every code for a few pictures. A code counts once it has not moved for FRAMES pictures; then its corners are averaged
export const FRAMES = 5;
// the lens needs no teaching: a usual phone lens is assumed and the real one is worked out from the floor codes. Pixel limits grow with the sharpness of the picture
export function createWatch({ base, width, height }) {
  const long = Math.max(width, height), still = 1.5 * long / 1920, lens = { f: 0.76 * long, cx: width / 2, cy: height / 2, k1: 0, k2: 0 };
  const seen = new Map(); let cam = null, K = null, held = null, most = 0;
  const mean = l => l[0].map((_, i) => [0, 1].map(k => l.reduce((s, c) => s + c[i][k], 0) / l.length)), far = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));
  return {
    // found: [{ id, px: four corners }] of one picture. only: the one code that was searched for, when the rest of the picture was skipped. keep: the lens found so far stays, so that readings can be compared. Returns what is known: { ready, count, px, K, cam, still: Map id -> averaged corners }
    step(found, only, keep) {
      for (const [id, s] of seen) if (only == null || only === id) s.missed++;
      for (const { id, px } of found) { const s = seen.get(id); if (s && far(mean(s.list), px) < still) { s.list.push(px); if (s.list.length > FRAMES) s.list.shift(); s.missed = 0; } else seen.set(id, { list: [px], missed: 0 }); }
      for (const [id, s] of seen) if (s.missed > 3) seen.delete(id);                                  // covered by a hand, or gone
      const calm = new Map([...seen].filter(([, s]) => s.list.length >= FRAMES).map(([id, s]) => [id, mean(s.list)])), b = [...calm].filter(([id]) => base.codes.has(id)), visible = found.filter(f => base.codes.has(f.id)).length;
      if (held && found.some(f => held.has(f.id)) && found.filter(f => held.has(f.id)).every(f => far(held.get(f.id), f.px) > 2 * still)) { cam = held = null; most = 0; }         // every floor code jumped: the phone was moved
      if (b.length >= 4 && only == null) {
        const pts = b.flatMap(([id]) => base.codes.get(id)), px = b.flatMap(([, c]) => c);
        if (!K || !keep && b.length > most) { const l = lensOf([{ pts, px }], width, height, lens); if (l && l.px < 4 * long / 1920) { K = flat(l.K); most = b.length; } }
        // where the phone is, again in every picture: a tripod settles and a phone focuses again, and that must not look like a tile that moves
        const both = K ? poseOf(K, pts, px) : [], turned = p => angleOf(mul(inverse(cam).R, p.R)), p = cam ? both.sort((m, n) => turned(m) - turned(n))[0] : both[0];
        if (p && p.px < 4 * long / 1920) { cam = { R: p.R, t: apply(p, [0, 0, -(base.z || 0)]), px: p.px }; held = new Map(b); }
      }
      return { ready: !!cam, count: visible, px: cam?.px, K, cam, still: calm };
    },
    reset() { seen.clear(); cam = K = held = null; most = 0; },
  };
}
// one tile: null while it moves. With px (its corners in the latest picture) it is read while it moves: a little less exact
export function readTile(w, id, f, size = TILE_CODE, px = w.still.get(id)) {
  if (!w.cam || !px) return null; const eye = inverse(w.cam).t; if (dot(unit(sub(eye, f.o)), f.n) < 0.25) return { state: 'side' };      // seen too much from the side
  const r = onSurface(w.K, w.cam, f, size, px), m = moved(f, r); if (Math.abs(r.scale - 1) > 0.04) return { state: 'lifted', ...r };      // looks too big or too small: not in the surface
  return m.mm > FAR_MM ? { state: 'far', ...r, ...m } : { state: 'ok', ...r, ...m };
}
