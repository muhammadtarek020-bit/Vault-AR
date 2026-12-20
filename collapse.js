// Catalan Vault AR – the failure film on the laptop: the vault opens at its 4 hinges and folds, then the loose tiles fall and come to rest.
// Where it opens and how it starts to fold come from analysis.js (mechanism); the fall after that is only an illustration, in slow motion.
import * as THREE from 'three';
const WAIT = 0.9, FOLD = 2.6, G = 4, SETTLE = 0.3, Z = new THREE.Vector3(0, 0, 1);

// blocks: [{ mesh (drawn at its place in the vault), c: centre, flat: angle of its upper face, k: position along the arch in joints, half: [x, z], t: thickness }]
export function makeCollapse(blocks, mech, rods, calm) {
  const rest = [], bodies = blocks.map(b => ({ ...b, th: 0, p: [b.c.x, b.c.y], loose: mech.at(0.001).of(Math.ceil(b.k)).th !== 0, landed: -1 }));
  let t = 0, a = 0, falling = false;
  const put = (b, th, x, y) => { b.th = th; b.p = [x, y]; b.mesh.quaternion.setFromAxisAngle(Z, th); b.mesh.position.set(x - b.c.x * Math.cos(th) + b.c.y * Math.sin(th), y - b.c.x * Math.sin(th) - b.c.y * Math.cos(th), 0); };
  const fold = angle => {
    const pose = mech.at(angle); if (!pose) return;
    for (const b of bodies) { const m = pose.of(Math.ceil(b.k)), [x, y] = mech.put(m, [b.c.x, b.c.y]); put(b, m.th, x, y); }
    rods.forEach((r, i) => { r.position.x = pose.pts[i][0]; r.position.y = pose.pts[i][1]; });
  };
  const ground = b => rest.reduce((h, r) => Math.abs(r.x - b.p[0]) < r.hx + b.half[0] - 0.03 && Math.abs(r.z - b.c.z) < r.hz + b.half[1] - 0.01 ? Math.max(h, r.top) : h, 0);
  const film = {
    done: false, get phase() { return falling ? 'fall' : t < WAIT ? 'hinges' : 'fold'; },
    step(dt) {
      if (film.done) return; t += dt;
      if (calm) { fold(mech.max); film.done = true; return; }                            // no movement wanted: only the folded shape is shown
      if (!falling) {
        const u = Math.min(1, Math.max(0, (t - WAIT) / FOLD)), before = bodies.map(b => [b.th, ...b.p]); fold(a = mech.max * u * u);
        if (u < 1 || dt <= 0) return;
        falling = true; rods.forEach(r => { r.visible = false; });
        const back = 0.02, end = bodies.map(b => [b.th, ...b.p]); fold(mech.max * (1 - back) ** 2);
        bodies.forEach((b, i) => { const v = [b.th, ...b.p].map((x, j) => (end[i][j] - x) / (back * FOLD)); [b.w, b.vx, b.vy] = v; put(b, ...end[i]); });
        return;
      }
      let busy = false;
      for (const b of bodies) {
        if (!b.loose) continue;
        if (b.landed < 0) {
          busy = true; b.vy -= G * dt; let y = b.p[1] + b.vy * dt; const x = b.p[0] + b.vx * dt, th = b.th + b.w * dt, low = ground(b);
          const reach = Math.abs(Math.sin(b.flat + th)) * b.t / 2 + Math.abs(Math.cos(b.flat + th)) * b.half[0];   // how far its lowest corner hangs below its middle
          if (y - reach <= low) { y = low + reach; b.landed = 0; b.from = [th, y]; b.to = [Math.round((b.flat + th - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2 - b.flat, low + b.t / 2]; rest.push({ x, z: b.c.z, hx: b.half[0], hz: b.half[1], top: low + b.t }); }
          put(b, th, x, y);
        } else if (b.landed < SETTLE) {
          busy = true; b.landed += dt; const f = Math.min(1, b.landed / SETTLE) ** 2; put(b, b.from[0] + (b.to[0] - b.from[0]) * f, b.p[0], b.from[1] + (b.to[1] - b.from[1]) * f);
        }
      }
      film.done = !busy;
    },
  };
  return film;
}
