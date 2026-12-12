// Catalan Vault AR – speaking any text (Claude's answers) through the headset speakers.
// Engines:
//   'browser' – the Quest Browser's own voice (speechSynthesis), used when it has one
//   'robot'   – meSpeak (eSpeak), runs in the page, instant, robotic
//   'natural' – Piper neural voice (vits-web), runs in the page, smoother but several seconds per sentence
// 'auto' = browser voice if the headset has one, else robot.
const MESPEAK = 'https://esm.sh/mespeak@2.0.2';
const MESPEAK_FILES = 'https://cdn.jsdelivr.net/npm/mespeak@2.0.2/';
const PIPER = 'https://esm.sh/@diffusionstudio/vits-web@1.0.3';
const PIPER_VOICE = 'en_US-amy-low';
export const ENGINES = { auto: 'Auto', browser: 'Headset voice', robot: 'Fast (robotic)', natural: 'Natural (slower)' };

export function createSpeaker({ getCtx, onSpeaking }) {
  let engine = localStorage.getItem('vaultAR.ttsEngine') || 'auto';
  let mespeak = null, piper = null, current = [], chain = Promise.resolve(), pending = 0, gen = 0;
  const busy = d => { pending += d; onSpeaking?.(pending > 0); };

  const browserVoice = () => {
    const v = window.speechSynthesis?.getVoices?.() || [];
    return v.find(x => /^en(-|_)GB/i.test(x.lang)) || v.find(x => /^en/i.test(x.lang)) || null;
  };
  const resolved = () => engine === 'auto' ? (browserVoice() ? 'browser' : 'robot') : engine;

  async function loadMespeak() {
    if (mespeak) return mespeak;
    const m = await import(MESPEAK), ms = m.default || m;
    const [cfg, voice] = await Promise.all([fetch(MESPEAK_FILES + 'src/mespeak_config.json').then(r => r.json()),
                                           fetch(MESPEAK_FILES + 'voices/en/en-us.json').then(r => r.json())]);
    ms.loadConfig(cfg); ms.loadVoice(voice);
    return (mespeak = ms);
  }
  async function loadPiper() { return piper || (piper = await import(PIPER)); }

  // make audio for one sentence (returns an AudioBuffer), or null for the browser engine
  async function render(text, eng) {
    const ctx = getCtx();
    if (eng === 'robot') {
      const ms = await loadMespeak();
      const raw = ms.speak(text, { rawdata: 'array', speed: 165, pitch: 45, voice: 'en/en-us' });
      return ctx.decodeAudioData(new Uint8Array(raw).buffer);
    }
    if (eng === 'natural') {
      const p = await loadPiper();
      const wav = await p.predict({ text, voiceId: PIPER_VOICE });
      return ctx.decodeAudioData(await wav.arrayBuffer());
    }
    return null;
  }
  function playBuffer(buf, myGen) {
    return new Promise(res => {
      if (myGen !== gen) return res();
      const ctx = getCtx(), src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf; g.gain.value = 1.8; src.connect(g).connect(ctx.destination);
      src.onended = res; current.push(src); src.start();
    });
  }
  function playBrowser(text, myGen) {
    return new Promise(res => {
      if (myGen !== gen) return res();
      const u = new SpeechSynthesisUtterance(text);
      const v = browserVoice(); if (v) u.voice = v;
      u.rate = 1.02; u.volume = 1;
      const t = setTimeout(res, 2000 + text.length * 120);          // never hang if the engine stays silent
      u.onend = u.onerror = () => { clearTimeout(t); res(); };
      speechSynthesis.speak(u);
    });
  }
  // queue one sentence; rendering of the next sentence overlaps playback of the previous one
  function say(text) {
    text = (text || '').replace(/[*#_`>|]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) return chain;
    const eng = resolved(), myGen = gen;
    const audio = eng === 'browser' ? null : render(text, eng).catch(() => null);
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
  async function warm() { try { if (resolved() === 'robot') await loadMespeak(); else if (resolved() === 'natural') await loadPiper(); } catch (e) { } }
  return {
    say, stop, warm,
    get engine() { return engine; },
    set engine(e) { engine = ENGINES[e] ? e : 'auto'; localStorage.setItem('vaultAR.ttsEngine', engine); warm(); },
    get active() { return resolved(); },
    get speaking() { return pending > 0; },
    hasBrowserVoice: () => !!browserVoice(),
  };
}
