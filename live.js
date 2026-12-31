// Catalan Vault AR – live conversation: one Google model (Gemini Live) hears the microphone and answers with its own voice.
// There is no "speech to text, then think, then read aloud" chain, so it answers fast, hears tone, and can be cut off at any moment.
// While she is quiet no sound leaves the headset: voice.js listens offline for "Oculus, wake up" and then calls wake().
// The API key stays on this device (localStorage), never in the website files.
const URL_ = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=';
const MODEL = 'models/gemini-live-1';
export const RATE = 16000;                             // microphone rate the model and the offline listener both expect
const OUT_RATE = 24000, FRAME_MS = 40;
const WAKE_FRAMES = 50, CUT_IN_FRAMES = 8;             // sound kept from before "Oculus" was recognised (2 s) / before a cut-in (0.3 s)
const IDLE_MS = 3 * 60e3;                              // nobody spoke for 3 minutes: go quiet by herself
export const LIVE_VOICES = Object.fromEntries(['Butler calm, dry, very British', 'Charon calm, informative', 'Algieba smooth', 'Sadaltager knowledgeable', 'Achird friendly', 'Sulafat warm', 'Kore firm', 'Aoede breezy', 'Algenib gravelly', 'Gacrux mature', 'Orus firm', 'Alnilam firm', 'Schedar even', 'Iapetus clear', 'Rasalgethi informative', 'Umbriel easy-going', 'Enceladus breathy', 'Zubenelgenubi casual', 'Puck upbeat', 'Fenrir excitable', 'Sadachbia lively', 'Zephyr bright', 'Leda youthful', 'Callirrhoe easy-going', 'Autonoe bright', 'Despina smooth', 'Erinome clear', 'Laomedeia upbeat', 'Achernar soft', 'Pulcherrima forward', 'Vindemiatrix gentle']
  .map(s => { const [name, ...style] = s.split(' '); return [name, name + ' – ' + style.join(' ')]; }));      // all voices this model has, with Google's own words for them; Butler is ours: one of them with a way of speaking
export const LIVE_ACCENTS = { 'en-GB': 'British', 'en-US': 'American', 'en-AU': 'Australian', 'en-IN': 'Indian', 'en-NG': 'Nigerian', 'en-SG': 'Singaporean' };
export const LIVE_LANGS = { en: 'English', ar: 'Arabic – العربية', tr: 'Turkish – Türkçe', fr: 'French – Français', es: 'Spanish – Español' };      // accents exist for English only
const SPOKEN = { ar: 'Egyptian Arabic, the everyday spoken kind', tr: 'Turkish', fr: 'French', es: 'Spanish' };
const KEY = 'vaultAR.geminiKey', VOICE = 'vaultAR.liveVoice2', ACCENT = 'vaultAR.liveAccent', LANG = 'vaultAR.liveLang';
export const getLiveKey = () => localStorage.getItem(KEY) || '';
export const setLiveKey = k => { k = (k || '').trim(); if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); };
export const getLiveVoice = () => LIVE_VOICES[localStorage.getItem(VOICE)] ? localStorage.getItem(VOICE) : 'Butler';      // liveVoice2: everybody starts once with the new default
export const setLiveVoice = v => { if (LIVE_VOICES[v]) localStorage.setItem(VOICE, v); };
export const getLiveAccent = () => LIVE_ACCENTS[localStorage.getItem(ACCENT)] ? localStorage.getItem(ACCENT) : 'en-GB';
export const setLiveAccent = v => { if (LIVE_ACCENTS[v]) localStorage.setItem(ACCENT, v); };
export const getLiveLang = () => LIVE_LANGS[localStorage.getItem(LANG)] ? localStorage.getItem(LANG) : 'en';
export const setLiveLang = v => { if (LIVE_LANGS[v]) localStorage.setItem(LANG, v); };
const BUTLER = { base: 'Algieba', how: ' Your voice is that of a refined English butler who runs a brilliant machine: a mature man, medium-low and smooth, crisp consonants, level and unhurried, almost no rise at the end of a sentence, a trace of dry amusement, never excited, never loud. This is only how you sound; what you say stays as described below.' };
const speechCode = () => getLiveLang() === 'en' ? getLiveAccent() : getLiveLang();
// how to speak, for the instructions
export function speakRule() {
  const how = SPOKEN[getLiveLang()], accent = LIVE_ACCENTS[getLiveAccent()];
  return (how ? `Speak ${how}, and say everything in it: also [APP] messages, tool results and the example phrases below, which are written in English. Use the natural word for "sir". Keep tile names like C04-R03 as they are. If the user speaks to you in another language, answer in that language.`
    : `Speak English with an unmistakably ${accent} accent; if you are spoken to in another language, answer in that language.`) + (getLiveVoice() === 'Butler' ? BUTLER.how : '');
}

const SLOW = new Set(['get_weather', 'media', 'spotify', 'open_website']);      // she may keep talking while these run
const EXTRA = [
  { name: 'get_app_state', description: 'The live state of the AR app: time, battery, alignment, current row, latest tile checks, next tile, tolerances, music, and how much load each row of the vault can carry. Call it before answering anything about these.', input_schema: { type: 'object', properties: {} } },
  { name: 'go_quiet', description: 'Stop listening until the user says "Oculus, wake up". Call it at once, without speaking, when the user asks for quiet in any language, says to hold on because they are talking to somebody, or says goodbye.', input_schema: { type: 'object', properties: {} } },
  { name: 'set_voice', description: 'Change your own voice, accent or language when the user asks for it. Give only what should change. Accents are for English only. Voices: ' + Object.values(LIVE_VOICES).join('; ') + '.', input_schema: { type: 'object', properties: { voice: { type: 'string', enum: Object.keys(LIVE_VOICES) }, accent: { type: 'string', enum: Object.keys(LIVE_ACCENTS), description: Object.entries(LIVE_ACCENTS).map(([k, v]) => k + ' ' + v).join(', ') }, language: { type: 'string', enum: Object.keys(LIVE_LANGS), description: Object.entries(LIVE_LANGS).map(([k, v]) => k + ' ' + v).join(', ') } } } },
];
// the same tools Claude uses, written the way this API wants them
export function declarations(tools) {
  return [...tools.filter(t => t.input_schema), ...EXTRA].map(t => ({
    name: t.name, description: t.description.replaceAll('web_search', 'google_search'), behavior: SLOW.has(t.name) ? 'NON_BLOCKING' : 'BLOCKING',
    ...(Object.keys(t.input_schema.properties).length ? { parameters: { type: 'object', properties: t.input_schema.properties, required: t.input_schema.required } } : {}),
  }));
}
export function setupMessage({ system, tools, vocabulary, voice, accent = 'en-GB', handle }) {
  return { setup: {
    model: MODEL,
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { languageCode: accent, voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
    systemInstruction: { parts: [{ text: system }] },
    tools: [{ googleSearch: {} }, { functionDeclarations: declarations(tools) }],
    realtimeInputConfig: { automaticActivityDetection: { endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH', prefixPaddingMs: 100, silenceDurationMs: 500 } },
    inputAudioTranscription: { customVocabulary: vocabulary }, outputAudioTranscription: {},
    contextWindowCompression: { slidingWindow: {} },   // no 15-minute limit
    sessionResumption: handle ? { handle } : {},
  } };
}
const toB64 = i16 => btoa(String.fromCharCode(...new Uint8Array(i16.buffer, i16.byteOffset, i16.byteLength)));
export const audioMessage = f32 => ({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=' + RATE, data: toB64(Int16Array.from(f32, v => Math.max(-1, Math.min(1, v)) * 32767)) } } });
export const textMessage = (text, answer) => ({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: answer } });
const words = s => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}' ]/gu, ' ').split(/\s+/).filter(w => w.length > 2);

export function createLive(opts) {
  const { tools, runTool, vocabulary, onStatus, onAwake, onTalking, onTurn, onFail } = opts;
  let ws = null, ctx = null, out = null, ready = false, stopped = true, failed = '', handle = null, tries = 0, everReady = false, plain = false, timer = 0, downSince = 0, leaving = false;
  let awake = false, lastActivity = 0, queue = [];
  let srcs = [], playUntil = 0, wasTalking = false, talkedAt = -1e9, dropping = 0;
  let ring = [], echo = 0.03, loud = 0, holdUntil = 0, openRms = 0, saidRecently = '';
  let q = '', a = '', lastVoice = 0, secs = null, whole = 0;      // whole: until then she finishes her sentence, whatever the microphone hears
  const now = () => performance.now();
  const status = s => onStatus?.(s);
  const send = m => { if (ready && ws?.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; };
  const talking = () => !!ctx && ctx.currentTime < playUntil;
  const say = () => status(!ready ? 'connecting…' : awake ? 'live – just talk, say "quiet" to pause' : 'quiet – say "Oculus, wake up"');

  // ---------- connection ----------
  function fail(text) { failed = text; ready = false; awake = false; flush(); status(text); onAwake?.(false); onFail?.(text); }
  function connect() {
    clearTimeout(timer); if (stopped) return;
    const sock = ws = new WebSocket(URL_ + encodeURIComponent(getLiveKey()));
    downSince ||= now(); say();
    let chain = Promise.resolve();                     // messages may arrive as Blobs: keep their order while they are read
    sock.onopen = () => {
      const m = setupMessage({ system: opts.system, tools, vocabulary, voice: getLiveVoice() === 'Butler' ? BUTLER.base : getLiveVoice(), accent: speechCode(), handle });
      if (plain) delete m.setup.generationConfig.speechConfig;
      sock.send(JSON.stringify(m));
    };
    sock.onmessage = e => { chain = chain.then(async () => { if (ws === sock) receive(JSON.parse(typeof e.data === 'string' ? e.data : await e.data.text())); }).catch(err => console.warn('live voice', err)); };
    sock.onclose = e => {
      if (ws !== sock || stopped) return;
      const wasReady = ready, why = e.reason || ''; ready = false; downSince ||= now();
      if (leaving) { leaving = false; return connect(); }
      if (/api key|permission|unauth|suspended|leaked/i.test(why)) return fail('The Google key is not accepted. Check it on the laptop app.');
      if (/quota|exhausted|billing|rate limit/i.test(why)) return fail("Google's limit for this key is used up. Using the older voice for now.");
      if (!wasReady && handle) handle = null;          // the old conversation cannot be picked up: start a new one
      else if (!wasReady && e.code === 1007 && !plain) plain = true;      // this voice is not offered: use the default one
      else if (!wasReady && !everReady && tries >= 3) return fail('The live voice could not start' + (why ? ': ' + why : '. Check the Wi-Fi.'));
      timer = setTimeout(connect, wasReady ? 0 : Math.min(15000, 400 * 2 ** tries++)); say();
    };
  }
  function receive(m) {
    if (m.setupComplete) {
      ready = everReady = true; tries = 0; downSince = 0; say();
      queue.forEach(send); queue = [];
      return;
    }
    if (m.sessionResumptionUpdate?.resumable && m.sessionResumptionUpdate.newHandle) handle = m.sessionResumptionUpdate.newHandle;
    if (m.goAway) { leaving = true; const go = () => { if (stopped || !leaving) return; talking() ? setTimeout(go, 300) : ws.close(); }; go(); }
    if (m.toolCall) for (const c of m.toolCall.functionCalls || []) call(c);
    const s = m.serverContent; if (!s) return;
    if (s.interrupted) { flush(); dropping = 0; endTurn(); }
    if (s.inputTranscription?.text) { q += s.inputTranscription.text; lastActivity = now(); heardMyself(); }
    if (s.outputTranscription?.text && awake) { a += s.outputTranscription.text; saidRecently = (saidRecently + s.outputTranscription.text).slice(-600); }
    for (const p of s.modelTurn?.parts || []) if (p.inlineData?.data && awake && now() > dropping) play(p.inlineData.data);
    if (s.turnComplete) { dropping = 0; endTurn(); }
  }
  function endTurn() { if (awake && (q.trim() || a.trim())) onTurn?.({ q: q.trim(), a: a.trim(), secs }); q = a = ''; secs = null; }
  async function call(c) {
    let output;
    try { output = String(await runTool(c.name, c.args || {})); } catch (e) { output = 'Error: ' + (e.message || e); }
    if (c.name === 'go_quiet') sleep();
    send({ toolResponse: { functionResponses: [{ id: c.id, name: c.name, response: { output }, ...(SLOW.has(c.name) ? { scheduling: 'WHEN_IDLE' } : {}) }] } });
  }

  // ---------- her voice ----------
  function play(b64) {
    const bin = atob(b64), n = bin.length >> 1; if (!n) return;
    const buf = ctx.createBuffer(1, n, OUT_RATE), ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) { const v = bin.charCodeAt(2 * i) | bin.charCodeAt(2 * i + 1) << 8; ch[i] = (v > 32767 ? v - 65536 : v) / 32768; }
    if (secs === null && lastVoice) secs = +((now() - lastVoice) / 1000).toFixed(1);      // from your last word to her first
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(out);
    src.onended = () => { srcs = srcs.filter(x => x !== src); };
    const t = Math.max(playUntil, ctx.currentTime + 0.06); src.start(t); playUntil = t + buf.duration; srcs.push(src);
    lastActivity = now();
  }
  function flush() { if (talking()) talkedAt = now(); for (const s of srcs) { try { s.stop(); } catch (e) { } } srcs = []; playUntil = 0; }
  // the user said "stop" / "wait": silence at once, and ignore the rest of this answer
  function hush() { if (!talking()) return; flush(); dropping = now() + 2000; }

  // ---------- the microphone (16 kHz, 40 ms pieces); returns what the offline listener should hear ----------
  // Quest speakers are open: while she talks, only sound clearly louder than her own echo counts as the user cutting in.
  function mic(f) {
    let e = 0; for (const v of f) e += v * v;
    const rms = Math.sqrt(e / f.length), t = now(), her = talking();
    ring.push(f); if (ring.length > WAKE_FRAMES) ring.shift();
    if (her !== wasTalking) { wasTalking = her; loud = 0; onTalking?.(her); }
    let open = true, opened = false;
    if (her) {
      talkedAt = t;
      const limit = Math.max(0.012, echo * 2.5);
      if (rms > limit) { loud++; openRms = Math.max(rms, openRms * 0.9); }
      else { loud = 0; if (t > holdUntil) echo += (rms - echo) * (rms > echo ? 0.15 : 0.04); }
      opened = loud === 2 && t > holdUntil;
      if (loud >= 2) holdUntil = t + 700;
      open = t < holdUntil;
      if (t < whole) whole = t + 300;
    }
    if (t < whole) { open = opened = false; loud = 0; holdUntil = 0; }
    if (rms > 0.02 && !her && t >= whole) lastVoice = t;
    // when a cut-in is noticed its first word has already begun: hand over the last 0.3 s with it
    const piece = opened ? ring.slice(-CUT_IN_FRAMES) : [open ? f : new Float32Array(f.length)];
    if (awake) {
      for (const x of piece) push(audioMessage(x));
      if (t - lastActivity > IDLE_MS) sleep();
    }
    return piece;
  }
  function push(m) { if (!send(m)) { queue.push(m); if (queue.length > 6000 / FRAME_MS) queue.shift(); } }
  // her own words came back through the microphone as "the user": the echo is louder than assumed
  function heardMyself() {
    const w = words(q); if (w.length < 4) return;
    const mine = new Set(words(saidRecently));
    if (w.filter(x => mine.has(x)).length / w.length > 0.8) echo = Math.min(0.12, Math.max(echo, openRms * 0.8));
  }

  function wake(spoken = true) {
    if (awake || failed) return;
    if (!spoken) ring = [];                            // woken by a button: nobody said anything to her yet
    awake = true; lastActivity = now(); lastVoice = 0; q = a = ''; dropping = 0;
    ring.forEach(f => push(audioMessage(f)));          // everything since just before "Oculus", so nothing you said is lost
    say(); onAwake?.(true);
  }
  function sleep() {
    if (!awake) return;
    endTurn(); awake = false; flush(); queue = []; ring = [];
    send({ realtimeInput: { audioStreamEnd: true } });
    say(); onAwake?.(false);
  }
  // the server drops a line that is silent for 2 minutes: send a moment of silence while she is quiet (no microphone sound)
  setInterval(() => { if (!awake) send(audioMessage(new Float32Array(RATE / 10))); }, 45000);

  return {
    start(context) {
      if (!getLiveKey()) return;
      ctx = context;
      if (!out) {                                      // one even loudness: loud words are held back, quiet ones come up
        out = ctx.createDynamicsCompressor(); out.threshold.value = -28; out.knee.value = 12; out.ratio.value = 4; out.attack.value = 0.005; out.release.value = 0.25;
        const up = ctx.createGain(); up.gain.value = 1.4; out.connect(up).connect(ctx.destination);
      }
      stopped = false; failed = ''; tries = 0; everReady = plain = false; handle = null; downSince = 0; connect();
    },
    stop() { stopped = true; clearTimeout(timer); awake = ready = false; flush(); queue = []; ws?.close(); ws = null; },
    mic, wake, sleep, hush,
    tell: (text, answer = true, finish) => { if (awake) { if (finish) whole = now() + 4000; push(textMessage(text, answer)); } },      // finish: a short sentence that a knock of a tile must not cut off
    get hearing() { return now() - lastVoice < 1000; },
    get talkedJustNow() { return now() - talkedAt < 2500; },
    get talking() { return talking(); }, get awake() { return awake; }, get failed() { return failed; },
    // a short break in the line is bridged; after 6 s the older offline voice takes over until it is back
    get usable() { return !stopped && !failed && (ready || (everReady && now() - downSince < 6000)); },
  };
}
