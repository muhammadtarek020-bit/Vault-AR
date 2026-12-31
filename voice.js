// Catalan Vault AR – voice control for the Quest page.
// With a Google key the conversation itself is live.js; this file then only listens offline for "Oculus", "quiet", "check" and "mark".
// Without a key, without internet or when the key's limit is used up, everything below works as before:
// Listening: offline speech recognition in the headset (Vosk, small English model, limited command grammar).
// Questions: a second recogniser with the full vocabulary; anything that is not a plain command goes to Claude.
// Speaking: pre-recorded voice clips (voice.wav + voice.json) played through the headset speakers,
// because the Quest Browser's own speech functions are not reliable in AR.
const VOSK_URL = 'https://unpkg.com/vosk-browser@0.0.8/dist/vosk.js';
const MODEL_URL = 'https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-en-us-0.15.tar.gz';
const WAKE = ['oculus', 'hey vault', 'vault'];
const COMMANDS = {
  'check the tile': 'check', 'check tile': 'check', 'check': 'check',
  'mark': 'mark', 'finish': 'finish', 'drift check': 'drift', 'check drift': 'drift',
  'next arch': 'rowNext', 'previous arch': 'rowPrev', 'next row': 'rowNext', 'previous row': 'rowPrev',
  'lock': 'lock', 'unlock': 'unlock',
  'show all rows': 'showAll', 'show all': 'showAll', 'hide rows': 'hideRows', 'show all arches': 'showAll', 'hide arches': 'hideRows',
  'labels on': 'labelsOn', 'labels off': 'labelsOff',
  'repeat': 'repeat', 'what is next': 'next', "what's next": 'next',
  'cancel': 'cancel', 'align': 'align', 'stop': 'stop',
};
// said while she is talking: she stops at once and keeps listening (said when she is silent: ignored)
const HUSH = ['wait', 'hold on', 'enough', 'be quiet', 'shut up', 'oculus wait', 'hey vault wait'];
const BARGE_WAKE = /^(oculus|hey vault)\b/;           // the bare word "vault" is in her own sentences, so it cannot cut her off
// live conversation: these words, said on their own, are handled here because they must work instantly and every time
const QUIET = ['quiet', 'be quiet', 'go quiet', 'shut up', 'stop listening', 'go to sleep'];
const TOUCH = ['mark', 'check', 'finish'];
const LIVE_WAKE = /^(\[unk\] )?(oculus|hey vault)\b/;
// the only thing that wakes her, and only as a finished sentence: this small English model turns Arabic, laughing or noise into its nearest word, so "oculus" alone comes up by accident
const WAKE_UP = /\boculus wake up\b/;
const GRAMMAR = [...new Set([...WAKE, ...Object.keys(COMMANDS), ...HUSH, ...QUIET, 'oculus quiet', 'oculus wake up', '[unk]'])];
const RATE = 16000;
// hands the microphone over in 40 ms pieces from the audio thread, so drawing the vault cannot make it stutter
const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(640); this.n = 0; }
  process([i]) { for (const v of i[0] || []) { this.b[this.n++] = v; if (this.n === 640) { this.port.postMessage(this.b, [this.b.buffer]); this.b = new Float32Array(640); this.n = 0; } } return true; } });`;
const AWAKE_MS = 8000;
const SAYS_MARK = new Set(['checking', 'aligning', 'hold_still', 'voice_ready', 'mark_b', 'mark_c', 'mark_d']);   // reply clips that contain a command word

export function numberKeys(v, decimals = 0) {
  v = Math.abs(v);
  const r = decimals ? Math.round(v * 10) / 10 : Math.round(v);
  const int = Math.floor(r), keys = [];
  if (int <= 20) keys.push('n' + int);
  else if (int < 100) { keys.push('n' + Math.floor(int / 10) * 10); if (int % 10) keys.push('n' + (int % 10)); }
  else keys.push(...String(int).split('').map(d => 'n' + d));
  const dec = Math.round((r - int) * 10);
  if (decimals && dec) keys.push('point', 'n' + dec);
  return keys;
}
export function tileKeys(name) {                      // "C04-R03" -> tile, column four, row three
  const m = /C(\d+)-R(\d+)/.exec(name || '');
  return m ? ['tile', 'column', ...numberKeys(+m[1]), 'row', ...numberKeys(+m[2])] : ['tile'];
}
// spoken version of a tile-check result
export function resultKeys(r) {
  const k = [...(r.tile ? tileKeys(r.tile) : []), { OK: 'st_ok', CHECK: 'st_check', FIX: 'st_fix' }[r.status]];
  if (r.status === 'OK') {
    k.push('no_correction');
    if (r.next) k.push('continue_with', ...tileKeys(r.next).slice(1));
  } else {
    let said = false;
    for (const part of (r.advice || '').split('; ')) {
      let m;
      if ((m = /move (\d+) mm toward the (A–B|C–D) foot/.exec(part))) { k.push('move', ...numberKeys(+m[1]), 'mm_mid', m[2] === 'A–B' ? 'toward_ab' : 'toward_cd'); said = true; }
      else if ((m = /move (\d+) mm toward the (A–C|B–D) side/.exec(part))) { k.push('move', ...numberKeys(+m[1]), 'mm_mid', m[2] === 'A–C' ? 'toward_ac' : 'toward_bd'); said = true; }
      else if ((m = /(lower|raise) it (\d+) mm/.exec(part))) { k.push(m[1], ...numberKeys(+m[2]), 'mm'); said = true; }
      else if ((m = /make it (flatter|steeper) by ([\d.]+)°/.exec(part))) { k.push(m[1], ...numberKeys(+m[2], 1), 'deg'); said = true; }
      else if ((m = /lower the (A–C|B–D) side by ([\d.]+)°/.exec(part))) { k.push(m[1] === 'A–C' ? 'lower_ac' : 'lower_bd', ...numberKeys(+m[2], 1), 'deg'); said = true; }
    }
    if (!said) k.push('worst', ...numberKeys(r.maxMM), 'mm_mid', 'off');
  }
  if (r.touchMM > 4) k.push('touch_inconsistent');
  return k;
}

export function createVoice({ onCommand, onStatus, onHeard, onQuestion, onListening, onInterrupt, live }) {
  let ctx = null, sprite = null, clips = null, queue = Promise.resolve(), speakingUntil = 0, markBlockedUntil = 0;
  let clipSrcs = [], clipsUntil = 0, sayGen = 0, bargeAt = -1e9;
  let model = null, rec = null, free = null, stream = null, node = null, micCtx = null, awakeUntil = 0, status = 'off';
  let extSpeaking = false, asking = false;
  // "quiet" / "stop": she says nothing and ignores everything until she hears "Oculus, wake up" (or the voice button in the menu is pressed)
  let quiet = false;
  const STOP_RE = /^(hey )?(oculus |vault )?stop$/;
  function goQuiet() { quiet = true; awakeUntil = 0; setStatus('quiet – say "Oculus, wake up"'); }
  function wake() {
    quiet = false;
    if (live?.usable) { live.wake(false); live.tell('[APP] The user has just woken you up. Say exactly: "Yes, sir. I\'m going to get everything started for you now."'); return; }
    setStatus('listening – say "Oculus"'); awakeUntil = performance.now() + AWAKE_MS; say(['yes_sir']);
  }
  // full-vocabulary recogniser: its results make up the question text; its partial results show it is still hearing words
  const freeLog = [];
  let freePartial = '', freeActive = 0;
  const setStatus = s => { status = s; onStatus?.(s); };
  const speaking = () => extSpeaking || performance.now() < speakingUntil;
  const talkingNow = () => extSpeaking || performance.now() < clipsUntil;     // audibly talking (no echo margin)
  // barge-in: the user cut in while she was talking. Silence everything at once and listen to them.
  function interrupt(heard) {
    sayGen++; queue = Promise.resolve();
    for (const s of clipSrcs) { try { s.stop(); } catch (e) { } }
    clipSrcs = []; clipsUntil = 0; speakingUntil = 0; markBlockedUntil = 0; bargeAt = performance.now();
    if (heard) onHeard?.(heard);
    onInterrupt?.();
    if (!quiet) awakeUntil = performance.now() + AWAKE_MS;
  }
  // Echo guard: when the Quest is cast to a phone/laptop, its speakers replay her voice 1-2 s late and the mic hears it.
  // So stay deaf a little longer after she stops, and drop anything that repeats what she just said.
  const ECHO_MS = 2500;
  const spoken = [];                                  // { words:Set, t } of her recent sentences
  const words = s => (s || '').toLowerCase().replace(/[^a-z0-9' ]/g, ' ').split(/\s+/).filter(w => w.length > 1);
  function said(text) { const w = words(text); if (w.length) spoken.push({ words: new Set(w), t: performance.now() }); while (spoken.length > 40) spoken.shift(); }
  function isEcho(text) {                             // most of what was heard is words she said in the last 40 s
    const w = words(text).filter(x => !/^(oculus|hey|vault)$/.test(x)); if (w.length < 2) return false;
    const recent = new Set(); const now = performance.now();
    for (const s of spoken) if (now - s.t < 40000) s.words.forEach(x => recent.add(x));
    return w.filter(x => recent.has(x)).length / w.length >= 0.7;
  }

  async function loadSprite() {
    const [meta, buf] = await Promise.all([fetch('voice.json?v=8').then(r => r.json()), fetch('voice.wav?v=8').then(r => r.arrayBuffer())]);
    clips = meta.clips; sprite = await ctx.decodeAudioData(buf);
  }
  function say(keys) {
    if (!ctx || !sprite || quiet) return queue;
    const myGen = sayGen;
    queue = queue.then(() => new Promise(res => {
      if (myGen !== sayGen) return res();               // cut off before it started
      let t = ctx.currentTime + 0.05;
      for (const key of keys) {
        const c = clips[key]; if (!c) continue;
        const src = ctx.createBufferSource(); src.buffer = sprite;
        const gain = ctx.createGain(); gain.gain.value = 1.6;          // loud enough on site
        src.connect(gain).connect(ctx.destination);
        src.onended = () => { clipSrcs = clipSrcs.filter(s => s !== src); };
        clipSrcs.push(src);
        src.start(t, c[0], c[1]); t += c[1] + 0.04;
      }
      const ms = (t - ctx.currentTime) * 1000;
      if (keys.length) clipsUntil = performance.now() + ms;
      speakingUntil = Math.max(speakingUntil, performance.now() + ms + 350);
      said(keys.join(' ').replace(/_/g, ' '));
      if (keys.some(k => SAYS_MARK.has(k))) markBlockedUntil = speakingUntil;
      setTimeout(res, ms);
    }));
    return queue;
  }
  async function cachedModelUrl() {
    try {
      const cache = await caches.open('vault-voice-v1');
      let resp = await cache.match(MODEL_URL);
      if (!resp) { setStatus('downloading voice model (41 MB, once)…'); await cache.put(MODEL_URL, await fetch(MODEL_URL)); resp = await cache.match(MODEL_URL); }
      return URL.createObjectURL(await resp.blob());
    } catch (e) { return MODEL_URL; }
  }
  function onFree(text) {
    freePartial = ''; freeActive = performance.now();
    text = (text || '').trim(); if (!text) return;
    // her own voice (or its echo), not the user – unless it starts with the wake word: the user cutting in
    if (speaking() && !/^(hey )?(oculus|october|octopus|oculous|hey vault)\b/.test(text.toLowerCase())) return;
    freeLog.push({ text, t: performance.now() }); if (freeLog.length > 30) freeLog.shift();
  }
  function onFreePartial(p) { p = (p || '').trim(); if (p !== freePartial) { freePartial = p; if (p) freeActive = performance.now(); } }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // the user said "Oculus" + something that is not a command (or spoke during the conversation window):
  // collect the whole question – it may run on over several stretches of speech with short pauses
  async function question() {
    if (asking) return;
    asking = true; awakeUntil = 0;
    const t0 = performance.now();
    try {
      onListening?.(true);
      // keep listening while the recogniser is still hearing words; stop 0.6 s after the last word (25 s at most).
      // A long sentence is only delivered when it ends, so the first piece may arrive several seconds from now.
      while (performance.now() - t0 < 25000 && (freePartial || performance.now() - freeActive < 600 ||(!freeLog.some(f => f.t > t0 - 1000) && performance.now() - t0 < 3000)))
        await sleep(80);
      let text = freeLog.filter(f => f.t > t0 - 1000).map(f => f.text).join(' ');
      text = text.trim();
      const bare = text.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!bare) { if (!quiet) say(['sorry']); return; }
      if (STOP_RE.test(bare)) { if (!quiet) { onHeard?.(text); goQuiet(); onCommand('stop'); } return; }
      if (quiet) return;                                 // told to be quiet while this was being recorded
      if (isEcho(text)) { awakeUntil = performance.now() + AWAKE_MS; return; }   // her own words coming back: ignore quietly
      onHeard?.(text);
      // only the wake word: answer "Yes sir?" and wait for the question
      if (!bare.replace(/^(hey )?(oculus|october|octopus|focus|obvious|oculous|vault)\b\s*/, '').trim()) { awakeUntil = performance.now() + AWAKE_MS; say(['yes_sir']); return; }
      onQuestion ? onQuestion(text) : say(['sorry']);
    } finally { asking = false; onListening?.(false); }
  }
  // ---------- live conversation: only the few words that must not depend on the internet ----------
  function livePartial(p) {
    if (live?.usable && live.awake && live.talking && (p === 'stop' || HUSH.includes(p) || QUIET.includes(p))) live.hush();
  }
  function handleLive(text) {
    const t = text.replace(LIVE_WAKE, '').trim();
    if (!live.awake) {
      if (t === 'mark' || t === 'finish') { onHeard?.(t); onCommand(t); }      // only takes a measurement
      return;
    }
    if (QUIET.includes(t)) { onHeard?.(t); live.sleep(); goQuiet(); onCommand('liveQuiet'); }
    else if (t === 'stop') { onHeard?.(t); if (live.talkedJustNow) live.hush(); else { live.sleep(); goQuiet(); onCommand('liveQuiet'); onCommand('stopQuiet'); } }
    else if (TOUCH.includes(t)) { onHeard?.(t); onCommand(t); }
  }
  function handle(text) {
    if (!text) return;
    if (WAKE_UP.test(text) && !(live?.usable && live.awake)) { onHeard?.('oculus wake up'); wake(); return; }
    if (quiet) return;
    if (live?.usable) return handleLive(text);
    const hasUnk = text.includes('[unk]');
    const clean = text.replace(/\[unk\]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean && !hasUnk) return;
    // interrupting her: "stop" / "wait" / "hold on" / "enough" while she talks cuts her off, and she keeps listening
    if (!hasUnk && talkingNow() && (STOP_RE.test(clean) || HUSH.includes(clean))) { interrupt(clean); return; }
    // "stop" or "Oculus stop" works at any time, with or without the wake word
    if (!hasUnk && STOP_RE.test(clean)) { onHeard?.(clean); goQuiet(); onCommand('stop'); return; }
    if (!hasUnk && HUSH.includes(clean)) return;          // "wait" etc. while she is silent: nothing to stop
    if (asking) return;                                  // already recording a question
    if (speaking()) {
      // "Oculus …" / "hey vault …" cuts in on her at any time; the rest of the sentence is then handled as usual
      if (BARGE_WAKE.test(clean)) { if (talkingNow()) interrupt(); else speakingUntil = 0; }
      // otherwise she hears herself: accept only "mark" (when the sentence has no "mark" in it)
      else {
        if (clean === 'mark' && !extSpeaking && performance.now() >= markBlockedUntil) { onHeard?.(clean); onCommand('mark'); }
        return;
      }
    }
    let t = ' ' + clean + ' ', woke = false;
    for (const w of WAKE) if (t.startsWith(' ' + w + ' ')) { t = t.slice(w.length + 1); woke = true; break; }
    t = t.trim();
    const now = performance.now(), awake = now < awakeUntil;
    if (!hasUnk) {
      if (woke && !t) { onHeard?.(clean); awakeUntil = now + AWAKE_MS; say(['yes_sir']); return; }
      const id = COMMANDS[t];
      // "mark" is always accepted while aligning/checking; other commands need the wake word first
      if (id && (woke || awake || id === 'mark' || id === 'finish')) { onHeard?.(clean); awakeUntil = now + AWAKE_MS; onCommand(id); return; }
      if (t && (woke || awake)) question();
      return;
    }
    // words outside the command list -> a question for Claude (only after "Oculus" or during a conversation)
    if (woke || awake) question();
  }
  function hear(d) {
    try {
      if (live?.usable && live.awake) quiet = false;                        // woken by a question typed on the laptop
      const pieces = live?.usable ? live.mic(d) : [d];
      if (!live?.usable) free?.acceptWaveformFloat(d.slice(), RATE);      // the big vocabulary is only needed without the live model
      for (const p of pieces) rec?.acceptWaveformFloat(p.slice(), RATE);
    } catch (err) { }
  }
  async function start() {
    if (rec) return;
    setStatus('starting…');
    ctx = ctx || new AudioContext();
    await ctx.resume();
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    await loadSprite();
    if (!window.Vosk) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = VOSK_URL; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    if (!model) { const url = await cachedModelUrl(); setStatus('loading voice model…'); model = await window.Vosk.createModel(url); }
    rec = new model.KaldiRecognizer(RATE, JSON.stringify(GRAMMAR));
    rec.on('result', m => handle(m.result.text));
    rec.on('partialresult', m => livePartial(m.result.partial));
    free = new model.KaldiRecognizer(RATE);                  // full vocabulary, for questions
    free.on('result', m => onFree(m.result.text));
    free.on('partialresult', m => onFreePartial(m.result.partial));
    live?.start(ctx);
    micCtx = new AudioContext({ sampleRate: RATE });            // the browser converts the microphone to 16 kHz
    const tap = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
    await micCtx.audioWorklet.addModule(tap); URL.revokeObjectURL(tap);
    node = new AudioWorkletNode(micCtx, 'tap');
    node.port.onmessage = e => hear(e.data);
    micCtx.createMediaStreamSource(stream).connect(node); node.connect(micCtx.destination);
    await micCtx.resume();
    setStatus('listening – say "Oculus"');
    say(['voice_ready']);
  }
  function stop() {
    live?.stop();
    node?.disconnect(); node = null; micCtx?.close(); micCtx = null;
    stream?.getTracks().forEach(t => t.stop()); stream = null;
    rec?.remove?.(); rec = null; free?.remove?.(); free = null;
    setStatus('off');
  }
  return {
    start, stop, say, handle, onFree,
    get ctx() { return ctx; },
    // after she was cut off, the user is already talking: no echo margin, or their words would be dropped
    setSpeaking(b) { extSpeaking = b; if (!b) speakingUntil = performance.now() - bargeAt < 3000 ? 0 : performance.now() + ECHO_MS; },
    interrupt,
    said,
    keepAwake(ms = AWAKE_MS) { if (!quiet) awakeUntil = performance.now() + ms; },
    get quiet() { return live?.usable ? !live.awake : quiet; }, get muted() { return quiet; }, goQuiet, wake, hear,
    get on() { return !!rec; }, get status() { return status; },
    // testing: feed audio straight into the recognizer
    feed: (f32, rate) => { rec?.acceptWaveformFloat(f32, rate); free?.acceptWaveformFloat(f32, rate); },
    get asking() { return asking; },
  };
}
