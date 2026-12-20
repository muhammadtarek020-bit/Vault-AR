// Catalan Vault AR – the laptop does the heavy voice work for the headset, in a background worker:
//  • natural voice: the headset sends a sentence ({type:'tts', id, text}); the laptop makes it with Kokoro and
//    sends the audio back ({type:'ttsAudio', id, rate, pcm, seq, last}); the headset plays it like "Yes sir".
export const VOICES = { af_heart: 'Heart – American, female', af_bella: 'Bella – American, female', bf_emma: 'Emma – British, female',
                        am_michael: 'Michael – American, male', bm_george: 'George – British, male' };
const CHUNK = 48000;                                   // samples per link message

export function createLaptopVoice({ send, onStatus }) {
  let voice = localStorage.getItem('vaultAR.desk.voice') || 'af_heart';
  let enabled = localStorage.getItem('vaultAR.desk.naturalVoice') !== '0';
  const st = { tts: { text: 'starting…', ready: false } };
  const jobs = new Map();
  let n = 0, workers = null;

  const announce = () => send({ type: 'laptopVoice', ready: enabled && st.tts.ready, voice });
  const report = () => { onStatus?.(enabled ? st : null); announce(); };
  function start() {
    if (workers) return;
    workers = {};
    for (const what of ['tts']) {
      const w = workers[what] = new Worker(new URL('./voiceworker.js?v=9', import.meta.url), { type: 'module' });
      w.onmessage = ({ data: m }) => {
        if (m.op === 'status') { st[m.what] = { text: m.text, ready: m.ready }; report(); return; }
        const j = jobs.get(m.id); if (!j) return; jobs.delete(m.id);
        m.op === 'error' ? j.reject(new Error(m.error)) : j.resolve(m);
      };
      w.onerror = e => { st[what] = { text: 'worker failed: ' + (e.message || 'error'), ready: false }; report(); };
      w.postMessage({ op: 'load', what });
    }
  }
  const job = (msg, transfer) => new Promise((resolve, reject) => {
    const id = 'j' + (++n); jobs.set(id, { resolve, reject }); workers[msg.op].postMessage({ ...msg, id }, transfer || []);
  });
  async function tts(m) {
    try {
      if (!enabled) throw new Error('natural voice is off');
      const { pcm, rate } = await job({ op: 'tts', text: String(m.text).slice(0, 600), voice });
      const parts = Math.max(1, Math.ceil(pcm.length / CHUNK));
      for (let i = 0; i < parts; i++)
        send({ type: 'ttsAudio', id: m.id, rate, seq: i, last: i === parts - 1, pcm: pcm.slice(i * CHUNK, (i + 1) * CHUNK).buffer });
    } catch (e) { send({ type: 'ttsAudio', id: m.id, error: String(e.message || e) }); }
  }
  async function preview(text) {             // play on the laptop itself (for choosing a voice)
    const { pcm, rate } = await job({ op: 'tts', text, voice });
    const ctx = new AudioContext(), buf = ctx.createBuffer(1, pcm.length, rate), ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32767;
    const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start();
  }
  // loading the voice stops the graphics card for a moment: wait until the opening is over, or until a headset or a button needs it
  const wake = () => { if (enabled) start(); };
  if (document.documentElement.classList.contains('intro')) addEventListener('opening-over', () => setTimeout(wake, 1500), { once: true }); else wake();
  return {
    request: m => { wake(); return tts(m); }, preview: t => { start(); return preview(t); }, announce: () => { wake(); announce(); },
    cancel: () => workers?.tts.postMessage({ op: 'cancel' }),
    get voice() { return voice; }, get enabled() { return enabled; }, get status() { return st; },
    setVoice(v) { if (VOICES[v]) { voice = v; localStorage.setItem('vaultAR.desk.voice', v); announce(); } },
    setEnabled(b) { enabled = b; localStorage.setItem('vaultAR.desk.naturalVoice', b ? '1' : '0'); if (b) start(); report(); },
  };
}
