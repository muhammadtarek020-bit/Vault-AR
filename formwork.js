// The cardboard formwork as AR build steps, in the same coordinates as the vault, so both are built from one placement.
// formwork.json is written by tools/make-two-arches.mjs together with the cutting files: millimetres, Rhino axes, z = 0 on top of the base.
import * as THREE from 'three';
import { toV, uncertainty } from './core.js?v=8';

// how much of the vault is built: 1 quarter (A–B half of arches C08 to C05), 2 half (those four arches from foot to foot), 3 three quarters (and the A–B half of C01 to C04), 4 the whole vault
export const SIZES = [null, 'Quarter', 'Half', 'Three quarters', 'Full vault'];
const sizeOf = n => SIZES[n] ? +n : 1;
export let SIZE = sizeOf(globalThis.localStorage?.getItem('vaultAR.size'));
// the quarter has only corner A (and the half and three quarters go on from it), so they are aligned on sharp points of known place: two corners of its base and two printed corners of the floor strip (camera.js, 7 mm lower). Metres, vault axes
const QUARTER_MARKS = {
  'base corner': { at: [-1.18, 0, 0], say: 'Stand at the strip and look at the arch. Touch the RIGHT corner of the cardboard base, next to the strip (corner A side), on top of the cardboard.' },
  'strip right': { at: [-1.555, 0.0925, -0.007], say: 'Now the strip: the black square nearest to you on the RIGHT. Touch its outer right corner, the one nearest to you.' },
  'strip left': { at: [-1.555, 1.0975, -0.007], say: 'Now the black square nearest to you on the LEFT end of the strip. Touch its outer left corner, the one nearest to you.' },
  'far base corner': { at: [-0.08, 0.65, 0], say: 'Last one: the FAR LEFT corner of the cardboard base, on top of the cardboard, away from the strip and from the arch.' },
};

const { 'far base corner': FAR, ...NEAR } = QUARTER_MARKS;
export const marksOf = (data, prompt) => SIZE === 1 ? QUARTER_MARKS : SIZE < 4 ? { ...NEAR, 'far base corner': { ...FAR, say: 'Last one: the FAR LEFT corner of the FIRST piece of the base (the quarter you began with), on top of the cardboard, where it meets the second piece.' } } : Object.fromEntries(Object.keys(prompt).map(k => [k, { at: data.setout[k], say: prompt[k] }]));

const SEE = 'Then touch any white dot to check it.';
// step number = place in this list; 0 = the formwork is not shown
const FULL = [null,
  { name: 'Base', kinds: ['base'], say: `Lay the flat cardboard base on a flat floor. Now align again, on the crosses A, B, C and D drawn on the base, not on the floor. ${SEE}` },
  { name: 'Two arches', kinds: ['arch', 'hold'], say: `Each arch is two cardboard panels, one tile wide from outside to outside, held apart by 7 small holding pieces. For each arch: stand 2 holding pieces on the base, slots up, push the two panels into them, then push the other 5 in from the top edge until they are a little below the edge. Stand one arch on each side of the base, on the drawn lines, and fix the lower holding pieces to the base with tape, so the arch cannot fall over. Put clear tape on the top edges, so the tiles do not stick. ${SEE}` },
  { name: 'Tiles', kinds: [], say: 'The phone stands at the A–B foot first. Lay rows 1 to 6 of every arch, from the foot upwards: C08 and C01 lie on the two cardboard arches, then C07, C02, C06, C03, C05 and C04 are each glued to the side of the arch before. Then move the phone to the C–D foot and choose C–D on it. Lay rows 13 down to 8 of every arch in the same order, and close every arch with its top tile, row 7, last. Glue the lowest tiles to the base as well. Hold each tile until its glue is hard.' },
  { name: 'Take the arches out', kinds: [], say: 'Only when all joints are fully hard and someone qualified agrees. Take off the tape at the base. Two people slide each cardboard arch slowly straight out to its own side, one after the other. If one is stuck, do not pull harder: cut the cardboard low down with a knife, so it comes down by itself. The base stays: the lowest tiles are glued to it.' },
];
const QUARTER = Object.assign([...FULL], { 1: { ...FULL[1], say: 'Quarter test. Lay the cardboard base on a flat floor. Lay the A–B floor strip against its short edge, starting 25 mm from the corner at A. Then align: touch two corners of the base and two corners of the printed squares, as the headset asks. No other crosses are needed.' },
  2: { ...FULL[2], name: 'Cardboard arch', say: `One half arch, for C08. Each of its two panels is a lower and an upper piece: push their teeth together on a flat table and tape the joint. Stand 2 holding pieces on the base, slots up, push the two panels into them on the drawn lines, then push the other 3 in from the top edge. Fix the lower holding pieces to the base, so the arch cannot fall over. Put clear tape on the top edges, so the tiles do not stick. ${SEE}` },
  3: { ...FULL[3], say: 'The phone stands at the A–B foot and never moves. Lay rows 1 to 6 of C08 on the cardboard arch, from the foot upwards. Then C07, C06 and C05, each glued to the side of the arch before and to the base. Hold each tile until its glue is hard. 24 tiles in all.' },
  4: { ...FULL[4], name: 'Quarter finished', say: 'All 24 tiles are laid. Leave the cardboard arch in: half an arch cannot stand without it. Save the results on the laptop.' } });
const GROW = ' Glue nothing new to a part whose glue is still soft.', START = QUARTER[1].say.replace('Quarter test. Lay', 'Lay');
const HALF = Object.assign([...FULL], { 1: { ...FULL[1], say: START + ' The base goes on to the C–D foot with a second piece: put it tight against the first one, in the guideline, and tape the joint.' },
  2: { ...FULL[2], name: 'Cardboard arch', say: `One whole arch, for C08, from the A–B foot to the C–D foot. The A–B half is the quarter you already have. Add the C–D half in the guideline, join it at the top, and fix its lower holding pieces to the base, so it cannot fall over. ${SEE}` },
  3: { ...FULL[3], say: 'The phone stands at the A–B foot first: rows 1 to 6 of C08, C07, C06 and C05. Tiles that are already checked stay checked. Then move the phone and the other floor strip to the C–D foot, choose C–D on the phone, and lay rows 13 down to 8 of the same four arches. Close each arch with its top tile, row 7, last. 52 tiles in all.' + GROW },
  4: { ...FULL[4], name: 'Take the arch out', say: FULL[4].say.replace('slide each cardboard arch slowly straight out to its own side, one after the other', 'slide the cardboard arch slowly straight out to the A–C side') } });
const MOST = Object.assign([...FULL], { 1: { ...FULL[1], say: HALF[1].say + ' A third piece lies beside the first one, at the A–B foot on the B–D side.' },
  2: { ...FULL[2], say: `The whole arch for C08, as for the half, and now also a half arch for C01 on the B–D side, at the A–B foot. Fix all lower holding pieces to the base, so nothing can fall over. ${SEE}` },
  3: { ...FULL[3], say: 'Rows 1 to 6 of every arch from the A–B foot, where the phone stands first: C08 and C01 lie on the cardboard, the others are glued to the side of the arch before. Then the phone at the C–D foot: rows 13 down to 8 of C08, C07, C06 and C05 only, and their top tiles, row 7, last. Tiles that are already checked stay checked. 76 tiles in all.' + GROW },
  4: { ...FULL[4], name: 'Take one arch out', say: FULL[4].say.replace('Two people slide each cardboard arch slowly straight out to its own side, one after the other', 'Only the whole arch at C08 may come out: two people slide it slowly straight out to the A–C side. The half arch at C01 stays in, because half an arch cannot stand without it') } });
export let STEPS = [null, QUARTER, HALF, MOST, FULL][SIZE];
export function setSize(n) { SIZE = sizeOf(n); STEPS = [null, QUARTER, HALF, MOST, FULL][SIZE]; globalThis.localStorage?.setItem('vaultAR.size', SIZE); }
// is this tile built in this size? top: the middle row
const inSize = (t, size, top) => size > 3 || (t.col > 4 ? size > 1 || t.row < top : size > 2 && t.row < top);
export const rowsText = col => inSize({ col, row: 13 }, SIZE, 7) ? '; the top tile, row 7, comes last' : ', rows 1 to 6';
export const TILES = 3, OUT = 4;
export const placing = fw => fw > 0 && fw < TILES;                          // building the formwork: the tiles wait
export const stepTitle = fw => `Step ${fw} of ${TILES - 1}: ${STEPS[fw].name}`;
// arch by arch, from both sides to the middle: C08 and C01 on the two cardboard arches, then C07, C02 ... and C04 closes, each from the feet to the crown.
// One phone watches one foot at a time, so the A–B side of every arch comes first (rows 1 ... 6), then the C–D side (13 ... 8), then the top tiles (7).
// Each tile gets the turn of its arch (lay) and its own turn in the arch (turn); data.laying is every tile in building order, data.order the arches (column numbers)
export function layOrder(data, size = SIZE) {
  const n = data.rows, cols = Math.max(...data.tiles.map(t => t.col)), climb = Array.from({ length: n }, (_, i) => i % 2 ? n - (i >> 1) : 1 + (i >> 1)), top = (n + 1) / 2, part = t => t.row < top ? 0 : t.row > top ? 1 : 2;
  data.order = size < 3 ? [8, 7, 6, 5] : Array.from({ length: cols }, (_, i) => i % 2 ? 1 + (i >> 1) : cols - (i >> 1));
  for (const t of data.tiles) { t.lay = inSize(t, size, top) ? data.order.indexOf(t.col) + 1 : data.order.length + 1; t.turn = climb.indexOf(t.row); }      // what is not built comes after the last arch
  data.laying = data.tiles.filter(t => t.lay <= data.order.length).sort((a, b) => part(a) - part(b) || a.lay - b.lay || a.turn - b.turn); return data.order;
}
export const archName = col => 'Arch C' + String(col).padStart(2, '0');
// what an arch is held by: the arches beside it that are already there
export const heldBy = (order, col) => { const by = order.slice(0, order.indexOf(col)).filter(c => Math.abs(c - col) === 1).map(archName); return by.length ? 'glued to the side of ' + by.join(' and ') : 'on its cardboard arch'; };
// how many of the tiles that are built now have a result: older results of other tiles do not count
export const checkedCount = (data, results, ok) => data.laying.filter(t => results.some(r => r.tile === t.name && (!ok || r.status === 'OK'))).length;
export const nextTile = (data, name, results) => { const done = new Set(results.filter(r => r.status === 'OK').map(r => r.tile)); return data.laying.slice(data.laying.findIndex(t => t.name === name) + 1).find(t => !done.has(t.name))?.name ?? null; };
// one line of work: formwork steps, then the arches (row = column number) in building order, then taking the form out
export function stepOn(fw, row, d, order) {
  const i = order.indexOf(row) + d, to = order[Math.max(0, Math.min(order.length - 1, i))];
  if (!fw) return { fw, row: to };
  if (fw === TILES) return i >= order.length ? { fw: OUT, row } : i < 0 ? { fw: TILES - 1, row } : { fw, row: to };
  if (fw === OUT) return { fw: d < 0 ? TILES : OUT, row };
  return fw + d === TILES ? { fw: TILES, row: order[0] } : { fw: Math.max(1, fw + d), row };
}

// half and three quarters: the quarter as it was cut, and the rest from the whole formwork, cut where the tiles end (the joints are staggered, so a mirrored quarter would not fit)
const cut = (poly, k, left) => poly.flatMap((a, i) => { const b = poly[(i + 1) % poly.length], ia = left ? a[0] <= k : a[0] >= k, ib = left ? b[0] <= k : b[0] >= k; return [...(ia ? [a] : []), ...(ia !== ib ? [[k, a[1] + (k - a[0]) * (b[1] - a[1]) / (b[0] - a[0])]] : [])]; });
export function grow(Q, F, size) {
  const MID = 595, end = y => F.points.find(p => p.at[1] === y && p.id.endsWith('R6/R7')).at[0], k = end(0), k1 = end(1190), b = Q.parts.find(p => p.kind === 'base'), [x0, x1, y1] = [Math.min(...b.poly.map(p => p[0])), Math.max(...b.poly.map(p => p[0])), Math.max(...b.poly.map(p => p[1]))];
  const side = (right, x, left) => F.parts.filter(p => p.kind !== 'base' && p.o[1] > MID === right).flatMap(p => p.kind === 'arch' ? [{ ...p, poly: cut(p.poly, x, left) }] : p.o[0] > x !== left ? [p] : []), base = (a, c, d, e) => ({ ...b, holes: [], poly: [[a, d], [c, d], [c, e], [a, e]] });
  return { ...F, parts: [...Q.parts, base(x1, -x0, 0, y1), ...side(false, k, false), ...size > 2 ? [base(x0, x1, y1, 1190), ...side(true, k1, true)] : []], points: F.points.filter(p => p.at[1] < MID || size > 2 && p.at[0] <= k1) };
}
export async function loadForm(size = SIZE) {
  const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }, [Q, F] = await Promise.all([size < 4 && get('formwork-quarter.json?v=1'), size > 1 && get('formwork.json?v=7')]);
  return size === 1 ? Q : size === 4 ? F : grow(Q, F, size);
}
const stepOf = kind => STEPS.findIndex(s => s?.kinds.includes(kind));
export const pointsOf = (F, fw) => placing(fw) ? F.points.filter(p => stepOf(p.kind) === fw) : [];
export const nearestPoint = (F, fw, p) => pointsOf(F, fw).map(q => ({ q, mm: Math.hypot(p.x * 1000 - q.at[0], p.y * 1000 - q.at[1], p.z * 1000 - q.at[2]) })).sort((a, b) => a.mm - b.mm)[0];
// one touch on one known corner. p: metres, vault coordinates; q: measurement quality (core.js, uncertainty)
export function judge(point, p, s, q) {
  const d = [p.x, p.y, p.z].map((v, i) => +(v * 1000 - point.at[i]).toFixed(1)), mm = +Math.hypot(...d).toFixed(1), u = uncertainty(0, q);
  const say = (v, neg, pos) => Math.abs(v) < 1 ? [] : [(v > 0 ? neg : pos).replace('#', Math.round(Math.abs(v)))];
  const advice = [[d[0], 'move # mm toward the A–B foot', 'move # mm toward the C–D foot'], [d[1], 'move # mm toward the A–C side', 'move # mm toward the B–D side'], [d[2], 'lower it # mm', 'raise it # mm']]
    .sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).flatMap(a => say(...a)).join('; ');
  return { id: point.id, part: point.part, step: stepOf(point.kind), status: mm <= s.okMM ? 'OK' : mm <= s.warnMM ? 'CHECK' : 'FIX', maxMM: mm, dx: d[0], dy: d[1], dz: d[2], uncMM: +u.total.toFixed(1),
    sure: Math.min(Math.abs(mm - s.okMM), Math.abs(mm - s.warnMM)) > u.total, advice, at: [p.x, p.y, p.z], time: new Date().toISOString() };
}
export function progress(F, fw, checks) {
  const pts = pointsOf(F, fw), got = checks.filter(c => pts.some(p => p.id === c.id));
  return { all: pts.length, done: got.length, worst: got.reduce((a, c) => c.maxMM > (a?.maxMM ?? -1) ? c : a, null), bad: got.filter(c => c.status === 'FIX').length };
}
export function progressText(F, fw, checks) {
  const p = progress(F, fw, checks); if (!p.all) return '';
  return `${p.done} of ${p.all} points checked${p.worst ? `, worst ${p.worst.maxMM} mm at ${p.worst.id}` : ''}`;
}
export const formCSV = checks => ['point,part,step,status,off_mm,dx_mm,dy_mm,dz_mm,precision_mm,measured_with,time', ...checks.map(c => [c.id, c.part, STEPS[c.step].name, c.status, c.maxMM, c.dx, c.dy, c.dz, c.uncMM, c.by || 'controller', c.time].join(','))].join('\n') + '\n';

const WOOD = 0xc99a62, NOW = 0xffc061, STATUS = { OK: 0x2ee66b, CHECK: 0xffb020, FIX: 0xff3b30 };
const mm = p => toV(p.map(v => v / 1000));
// rods and label come from the page that draws it. solid: wood for the laptop, else see-through guidelines for AR
export function createForm(F, { rods, label, solid = false }) {
  const group = new THREE.Group(), steps = [];
  const at = (p, u, v, w) => mm([0, 1, 2].map(i => p.o[i] + p.U[i] * u + p.V[i] * v + p.N[i] * w));
  const edges = parts => parts.flatMap(p => [p.poly, ...p.holes].flatMap(ring => ring.flatMap((a, i) => { const b = ring[(i + 1) % ring.length]; return [[at(p, ...a, 0), at(p, ...b, 0)], [at(p, ...a, p.T), at(p, ...b, p.T)], [at(p, ...a, 0), at(p, ...a, p.T)]]; })));
  const lines = (parts, color, opacity) => new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(edges(parts).flat()), new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
  const body = (parts, material) => {
    const pos = [];
    for (const p of parts) {
      const path = r => r.map(q => new THREE.Vector2(...q)), shape = new THREE.Shape(path(p.poly)); shape.holes = p.holes.map(h => new THREE.Path(path(h)));
      const g = new THREE.ExtrudeGeometry(shape, { depth: p.T, bevelEnabled: false }), a = (g.index ? g.toNonIndexed() : g).getAttribute('position');
      for (let i = 0; i < a.count; i++) { const v = at(p, a.getX(i), a.getY(i), a.getZ(i)); pos.push(v.x, v.y, v.z); }
      g.dispose();
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = solid; return m;
  };
  const wood = color => solid ? new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide }) : new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  const build = fw => {                                                      // made the first time a step is shown
    if (steps[fw]) return steps[fw];
    const parts = F.parts.filter(p => STEPS[fw].kinds.includes(p.kind)), now = new THREE.Group(), done = new THREE.Group(), names = new THREE.Group(), pts = pointsOf(F, fw);
    if (parts.length) {
      now.add(body(parts, wood(NOW)), solid || !rods ? lines(parts, 0x3a2a1c, 0.7) : rods(edges(parts), 0.0012, NOW));
      if (solid) done.add(body(parts, wood(WOOD)), lines(parts, 0x3a2a1c, 0.45)); else done.add(rods ? rods(edges(parts), 0.0007, WOOD, 0.6) : lines(parts, WOOD, 0.6));
    }
    if (fw === OUT && SIZE > 1) now.add(lines(F.parts.filter(p => p.kind === 'arch').map(p => ({ ...p, o: [p.o[0], p.o[1] + (p.o[1] < 595 ? -400 : SIZE === 3 ? 0 : 400), p.o[2]] })), NOW, 0.9));      // slid out to their own sides; a half arch stays
    const dots = pts.length ? new THREE.InstancedMesh(new THREE.SphereGeometry(solid ? 0.011 : 0.006, 12, 8), new THREE.MeshBasicMaterial({ depthTest: solid }), pts.length) : null;
    pts.forEach((p, i) => { dots.setMatrixAt(i, new THREE.Matrix4().setPosition(mm(p.at))); dots.setColorAt(i, new THREE.Color(0xffffff)); });
    if (dots) { dots.renderOrder = 29; dots.frustumCulled = false; now.add(dots); }
    if (label) for (const p of pts.filter((p, i) => p.part !== pts[i - 1]?.part)) { const s = label(p.part, '#ffffff', solid ? 0.045 : 0.026); s.position.copy(mm(p.at)).y += 0.035; names.add(s); }
    now.visible = done.visible = names.visible = false; group.add(now, done, names);
    return steps[fw] = { now, done, names, dots, pts };
  };
  let checks = [];
  const paint = st => { if (!st?.dots) return; st.pts.forEach((p, i) => st.dots.setColorAt(i, new THREE.Color(STATUS[checks.find(c => c.id === p.id)?.status] ?? 0xffffff))); st.dots.instanceColor.needsUpdate = true; };
  return {
    group,
    show(fw, names = true) {
      for (let i = 1; i < STEPS.length; i++) {
        const now = fw === i, done = i < TILES && (fw === TILES || (placing(fw) && i < fw) || (fw === OUT && (SIZE === 1 || i === 1))); if (!now && !done && !steps[i]) continue;
        const st = build(i); st.now.visible = now; st.done.visible = done; st.names.visible = now && names; if (now) paint(st);
      }
      group.visible = fw > 0;
    },
    results(list) { checks = list; steps.forEach(paint); },
  };
}
