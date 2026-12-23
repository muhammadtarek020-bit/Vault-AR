// Three vaults in one picture: hand-built (scanned from photos), perfect (the design) and AR-built (the tiles checked in the headset).
// Hand and AR are judged by the same rule: how far the tile lies above or below the design surface, read at its 4 corners.
// Sliding along the surface cannot be seen in a scan, so it is left out for both.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
// the design curve by its length: at(s) = [x, z, normal x, normal z] in metres, s from the foot at -x
export function curve({ catenary_a_m: a, half_span_m: h, crown_m: c }) {
  const S0 = a * Math.sinh(h / a); return { S: 2 * S0, s: x => a * Math.sinh(x / a) + S0, at(s) { const x = a * Math.asinh((s - S0) / a), k = Math.cosh(x / a); return [x, c - a * (k - 1), Math.sinh(x / a) / k, 1 / k]; } };
}
export const between = (c, u, v) => (c[0] * (1 - u) + c[1] * u) * (1 - v) + (c[3] * (1 - u) + c[2] * u) * v;      // corners 0-1 along the tile, 3-2 on the other side
export function off(corners) { let s = 0; for (let i = 0; i < 11; i++) for (let j = 0; j < 11; j++) s += Math.abs(between(corners, i / 10, j / 10)); return { corners, avg: s / 121, worst: Math.max(...corners.map(Math.abs)) }; }
export const ofCheck = r => off([r.devN[0], r.devN[r.nu - 1], r.devN[r.nu * r.nv - 1], r.devN[r.nu * (r.nv - 1)]]);
const mean = (l, k) => l.length ? l.reduce((s, r) => s + r[k], 0) / l.length : null;
export function compareStats(hand, results) {
  const H = new Map(Object.entries(hand.tiles).filter(([, c]) => c[4] >= 50).map(([n, c]) => [n, off(c.slice(0, 4))])), A = new Map(results.map(r => [r.tile, ofCheck(r)])), same = [...A.keys()].filter(n => H.has(n));
  const sum = l => ({ n: l.length, avg: mean(l, 'avg'), worst: l.length ? Math.max(...l.map(r => r.worst)) : null }), pick = M => sum(same.map(n => M.get(n)));
  return { H, A, hand: sum([...H.values()]), ar: sum([...A.values()]), sameHand: pick(H), sameAR: pick(A) };
}
export const compareCSV = ({ H, A }, data) => ['tile,row,col,hand_built_average_mm,hand_built_worst_corner_mm,ar_built_average_mm,ar_built_worst_corner_mm', ...data.tiles.map(t => [t.name, t.row, t.col, ...[H, A].flatMap(M => { const r = M.get(t.name); return r ? [r.avg.toFixed(1), r.worst.toFixed(1)] : ['', '']; })].join(','))].join('\n');

// ---------- the 3D picture: every tile is a small curved grid with three places, the slider moves between them ----------
export function createCompare(THREE, data, hand, heatColor) {
  const C = curve(data.profile), group = new THREE.Group(), NU = 9, NV = 5, GAP = 0.0015, THICK = 0.014, plain = new THREE.Color(0xd9c7b2), hidden = new THREE.Color(0x8f8880), P3 = new THREE.Vector3(), col = new THREE.Color();
  const devAt = (s, y) => {
    const a = clamp(s / C.S) * (hand.ns - 1), b = clamp(y / (data.size_mm[1] / 1000)) * (hand.ny - 1), i = Math.min(hand.ns - 2, Math.floor(a)), j = Math.min(hand.ny - 2, Math.floor(b)), g = (p, q) => hand.dev[p * hand.ny + q] / 10, f = a - i, h = b - j;
    return [(g(i, j) * (1 - h) + g(i, j + 1) * h) * (1 - f) + (g(i + 1, j) * (1 - h) + g(i + 1, j + 1) * h) * f, hand.seen[Math.round(a) * hand.ny + Math.round(b)] === '1'];
  };
  const line = (pts, opacity) => { const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity, depthTest: false })); l.renderOrder = 5; group.add(l); return l; };
  const edge = [], net = [], on = (s, y, lift = THICK) => { const [x, z, nx, nz] = C.at(s); return new THREE.Vector3(x + nx * lift, z + nz * lift, -y); }, wide = data.size_mm[1] / 1000;
  for (let i = 0; i < 80; i++) for (const y of [0, wide]) edge.push(on(C.S * i / 80, y), on(C.S * (i + 1) / 80, y)); for (const s of [0, C.S]) edge.push(on(s, 0), on(s, wide));
  for (const t of data.tiles) { const [a, b, c] = t.c.slice(4), s0 = C.s(a[0]), s1 = C.s(b[0]); net.push(on(s0, a[1]), on(s0, c[1])); for (let i = 0; i < 4; i++) net.push(on(s0 + (s1 - s0) * i / 4, a[1]), on(s0 + (s1 - s0) * (i + 1) / 4, a[1])); }
  const frame = line(edge, 0.9), grid = line(net, 0.16);
  const index = []; { const id = (l, i, j) => l * NU * NV + j * NU + i, quad = (a, b, c, d) => index.push(a, b, c, a, c, d);
    for (const l of [0, 1]) for (let j = 0; j < NV - 1; j++) for (let i = 0; i < NU - 1; i++) quad(id(l, i, j), id(l, i + 1, j), id(l, i + 1, j + 1), id(l, i, j + 1));
    for (let i = 0; i < NU - 1; i++) for (const j of [0, NV - 1]) quad(id(0, i, j), id(0, i + 1, j), id(1, i + 1, j), id(1, i, j)); for (let j = 0; j < NV - 1; j++) for (const i of [0, NU - 1]) quad(id(0, i, j), id(0, i, j + 1), id(1, i, j + 1), id(1, i, j)); }
  const part = () => { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, side: THREE.DoubleSide, transparent: true })); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m); return m; };
  const laid = part(), rest = part(); let t = 0, k = 1;                                      // rest: tiles the headset has not checked, they fade out towards the AR-built vault
  const move = () => {
    const h = clamp(1 - t), a = clamp(t - 1);
    for (const m of [laid, rest]) {
      const D = m.userData, pos = m.geometry.attributes.position, c = m.geometry.attributes.color; if (!pos) continue;
      for (let i = 0; i < pos.array.length; i++) { pos.array[i] = D.P[i] + k * (D.H[i] * h + D.A[i] * a); c.array[i] = D.cP[i] + (D.cH[i] - D.cP[i]) * h + (D.cA[i] - D.cP[i]) * a; } pos.needsUpdate = c.needsUpdate = true;
    }
    rest.material.opacity = 1 - a; rest.visible = a < 0.99; rest.castShadow = a < 0.5; rest.material.depthWrite = a < 0.01; frame.material.opacity = 0.25 + 0.65 * Math.max(h, a); grid.material.opacity = 0.05 + 0.14 * a;
  };
  return { group, get t() { return t; }, get times() { return k; },
    set(to, times = k) { t = clamp(to, 0, 2); k = times; move(); },
    results(list, s) {
      const by = new Map(list.map(r => [r.tile, r]));
      for (const [m, tiles] of [[laid, data.tiles.filter(q => by.has(q.name))], [rest, data.tiles.filter(q => !by.has(q.name))]]) {
        const D = m.userData = { P: [], H: [], A: [], cP: [], cH: [], cA: [] }, idx = [];
        tiles.forEach((q, n) => {
          const [a, b, c] = q.c.slice(4), s0 = C.s(a[0]), s1 = C.s(b[0]), way = Math.sign(s1 - s0), side = Math.sign(c[1] - a[1]), r = by.get(q.name), M = r && new THREE.Matrix4().fromArray(r.M), ar = r && ofCheck(r).corners; for (const i of index) idx.push(i + n * 2 * NU * NV);
          for (const l of [0, THICK]) for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
            const u = i / (NU - 1), v = j / (NV - 1), S = s0 + way * GAP + (s1 - s0 - 2 * way * GAP) * u, y = a[1] + side * GAP + (c[1] - a[1] - 2 * side * GAP) * v, [x, z, nx, nz] = C.at(S), [d, ok] = devAt(S, y);
            const X = x + nx * l, Z = z + nz * l; D.P.push(X, Z, -y); D.H.push(nx * d / 1000, nz * d / 1000, 0); D.cP.push(...plain.toArray()); D.cH.push(...(ok ? heatColor(d, s) : hidden).toArray());
            if (r) { P3.set(X, y, Z).applyMatrix4(M); D.A.push(P3.x - X, P3.z - Z, y - P3.y); D.cA.push(...col.copy(heatColor(between(ar, u, v), s)).toArray()); } else { D.A.push(0, 0, 0); D.cA.push(...plain.toArray()); }
          }
        });
        m.geometry.dispose(); m.geometry = new THREE.BufferGeometry(); if (!tiles.length) continue;
        m.geometry.setAttribute('position', new THREE.Float32BufferAttribute(D.P, 3)); m.geometry.setAttribute('color', new THREE.Float32BufferAttribute(D.cP, 3)); m.geometry.setIndex(idx);
      }
      move();
    } };
}

// ---------- the graph: one dot per tile, placed by its worst corner, both vaults on the same scale ----------
export function drawDots(cv, { H, A, hand, ar }, s, heatRGB, selected) {
  const dpr = devicePixelRatio || 1, w = cv.clientWidth || 400, rows = [['Hand-built', H, hand], ['AR-built', A, ar]], top = Math.max(s.warnMM * 2, ...[...H.values(), ...A.values()].map(r => r.worst)), max = Math.min(60, Math.ceil((top + 1) / 10) * 10), x0 = 16, x1 = w - 16, X = v => x0 + (x1 - x0) * v / max, hits = [];
  const bins = rows.map(([, M]) => { const b = new Map(); for (const [n, r] of M) { const k = Math.min(max - 1, Math.floor(r.worst)); b.set(k, [...(b.get(k) || []), [n, r]]); } return b; }), high = Math.max(6, ...bins.flatMap(b => [...b.values()].map(l => l.length))), step = Math.min(10, 110 / high), R = Math.min(4, step / 2 - 0.5, (x1 - x0) / max / 2 - 0.4), tall = high * step, rowH = tall + 34, h = rowH * 2 + 30;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = h + 'px'; const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(111,220,151,.10)'; g.fillRect(x0, 24, X(s.okMM) - x0, h - 48);
  rows.forEach(([name, M, sum], i) => {
    const base = rowH * (i + 1); g.fillStyle = '#f7f4f0'; g.font = '500 13px Geist, Segoe UI'; g.textAlign = 'left'; g.fillText(name, x0, base - tall - 12); g.fillStyle = '#d6cfc8'; g.font = '12px Geist, Segoe UI'; g.textAlign = 'right'; g.fillText(sum.n ? `${sum.n} tiles, ${sum.avg.toFixed(1)} mm off on average` : 'no tiles checked yet', x1, base - tall - 12);
    g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, base + 0.5); g.lineTo(x1, base + 0.5); g.stroke();
    for (const [k, l] of bins[i]) l.forEach(([n, r], j) => { const x = X(k + 0.5), y = base - step * (j + 0.5) - 1; g.fillStyle = `rgb(${heatRGB(r.worst, s).map(Math.round)})`; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); if (n === selected) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, R + 2, 0, 7); g.stroke(); } hits.push({ n, i, x, y }); });
  });
  g.fillStyle = '#d6cfc8'; g.font = '12px Geist, Segoe UI'; g.textAlign = 'center'; for (let v = 0; v <= max; v += 10) g.fillText(v === max ? `${v} mm` : v, Math.min(X(v), x1 - 14), h - 10);
  return hits;
}
