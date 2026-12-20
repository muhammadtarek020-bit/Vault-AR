// Catalan Vault AR – laptop background worker: natural voice (Kokoro).
// Runs off the page's main thread so the work keeps going when the laptop window is in the background.
// Messages in:  {op:'load'} | {op:'tts', id, text, voice}
// Messages out: {op:'status', what, text, ready} | {op:'tts', id, pcm: Int16Array, rate} | {op:'error', id, kind, error}
const KOKORO = 'https://unpkg.com/kokoro-js@1.2.1/dist/kokoro.web.js';      // self-contained browser build (some networks block jsdelivr)
const KOKORO_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';

let tts = null, ttsLoading = null, gpu = null;
let queue = Promise.resolve();
const status = (what, text, ready = false) => postMessage({ op: 'status', what, text, ready });

async function hasGpu() {
  if (gpu !== null) return gpu;
  try { gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (e) { gpu = false; }
  return gpu;
}
function loadTts() {
  return ttsLoading ||= (async () => {
    status('tts', 'loading natural voice (330 MB the first time, then cached)…');
    const { KokoroTTS, env } = await import(KOKORO);
    env.wasmPaths = 'https://unpkg.com/@huggingface/transformers@3.5.1/dist/';   // its speech engine files, also from unpkg instead of jsdelivr
    const g = await hasGpu();
    tts = await KokoroTTS.from_pretrained(KOKORO_MODEL, g ? { dtype: 'fp32', device: 'webgpu' } : { dtype: 'q8', device: 'wasm' });
    await tts.generate('Ready.', { voice: 'af_heart' });
    status('tts', `ready (${g ? 'graphics card' : 'processor'})`, true);
  })().catch(e => { ttsLoading = null; status('tts', 'could not load: ' + (e.message || e)); throw e; });
}
let gen = 0;                                            // bumped by 'cancel': queued sentences of a cut-off answer are skipped
onmessage = ({ data: m }) => {
  if (m.op === 'load') { loadTts().catch(() => { }); return; }
  if (m.op === 'cancel') { gen++; return; }
  const myGen = gen;
  // jobs run one at a time, in order
  queue = queue.then(async () => {
    try {
      if (myGen !== gen) throw new Error('cancelled');
      if (m.op === 'tts') {
        await loadTts();
        const out = await tts.generate(m.text, { voice: m.voice || 'af_heart', speed: 1.0 });
        const f = out.audio, pcm = new Int16Array(f.length);
        for (let i = 0; i < f.length; i++) pcm[i] = Math.max(-32767, Math.min(32767, f[i] * 32767));
        postMessage({ op: 'tts', id: m.id, pcm, rate: out.sampling_rate }, [pcm.buffer]);
      }
    } catch (e) { postMessage({ op: 'error', id: m.id, kind: m.op, error: String(e.message || e) }); }
  });
};
