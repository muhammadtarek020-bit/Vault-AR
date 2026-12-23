// Where do the mistakes come from? Each tile's height mistake (mm above or below the design, at its middle) is split in two:
// shared = the average of the tiles touching it, own = what is left. No building order is assumed, so it works for the scan and for the AR checks alike.
import { curve, ofCheck } from './compare.js?v=1';
const mean = l => l.reduce((s, v) => s + v, 0) / l.length, size = l => l.length ? mean(l.map(Math.abs)) : null, middle = c => mean(c.slice(0, 4));
export const PARTS = ['all', 'shared', 'own'], MIN = 12;                                      // MIN: fewer tiles with neighbours than this say nothing yet
export const handValues = hand => new Map(Object.entries(hand.tiles).filter(([, c]) => c[4] >= 50).map(([n, c]) => [n, middle(c)]));
export const arValues = results => new Map(results.map(r => [r.tile, middle(ofCheck(r).corners)]));

export function touching(data) {
  const C = curve(data.profile), T = data.tiles.map(t => { const s = t.c.slice(4).map(p => C.s(p[0])); return { n: t.name, row: t.row, col: t.col, a: Math.min(...s), b: Math.max(...s) }; });
  return new Map(T.map(t => [t.n, T.filter(q => q.col === t.col ? Math.abs(q.row - t.row) === 1 : Math.abs(q.col - t.col) === 1 && Math.min(t.b, q.b) - Math.max(t.a, q.a) > 0.02).map(q => q.n)]));
}
// luck: how often the same mistakes, dealt out to the tiles at random, leave as little as the real vault does
export function explain(near, V, deals = 1000) {
  const names = [...V.keys()], at = new Map(names.map((n, i) => [n, i])), m = [...V.values()], use = names.map((n, i) => [i, near.get(n).filter(q => at.has(q)).map(q => at.get(q))]).filter(([, l]) => l.length > 1);
  const shared = (v, l) => { let s = 0; for (const j of l) s += v[j]; return s / l.length; }, left = v => { let s = 0; for (const [i, l] of use) s += Math.abs(v[i] - shared(v, l)); return s / use.length; };
  const tiles = new Map(use.map(([i, l]) => { const s = shared(m, l); return [names[i], { all: m[i], shared: s, own: m[i] - s, by: l.map(j => names[j]) }]; })), R = [...tiles.values()], n = R.length; if (!n) return { tiles, n };
  const own = left(m); let seed = 1, as = 0, low = Infinity; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  if (n >= MIN) for (let k = 0; k < deals; k++) { const v = [...m]; for (let i = v.length - 1; i; i--) { const j = Math.floor(rnd() * (i + 1)); [v[i], v[j]] = [v[j], v[i]]; } const o = left(v); low = Math.min(low, o); if (o <= own + 1e-9) as++; }
  const all = size(R.map(r => r.all)), luck = (as + 1) / (deals + 1);
  return { tiles, n, all, own, luck, low, deals, same: R.filter(r => r.all * r.shared > 0).length, kind: n < MIN ? 'few' : own < all * 0.6 ? luck > 0.05 ? 'together' : 'groups' : luck > 0.05 ? 'single' : 'both' };
}

// ---------- the vault: every tile moved in or out by the chosen part, a wave of rows carries the change across ----------
export function createWhy(THREE, data, heatColor, { times = 5, calm = false } = {}) {
  const near = touching(data), T = data.tiles, n = T.length, P = new Float32Array(n * 24), out = new Float32Array(n * 3), now = new Float32Array(n), from = new Float32Array(n), to = new Float32Array(n), known = new Uint8Array(n), index = [], none = new THREE.Color(0x8f8880), col = new THREE.Color(), group = new THREE.Group(), at = new Map(T.map((t, i) => [t.name, i]));
  T.forEach((t, i) => {
    const mid = l => [0, 1, 2].map(k => mean(l.map(p => p[k]))), a = mid(t.c.slice(4)), b = mid(t.c.slice(0, 4)), d = b.map((v, k) => v - a[k]), L = Math.hypot(...d); out.set([d[0] / L, d[2] / L, -d[1] / L], i * 3);
    t.c.forEach((p, k) => P.set([p[0], p[2], -p[1]], i * 24 + k * 3)); const q = (a, b, c, d) => index.push(...[a, b, c, a, c, d].map(k => k + i * 8)); q(0, 1, 2, 3); q(4, 7, 6, 5); for (let k = 0; k < 4; k++) q(k, k + 4, (k + 1) % 4 + 4, (k + 1) % 4);
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P.slice(), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 24), 3)); geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, side: THREE.DoubleSide })); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh);
  const web = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false })); web.renderOrder = 5; web.frustumCulled = false; group.add(web);
  const corner = (i, k) => new THREE.Vector3().fromArray(geo.attributes.position.array, i * 24 + k * 3), top = i => corner(i, 0).add(corner(i, 2)).multiplyScalar(0.5);
  let start = 0, s = null, picked = null, by = [], moving = false; const LONG = 700, STEP = 70, ROWS = Math.max(...T.map(t => t.row));
  const draw = () => {
    const p = geo.attributes.position, c = geo.attributes.color;
    for (let i = 0; i < n; i++) { col.copy(known[i] ? heatColor(now[i], s) : none); for (let k = 0; k < 8; k++) for (let a = 0; a < 3; a++) { const j = i * 24 + k * 3 + a; p.array[j] = P[j] + out[i * 3 + a] * now[i] * times / 1000; c.array[j] = col.toArray()[a]; } }
    p.needsUpdate = c.needsUpdate = true; const i = at.get(picked), pts = []; if (i != null) { for (let k = 0; k < 4; k++) pts.push(corner(i, k), corner(i, (k + 1) % 4)); for (const q of by) pts.push(top(i), top(at.get(q))); } web.geometry.dispose(); web.geometry = new THREE.BufferGeometry().setFromPoints(pts);
  };
  return { group, near, times, get moving() { return moving; }, value: name => known[at.get(name)] ? now[at.get(name)] : null,
    show(values, settings, name, beside = []) {                                                // values: tile -> mm, tiles left out turn grey and lie on the design
      s = settings; picked = name; by = beside; let change = false; T.forEach((t, i) => { const v = values.get(t.name); known[i] = v == null ? 0 : 1; if (to[i] !== (v ?? 0)) change = true; });
      if (change) { from.set(now); T.forEach((t, i) => { to[i] = values.get(t.name) ?? 0; }); if (calm) now.set(to); else { start = performance.now(); moving = true; } } draw();
    },
    tick(time = performance.now()) { if (!moving) return false; const past = time - start; T.forEach((t, i) => { const f = Math.max(0, Math.min(1, (past - (t.row - 1) * STEP) / LONG)); now[i] = from[i] + (to[i] - from[i]) * f * f * (3 - 2 * f); }); moving = past < LONG + (ROWS - 1) * STEP; draw(); return true; } };
}

// ---------- the graph: the vault read from one foot to the other, one line for each strip of tiles ----------
export function drawWaves(cv, data, value, max, s, heatRGB, selected) {
  const dpr = devicePixelRatio || 1, w = cv.clientWidth || 400, h = 232, x0 = 44, x1 = w - 18, y0 = 30, y1 = h - 34, rows = Math.max(...data.tiles.map(t => t.row)), X = r => x0 + (x1 - x0) * (r - 1) / (rows - 1), Y = v => (y0 + y1) / 2 - (y1 - y0) / 2 * v / max, hits = [], strip = data.tiles.find(t => t.name === selected)?.col;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = h + 'px'; const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = 'rgba(111,220,151,.10)'; g.fillRect(x0, Y(s.okMM), x1 - x0, Y(-s.okMM) - Y(s.okMM)); g.fillStyle = '#d6cfc8'; g.font = '12px Geist, Segoe UI'; g.textAlign = 'right'; g.textBaseline = 'middle';
  for (const v of [max, 0, -max]) { g.fillText(v > 0 ? '+' + v : v, x0 - 10, Y(v)); g.strokeStyle = `rgba(255,255,255,${v ? 0.08 : 0.35})`; g.beginPath(); g.moveTo(x0, Math.round(Y(v)) + 0.5); g.lineTo(x1, Math.round(Y(v)) + 0.5); g.stroke(); }
  g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillText('mm above the design (+) or below (−)', x0, 16); for (let r = 1; r <= rows; r += 3) { g.textAlign = r === 1 ? 'left' : r === rows ? 'right' : 'center'; g.fillText(`Row ${r}`, X(r), h - 10); }
  const cols = [...new Set(data.tiles.map(t => t.col))].sort((a, b) => (a === strip) - (b === strip) || a - b); g.lineJoin = 'round';
  for (const c of cols) {
    let pen = false; g.strokeStyle = c === strip ? '#fff' : `rgba(247,244,240,${strip ? 0.2 : 0.42})`; g.lineWidth = c === strip ? 2 : 1.25; g.beginPath();
    const line = data.tiles.filter(t => t.col === c).sort((a, b) => a.row - b.row).map(t => [t, value(t.name)]); for (const [t, v] of line) { if (v == null) { pen = false; continue; } g[pen ? 'lineTo' : 'moveTo'](X(t.row), Y(v)); pen = true; } g.stroke();
    for (const [t, v] of line) if (v != null) { const x = X(t.row), y = Y(v), on = t.name === selected; g.fillStyle = `rgb(${heatRGB(v, s).map(Math.round)})`; g.globalAlpha = strip && c !== strip ? 0.45 : 1; g.beginPath(); g.arc(x, y, on ? 5 : 3.5, 0, 7); g.fill(); g.globalAlpha = 1; if (on) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 7, 0, 7); g.stroke(); } hits.push({ n: t.name, x, y }); }
  }
  return hits;
}
