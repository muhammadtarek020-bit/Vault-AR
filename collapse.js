// Catalan Vault AR – how the vault falls, calculated in real seconds and metres. Nothing here is drawn by hand:
// 1. Fold: the vault is 3 stiff pieces on the 4 hinges that analysis.js found. Their own weight and the loads set them in motion (equation of motion, step by step).
// 2. Let go: hinges can push but not pull. As soon as one would have to pull, or slides, or a piece meets the floor, the pieces are free.
// 3. Fall: every tile and load is a solid body with its real size and weight (Rapier physics engine). A piece cracks at the joint where an impact bends it most, if the mortar cannot hold that.
export const ASSUMED = { friction: 0.6, bounce: 0.1, over: 1.01 };      // dry friction of fired clay and concrete, dull impact, load 1 % above the limit
const g = 9.81, STEP = 1 / 480, KEEP = 4, { friction: MU, bounce: BOUNCE } = ASSUMED;
const add = (a, b, f = 1) => [a[0] + b[0] * f, a[1] + b[1] * f, a[2] + b[2] * f], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], arr = v => [v.x, v.y, v.z], vec = a => ({ x: a[0], y: a[1], z: a[2] });
const turn = (q, v) => { const u = [q.x, q.y, q.z], t = cross(u, v).map(x => 2 * x); return add(add(v, t, q.w), cross(u, t)); };

// the fold alone. pieces: 3 × { m, c: [x, z], I } in the plane of the arch. Returns every moment until the hinges let go
export function foldOver(mech, pieces, joints, tangents, blocked = () => false, longest = 12) {
  const at = a => { const p = mech.at(a); return p && { p, q: pieces.map((b, i) => { const m = p.of(joints[i] + 1); return [...mech.put(m, b.c), m.th]; }) }; };
  const M = pieces.map(b => [b.m, b.m, b.I]), h = 1e-4;
  const look = a => {
    const now = at(a), up = at(a + h), dn = at(a - h); if (!now || !up || !dn) return null;
    const d1 = now.q.map((q, i) => q.map((_, j) => (up.q[i][j] - dn.q[i][j]) / (2 * h))), d2 = now.q.map((q, i) => q.map((x, j) => (up.q[i][j] + dn.q[i][j] - 2 * x) / (h * h)));
    let I = 0, C = 0, V = 0; M.forEach((m, i) => { V += m[0] * g * d1[i][1]; m.forEach((w, j) => { I += w * d1[i][j] ** 2; C += w * d1[i][j] * d2[i][j]; }); });
    return { ...now, d1, d2, I, acc: w => -(V + C * w * w) / I };
  };
  // the force in each hinge, from the movement of the pieces: how hard it is pressed, and whether it slides
  const holds = (s, w) => {
    const e = s.acc(w), F = M.map((m, i) => [0, 1, 2].map(j => m[j] * (s.d2[i][j] * w * w + s.d1[i][j] * e) + (j === 1 ? m[1] * g : 0))), P = s.p.pts, x = (a, b) => a[0] * b[1] - a[1] * b[0], to = (a, b) => [b[0] - a[0], b[1] - a[1]];
    // R = force at the 3rd hinge on the last piece: balance of turning of the middle piece about the 2nd hinge and of the last piece about the 4th
    const r1 = to(P[1], P[2]), r2 = to(P[3], P[2]), t1 = -(x(to(P[1], s.q[1]), F[1]) + F[1][2]), t2 = x(to(P[3], s.q[2]), F[2]) + F[2][2], D = r1[0] * r2[1] - r1[1] * r2[0]; if (Math.abs(D) < 1e-9) return false;
    const R2 = [(r2[0] * t1 - r1[0] * t2) / D, (r2[1] * t1 - r1[1] * t2) / D], R1 = [F[1][0] + R2[0], F[1][1] + R2[1]], R0 = [F[0][0] + R1[0], F[0][1] + R1[1]], R3 = [R2[0] - F[2][0], R2[1] - F[2][1]];
    return [R0, R1, R2, R3].every((R, i) => { const th = s.q[Math.min(i, 2)][2], [tx, tz] = tangents[i], T = [tx * Math.cos(th) - tz * Math.sin(th), tx * Math.sin(th) + tz * Math.cos(th)]; return R[0] * T[0] + R[1] * T[1] > 0; });
  };
  const out = []; let a = 2 * h, w = 0, s = look(a), t = 0;
  while (s && t < longest) {
    out.push({ t, a, w, p: s.p, q: s.q, d1: s.d1, I: s.I }); if (t > 0.02 && !holds(s, w)) break; if (blocked(s.p)) break;
    const half = look(a + w * STEP / 2), wm = w + s.acc(w) * STEP / 2; if (!half) break;
    a += wm * STEP; w += half.acc(wm) * STEP; s = look(a); t += STEP;
  }
  return out;
}

// the whole collapse. tiles: [{ pts: 8 corners, c, k: place along the arch in joints, col }], bars: [{ c, s: size, width, k, kg }]; all in metres, y up.
// Returns { n, dt, pose: [Float32Array of x y z qx qy qz qw per body], hinges, letGo, end, cracks }
export async function simulate(R, { A, hinges, pls, mech, tiles, bars, floor = true }, rest = () => {}) {
  const K = hinges.map(q => q.k), piece = k => k <= K[0] || k > K[3] ? -1 : k <= K[1] ? 0 : k <= K[2] ? 1 : 2, total = A.Wself / g * A.width, area = tiles.reduce((s, t) => s + t.len, 0);
  const parts = [...tiles.map(t => ({ ...t, m: total * t.len / area, in: piece(Math.ceil(t.k)) })), ...bars.map(b => ({ ...b, m: b.kg, bar: true, in: piece(b.k) }))];
  // ---- 1 and 2: the fold
  const lump = [0, 1, 2].map(i => {
    const L = [...A.loads.filter(l => piece(l.left) === i).map(l => [l.x, l.z, l.W / g * A.width]), ...parts.filter(p => p.bar && p.in === i).map(p => [p.c[0], p.c[1], p.m])];
    const m = L.reduce((s, l) => s + l[2], 0), c = [0, 1].map(j => L.reduce((s, l) => s + l[j] * l[2], 0) / m); return { m, c, I: L.reduce((s, l) => s + l[2] * ((l[0] - c[0]) ** 2 + (l[1] - c[1]) ** 2), 0) };
  });
  const corners = b => b.bar ? [-1, 1].flatMap(i => [-1, 1].flatMap(j => [-1, 1].map(k => [b.c[0] + i * b.s / 2, b.c[1] + j * b.s / 2, b.c[2] + k * b.width / 2]))) : b.pts;
  const hit = p => parts.some(b => b.in >= 0 && (b.low ??= corners(b)).some(v => mech.put(p.of(K[b.in] + 1), v)[1] < Math.min(0, v[1]) - 0.004));
  const fold = foldOver(mech, lump, K.slice(0, 3), K.map(k => A.T[k]), hit), last = fold.at(-1), pose = [], rods = [];
  for (let i = 0; i < fold.length; i += KEEP) {
    const f = fold[i], P = new Float32Array(parts.length * 7); rods.push(f.p.pts);
    parts.forEach((b, n) => { const m = b.in < 0 ? { th: 0, x: 0, z: 0 } : f.p.of(K[b.in] + 1); P.set([m.x, m.z, 0, 0, 0, Math.sin(m.th / 2), Math.cos(m.th / 2)], n * 7); }); pose.push(P);
  }
  const letGo = (pose.length - 1) * STEP * KEEP;
  // ---- 3: the fall
  const world = new R.World(vec([0, -g, 0])); world.timestep = STEP; world.lengthUnit = 0.1; world.numSolverIterations = 8;
  if (floor) world.createCollider(R.ColliderDesc.cuboid(20, 0.5, 20).setTranslation(0, -0.5, 0).setFriction(MU).setRestitution(BOUNCE));
  const bodies = []; let cracks = 0;
  const make = (list, o, fixed) => {
    const b = world.createRigidBody((fixed ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic()).setTranslation(...o.x).setRotation(o.q).setCcdEnabled(true).setCanSleep(false)), body = { b, list, fixed, cols: new Map() };
    for (const p of list) { const c = world.createCollider(R.ColliderDesc.convexHull(new Float32Array(corners(p).flat())).setMass(p.m).setFriction(MU).setRestitution(BOUNCE), b); body.cols.set(c.handle, p); }
    b.recomputeMassPropertiesFromColliders(); b.setLinvel(vec(add(o.v, cross(o.w, sub(fixed ? o.c : arr(b.worldCom()), o.c)))), true); b.setAngvel(vec(o.w), true); bodies.push(body); return body;
  };
  const state = b => ({ x: arr(b.b.translation()), q: b.b.rotation(), v: arr(b.b.linvel()), w: arr(b.b.angvel()), c: arr(b.b.worldCom()) });
  const split = (b, one, two, hold) => { const o = state(b); cracks++; bodies.splice(bodies.indexOf(b), 1); world.removeRigidBody(b.b); if (one.length) make(one, o, hold === one); if (two.length) make(two, o, hold === two); };
  const dry = A.Mt <= 0;
  for (const i of [-1, 0, 1, 2]) {
    const m = i < 0 ? { th: 0, x: 0, z: 0 } : last.p.of(K[i] + 1), w = i < 0 ? 0 : last.d1[i][2] * last.w, q = i < 0 ? [0, 0, 0] : last.q[i], v = i < 0 ? [0, 0] : [last.d1[i][0] * last.w, last.d1[i][1] * last.w];
    const o = { x: [m.x, m.z, 0], q: { x: 0, y: 0, z: Math.sin(m.th / 2), w: Math.cos(m.th / 2) }, v: [...v, 0], w: [0, 0, w], c: [q[0], q[1], 0] }, mine = parts.filter(p => p.in === i), own = mine.filter(p => !p.bar);
    mine.filter(p => p.bar).forEach(p => make([p], o, false));
    if (dry) own.forEach(p => make([p], o, false)); else for (const list of i < 0 ? [own.filter(p => p.k <= K[0] + 1), own.filter(p => p.k > K[0] + 1)] : [own]) if (list.length) make(list, o, i < 0);
  }
  // does an impact break the piece? The bending in every joint line, from the contact forces and the piece's own inertia, against what the mortar holds (Mt per m)
  const crack = (b, before) => {
    if (b.list.length < 2 && !b.fixed) return; const push = [];
    for (const [h, p] of b.cols) { const c = world.getCollider(h); world.contactPairsWith(c, d => world.contactPair(c, d, (man, flip) => { const n = arr(man.normal()); for (let i = 0; i < man.numContacts(); i++) { const J = man.contactImpulse(i) / STEP, at = flip ? man.localContactPoint2(i) : man.localContactPoint1(i); if (J > 0 && at) push.push({ p, at: arr(at), F: n.map(x => x * (flip ? J : -J)) }); } })); }
    if (!push.length) return;
    const o = state(b), m = b.list.reduce((s, p) => s + p.m, 0), acc = b.fixed ? [0, 0, 0] : sub(o.v, before.v).map(x => x / STEP), al = b.fixed ? [0, 0, 0] : sub(o.w, before.w).map(x => x / STEP), N = push.reduce((s, f) => s + Math.hypot(...f.F), 0);
    const sum = push.reduce((s, f) => add(s, f.F), [0, 0, 0]), drag = b.fixed ? [0, 0, 0] : sub(add(acc, [0, g, 0]).map(x => x * m), sum);   // what is left over is friction, shared by the contacts
    const real = v => add(o.x, turn(o.q, v)), I = b.list.map(p => { const r = real(p.c), d = sub(r, o.c), a = add(add(acc, cross(al, d)), cross(o.w, cross(o.w, d))); return { p, r, F: sub([0, -g, 0], a).map(x => x * p.m) }; });
    for (const f of push) { f.r = real(f.at); f.F = add(f.F, drag, Math.hypot(...f.F) / N); }
    const ks = [...new Set(b.list.map(p => Math.round(p.k * 4) / 4))].sort((x, y) => x - y), cs = [...new Set(b.list.map(p => p.col))].sort((x, y) => x - y), ends = [ks[0], ks.at(-1)];
    const ct = k => { const i = Math.min(A.N - 1, Math.max(0, Math.floor(k))), f = k - i; return [A.c[i][0] + (A.c[i + 1][0] - A.c[i][0]) * f, A.c[i][1] + (A.c[i + 1][1] - A.c[i][1]) * f]; };
    const zs = b.list.map(p => p.c[2]), z = (Math.min(...zs) + Math.max(...zs)) / 2, centre = k => [...ct(k), z], T = A.T[Math.round((ends[0] + ends[1]) / 2)], wide = cs.length * A.width / 8, long = Math.hypot(...sub(centre(ends[1]), centre(ends[0]))) + 0.14;
    const cuts = []; for (let i = 1; i < ks.length; i++) { const k = (ks[i - 1] + ks[i]) / 2; cuts.push({ on: p => p.k < k, P: centre(k), axis: [0, 0, 1], size: wide }); }
    for (let i = 1; i < cs.length; i++) { const c = cs[i - 1], z0 = b.list.find(p => p.col === c).c[2], z1 = b.list.find(p => p.col === cs[i]).c[2], q = centre((ends[0] + ends[1]) / 2); cuts.push({ on: p => p.col <= c, P: [q[0], q[1], (z0 + z1) / 2], axis: [T[0], T[1], 0], size: long }); }
    if (b.fixed) { const left = b.list[0].k <= K[0] + 1; cuts.push({ on: () => true, foot: true, P: centre(left ? 0 : A.N), axis: [0, 0, 1], size: wide }); }
    let worst = 1, where = null;
    for (const c of cuts) {
      const P = real(c.P), ax = turn(o.q, c.axis); let side = c.on; if (b.fixed && !c.foot && b.list[0].k <= K[0] + 1) side = p => !c.on(p);      // a standing foot: count from its free end
      let M = [0, 0, 0]; for (const i of I) if (side(i.p)) M = add(M, cross(sub(i.r, P), i.F)); for (const f of push) if (side(f.p)) M = add(M, cross(sub(f.r, P), f.F));
      const use = Math.abs(dot(M, ax)) / (A.Mt * c.size); if (use > worst) { worst = use; where = c; }
    }
    if (!where) return; if (where.foot) return split(b, b.list, [], null);
    const one = b.list.filter(where.on), two = b.list.filter(p => !where.on(p)); split(b, one, two, !b.fixed ? null : b.list[0].k <= K[0] + 1 ? one : two);
  };
  const order = new Map(parts.map((p, i) => [p, i])), write = () => { const P = new Float32Array(parts.length * 7); for (const b of bodies) { const x = b.b.translation(), q = b.b.rotation(); for (const p of b.list) P.set([x.x, x.y, x.z, q.x, q.y, q.z, q.w], order.get(p) * 7); } pose.push(P); };
  let quiet = 0, clock = Date.now();
  for (let i = 1; i < 6 / STEP && quiet < 0.25; i++) {
    const was = new Map(bodies.map(b => [b, b.fixed ? null : { v: arr(b.b.linvel()), w: arr(b.b.angvel()) }])); world.step();
    if (!dry) for (const b of [...bodies]) crack(b, was.get(b));
    quiet = bodies.some(b => !b.fixed && (Math.hypot(...arr(b.b.linvel())) > 0.03 || Math.hypot(...arr(b.b.angvel())) > 0.25)) ? 0 : quiet + STEP;
    if (i % KEEP === 0) write(); if (Date.now() - clock > 14) { if (await rest(i * STEP) === false) break; clock = Date.now(); }
  }
  world.free(); return { n: parts.length, dt: STEP * KEEP, pose, rods, letGo, end: (pose.length - 1) * STEP * KEEP, cracks, fold };
}

// plays a calculated collapse on the meshes, at real speed or slower; seek(t) shows any moment
export function makePlayer(sim, meshes, rods, calm, changed = () => {}) {
  let t = 0, hold = 0.8, dirty = true;
  const show = () => {
    const i = Math.min(sim.pose.length - 1, Math.floor(t / sim.dt)), j = Math.min(sim.pose.length - 1, i + 1), f = Math.min(1, t / sim.dt - i), P = sim.pose[i], Q = sim.pose[j];
    meshes.forEach((m, n) => {
      const o = n * 7, s = P[o + 3] * Q[o + 3] + P[o + 4] * Q[o + 4] + P[o + 5] * Q[o + 5] + P[o + 6] * Q[o + 6] < 0 ? -1 : 1, mix = k => P[o + k] + ((k > 2 ? s : 1) * Q[o + k] - P[o + k]) * f;
      m.position.set(mix(0), mix(1), mix(2)); m.quaternion.set(mix(3), mix(4), mix(5), mix(6)).normalize();
    });
    rods.forEach((r, n) => { const p = sim.rods[i]; r.visible = !!p; if (p) { r.position.x = p[n][0]; r.position.y = p[n][1]; } });
  };
  const film = {
    speed: 1, playing: !calm, end: sim.end, get t() { return t; }, get done() { return !film.playing && !dirty; },
    get phase() { return t <= 0 ? 'The load reaches its limit' : t < sim.letGo ? 'Folding at the 4 hinges' : t < sim.end ? 'Falling' : 'At rest'; },
    play(speed = film.speed) { film.speed = speed; if (t > sim.end - 0.02) { t = 0; hold = 0.8; } film.playing = true; changed(film); },
    pause() { film.playing = false; changed(film); },
    seek(to) { t = Math.max(0, Math.min(sim.end, to)); film.playing = false; dirty = true; },
    step(dt) { if (film.playing) { if (hold > 0) hold -= dt; else t = Math.min(sim.end, t + dt * film.speed); if (t >= sim.end) film.playing = false; } dirty = false; show(); changed(film); },
  };
  if (calm) t = sim.letGo;                                              // no movement wanted: the folded vault, and the slider for the rest
  return film;
}
