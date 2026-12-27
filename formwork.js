// The wooden formwork as AR build steps, in the same coordinates as the vault, so both are built from one placement.
// formwork.json is written by tools/make-simple-formwork.mjs together with the cutting files: millimetres, Rhino axes, z = 0 on the floor.
import * as THREE from 'three';
import { toV, uncertainty } from './core.js?v=8';

const SEE = 'Then touch any white dot to check it.';
// step number = place in this list; 0 = the formwork is not shown
export const STEPS = [null,
  { name: 'Foot blocks', kinds: ['pad'], say: `Make 8 foot blocks, 14 mm high, from offcuts: foam board with two pieces of MDF. Tape them to the floor on their coloured places. ${SEE}` },
  { name: 'Arches', kinds: ['arch', 'patch', 'tie', 'plate'], say: `Glue each arch flat on the floor, with a patch over every joint and the long bar between its feet. When the glue is dry, stand the 4 arches on the blocks and hold them until the wide strips are in. ${SEE}` },
  { name: 'Wide strips', kinds: ['wide'], say: `Drop the 4 wide strips into the arches, with a little wood glue in every slot. They stop the frame from swaying. ${SEE}` },
  { name: 'Thin strips', kinds: ['strip'], say: `Drop in the other 23 strips, S1 at the A–B foot to S27 at the C–D foot, with a little glue in every slot. Then put clear tape on all top edges, so the tiles do not stick. ${SEE}` },
  { name: 'Tiles', kinds: [], say: 'The formwork stands. Lay the tiles on it gently, row by row. Do not lean on it.' },
  { name: 'Take the frame out', kinds: ['pad'], say: 'Only when the joints are fully hard, both feet are blocked so they cannot slide outward, and someone qualified agrees: pull out the foot blocks, the frame drops 12 mm, then slide it out sideways.' },
];
export const TILES = 5, OUT = 6;
export const placing = fw => fw > 0 && fw < TILES;                          // building the formwork: the tiles wait
export const stepTitle = fw => `Step ${fw} of ${TILES - 1}: ${STEPS[fw].name}`;
// one line of work: formwork steps, then the tile rows, then taking the frame out
export function stepOn(fw, row, d, rows) {
  if (!fw) return { fw, row: Math.max(1, Math.min(rows, row + d)) };
  if (fw === TILES) return d > 0 ? (row < rows ? { fw, row: row + 1 } : { fw: OUT, row }) : row > 1 ? { fw, row: row - 1 } : { fw: TILES - 1, row };
  if (fw === OUT) return { fw: d < 0 ? TILES : OUT, row };
  return fw + d === TILES ? { fw: TILES, row: 1 } : { fw: Math.max(1, fw + d), row };
}

export async function loadForm(url = 'formwork.json?v=3') {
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
    if (fw === OUT) { const g = new THREE.Group(); g.add(lines(F.parts.filter(p => p.kind !== 'pad'), NOW, 0.9)); g.position.y = -F.drop / 1000; now.add(g); }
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
        const now = fw === i, done = i < TILES && (fw === TILES || (placing(fw) && i < fw) || (fw === OUT && i > 1)); if (!now && !done && !steps[i]) continue;
        const st = build(i); st.now.visible = now; st.done.visible = done; st.names.visible = now && names; if (now) paint(st);
      }
      group.visible = fw > 0;
    },
    results(list) { checks = list; steps.forEach(paint); },
  };
}
