// Movement recording: the headset saves where the head and both hands are, 30 times a second, in the vault's own axes (Rhino, metres).
// The laptop fetches it, replays it in 3D and turns it into one clean path per checked tile, for Rhino and a robot arm.
import * as THREE from 'three';
import { tileInfo, toV } from './core.js?v=7';

export const HZ = 30, COLS = ['t_s', ...['head', 'left', 'right'].flatMap(k => [...(k === 'head' ? [] : [k + '_source']), ...['x', 'y', 'z', 'qx', 'qy', 'qz', 'qw'].map(c => `${k}_${c}`), ...(k === 'head' ? [] : [k + '_grip'])])];
export const W = COLS.length;                                  // one row; source: 0 not seen, 1 controller, 2 bare hand, 3 controller out of sight (the headset guesses its position; never used for a path). grip: hand = thumb to index finger in metres, controller = grip button 0..1
export const HAND = { left: 8, right: 17 }; const FLUSH = 5000;
const wait = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

// ---------- storage: small pieces of 5 s, so a crash or an empty battery loses 5 s at most ----------
export function openStore(name) {
  const db = new Promise((ok, no) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('recs', { keyPath: 'id' }); r.result.createObjectStore('parts'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const parts = id => IDBKeyRange.bound([id, 0], [id, Infinity]);
  const write = async f => { const t = (await db).transaction(['recs', 'parts'], 'readwrite'); f(t.objectStore('recs'), t.objectStore('parts')); return new Promise((ok, no) => { t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error); }); };
  const read = async (s, f) => wait(f((await db).transaction(s).objectStore(s)));
  return {
    recs: () => read('recs', s => s.getAll()),
    part: (id, i) => read('parts', s => s.get([id, i])),
    count: id => read('parts', s => s.count(parts(id))),
    save: (rec, i, buf) => write((r, p) => { r.put(rec); if (buf) p.put(buf, [rec.id, i]); }),
    remove: id => write((r, p) => { r.delete(id); p.delete(parts(id)); }),
    async frames(id) {
      const all = (await read('parts', s => s.getAll(parts(id)))).map(b => new Float32Array(b)), out = new Float32Array(all.reduce((n, a) => n + a.length, 0));
      let at = 0; for (const a of all) { out.set(a, at); at += a.length; } return out;
    },
  };
}

// ---------- headset ----------
const RHINO = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1);      // three axes -> Rhino axes, the same turn as toR
export function createRecorder(store, { onChange, onError }) {
  let rec = null, t0 = 0, last = 0, saved = 0, rows = [], queue = Promise.resolve(), list = [];
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  const now = () => (performance.now() - t0) / 1000;
  const put = (row, at, pose, inv) => { m.fromArray(pose.transform.matrix).premultiply(inv).premultiply(RHINO).decompose(p, q, s); p.toArray(row, at); q.toArray(row, at + 3); };
  const refresh = async () => { list = (await store.recs()).filter(r => r.done); onChange(); };
  function flush() {
    if (!rec) return; saved = performance.now(); rec.secs = +now().toFixed(1);
    const i = rec.n, buf = rows.length ? Float32Array.from(rows).buffer : null, copy = structuredClone(rec); rows = []; if (buf) copy.n = ++rec.n;
    queue = queue.then(() => store.save(copy, i, buf)).catch(e => { if (rec?.id === copy.id) rec = null; onError(e); refresh().catch(() => { }); });
  }
  // a recording that was cut off (battery, closed page) is kept as far as it was saved
  const ready = store.recs().then(async all => { for (const r of all) if (!r.done) await (r.n ? store.save({ ...r, done: true }) : store.remove(r.id)); await refresh(); }).catch(onError);
  return {
    ready, get on() { return !!rec; }, get id() { return rec?.id; }, get list() { return list; },
    start() { t0 = performance.now(); last = -Infinity; saved = t0; rows = []; rec = { id: Date.now().toString(36), start: Date.now(), secs: 0, n: 0, done: false, events: [] }; navigator.storage?.persist?.().catch(() => { }); onChange(); },
    async stop() { if (!rec) return null; rec.done = true; flush(); const r = rec; rec = null; onChange(); await queue; await refresh(); return r; },
    event(type, more) { if (rec) { rec.events.push({ t: +now().toFixed(2), type, ...more }); flush(); } },
    now: () => rec ? +now().toFixed(2) : null,
    // inv: from the room to the vault (at 1:1, whatever scale is being shown)
    sample(frame, space, inv, sources) {
      if (!rec || performance.now() - last < 1000 / HZ - 4) return; last = performance.now();
      const row = new Array(W).fill(0), head = frame.getViewerPose(space); row[0] = now(); if (head) put(row, 1, head, inv);
      for (const src of sources) {
        const at = HAND[src.handedness]; if (!at) continue;
        const get = j => frame.getJointPose?.(src.hand.get(j), space), pose = src.hand ? get('middle-finger-metacarpal') : src.gripSpace && frame.getPose(src.gripSpace, space); if (!pose) continue;
        row[at] = src.hand ? 2 : pose.emulatedPosition ? 3 : 1; put(row, at + 1, pose, inv);
        if (src.hand) { const a = get('thumb-tip')?.transform.position, b = get('index-finger-tip')?.transform.position; if (a && b) row[at + 8] = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); }
        else row[at + 8] = src.gamepad?.buttons[1]?.value ?? 0;
      }
      for (const v of row) rows.push(v); if (performance.now() - saved > FLUSH) flush();
    },
    async remove(id) { await store.remove(id); await refresh(); },
  };
}

// ---------- one path per checked tile ----------
export function tilePose(t, M) {                                // middle of the outer face; x along the 28 cm side, z out of the vault
  const { outC, n, eL } = tileInfo(t), f = new THREE.Matrix4().makeBasis(eL, n.clone().cross(eL).normalize(), n).setPosition(outC);
  return M ? f.premultiply(new THREE.Matrix4().fromArray(M)) : f;
}
const NEAR = 0.3, SLOW = 0.12, SETTLED = 0.03, TRIP = 20, STEP = 0.1;
function track(F, hand, kind, from, to) {                       // where one hand was seen, smoothed over about 0.1 s, with its speed
  const raw = []; let prev = null;
  for (let i = 0; i < F.length; i += W) {
    if (F[i] < from || F[i] > to || F[i + HAND[hand]] !== kind) continue;
    const q = new THREE.Quaternion().fromArray(F, i + HAND[hand] + 4); if (prev && q.dot(prev) < 0) q.set(-q.x, -q.y, -q.z, -q.w); prev = q;
    raw.push({ t: F[i], p: new THREE.Vector3().fromArray(F, i + HAND[hand] + 1), q });
  }
  const out = raw.map((r, i) => {
    const p = new THREE.Vector3(), q = [0, 0, 0, 0]; let w = 0, t = 0;                       // the time is averaged too: beside a gap the hand is not pulled back
    for (let k = Math.max(0, i - 6); k <= Math.min(raw.length - 1, i + 6); k++) {
      const g = Math.exp(-(((raw[k].t - r.t) / 0.1) ** 2) / 2); w += g; t += g * raw[k].t; p.addScaledVector(raw[k].p, g); raw[k].q.toArray().forEach((v, j) => { q[j] += v * g; });
    }
    return { t: t / w, p: p.divideScalar(w), q: new THREE.Quaternion(...q).normalize() };
  });
  out.forEach((r, i) => { const a = out[Math.max(0, i - 3)], b = out[Math.min(out.length - 1, i + 3)]; r.v = b.t > a.t ? a.p.distanceTo(b.p) / (b.t - a.t) : 0; });
  return out;
}
export function tilePaths(F, events, data) {
  const checks = events.filter(e => e.type === 'check' && data.byName[e.tile]), out = [], seen = new Set(), missing = [], used = checks.map(e => [e.from, e.t]);      // the hand that touches corners during a check is not laying
  checks.forEach((first, n) => {
    if (seen.has(first.tile)) return; seen.add(first.tile);
    const final = checks.findLast(e => e.tile === first.tile), end = tilePose(data.byName[first.tile], final.M), T = new THREE.Vector3().setFromMatrixPosition(end);
    // the hand that came to rest closest to the tile, since the last check; else in the whole recording (several tiles checked together)
    const find = from => {
      for (const kind of [2, 1]) {                              // bare hands lay tiles; controllers only count when no hand was seen there
        let best = null;
        for (const hand of ['left', 'right']) track(F, hand, kind, from, first.from).forEach((r, i, all) => { const d = r.p.distanceTo(T); if (r.v < SLOW && d < NEAR && !used.some(([a, z]) => r.t >= a && r.t <= z) && (!best || d < best.d)) best = { d, i, all, hand, kind }; });
        if (best) return best;
      }
    };
    const own = find(n ? checks[n - 1].t : 0), b = own || (n && find(0)); if (!b) { missing.push(first.tile); return; }
    const all = b.all, rest = all[b.i].p, still = r => r.p.distanceTo(rest) < SETTLED;
    let a = b.i, z = b.i; while (a > 0 && still(all[a - 1])) a--; while (z < all.length - 1 && still(all[z + 1])) z++;
    // back to where the trip began: the last pause away from the vault place, else the farthest point
    let s = a, far = a;
    for (let i = a; i >= 0 && all[a].t - all[i].t < TRIP; i--) { const d = all[i].p.distanceTo(T); if (d > all[far].p.distanceTo(T)) far = i; if (d > NEAR + 0.1 && all[i].v < SLOW) { s = i; break; } } if (s === a) s = far;
    let u = z; while (u < all.length - 1 && all[u + 1].p.distanceTo(T) < NEAR + 0.1) u++; used.push([all[s].t, all[u].t]);      // one movement lays one tile, until the hand has left
    // the tile moves with the hand as if held firmly, and ends exactly where it was measured
    const one = new THREE.Vector3(1, 1, 1), hold = new THREE.Matrix4().compose(all[a].p, all[a].q, one).invert().multiply(end), steps = Math.max(1, Math.ceil((all[a].t - all[s].t) / STEP)), path = []; let k = s, gap = 0;
    for (let i = s; i < a; i++) gap = Math.max(gap, all[i + 1].t - all[i].t);
    for (let i = 0; i <= steps; i++) {
      const t = all[s].t + (all[a].t - all[s].t) * i / steps; while (k < a - 1 && all[k + 1].t < t) k++;
      const A = all[k], B = all[Math.min(a, k + 1)], f = B.t > A.t ? Math.min(1, (t - A.t) / (B.t - A.t)) : 1;
      path.push({ t, m: new THREE.Matrix4().compose(A.p.clone().lerp(B.p, f), A.q.clone().slerp(B.q, f), one).multiply(hold) });
    }
    out.push({ tile: first.tile, status: final.status, hand: b.hand, source: b.kind === 2 ? 'hand' : 'controller', sure: !!own, from: all[s].t, to: all[a].t, hold: all[z].t - all[a].t, gap, path });
  });
  return { paths: out.sort((a, b) => a.to - b.to), missing };
}
const num = (v, d = 4) => +v.toFixed(d), axes = m => { const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(); m.extractBasis(x, y, z); return [new THREE.Vector3().setFromMatrixPosition(m), x, y].map(v => v.toArray().map(n => num(n))); };
const UNITS = 'metres and seconds, Rhino axes (X span, Y width, Z up). Each point is a plane at the middle of the tile\'s outer face: origin, x axis along the 28 cm side, y axis; the last point is where the tile was measured';
export const pathsCSV = paths => ['order,tile,t_s,x,y,z,xaxis_x,xaxis_y,xaxis_z,yaxis_x,yaxis_y,yaxis_z,hold_s', ...paths.flatMap((p, i) => p.path.map((s, k) => [i + 1, p.tile, num(s.t, 2), ...axes(s.m).flat(), k === p.path.length - 1 ? num(p.hold, 1) : ''].join(',')))].join('\n');
export function motionJSON(rec, F, { paths, missing }, body) {
  const rows = []; for (let i = 0; i < F.length; i += W) rows.push(Array.from(F.subarray(i, i + W), v => num(v)));
  return JSON.stringify({ app: 'Catalan Vault AR', units: UNITS, started: new Date(rec.start).toISOString(), seconds: rec.secs,
    tiles: paths.map((p, i) => ({ order: i + 1, tile: p.tile, status: p.status, hand: p.hand, tracked_as: p.source, sure: p.sure, hold_s: num(p.hold, 1), longest_gap_s: num(p.gap, 2), path: p.path.map(s => { const [origin, x, y] = axes(s.m); return { t: num(s.t, 2), origin, x, y }; }) })),
    checked_without_path: missing, events: rec.events, movement: { columns: COLS, rows }, ...(body && { body }) });
}

// ---------- replay on the laptop ----------
export function createReplay(rec, F, { paths }, data, onFrame, body) {
  const group = new THREE.Group(), n = F.length / W, end = n ? F[(n - 1) * W] : 0, TRAIL = 4 * HZ, v = new THREE.Vector3();
  const ball = (r, col) => { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), new THREE.MeshBasicMaterial({ color: col })); group.add(b); return b; };
  const line = (len, col, opacity) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(len * 3), 3)); const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity })); l.frustumCulled = false; group.add(l); return l; };
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.1), new THREE.MeshBasicMaterial({ color: 0xf7f4f0 })); group.add(head);
  const hands = [['left', 0xffffff], ['right', 0x7cc4ff]].map(([k, col]) => ({ at: HAND[k], ball: ball(0.035, col), trail: line(TRAIL, col, 0.9) }));
  for (const p of paths) { const l = line(p.path.length, 0xffffff, 0.25); p.path.forEach((s, i) => { const o = toV(v.setFromMatrixPosition(s.m).toArray()); l.geometry.attributes.position.setXYZ(i, o.x, o.y, o.z); }); }
  if (body) group.add(body.group);
  const size = data.tiles[0], box = new THREE.Mesh(new THREE.BoxGeometry(tileInfo(size).c[0].distanceTo(tileInfo(size).c[1]), tileInfo(size).c[0].distanceTo(tileInfo(size).c[3]), 0.014).translate(0, 0, -0.007), new THREE.MeshBasicMaterial({ color: 0x7cc4ff, transparent: true, opacity: 0.8 }));
  box.matrixAutoUpdate = false; group.add(box); const back = RHINO.clone().invert();
  const at = t => { let a = 0, b = n - 1; while (a < b) { const m = (a + b + 1) >> 1; if (F[m * W] <= t) a = m; else b = m - 1; } return a; };
  const me = { group, end, t: 0, playing: false, speed: 1, placed: new Set(),
    seek(t) {
      me.t = Math.max(0, Math.min(end, t)); if (!n) return; const i = at(me.t), o = i * W;
      head.visible = F[o + 7] !== 0 || F[o + 4] !== 0; head.position.copy(toV([F[o + 1], F[o + 2], F[o + 3]])); head.quaternion.fromArray(F, o + 4).premultiply(new THREE.Quaternion().setFromRotationMatrix(back));
      for (const h of hands) {
        h.ball.visible = F[o + h.at] > 0; if (h.ball.visible) h.ball.position.copy(toV([F[o + h.at + 1], F[o + h.at + 2], F[o + h.at + 3]]));
        const pos = h.trail.geometry.attributes.position; let c = 0;
        for (let k = Math.max(0, i - TRAIL + 1); k <= i; k++) { const r = k * W + h.at; if (F[r]) { const w = toV([F[r + 1], F[r + 2], F[r + 3]]); pos.setXYZ(c++, w.x, w.y, w.z); } } pos.needsUpdate = true; h.trail.geometry.setDrawRange(0, c);
      }
      body?.at(me.t);
      const p = paths.find(p => me.t >= p.from && me.t < p.to); box.visible = !!p;
      if (p) { const k = p.path.findLast(s => s.t <= me.t) || p.path[0]; box.matrix.copy(k.m).premultiply(back); }
      me.placed = new Set(paths.filter(p => p.to <= me.t).map(p => p.tile)); onFrame(me);
    },
    tick(dt) { if (!me.playing) return; me.seek(me.t + dt * me.speed); if (me.t >= end) { me.playing = false; onFrame(me); } },
    dispose() { group.removeFromParent(); group.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); },
  };
  return me;
}
