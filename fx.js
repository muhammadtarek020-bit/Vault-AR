// Small motion details of the page: magnetic buttons, light on the glass edges, a sliding selection.
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mouse = { x: -9999, y: -9999, moved: false };

// ---------- magnetic buttons: a loose spring pulls each button toward the cursor, then it wobbles back ----------
const REACH = 34, PULL = 0.24, MAX = 7, STIFF = 210, DAMP = 11;
const springs = new Map();                                        // button -> { x, y, vx, vy }
let last = 0;
function tick(now) {
  const dt = Math.min(0.032, (now - last) / 1000 || 0.016); last = now;
  if (mouse.moved || springs.size) {
    for (const b of document.querySelectorAll('button, #arSlot > *')) {
      let s = springs.get(b);
      if (!s && !mouse.moved) continue;
      const r = b.getBoundingClientRect(); if (!r.width) { springs.delete(b); continue; }
      const dx = mouse.x - (r.left + r.width / 2 - (s?.x || 0)), dy = mouse.y - (r.top + r.height / 2 - (s?.y || 0));
      const near = !b.disabled && Math.abs(dx) < r.width / 2 + REACH && Math.abs(dy) < r.height / 2 + REACH;
      if (!s) { if (!near) continue; springs.set(b, s = { x: 0, y: 0, vx: 0, vy: 0 }); }
      const clamp = v => Math.max(-MAX, Math.min(MAX, v)), tx = near ? clamp(dx * PULL * Math.min(1, 60 / r.width)) : 0, ty = near ? clamp(dy * PULL) : 0;
      s.vx += ((tx - s.x) * STIFF - s.vx * DAMP) * dt; s.vy += ((ty - s.y) * STIFF - s.vy * DAMP) * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (!near && Math.abs(s.x) + Math.abs(s.y) < 0.05 && Math.abs(s.vx) + Math.abs(s.vy) < 1) { springs.delete(b); b.style.translate = b.style.rotate = b.style.scale = ''; continue; }
      const speed = Math.min(1, Math.hypot(s.vx, s.vy) / 260);     // jelly: stretches a little while it moves
      b.style.translate = `${s.x.toFixed(2)}px ${s.y.toFixed(2)}px`;
      b.style.rotate = `${(Math.max(-60, Math.min(60, s.vx)) * 0.025 * Math.min(1, 80 / r.width)).toFixed(2)}deg`;
      b.style.scale = `${(1 + (near ? 0.025 : 0) + speed * 0.03).toFixed(3)} ${(1 + (near ? 0.025 : 0) - speed * 0.03).toFixed(3)}`;
    }
    if (mouse.moved) for (const g of document.querySelectorAll('.glass')) {        // light on the glass edge nearest the cursor
      const r = g.getBoundingClientRect(); if (!r.width) continue;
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
