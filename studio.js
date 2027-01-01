// Shared by the laptop and Quest pages: icons, rail + panels, and the plaster studio with the clay vault.
import * as THREE from 'three';
import { toV } from './core.js?v=8';
import { calm } from './fx.js?v=3';
import { makeOpening } from './opening.js?v=4';

// line icons (Lucide style, 24 × 24); also drawn in the headset menu with Path2D
export const ICONS = {
  link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  move: 'M12 2v20M2 12h20M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3',
  layers: 'M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5',
  bricks: 'M3 5h18v14H3zM3 9.67h18M3 14.33h18M9 5v4.67M15 9.67v4.66M9 14.33V19',
  mic: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3',
  music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4',
  left: 'M15 18l-6-6 6-6', right: 'M9 18l6-6-6-6', up: 'M18 15l-6-6-6 6', down: 'M6 9l6 6 6-6',
  ccw: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5', cw: 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5',
  home: 'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z', x: 'M18 6 6 18M6 6l12 12', check: 'M20 6 9 17l-5-5',
  arch: 'M3 21C3 1 21 1 21 21M7.5 21C7.5 8 16.5 8 16.5 21M3 21h4.5M16.5 21H21', grid: 'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18',
  drop: 'M12 2.7l5.66 5.66a8 8 0 1 1-11.31 0z', chart: 'M3 3v18h18M8 17v-5M13 17V7M18 17v-8',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', unlock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.8-1.3',
  tag: 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8zM7 7h.01',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  target: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a7 7 0 0 1 14 0v1M18 13.5a2.7 2.7 0 1 0 0-5.4 2.7 2.7 0 0 0 0 5.4zM18.5 16.6A4.3 4.3 0 0 1 22 21',
  floor: 'M12 3v12M7 10l5 5 5-5M4 21h16', scale: 'M21 3 3 21M15 3h6v6M9 21H3v-6', pencil: 'M17 3l4 4L7 21H3v-4z',
  weight: 'M12 3v9M8 8l4 4 4-4M4 16h16v5H4z', undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  play: 'M7 4l13 8-13 8z',
  headset: 'M3 7h18v10h-5l-2.5-3h-3L8 17H3z',
};
export const icon = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
for (const el of document.querySelectorAll('[data-i]')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.i));
// text drawn on canvases needs the font first; never wait long for it
await Promise.race([Promise.all(['400 20px Geist', '500 20px Geist', '600 20px Geist', '500 20px "Geist Mono"'].map(f => document.fonts.load(f))).catch(() => { }), new Promise(r => setTimeout(r, 1500))]);

// ---------- rail: one section open at a time; on narrow screens the left and right panels take turns ----------
export function initRail(store, first, onLayout) {
  const L = document.querySelector('.panel.left'), R = document.querySelector('.panel.right'), btnR = document.getElementById('toggleRight');
  const narrow = () => innerWidth < 1100;
  let sec = localStorage.getItem(store) ?? first;
  if (innerWidth <= 760) { sec = ''; R?.classList.add('shut'); }                                    // small screens open on the vault
  if (sec && !document.querySelector(`.sec[data-sec="${sec}"]`)) sec = first;
  const apply = () => { btnR?.setAttribute('aria-pressed', !R.classList.contains('shut')); onLayout(); };
  const open = (s, save = true) => {
    sec = s; if (save) localStorage.setItem(store, s);
    L.classList.toggle('shut', !s); L.scrollTop = 0;
    document.querySelectorAll('.sec').forEach(e => e.classList.toggle('sel', e.dataset.sec === s));
    document.querySelectorAll('.rail [data-open]').forEach(b => { b.classList.toggle('sel', b.dataset.open === s); b.setAttribute('aria-pressed', b.dataset.open === s); });
    if (s && narrow()) R?.classList.add('shut');
    apply();
  };
  const right = on => { if (!R) return; R.classList.toggle('shut', !on); if (on && narrow()) open('', false); else apply(); };
  document.querySelectorAll('.rail [data-open]').forEach(b => b.onclick = () => open(b.dataset.open === sec ? '' : b.dataset.open));
  L.querySelector('.close').onclick = () => open('');
  if (R) { R.querySelector('.close').onclick = () => right(false); btnR.onclick = () => right(R.classList.contains('shut')); }
  addEventListener('resize', () => { if (narrow() && sec) R?.classList.add('shut'); apply(); });
  open(sec, false);
  return { open, right };
}
// keep the vault centred and fully visible in the free space between the panels (glides there, see update)
const F = { mid: 0, zoom: 0, toMid: 0, toZoom: 1, dirty: true, stage: '', soft: false };   // stage: the opening has the whole screen
export function frameView(camera, renderer) {
  if (renderer.xr.isPresenting) return;
  const w = innerWidth, h = innerHeight, visible = q => { const e = document.querySelector(q); return e && !e.classList.contains('shut') ? e : null; };
  let a = 0, b = w;
  if (w > 760) {
    const L = visible('.panel.left') || visible('.rail'), R = visible('.panel.right');
    if (L) a = L.offsetLeft + L.offsetWidth;
    if (R) b = R.offsetLeft;
  }
  F.toMid = (a + b) / 2; F.toZoom = Math.min(0.84, (b - a) / (h * 1.18));
  if (F.stage) { F.toMid = F.stage === 'film' && w > 760 ? w * 0.65 : w / 2; F.toZoom = Math.min(0.84, w / (h * (F.stage === 'film' && w > 760 ? 1.64 : 1.5))); }
  if (!F.zoom || calm) { F.mid = F.toMid; F.zoom = F.toZoom; }
  F.dirty = true;
  renderer.setSize(w, h); camera.aspect = w / h; U.uAspect.value = w / h;
}

// ---------- shaders ----------
const ICE = new THREE.Color('#9fdcff');
const U = { uTime: { value: 0 }, uScan: { value: calm ? 2 : -0.12 }, uHolo: { value: calm ? 0 : 1 }, uPulse: { value: 99 }, uMouse: { value: new THREE.Vector2() }, uAspect: { value: 1 }, uLight: { value: 1 }, uDrift: { value: 0 }, uShow: { value: 1 }, uIce: { value: ICE } };

// living background: slow drifting light on plaster, with soft slanted light as from a workshop window
const BACKDROP = {
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
  fragmentShader: `varying vec2 vUv; uniform float uTime, uAspect, uLight; uniform vec2 uMouse;
    float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    float motes(vec2 p, float size, float speed) {                                                     // dust that drifts through the light
      p = p * size + vec2(uTime * speed, -uTime * speed * 0.6) + uMouse * size * 0.03; vec2 i = floor(p), f = fract(p) - 0.5; float k = h(i), a = uTime * (0.2 + k * 0.4) + k * 40.0;
      f -= 0.3 * vec2(sin(a), cos(a * 0.8)); return step(0.6, k) * smoothstep(0.035 + 0.03 * k, 0.0, length(f)) * (0.5 + 0.5 * sin(a * 1.7)); }
    float fbm(vec2 p) { return 0.5 * n(p) + 0.3 * n(p * 2.03 + 7.0) + 0.2 * n(p * 4.1 + 3.0); }
    void main() {
      vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0); float t = uTime * 0.085;
      float m = fbm(p * 1.1 + vec2(fbm(p * 0.9 + t), fbm(p * 0.9 - t + 9.0)) * 1.1 + vec2(t, -t * 0.6));
      vec2 c = p - vec2(0.0, 0.12) - uMouse * 0.2 - 0.07 * vec2(sin(uTime * 0.11), cos(uTime * 0.083)); float pool = exp(-dot(c, c) * 2.0);
      float s = fract((p.x * 0.8 + p.y * 0.55 + (m - 0.5) * 0.3) * 1.3 + uTime * 0.02);
      float shaft = smoothstep(0.1, 0.35, s) * smoothstep(0.75, 0.5, s);
      vec3 col = mix(vec3(0.135, 0.098, 0.074), vec3(0.545, 0.430, 0.335), pool * 0.9);
      col += vec3(1.0, 0.86, 0.70) * (m - 0.47) * 0.34 * (0.35 + pool) + vec3(0.15, 0.105, 0.06) * shaft * pool;
      col += vec3(1.0, 0.84, 0.62) * (motes(p, 9.0, 0.10) * 0.16 + motes(p + 3.7, 16.0, 0.14) * 0.10) * (0.25 + pool);
      col += (h(vUv * 917.0 + fract(uTime)) - 0.5) * 0.012;
      gl_FragColor = vec4(col * mix(0.07, 1.0, uLight), 1.0);
    }` };
// measured floor: a 50 cm grid that fades out, with a ring of light when the vault is scanned
const FLOOR = {
  vertexShader: 'varying vec3 vP; void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
  fragmentShader: `#define PI 3.14159265
    varying vec3 vP; uniform float uPulse, uScan, uLight; uniform vec3 uIce;
    float line(vec2 p, float w) { vec2 f = abs(fract(p - 0.5) - 0.5) / fwidth(p); return 1.0 - min(min(f.x, f.y) / w, 1.0); }
    void main() {
      vec2 p = vP.xz - vec2(0.0, -0.595); float r = length(p);
      float fade = smoothstep(3.6, 0.6, r), g = line(p * 2.0, 1.2) * 0.26 + line(p * 10.0, 1.0) * 0.05 * smoothstep(2.0, 0.5, r);
      float ring = exp(-pow((r - uPulse) * 7.0, 2.0)) * smoothstep(3.6, 1.0, r);
      float dark = 1.0 - uLight, bx = p.x + cos(PI * clamp(uScan, 0.0, 1.0)) * 1.1;                    // the scan light also falls on the floor
      float beam = dark * exp(-bx * bx * 5.0 - p.y * p.y * 1.6) * (1.0 - sin(PI * clamp(uScan, 0.0, 1.0)) * 0.7);
      gl_FragColor = vec4(mix(vec3(1.0), uIce, min(1.0, ring * 2.0 + dark)), g * fade * mix(0.5, 1.0, uLight) + beam * 0.4 + ring * (0.12 + line(p * 10.0, 1.0) * 0.5));
    }` };
// tile surface: ahead of the scan line only its glowing outline, behind it the material; light runs along the arch to lay;
// rows not laid yet are a faint outline; the tile you point at or choose lights up
function tileShader(own) {
  return s => {
    Object.assign(s.uniforms, { uTime: U.uTime, uScan: U.uScan, uHolo: U.uHolo, uIce: U.uIce, uLight: U.uLight, uDrift: U.uDrift, uShow: U.uShow }, own);
    s.vertexShader = 'attribute vec2 rim; varying vec2 vR; varying vec3 vP; varying float vFree; uniform float uDrift, uTime, uFree, uSpin; uniform vec3 uSeed, uMid, uPush, uOut;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vP = position; vR = rim; vFree = 0.0;
      if (uDrift > 0.0) {                                                              // opening: the tiles glide out of the arch, float in the dark, then find their place, the A–B foot first
        float d = clamp(uDrift * 1.5 - 0.5 * (1.0 - atan(max(uMid.y, 0.0), -uMid.x) / 3.14159265), 0.0, 1.0); d = d * d * (3.0 - 2.0 * d) * uFree;
        vec3 ax = normalize(uSeed - 0.5 + 1e-3), q = position - uMid; float a = d * (uSeed.x * 7.0 + uSpin + sin(uTime * 0.15 + uSeed.y * 6.3) * 0.5);
        vFree = clamp(d, 0.0, 1.0); q += uOut * dot(q, uOut) * vFree * 1.2;              // a little thicker in the air, so you see that it is a solid tile
        q = q * cos(a) + cross(ax, q) * sin(a) + ax * dot(ax, q) * (1.0 - cos(a));
        transformed = uMid + q + d * (vec3(normalize(uMid.xy + 1e-4) * (0.3 + uSeed.x * 1.5), -0.3 - uSeed.z * 2.4) + uPush + 0.07 * sin(uTime * 0.3 + uSeed * 6.3));
      }`);
    s.fragmentShader = 'varying vec3 vP; varying vec2 vR; varying float vFree; uniform float uKnown, uTime, uScan, uHolo, uLight, uShow, uHot, uIn, uSel, uMap, uSeen, uNear; uniform vec3 uIce;\n float grain(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }\n' + s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      float along = atan(max(vP.y, 0.0), -vP.x) / PI, ahead = along - uScan;         // 0 = A–B foot, 0.5 = crown, 1 = C–D foot
      vec2 e = min(vR, 1.0 - vR) * vec2(2.0, 1.0); float rim = 1.0 - smoothstep(0.0, 0.07, min(e.x, e.y));
      float thin = min(e.x, e.y), hair = 1.0 - smoothstep(0.012, 0.016 + fwidth(thin) * 1.5, thin);
      float dots = grain(floor(vP * 420.0)); bool early = uHolo > 0.5 && dots < uKnown;                 // tiles you point at are measured before the laser gets there
      if (uHolo > 0.5 && ahead > 0.0 && !early) {
        float solid = smoothstep(0.1, 0.7, vFree) * uSeen, wire = hair * uShow * uSeen * (0.2 + 0.6 * exp(-ahead * 9.0) + uNear * 1.5);
        if (solid < 0.02 && (wire < 0.004 || hair < 0.1)) discard;
        vec3 N = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));                                // fired clay in a dark room: one soft light from above, a cool edge
        float key = max(dot(N, normalize(vec3(-0.45, 0.8, 0.45))), 0.0), back = pow(1.0 - clamp(N.z, 0.0, 1.0), 3.0);
        vec3 clay = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.6) * (0.035 + 0.5 * key * key + uNear * 0.22) + uIce * back * 0.05;
        clay *= exp(-max(vViewPosition.z - 1.6, 0.0) * 0.42);
        gl_FragColor = vec4(mix(clay, mix(uIce * 1.2, vec3(1.0), uNear * 0.5), clamp(wire * mix(1.0, 0.75, solid) / max(solid, wire + 1e-4), 0.0, 1.0)), max(solid, wire));
      }
      else if (uHolo > 0.5 && !early && grain(floor(vP * 420.0)) > smoothstep(0.02, 0.17, -ahead)) discard;       // the surface condenses out of the measured points
      float run = fract(-vP.z * 0.7 - uTime * 0.22);
      gl_FragColor.rgb += vec3(1.0, 0.72, 0.42) * uHot * uLight * pow(smoothstep(0.0, 0.5, run) * smoothstep(1.0, 0.5, run), 4.0) * 0.35;
      float lum = dot(gl_FragColor.rgb, vec3(0.3, 0.6, 0.1));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, uIce * (0.35 + 1.1 * lum), uSel * 0.6 * (1.0 - uMap)) * (1.0 + uSel * 0.25) + uIce * rim * uSel * 0.8;
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.80, 0.92, 1.0) * dot(gl_FragColor.rgb, vec3(0.3, 0.55, 0.15)) * 1.25, 1.0 - uLight);   // scan data has no colour yet, the clay comes with the light
      float spark = 0.55 + 0.9 * grain(floor(vec3(vP.xy * 700.0, vP.z * 700.0 + floor(uTime * 24.0))));                       // laser light is grainy
      gl_FragColor.rgb += uIce * (exp(-abs(ahead) * 260.0) * 2.6 * spark + exp(-abs(ahead) * 34.0) * 0.5 + exp(-abs(ahead) * 9.0) * 0.22 * (1.0 - uLight));
      if (early) gl_FragColor.rgb += uIce * ((0.05 + 0.1 * lum) * (1.0 - uLight) * step(0.0, ahead) + uKnown * (1.0 - uKnown) * 2.4 * step(0.7, dots / max(uKnown, 0.01)));
      float there = smoothstep(0.0, 0.35, uIn);
      if (there < 0.999) { float ghost = uIn > 0.0 ? 0.0 : rim * 0.2; if (gl_FragColor.a * there + ghost < 0.03) discard; gl_FragColor = vec4(mix(vec3(1.0, 0.97, 0.93), gl_FragColor.rgb, there), max(gl_FragColor.a * there, ghost)); }`);
  };
}
// the same running light for the row being laid, in AR (only the fill: the guide lines stay exact and steady)
export const rowGlow = color => new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, uColor: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec3 vP; uniform float uTime; uniform vec3 uColor; void main() { float r = fract(-vP.z * 0.7 - uTime * 0.22);
    gl_FragColor = vec4(uColor, 0.17 + 0.22 * pow(smoothstep(0.0, 0.5, r) * smoothstep(1.0, 0.5, r), 4.0));\n#include <colorspace_fragment>\n}`,
});

// ---------- studio ----------
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, clamp01 = t => Math.max(0, Math.min(1, t));
const SCAN = 3, GATHER = 2.4, INTRO = 10.5, ROW_TIME = 1.35, TRACE = 2.2, BURST = 3.1;                                      // seconds: one scan · tiles gather after Begin · the opening scan · one row of the build film · the line draws the vault · its tiles fly
export function makeStudio(renderer, camera, controls) {
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  controls.enableDamping = true; controls.dampingFactor = 0.045;
  const group = new THREE.Group(), pick = u => Object.fromEntries(u.map(k => [k, U[k]]));
  const back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...BACKDROP, uniforms: pick(['uTime', 'uAspect', 'uMouse', 'uLight']), depthTest: false, depthWrite: false }));
  back.frustumCulled = false; back.renderOrder = -100;
  const sky = new THREE.HemisphereLight(0xfff6ec, 0x7d6250, 1.5), beam = new THREE.PointLight(ICE, 0, 3.5, 1.2);
  const sun = new THREE.DirectionalLight(0xfff0dc, 3); sun.target.position.set(0, 0.4, -0.6); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 0.5, far: 10 });
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.012; sun.shadow.radius = 5;
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ color: 0x1c120c, opacity: 0 })); shade.rotation.x = -Math.PI / 2; shade.receiveShadow = true;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShaderMaterial({ ...FLOOR, uniforms: pick(['uPulse', 'uIce', 'uScan', 'uLight']), transparent: true, depthWrite: false })); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.002, -0.595);
  group.add(back, sky, sun, sun.target, shade, floor, beam);

  const st = { group, tiles: [], dims: null, marks: null, selected: null, solid: true, building: false, demo: null, onRow: () => { } };
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(9, 9), page = document.documentElement, playBtn = document.getElementById('rowPlay');
  let last = 0, frame = 0, slow = 16, light = null, scanT = -1, scanLen = SCAN, intro = false, rush = 1, stage = '', startT = 0, ready = false, steady = 0, filmT = 0, drew = 0, film = null, flight = null, hover = null, look = false, down = null, overT = 0, reveal = 0;
  let shownRow = null, demoT = 0, mat = 'tile';
  const el = renderer.domElement, aim = () => { ray.setFromCamera(mouse, camera); return ray.intersectObjects(st.tiles.filter(t => t.visible), false)[0]?.object || null; };
  const place = e => mouse.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  addEventListener('pointermove', e => { place(e); if (!e.buttons) look = e.target === el; }, { passive: true });
  page.addEventListener('pointerleave', () => { look = false; });
  el.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  el.addEventListener('pointerup', e => {                                              // a click, not a drag: choose the tile under it
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    place(e); look = true; const t = aim(), name = t?.userData.goal ? t.userData.tile.name : null;
    if (name || st.selected) { st.pick(name === st.selected ? null : name); }
  });
  controls.addEventListener('start', () => { flight = null; });
  st.pick = name => { st.selected = name; };
  st.scan = () => { if (!calm && !intro && scanT < 0) { scanT = 0; scanLen = SCAN; U.uPulse.value = 0; } };   // a line of light passes over the vault; never during the opening, which has its own scan (else the tiles stay scattered)
  // opening: start page in the dark (a line draws the arch), Begin: the tiles gather, the laser scans the vault, then the room lights up
  st.intro = (pos, target) => {
    if (calm) { page.classList.remove('intro'); st.fly(pos, target); return; }
    clearTimeout(window.introWait); intro = true; stage = F.stage = 'start'; F.zoom = 0; F.soft = true; frameView(camera, renderer);
    el.style.opacity = 0; U.uLight.value = U.uShow.value = 0; U.uDrift.value = 1; U.uPulse.value = 99;
    st.tiles.forEach(t => { t.userData.uFree.value = t.userData.uSeen.value = 0; });
    camera.position.set(0, 0.62, 2.6); controls.target.set(0, 0.56, 0);
    const begin = () => { if (stage !== 'start') return; stage = F.stage = 'film'; frameView(camera, renderer); film.film(); st.fly(pos, target, 15000); };
    film = makeOpening(st.dims.parent, st.tiles, U, renderer, { onBegin: begin, onSkip: () => { begin(); rush = 40; } });
    const go = () => { ready = true; }; setTimeout(go, 2500); renderer.compileAsync(group.parent, camera).then(go, go);      // every shader is built in the black, so nothing stops once the light moves
  };
  st.fly = (pos, target, ms = 1500) => { const p = new THREE.Vector3(...pos), g = new THREE.Vector3(...target); if (calm) { camera.position.copy(p); controls.target.copy(g); } else flight = { p0: camera.position.clone(), g0: controls.target.clone(), p, g, t: 0, ms }; };
  // colours for a row, and which tiles are there: after a row change you see the vault as built so far
  st.paint = row => {                                              // row: its turn in the building order (tile.lay, formwork.js)
    const moved = shownRow !== null && row !== shownRow, on = moved && row > shownRow; if (moved) st.building = true;
    for (const m of st.tiles) {
      const s = m.userData, r = s.tile.lay, goal = !st.building || !st.solid || r <= row ? 1 : 0, redo = goal && on && r === row && s.p > 0;
      s.k = r < row ? 'laid' : r === row ? 'row' : 'later'; s.uMap.value = 0; s.uHot.value = s.k === 'row' ? 1 : 0; m.material.opacity = 1; tint(m);
      if (redo) s.redo = true; if (redo || goal !== s.goal) s.wait = goal ? s.tile.turn * 0.07 : (r - row) * 0.04;
      s.goal = goal;
    }
    shownRow = row; playBtn?.classList.toggle('on', st.demo !== null); playBtn?.setAttribute('aria-pressed', st.demo !== null);
  };
  st.whole = (all = true) => { st.demo = null; st.building = !all; shownRow = null; st.onRow(); };
  st.play = () => { if (st.demo !== null) return st.whole(); st.demo = 0; demoT = 0; st.onRow(); };   // the build film: row after row, tile by tile
  // the failure film (collapse.js) moves the tiles itself; null: they are laid again, row by row
  let fall = null;
  st.collapse = film => {
    if (film) st.whole(); fall = film;
    for (const m of st.tiles) { const s = m.userData; s.redo = false; s.lift = s.v = 0; s.p = film || calm ? 1 : 0; s.wait = film ? 0 : (s.tile.lay - 1) * 0.06 + s.tile.turn * 0.015; }
  };
  if (playBtn) playBtn.onclick = st.play;
  // another material: a scan line passes and changes the tiles behind it
  st.material = (key, sweep = true) => { if (!MATS[key]) key = 'custom'; if (key === mat) return; mat = key; if (sweep) st.scan(); else st.tiles.forEach(m => dress(m, mat)); };
  st.palette = () => MATS[mat];
  // opening: each tile appears when the line of light passes it; then the vault draws in a little and bursts, fast at first, then slower and slower. The cursor pushes the tiles near it aside, turns them and lights them up; they drift back
  const at = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), inv = new THREE.Matrix4(), was = new THREE.Vector2(), speed = new THREE.Vector2();
  const floating = step => {
    const on = stage === 'start' && startT > BURST && Math.abs(mouse.x) <= 1 && Math.abs(mouse.y) <= 1, wide = innerWidth / innerHeight;
    speed.lerp(at.set(on && Math.abs(was.x) <= 1 ? (mouse.x - was.x) * wide / step : 0, on && Math.abs(was.x) <= 1 ? (mouse.y - was.y) / step : 0, 0), 1 - Math.exp(-step * 12)).clampLength(0, 4); was.copy(mouse);
    camera.updateMatrixWorld(); inv.copy(st.tiles[0].matrixWorld).invert(); X.setFromMatrixColumn(camera.matrixWorld, 0).transformDirection(inv); Y.setFromMatrixColumn(camera.matrixWorld, 1).transformDirection(inv);
    for (const t of st.tiles) {
      const s = t.userData, f = s.uFree, e = s.uSeed.value, push = s.uPush.value, b = s.along;
      if (stage === 'start') {
        const age = startT - BURST - e.y * 0.12; s.uSeen.value = clamp01((startT - 0.5 - TRACE * (b < 0.5 ? Math.cbrt(b / 4) : 1 - Math.cbrt(2 - 2 * b) / 2)) / 0.35);
        f.value = age > 0 ? 1 - 1.04 / (1 + age * 1.5) ** 2 : -0.04 * clamp01(1 + age / 0.3) ** 2;
      }
      else { f.value += (1 - f.value) * (1 - Math.exp(-step * 2.5 * rush)); s.uSeen.value += (1 - s.uSeen.value) * (1 - Math.exp(-step * 6 * rush)); }
      at.set(s.c.x, s.c.y, 0).normalize().multiplyScalar(0.3 + e.x * 1.5).setZ(-0.3 - e.z * 2.4).multiplyScalar(f.value).add(s.c).add(push); t.localToWorld(at).project(camera);
      const dx = (at.x - mouse.x) * wide, dy = at.y - mouse.y, r = Math.hypot(dx, dy) + 1e-4, n = on ? clamp01(1 - r / 0.5) ** 2 * (3 - 2 * clamp01(1 - r / 0.5)) : 0;
      s.pv.addScaledVector(X, (dx / r * 5 + speed.x * 1.6) * n * step).addScaledVector(Y, (dy / r * 5 + speed.y * 1.6) * n * step).addScaledVector(push, -5 * step).multiplyScalar(Math.exp(-step * 2)); push.addScaledVector(s.pv, step);
      s.sv = (s.sv + n * (1.5 + speed.length() * 2.5) * (e.y < 0.5 ? -1 : 1) * step) * Math.exp(-step * 0.9); s.uSpin.value += (s.sv + 0.1) * step;
      s.uNear.value += (n - s.uNear.value) * (1 - Math.exp(-step * 5));
    }
  };
  // the scan: the view leans with the cursor, and the tile you point at is measured at once and stays measured
  const sway = new THREE.Vector2(), arm = new THREE.Spherical(), off = new THREE.Vector3(); let byYou = 0;
  const lean = (step, f) => {
    const on = stage === 'film' && Math.abs(mouse.x) <= 1 && Math.abs(mouse.y) <= 1; sway.lerp(at.set(on ? mouse.x : 0, on ? mouse.y : 0, 0), 1 - Math.exp(-step * 2.2));
    const w = 1 - clamp01((f - 0.75) / 0.25); if (stage !== 'film' || !w) return;
    arm.setFromVector3(off.copy(camera.position).sub(controls.target)); arm.theta -= sway.x * 0.2 * w; arm.phi = Math.min(1.54, Math.max(0.3, arm.phi + sway.y * 0.1 * w)); camera.position.setFromSpherical(arm).add(controls.target);
  };
  const measure = (step, f) => {
    const t = f > 0 && f < 0.85 && Math.abs(mouse.x) <= 1 && Math.abs(mouse.y) <= 1 ? aim() : null;
    if (t && !t.userData.known) { t.userData.known = true; byYou++; }
    for (const m of st.tiles) if (m.userData.known) m.userData.uKnown.value = Math.min(1, m.userData.uKnown.value + step * 2.2);
    return t;
  };
  const q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), c = new THREE.Vector3();
  st.update = now => {
    const gap = now - last, dt = Math.min(0.05, gap / 1000 || 0.016); last = now; frame++;
    if (group.visible && gap < 200) slow += (gap - slow) * 0.02;                      // a slow device draws fewer pixels instead of stuttering
    if (group.visible && frame % 60 === 0 && slow > 19 && startT > 1 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(Math.max(1, renderer.getPixelRatio() * 0.8)); slow = 16; }
    if (!calm) U.uTime.value = now / 1000 % 3600;
    if (st.marks) st.marks.visible = !F.stage || !group.visible;                      // the corner letters stay out of the opening
    if (!group.visible) return;                                                       // in AR only the clock runs
    const k = 1 - Math.exp(-dt * 6), step = Math.min(0.12, gap / 1000 || 0.016); let moving = frame % 30 === 0;   // shadows are redrawn when something moves, and now and then in any case
    if (flight) {
      flight.t += step * 1000 * rush; const f = ease(Math.min(1, flight.t / flight.ms));
      camera.position.lerpVectors(flight.p0, flight.p, f); controls.target.lerpVectors(flight.g0, flight.g, f); lean(step, f); if (flight.t >= flight.ms) flight = null;
    }
    controls.update();
    if (F.dirty) {
      const kf = F.soft ? 1 - Math.exp(-dt * 1.6 * rush) : k; F.mid += (F.toMid - F.mid) * kf; F.zoom += (F.toZoom - F.zoom) * kf;
      if (Math.abs(F.toMid - F.mid) < 0.3 && Math.abs(F.toZoom - F.zoom) < 0.001) { F.mid = F.toMid; F.zoom = F.toZoom; F.dirty = false; if (!stage) F.soft = false; }
      page.style.setProperty('--mid', F.mid.toFixed(1) + 'px');
      camera.zoom = F.zoom; camera.setViewOffset(innerWidth, innerHeight, innerWidth / 2 - F.mid, innerHeight * 0.035, innerWidth, innerHeight);
    }
    if (stage) {
      if (U.uDrift.value > 0) floating(step);
      steady = gap < 40 ? steady + 1 : 0; if (startT > 0 || now > 6000 || (ready && steady > 5)) startT += step;      // the clock starts when the frames run evenly
      el.style.opacity = clamp01(startT / 1.2);
      if (stage === 'start') {
        film.draw(drew = ease(clamp01((startT - 0.5) / TRACE))); U.uShow.value = 0.45 + 0.45 * Math.exp(-Math.max(0, startT - BURST) * 2); if (startT > BURST) film.burst();
        c.set(0, 0, 0).project(camera); page.style.setProperty('--base', ((1 - c.y) / 2 * innerHeight).toFixed(1) + 'px');   // the words stand inside the arch
      } else {
        filmT += step * rush; const g = clamp01(filmT / GATHER); U.uDrift.value = 1 - g; U.uShow.value += (1 - U.uShow.value) * k * 0.3; film.draw(drew * (1 - ease(g)));   // the line runs back to the A–B foot, where the scan starts
        if (g === 1 && scanT < 0) { scanT = 0; scanLen = INTRO; }
      }
    }
    // the scan: light travels from the A–B foot over the crown to the C–D foot
    if (scanT >= 0) {
      scanT += step * rush; const f = scanT / scanLen; moving = true;
      U.uScan.value = -0.12 + 1.3 * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, f))); if (!intro) U.uPulse.value = scanT * 1.5;
      if (intro) {
        const l = clamp01((f - 0.78) / 0.44); U.uLight.value = l * l * (3 - 2 * l);
        if (f > 1.1 && F.stage) { F.stage = ''; frameView(camera, renderer); film.leave(); page.classList.replace('intro', 'lit'); }
      }
      if (f >= 1) U.uHolo.value = 0;
      if (f > (intro ? 1.22 : 1)) { if (intro) st.tiles.forEach(m => dress(m, mat)); scanT = -1; intro = false; rush = 1; U.uScan.value = 2; U.uLight.value = 1; if (stage) { stage = ''; setTimeout(film.end, 900); dispatchEvent(new Event('opening-over')); } }
      else if (stage) film.update(filmT, f, renderer.getPixelRatio() * innerHeight / 860, step, measure(step, f), byYou, camera);
    } else if (stage === 'film') film.update(filmT, 0, 1, step, null, 0, camera);
    const L = U.uLight.value, line = clamp01(U.uScan.value);
    sun.intensity = 3 * L; sky.intensity = 1.5 * (0.05 + 0.95 * L);
    beam.intensity = scanT >= 0 ? (0.25 + 0.75 * (1 - L)) * 2.2 * Math.min(1, scanT * 2) : 0; beam.position.set(-Math.cos(Math.PI * line) * 1.35, 0.1 + Math.sin(Math.PI * line) * 1.45, -0.6);
    const built = U.uHolo.value ? line : 1; shade.material.opacity = 0.5 * built * built * L;
    // the sun keeps its side of your view: turn the vault and light and shadows travel over it; the cursor tilts it slightly
    const m = calm || Math.abs(mouse.x) > 1 ? { x: 0, y: 0 } : mouse; U.uMouse.value.lerp(m, k * 0.3);
    const want = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z) - 0.65 + U.uMouse.value.x * 0.3;
    if (light === null) light = want;
    const d = Math.atan2(Math.sin(want - light), Math.cos(want - light)); light += d * k * 0.45; if (Math.abs(d) > 0.0015) moving = true;
    sun.position.set(Math.sin(light) * 3.5, 3.7 + U.uMouse.value.y * 0.5, -0.6 + Math.cos(light) * 3.5);
    if (!look) hover = null; else if (!down && frame % 3 === 0) { hover = aim(); el.style.cursor = hover?.userData.goal ? 'pointer' : ''; }
    // dimensions: drawn while you point at the vault, gone a moment after you leave it
    overT = hover ? 0.35 : overT - dt;
    reveal += ((!stage && overT > 0 && !U.uHolo.value ? 1 : 0) - reveal) * (calm ? 1 : 1 - Math.exp(-dt * 5)); st.dims?.userData.reveal(reveal);
    // the build film
    if (st.demo !== null && (demoT += dt) > ROW_TIME) { demoT = 0; if (st.demo >= Math.max(...st.tiles.filter(t => t.visible).map(t => t.userData.tile.lay))) st.whole(); else { st.demo++; st.onRow(); } }
    if (fall && !fall.done) { fall.step(dt); moving = true; }
    for (const t of st.tiles) {
      const s = t.userData; if (s.mat !== mat && (scanT < 0 || U.uScan.value > s.along)) dress(t, mat);
      t.material.color.lerp(s.to, k);
      const sel = s.tile.name === st.selected, near = t === hover && s.goal && !U.uHolo.value;
      s.uSel.value += ((sel ? 1 : near ? 0.35 : 0) - s.uSel.value) * k;
      if (fall) { s.uIn.value = 1; t.castShadow = true; continue; }
      const up = calm || !s.goal ? 0 : sel ? 0.055 : near ? 0.02 : 0, old = s.p;
      s.v += ((up - s.lift) * 110 - s.v * 19) * dt; s.lift += s.v * dt;
      if (s.wait > 0) s.wait -= dt;
      else if (s.redo) { s.p = calm ? 1 : Math.max(0, s.p - dt * 3); if (s.p === 0 || calm) { s.redo = false; s.wait = s.tile.turn * 0.07; } }
      else if (s.p !== s.goal) {
        s.p = calm ? s.goal : s.goal ? Math.min(1, s.p + dt / 0.95) : Math.max(0, s.p - dt / 0.6);
      }
      if (old !== s.p || Math.abs(s.v) > 1e-4 || Math.abs(up - s.lift) > 1e-4 || t.position.lengthSq() > 0) {
        const a = s.p ? Math.pow(1 - s.p, 3) : 0; moving = true;                                 // falls in from above, turning flat as it lands
        q.setFromAxisAngle(Z, s.c.x > 0 ? -a * 0.6 : a * 0.6); t.quaternion.copy(q); c.copy(s.c).applyQuaternion(q);
        t.position.copy(s.c).sub(c).addScaledVector(s.n, s.lift + a * 0.12); t.position.y += a * 0.42;
        if (s.p === s.goal && !up && Math.abs(s.lift) < 1e-4 && Math.abs(s.v) < 1e-3) { s.lift = s.v = 0; t.position.setScalar(0); t.quaternion.identity(); }
      }
      s.uIn.value = s.p; t.castShadow = st.solid && s.p > 0.5;
    }
    renderer.shadowMap.needsUpdate = moving;
  };
  el.addEventListener('pointerup', () => { down = null; }); el.addEventListener('pointercancel', () => { down = null; });
  return st;
}

// ---------- materials: colour + a grey surface drawn here (so result colours stay readable on every material) ----------
// laid · row being laid · rows to come
export const MATS = {
  tile: { laid: '#a8512f', row: '#ffd9a6', later: '#d08c66', rough: 0.88, bump: 2 },
  clay: { laid: '#85705a', row: '#f2dcba', later: '#ab9780', rough: 1, bump: 3 },
  cardboard: { laid: '#96795a', row: '#f8e0b4', later: '#c4a684', rough: 0.95, bump: 1.5 },
  wood: { laid: '#9c6230', row: '#f6cf90', later: '#d8a769', rough: 0.55, bump: 1.2 },
  foam: { laid: '#c9c5bf', row: '#ffd78c', later: '#f4f2ee', rough: 1, bump: 2 },
  custom: { laid: '#7f7b75', row: '#ffdfae', later: '#aca7a0', rough: 0.8, bump: 1.5 },
};
export const CLAY = { plain: '#8f8880' };
const TEX = {}, R = Math.random, grey = (v, a) => `rgba(${v},${v},${v},${a})`;
const DRAW = {                                                                         // face 1024 × 512, then the tile's edge 1024 × 128 below it
  tile(g) {                                                                            // fired clay: shallow grooves, kiln marks, grit
    blots(g, 14, 120, 0.1); for (let i = 1; i < 8; i++) { const y = i * 64; g.fillStyle = grey(70, 0.2); g.fillRect(0, y - 4, 1024, 5); g.fillStyle = grey(255, 0.5); g.fillRect(0, y + 1, 1024, 3); } grit(g, 5000, 2.2, 0.22);
  },
  clay(g) {                                                                            // unfired: finger smears, damp patches, drying cracks
    blots(g, 22, 150, 0.14);
    for (let i = 0; i < 46; i++) { g.strokeStyle = grey(R() < 0.5 ? 120 : 255, 0.14); g.lineWidth = 8 + R() * 22; const y = R() * 640; g.beginPath(); g.moveTo(R() * 700, y); g.bezierCurveTo(R() * 1024, y - 50, R() * 1024, y + 50, 300 + R() * 724, y + R() * 60 - 30); g.stroke(); }
    for (let i = 0; i < 9; i++) { let x = R() * 1024, y = R() * 512, a = R() * 6.3; g.strokeStyle = grey(45, 0.55); g.lineWidth = 1.5 + R() * 1.5; g.beginPath(); g.moveTo(x, y); for (let n = 0; n < 14; n++) { a += R() * 1.2 - 0.6; x += Math.cos(a) * 15; y += Math.sin(a) * 15; g.lineTo(x, y); } g.stroke(); }
    grit(g, 2200, 1.8, 0.16);
  },
  cardboard(g) {                                                                       // the flutes show through the paper; the cut edge shows the wave
    for (let x = 0; x < 1024; x++) { g.fillStyle = grey(70, 0.3 * (0.5 + 0.5 * Math.sin(x / 1024 * Math.PI * 2 * 40))); g.fillRect(x, 0, 1, 512); }
    for (let i = 0; i < 1600; i++) { g.strokeStyle = grey(R() < 0.5 ? 110 : 255, 0.2); g.lineWidth = 1; const x = R() * 1024, y = R() * 512, a = R() * 6.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 12, y + Math.sin(a) * 12); g.stroke(); }
    g.fillStyle = '#3c3c3c'; g.fillRect(0, 512, 1024, 128); g.fillStyle = '#eee'; g.fillRect(0, 512, 1024, 20); g.fillRect(0, 620, 1024, 20);
    g.strokeStyle = '#e2e2e2'; g.lineWidth = 11; g.beginPath(); for (let x = 0; x <= 1024; x += 2) g.lineTo(x, 576 + 42 * Math.sin(x / 1024 * Math.PI * 2 * 22)); g.stroke();
  },
  wood(g) {                                                                            // plywood: long grain with a knot; the edge shows the plies
    const knots = [[300 + R() * 150, 180 + R() * 120, 30]];
    for (let i = -8; i < 150; i++) {
      const y0 = i * 3.6 + R() * 3; g.strokeStyle = grey(40 + R() * 60, 0.14 + R() * 0.3); g.lineWidth = 0.8 + R() * 2; g.beginPath();
      for (let x = 0; x <= 1024; x += 8) { let y = y0 + 9 * Math.sin(x / 210 + i * 0.05) + 4 * Math.sin(x / 70 + i * 0.11); for (const [kx, ky, r] of knots) y += Math.sign(y - ky || 1) * r * Math.exp(-(((x - kx) / (r * 1.7)) ** 2) - ((y - ky) / (r * 1.5)) ** 2); g.lineTo(x, Math.min(510, y)); } g.stroke();
    }
    for (const [x, y, r] of knots) for (let n = 5; n > 0; n--) { g.fillStyle = grey(60, 0.17); g.beginPath(); g.ellipse(x, y, r * n / 6, r * n / 9, 0, 0, 7); g.fill(); }
    for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#777' : '#e6e6e6'; g.fillRect(0, 512 + i * 25.6, 1024, 26); }
    for (let i = 0; i < 700; i++) { g.fillStyle = grey(60, 0.25); g.fillRect(R() * 1024, 512 + R() * 128, 3 + R() * 22, 1.5); }
  },
  foam(g) {                                                                            // pressed polystyrene beads
    g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, 1024, 640);
    for (let y = -10, j = 0; y < 660; y += 23, j++) for (let x = (j % 2) * 14 - 14; x < 1050; x += 28) {
      const X = x + R() * 9 - 4, Y = y + R() * 9 - 4, r = 15 + R() * 3, f = g.createRadialGradient(X - 4, Y - 4, 1, X, Y, r), v = 238 + R() * 17 | 0; f.addColorStop(0, '#fff'); f.addColorStop(0.75, grey(v, 1)); f.addColorStop(1, grey(190, 0.5)); g.fillStyle = f; g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill();
    }
  },
  custom(g) { blots(g, 30, 130, 0.1); for (let i = 0; i < 60; i++) { g.strokeStyle = grey(R() < 0.5 ? 130 : 255, 0.16); g.lineWidth = 2 + R() * 5; const x = R() * 1024, y = R() * 640; g.beginPath(); g.arc(x, y + 260, 260, 4.2, 4.6 + R() * 0.6); g.stroke(); } grit(g, 900, 1.8, 0.15); },
};
function blots(g, n, r, a) { for (let i = 0; i < n; i++) { const x = R() * 1024, y = R() * 640, f = g.createRadialGradient(x, y, 0, x, y, r), v = R() < 0.55 ? 60 : 255; f.addColorStop(0, grey(v, a)); f.addColorStop(1, grey(v, 0)); g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2); } }
function grit(g, n, r, a) { for (let i = 0; i < n; i++) { g.fillStyle = grey(R() < 0.55 ? 50 : 255, R() * a); g.beginPath(); g.arc(R() * 1024, R() * 640, R() * r, 0, 7); g.fill(); } }
function texture(key) {
  if (TEX[key]) return TEX[key];
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 640; const g = cv.getContext('2d'); g.fillStyle = '#f1f1f1'; g.fillRect(0, 0, 1024, 640); DRAW[key](g);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return TEX[key] = t;
}
function dress(mesh, key) {                                                            // put a material on one tile
  const m = mesh.material, p = MATS[key]; mesh.userData.mat = key; m.map = m.bumpMap = texture(key); m.bumpScale = p.bump; m.roughness = p.rough; tint(mesh);
}
function tint(mesh) { const s = mesh.userData; if (s.uMap.value) return; s.to.set(MATS[s.mat][s.k]).multiplyScalar(s.k === 'row' ? 1 : s.shade); }
const FACES = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], UV = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], EDGE = [0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1];
export function clayTiles(data) {
  const map = new Map(), avg = a => a.reduce((s, v) => s.add(v), new THREE.Vector3()).multiplyScalar(1 / a.length);
  data.tiles.forEach((t, n) => {
    const p = t.c.map(toV), pos = [], uv = [], rim = [], fl = n * 31 % 2, fv = n * 17 % 3 > 1;
    FACES.forEach(([a, b, c, d], i) => {
      pos.push(...[p[a], p[b], p[c], p[a], p[c], p[d]].flatMap(v => v.toArray())); rim.push(...UV);
      for (let j = 0; j < 12; j += 2) { const u = i < 2 ? UV[j] : EDGE[j], v = i < 2 ? UV[j + 1] : EDGE[j + 1]; uv.push(fl ? 1 - u : u, i < 2 ? 0.205 + 0.79 * (fv ? 1 - v : v) : 0.005 + 0.19 * v); }   // some tiles are turned, so they do not all look the same
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('rim', new THREE.Float32BufferAttribute(rim, 2)); geo.computeVertexNormals();
    const own = { uHot: { value: 0 }, uIn: { value: 1 }, uSel: { value: 0 }, uMap: { value: 0 }, uFree: { value: 1 }, uSeen: { value: 1 }, uSpin: { value: 0 }, uNear: { value: 0 }, uKnown: { value: 0 }, uPush: { value: new THREE.Vector3() } }, c = avg(p); own.uSeed = { value: new THREE.Vector3(Math.random(), Math.random(), Math.random()) }; own.uMid = { value: c }; own.uOut = { value: avg(p.slice(0, 4)).sub(avg(p.slice(4, 8))).normalize() };
    const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, transparent: true, color: MATS.tile.later });
    mat.onBeforeCompile = tileShader(own); mat.customProgramCacheKey = () => 'tile';
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData = { tile: t, ...own, shade: 0.9 + 0.2 * (n * 7919 % 101) / 100, to: new THREE.Color(MATS.tile.later), k: 'later', c, n: avg(p.slice(0, 4)).sub(avg(p.slice(4, 8))).normalize(),
      along: Math.atan2(Math.max(0, c.y), -c.x) / Math.PI, p: 1, goal: 1, wait: 0, redo: false, lift: 0, v: 0, pv: new THREE.Vector3(), sv: 0 };
    dress(mesh, 'tile'); map.set(t.name, mesh);
  });
  return map;
}
// drawing-style dimensions of the vault: span, width, crown height; each grows from its middle
export function dimensions(data) {
  const g = new THREE.Group(), S = data.setoutV, V = (x, y, z) => new THREE.Vector3(x, y, z), mm = (a, b) => Math.round(a.distanceTo(b) * 1000) + ' mm', parts = [];
  const text = (t, p) => {
    const c = document.createElement('canvas'); c.width = 384; c.height = 96; const x = c.getContext('2d');
    x.font = '500 46px "Geist Mono", Consolas, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.shadowColor = 'rgba(30,20,14,.7)'; x.shadowBlur = 10; x.fillText(t, 192, 50);
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true })); m.scale.set(0.6, 0.15, 1); m.position.copy(p); m.renderOrder = 6; g.add(m); return m;
  };
  const dim = (a, b, tick, label, at) => {
    const mid = a.clone().add(b).multiplyScalar(0.5), pts = [a, b, a.clone().sub(tick), a.clone().add(tick), b.clone().sub(tick), b.clone().add(tick)].map(p => p.clone().sub(mid));
    const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false })); l.position.copy(mid); g.add(l); parts.push([l, text(label, at), at.y]);
  };
  const a = S.A, c = S.C, d = S.D, top = data.size_mm ? data.size_mm[2] / 1000 : 1.27, z = V(0, 0, 0.04), x = V(0.04, 0, 0);
  dim(V(a.x, 0.003, 0.26), V(c.x, 0.003, 0.26), z, mm(a, c), V((a.x + c.x) / 2, 0.02, 0.4));
  dim(V(c.x + 0.26, 0.003, c.z), V(d.x + 0.26, 0.003, d.z), x, mm(c, d), V(c.x + 0.48, 0.05, (c.z + d.z) / 2));
  dim(V(0, 0.003, 0), V(0, top, 0), x, Math.round(top * 1000) + ' mm', V(0.28, top * 0.42, 0));
  g.userData.reveal = r => parts.forEach(([l, t, y]) => { l.visible = t.visible = r > 0.004; l.scale.setScalar(Math.max(0.001, r)); l.material.opacity = 0.6 * r; const f = clamp01(r * 2 - 1); t.material.opacity = 0.95 * f; t.position.y = y - 0.04 * (1 - f); });
  g.userData.reveal(0); return g;
}
