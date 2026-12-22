// Body tracking with the laptop webcam. The picture stays in this page: only 13 joints per moment are saved, never video.
// The body lines itself up with the vault: the Quest and the camera both see the head and the hands.
import * as THREE from 'three';
import { rigidFit } from './core.js?v=7';
import { W, HAND } from './motion.js?v=2';

const LIB = 'https://unpkg.com/@mediapipe/tasks-vision@1.5.0', MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
export const JOINTS = ['head', ...['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'].flatMap(j => ['left_' + j, 'right_' + j])], N = JOINTS.length, BW = 1 + N * 4;      // one row: time, then x y z seen(0..1) per joint
const MARKS = [[2, 5], ...[11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].map(i => [i, i])];                                   // MediaPipe's numbers; the head is the middle of the eyes, as on the Quest
export const BONES = [[1, 2], [1, 3], [3, 5], [2, 4], [4, 6], [1, 7], [2, 8], [7, 8], [7, 9], [9, 11], [8, 10], [10, 12]], SEEN = 0.5;
const joints = marks => MARKS.map(([a, b]) => ['x', 'y', 'z', 'visibility'].map(k => (marks[a][k] + marks[b][k]) / 2));

// ---------- camera ----------
let tracker = null;
const load = () => tracker ??= (async () => {
  const { FilesetResolver, PoseLandmarker } = await import(LIB + '/vision_bundle.mjs'), files = await FilesetResolver.forVisionTasks(LIB + '/wasm');
  const make = delegate => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numPoses: 1 });
  return make('GPU').catch(() => make('CPU'));
})().catch(e => { tracker = null; throw e; });
export function createCamera(video, canvas, { onBody, onStatus }) {
  let stream = null, run = 0;
  const stop = () => { run++; stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; };
  function draw(js) {
    const g = canvas.getContext('2d'), w = canvas.width = video.videoWidth, h = canvas.height = video.videoHeight; if (!js) return;
    g.strokeStyle = g.fillStyle = '#7cc4ff'; g.lineWidth = w / 160; g.lineCap = 'round';
    for (const [a, b] of BONES) if (js[a][3] > SEEN && js[b][3] > SEEN) { g.beginPath(); g.moveTo(js[a][0] * w, js[a][1] * h); g.lineTo(js[b][0] * w, js[b][1] * h); g.stroke(); }
    if (js[0][3] > SEEN) { g.beginPath(); g.arc(js[0][0] * w, js[0][1] * h, w / 60, 0, 7); g.fill(); }
  }
  return {
    get on() { return !!stream; }, stop,
    async start() {
      const mine = ++run, s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
      if (mine !== run) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s; s.getVideoTracks()[0].onended = () => { if (mine === run) { stop(); onStatus('The camera was disconnected.'); } };
      try {
        video.srcObject = s; await video.play(); onStatus('Getting the body tracking ready. The first time takes a moment.'); const t = await load(); let last = -1;
        const step = () => {
          if (mine !== run) return; setTimeout(step, 30); if (video.currentTime === last || !video.videoWidth) return; last = video.currentTime;
          const r = t.detectForVideo(video, performance.now()), js = r.landmarks[0] && joints(r.landmarks[0]), out = i => js[i][3] < SEEN || js[i][0] < 0 || js[i][0] > 1 || js[i][1] > 1; draw(js);
          if (js) onBody(joints(r.worldLandmarks[0]));
          onStatus(!js ? 'I cannot see you.' : out(5) && out(6) ? 'I cannot see your hands.' : out(11) || out(12) ? 'I cannot see your feet. Move the laptop further back.' : 'I can see your whole body.');
        };
        step();
      } catch (e) { if (mine === run) stop(); throw e; }
    },
  };
}

// ---------- saving: beside the headset's recording, under the same id, in pieces of 5 s ----------
export function createBodyRecorder(store, onError) {
  let cur = null, rows = [], saved = 0, old = [], queue = store.recs().then(l => { old = l; }).catch(onError);
  const epoch = () => (performance.timeOrigin + performance.now()) / 1000, now = () => epoch() - cur.base;
  function flush() {
    if (!cur || !rows.length) return; saved = performance.now(); const rec = cur, buf = Float32Array.from(rows).buffer; rows = [];
    queue = queue.then(async () => { const i = await store.count(rec.id); await store.save({ ...rec }, i, buf); }).catch(onError);
  }
  return {
    get on() { return !!cur; },
    // the headset says how far its recording is; the message that travelled fastest is the most exact
    clock(id, t) { if (cur?.id !== id) { flush(); cur = old.find(r => r.id === id) || { id, base: epoch(), off: -Infinity }; saved = performance.now(); } cur.off = Math.max(cur.off, t - now()); },
    add(js) { if (!cur) return; rows.push(now(), ...js.flat()); if (performance.now() - saved > 5000) flush(); },
    stop() { flush(); if (cur) { old = old.filter(r => r.id !== cur.id); old.push(cur); } cur = null; return queue; },
    async load(id) { await queue; const r = (await store.recs()).find(r => r.id === id); return r && { off: r.off, B: await store.frames(id) }; },
    remove: id => store.remove(id),
  };
}

// ---------- into the vault's axes ----------
const LAG = [0, ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap(i => [i * 0.05, -i * 0.05])], v3 = (a, i) => new THREE.Vector3(a[i], a[i + 1], a[i + 2]);
function rowAt(F, w, t, off = 0) {                             // the row nearest to a moment, -1 when none is within 0.15 s
  let a = 0, b = F.length / w - 1; if (b < 0) return -1; while (a < b) { const m = (a + b) >> 1; if (F[m * w] + off < t) a = m + 1; else b = m; }
  if (a && Math.abs(F[(a - 1) * w] + off - t) < Math.abs(F[a * w] + off - t)) a--; return Math.abs(F[a * w] + off - t) < 0.15 ? a * w : -1;
}
const headSeen = (F, o) => F[o + 4] || F[o + 5] || F[o + 6] || F[o + 7], median = l => l.toSorted((a, b) => a - b)[l.length >> 1];
// Returns { J, error, sure }: J has the rows of B in vault axes; error is how far the camera's wrists are from the Quest's hands (m, median).
export function placeBody({ B, off }, F) {
  const n = B.length / BW, every = Math.max(1, Math.floor(n / 1200));
  // from the head to each hand, once as the camera sees it and once as the Quest does: the turn between them is where the camera stands
  const pairs = lag => {
    const P = [], Q = [];
    for (let i = 0; i < n; i += every) {
      const b = i * BW, o = rowAt(F, W, B[b] + off + lag); if (o < 0 || !headSeen(F, o)) continue; const hb = v3(B, b + 1), hq = v3(F, o + 1);
      for (const [j, at] of [[5, HAND.left], [6, HAND.right]]) if (B[b + 4 + j * 4] > SEEN && (F[o + at] === 1 || F[o + at] === 2)) { P.push(v3(B, b + 1 + j * 4).sub(hb)); Q.push(v3(F, o + at + 1).sub(hq)); }
    }
    return [P, Q];
  };
  const turn = (P, Q) => {
    const len = l => l.reduce((s, p) => s + p.length(), 0), k = Math.min(1.4, Math.max(0.7, len(Q) / len(P))), S = P.map(p => p.clone().multiplyScalar(k));
    const { q } = rigidFit([...S, ...S.map(p => p.clone().negate())], [...Q, ...Q.map(p => p.clone().negate())]);                // each pair also mirrored: a turn only, no shift
    return { q, k, d: S.map((p, i) => p.applyQuaternion(q).distanceTo(Q[i])) };
  };
  let best = null;
  for (const lag of LAG) {
    let [P, Q] = pairs(lag); if (P.length < 60) continue; let f = turn(P, Q); const m = median(f.d), keep = f.d.map(d => d < 2.5 * m); P = P.filter((_, i) => keep[i]); Q = Q.filter((_, i) => keep[i]); f = turn(P, Q);
    const error = median(f.d), cost = error * (1 + 0.2 * Math.abs(lag)); if (!best || cost < best.cost) best = { ...f, lag, error, cost, Q };
  }
  if (!best) return null;
  // hands that always pointed the same way leave the turn around that line open
  const d = best.Q.reduce((s, p) => s.add(p), new THREE.Vector3()).normalize(), wide = Math.sqrt(best.Q.reduce((s, p) => s + p.clone().cross(d).lengthSq(), 0) / best.Q.length);
  // measured from the head; the middle value of 5 moments throws out a single wild guess
  const H = new Float32Array(B.length), five = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < N; j++) for (let a = 0; a < 3; a++) {
    five.length = 0; for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k++) five.push(B[k * BW + 1 + j * 4 + a] - B[k * BW + 1 + a]); H[i * BW + 1 + j * 4 + a] = median(five);
  }
  const J = new Float32Array(B.length), p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const b = i * BW, t = B[b] + off + best.lag, o = rowAt(F, W, t); J[b] = t; if (o < 0 || !headSeen(F, o)) continue;             // no head from the Quest: this moment stays empty
    for (let j = 0; j < N; j++) {
      const c = b + 1 + j * 4; let w = 0, x = 0, y = 0, z = 0;                                                                   // smoothed over about 0.1 s
      for (let k = Math.max(0, i - 4); k <= Math.min(n - 1, i + 4); k++) { const e = k * BW, r = e + 1 + j * 4, dt = (B[e] - B[b]) / 0.08, g = Math.exp(-dt * dt / 2) * (B[r + 3] + 0.01); w += g; x += g * H[r]; y += g * H[r + 1]; z += g * H[r + 2]; }
      p.set(x / w, y / w, z / w).multiplyScalar(best.k).applyQuaternion(best.q); J[c] = p.x + F[o + 1]; J[c + 1] = p.y + F[o + 2]; J[c + 2] = p.z + F[o + 3]; J[c + 3] = B[c + 3];
    }
  }
  return { J, error: best.error, sure: best.error < 0.2 && wide > 0.08 };
}
export const bodyJSON = J => ({ columns: ['t_s', ...JOINTS.flatMap(j => ['x', 'y', 'z', 'seen'].map(c => `${j}_${c}`))], rows: Array.from({ length: J.length / BW }, (_, i) => Array.from(J.subarray(i * BW, (i + 1) * BW), v => +v.toFixed(3))) });

// ---------- in the replay ----------
export function createBody(J, toV) {
  const group = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0xcfc6ba, transparent: true, opacity: 0.75 }), cyl = new THREE.CylinderGeometry(0.02, 0.02, 1, 10), up = new THREE.Vector3(0, 1, 0);
  const bones = [...BONES, [0, 1, 2]].map(b => { const m = new THREE.Mesh(cyl, mat); group.add(m); return { b, m }; });                // the last one is the neck: head to the middle of the shoulders
  return { group, at(t) {
    const o = rowAt(J, BW, t), at = j => toV([J[o + 1 + j * 4], J[o + 2 + j * 4], J[o + 3 + j * 4]]);
    for (const { b, m } of bones) {
      m.visible = o >= 0 && b.every(j => J[o + 4 + j * 4] > SEEN); if (!m.visible) continue;
      const A = at(b[0]), B = at(b[1]); if (b.length === 3) B.lerp(at(b[2]), 0.5); const d = B.clone().sub(A), l = d.length(); m.visible = l > 0; m.position.copy(A).add(B).multiplyScalar(0.5); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(up, d.divideScalar(l || 1));
    }
  } };
}
