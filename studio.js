// Shared by the laptop and Quest pages: icons, rail + panels, and the plaster studio with the clay vault.
import * as THREE from 'three';
import { toV } from './core.js?v=6';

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
  floor: 'M12 3v12M7 10l5 5 5-5M4 21h16', scale: 'M21 3 3 21M15 3h6v6M9 21H3v-6', pencil: 'M17 3l4 4L7 21H3v-4z',
  weight: 'M12 3v9M8 8l4 4 4-4M4 16h16v5H4z', undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  headset: 'M3 7h18v10h-5l-2.5-3h-3L8 17H3z',
};
export const icon = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
for (const el of document.querySelectorAll('[data-i]')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.i));
// text drawn on canvases needs the font first; never wait long for it
await Promise.race([Promise.all(['400', '600'].map(w => document.fonts.load(w + ' 20px Figtree'))).catch(() => { }), new Promise(r => setTimeout(r, 1500))]);

// ---------- rail: one section open at a time; on narrow screens the left and right panels take turns ----------
export function initRail(store, first, onLayout) {
  const L = document.querySelector('.panel.left'), R = document.querySelector('.panel.right'), btnR = document.getElementById('toggleRight');
  const narrow = () => innerWidth < 1100;
  let sec = localStorage.getItem(store) ?? first;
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
// keep the vault centred and fully visible in the free space between the panels
export function frameView(camera, renderer) {
  if (renderer.xr.isPresenting) return;
  const w = innerWidth, h = innerHeight, visible = q => { const e = document.querySelector(q); return e && !e.classList.contains('shut') ? e : null; };
  let a = 0, b = w;
  if (w > 760) {
    const L = visible('.panel.left') || visible('.rail'), R = visible('.panel.right');
    if (L) a = L.offsetLeft + L.offsetWidth;
    if (R) b = R.offsetLeft;
  }
  const mid = (a + b) / 2;
  document.documentElement.style.setProperty('--mid', mid + 'px');
  renderer.setSize(w, h); camera.aspect = w / h; camera.zoom = Math.min(0.84, (b - a) / (h * 1.05));
  camera.setViewOffset(w, h, w / 2 - mid, h * 0.035, w, h); camera.updateProjectionMatrix();
}

// ---------- studio ----------
export function makeStudio(renderer) {
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const g = new THREE.Group();
  const sun = new THREE.DirectionalLight(0xfff1df, 2.6); sun.position.set(2.2, 4.2, 2.4); sun.target.position.set(0, 0.4, -0.6); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 0.5, far: 10 });
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.012;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ color: 0x2a1c14, opacity: 0.42 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  const grid = new THREE.GridHelper(6, 12, 0xffffff, 0xffffff); grid.position.set(0, 0.001, -0.595);
  Object.assign(grid.material, { transparent: true, opacity: 0.13, depthWrite: false });
  g.add(new THREE.HemisphereLight(0xfff6ec, 0x8a6f5e, 1.7), sun, sun.target, floor, grid);
  return g;
}
function clayTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#f1f1f1'; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 1500; i++) {
    const v = Math.random() < 0.5 ? 60 : 255; g.fillStyle = `rgba(${v},${v},${v},${Math.random() * 0.16})`;
    g.beginPath(); g.arc(Math.random() * 256, Math.random() * 128, Math.random() * 1.8, 0, 7); g.fill();
  }
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(90,90,90,${Math.random() * 0.07})`; g.fillRect(0, Math.random() * 128, 256, 1 + Math.random() * 3); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const FACES = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], UV = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];
export function clayTiles(data) {
  const map = new Map(), tex = clayTexture();
  data.tiles.forEach((t, n) => {
    const p = t.c.map(toV), pos = [], uv = [];
    for (const [a, b, c, d] of FACES) { pos.push(...[p[a], p[b], p[c], p[a], p[c], p[d]].flatMap(v => v.toArray())); uv.push(...UV); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, side: THREE.DoubleSide, transparent: true }));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData = { tile: t, shade: 0.9 + 0.2 * (n * 7919 % 101) / 100 };          // every fired tile is a little different
    map.set(t.name, mesh);
  });
  return map;
}
export const CLAY = { laid: '#a8512f', row: '#fff0da', later: '#d08c66', plain: '#8f8880' };
export function paintClay(mesh, row) {                                                 // laid rows · row being laid · rows to come
  const r = mesh.userData.tile.row, k = r < row ? 'laid' : r === row ? 'row' : 'later';
  mesh.material.color.set(CLAY[k]).multiplyScalar(k === 'row' ? 1 : mesh.userData.shade); mesh.material.opacity = 1;
}
