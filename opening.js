// The opening: a line of light draws the arch, Begin gathers the tiles, then a laser scan builds the vault with the text beside it.
// studio.js runs the clock; this file holds what is drawn only during the opening. Everything here is removed afterwards.
import * as THREE from 'three';

const LINES = [                                                                        // seconds after Begin · text
  [0.6, 'For centuries, the hand knew the curve.'],
  [3.7, 'Tile by tile, clay learned to stand.'],
  [6.6, 'Now light draws the line,'],
  [8.8, 'and the hand follows.'],
  [11.2, 'From construction to augmented reality.'],
];
const HASH = 'float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }\n';
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
const DEPTH = 1.19;                                                                    // the vault runs from z = 0 to z = -1.19

export function makeOpening(parent, tiles, U, { onBegin, onSkip }) {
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

  // 2 · the laser: a thin sheet of light from a scanner standing in the middle of the floor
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
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true })); eye.position.set(0, 0.03, -DEPTH / 2); eye.visible = false; own.add(eye);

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
  box.innerHTML = `<div class="start"><h1>Catalan Vault AR</h1><p>An old craft, guided by light</p><button class="primary" type="button">Begin</button></div>
    <div class="film"><p class="say"></p><div class="scanbar"><i></i></div><dl><div><dt>Points</dt><dd></dd></div><div><dt>Row</dt><dd></dd></div><div><dt>Height</dt><dd></dd></div></dl></div>
    <button class="skip" type="button">Skip intro</button>`;
  document.body.append(box);
  const [say, bar] = ['.say', '.scanbar i'].map(s => box.querySelector(s)), [dPts, dRow, dHigh] = box.querySelectorAll('dd'), rows = Math.max(...tiles.map(t => t.userData.tile.row));
  const ends = Array.from({ length: rows }, (_, r) => Math.min(...tiles.filter(t => t.userData.tile.row === r + 1).map(t => t.userData.along)));
  const begin = box.querySelector('.start button'); begin.onclick = onBegin; begin.focus({ preventScroll: true, focusVisible: false }); box.querySelector('.skip').onclick = onSkip;
  let shown = -1;
  return {
    draw: f => { uDraw.value = f; line.visible = f > 0.001; },
    film: () => { box.classList.add('go'); begin.disabled = true; },
    // t: seconds after Begin; f: how far the scan has run, 0…1
    update(t, f, px) {
      cloud.material.uniforms.uPx.value = px;
      const i = LINES.findLastIndex(l => t >= l[0]);
      if (i !== shown) { shown = i; say.replaceChildren(...LINES[i][1].split(' ').flatMap((w, n) => { const s = document.createElement('span'); s.textContent = w; s.style.animationDelay = n * 0.09 + 's'; return [s, ' ']; })); }
      const s = Math.max(0, Math.min(1, U.uScan.value)), r = radius(s), g = fanGeo.attributes.position, [x, y] = at(s, r); fan.visible = eye.visible = f > 0 && f < 1 && U.uLight.value < 1;
      g.setXYZ(0, 0, 0.03, -DEPTH / 2); g.setXYZ(1, x, y, 0); g.setXYZ(2, x, y, -DEPTH); g.needsUpdate = true; eye.material.opacity = 1 - U.uLight.value;
      bar.style.transform = `scaleX(${s})`; dPts.textContent = Math.round(total * s).toLocaleString('en'); dRow.textContent = Math.max(1, ends.filter(e => e <= s).length) + ' / ' + rows; dHigh.textContent = Math.round(y * 1000) + ' mm';
    },
    leave: () => box.classList.add('gone'),
    end() { own.removeFromParent(); own.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); box.remove(); },
  };
}
