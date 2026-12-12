// Catalan Vault AR – natural voice made on the laptop.
// The headset asks for a sentence ({type:'tts', id, text}); the laptop turns it into speech with Kokoro
// (a small neural voice model running on the laptop's graphics card) and sends the audio back over the
// live link ({type:'ttsAudio', id, rate, pcm, seq, last}). The headset plays it like the "Yes sir" clips.
const KOKORO = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm';
const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
export const VOICES = { af_heart: 'Heart – American, female', af_bella: 'Bella – American, female', bf_emma: 'Emma – British, female',
                        am_michael: 'Michael – American, male', bm_george: 'George – British, male' };
const CHUNK = 48000;                                   // samples per message (2 s at 24 kHz) – keeps link messages small

export function createLaptopVoice({ send, onStatus }) {
  let tts = null, loading = null, status = 'off', queue = Promise.resolve();
  let voice = localStorage.getItem('vaultAR.desk.voice') || 'af_heart';
  let enabled = localStorage.getItem('vaultAR.desk.naturalVoice') !== '0';
  const set = s => { status = s; onStatus?.(s); announce(); };
  const announce = () => send({ type: 'laptopVoice', ready: !!tts && enabled, voice });

  async function load() {
    if (tts) return tts;
    if (loading) return loading;
    loading = (async () => {
      set('loading natural voice (330 MB the first time, then cached)…');
      const { KokoroTTS } = await import(KOKORO);
      let device = 'wasm', dtype = 'q8';
      try { if (navigator.gpu && await navigator.gpu.requestAdapter()) { device = 'webgpu'; dtype = 'fp32'; } } catch (e) { }
      try { tts = await KokoroTTS.from_pretrained(MODEL, { dtype, device }); }
      catch (e) { if (device !== 'webgpu') throw e; tts = await KokoroTTS.from_pretrained(MODEL, { dtype: 'q8', device: 'wasm' }); device = 'wasm'; }
      await tts.generate('Ready.', { voice });           // warm-up
      set(`ready (${device === 'webgpu' ? 'graphics card' : 'processor'})`);
      return tts;
    })().catch(e => { loading = null; set('could not load: ' + (e.message || e)); throw e; });
    return loading;
  }
  async function render(text) {
    const t = await load();
    const out = await t.generate(text, { voice, speed: 1.0 });
    const f = out.audio, pcm = new Int16Array(f.length);
    for (let i = 0; i < f.length; i++) pcm[i] = Math.max(-32767, Math.min(32767, f[i] * 32767));
    return { pcm, rate: out.sampling_rate };
  }
  // a request from the headset; sentences are made one after another in order
  function request(m) {
    queue = queue.then(async () => {
      try {
        if (!enabled) throw new Error('natural voice is off');
        const { pcm, rate } = await render(String(m.text).slice(0, 600));
        const n = Math.max(1, Math.ceil(pcm.length / CHUNK));
        for (let i = 0; i < n; i++) {
          const part = pcm.slice(i * CHUNK, (i + 1) * CHUNK);
          send({ type: 'ttsAudio', id: m.id, rate, seq: i, last: i === n - 1, pcm: part.buffer });
        }
      } catch (e) { send({ type: 'ttsAudio', id: m.id, error: String(e.message || e) }); }
    });
  }
  async function preview(text) {            // play on the laptop itself (for choosing a voice)
    const { pcm, rate } = await render(text);
    const ctx = new AudioContext(), buf = ctx.createBuffer(1, pcm.length, rate), ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32767;
    const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start();
  }
  if (enabled) load().catch(() => { });
  return {
    request, preview, announce, load,
    get status() { return status; }, get voice() { return voice; }, get enabled() { return enabled; },
    setVoice(v) { if (VOICES[v]) { voice = v; localStorage.setItem('vaultAR.desk.voice', v); announce(); } },
    setEnabled(b) { enabled = b; localStorage.setItem('vaultAR.desk.naturalVoice', b ? '1' : '0'); if (b) load().catch(() => { }); else set('off – the headset uses its own robotic voice'); },
  };
}
