// The ghost builder: a movement recording replayed as a contour-line person at the real builder's height.
// Head and hands are where the headset saw them. The headset sees no legs: hips, knees and steps are worked out from the head.
// When the laptop camera filmed too (body.js), the shoulders, elbows and hips follow what it saw.
import * as THREE from 'three';
import { W, HAND } from './motion.js?v=3';
import { BW, SEEN, rowAt } from './body.js?v=2';
import { readPeople, contourFigure } from './people.js?v=3';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); }, UP = V(0, 1, 0);
// the standing figure as it was modelled, facing +z; its left is +x
const EYE = 1.655, NECK = V(0, 1.47, -0.015), HIP = V(0, 0.92, 0), TRUNK = 0.55, TO_NECK = V(0, 1.47 - EYE, -0.09), HAIR = 0.1;
const LEGS = [[V(0.085, 0.92, 0), V(0.1, 0.5, 0.015), V(0.12, 0.09, -0.02), 6], [V(-0.085, 0.92, 0), V(-0.095, 0.5, 0.04), V(-0.1, 0.09, 0.03), 9]], BONES = 12;      // 6 thigh, 7 shin, 8 foot, then the same on the other side
const STEP = 0.16, STEP_TIME = 0.34, HURRY = 0.22, leanAt = low => 0.05 + 0.95 * smooth(0, 0.6, low), FLIP = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI), turn = a => new THREE.Quaternion().setFromAxisAngle(UP, a), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// legs and feet get their own bones, so the figure can bend its knees and step
export function withLegs(p) {
  const bone = p.bone.slice();
  for (let i = 0; i < p.points; i++) {
    const o = i * 4, y = p.pos[o + 1] / 10000, main = bone[o + 2] > 127 ? bone[o] : bone[o + 1]; if (main || y > 0.98) continue;
    const b = p.pos[o] > 0 ? 6 : 9, [u, l, w] = y > 0.7 ? [0, b, smooth(0.78, 0.98, y)] : y > 0.25 ? [b, b + 1, smooth(0.42, 0.58, y)] : [b + 1, b + 2, smooth(0.07, 0.13, y)];
    bone[o] = u; bone[o + 1] = l; bone[o + 2] = Math.round(w * 255);
  }
  return { ...p, bone };
}
// two bones from a to c, bent towards pole; turned with the body first, so the skin does not twist
const d = V(), e = V(), side = V(), q1 = new THREE.Quaternion(), shift = new THREE.Matrix4();
export function limb([A, B, C], a, c, pole, base, up, lo) {
  const L1 = A.distanceTo(B), L2 = B.distanceTo(C); d.copy(c).sub(a); const far = d.length(), k = clamp(far / (L1 + L2 - 0.002), 1, 1.3), l1 = L1 * k, l2 = L2 * k, r = clamp(far, Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.002); d.normalize();
  const along = (l1 * l1 - l2 * l2 + r * r) / (2 * r), out = Math.sqrt(Math.max(0, l1 * l1 - along * along)); side.copy(pole).addScaledVector(d, -pole.dot(d)); if (side.lengthSq() < 1e-6) side.set(d.y, -d.x, 0.01); side.normalize();
  e.copy(a).addScaledVector(d, along).addScaledVector(side, out); const end = V().copy(a).addScaledVector(d, r);
  const set = (m, from, to, p, q) => { const rest = V().copy(to).sub(from).normalize().applyQuaternion(base); q1.setFromUnitVectors(rest, V().copy(q).sub(p).normalize()).multiply(base); m.compose(p, q1, V(k, k, k)).multiply(shift.makeTranslation(-from.x, -from.y, -from.z)); };
  set(up, A, B, a, e); set(lo, B, C, e, end); return end;
}

// everything that needs the whole recording: which way the builder faces, the height, and every step taken
export function plan(F, J) {
  const n = F.length / W, back = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2), head = [], ok = [], q = new THREE.Quaternion(), f = V(), u = V();
  for (let i = 0; i < n; i++) { const o = i * W, there = F[o + 4] || F[o + 5] || F[o + 6] || F[o + 7]; ok.push(!!there); if (there) q.fromArray(F, o + 4).premultiply(back); head.push(there ? { p: V(F[o + 1], F[o + 3], -F[o + 2]), q: q.clone() } : head.at(-1) || null); }
  const first = head.find(Boolean); if (!first) return null; for (let i = 0; i < n && !head[i]; i++) head[i] = first;
  const high = head.filter((_, i) => i % 5 === 0).map(h => h.p.y).sort((a, b) => a - b), size = clamp(high[Math.floor(high.length * 0.95)] / EYE, 0.8, 1.2);
  // facing: where the head points, pulled towards the hands or the shoulders the camera saw, evened out over about a second
  const X = new Float64Array(n + 1), Z = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const h = head[i], o = i * W; f.set(0, 0, -1).applyQuaternion(h.q); u.set(0, 1, 0).applyQuaternion(h.q); let x = f.x - u.x * f.y, z = f.z - u.z * f.y;
    const hands = [HAND.left, HAND.right].filter(k => F[o + k]); if (hands.length === 2) { const hx = hands.reduce((s, k) => s + F[o + k + 1], 0) / 2 - h.p.x, hz = -hands.reduce((s, k) => s + F[o + k + 2], 0) / 2 - h.p.z, l = Math.hypot(hx, hz); if (l > 0.15) { x += 0.6 * hx / l; z += 0.6 * hz / l; } }
    if (J) { const b = rowAt(J, BW, F[o]); if (b >= 0 && J[b + 8] > SEEN && J[b + 12] > SEEN) { const dx = J[b + 5] - J[b + 9], dz = J[b + 10] - J[b + 6], l = Math.hypot(dx, dz) || 1; x += 1.5 * -dz / l; z += 1.5 * dx / l; } }
    X[i + 1] = X[i] + x; Z[i + 1] = Z[i] + z;
  }
  const yaw = new Float32Array(n), R = 15; for (let i = 0; i < n; i++) { const a = Math.max(0, i - R), b = Math.min(n, i + R + 1); yaw[i] = Math.atan2(X[b] - X[a], Z[b] - Z[a]); }
  // the steps: a foot stays where it stands until the body has moved on, then it swings to where the body is going
  const feet = [1, -1].map(s => ({ s, now: null, from: null, to: null, t: -1, T: STEP_TIME, out: new Float32Array(n * 4) })), want = (i, s) => {                              // under the weight: the deeper the bend, the further the hips are behind the head
    const h = head[i].p, a = yaw[i], b = (0.09 + 0.36 * Math.sin(leanAt(clamp(EYE - h.y / size)))) * size; return [h.x - b * Math.sin(a) + s * 0.11 * size * Math.cos(a), h.z - b * Math.cos(a) - s * 0.11 * size * Math.sin(a), a];
  };
  let ahead = 0;
  for (let i = 0; i < n; i++) {
    const t = F[i * W]; while (ahead < n - 1 && F[ahead * W] < t + STEP_TIME) ahead++; const gap = (i && t - F[(i - 1) * W] > 1);
    for (const g of feet) { if (!g.now || gap) { g.now = want(i, g.s); g.t = -1; } }
    if (feet.every(g => g.t < 0)) { const due = feet.map(g => { const w = want(ahead, g.s); return Math.hypot(w[0] - g.now[0], w[1] - g.now[1]) + 0.25 * Math.abs(wrap(w[2] - g.now[2])); }), k = due[0] > due[1] ? 0 : 1; if (due[k] > STEP * size) { const g = feet[k]; g.from = g.now; g.to = want(ahead, g.s); g.t = t; g.T = due[k] > 0.45 * size ? HURRY : STEP_TIME; } }
    for (const [k, g] of feet.entries()) {
      let lift = 0; if (g.t >= 0) { const v = clamp((t - g.t) / g.T), m = v * v * (3 - 2 * v); g.now = [g.from[0] + (g.to[0] - g.from[0]) * m, g.from[1] + (g.to[1] - g.from[1]) * m, g.from[2] + wrap(g.to[2] - g.from[2]) * m]; lift = Math.sin(Math.PI * v) * 0.06; if (v >= 1) g.t = -1; }
      g.out.set([g.now[0], lift, g.now[1], g.now[2]], i * 4);
    }
  }
  // for each hand: the last and the next moment it was seen
  const hands = [HAND.left, HAND.right].map(at => { const a = new Int32Array(n).fill(-1), b = new Int32Array(n).fill(-1); for (let i = 0, l = -1; i < n; i++) { if (F[i * W + at]) l = i; a[i] = l; } for (let i = n - 1, l = -1; i >= 0; i--) { if (F[i * W + at]) l = i; b[i] = l; } return { at, a, b }; });
  return { n, size, head, yaw, feet, hands };
}

export function createGhost(F, J, { calm = false, url = 'people.bin?v=2', onReady = () => { }, onError = () => { } } = {}) {
  const group = new THREE.Group(), P = plan(F, J); let fig = null, last = [0, -Infinity];
  const pose = (t, laid) => {
    last = [t, laid]; if (!fig || !P) return; const { B, U, arms } = fig, S = P.size, n = P.n; let i = 0, z = n - 1; while (i < z) { const m = (i + z + 1) >> 1; if (F[m * W] <= t) i = m; else z = m - 1; }
    const j = Math.min(n - 1, i + 1), dt = F[j * W] - F[i * W], v = dt > 0 && dt < 0.5 ? clamp((t - F[i * W]) / dt) : 0, mix = (a, b) => a + (b - a) * v;
    const hp = V().copy(P.head[i].p).lerp(P.head[j].p, v).divideScalar(S), hq = P.head[i].q.clone().slerp(P.head[j].q, v).multiply(FLIP), a = P.yaw[i] + wrap(P.yaw[j] - P.yaw[i]) * v, Y = turn(a), fwd = V(0, 0, 1).applyQuaternion(Y), left = V(1, 0, 0).applyQuaternion(Y);
    const neck = TO_NECK.clone().applyQuaternion(hq).add(hp), b = J ? rowAt(J, BW, t) : -1, seen = (...k) => b >= 0 && k.every(x => J[b + 4 + x * 4] > SEEN), joint = k => V(J[b + 1 + k * 4], J[b + 3 + k * 4], -J[b + 2 + k * 4]).divideScalar(S);
    // the lower the head, the more the back leans and the knees bend
    const low = clamp(NECK.y - neck.y), lean = leanAt(low), down = V(0, -Math.cos(lean), 0).addScaledVector(fwd, -Math.sin(lean));
    if (seen(7, 8)) { const h = joint(7).add(joint(8)).multiplyScalar(0.5).sub(neck).normalize(); if (h.y < -0.3) down.lerp(h, 0.7).normalize(); }
    const hip = neck.clone().addScaledVector(down, TRUNK); hip.y = clamp(hip.y, 0.2, 1.04); const back = neck.clone().sub(hip).normalize(), ax = left.clone().addScaledVector(back, -left.dot(back)).normalize(), T = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ax, back, ax.clone().cross(back)));
    const one = V(1, 1, 1), put = (m, from, to, q) => m.compose(to, q, one).multiply(shift.makeTranslation(-from.x, -from.y, -from.z)); put(B[0], HIP, hip, T); const top = NECK.clone().applyMatrix4(B[0]); put(B[1], NECK, top, hq);
    LEGS.forEach(([A, K, C, bone], s) => {
      const o = P.feet[s].out, foot = V(mix(o[i * 4], o[j * 4]) / S, C.y + mix(o[i * 4 + 1], o[j * 4 + 1]), mix(o[i * 4 + 2], o[j * 4 + 2]) / S), fy = turn(o[i * 4 + 3] + wrap(o[j * 4 + 3] - o[i * 4 + 3]) * v);
      const end = limb([A, K, C], A.clone().applyMatrix4(B[0]), foot, V(0, 0, 1).applyQuaternion(fy).addScaledVector(left, s ? -0.25 : 0.25), Y, B[bone], B[bone + 1]); put(B[bone + 2], C, end, fy);
    });
    arms.forEach((rest, s) => {                                    // 0 = left arm
      const h = P.hands[s], k = s ? -1 : 1, sh = rest[0].clone().applyMatrix4(B[0]), idle = sh.clone().add(V(k * 0.065, -0.63, 0.07).applyQuaternion(Y)), at = r => V(F[r * W + h.at + 1], F[r * W + h.at + 3], -F[r * W + h.at + 2]).divideScalar(S), A = h.a[i], Z = h.b[j]; let hand = idle;
      if (A === i && Z === j) hand = at(i).lerp(at(j), v);
      else { const ta = A < 0 ? Infinity : t - F[A * W], tz = Z < 0 ? Infinity : F[Z * W] - t; if (ta + tz < 1.2) hand = at(A).lerp(at(Z), smooth(0, ta + tz, ta)); else if (Math.min(ta, tz) < 0.6) hand = at(ta < tz ? A : Z).lerp(idle, smooth(0, 0.6, Math.min(ta, tz))); }      // out of sight: the arm sinks to the side
      if (hand !== idle) { const to = V().copy(hand).sub(sh), far = to.length(); to.divideScalar(far || 1); hand.addScaledVector(to, 0.075); sh.addScaledVector(to, clamp(far - 0.585, 0, 0.16)); }      // the headset gives the palm, the arm ends at the fingertips; on a long reach the shoulder comes along
      const pole = seen(1 + s, 3 + s) ? joint(3 + s).sub(joint(1 + s)) : V(k * 0.6, -0.7, -0.35).applyQuaternion(Y); limb(rest, sh, hand, pole, T, B[2 + s * 2], B[3 + s * 2]);
    });
    fig.shadow.position.set(hip.x * S, 0.004, hip.z * S); const since = t - laid; U.uBand.value = calm || since < 0 || since > 1.6 ? -9 : -0.1 + since * 1.35;      // a tile is laid: light runs up the builder
  };
  if (P) fetch(url).then(r => { if (!r.ok) throw new Error('people.bin ' + r.status); return r.arrayBuffer(); }).then(buf => {
    const p = withLegs(readPeople(buf).find(x => x.name === 'adult')), f = contourFigure(p, { value: 0.1 }, BONES); f.U.uRise.value = 9; f.U.uWarm.value = 0.6; f.U.uSize.value = P.size; f.node.scale.setScalar(P.size); f.shadow.material.opacity = 0.9; group.add(f.node, f.shadow);
    fig = { ...f, arms: p.arms.map(m => [V(...m.s), V(...m.e), V(...m.tip)]) }; pose(...last); onReady();
  }).catch(onError);
  return { group, at: pose, get height() { return P ? P.size * (EYE + HAIR) : 0; }, get fig() { return fig; } };
}
