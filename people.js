// Three life-size people drawn in thin horizontal slices, beside the vault: they show its size, notice you, and each answers a touch.
// The shapes come ready-made from people.bin (tools/make-people.mjs). Everything here is in the vault's own metres.
import * as THREE from 'three';
import { toV } from './core.js?v=8';
const V = (...a) => new THREE.Vector3(...a), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const f = clamp((x - a) / (b - a)); return f * f * (3 - 2 * f); };
const LINE = 0.014, UP = 0.275, LO = 0.385;                      // m between two slices; upper arm, forearm with hand
const CREAM = 'vec3(1., .965, .91)', DARK = 'vec3(.10, .07, .05)';
// where each one stands and how the arms rest (tip and elbow direction, in the figure's own frame; first arm = +x side)
const CAST = {
  adult: { at: [-1.62, -0.25], turn: 1.15, girth: 0.3, long: 6.4, rest: [[0.235, 0.76, 0.07], [-0.235, 0.76, 0.05]], elbow: [[0.4, -0.2, -1], [-0.4, -0.2, -1]] },
  child: { at: [0.0, -0.45], turn: 0.15, girth: 0.32, long: 6.2, rest: [[0.23, 0.77, 0.05], [-0.23, 0.77, 0.05]], elbow: [[0.4, -0.2, -1], [-0.4, -0.2, -1]] },
  builder: { at: [1.76, -0.45], turn: -Math.PI / 2, girth: 0.4, long: 6.2, rest: [[0.09, 0.9, 0.5], [-0.09, 0.9, 0.5]], elbow: [[0.5, -1, 0], [-0.5, -1, 0]] },
};
const ORDER = ['child', 'adult', 'builder'];

export function readPeople(buf) {
  const n = new DataView(buf).getUint32(0, true), info = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); let o = 4 + n;
  const take = (T, count) => { const a = new T(buf, o, count); o += a.byteLength; return a; };
  return info.map(p => { const pos = take(Int16Array, p.points * 4), normal = take(Int8Array, p.points * 4), bone = take(Uint8Array, p.points * 4), index = take(Uint16Array, p.corners); o = Math.ceil(o / 4) * 4; return { ...p, pos, normal, bone, index }; });
}
// two straight bones from the shoulder to the hand; `up` and `lo` move the arm as it was modelled (stretched out) into place
const q1 = new THREE.Quaternion(), d1 = V(), d2 = V(), side = V(), tmpM = new THREE.Matrix4();
export function bendArm(arm, shoulder, hand, elbow, up, lo) {
  const s = V(...arm.s), rest = V(...arm.e).sub(s).normalize(), to = d1.copy(hand).sub(shoulder), far = clamp(to.length(), LO - UP + 0.02, UP + LO - 0.002); to.normalize();
  const along = (UP * UP - LO * LO + far * far) / (2 * far), out = Math.sqrt(Math.max(0, UP * UP - along * along));
  side.copy(elbow).addScaledVector(to, -elbow.dot(to)).normalize();
  const e = V().copy(shoulder).addScaledVector(to, along).addScaledVector(side, out), tip = V().copy(shoulder).addScaledVector(to, far);
  const set = (m, from, a, b) => { q1.setFromUnitVectors(rest, d2.copy(b).sub(a).normalize()); m.makeRotationFromQuaternion(q1).setPosition(a).multiply(tmpM.makeTranslation(-from[0], -from[1], -from[2])); };
  set(up, arm.s, shoulder, e); set(lo, arm.e, e, tip); return tip;
}
// the tile's box and its true place in the vault
export function tilePlace(t) {
  const c = t.c.map(toV), x = c[1].clone().sub(c[0]), y = c[3].clone().sub(c[0]), z = c[4].clone().sub(c[0]), size = V(x.length(), y.length(), z.length());
  x.normalize(); y.addScaledVector(x, -x.dot(y)).normalize(); z.crossVectors(x, y);
  return { size, pos: c.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / 8), quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)) };
}

const VERT = bones => `
attribute vec4 bone; uniform mat4 uB[${bones}]; uniform float uRise, uBreath, uSize, uNeck; varying vec3 vP, vN, vE;
void main() {
  mat4 m = uB[int(bone.x + .5)] * bone.z + uB[int(bone.y + .5)] * (1. - bone.z);
  vec3 r = position * 3.2767, p = (m * vec4(r, 1.)).xyz, n = normalize(mat3(m) * normal);
  p += n * uBreath * exp(-pow((r.y - uNeck + .24) / .13, 2.)) * (bone.x < .5 ? 1. : 0.);
  p += n * .045 * smoothstep(uRise - .22, uRise, p.y * uSize);                  // the newest slices arrive a little wide, then settle
  vP = p; vN = normalize(normalMatrix * n); vec4 v = modelViewMatrix * vec4(p, 1.); vE = v.xyz; gl_Position = projectionMatrix * v;
}`;
const FRAG = `
uniform float uRise, uSize, uWarm, uBand, uDim; uniform vec4 uHand[2]; varying vec3 vP, vN, vE;
void main() {
  float y = vP.y * uSize; if (y > uRise) discard;
  float open = 0., s = y;
  for (int i = 0; i < 2; i++) { vec3 d = (vP - uHand[i].xyz) * uSize; float g = uHand[i].w * exp(-dot(d, d) / .034); s -= .7 * g * d.y; open = max(open, g); }   // the slices part around a hand
  float lit = .5 + .5 * dot(normalize(vN), normalize(vec3(-.45, .75, .5))), half_ = mix(.05, .28, lit * lit) * (1. - .45 * open);                    // slices swell where the light falls, like an engraving: that gives the body its volume
  float c = s / ${LINE}, w = fwidth(c), l = 1. - smoothstep(half_, half_ + w * 1.2, abs(fract(c) - .5));
  l = mix(l, 2. * half_ + .12, smoothstep(.28, .5, w));                        // far away the lines melt into one calm shape instead of shimmering
  float rim = 1. - abs(dot(normalize(vN), normalize(vE))), edge = exp(-(uRise - y) / .05), band = exp(-pow((y - uBand) / .06, 2.));
  float a = l * clamp(.6 + .3 * rim + .25 * uWarm + .4 * open + edge + .5 * band, 0., 1.), back = uDim + .16 * pow(rim, 3.) + .10 * band;
  gl_FragColor = vec4(mix(${DARK}, ${CREAM}, a / max(a, back + .001) * step(back, a) + .5 * band * (1. - l)), max(a, back));
}`;
const ARCH_FRAG = `
uniform float uFront, uFade; uniform vec2 uFrom; varying vec2 vS;
void main() {
  float c = vS.x / ${(LINE * 1.45).toFixed(4)}, w = fwidth(c), l = mix(1. - smoothstep(.13, .13 + w * 1.2, abs(fract(c) - .5)), .3, smoothstep(.4, .8, w));
  float d = length(vS - uFrom), k = d - uFront, a = k > 0. ? exp(-k * k / .0012) : max(exp(-k * k / .02), .42 * exp(k * .55));
  gl_FragColor = vec4(${CREAM}, a * uFade * (l + .10));
}`;

function label(text) {                                           // a number that always faces you
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  g.font = '500 76px Geist, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.fillStyle = '#fff6ea'; g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = 14; g.fillText(text, 256, 90);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, opacity: 0, depthWrite: false })); s.scale.set(0.44, 0.11, 1); s.renderOrder = 8; return s;
}
const thin = pts => { const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xfff6ea, transparent: true, opacity: 0, depthWrite: false })); l.renderOrder = 7; return l; };
function softShadow(r) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), k = g.createRadialGradient(64, 64, 0, 64, 64, 64); k.addColorStop(0, 'rgba(0,0,0,.5)'); k.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = k; g.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, depthWrite: false })); m.position.y = 0.004; return m;
}

// one person drawn as slices: a hidden solid body, so the far side does not show through, and the lines on it. B moves its parts
export function contourFigure(p, uDim, bones = 6) {
  const g = new THREE.BufferGeometry(), B = Array.from({ length: bones }, () => new THREE.Matrix4()), node = new THREE.Group();
  // positions are stored in tenths of a millimetre: 32767 -> 3.2767 m
  const at = (a, size, norm) => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(a, 4), size, 0, norm);
  g.setAttribute('position', at(p.pos, 3, true)); g.setAttribute('normal', at(p.normal, 3, true)); const b = new Float32Array(p.bone); for (let i = 2; i < b.length; i += 4) b[i] /= 255; g.setAttribute('bone', new THREE.BufferAttribute(b, 4)); g.setIndex(new THREE.BufferAttribute(p.index, 1));
  const U = { uB: { value: B }, uRise: { value: 0 }, uBreath: { value: 0 }, uSize: { value: p.scale }, uNeck: { value: p.neck[1] }, uWarm: { value: 0 }, uBand: { value: -9 }, uDim, uHand: { value: [new THREE.Vector4(), new THREE.Vector4()] } };
  const solid = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT(bones), fragmentShader: 'uniform float uRise, uSize; varying vec3 vP, vN, vE; void main() { if (vP.y * uSize > uRise) discard; gl_FragColor = vec4(0.); }', colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  const lines = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT(bones), fragmentShader: FRAG, transparent: true, depthWrite: false }));
  solid.renderOrder = 5; lines.renderOrder = 6; solid.frustumCulled = lines.frustumCulled = false;
  node.add(solid, lines); return { node, U, B, shadow: softShadow(p.name === 'builder' ? 0.55 : 0.36) };
}

// calm: no movement (reduced motion). dim: how dark the space between the slices is – more in a bright real room
export function createPeople(data, { calm = false, dim = 0.1, url = 'people.bin?v=2' } = {}) {
  const group = new THREE.Group(); group.visible = false;
  const { crown_m: crown, catenary_a_m: A, half_span_m: half } = data.profile, all = data.tiles.flatMap(t => t.c), top = Math.max(...all.map(p => p[2])), deep = Math.max(...all.map(p => p[1]));
  const under = x => crown - A * (Math.cosh(x / A) - 1);
  const people = {}, uDim = { value: dim }; let loading = null, want = false, last = 0, showT = 0, tour = 0, held = null;
  const api = { group, people, hover: null, get on() { return want; }, onError: () => { } };

  // the vault's own slices, just inside and just outside the tiles: dark until the child touches the top
  const arch = (() => {
    const pos = [], uv = [], ix = [], N = 96;
    for (const off of [-0.019, 0.02]) { const b = pos.length / 3; for (let i = 0; i <= N; i++) { const x = -half + 2 * half * i / N, n = Math.hypot(1, Math.sinh(x / A)), s = A * Math.sinh(x / A); for (const z of [0, deep]) { pos.push(x + off * Math.sinh(x / A) / n, under(x) + off / n, -z); uv.push(s, z); } if (i < N) { const k = b + i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uFront: { value: 0 }, uFade: { value: 0 }, uFrom: { value: new THREE.Vector2() } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vS; void main() { vS = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: ARCH_FRAG }));
    m.renderOrder = 4; m.visible = false; group.add(m); return m;
  })();

  function build(p) {
    const cast = CAST[p.name], { node, U, B, shadow } = contourFigure(p, uDim);
    node.position.set(cast.at[0], 0, cast.at[1]); node.rotation.y = cast.turn; node.scale.setScalar(p.scale);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(cast.girth, cast.girth, p.top, 10).translate(0, p.top / 2, 0)); hit.visible = false; hit.userData.person = p.name;      // only for pointing, never drawn
    shadow.position.x = cast.at[0]; shadow.position.z = cast.at[1]; node.add(hit); group.add(node, shadow);
    const tall = p.top * p.scale, me = { name: p.name, p, cast, node, U, B, hit, shadow, tall, near: 0, t: -1, yaw: 0, pitch: 0, touched: [false, false], tips: [V(), V()], phase: ORDER.indexOf(p.name) * 1.9 };
    node.updateMatrix(); me.inv = node.matrix.clone().invert();
    if (p.name !== 'builder') { const x = cast.at[0] - (p.name === 'child' ? 0.3 : 0.36), z = cast.at[1]; me.rule = thin([V(x, 0, z), V(x, tall, z), V(x - 0.03, 0, z), V(x + 0.03, 0, z), V(x - 0.03, tall, z), V(x + 0.03, tall, z)]); me.size = label(`${tall.toFixed(2)} m`); p.name === 'child' ? me.size.position.set(x - 0.17, tall * 0.55, z) : me.size.position.set(x, tall + 0.08, z); group.add(me.rule, me.size); }
    if (p.name === 'child') { const s = V(p.arms[0].s[0], p.arms[0].s[1] + 0.045, p.arms[0].s[2]).applyMatrix4(node.matrix), x = s.x; me.goal = V(x, under(x) - 0.02 * p.scale, s.z); arch.material.uniforms.uFrom.value.set(A * Math.sinh(x / A), -s.z); }
    if (p.name === 'adult') {                                     // the hand that is free shows how high the vault is, a thin line carries it across
      const s = V(...p.arms[1].s).applyMatrix4(node.matrix), to = V(0, top, -deep / 2), d = to.clone().sub(s).setY(0).normalize(); me.goal = s.clone().addScaledVector(d, 0.5).setY(top); me.level = thin([me.goal, to]); me.level.geometry.setDrawRange(0, 2); me.levelEnds = [me.goal.clone(), to]; me.high = label(`${top.toFixed(2)} m`); me.high.position.copy(me.goal).lerp(to, 0.5).add(V(0, 0.08, 0)); group.add(me.level, me.high);
    }
    if (p.name === 'builder') { me.tile = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xb5674a, roughness: 0.9, transparent: true, opacity: 0 })); me.tile.renderOrder = 7; group.add(me.tile); }
    people[p.name] = me;
  }
  const load = () => loading ||= fetch(url).then(r => { if (!r.ok) throw new Error('people.bin ' + r.status); return r.arrayBuffer(); }).then(b => { readPeople(b).forEach(build); }).catch(e => { loading = null; want = false; api.onError(e); });
  api.show = on => { if (on === want) return loading || Promise.resolve(); want = on; if (on) { showT = 0; tour = 0; } return on ? load() : Promise.resolve(); };
  api.play = name => { const m = people[name]; if (!m || !want || m.t >= 0) return false; m.t = 0; tour = 9; if (name === 'builder') aimTile(m); return true; };   // touching one ends the opening tour
  let row = 1;
  function aimTile(m) { const free = data.tiles.filter(t => t.row === row), places = (free.length ? free : data.tiles).map(tilePlace); m.place = places.sort((a, b) => a.pos.distanceToSquared(m.node.position) - b.pos.distanceToSquared(m.node.position))[0]; }

  // eye: where you look from, hands: points in the room, ray: what you point with, quiet: step aside (a check is running)
  const eye = V(), look = V(), box = V(), P = V(), pole = V(), shoulder = V(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), eul = new THREE.Euler(0, 0, 0, 'YXZ'), inv = new THREE.Matrix4(), HOLD = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, Math.PI / 2));
  api.update = (now, camera, { hands = [], ray = null, row: r = 1, quiet = false } = {}) => {
    const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; row = r; api.hover = null;
    const there = want && !quiet && Object.keys(people).length; if (!there && !group.visible) return;
    group.visible = true; group.updateWorldMatrix(true, false); inv.copy(group.matrixWorld).invert(); camera.getWorldPosition(eye).applyMatrix4(inv);
    if (there) showT += dt; const T = calm ? 0 : now / 1000;
    if (ray && there) { const h = ray.intersectObjects(Object.values(people).map(m => m.hit), false)[0]; if (h) { api.hover = h.object.userData.person; held = h; } }
    if (there && !calm && tour < 3 && showT > 3.4 && ORDER.every(n => people[n].t < 0)) { const m = people[ORDER[tour]], k = tour; api.play(m.name); tour = k + 1; }       // each shows once what it can do
    let any = false;
    for (const m of Object.values(people)) {
      const { p, cast, U, B } = m, i = ORDER.indexOf(m.name), full = m.tall + 0.35, begin = i * 0.35;
      const goal = there && showT > begin ? full : -0.05; U.uRise.value = calm ? goal : goal > U.uRise.value ? Math.min(goal, U.uRise.value + dt * 0.85) : Math.max(goal, U.uRise.value - dt * 2.6);
      const seen = clamp(U.uRise.value / m.tall); if (U.uRise.value > 0) any = true; m.node.visible = U.uRise.value > 0; m.shadow.material.opacity = seen;
      if (m.t >= 0) { m.t += dt; if (m.t > cast.long || !there) m.t = -1; }
      // hands: the slices part around them, a touch starts the figure's moment
      let close = api.hover === m.name ? 1 : 0;
      for (let k = 0; k < 2; k++) {
        const u = U.uHand.value[k]; let s = 0;
        if (hands[k]) { P.copy(hands[k]).applyMatrix4(inv).applyMatrix4(m.inv); const d = Math.hypot(P.x, P.z) * p.scale, inside = P.y > 0 && P.y < p.top + 0.05; if (inside && d < 0.5) { close = 1; s = 1; } const now = inside && d < 0.17; if (now && !m.touched[k] && there && seen === 1) api.play(m.name) && api.onTouch?.(k); m.touched[k] = now; }
        else if (k === 0 && api.hover === m.name) { P.copy(held.point).applyMatrix4(inv).applyMatrix4(m.inv); P.x *= 0.35; P.z *= 0.35; s = 1; }
        if (s) { if (u.w < 0.02) u.set(P.x, P.y, P.z, u.w); else { const f = Math.min(1, dt * 14); u.x += (P.x - u.x) * f; u.y += (P.y - u.y) * f; u.z += (P.z - u.z) * f; } }
        u.w += (s - u.w) * Math.min(1, dt * 7);
      }
      const away = eye.distanceTo(m.node.position); if (away < 1.5) close = 1;
      m.near += (close - m.near) * Math.min(1, dt * 5); U.uWarm.value = m.near;
      // the moment: 0 rest … 1 full
      const e = m.t < 0 ? 0 : calm ? 1 : smooth(0, 1.25, m.t) * (1 - smooth(cast.long - 1.3, cast.long, m.t)); U.uBand.value = m.t >= 0 && !calm ? -0.1 + m.t * 1.35 : -9;
      U.uBreath.value = calm ? 0 : 0.0035 * Math.sin(T * 1.35 + m.phase);
      // head: at you when you are close, else at the vault, with a glance at you now and then
      const you = Math.max(m.near, calm ? 0 : smooth(0.55, 0.8, Math.sin(T * 0.37 + m.phase * 2.1))) * (m.t >= 0 && m.t < cast.long - 1.6 ? 0.15 : 1);
      if (m.name === 'child') look.copy(m.goal).y += 0.05; else if (m.name === 'adult') look.set(0, top * 0.8, -0.5); else look.copy(m.tile.position);
      const face = to => { P.copy(to).applyMatrix4(m.inv).sub(box.set(...p.neck)).add(box.set(0, -0.15, 0)); return [clamp(Math.atan2(P.x, P.z), -1.1, 1.1), clamp(-Math.atan2(P.y, Math.hypot(P.x, P.z)), -0.62, 0.3)]; };
      const v = face(look), y = face(eye); if (m.name === 'child' && m.t < 0) v[1] = Math.max(v[1], -0.2);
      const f = calm ? 1 : Math.min(1, dt * 3.2); m.yaw += (v[0] + (y[0] - v[0]) * you - m.yaw) * f; m.pitch += (v[1] + (y[1] - v[1]) * you - m.pitch) * f;
      const sway = calm ? 0 : 0.008 * Math.sin(T * 0.6 + m.phase); B[0].makeRotationZ(sway);
      B[1].makeTranslation(...p.neck).multiply(tmpM.makeRotationFromEuler(eul.set(m.pitch, m.yaw, 0))).multiply(tmpM.makeTranslation(-p.neck[0], -p.neck[1], -p.neck[2])).premultiply(B[0]);
      for (let k = 0; k < 2; k++) {
        const arm = p.arms[k], mine = m.goal && k === (m.name === 'child' ? 0 : 1); shoulder.set(...arm.s); P.set(...cast.rest[k]); pole.set(...cast.elbow[k]); if (!calm) P.y += 0.004 * Math.sin(T * 1.35 + m.phase);
        if (mine && e) { shoulder.y += (m.name === 'child' ? 0.045 : 0.01) * e; look.copy(m.goal).applyMatrix4(m.inv); box.copy(P).lerp(look, e); const swing = Math.sin(Math.PI * e) * 0.22; box.z += swing; P.copy(box); pole.lerp(box.set(arm.s[0] > 0 ? 1 : -1, -0.35, 0.1), e); }
        if (m.name === 'builder' && e) P.z += 0.05 * e, P.y += 0.05 * e;
        bendArm(arm, shoulder, P, pole, B[2 + k * 2], B[3 + k * 2]); B[2 + k * 2].premultiply(B[0]); B[3 + k * 2].premultiply(B[0]);
      }
      for (const l of [m.size, m.high]) if (l) { const k = clamp(eye.distanceTo(l.position) / 2.4, 1, 2.4); l.scale.set(0.44 * k, 0.11 * k, 1); }        // readable from across the room
      if (m.rule) { m.rule.material.opacity = 0.75 * m.near * seen; m.size.material.opacity = m.near * seen; }
      if (m.name === 'child') { const w = m.t < 0 ? 0 : m.t - 1.15; arch.visible = w > 0; arch.material.uniforms.uFront.value = calm ? 9 : w * 0.95; arch.material.uniforms.uFade.value = calm ? 0.8 : 1 - smooth(3.4, 5, w); }
      if (m.name === 'adult') { const f = m.t < 0 ? 0 : calm ? 1 : smooth(1.1, 2.3, m.t), o = m.t < 0 ? 0 : calm ? 1 : 1 - smooth(cast.long - 1.5, cast.long - 0.9, m.t), a = m.level.geometry.attributes.position; P.copy(m.levelEnds[0]).lerp(m.levelEnds[1], f); a.setXYZ(1, P.x, P.y, P.z); a.needsUpdate = true; m.level.material.opacity = 0.9 * o * (f > 0 ? 1 : 0); m.high.material.opacity = o * smooth(0.7, 1, f); m.level.frustumCulled = false; }
      if (m.name === 'builder') {
        if (!m.place) aimTile(m); const h = P.set(0, 0.935, 0.44).applyMatrix4(m.node.matrix), k = m.t < 0 ? 0 : calm ? 1 : smooth(0.35, 2.7, m.t), to = m.place.pos, tile = m.tile;
        const mid = box.copy(h).lerp(to, 0.5); mid.y = Math.max(h.y, to.y) + 0.35 + 0.18 * h.distanceTo(to);                                          // over the vault, never through it
        tile.position.copy(h).multiplyScalar((1 - k) ** 2).addScaledVector(mid, 2 * k * (1 - k)).addScaledVector(to, k * k); tile.quaternion.slerpQuaternions(HOLD, m.place.quat, k); tile.scale.copy(m.place.size).multiplyScalar(1 + 0.03 * k);
        const back = m.t < 0 ? smooth(0, 0.5, (m.idle = (m.idle ?? 0) + dt)) : (m.idle = 0, 1 - smooth(cast.long - 0.9, cast.long - 0.2, m.t)); tile.material.opacity = seen < 1 ? smooth(0.7, 1, seen) : calm ? 1 : back; tile.visible = tile.material.opacity > 0.01;
        tile.material.emissive.setRGB(0.5, 0.32, 0.22).multiplyScalar(k * (0.35 + 0.65 * Math.exp(-Math.max(0, m.t - 2.7) * 1.6)));
      }
    }
    if (!any && !there) { group.visible = false; arch.visible = false; }
  };
  return api;
}
