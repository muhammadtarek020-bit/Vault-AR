// The headset of the opening, drawn from measurements of a Quest 3 (metres, looking along +z). No model file, no logo.
import * as THREE from 'three';

const N = 96;
// a closed body: the outline, scaled ring by ring along the depth, bent back towards the sides like a visor
function shell(outline, rings, bend = 0) {
  const pos = [], idx = [];
  for (const [s, z] of rings) for (let j = 0; j < N; j++) { const [x, y] = outline(j / N * Math.PI * 2); pos.push(x * s, y * s, z - bend * x * x * s * s); }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < N; j++) { const a = i * N + j, b = a + N, c = i * N + (j + 1) % N, d = c + N; idx.push(a, b, c, c, b, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// a strap: a rounded band, height h along `up`, thickness t, swept through the points
function band(points, up, h, t) {
  const curve = new THREE.CatmullRomCurve3(points), M = 80, K = 16, pos = [], idx = [], n = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= M; i++) {
    const p = curve.getPoint(i / M); n.crossVectors(curve.getTangent(i / M), up).normalize();
    for (let j = 0; j < K; j++) { const a = j / K * Math.PI * 2, r = x => Math.sign(x) * Math.sqrt(Math.abs(x)); v.copy(p).addScaledVector(n, r(Math.cos(a)) * t / 2).addScaledVector(up, r(Math.sin(a)) * h / 2); pos.push(v.x, v.y, v.z); }
  }
  for (let i = 0; i < M; i++) for (let j = 0; j < K; j++) { const a = i * K + j, b = a + K, c = i * K + (j + 1) % K, d = c + K; idx.push(a, c, b, c, d, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const body = k => a => { const c = Math.cos(a), s = Math.sin(a), x = Math.sign(c) * Math.abs(c) ** 0.62 * 0.092 * k; return [x, Math.sign(s) * Math.abs(s) ** 0.66 * 0.049 * k + (s < 0 ? 0.017 * Math.exp(-((x / 0.02) ** 2)) : 0)]; };   // with the notch for the nose
const pill = (r, h) => a => [r * Math.cos(a), r * Math.sin(a) + Math.sign(Math.sin(a)) * (h - r)];

export function makeHeadset(env) {
  const g = new THREE.Group(), V = (x, y, z) => new THREE.Vector3(x, y, z), BEND = 2.1;
  const phys = o => new THREE.MeshPhysicalMaterial({ envMap: env, envMapIntensity: 1, side: THREE.DoubleSide, ...o });
  const white = phys({ color: 0xe9ebee, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.18 }), black = phys({ color: 0x050608, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 });
  const foam = phys({ color: 0x17181b, roughness: 0.95, envMapIntensity: 0.5 }), cloth = phys({ color: 0x9b9fa6, roughness: 0.9, envMapIntensity: 0.6, sheen: 0.5 }), metal = phys({ color: 0x3a3e45, roughness: 0.25, metalness: 1 });
  const glass = phys({ color: 0x081226, roughness: 0.02, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.8, emissive: 0x2f8fd0, emissiveIntensity: 0.25 }), glow = new THREE.MeshBasicMaterial({ color: 0xd8f3ff });
  const add = (geo, mat, x = 0, y = 0, z = 0, to = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; to.add(m); return m; };

  add(shell(body(1), [[0, 0.046], [0.3, 0.0458], [0.55, 0.0452], [0.75, 0.0436], [0.86, 0.041], [0.93, 0.0368], [0.97, 0.031], [0.992, 0.023], [1, 0.014], [1, 0.001]], BEND), white);
  add(shell(body(0.988), [[1, 0.002], [1, -0.002]], BEND), black);                                  // the seam between visor and body
  add(shell(body(1), [[1, -0.001], [1, -0.01], [0.985, -0.02], [0.95, -0.028], [0.88, -0.032], [0.6, -0.032]], BEND), white);
  add(shell(body(0.9), [[1, -0.03], [1.01, -0.044], [0.98, -0.058], [0.9, -0.061], [0.84, -0.056], [0.82, -0.034], [0, -0.034]], BEND), foam);
  for (const x of [-0.032, 0.032]) { add(new THREE.CylinderGeometry(0.024, 0.026, 0.008, 40), black, x, 0, -0.04).rotation.x = Math.PI / 2; add(new THREE.SphereGeometry(0.023, 32, 16), glass, x, 0, -0.042).scale.z = 0.25; }

  for (const x of [-0.05, 0, 0.05]) {                                                              // three windows: two cameras left and right, the depth sensor in the middle
    const p = new THREE.Group(); p.position.set(x, 0.001, 0.0447 - BEND * x * x); p.rotation.y = Math.atan(2 * BEND * x); g.add(p);
    add(shell(pill(0.0118, 0.0282), [[1, -0.004], [1, 0.0006], [0.97, 0.0014], [0.92, 0.0014]].reverse()), metal, 0, 0, 0, p);
    add(shell(pill(0.0107, 0.0271), [[0, 0.0022], [0.6, 0.0021], [0.9, 0.0017], [1, 0.0004], [1, -0.004]]), black, 0, 0, 0, p);
    for (const y of x ? [-0.0135, 0.0135] : [0.012]) {
      add(new THREE.TorusGeometry(0.0068, 0.0009, 12, 40), metal, 0, y, 0.0022, p); add(new THREE.SphereGeometry(0.0062, 28, 14), glass, 0, y, 0.0015, p).scale.z = 0.35;
      add(new THREE.CircleGeometry(0.0011, 16), glow, 0.0018, y + 0.0018, 0.0039, p);
    }
    if (!x) add(new THREE.CircleGeometry(0.0022, 20), glow, 0, -0.014, 0.0024, p);
  }
  const Y = V(0, 1, 0);
  for (const s of [-1, 1]) { add(band([V(s * 0.087, 0.002, -0.012), V(s * 0.089, 0.002, -0.04), V(s * 0.086, 0.004, -0.078), V(s * 0.081, 0.006, -0.1)], Y, 0.024, 0.009), white); add(new THREE.CylinderGeometry(0.0085, 0.0085, 0.003, 32), metal, s * 0.0945, 0.002, -0.036).rotation.z = Math.PI / 2; }
  add(band([V(-0.083, 0.005, -0.085), V(-0.076, 0.006, -0.135), V(-0.05, 0.004, -0.19), V(0, 0, -0.21), V(0.05, 0.004, -0.19), V(0.076, 0.006, -0.135), V(0.083, 0.005, -0.085)], Y, 0.032, 0.004), cloth);
  add(band([V(0, 0.044, -0.012), V(0, 0.072, -0.045), V(0, 0.084, -0.1), V(0, 0.062, -0.165), V(0, 0.01, -0.209)], V(1, 0, 0), 0.026, 0.004), cloth);
  return g;
}
