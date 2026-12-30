// The cardboard formwork as AR build steps, in the same coordinates as the vault, so both are built from one placement.
// formwork.json is written by tools/make-two-arches.mjs together with the cutting files: millimetres, Rhino axes, z = 0 on top of the base.
import * as THREE from 'three';
import { toV, uncertainty } from './core.js?v=8';

// the test piece first: only the A–B half of arches C08 to C05, rows 1 to 6, on one cardboard arch (tools/make-quarter.mjs). false: the whole vault
export const QUARTER = true;
// the quarter has only corner A, so it is aligned on sharp points of known place: two corners of its base and two printed corners of the floor strip (camera.js, 7 mm lower). Metres, vault axes
export const QUARTER_MARKS = {
  'base corner': { at: [-1.18, 0, 0], say: 'Stand at the strip and look at the arch. Touch the RIGHT corner of the cardboard base, next to the strip (corner A side), on top of the cardboard.' },
  'strip right': { at: [-1.555, 0.0925, -0.007], say: 'Now the strip: the black square nearest to you on the RIGHT. Touch its outer right corner, the one nearest to you.' },
  'strip left': { at: [-1.555, 1.0975, -0.007], say: 'Now the black square nearest to you on the LEFT end of the strip. Touch its outer left corner, the one nearest to you.' },
  'far base corner': { at: [-0.08, 0.65, 0], say: 'Last one: the FAR LEFT corner of the cardboard base, on top of the cardboard, away from the strip and from the arch.' },
};

const SEE = 'Then touch any white dot to check it.';
// step number = place in this list; 0 = the formwork is not shown
export const STEPS = [null,
  { name: 'Base', kinds: ['base'], say: `Lay the flat cardboard base on a flat floor. Now align again, on the crosses A, B, C and D drawn on the base, not on the floor. ${SEE}` },
  { name: 'Two arches', kinds: ['arch', 'hold'], say: `Each arch is two cardboard panels, one tile wide from outside to outside, held apart by 7 small holding pieces. For each arch: stand 2 holding pieces on the base, slots up, push the two panels into them, then push the other 5 in from the top edge until they are a little below the edge. Stand one arch on each side of the base, on the drawn lines, and fix the lower holding pieces to the base with tape, so the arch cannot fall over. Put clear tape on the top edges, so the tiles do not stick. ${SEE}` },
  { name: 'Tiles', kinds: [], say: 'The phone stands at the A–B foot first. Lay rows 1 to 6 of every arch, from the foot upwards: C08 and C01 lie on the two cardboard arches, then C07, C02, C06, C03, C05 and C04 are each glued to the side of the arch before. Then move the phone to the C–D foot and choose C–D on it. Lay rows 13 down to 8 of every arch in the same order, and close every arch with its top tile, row 7, last. Glue the lowest tiles to the base as well. Hold each tile until its glue is hard.' },
  { name: 'Take the arches out', kinds: [], say: 'Only when all joints are fully hard and someone qualified agrees. Take off the tape at the base. Two people slide each cardboard arch slowly straight out to its own side, one after the other. If one is stuck, do not pull harder: cut the cardboard low down with a knife, so it comes down by itself. The base stays: the lowest tiles are glued to it.' },
];
if (QUARTER) Object.assign(STEPS, { 1: { ...STEPS[1], say: 'Quarter test. Lay the cardboard base on a flat floor. Lay the A–B floor strip against its short edge, starting 25 mm from the corner at A. Then align: touch two corners of the base and two corners of the printed squares, as the headset asks. No other crosses are needed.' },
  2: { ...STEPS[2], name: 'Cardboard arch', say: `One half arch, for C08. Each of its two panels is a lower and an upper piece: push their teeth together on a flat table and tape the joint. Stand 2 holding pieces on the base, slots up, push the two panels into them on the drawn lines, then push the other 3 in from the top edge. Fix the lower holding pieces to the base, so the arch cannot fall over. Put clear tape on the top edges, so the tiles do not stick. ${SEE}` },
  3: { ...STEPS[3], say: 'The phone stands at the A–B foot and never moves. Lay rows 1 to 6 of C08 on the cardboard arch, from the foot upwards. Then C07, C06 and C05, each glued to the side of the arch before and to the base. Hold each tile until its glue is hard. 24 tiles in all.' },
  4: { ...STEPS[4], name: 'Quarter finished', say: 'All 24 tiles are laid. Leave the cardboard arch in: half an arch cannot stand without it. Save the results on the laptop.' } });
export const TILES = 3, OUT = 4;
export const placing = fw => fw > 0 && fw < TILES;                          // building the formwork: the tiles wait
export const stepTitle = fw => `Step ${fw} of ${TILES - 1}: ${STEPS[fw].name}`;
// arch by arch, from both sides to the middle: C08 and C01 on the two cardboard arches, then C07, C02 ... and C04 closes, each from the feet to the crown.
// One phone watches one foot at a time, so the A–B side of every arch comes first (rows 1 ... 6), then the C–D side (13 ... 8), then the top tiles (7).
// Each tile gets the turn of its arch (lay) and its own turn in the arch (turn); data.laying is every tile in building order, data.order the arches (column numbers)
export function layOrder(data, quarter = QUARTER) {
  const n = data.rows, cols = Math.max(...data.tiles.map(t => t.col)), climb = Array.from({ length: n }, (_, i) => i % 2 ? n - (i >> 1) : 1 + (i >> 1)); data.order = Array.from({ length: cols }, (_, i) => i % 2 ? 1 + (i >> 1) : cols - (i >> 1)); if (quarter) data.order = [8, 7, 6, 5]; for (const t of data.tiles) { t.lay = data.order.indexOf(t.col) + 1; t.turn = climb.indexOf(t.row); }
  const top = (n + 1) / 2, part = t => t.row < top ? 0 : t.row > top ? 1 : 2; data.laying = data.tiles.filter(t => !quarter || t.lay && t.row < top).sort((a, b) => part(a) - part(b) || a.lay - b.lay || a.turn - b.turn); if (quarter) for (const t of data.tiles) if (!data.laying.includes(t)) t.lay = data.order.length + 1; return data.order;      // the rest of the vault comes after the last arch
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

export async function loadForm(url = QUARTER ? 'formwork-quarter.json?v=1' : 'formwork.json?v=7') {
  const r = await fetch(url); if (!r.ok) throw new Error('formwork.json ' + r.status);
  return r.json();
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
    if (fw === OUT && !QUARTER) now.add(lines(F.parts.filter(p => p.kind === 'arch').map(p => ({ ...p, o: [p.o[0], p.o[1] + (p.o[1] < 595 ? -400 : 400), p.o[2]] })), NOW, 0.9));      // slid out to their own sides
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
        const now = fw === i, done = i < TILES && (fw === TILES || (placing(fw) && i < fw) || (fw === OUT && (QUARTER || i === 1))); if (!now && !done && !steps[i]) continue;
        const st = build(i); st.now.visible = now; st.done.visible = done; st.names.visible = now && names; if (now) paint(st);
      }
      group.visible = fw > 0;
    },
    results(list) { checks = list; steps.forEach(paint); },
  };
}
