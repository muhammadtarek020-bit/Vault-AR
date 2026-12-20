// Small motion details of the page: magnetic buttons, light on the glass edges, a sliding selection.
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mouse = { x: -9999, y: -9999, moved: false };

// ---------- magnetic buttons: a loose spring pulls each button toward the cursor, then it settles back softly ----------
const REACH = 16, PULL = 0.1, MAX = 2.5, STIFF = 150, DAMP = 15;
const springs = new Map();                                        // button -> { x, y, vx, vy }
let last = 0;
function tick(now) {
  const dt = Math.min(0.032, (now - last) / 1000 || 0.016); last = now;
  if (mouse.moved || springs.size) {
    const boxes = q => [...document.querySelectorAll(q)].map(e => [e, e.getBoundingClientRect()]), glass = mouse.moved ? boxes('.glass') : [];      // measure everything first, then move: mixing the two makes the browser lay out the page again and again
    for (const [b, r] of boxes('button, #arSlot > *')) {
      let s = springs.get(b);
      if (!s && !mouse.moved) continue;
      if (!r.width) { springs.delete(b); continue; }
      const dx = mouse.x - (r.left + r.width / 2 - (s?.x || 0)), dy = mouse.y - (r.top + r.height / 2 - (s?.y || 0));
      const near = !b.disabled && Math.abs(dx) < r.width / 2 + REACH && Math.abs(dy) < r.height / 2 + REACH;
      if (!s) { if (!near) continue; springs.set(b, s = { x: 0, y: 0, vx: 0, vy: 0 }); }
      const clamp = v => Math.max(-MAX, Math.min(MAX, v)), tx = near ? clamp(dx * PULL * Math.min(1, 60 / r.width)) : 0, ty = near ? clamp(dy * PULL) : 0;
      s.vx += ((tx - s.x) * STIFF - s.vx * DAMP) * dt; s.vy += ((ty - s.y) * STIFF - s.vy * DAMP) * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (!near && Math.abs(s.x) + Math.abs(s.y) < 0.05 && Math.abs(s.vx) + Math.abs(s.vy) < 1) { springs.delete(b); b.style.translate = b.style.scale = ''; continue; }
      b.style.translate = `${s.x.toFixed(2)}px ${s.y.toFixed(2)}px`;
      b.style.scale = near ? '1.012' : '';
    }
    for (const [g, r] of glass) {        // light on the glass edge nearest the cursor
      if (!r.width) continue;
      g.style.setProperty('--mx', mouse.x - r.left + 'px'); g.style.setProperty('--my', mouse.y - r.top + 'px');
    }
    mouse.moved = false;
  }
  requestAnimationFrame(tick);
}
if (!calm) {
  addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = true; }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mouse.x = mouse.y = -9999; mouse.moved = true; });
  requestAnimationFrame(tick);
}

// ---------- the white selection slides from one choice to the next ----------
for (const bar of document.querySelectorAll('.rail, .tabs')) {
  const g = document.createElement('span'); g.className = 'glider'; bar.prepend(g);
  const place = () => {
    const s = bar.querySelector('.sel'); g.style.opacity = s ? 1 : 0; if (!s) return;
    g.style.width = s.offsetWidth + 'px'; g.style.height = s.offsetHeight + 'px'; g.style.transform = `translate(${s.offsetLeft}px, ${s.offsetTop}px)`;
  };
  new MutationObserver(m => { if (m.some(x => x.target !== g)) place(); }).observe(bar, { subtree: true, attributes: true, attributeFilter: ['class'] });
  new ResizeObserver(place).observe(bar); document.fonts.ready.then(place);
}
