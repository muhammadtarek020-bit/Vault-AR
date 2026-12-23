// The printed corner piece ("tile holder" in the code): it sits under the right controller and rests on a corner of the tile, so the app knows where the tile is all the time (app.js uses this, tests/holder.test.mjs checks it).
// Tile frame, metres: x across the tile (middle = 0), y from the free end along the tile. The lips touch x = -70 and y = 0: seen from outside with the free end up, the top right corner, z out of the outer face.
import * as THREE from 'three';
import { rigidFit, tileInfo, faceTilt, axisTilt, toV } from './core.js?v=8';
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// touched once with the pencil: the two dimples in the plate (3 mm above the tile), then the two far corners of a 280 mm tile
export const SETUP = [V(-0.06, 0.012, 0.003), V(0.015, 0.085, 0.003), V(0.07, 0.28, 0), V(-0.07, 0.28, 0)];
export const SETUP_MAX_MM = 4;
// pts: those four points as seen from the right controller. M takes tile coordinates to controller coordinates
export function solveHolder(pts) { const { M, rms } = rigidFit(SETUP, pts); return { M, rmsMM: rms * 1000 }; }

// the design place of a tile as a frame, for the corner piece on either end of it
export function slotFrames(t) {
  const { c, n, eL } = tileInfo(t);
  return [[c[0], c[3], eL], [c[1], c[2], eL.clone().negate()]].map(([a, b, y]) =>
    new THREE.Matrix4().makeBasis(y.clone().cross(n), y, n).setPosition(a.clone().add(b).multiplyScalar(0.5)));
}
// how far the held tile is from place t. M moves the design tile to where the tile is now (vault coordinates)
export function deviation(t, H, frame, s) {
  const M = H.clone().multiply(frame.clone().invert()), i = tileInfo(t), R = new THREE.Matrix3().setFromMatrix4(M), turn = v => v.clone().applyMatrix3(R).normalize();
  const mm = Math.max(...i.c.slice(0, 4).map(p => p.distanceTo(p.clone().applyMatrix4(M)))) * 1000;                    // the worst point of a flat tile is always a corner
  const ang = Math.max(Math.abs(faceTilt(turn(i.n)) - faceTilt(i.n)), Math.abs(axisTilt(turn(i.eW)) - axisTilt(i.eW)));
  return { tile: t, M, mm, ang, status: mm <= s.okMM && ang <= s.okDeg ? 'OK' : mm <= s.warnMM && ang <= s.warnDeg ? 'CHECK' : 'FIX' };
}
// the place in the row that the held tile is closest to
export const nearest = (tiles, H, s) => tiles.flatMap(t => slotFrames(t).map(f => deviation(t, H, f, s))).reduce((a, d) => !a || d.mm < a.mm ? d : a, null);

// what to do, in words from where the user stands: the two largest corrections. toWorld: vault (three.js) to room, cam: the headset
export function advice(d, toWorld, cam) {
  const i = tileInfo(d.tile), dir = v => toV(v.toArray()).transformDirection(toWorld), right = V(1, 0, 0).transformDirection(cam).setY(0).normalize(), away = V(0, 1, 0).cross(right);
  const word = v => [['up', v.y], ['down', -v.y], ['right', v.dot(right)], ['left', -v.dot(right)], ['away from you', v.dot(away)], ['towards you', -v.dot(away)]].reduce((a, b) => b[1] > a[1] ? b : a)[0];
  const back = d.M.clone().invert(), mid = i.outC.clone().applyMatrix4(d.M), move = i.outC.clone().sub(mid);
  const L = i.c[0].distanceTo(i.c[1]) / 2, W = i.c[0].distanceTo(i.c[3]) / 2, turn = v => v.clone().transformDirection(back);
  const out = [];
  for (const e of [i.eL, i.eW]) { const m = move.dot(e); out.push([Math.abs(m), word(dir(e.clone().multiplyScalar(Math.sign(m) || 1)))]); }
  const n = move.dot(i.n); out.push([Math.abs(n), n > 0 ? 'out' : 'in']);
  for (const [e, half] of [[i.eL, L], [i.eW, W]]) {                                      // this end must come in or out
    const lift = turn(e).sub(e).dot(i.n) * half, side = lift < 0 ? 1 : -1; out.push([Math.abs(lift), word(dir(e.clone().multiplyScalar(side))) + ' end in']);
  }
  const spin = turn(i.eL).sub(i.eL).dot(i.eW) * L, cw = (spin < 0) === (i.eL.clone().cross(i.eW).dot(i.n) > 0); out.push([Math.abs(spin), cw ? 'turn clockwise' : 'turn anticlockwise']);
  return out.map(([m, t]) => [m * 1000, t]).filter(o => o[0] >= 1.5).sort((a, b) => b[0] - a[0]).slice(0, 2).map(([m, t]) => `${m.toFixed(0)} mm ${t}`).join(' · ');
}

// still for a second? true once, then again only after a new move
export function createStill({ ms = 1000, mm = 2, deg = 0.6 } = {}) {
  let at = null, told = false;
  return {
    step(p, q, now) {
      if (!at || p.distanceTo(at.p) * 1000 > mm || THREE.MathUtils.radToDeg(q.angleTo(at.q)) > deg) { at = { p: p.clone(), q: q.clone(), now }; told = false; return false; }
      if (told || now - at.now < ms) return false;
      return told = true;
    },
    reset() { at = null; told = false; },
  };
}
export const corners3 = d => tileInfo(d.tile).c.slice(0, 3).map(p => p.applyMatrix4(d.M));      // three corners, so the check does not claim that the tile's flatness was measured
