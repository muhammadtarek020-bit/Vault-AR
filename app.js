// Catalan Vault AR – Quest page (WebXR immersive-ar, passthrough). v3
// - Placement: touch the 4 floor marks A, B (first foot line) and C, D (second foot line);
//   4 anchors hold it, saved between visits; Lock freezes the placement.
// - Accuracy: averaged touches, best fit over 4 marks, physical-tip (pivot) calibration.
// - Tile check: touch 3 top corners of a laid tile -> rigid fit -> design point cloud compared
//   point by point with the measured tile; heat map + X/Y/Z/angle deviations + fix advice.
// - Live link to the laptop app (Catalan Vault AR) with a 6-digit code.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ARButton } from 'three/addons/webxr/ARButton.js';
import { VERSION, toV, toR, UP, SETOUT_KEYS, STATUS_COLOR, loadSettings, saveSettings, loadData, fitFloor,
  solvePivot, evaluateCheck, heatMesh, checksJSON, checksCSV, download, tileInfo, faceTilt } from './core.js?v=5';
import { join } from './sync.js?v=3';
import { createVoice, resultKeys, numberKeys, tileKeys } from './voice.js?v=12';
import { createSpeaker } from './tts.js?v=10';
import { createAssistant, setKey } from './assistant.js?v=11';
import { createMedia } from './media.js?v=10';

const K = { anchors: 'vaultAR.anchors.v3', adjust: 'vaultAR.adjust.v3', row: 'vaultAR.row', locked: 'vaultAR.locked',
            results: 'vaultAR.checks.v3', scale: 'vaultAR.scale', link: 'vaultAR.linkCode' };
const STEPS_MM = [1, 5, 10];
const SCALES = [1, 2, 5, 10];
const PALETTE = [0x00ff78, 0x00c8ff, 0xff3cdc, 0xffe600];
const PROMPT = {
  A: 'Touch mark A – start of the FIRST foot line.',
  B: 'Touch mark B – other end of the first foot line (1190 mm from A).',
  C: 'Touch mark C – start of the SECOND foot line (opposite A).',
  D: 'Touch mark D – other end of the second foot line.',
};

// ---------- data ----------
const params = new URLSearchParams(location.search);
if (params.has('emulate')) {
  const { XRDevice, metaQuest3 } = await import('https://esm.sh/iwer@2');
  const dev = new XRDevice(metaQuest3); dev.installRuntime({ forceInstall: true }); window.__xrDevice = dev;
}
const data = await loadData();
const NROWS = data.rows;
const mS = data.setoutV;                                   // model set-out marks (three space)
const mMid = SETOUT_KEYS.reduce((a, k) => a.add(mS[k]), new THREE.Vector3()).multiplyScalar(0.25);
const dist = (a, b) => (mS[a].distanceTo(mS[b]) * 1000).toFixed(1);
document.getElementById('dims').textContent =
  `A–B ${dist('A', 'B')} · C–D ${dist('C', 'D')} · A–C ${dist('A', 'C')} · B–D ${dist('B', 'D')} · diagonals A–D ${dist('A', 'D')} / B–C ${dist('B', 'C')} mm`;
document.getElementById('ver').textContent = VERSION;

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0x000000, 0);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.01, 50);
camera.position.set(2.4, 1.7, 1.6);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 0.5, -0.6); orbit.update();
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});
const model = new THREE.Group(); model.matrixAutoUpdate = false; scene.add(model);
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

function rods(segments, radius, color, opacity = 1) {
  const geo = new THREE.CylinderGeometry(radius, radius, 1, 6, 1, true);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, segments.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  segments.forEach(([a, b], i) => {
    const d = new THREE.Vector3().subVectors(b, a);
    q.setFromUnitVectors(UP, d.clone().normalize()); s.set(1, Math.max(d.length(), 1e-6), 1);
    m.compose(a.clone().addScaledVector(d, 0.5), q, s); mesh.setMatrixAt(i, m);
  });
  mesh.count = segments.length;
  return mesh;
}
function label(text, color = '#ffffff', h = 0.035) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.65)'; g.beginPath(); g.roundRect(4, 4, 312, 88, 18); g.fill();
  g.fillStyle = color; g.font = 'bold 50px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 160, 50);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(h * 320 / 96, h, 1); sp.renderOrder = 10;
  return sp;
}
const v3 = p => new THREE.Vector3(p.x, p.y, p.z);

// ---------- tile rows ----------
const rows = [];
for (let r = 1; r <= NROWS; r++) {
  const tiles = data.tiles.filter(t => t.row === r);
  const segs = [], fillPos = [], labels = new THREE.Group();
  for (const t of tiles) {
    const p = t.c.map(toV);
    for (const [i, j] of EDGES) segs.push([p[i], p[j]]);
    fillPos.push(...[p[0], p[1], p[2], p[0], p[2], p[3]].flatMap(v => [v.x, v.y, v.z]));
    const outC = p.slice(0, 4).reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(0.25);
    const inC = p.slice(4, 8).reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(0.25);
    const sp = label(t.name); sp.position.copy(outC).addScaledVector(outC.clone().sub(inC).normalize(), 0.03);
    labels.add(sp);
  }
  const color = PALETTE[(r - 1) % PALETTE.length];
  const fillGeo = new THREE.BufferGeometry();
  fillGeo.setAttribute('position', new THREE.Float32BufferAttribute(fillPos, 3));
  const current = new THREE.Group();
  current.add(rods(segs, 0.0015, color));
  current.add(new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })));
  const done = rods(segs, 0.0008, 0x2fae63, 0.45), ghost = rods(segs, 0.0006, 0xffffff, 0.18);
  model.add(current, done, ghost, labels);
  rows.push({ current, done, ghost, labels });
}
{ // set-out marks and foot lines
  const segs = [[mS.A, mS.B], [mS.C, mS.D]];
  for (const p of Object.values(mS)) {
    segs.push([p.clone().add(new THREE.Vector3(-0.06, 0, 0)), p.clone().add(new THREE.Vector3(0.06, 0, 0))]);
    segs.push([p.clone().add(new THREE.Vector3(0, 0, -0.06)), p.clone().add(new THREE.Vector3(0, 0, 0.06))]);
  }
  model.add(rods(segs, 0.002, 0xff3b30));
  for (const [k, p] of Object.entries(mS)) { const sp = label(k, '#ff6b60', 0.05); sp.position.copy(p).add(new THREE.Vector3(0, 0.05, 0)); model.add(sp); }
}
const heatGroup = new THREE.Group(); model.add(heatGroup);

// ---------- world helpers ----------
const floorGrid = new THREE.Group(); scene.add(floorGrid);
for (const [div, op] of [[80, 0.16], [8, 0.42]]) {
  const g = new THREE.GridHelper(8, div, 0x6fa8ff, 0x6fa8ff);
  g.material.transparent = true; g.material.opacity = op; g.material.depthWrite = false; floorGrid.add(g);
}
const roomGroup = new THREE.Group(); scene.add(roomGroup);
const markers = {};
for (const k of SETOUT_KEYS) {
  const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0x2ee66b });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.003, 8, 32), mat); ring.rotation.x = Math.PI / 2;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.22, 6), mat); pole.position.y = 0.11;
  const cap = label('anchor ' + k, '#2ee66b', 0.03); cap.position.y = 0.26;
  g.add(ring, pole, cap); g.userData.mat = mat; g.visible = false; scene.add(g); markers[k] = g;
}

// ---------- state ----------
let settings = loadSettings();
const S = {
  row: Math.min(NROWS, Math.max(1, +localStorage.getItem(K.row) || 1)),
  showAll: false, labels: true, grid: true, stepIdx: 1,
  scaleIdx: Math.max(0, SCALES.indexOf(+localStorage.getItem(K.scale) || 1)),
  locked: localStorage.getItem(K.locked) === '1',
  mode: 'idle', tmp: [], world: {}, fit: null, tracked: 0, inXR: false,
  cap: null, pivot: null, msg: 'Desktop preview. Enter AR on the Quest to place the vault.', link: 'off',
};
let adjust = (() => { const a = JSON.parse(localStorage.getItem(K.adjust) || 'null'); return a ? new THREE.Matrix4().fromArray(a) : new THREE.Matrix4(); })();
const saveAdjust = () => localStorage.setItem(K.adjust, JSON.stringify(adjust.toArray()));
let anchors = {}, pendingAnchors = null, refSpace = null, session = null, boundedSpace = null;
let results = JSON.parse(localStorage.getItem(K.results) || '[]');
let link = null, dirty = true, lastState = '';

// ---------- voice control ----------
const voice = createVoice({
  onCommand: id => voiceCommand(id),
  onStatus: s => { S.voice = s; document.getElementById('voiceStatus').textContent = s; document.getElementById('voiceBtn').textContent = voice?.on ? 'Turn voice off' : 'Enable voice'; drawMenu(); dirty = true; },
  onHeard: t => { S.heard = t; dirty = true; },
  onQuestion: q => askClaude(q),
  onListening: b => { listening = b; duck(); },
});
const speak = keys => { if (voice.on) voice.say(keys); };
function nextUnchecked() {
  const done = new Set(results.filter(r => r.status === 'OK').map(r => r.tile));
  return data.tiles.find(t => t.row >= S.row && !done.has(t.name))?.name ?? null;
}
function voiceMark() {
  if (!['align', 'check', 'place', 'floor', 'drift'].includes(S.mode) || S.cap) return;      // a stray "mark" does nothing
  const c = controllers.find(c => c.userData.hand === 'right') || controllers.find(c => c.userData.hand);
  if (!c) return;
  S.cap = { c, samples: [], skip: 4 }; c.userData.ballMat.color.set(0xff3b30);
}
function voiceCommand(id) {
  switch (id) {
    case 'check':
      if (!S.fit) return speak(['align_first']);
      act('measure'); return speak(SCALES[S.scaleIdx] === 1 ? ['checking'] : ['sorry']);
    case 'align': act('align'); return speak(S.locked ? ['locked_first'] : ['aligning']);
    case 'mark': return voiceMark();
    case 'finish': if (S.mode === 'check' && S.tmp.length === 3) finishCheck(); return;
    case 'drift': if (!S.fit) return speak(['align_first']); act('drift'); return speak(['ok']);
    case 'rowNext': act('rowNext'); return speak(['row', ...numberKeys(S.row)]);
    case 'rowPrev': act('rowPrev'); return speak(['row', ...numberKeys(S.row)]);
    case 'lock':
      if (!S.locked && !S.fit) return speak(['align_first']);
      if (!S.locked) act('lock'); return speak(['locked']);
    case 'unlock': if (S.locked) act('lock'); return speak(['unlocked']);
    case 'showAll': if (!S.showAll) act('all'); return speak(['showing_all']);
    case 'hideRows': if (S.showAll) act('all'); return speak(['hiding']);
    case 'labelsOn': if (!S.labels) act('labels'); return speak(['labels_on']);
    case 'labelsOff': if (S.labels) act('labels'); return speak(['labels_off']);
    case 'repeat': { const r = results.at(-1); return speak(r ? resultKeys(r) : ['nothing_repeat']); }
    case 'next': {
      const r = results.at(-1), name = r?.status === 'OK' && r.next ? r.next : nextUnchecked();
      return speak(name ? ['next_tile', ...tileKeys(name).slice(1)] : ['nothing_next']);
    }
    case 'cancel': act('cancel'); return speak(['cancelled']);
    case 'stop':                                   // stop talking; if she is quiet, stop the music
      if (speaker.speaking || assistant.busy) { assistant.abort(); speaker.stop(); } else if (media.state === 'playing') media.pause();
      return;
  }
}
async function toggleVoice() {
  if (voice.on) { voice.stop(); localStorage.setItem('vaultAR.voice', '0'); return; }
  try { await voice.start(); localStorage.setItem('vaultAR.voice', '1'); }
  catch (e) { voice.stop(); S.voice = 'could not start: ' + (e.message || e); document.getElementById('voiceStatus').textContent = S.voice; msg('Voice could not start: allow the microphone for this page and try again.'); }
}
document.getElementById('voiceBtn').onclick = toggleVoice;

// ---------- Claude (free questions) ----------
let ownCtx = null;
// music from YouTube (dips while you talk or she speaks)
let listening = false, talking = false, pendingLink = null;
const media = createMedia({ box: document.getElementById('ytBox'), onChange: () => { dirty = true; } });
const duck = () => media.duck(listening || talking || !!assistant?.busy);
const speaker = createSpeaker({ getCtx: () => voice.ctx || (ownCtx ||= new AudioContext()), onSpeaking: b => { voice.setSpeaking(b); talking = b; duck(); },
  onUnavailable: () => voice.say(['need_laptop']),
  onPlay: () => replyStarted(), waitClips: () => voice.say([]),
  remote: { ready: () => !!S.laptopVoice && !!link?.connected, request: (id, text) => link?.send({ type: 'tts', id, text }) } });
let battery = null;
navigator.getBattery?.().then(b => { battery = b; }).catch(() => { });
const tileDesign = t => {
  const info = tileInfo(t), c = info.outC;
  return { centre_mm: [c.x, c.y, c.z].map(v => Math.round(v * 1000)), angle_with_horizontal_deg: +faceTilt(info.n).toFixed(1) };
};
const SYSTEM = (() => {
  const rowLines = [];
  for (let r = 1; r <= NROWS; r++) {
    const ts = data.tiles.filter(t => t.row === r), ang = ts.map(t => faceTilt(tileInfo(t).n));
    rowLines.push(`Row ${r}: ${ts.length} tiles (${ts[0].name} … ${ts.at(-1).name}), angle with horizontal ${Math.min(...ang).toFixed(0)}–${Math.max(...ang).toFixed(0)}°`);
  }
  return `You are the voice assistant inside a Meta Quest 2 headset, helping a UPC student build a Catalan (timbrel) vault with mixed reality guidelines. ` +
`The user talks to you while building, with their hands busy; you answer out loud through the headset speakers.

How to answer – this is a live voice conversation, like talking to a person:
- Speed matters most. Start speaking at once: your first sentence must be short (under 12 words) and give the answer or the gist directly. Never open with filler such as "Sure", "Great question", "Of course" or "Let me".
- Talk like a friendly, sharp assistant standing next to them: natural, warm, confident, human. Contractions are good. Call the user "sir" now and then, not every time.
- Your words are read aloud, so write only plain spoken sentences: no markdown, bullet points, numbered lists, headings, emojis, brackets, URLs or symbols. Say units in words ("12 millimetres", "18 degrees", "the A B foot line"). Round numbers for speech.
- Length follows the question. Quick facts (time, battery, weather, which row): one or two sentences. How-to questions: a spoken walk-through ("First…, then…, finally…") of four to eight short sentences with this project's real numbers. Explanations: a few clear sentences. Never pad or repeat the question.
- You are a general assistant, not only for the vault: answer anything – the time and date, the weather (get_weather), news, facts, sport, prices, maths, translations, advice, construction and structures. For anything current or that you are not sure of, use web_search and give the answer in one or two spoken sentences (no links, no source lists).
- Things only the app knows (alignment, rows, checks, headset battery, date and time) are in the live <app_state>. The headset battery is there when the browser reports it. The controllers' batteries are not available to web apps: say so briefly and tell them they can see it in the Quest menu, under the controllers. Never invent a reading.
- The question comes from speech recognition and is often partly misheard (for example "a line" for "align", "title" or "style" for "tile", "anger" for "anchor", "for" for "four", "mordor" for "mortar", "default" for "the vault"). Work out the most likely meaning and answer that; only if it is truly unclear, ask one short question back. Ignore the wake word "Oculus" (maybe misheard) at the start.
- Music and videos: to play a song, search YouTube with web_search, then call media with action play and the video id; say in a few words what is playing. Pause, resume, stop and volume also go through media. To open a website use open_website (it leaves AR). You cannot control the rest of the Quest (system settings, other apps, brightness, the system volume) – a web page is not allowed to; say so briefly if asked.
- You can operate the app with app_action (start a tile check, start aligning, change row, lock, show all rows) and look up a tile with tile_info. Do it when asked, then say in one sentence what happens next.
- It is one ongoing conversation: remember what was said and answer follow-ups naturally. If they say thanks or that's all, reply in a few words.
The project:
- Catalan vault, 1800 × 1190 × 1200 mm, ${data.tiles.length} flat tiles of 280 × 140 × 14 mm with about 10 mm mortar joints, ${NROWS} rows laid from the feet upwards. Tile names are C<column>-R<row>, e.g. C04-R03 is column 4 of row 3.
- Set-out: four tape crosses on a flat level floor. A and B are the ends of the first foot line, C and D the ends of the second foot line, C opposite A. ` +
`A–B ${dist('A', 'B')} mm, C–D ${dist('C', 'D')} mm, A–C ${dist('A', 'C')} mm, B–D ${dist('B', 'D')} mm, diagonals ${dist('A', 'D')} mm (if both diagonals match, the rectangle is square).
- Coordinates (mm, Rhino): X along A–B, Y from the A–B foot towards the C–D foot, Z up.
${rowLines.join('\n')}

How the app works:
- Placement: "align" asks the user to touch A, B, C, D in that order with the right controller tip (pull the trigger or say "mark"); the vault is fitted to the four marks and held by four anchors that are saved. Lock freezes the placement. A fit error under about 5 mm per mark is good; over 15 mm means a wrong or misread mark – re-tape and align again.
- Guidelines: the current row is shown in colour, laid rows in green, the next ones faintly. Right stick changes row. Left stick nudges the vault by 1, 5 or 10 mm (only when unlocked).
- Tile check: after laying a tile, "check the tile", let go of the tile, then touch its top corners (4 is best: the 4th shows twist and bad touches; or 3, then press Check tile again or say "finish"). Every result has a precision (±mm) from the hand jitter, tip calibration, alignment and drift; "borderline" means the result is within that precision of a limit. "Drift check" (or "drift check" by voice): touch a taped mark to see how far tracking has drifted since aligning. The app fits the measured tile to the design tile's 10 mm point cloud and reports X, Y, Z offsets, the angle with the horizontal, the worst point, a heat map, a status (OK, CHECK, FIX by tolerance) and fix advice such as "move 4 mm toward the A–B foot", "raise it 3 mm", "make it steeper by 1.2°". OK means continue with the next tile.
- Tolerances are in the state (ok / warn in mm and degrees). Results can be exported to Rhino from the laptop app.
- Voice: plain commands (check the tile, mark, next row, previous row, lock, unlock, show all, hide rows, labels on, labels off, repeat, what's next, cancel, stop) work offline; everything else comes to you.

Procedures you can walk the user through:
- Setting out and aligning the four anchor points: tape four crosses on a flat, level floor; A and B ${dist('A', 'B')} mm apart for the first foot line, then C opposite A and D opposite B, ${dist('A', 'C')} mm from A and B, with C to D also ${dist('C', 'D')} mm. Check both diagonals are ${dist('A', 'D')} mm; if they differ, slide C and D sideways until they match, then the rectangle is square. In the headset, say "Oculus, align" (or press align), then touch the centre of cross A with the tip of the right controller and pull the trigger or say "mark", then B, then C, then D, in that order, holding the controller still for a moment each time. The vault snaps onto the four marks and the four anchors are saved, so it stays in place next time. Look at the fit error: under about 5 mm per mark is good; over 15 mm means a cross was touched wrongly or a tape moved, so check the tape and align again. Then say "lock" so it cannot move by accident. Fine adjustment is possible with the left stick before locking (1, 5 or 10 mm steps).
- Laying a tile: go to the row (start with row 1 at the feet), wet the tile, put fast-setting plaster on the edges that touch the neighbours and the support, press it into the coloured guideline of its slot so its top face matches the guide, hold it a few seconds until the plaster grabs, then say "check the tile" and touch three top corners, saying "mark" at each. Follow the advice (move, raise, lower, steeper, flatter) while the plaster is still soft, or carry on if it says OK.
- Row by row: finish a row, check it, then say "next row". Work symmetrically from both feet towards the crown.
Catalan vault practice you can advise on: first layer laid with fast-setting gypsum (plaster) so each tile holds after a few seconds, pressing the tile against its neighbours along the guide; later layers with cement or lime mortar and staggered joints; wet the tiles before laying; keep joints about 10 mm; work symmetrically from both feet towards the crown; check each tile against the guideline before the plaster sets.`;
})();

function stateText() {
  const counts = { OK: 0, CHECK: 0, FIX: 0 }; results.forEach(r => counts[r.status]++);
  const last = results.slice(-5).map(r => `${r.tile} ${r.status}: X ${r.dx} Y ${r.dy} Z ${r.dz} mm, angle diff ${r.dAngle}°, worst ${r.maxMM} mm; advice: ${r.advice}`);
  const lastR = results.at(-1), next = lastR?.status === 'OK' && lastR.next ? lastR.next : nextUnchecked();
  return [
    `local date and time: ${new Date().toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })} (${Intl.DateTimeFormat().resolvedOptions().timeZone})`,
    `headset battery: ${battery ? Math.round(battery.level * 100) + '%' + (battery.charging ? ' (charging)' : ' (not charging)') : 'not reported by the browser'}`,
    `in AR: ${S.inXR}; scale: 1:${SCALES[S.scaleIdx]}`,
    `aligned: ${!!S.fit}${S.fit ? ` (fit error per mark mm: ${S.fit.residuals.map((r, i) => (S.fit.keys?.[i] ?? SETOUT_KEYS[i]) + ' ' + r.xy.toFixed(1)).join(', ')})` : ''}; anchors saved: ${SETOUT_KEYS.filter(k => anchors[k]).length}/4, tracked: ${S.tracked}; locked: ${S.locked}`,
    `current row: ${S.row} of ${NROWS}; show all rows: ${S.showAll}; labels: ${S.labels}; nudge step: ${STEPS_MM[S.stepIdx]} mm`,
    `mode: ${S.mode}${S.mode === 'check' ? ` (corners touched ${S.tmp.length}/4)` : S.mode === 'align' ? ` (marks touched ${S.tmp.length}/4)` : ''}`,
    `on-screen message: ${S.msg}`,
    `tolerances: OK ≤ ${settings.okMM} mm and ${settings.okDeg}°, CHECK ≤ ${settings.warnMM} mm and ${settings.warnDeg}°, otherwise FIX`,
    `tile checks: ${results.length} (OK ${counts.OK}, CHECK ${counts.CHECK}, FIX ${counts.FIX}); tiles OK: ${new Set(results.filter(r => r.status === 'OK').map(r => r.tile)).size}/${data.tiles.length}`,
    `latest checks:${last.length ? '\n  ' + last.join('\n  ') : ' none'}`,
    `next tile to lay/check: ${next ?? 'none'}`,
    `laptop link: ${S.link}`,
    `music: ${media.state}${media.title ? ' – ' + media.title : ''}, volume ${media.volume}%`,
  ].join('\n');
}
const WMO = { 0: 'clear sky', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'freezing fog', 51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle',
  61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'heavy freezing rain', 71: 'light snow', 73: 'snow', 75: 'heavy snow', 77: 'snow grains',
  80: 'light showers', 81: 'showers', 82: 'violent showers', 85: 'snow showers', 86: 'heavy snow showers', 95: 'thunderstorm', 96: 'thunderstorm with hail', 99: 'thunderstorm with heavy hail' };
async function weather(place) {
  let lat = 41.389, lon = 2.113, name = 'Barcelona (UPC)';                       // build site default
  if (place && place.trim()) {
    const g = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=' + encodeURIComponent(place.trim())).then(r => r.json());
    const h = g.results?.[0]; if (!h) return `No place called ${place} was found.`;
    lat = h.latitude; lon = h.longitude; name = [h.name, h.admin1, h.country].filter(Boolean).join(', ');
  }
  const w = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=auto&forecast_days=3` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,sunset').then(r => r.json());
  const c = w.current, d = w.daily;
  return JSON.stringify({ place: name, local_time: c.time, now: { sky: WMO[c.weather_code] ?? c.weather_code, temperature_C: c.temperature_2m, feels_like_C: c.apparent_temperature,
      humidity_pct: c.relative_humidity_2m, precipitation_mm: c.precipitation, wind_kmh: c.wind_speed_10m, gusts_kmh: c.wind_gusts_10m },
    days: d.time.map((day, i) => ({ date: day, sky: WMO[d.weather_code[i]] ?? d.weather_code[i], min_C: d.temperature_2m_min[i], max_C: d.temperature_2m_max[i],
      rain_chance_pct: d.precipitation_probability_max[i], rain_mm: d.precipitation_sum[i], max_wind_kmh: d.wind_speed_10m_max[i], sunset: d.sunset[i] })) });
}
function openWebsite(url) {
  const w = window.open(url, '_blank');
  if (w) return `Opened ${url} in a new tab.`;
  // the browser blocks tabs that were not opened by a tap: show a big link on the page instead
  pendingLink = url;
  const a = document.getElementById('openLink'); a.href = url; a.textContent = 'Open: ' + url; a.parentElement.hidden = false;
  return `The browser needs a tap to open it: a link to ${url} is now shown at the top of the page (outside AR). Tell the user to tap it.`;
}
function runTool(name, input) {
  if (name === 'media') {
    switch (input.action) {
      case 'play': return media.play(input.video_id, input.title).catch(e => 'Could not start the player: ' + (e.message || e));
      case 'pause': return media.pause();
      case 'resume': return media.resume();
      case 'stop': return media.stop();
      case 'set_volume': return media.setVolume(input.volume);
    }
  }
  if (name === 'open_website') return openWebsite(input.url);
  if (name === 'get_weather') return weather(input.place).catch(e => 'Weather service not reachable: ' + (e.message || e));
  if (name === 'tile_info') {
    const id = input.tile.toUpperCase().replace(/\s+/g, '').replace(/^C(\d)-/, 'C0$1-').replace(/-R(\d)$/, '-R0$1');
    const t = data.byName[id];
    if (!t) return `No tile called ${input.tile}. Names look like C04-R03 (columns and rows with two digits).`;
    const r = [...results].reverse().find(x => x.tile === t.name);
    return JSON.stringify({ tile: t.name, row: t.row, column: t.col, ...tileDesign(t),
      tiles_in_row: data.tiles.filter(x => x.row === t.row).length,
      latest_check: r ? { status: r.status, dx: r.dx, dy: r.dy, dz: r.dz, dAngle: r.dAngle, maxMM: r.maxMM, advice: r.advice, time: r.time } : null });
  }
  const before = S.msg;
  switch (input.action) {
    case 'check_tile':
      if (!S.fit) return 'Not possible: the vault is not aligned yet. The user must align (touch A, B, C, D) first.';
      act('measure'); break;
    case 'align': if (S.locked) return 'Not possible: placement is locked. Unlock first.'; act('align'); break;
    case 'next_row': act('rowNext'); break;
    case 'previous_row': act('rowPrev'); break;
    case 'go_to_row': S.row = Math.min(NROWS, Math.max(1, input.row)); applyRows(); localStorage.setItem(K.row, S.row); break;
    case 'lock': if (!S.fit) return 'Not possible: align first.'; if (!S.locked) act('lock'); break;
    case 'unlock': if (S.locked) act('lock'); break;
    case 'show_all_rows': if (!S.showAll) act('all'); break;
    case 'hide_rows': if (S.showAll) act('all'); break;
    case 'labels_on': if (!S.labels) act('labels'); break;
    case 'labels_off': if (S.labels) act('labels'); break;
    case 'cancel': act('cancel'); break;
    case 'repeat_last_result': { const r = results.at(-1); return r ? `Last check: ${r.tile} ${r.status}, X ${r.dx} Y ${r.dy} Z ${r.dz} mm, angle diff ${r.dAngle}°, worst ${r.maxMM} mm. Advice: ${r.advice}` : 'No checks yet.'; }
  }
  return `Done. Row now ${S.row}, mode ${S.mode}, locked ${S.locked}. App message: ${S.msg !== before ? S.msg : '(unchanged)'}`;
}
const chatLog = [];
function showChat() {
  document.getElementById('chatLog').innerHTML = chatLog.slice(-6).map(c =>
    `<div><b>You:</b> ${c.q.replace(/</g, '&lt;')}</div><div class="muted" style="margin-bottom:6px"><b>Claude:</b> ${(c.a || '…').replace(/</g, '&lt;')}</div>`).join('');
}
const assistant = createAssistant({
  system: SYSTEM, getState: stateText, runTool,
  onSentence: s => { voice.said(s); speaker.say(s); const c = chatLog.at(-1); if (c) { c.a = (c.a ? c.a + ' ' : '') + s; msg('Claude: ' + c.a); showChat(); } },
  onWorking: () => fill('first', 'one_moment'),          // a web search / weather lookup has started
  onStatus: s => { if (s) { S.claude = s; document.getElementById('claudeStatus').textContent = s; } else document.getElementById('claudeStatus').textContent = assistant?.hasKey ? 'ready' : 'no API key'; },
});
// If the answer is slow to start, say so in the same voice instead of staying silent:
// after 1.8 s "One moment" / "Let me check" / "Give me a second", after 8 s "Still on it, sir…".
let reply = null;
const FILLERS = ['one_moment', 'let_me_check', 'one_sec'];
function fill(slot, key) {
  const r = reply; if (!r || r.played || r[slot]) return;
  r[slot] = true; voice.say([key || FILLERS[r.n++ % FILLERS.length]]);
}
function replyStarted() {
  const r = reply; if (!r || r.played) return;
  r.played = true; r.secs = (performance.now() - r.t0) / 1000; r.timers.forEach(clearTimeout);
}
let fillerTurn = 0;
async function askClaude(q) {
  speaker.stop(); assistant.abort();
  reply?.timers.forEach(clearTimeout);
  const r = reply = { t0: performance.now(), played: false, n: fillerTurn++, timers: [] };
  r.timers.push(setTimeout(() => fill('first'), 1800), setTimeout(() => fill('still', 'still_working'), 8000));
  chatLog.push({ q, a: '' }); showChat(); msg('You: ' + q);
  const asking = assistant.ask(q); duck();    // music dips while she thinks and talks
  await asking;
  r.timers.forEach(clearTimeout);           // the whole answer is in: no more fillers
  await speaker.say('');                    // wait until the answer has been spoken
  link?.send({ type: 'chat', q, a: chatLog.at(-1)?.a || '', secs: r.secs ? +r.secs.toFixed(1) : null });
  duck();
  voice.keepAwake(15000);                   // conversation: follow-up questions without "Oculus" for 15 s
}
function setKeyStatus() { document.getElementById('claudeStatus').textContent = assistant.hasKey ? 'ready' : 'no API key'; dirty = true; }
document.getElementById('claudeKeyBtn').onclick = () => { const i = document.getElementById('claudeKey'); setKey(i.value); i.value = ''; setKeyStatus(); };
document.getElementById('askBtn').onclick = () => { const i = document.getElementById('askText'); if (i.value.trim()) { askClaude(i.value.trim()); i.value = ''; } };
setKeyStatus();

// ---------- placement ----------
function refit() {
  const keys = SETOUT_KEYS.filter(k => S.world[k]);
  if (keys.length < 2) return;
  S.fit = fitFloor(keys.map(k => mS[k]), keys.map(k => S.world[k]));
  S.fit.keys = keys;
}
function scaleMat() {
  const s = 1 / SCALES[S.scaleIdx];
  return new THREE.Matrix4().makeTranslation(mMid.x, mMid.y, mMid.z).multiply(new THREE.Matrix4().makeScale(s, s, s))
    .multiply(new THREE.Matrix4().makeTranslation(-mMid.x, -mMid.y, -mMid.z));
}
function updatePlacement() {
  if (!S.inXR) { model.matrix.copy(scaleMat()); model.visible = true; }
  else if (S.fit) {
    model.matrix.copy(S.fit.M.clone().multiply(adjust).multiply(scaleMat())); model.visible = true;
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); S.fit.M.decompose(p, q, s);
    floorGrid.quaternion.copy(q); floorGrid.position.copy(mMid.clone().applyMatrix4(S.fit.M)).setY(S.fit.floorY + 0.002);
  } else { model.visible = false; floorGrid.position.set(0, 0.002, 0); }
  model.matrixWorldNeedsUpdate = true;
  floorGrid.visible = roomGroup.visible = S.grid && S.inXR;
  for (const k of SETOUT_KEYS) {
    const g = markers[k], p = S.world[k];
    g.visible = S.inXR && !!p; if (p) g.position.copy(p);
    g.userData.mat.color.set(anchors[k] ? (anchors[k].tracked ? 0x2ee66b : 0xffb020) : 0x9aa3ad);
  }
}

// ---------- rows / UI ----------
function applyRows() {
  rows.forEach((g, i) => {
    const r = i + 1;
    g.current.visible = r === S.row; g.labels.visible = r === S.row && S.labels;
    g.done.visible = r < S.row; g.ghost.visible = r > S.row && S.showAll;
  });
  localStorage.setItem(K.row, S.row);
  document.getElementById('rowLabel').textContent = `Row ${S.row} / ${NROWS}`;
  document.getElementById('all').textContent = S.showAll ? 'Hide later rows' : 'Show all';
  document.getElementById('scaleBtn').textContent = `Scale 1:${SCALES[S.scaleIdx]}`;
  drawMenu(); dirty = true;
}
function msg(t) { S.msg = t; document.getElementById('status').textContent = t; drawMenu(); dirty = true; }
const blockedIfLocked = () => { if (S.locked) { msg('Placement is LOCKED. Unlock it first (menu or laptop).'); return true; } return false; };

function act(id) {
  switch (id) {
    case 'align':
      if (blockedIfLocked()) break;
      S.mode = 'align'; S.tmp = []; msg('ALIGN (1/4): ' + PROMPT.A + ' Hold the tip still and pull the trigger.'); break;
    case 'measure':
      if (!S.fit) { msg('Align first (A, B, C, D), then check tiles.'); break; }
      if (SCALES[S.scaleIdx] !== 1) { msg('Checks only work at scale 1:1.'); break; }
      if (S.mode === 'check' && S.tmp.length === 3) { finishCheck(); break; }        // pressed again after 3 corners: finish with 3
      S.mode = 'check'; S.tmp = []; S.tmpSpread = [];
      msg('CHECK TILE (1/4): let go of the tile, then touch a TOP corner with the tip – pull the trigger or say "mark".'); break;
    case 'drift':
      if (!S.fit) { msg('Place or align the vault first.'); break; }
      S.mode = 'drift'; S.tmp = [];
      msg('DRIFT CHECK: touch the tape you put under a corner pole (A, B, C or D) – pull the trigger or say "mark".'); break;
    case 'tip':
      S.mode = 'tip'; msg('TIP CALIBRATION: put the physical tip on a fixed point (tape cross), pull the trigger, then tilt the controller around that point in all directions for 6 s without the tip sliding.'); break;
    case 'lock':
      if (!S.locked && !S.fit) { msg('Align first, then lock.'); break; }
      S.locked = !S.locked; localStorage.setItem(K.locked, S.locked ? '1' : '0');
      msg(S.locked ? 'LOCKED. The vault stays exactly here, also when you look away; moving is disabled. Tip: stick a small piece of tape under one corner pole – touching it later (Drift check) shows if anything moved.' : 'Unlocked – you can align and nudge again.');
      break;
    case 'cancel': S.mode = 'idle'; S.tmp = []; S.tmpSpread = []; S.cap = S.pivot = null; msg('Cancelled.'); break;
    case 'auto': autoPlace(); break;
    case 'place':
      if (blockedIfLocked()) break;
      if (!S.inXR) { msg('Enter AR first.'); break; }
      S.mode = 'place'; S.tmp = []; msg('PLACE: touch the floor where the middle of the vault should go and pull the trigger. It will face you.'); break;
    case 'floor':
      if (!S.inXR) { msg('Enter AR first.'); break; }
      if (S.locked) { blockedIfLocked(); break; }
      S.mode = 'floor'; S.tmp = []; msg('FLOOR LEVEL: touch the real floor with the controller tip and pull the trigger.'); break;
    case 'scale':
      S.scaleIdx = (S.scaleIdx + 1) % SCALES.length; localStorage.setItem(K.scale, SCALES[S.scaleIdx]);
      msg(SCALES[S.scaleIdx] === 1 ? 'Scale 1:1 – real size, for building.' : `PREVIEW 1:${SCALES[S.scaleIdx]} – not for building or checking.`);
      applyRows(); break;
    case 'rowPrev': S.row = Math.max(1, S.row - 1); applyRows(); break;
    case 'rowNext': S.row = Math.min(NROWS, S.row + 1); applyRows(); break;
    case 'all': S.showAll = !S.showAll; applyRows(); break;
    case 'labels': S.labels = !S.labels; applyRows(); break;
    case 'grid': S.grid = !S.grid; drawMenu(); dirty = true; break;
    case 'step': S.stepIdx = (S.stepIdx + 1) % STEPS_MM.length; drawMenu(); dirty = true; break;
    case 'undo':
      if (results.length) { const r = results.pop(); saveResults(); msg(`Deleted check of ${r.tile}.`); } else msg('No checks to delete.');
      break;
  }
}
function nudge(dx, dz, rotDeg = 0, dy = 0) {
  if (!S.fit || blockedIfLocked()) return;
  if (dy) { adjust.premultiply(new THREE.Matrix4().makeTranslation(0, dy, 0)); saveAdjust(); msg(`Height ${heightMM() > 0 ? '+' : ''}${heightMM()} mm above the floor.`); dirty = true; return; }
  let d;
  if (rotDeg) d = new THREE.Matrix4().makeTranslation(mMid.x, 0, mMid.z).multiply(new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(rotDeg)))
    .multiply(new THREE.Matrix4().makeTranslation(-mMid.x, 0, -mMid.z));
  else d = new THREE.Matrix4().makeTranslation(dx, 0, dz);
  adjust.multiply(d); saveAdjust();
  msg(rotDeg ? `Rotated ${rotDeg > 0 ? '+' : ''}${rotDeg}°.` : `Moved ${(Math.hypot(dx, dz) * 1000).toFixed(0)} mm.`);
}

const heightMM = () => Math.round(adjust.elements[13] * 1000);
// put the vault's floor centre at `centre` (world), turned so you look across its width (you see the arch from the side)
function placeAt(centre, how) {
  if (blockedIfLocked()) return;
  const cam = renderer.xr.getCamera(), dir = new THREE.Vector3();
  cam.getWorldDirection(dir); dir.y = 0; if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1); dir.normalize();
  const R = new THREE.Matrix4().makeRotationY(Math.atan2(-dir.x, -dir.z));
  S.world = {};
  for (const k of SETOUT_KEYS) { const v = mS[k].clone().sub(mMid).applyMatrix4(R).add(centre); v.y = centre.y; S.world[k] = v; }
  refit();
  for (const k of SETOUT_KEYS) anchors[k]?.anchor?.delete?.();
  anchors = {}; adjust.identity(); saveAdjust(); S.alignErr = null; S.placedBy = 'free'; S.drift = null;
  S.mode = 'idle'; S.tmp = []; pendingAnchors = { ...S.world };
  msg(`Placed ${how}. Turn and move it with the laptop if needed, then Lock. For building, align to the 4 taped marks.`);
  speak(['aligned']);
}
function autoPlace() {
  if (!S.inXR) { msg('Enter AR first.'); return; }
  const cam = renderer.xr.getCamera(), p = new THREE.Vector3(), dir = new THREE.Vector3();
  cam.getWorldPosition(p); cam.getWorldDirection(dir); dir.y = 0; if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1); dir.normalize();
  placeAt(p.add(dir.multiplyScalar(1.8)).setY(S.floorY ?? 0), 'automatically, 1.8 m in front of you');
}
// called with an averaged tip position (world space)
function capture(p, spread = 0) {
  if (S.mode === 'place') { S.floorY = p.y; placeAt(p.clone(), 'where you touched the floor'); return; }
  if (S.mode === 'floor') {
    S.floorY = p.y; S.mode = 'idle'; S.tmp = [];
    if (S.fit) { adjust.elements[13] = p.y - S.fit.floorY; saveAdjust(); }
    msg(`Floor level set to the point you touched${S.fit ? ' – the vault now stands on it' : ''}.`); speak(['ok']); dirty = true; return;
  }
  if (S.mode === 'align') {
    S.tmp.push(p.clone());
    const n = S.tmp.length;
    if (n < 4) { msg(`ALIGN (${n + 1}/4): ` + PROMPT[SETOUT_KEYS[n]]); speak([['mark_b', 'mark_c', 'mark_d'][n - 1]]); return; }
    const fit = fitFloor(SETOUT_KEYS.map(k => mS[k]), S.tmp);
    S.world = {};
    SETOUT_KEYS.forEach((k, i) => { S.world[k] = new THREE.Vector3(S.tmp[i].x, fit.floorY, S.tmp[i].z); });   // flat, level floor
    refit();
    for (const k of SETOUT_KEYS) anchors[k]?.anchor?.delete?.();
    anchors = {}; adjust.identity(); saveAdjust();
    S.mode = 'idle'; S.tmp = [];
    pendingAnchors = { ...S.world };
    const res = fit.residuals.map((r, i) => `${SETOUT_KEYS[i]} ${r.xy.toFixed(0)}`).join(', ');
    const worst = Math.max(...fit.residuals.map(r => r.xy)), level = Math.max(...fit.residuals.map(r => Math.abs(r.dz)));
    S.alignErr = +Math.sqrt(fit.residuals.reduce((a, r) => a + r.xy * r.xy + r.dz * r.dz, 0) / fit.residuals.length).toFixed(1); S.placedBy = 'marks'; S.drift = null;
    msg(`Aligned on 4 marks. Fit error (mm): ${res}. Floor level ±${level.toFixed(0)} mm.` +
      (worst > 15 ? ' LARGE ERROR – check the tape marks / which mark is which, and align again.' : ' Saving 4 anchors…'));
    speak(['aligned', 'largest_error', ...numberKeys(worst), 'mm', ...(worst > 15 ? ['check_marks'] : [])]);
    return;
  }
  if (S.mode === 'drift') {
    const local = toR(p.clone().applyMatrix4(model.matrix.clone().invert()));
    const k = SETOUT_KEYS.reduce((a, k) => (Math.hypot(local.x - data.setout[k][0], local.y - data.setout[k][1]) < Math.hypot(local.x - data.setout[a][0], local.y - data.setout[a][1]) ? k : a));
    const sideMM = Math.hypot(local.x - data.setout[k][0], local.y - data.setout[k][1]) * 1000, upMM = (local.z - data.setout[k][2]) * 1000;
    S.drift = { mm: +Math.hypot(sideMM, upMM).toFixed(1), sideMM: +sideMM.toFixed(1), upMM: +upMM.toFixed(1), mark: k, t: Date.now() };
    S.mode = 'idle'; S.tmp = [];
    const big = S.drift.mm > 5;
    msg(`DRIFT at mark ${k}: ${sideMM.toFixed(0)} mm sideways, ${upMM >= 0 ? '+' : ''}${upMM.toFixed(0)} mm up/down.` +
      (big ? ' TOO MUCH – the vault has moved: unlock, put it back with the grip, and lock again.' : ' Good – it is holding still.'));
    speak(big ? ['check_marks'] : ['ok']); link?.send({ type: 'drift', drift: S.drift }); dirty = true;
    return;
  }
  if (S.mode === 'check') {
    const local = toR(p.clone().applyMatrix4(model.matrix.clone().invert()));
    S.tmp.push(local); (S.tmpSpread ||= []).push(+spread.toFixed(2));
    const n = S.tmp.length;
    if (n < 3) { msg(`CHECK TILE (${n + 1}/4): touch ANOTHER top corner of the same tile.`); speak([n === 1 ? 'corner2' : 'corner3']); return; }
    if (n === 3) { msg('CHECK TILE (4/4): touch the LAST corner as a cross-check (shows warp and bad touches) – or press Check tile again / say "finish" to use 3.'); speak(['ok']); return; }
    finishCheck();
  }
}
const DRIFT_MAX_AGE = 30 * 60 * 1000;
function quality() {
  return {
    touchMM: S.tmpSpread || [], tipMM: settings.tipRMS ?? null, placed: S.placedBy || 'free',
    alignMM: S.placedBy === 'marks' ? (S.alignErr ?? null) : 0,
    driftMM: S.drift && Date.now() - S.drift.t < DRIFT_MAX_AGE ? S.drift.mm : null,
  };
}
function finishCheck() {
  const r = evaluateCheck(data, S.tmp, settings, results, quality());
  S.mode = 'idle'; S.tmp = []; S.tmpSpread = [];
  if (r.error) { msg(r.error); speak(['no_tile']); return; }
  speak(resultKeys(r));
  results = results.filter(x => x.tile !== r.tile); results.push(r); saveResults();
  let t = r.summary + (r.status === 'OK' ? ` No correction needed.${r.next ? ' Continue with ' + r.next + '.' : ''}` : ' FIX: ' + r.advice + '.');
  if (!r.sure) t += ` Borderline: the error (±${r.uncMM} mm) is about as big as the margin – check again to confirm.`;
  if (r.badTouch) t += ` A touch slipped by ${r.slipMM} mm (or the tile is cut a different size) – check again.`;
  msg(t); link?.send({ type: 'check', result: r });
}
function saveResults() {
  localStorage.setItem(K.results, JSON.stringify(results));
  drawHeat(); renderTable(); link?.send({ type: 'results', results });
}
function drawHeat() {
  heatGroup.clear();
  for (const r of results) {
    const m = heatMesh(data, r, settings); if (!m) continue;
    heatGroup.add(m);
    const c = new THREE.Vector3(); m.geometry.computeBoundingBox(); m.geometry.boundingBox.getCenter(c);
    const sp = label(`${r.tile} ${r.status}`, '#' + STATUS_COLOR[r.status].toString(16).padStart(6, '0'), 0.028);
    sp.position.copy(c).add(new THREE.Vector3(0, 0.05, 0)); heatGroup.add(sp);
  }
}
function renderTable() {
  document.getElementById('resCount').textContent = results.length;
  const f = v => (v >= 0 ? '+' : '') + v;
  document.getElementById('results').innerHTML = results.slice().reverse().map(r =>
    `<tr class="${r.status}"><td>${r.tile}</td><td>${r.status}</td><td>${f(r.dx)}</td><td>${f(r.dy)}</td><td>${f(r.dz)}</td>` +
    `<td>${f(r.dAngle)}</td><td>${r.maxMM}</td><td>${r.advice}</td></tr>`).join('');
}
document.getElementById('jsonBtn').onclick = () => download('vault_checks.json', checksJSON(data, results, settings));
document.getElementById('csvBtn').onclick = () => download('vault_checks.csv', checksCSV(results), 'text/csv');
document.getElementById('clearBtn').onclick = () => { if (confirm('Delete all tile checks stored on this headset?')) { results = []; saveResults(); } };
document.getElementById('prev').onclick = () => act('rowPrev');
document.getElementById('next').onclick = () => act('rowNext');
document.getElementById('all').onclick = () => act('all');
document.getElementById('scaleBtn').onclick = () => act('scale');

// ---------- in-headset menu ----------
const MW = 512, MH = 780, SH = 270, BH = (MH - SH) / 6;
const BUTTONS = [
  ['align', () => 'Align A·B·C·D'], ['measure', () => 'Check tile'],
  ['lock', () => S.locked ? 'Unlock' : 'Lock placement'], ['tip', () => 'Calibrate tip'],
  ['rowPrev', () => '◀ Row'], ['rowNext', () => 'Row ▶'],
  ['scale', () => `Scale 1:${SCALES[S.scaleIdx]}`], ['all', () => S.showAll ? 'Hide later rows' : 'Show all rows'],
  ['grid', () => S.grid ? 'Floor grid: on' : 'Floor grid: off'], ['labels', () => S.labels ? 'Labels: on' : 'Labels: off'],
  ['drift', () => 'Drift check'], [() => S.mode !== 'idle' ? 'cancel' : 'undo', () => S.mode !== 'idle' ? 'Cancel' : 'Delete last check'],
];
const btnId = b => typeof b[0] === 'function' ? b[0]() : b[0];
const menuCanvas = document.createElement('canvas'); menuCanvas.width = MW; menuCanvas.height = MH;
const menuTex = new THREE.CanvasTexture(menuCanvas); menuTex.colorSpace = THREE.SRGBColorSpace;
const menu = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16 * MH / MW), new THREE.MeshBasicMaterial({ map: menuTex, transparent: true, depthTest: false }));
menu.renderOrder = 20;
let hover = -1;
function drawMenu() {
  const g = menuCanvas.getContext('2d');
  g.clearRect(0, 0, MW, MH);
  g.fillStyle = 'rgba(10,12,14,0.9)'; g.beginPath(); g.roundRect(0, 0, MW, MH, 22); g.fill();
  g.fillStyle = S.locked ? '#ff8a80' : '#fff'; g.font = 'bold 28px system-ui, sans-serif';
  g.fillText(`Row ${S.row}/${NROWS}  ·  1:${SCALES[S.scaleIdx]}  ·  ${S.locked ? 'LOCKED' : 'unlocked'}`, 18, 38);
  g.font = '20px system-ui, sans-serif'; g.fillStyle = '#9fb0c0';
  const nA = SETOUT_KEYS.filter(k => anchors[k]).length;
  g.fillText(`Anchors ${S.tracked}/${nA || 4} · laptop: ${S.link} · voice: ${voice.on ? 'on' : 'off'}`, 18, 68);
  g.fillStyle = SCALES[S.scaleIdx] === 1 ? '#e6edf3' : '#ffb020'; g.font = '21px system-ui, sans-serif';
  let y = 100, line = '';
  for (const w of S.msg.split(' ')) {
    if (g.measureText(line + w).width > MW - 36) { if (y > SH - 14) break; g.fillText(line, 18, y); line = ''; y += 26; }
    line += w + ' ';
  }
  if (y <= SH - 14) g.fillText(line, 18, y);
  BUTTONS.forEach((b, i) => {
    const id = btnId(b), cx = (i % 2) * (MW / 2), cy = SH + Math.floor(i / 2) * BH;
    const active = { align: 'align', measure: 'check', tip: 'tip', drift: 'drift' }[id] === S.mode;
    g.fillStyle = i === hover ? '#2f6fd6' : active ? '#7a5a10' : (id === 'lock' && S.locked) ? '#6a2a2a' : '#262c33';
    g.beginPath(); g.roundRect(cx + 8, cy + 6, MW / 2 - 16, BH - 12, 12); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 24px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(b[1](), cx + MW / 4, cy + BH / 2); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  });
  menuTex.needsUpdate = true;
}

// ---------- controllers ----------
const raycaster = new THREE.Raycaster();
const controllers = [0, 1].map(i => {
  const c = renderer.xr.getController(i);
  const ballMat = new THREE.MeshBasicMaterial({ color: 0xffe600 });
  const tipGeo = new THREE.ConeGeometry(0.0045, 0.03, 20); tipGeo.rotateX(-Math.PI / 2); tipGeo.translate(0, 0, 0.015);   // apex at the origin, pointing forward
  const tip = new THREE.Mesh(tipGeo, ballMat);
  const stem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xffe600 }));
  const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.0006, 0.0006, 1, 6), new THREE.MeshBasicMaterial({ color: 0x6fa8ff }));
  ray.rotation.x = Math.PI / 2; ray.visible = false;
  c.add(tip, stem, ray);
  c.userData = { tip, stem, ray, ballMat, hand: null };
  c.addEventListener('connected', e => {
    c.userData.hand = e.data.handedness; setTip(c);
    if (e.data.handedness === 'left') { menu.position.set(0, 0.1, -0.06); menu.rotation.x = -0.7; c.add(menu); drawMenu(); }
  });
  c.addEventListener('disconnected', () => { if (menu.parent === c) c.remove(menu); });
  c.addEventListener('select', () => {
    if (c.userData.hand === 'right' && hover >= 0) { act(btnId(BUTTONS[hover])); return; }
    if (S.mode === 'tip') { S.pivot = { c, mats: [], t0: performance.now() }; msg('Keep the tip on the point and tilt the controller around it…'); return; }
    if (S.mode !== 'idle' && !S.cap) { S.cap = { c, samples: [], skip: 8 }; c.userData.ballMat.color.set(0xff3b30); }
  });
  scene.add(c);
  return c;
});
function setTip(c) {
  const o = settings.tip[c.userData.hand] || [0, 0, -0.035];
  c.userData.tip.position.fromArray(o);
  c.userData.stem.geometry.setFromPoints([new THREE.Vector3(), new THREE.Vector3().fromArray(o)]);
}
const tipWorld = c => c.userData.tip.getWorldPosition(new THREE.Vector3());

function updateCapture() {
  if (S.cap) {
    const cap = S.cap;
    if (cap.skip > 0) cap.skip--; else cap.samples.push(tipWorld(cap.c));
    if (cap.samples.length >= settings.captureFrames) {
      S.cap = null; cap.c.userData.ballMat.color.set(0xffe600);
      const mean = cap.samples.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / cap.samples.length);
      const spread = Math.sqrt(cap.samples.reduce((s, p) => s + p.distanceToSquared(mean), 0) / cap.samples.length) * 1000;
      if (spread > settings.holdMM) { msg(`Hand moved (±${spread.toFixed(1)} mm). Hold the tip still and pull the trigger again (or say "mark").`); speak(['hold_still']); }
      else capture(mean, spread);
    }
  }
  if (S.pivot) {
    const pv = S.pivot;
    pv.c.updateMatrixWorld(); pv.mats.push(pv.c.matrixWorld.clone());
    if (performance.now() - pv.t0 > 6000) {
      S.pivot = null; S.mode = 'idle';
      const r = solvePivot(pv.mats);
      if (!r || r.spreadDeg < 25) msg('Not enough tilting. Run Calibrate tip again and tilt the controller further (about 30–45° each way).');
      else if (r.rmsMM > 4) msg(`The tip slid (±${r.rmsMM.toFixed(1)} mm). Run Calibrate tip again keeping the tip fixed.`);
      else {
        settings.tip[pv.c.userData.hand] = r.offset.toArray().map(x => +x.toFixed(5)); settings.tipRMS = +r.rmsMM.toFixed(1); saveSettings(settings);
        controllers.forEach(c => c.userData.hand && setTip(c));
        msg(`Tip calibrated (${pv.c.userData.hand}): ±${r.rmsMM.toFixed(1)} mm. The yellow ball now sits on your physical tip – touch marks and tiles with it.`);
      }
    }
  }
}
function updatePointer() {
  const right = controllers.find(c => c.userData.hand === 'right');
  let h = -1;
  if (right && menu.parent) {
    raycaster.setFromXRController(right);
    const hit = raycaster.intersectObject(menu, false)[0];
    right.userData.ray.visible = !!hit;
    if (hit) {
      right.userData.ray.scale.set(1, hit.distance, 1); right.userData.ray.position.set(0, 0, -hit.distance / 2);
      const px = hit.uv.x * MW, py = (1 - hit.uv.y) * MH;
      if (py > SH) h = Math.floor((py - SH) / BH) * 2 + Math.floor(px / (MW / 2));
      if (h >= BUTTONS.length) h = -1;
    }
  }
  if (h !== hover) { hover = h; drawMenu(); }
}
const prevBtn = new Map();
const pressed = (key, now) => { const was = prevBtn.get(key); prevBtn.set(key, now); return now && !was; };
// ---------- grab the vault: hold the right grip, the vault follows your hand on the floor; thumbstick turns it ----------
let grab = null;
function grabStart() {
  const c = controllers.find(c => c.userData.hand === 'right'); if (!c || S.cap || S.mode !== 'idle') return;
  if (S.locked) { msg('Placement is LOCKED. Unlock it first to move the vault.'); return; }
  c.updateMatrixWorld();
  if (!S.fit) { const p = tipWorld(c); placeAt(new THREE.Vector3(p.x, S.floorY ?? 0, p.z), 'at your hand'); }
  for (const k of SETOUT_KEYS) anchors[k]?.anchor?.delete?.();
  anchors = {}; pendingAnchors = null;                              // anchors would pull it back while moving
  const W0 = Object.fromEntries(SETOUT_KEYS.map(k => [k, S.world[k].clone()]));
  const c0 = SETOUT_KEYS.reduce((a, k) => a.add(W0[k]), new THREE.Vector3()).multiplyScalar(0.25);
  grab = { c, p0: tipWorld(c), W0, c0, turn: 0 };
  c.userData.ballMat.color.set(0x2ee6d6);
  msg('MOVING: keep holding the grip and move your hand or walk – the vault follows on the floor. Right thumbstick left/right turns it. Let go to drop it.');
}
function grabUpdate(dt, sx) {
  if (!grab) return;
  if (Math.abs(sx) > 0.2) grab.turn += -Math.sign(sx) * (Math.abs(sx) - 0.2) / 0.8 * dt * THREE.MathUtils.degToRad(40);   // up to 40°/s
  const d = tipWorld(grab.c).sub(grab.p0); d.y = 0;
  const R = new THREE.Matrix4().makeRotationY(grab.turn);
  S.world = {};
  for (const k of SETOUT_KEYS) S.world[k] = grab.W0[k].clone().sub(grab.c0).applyMatrix4(R).add(grab.c0).add(d);
  refit(); dirty = true;
}
function grabEnd() {
  if (!grab) return;
  grab.c.userData.ballMat.color.set(0xffe600); grab = null;
  S.alignErr = null; S.placedBy = 'free'; S.drift = null; pendingAnchors = { ...S.world };
  msg('Dropped. Move it again with the grip, raise/lower it from the laptop, then press LOCK – it then stays exactly there. Saving anchors…');
  speak(['ok']);
}
let lastPoll = performance.now();
function pollInput() {
  const nowT = performance.now(), dt = Math.min(0.1, (nowT - lastPoll) / 1000); lastPoll = nowT;
  for (const src of session.inputSources) {
    const gp = src.gamepad; if (!gp) continue;
    const b = gp.buttons, sx = gp.axes[2] || 0, sy = gp.axes[3] || 0;
    if (src.handedness === 'right') {
      const g = !!b[1]?.pressed, wasG = prevBtn.get('rGrip'); prevBtn.set('rGrip', g);
      if (g && !wasG) grabStart();
      if (!g && wasG) grabEnd();
      if (grab) { grabUpdate(dt, sx); continue; }                    // while moving, the thumbstick turns the vault
      if (pressed('rA', b[4]?.pressed)) act('align');
      if (pressed('rB', b[5]?.pressed)) act('measure');
      if (pressed('rR', sx > 0.7)) act('rowNext');
      if (pressed('rL', sx < -0.7)) act('rowPrev');
    } else if (src.handedness === 'left') {
      if (pressed('lX', b[4]?.pressed)) act('step');
      if (pressed('lY', b[5]?.pressed)) act('labels');
      if (pressed('lStick', b[3]?.pressed)) act('lock');
      const grip = b[1]?.pressed, st = STEPS_MM[S.stepIdx] / 1000;
      if (grip) {
        if (pressed('lRotR', sx > 0.7)) nudge(0, 0, -0.1);
        if (pressed('lRotL', sx < -0.7)) nudge(0, 0, 0.1);
      } else {
        if (pressed('lR', sx > 0.7)) nudge(st, 0);
        if (pressed('lL', sx < -0.7)) nudge(-st, 0);
        if (pressed('lU', sy < -0.7)) nudge(0, -st);
        if (pressed('lD', sy > 0.7)) nudge(0, st);
      }
    }
  }
}

// ---------- anchors ----------
async function createAnchors(frame) {
  const req = pendingAnchors; pendingAnchors = null;
  const base = S.msg.replace(' Saving 4 anchors…', '').replace(' Saving anchors…', '');
  const note = s => { if (/Saving (4 )?anchors…/.test(S.msg)) msg(s); };   // only update the message that announced it
  if (!frame.createAnchor) { note(base + ' (No anchor support here – re-align if it shifts.)'); return; }
  try {
    const made = await Promise.all(SETOUT_KEYS.map(k => frame.createAnchor(new XRRigidTransform({ x: req[k].x, y: req[k].y, z: req[k].z }), refSpace)));
    anchors = {}; SETOUT_KEYS.forEach((k, i) => { anchors[k] = { anchor: made[i], tracked: true }; });
    if (made[0].requestPersistentHandle) {
      const old = JSON.parse(localStorage.getItem(K.anchors) || 'null');
      if (old && session.deletePersistentAnchor) for (const u of Object.values(old)) { try { await session.deletePersistentAnchor(u); } catch (e) { } }
      const saved = {};
      for (const k of SETOUT_KEYS) saved[k] = await anchors[k].anchor.requestPersistentHandle();
      localStorage.setItem(K.anchors, JSON.stringify(saved)); localStorage.setItem('vaultAR.alignErr', S.alignErr == null ? '' : String(S.alignErr)); localStorage.setItem('vaultAR.placedBy', S.placedBy || 'free');
      note(base + ' 4 anchors saved – press Lock placement to freeze it.');
    } else note(base + ' Anchored (not saved between visits here).');
  } catch (e) { note('Placed, but anchors failed: ' + e.message); }
}
async function restoreAnchors() {
  const saved = JSON.parse(localStorage.getItem(K.anchors) || 'null');
  if (!saved || !session.restorePersistentAnchor) return;
  const got = await Promise.allSettled(SETOUT_KEYS.map(k => session.restorePersistentAnchor(saved[k])));
  anchors = {};
  got.forEach((g, i) => { if (g.status === 'fulfilled') anchors[SETOUT_KEYS[i]] = { anchor: g.value, tracked: false }; });
  const n = Object.keys(anchors).length;
  const ae = localStorage.getItem('vaultAR.alignErr'); S.alignErr = ae ? +ae : null; S.placedBy = localStorage.getItem('vaultAR.placedBy') || (ae ? 'marks' : 'free'); S.drift = null;
  if (n >= 2) msg(`Restored the saved placement (${n}/4 anchors)${S.locked ? ' – LOCKED' : ''}. Locked placements stay where you left them.`);
  else msg('Saved anchors not found in this room. Align A, B, C, D.');
}

// ---------- room (Space Setup planes + boundary) ----------
function drawRoom(frame) {
  roomGroup.clear();
  if (frame.detectedPlanes) for (const plane of frame.detectedPlanes) {
    const pose = frame.getPose(plane.planeSpace, refSpace); if (!pose) continue;
    const m = new THREE.Matrix4().fromArray(pose.transform.matrix);
    const pts = plane.polygon.map(p => new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(m));
    roomGroup.add(rods(pts.map((p, i) => [p, pts[(i + 1) % pts.length]]), 0.004, plane.semanticLabel === 'floor' ? 0x6fa8ff : 0xb68cff, 0.8));
  }
  if (boundedSpace?.boundsGeometry?.length) {
    const pose = frame.getPose(boundedSpace, refSpace);
    if (pose) {
      const m = new THREE.Matrix4().fromArray(pose.transform.matrix);
      const pts = boundedSpace.boundsGeometry.map(p => new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(m));
      roomGroup.add(rods(pts.map((p, i) => [p, pts[(i + 1) % pts.length]]), 0.004, 0x00e0c0, 0.8));
    }
  }
}

// ---------- laptop link ----------
function state() {
  return { version: VERSION, inXR: S.inXR, aligned: !!S.fit, locked: S.locked, tracked: S.tracked,
    anchors: SETOUT_KEYS.filter(k => anchors[k]).length, mode: S.mode, msg: S.msg, row: S.row, nrows: NROWS,
    scale: SCALES[S.scaleIdx], height: heightMM(), alignErr: S.alignErr ?? null, placedBy: S.placedBy || null, drift: S.drift || null, tipRMS: settings.tipRMS ?? null, showAll: S.showAll, labels: S.labels, grid: S.grid, step: STEPS_MM[S.stepIdx],
    residuals: S.fit?.residuals?.map(r => +r.xy.toFixed(1)) ?? null, fitKeys: S.fit?.keys ?? null, settings,
    voice: voice.on ? 'on' : 'off', voiceStatus: S.voice || 'off', heard: S.heard || '',
    claudeKey: assistant.hasKey, claudeFast: assistant.fast, claudeModel: assistant.model, music: media.state === 'stopped' ? '' : media.state + (media.title ? ': ' + media.title : ''), tts: speaker.active, ttsError: speaker.lastError };
}
function onLinkMessage(m) {
  switch (m.type) {
    case 'hello': link.send({ type: 'state', state: state() }); link.send({ type: 'results', results }); break;
    case 'act': act(m.id); break;
    case 'row': S.row = Math.min(NROWS, Math.max(1, m.row)); applyRows(); break;
    case 'nudge': nudge((m.dx || 0) / 1000, (m.dz || 0) / 1000, m.rot || 0, (m.dy || 0) / 1000); break;
    case 'setScale': { const i = SCALES.indexOf(+m.scale); if (i >= 0 && i !== S.scaleIdx) { S.scaleIdx = (i - 1 + SCALES.length) % SCALES.length; act('scale'); } break; }
    case 'resetHeight': if (!blockedIfLocked()) { adjust.elements[13] = 0; saveAdjust(); msg('Back on the floor.'); dirty = true; } break;
    case 'settings':
      settings = { ...settings, ...m.settings, tip: settings.tip }; saveSettings(settings); drawHeat();
      msg('Settings updated from the laptop.'); break;
    case 'delete': results = results.filter(r => r.id !== m.id); saveResults(); break;
    case 'clear': results = []; saveResults(); break;
    case 'claudeKey': setKey(m.key); setKeyStatus(); msg(m.key ? 'Claude API key received from the laptop.' : 'Claude API key removed.'); break;
    case 'ask': if (m.text) askClaude(String(m.text)); break;
    case 'laptopVoice': S.laptopVoice = !!m.ready; dirty = true; break;
    case 'claudeModel': assistant.setModel(m.model); dirty = true; break;
    case 'ttsAudio': speaker.receive(m); break;
    case 'resetNudge': if (!blockedIfLocked()) { adjust.identity(); saveAdjust(); msg('Nudges reset.'); } break;
  }
}
function setLink(s) {
  S.link = s; drawMenu(); dirty = true;
  const el = document.getElementById('linkStatus');
  el.textContent = { connecting: 'connecting…', connected: 'connected ✔', lost: 'connection lost – retrying', 'laptop-offline': 'laptop app not open – retrying', error: 'error – retrying', off: 'not connected' }[s] || s;
  el.className = s === 'connected' ? 'ok' : '';
  if (s === 'connected') { link?.send({ type: 'state', state: state() }); link?.send({ type: 'results', results }); }
}
async function connectLaptop(code) {
  link?.stop?.(); link = null;
  code = (code || '').replace(/\D/g, '');
  if (code.length !== 6) { setLink('off'); return; }
  localStorage.setItem(K.link, code);
  try { link = await join(code, { onMessage: onLinkMessage, onStatus: setLink }); } catch (e) { setLink('error'); }
}
document.getElementById('linkBtn').onclick = () => connectLaptop(document.getElementById('linkCode').value);
document.getElementById('linkCode').value = localStorage.getItem(K.link) || '';
setInterval(() => {
  if (!link?.connected) return;
  const s = JSON.stringify(state());
  if (dirty || s !== lastState) { link.send({ type: 'state', state: JSON.parse(s) }); lastState = s; dirty = false; }
}, 400);

// ---------- session ----------
const sessionInit = { requiredFeatures: ['local-floor'], optionalFeatures: ['anchors', 'plane-detection', 'bounded-floor', 'hand-tracking'] };
document.getElementById('arSlot').appendChild(ARButton.createButton(renderer, sessionInit));
renderer.xr.addEventListener('sessionstart', async () => {
  session = renderer.xr.getSession(); refSpace = renderer.xr.getReferenceSpace();
  S.inXR = true; S.fit = null; S.alignErr = null; S.drift = null; S.world = {}; S.tracked = 0; S.mode = 'idle'; anchors = {}; boundedSpace = null;
  session.requestReferenceSpace('bounded-floor').then(s => { boundedSpace = s; }).catch(() => { });
  msg('Press A (or "Align A·B·C·D") and touch the 4 floor marks.');
  if (localStorage.getItem('vaultAR.voice') === '1' && !voice.on) voice.start().catch(() => { });
  await restoreAnchors();
});
renderer.xr.addEventListener('sessionend', () => {
  session = null; S.inXR = false; S.mode = 'idle'; S.cap = S.pivot = null; hover = -1;
  msg('Desktop preview. Enter AR on the Quest to place the vault.');
});
let frameNo = 0;
renderer.setAnimationLoop((t, frame) => {
  if (frame && session) {
    frameNo++;
    pollInput(); updatePointer(); updateCapture();
    let tracked = 0;
    for (const k of SETOUT_KEYS) {
      const a = anchors[k]; if (!a) continue;
      const pose = frame.getPose(a.anchor.anchorSpace, refSpace);
      a.tracked = !!pose;
      if (pose) { S.world[k] = v3(pose.transform.position); tracked++; }
    }
    if (tracked) refit();                       // otherwise keep the last placement (it does not move)
    if (tracked !== S.tracked) { S.tracked = tracked; drawMenu(); dirty = true; }
    if (pendingAnchors && S.fit) createAnchors(frame);
    if (frameNo % 90 === 1) drawRoom(frame);
  } else orbit.update();
  updatePlacement();
  renderer.render(scene, camera);
});

applyRows(); drawHeat(); renderTable(); msg(S.msg);
if (localStorage.getItem(K.link)) connectLaptop(localStorage.getItem(K.link));
window.__vault = { data, model, mS, act, capture, nudge, controllers, grabStart, grabUpdate, grabEnd, get S() { return S; }, connectLaptop, voice, voiceCommand, speaker, assistant, askClaude, stateText, SYSTEM, media,
  get results() { return results; }, get settings() { return settings; }, get S() { return S; }, get link() { return link; } };
