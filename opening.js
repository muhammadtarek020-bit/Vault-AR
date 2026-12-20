// The opening: a line of light draws the vault, its tiles burst out as the logo appears in the middle, Immerse gathers the tiles, the headset appears out of the dark and its laser builds the vault with the text beside it.
// studio.js runs the clock; this file holds what is drawn only during the opening. Everything here is removed afterwards.
import * as THREE from 'three';
import { makeHeadset } from './headset.js?v=1';

const soft = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
// the light the glossy parts mirror: soft boxes in a black studio
function softboxes(renderer) {
  const s = new THREE.Scene(), box = (hex, power, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  box('#fff6ea', 3.2, 6, 2.4, 0, 5, 0); box('#cfe6ff', 1.8, 2, 5, -5, 2, 2); box('#ffe2c4', 1.6, 2, 5, 5, 2, 0); box('#ffffff', 0.5, 6, 2, 0, 2, 6); box('#15181c', 1, 12, 12, 0, -6, 0);
  const gen = new THREE.PMREMGenerator(renderer), t = gen.fromScene(s, 0.035).texture; gen.dispose(); return t;
}

const LINES = [                                                                        // seconds after Begin · text
  [0.6, 'Before the drawing, there was the hand.'],
  [3.7, 'Before the arch, a single tile.'],
  [6.6, 'Now light guides them both.'],
  [8.8, 'One tile at a time.'],
  [11.2, 'Every millimetre compared.'],
];
// the logo: an M of two vaults. Both are laid tile by tile, then the tiles of the left one grow together until it is solid: the design becomes the real vault
const MARK = `<svg class="mark" viewBox="0 0 80 68" role="img" aria-label="Logo: an M made of two vaults, one solid, one of tiles"><defs><clipPath id="mkBand"><path d="M0 68V23a23 23 0 0 1 46 0V68H34V23a11 11 0 0 0-22 0V68Z"/></clipPath>
      <mask id="mkA" maskUnits="userSpaceOnUse" x="0" y="0" width="80" height="68"><path class="lay" pathLength="1" d="M6 69V23a17 17 0 0 1 34 0V69"/></mask>
      <mask id="mkB" maskUnits="userSpaceOnUse" x="0" y="0" width="80" height="68"><path class="lay" pathLength="1" d="M40 69V23a17 17 0 0 1 34 0V69"/><path d="M6 70V23a17 17 0 0 1 34 0V70" fill="none" stroke="#000" stroke-width="15.6"/></mask></defs>
      <g clip-path="url(#mkBand)"><g mask="url(#mkA)"><path class="set" d="M0 68L0 57.59L3.17 57.59L3.17 68ZM0 56.34L0 46.56L3.17 46.56L3.17 56.34ZM0 45.31L0 35.53L3.17 35.53L3.17 45.31ZM0 34.28L0 24.5L3.17 24.5L3.17 34.28ZM0 23.25L0 23A23 23 0 0 1 3.52 10.77L6.2 12.45A19.83 19.83 0 0 0 3.17 23L3.17 23.25ZM4.47 9.37A23 23 0 0 1 14.87 1.48L15.99 4.45A19.83 19.83 0 0 0 7.02 11.25ZM16.47 0.95A23 23 0 0 1 29.53 0.95L28.63 3.98A19.83 19.83 0 0 0 17.37 3.98ZM31.13 1.48A23 23 0 0 1 41.53 9.37L38.98 11.25A19.83 19.83 0 0 0 30.01 4.45ZM42.48 10.77A23 23 0 0 1 46 23L46 23.25L42.83 23.25L42.83 23A19.83 19.83 0 0 0 39.8 12.45ZM46 24.5L46 34.28L42.83 34.28L42.83 24.5ZM46 35.53L46 45.31L42.83 45.31L42.83 35.53ZM46 46.56L46 56.34L42.83 56.34L42.83 46.56ZM46 57.59L46 68L42.83 68L42.83 57.59ZM4.42 68L4.42 63.11L7.58 63.11L7.58 68ZM4.42 61.86L4.42 52.08L7.58 52.08L7.58 61.86ZM4.42 50.83L4.42 41.05L7.58 41.05L7.58 50.83ZM4.42 39.8L4.42 30.02L7.58 30.02L7.58 39.8ZM4.42 28.77L4.42 23A18.58 18.58 0 0 1 4.93 18.65L8.01 19.39A15.42 15.42 0 0 0 7.58 23L7.58 28.77ZM5.3 17.34A18.58 18.58 0 0 1 11.23 8.62L13.24 11.07A15.42 15.42 0 0 0 8.32 18.3ZM12.32 7.79A18.58 18.58 0 0 1 22.32 4.43L22.43 7.59A15.42 15.42 0 0 0 14.14 10.38ZM23.68 4.43A18.58 18.58 0 0 1 33.68 7.79L31.86 10.38A15.42 15.42 0 0 0 23.57 7.59ZM34.77 8.62A18.58 18.58 0 0 1 40.7 17.34L37.68 18.3A15.42 15.42 0 0 0 32.76 11.07ZM41.07 18.65A18.58 18.58 0 0 1 41.58 23L41.58 28.77L38.42 28.77L38.42 23A15.42 15.42 0 0 0 37.99 19.39ZM41.58 30.02L41.58 39.8L38.42 39.8L38.42 30.02ZM41.58 41.05L41.58 50.83L38.42 50.83L38.42 41.05ZM41.58 52.08L41.58 61.86L38.42 61.86L38.42 52.08ZM41.58 63.11L41.58 68L38.42 68L38.42 63.11ZM8.83 68L8.83 57.59L12 57.59L12 68ZM8.83 56.34L8.83 46.56L12 46.56L12 56.34ZM8.83 45.31L8.83 35.53L12 35.53L12 45.31ZM8.83 34.28L8.83 24.5L12 24.5L12 34.28ZM8.83 23.25L8.83 23A14.17 14.17 0 0 1 11 15.47L13.68 17.15A11 11 0 0 0 12 23L12 23.25ZM11.59 14.61A14.17 14.17 0 0 1 17.99 9.75L19.11 12.71A11 11 0 0 0 14.14 16.48ZM18.98 9.42A14.17 14.17 0 0 1 27.02 9.42L26.12 12.45A11 11 0 0 0 19.88 12.45ZM28.01 9.75A14.17 14.17 0 0 1 34.41 14.61L31.86 16.48A11 11 0 0 0 26.89 12.71ZM35 15.47A14.17 14.17 0 0 1 37.17 23L37.17 23.25L34 23.25L34 23A11 11 0 0 0 32.32 17.15ZM37.17 24.5L37.17 34.28L34 34.28L34 24.5ZM37.17 35.53L37.17 45.31L34 45.31L34 35.53ZM37.17 46.56L37.17 56.34L34 56.34L34 46.56ZM37.17 57.59L37.17 68L34 68L34 57.59Z"/></g></g><g mask="url(#mkB)"><path d="M34 68L34 23A23 23 0 0 1 48.87 1.48L49.99 4.45A19.83 19.83 0 0 0 37.17 23L37.17 68ZM50.47 0.95A23 23 0 0 1 63.53 0.95L62.63 3.98A19.83 19.83 0 0 0 51.37 3.98ZM65.13 1.48A23 23 0 0 1 75.53 9.37L72.98 11.25A19.83 19.83 0 0 0 64.01 4.45ZM76.48 10.77A23 23 0 0 1 80 23L80 23.25L76.83 23.25L76.83 23A19.83 19.83 0 0 0 73.8 12.45ZM80 24.5L80 34.28L76.83 34.28L76.83 24.5ZM80 35.53L80 45.31L76.83 45.31L76.83 35.53ZM80 46.56L80 56.34L76.83 56.34L76.83 46.56ZM80 57.59L80 68L76.83 68L76.83 57.59ZM38.42 68L38.42 23A18.58 18.58 0 0 1 56.32 4.43L56.43 7.59A15.42 15.42 0 0 0 41.58 23L41.58 68ZM57.68 4.43A18.58 18.58 0 0 1 67.68 7.79L65.86 10.38A15.42 15.42 0 0 0 57.57 7.59ZM68.77 8.62A18.58 18.58 0 0 1 74.7 17.34L71.68 18.3A15.42 15.42 0 0 0 66.76 11.07ZM75.07 18.65A18.58 18.58 0 0 1 75.58 23L75.58 28.77L72.42 28.77L72.42 23A15.42 15.42 0 0 0 71.99 19.39ZM75.58 30.02L75.58 39.8L72.42 39.8L72.42 30.02ZM75.58 41.05L75.58 50.83L72.42 50.83L72.42 41.05ZM75.58 52.08L75.58 61.86L72.42 61.86L72.42 52.08ZM75.58 63.11L75.58 68L72.42 68L72.42 63.11ZM42.83 68L42.83 23A14.17 14.17 0 0 1 51.99 9.75L53.11 12.71A11 11 0 0 0 46 23L46 68ZM52.98 9.42A14.17 14.17 0 0 1 61.02 9.42L60.12 12.45A11 11 0 0 0 53.88 12.45ZM62.01 9.75A14.17 14.17 0 0 1 68.41 14.61L65.86 16.48A11 11 0 0 0 60.89 12.71ZM69 15.47A14.17 14.17 0 0 1 71.17 23L71.17 23.25L68 23.25L68 23A11 11 0 0 0 66.32 17.15ZM71.17 24.5L71.17 34.28L68 34.28L68 24.5ZM71.17 35.53L71.17 45.31L68 45.31L68 35.53ZM71.17 46.56L71.17 56.34L68 56.34L68 46.56ZM71.17 57.59L71.17 68L68 68L68 57.59Z"/></g></svg>`;
const HASH = 'float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }\n';
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
const DEPTH = 1.19;                                                                    // the vault runs from z = 0 to z = -1.19

export function makeOpening(parent, tiles, U, renderer, { onBegin, onSkip }) {
  const own = new THREE.Group(); parent.add(own);
  // the arch of the front edge, from the A–B foot to the C–D foot, as angle (0…1) and distance from the middle of the floor
  const curve = tiles.flatMap(t => { const p = t.geometry.attributes.position, a = []; for (let i = 0; i < 6; i++) a.push([p.getX(i), Math.max(0, p.getY(i))]); return a; })
    .map(([x, y]) => [Math.atan2(y, -x) / Math.PI, Math.hypot(x, y)]).sort((a, b) => a[0] - b[0]);
  const radius = f => { let i = curve.findIndex(c => c[0] >= f); if (i < 1) i = i < 0 ? curve.length - 1 : 1; const [a, b] = [curve[i - 1], curve[i]], d = b[0] - a[0]; return d > 1e-6 ? a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (f - a[0]) / d)) : b[1]; };
  const at = (f, r = radius(f)) => [-Math.cos(Math.PI * f) * r, Math.sin(Math.PI * f) * r];

  // 1 · the line of light
  const N = 160, pos = [], uv = [], index = [], W = 0.11;
  for (let i = 0; i <= N; i++) {
    const f = i / N, [x, y] = at(f), [x0, y0] = at(Math.max(0, f - 0.02)), [x1, y1] = at(Math.min(1, f + 0.02)), l = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / l, ny = (x1 - x0) / l;
    for (const s of [-1, 1]) { pos.push(x + nx * s * W, y + ny * s * W, 0.004); uv.push(f, s); }
    if (i < N) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const lineGeo = new THREE.BufferGeometry(); lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lineGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); lineGeo.setIndex(index);
  const uDraw = { value: 0 }, line = new THREE.Mesh(lineGeo, new THREE.ShaderMaterial({ ...ADD, depthTest: false, uniforms: { uDraw, uIce: U.uIce },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uDraw; uniform vec3 uIce; void main() {
      float behind = uDraw - vUv.x, s = abs(vUv.y), on = smoothstep(-0.004, 0.004, behind) * step(0.001, uDraw);
      float head = exp(-abs(behind) * 60.0) * step(uDraw, 0.998) * step(0.002, uDraw), w = max(0.022, fwidth(vUv.y));
      float a = on * (exp(-s * s / (w * w)) + exp(-s * 6.0) * 0.16 * (1.0 - s)) + head * exp(-s * 7.0) * 1.3 * (1.0 - s);
      gl_FragColor = vec4(mix(uIce, vec3(1.0), exp(-s * 30.0) * 0.7), a); }` }));
  line.renderOrder = 4; own.add(line);

  // 2 · the laser: a thin sheet of light from the headset that floats inside the vault
  const fanGeo = new THREE.BufferGeometry(); fanGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3)); fanGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0.5, 1, 0, 1, 1], 2));
  const fan = new THREE.Mesh(fanGeo, new THREE.ShaderMaterial({ ...ADD, uniforms: { uTime: U.uTime, uIce: U.uIce, uLight: U.uLight },
    vertexShader: 'varying vec2 vUv; varying vec3 vP; void main() { vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: HASH + `varying vec2 vUv; varying vec3 vP; uniform float uTime, uLight; uniform vec3 uIce; void main() {
      float r = vUv.x, across = (vUv.y - 0.5) / max(r, 0.02) + 0.5;                                   // 0…1 from one side ray to the other
      float rays = 0.65 + 0.35 * sin(across * 240.0 + uTime * 3.0), side = exp(-min(across, 1.0 - across) * 60.0);
      float dust = step(0.9975, hash(floor(vec3(vP.xy * 130.0, vP.z * 130.0 + uTime * 5.0))));
      float a = (0.035 + 0.05 * exp(-r * 5.0)) * rays + side * 0.12 + dust * 0.4 * r;
      gl_FragColor = vec4(uIce, a * (1.0 - uLight)); }` }));
  fan.frustumCulled = false; fan.visible = false; fan.renderOrder = 3; own.add(fan);
  // the second laser: four thin sheets that frame the tile you point at
  const coneGeo = new THREE.BufferGeometry(); coneGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(36), 3)); coneGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [0, 0.5, 1, 0, 1, 1]), 2));
  const cone = new THREE.Mesh(coneGeo, fan.material); cone.frustumCulled = false; cone.visible = false; cone.renderOrder = 3; own.add(cone);
  const EYE = new THREE.Vector3(0, 0.34, -DEPTH / 2), env = softboxes(renderer), rig = new THREE.Group(), set = makeHeadset(env), parts = [], aim = new THREE.Vector3(); rig.add(set); set.position.z = 0.04; rig.position.copy(EYE); rig.scale.setScalar(1e-4); own.add(rig);      // there from the start, too small to see, so its shaders are ready
  set.traverse(m => { if (m.material) parts.push([m.material, m.material.envMapIntensity, m.material.emissiveIntensity, m.material.isMeshBasicMaterial && m.material.color.clone()]); });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.ShaderMaterial({ ...ADD, uniforms: { uIce: U.uIce, uGlow: { value: 0 } },      // a faint glow that always faces you
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0) + vec4(position.xy, 0.0, 0.0)); }',
    fragmentShader: HASH + 'varying vec2 vUv; uniform float uGlow; uniform vec3 uIce; void main() { float g = smoothstep(1.0, 0.0, length(vUv)); gl_FragColor = vec4(uIce, uGlow * g * g * g + (hash(vec3(gl_FragCoord.xy, 1.0)) - 0.5) * 0.006 * g); }' }));
  halo.position.copy(EYE); halo.renderOrder = -1; own.add(halo);

  // 3 · the measured points: each appears where the laser hits, a little noisy, settles on the tile, then gives way to the surface
  const PER = innerWidth > 760 ? 620 : 300, P = [], S = [], v = new THREE.Vector3(), pick = new THREE.Vector3();
  for (const t of tiles) {
    const p = t.geometry.attributes.position, corner = i => new THREE.Vector3().fromBufferAttribute(p, i);
    for (let n = 0; n < PER; n++) {
      const o = n % 5 < 3 ? 0 : 6, [a, b, d] = [corner(o), corner(o + 1), corner(o + 5)];                // face: vertices a b c · a c d, outside and inside
      v.copy(a).addScaledVector(pick.copy(b).sub(a), Math.random()).addScaledVector(pick.copy(d).sub(a), Math.random()); P.push(v.x, v.y, v.z); S.push(Math.random(), Math.random());
    }
  }
  const total = P.length / 3, cloudGeo = new THREE.BufferGeometry(); cloudGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); cloudGeo.setAttribute('seed', new THREE.Float32BufferAttribute(S, 2));
  const cloud = new THREE.Points(cloudGeo, new THREE.ShaderMaterial({ ...ADD, uniforms: { uScan: U.uScan, uIce: U.uIce, uLight: U.uLight, uPx: { value: 1 } },
    vertexShader: `attribute vec2 seed; varying float vA, vNew; uniform float uScan, uPx, uLight; void main() {
      float age = uScan - atan(max(position.y, 0.0), -position.x) / 3.14159265 - seed.x * 0.02;         // how far the laser has moved on
      vNew = exp(-max(age, 0.0) * 55.0); vec2 away = normalize(position.xy + 1e-4);
      vec4 mv = modelViewMatrix * vec4(position + vec3(away * (0.003 + (seed.y - 0.5) * 0.07 * exp(-max(age, 0.0) * 45.0)), 0.0), 1.0);
      vA = step(0.0, age) * (0.35 + 0.65 * vNew) * (1.0 - smoothstep(0.07 + seed.y * 0.12, 0.13 + seed.y * 0.12, age)) * (1.0 - uLight);
      gl_Position = vA > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = uPx * (1.5 + 1.8 * vNew) / -mv.z; }`,
    fragmentShader: 'varying float vA, vNew; uniform vec3 uIce; void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(mix(uIce, vec3(1.0), vNew * 0.8), vA * smoothstep(0.5, 0.2, d)); }' }));
  cloud.frustumCulled = false; cloud.renderOrder = 5; own.add(cloud);

  // 4 · the words
  const box = document.createElement('div'); box.className = 'opening';
  box.innerHTML = `<div class="start">${MARK}<h1>Catalan Vault AR</h1><p class="motto"><span>Old craft.</span> <span>New eyes.</span></p><p class="by">Muhammad Tarek</p><button class="primary" type="button">Immerse</button></div>
    <div class="film"><p class="say"></p><div class="scanbar"><i></i></div><dl><div><dt>Points</dt><dd></dd></div><div><dt>Row</dt><dd></dd></div><div><dt>Height</dt><dd></dd></div></dl><p class="you"></p></div><div class="probe"><b></b><span></span></div>
    <button class="skip" type="button">Skip intro</button>`;
  document.body.append(box);
  const [say, bar] = ['.say', '.scanbar i'].map(s => box.querySelector(s)), [dPts, dRow, dHigh] = box.querySelectorAll('dd'), rows = Math.max(...tiles.map(t => t.userData.tile.row));
  const ends = Array.from({ length: rows }, (_, r) => Math.min(...tiles.filter(t => t.userData.tile.row === r + 1).map(t => t.userData.along)));
  const begin = box.querySelector('.start button'); begin.onclick = onBegin; box.querySelector('.skip').onclick = onSkip;
  const you = box.querySelector('.you'), probe = box.querySelector('.probe'), [pName, pData] = probe.children, gaze = new THREE.Vector3(0, 0.1, -DEPTH / 2), spot = new THREE.Vector3(), corners = [0, 1, 2, 5].map(() => new THREE.Vector3()); let held = null, hold = 0;
  let shown = -1;
  return {
    draw: f => { uDraw.value = f; line.visible = f > 0.001; },
    burst: () => { if (box.classList.contains('burst')) return; box.classList.add('burst'); begin.focus({ preventScroll: true, focusVisible: false }); },
    film: () => { box.classList.add('go'); begin.disabled = true; },
    // t: seconds after Begin; f: how far the scan has run, 0…1
    // tile: the one under the cursor; count: how many you measured yourself
    update(t, f, px, step, tile, count, camera) {
      cloud.material.uniforms.uPx.value = px;
      const i = LINES.findLastIndex(l => t >= l[0]);
      if (i !== shown) { shown = i; say.replaceChildren(...LINES[i][1].split(' ').flatMap((w, n) => { const s = document.createElement('span'); s.textContent = w; s.style.animationDelay = n * 0.09 + 's'; return [s, ' ']; })); }
      const s = Math.max(0, Math.min(1, U.uScan.value)), r = radius(s), g = fanGeo.attributes.position, [x, y] = at(s, r); fan.visible = f > 0 && f < 1 && U.uLight.value < 1;
      
      const seen = soft((t - 0.9) / 1.5), dark = 1 - U.uLight.value; rig.visible = halo.visible = seen > 0 && dark > 0; halo.material.uniforms.uGlow.value = 0.2 * seen * dark;
      for (const [m, e, em, col] of parts) { if (col) m.color.copy(col).multiplyScalar(seen); else { m.envMapIntensity = e * seen; m.emissiveIntensity = em * seen; } }
      if (tile && tile !== held) { held = tile; const d = tile.userData, n = d.tile; pName.textContent = `Row ${n.row} · tile ${n.col}`; pData.textContent = `${Math.round(d.c.y * 1000)} mm high · ${Math.round(Math.acos(Math.min(1, Math.abs(d.n.y))) * 180 / Math.PI)}° tilt`; }
      hold = tile ? 0.5 : hold - step; const busy = held && hold > 0 && f > 0 && U.uLight.value < 0.6; probe.classList.toggle('on', !!busy);
      const say2 = f <= 0 ? '' : count ? `${count} ${count === 1 ? 'tile' : 'tiles'} measured by you` : 'Point at the vault to measure it yourself'; if (you.textContent !== say2) you.textContent = say2;
      gaze.lerp(busy ? held.userData.c : aim.set(x, y, EYE.z), 1 - Math.exp(-step * (busy ? 7 : 4)));
      rig.position.copy(EYE); rig.position.y += 0.012 * Math.sin(t * 1.6); rig.lookAt(parent.localToWorld(aim.copy(gaze))); rig.scale.setScalar(1.7 * (1 - soft(U.uLight.value * 1.3)) + 1e-4);      // it looks at what it scans
      g.setXYZ(0, rig.position.x + (x - rig.position.x) * 0.08, rig.position.y + (y - rig.position.y) * 0.08, -DEPTH / 2); g.setXYZ(1, x, y, 0); g.setXYZ(2, x, y, -DEPTH); g.needsUpdate = true;
      cone.visible = !!busy; if (busy) {
        const p = held.geometry.attributes.position, c = coneGeo.attributes.position; [0, 1, 2, 5].forEach((i, n) => corners[n].fromBufferAttribute(p, 6 + i).lerp(held.userData.c, 0.04)); spot.lerpVectors(rig.position, held.userData.c, 0.08);
        for (let i = 0; i < 4; i++) { const a = corners[i], b = corners[(i + 1) % 4]; c.setXYZ(i * 3, spot.x, spot.y, spot.z); c.setXYZ(i * 3 + 1, a.x, a.y, a.z); c.setXYZ(i * 3 + 2, b.x, b.y, b.z); } c.needsUpdate = true;
        parent.localToWorld(spot.copy(held.userData.c)).project(camera); probe.classList.toggle('flip', (spot.x + 1) / 2 * innerWidth > innerWidth - 230); probe.style.transform = `translate(${((spot.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - spot.y) / 2 * innerHeight).toFixed(1)}px)`;
      }
      bar.style.transform = `scaleX(${s})`; dPts.textContent = Math.round(total * s).toLocaleString('en'); dRow.textContent = Math.max(1, ends.filter(e => e <= s).length) + ' / ' + rows; dHigh.textContent = Math.round(y * 1000) + ' mm';
    },
    leave: () => box.classList.add('gone'),
    end() { own.removeFromParent(); env.dispose(); own.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); box.remove(); },
  };
}
