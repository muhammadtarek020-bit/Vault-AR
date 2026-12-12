// Catalan Vault AR – speaking any text (Claude's answers) through the headset speakers.
// All engines end in the same Web Audio playback as the "Yes sir" clips, which is known to work in AR.
//   'laptop'  – natural neural voice made on the laptop app (Kokoro) and sent over the live link
//   'robot'   – meSpeak (eSpeak) in the page: instant, robotic, works without the laptop
//   'natural' – Piper neural voice in the page: no laptop needed, but several seconds per sentence on the Quest
//   'browser' – the Quest Browser's own speechSynthesis (often silent in AR)
// 'auto' = laptop voice when the laptop is connected and ready, otherwise robot.
const MESPEAK = 'https://esm.sh/mespeak@2.0.2';
const MESPEAK_FILES = 'https://cdn.jsdelivr.net/npm/mespeak@2.0.2/';
const PIPER = 'https://esm.sh/@diffusionstudio/vits-web@1.0.3';
const PIPER_VOICE = 'en_US-amy-low';
export const ENGINES = { auto: 'Auto (natural from laptop)', laptop: 'Natural – from laptop', robot: 'Fast (robotic)', natural: 'Natural – on headset (slow)', browser: 'Headset browser voice' };

export function createSpeaker({ getCtx, onSpeaking, remote }) {
  let engine = localStorage.getItem('vaultAR.ttsEngine') || 'auto';
  if (!ENGINES[engine]) engine = 'auto';
  let mespeak = null, piper = null, current = [], chain = Promise.resolve(), pending = 0, gen = 0, lastError = '';
  const waiting = new Map();                       // laptop requests: id -> {chunks, resolve, timer}
  const busy = d => { pending += d; onSpeaking?.(pending > 0); };

  const browserVoice = () => {
    const v = window.speechSynthesis?.getVoices?.() || [];
    return v.find(x => /^en(-|_)GB/i.test(x.lang)) || v.find(x => /^en/i.test(x.lang)) || null;
  };
  const laptopReady = () => !!remote?.ready();
  const resolved = () => engine === 'auto' ? (laptopReady() ? 'laptop' : 'robot') : engine === 'laptop' && !laptopReady() ? 'robot' : engine;

  async function loadMespeak() {
    if (mespeak) return mespeak;
    const m = await import(MESPEAK), ms = m.default || m;
    const [cfg, voice] = await Promise.all([fetch(MESPEAK_FILES + 'src/mespeak_config.json').then(r => r.json()),
                                           fetch(MESPEAK_FILES + 'voices/en/en-us.json').then(r => r.json())]);
    ms.loadConfig(cfg); ms.loadVoice(voice);
    return (mespeak = ms);
  }
  async function loadPiper() { return piper || (piper = await import(PIPER)); }

  function fromLaptop(text) {
    return new Promise((resolve, reject) => {
      const id = Math.random().toString(36).slice(2, 10);
      const timer = setTimeout(() => { waiting.delete(id); reject(new Error('laptop voice timed out')); }, 25000);
      waiting.set(id, { chunks: [], resolve, reject, timer });
      remote.request(id, text);
    });
  }
  // audio arriving from the laptop
  function receive(m) {
    const w = waiting.get(m.id); if (!w) return;
    if (m.error) { clearTimeout(w.timer); waiting.delete(m.id); w.reject(new Error(m.error)); return; }
    w.chunks[m.seq] = new Int16Array(m.pcm instanceof ArrayBuffer ? m.pcm : m.pcm.buffer ?? m.pcm);
    if (m.last && w.chunks.filter(Boolean).length === m.seq + 1) {
      clearTimeout(w.timer); waiting.delete(m.id);
      const len = w.chunks.reduce((a, c) => a + c.length, 0), ctx = getCtx();
      const buf = ctx.createBuffer(1, len, m.rate), ch = buf.getChannelData(0);
      let o = 0; for (const c of w.chunks) { for (let i = 0; i < c.length; i++) ch[o + i] = c[i] / 32767; o += c.length; }
      w.resolve(buf);
    }
  }
  // make audio for one sentence (an AudioBuffer)
  async function render(text, eng) {
    const ctx = getCtx();
    if (eng === 'laptop') {
      try { return await fromLaptop(text); }
      catch (e) { lastError = e.message; eng = 'robot'; }       // laptop gone or slow: still say it
    }
    if (eng === 'natural') {
      const p = await loadPiper();
      const wav = await p.predict({ text, voiceId: PIPER_VOICE });
      return ctx.decodeAudioData(await wav.arrayBuffer());
    }
    const ms = await loadMespeak();
    const raw = ms.speak(text, { rawdata: 'array', speed: 165, pitch: 45, voice: 'en/en-us' });
    return ctx.decodeAudioData(new Uint8Array(raw).buffer);
  }
  function playBuffer(buf, myGen) {
    return new Promise(res => {
      if (myGen !== gen) return res();
      const ctx = getCtx(), src = ctx.createBufferSource(), g = ctx.createGain();
      ctx.resume?.();
      src.buffer = buf; g.gain.value = 1.8; src.connect(g).connect(ctx.destination);
      src.onended = () => { current = current.filter(s => s !== src); res(); };
      current.push(src); src.start();
    });
  }
  function playBrowser(text, myGen) {
    return new Promise(res => {
      if (myGen !== gen) return res();
      const u = new SpeechSynthesisUtterance(text);
      const v = browserVoice(); if (v) u.voice = v;
      const t = setTimeout(res, 2000 + text.length * 120);
      u.onend = u.onerror = () => { clearTimeout(t); res(); };
      speechSynthesis.speak(u);
    });
  }
  // queue one sentence; making the next sentence overlaps playing the previous one
  function say(text) {
    text = (text || '').replace(/[*#_`>|]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) return chain;
    const eng = resolved(), myGen = gen;
    const audio = eng === 'browser' ? null : render(text, eng).catch(e => { lastError = e.message; return null; });
    busy(+1);
    chain = chain.then(async () => {
      try {
        if (eng === 'browser') await playBrowser(text, myGen);
        else { const buf = await audio; if (buf) await playBuffer(buf, myGen); }
      } finally { busy(-1); }
    });
    return chain;
  }
  function stop() {
    gen++;
    for (const s of current) { try { s.stop(); } catch (e) { } }
    current = [];
    try { speechSynthesis?.cancel(); } catch (e) { }
  }
  async function warm() { try { await loadMespeak(); if (resolved() === 'natural') await loadPiper(); } catch (e) { lastError = e.message; } }
  warm();
  return {
    say, stop, warm, receive,
    get engine() { return engine; },
    set engine(e) { engine = ENGINES[e] ? e : 'auto'; localStorage.setItem('vaultAR.ttsEngine', engine); warm(); },
    get active() { return resolved(); },
    get speaking() { return pending > 0; },
    get lastError() { return lastError; },
  };
}
