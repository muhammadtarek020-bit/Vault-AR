// Catalan Vault AR – speaking Claude's answers through the headset speakers, in ONE voice only:
// the natural voice made on the laptop app (Kokoro "Heart") and sent over the live link. It plays through the
// same Web Audio path as the "Yes sir" clips. There is deliberately no other voice: if the laptop voice is not
// available, the sentence is shown as text and the headset says (in the same recorded voice) that the laptop
// app is needed.
export function createSpeaker({ getCtx, onSpeaking, remote, onUnavailable, onPlay, waitClips }) {
  let current = [], chain = Promise.resolve(), pending = 0, gen = 0, lastError = '', toldGen = -1;
  const waiting = new Map();                       // laptop requests: id -> {chunks, resolve, reject, timer}
  const busy = d => { pending += d; onSpeaking?.(pending > 0); };

  function fromLaptop(text) {
    return new Promise((resolve, reject) => {
      if (!remote?.ready()) return reject(new Error('laptop voice not connected'));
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
  // queue one sentence; the laptop makes the next sentences while this one plays
  function say(text) {
    text = (text || '').replace(/[*#_`>|]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) return chain;
    const myGen = gen;
    const audio = fromLaptop(text).catch(e => { if (e.message !== 'cancelled') lastError = e.message; return null; });
    busy(+1);
    chain = chain.then(async () => {
      try {
        const buf = await audio;
        if (buf && myGen === gen) { await waitClips?.(); onPlay?.(); }      // never talk over a "one moment" clip
        if (buf) await playBuffer(buf, myGen);
        else if (myGen === gen && toldGen !== gen) { toldGen = gen; await onUnavailable?.(); }   // once per answer
      } finally { busy(-1); }
    });
    return chain;
  }
  function stop() {
    gen++;
    for (const s of current) { try { s.stop(); } catch (e) { } }
    current = [];
    // drop sentences still being made on the laptop, so the next answer is not queued behind them
    for (const [id, w] of waiting) { clearTimeout(w.timer); w.reject(new Error('cancelled')); waiting.delete(id); }
    remote?.cancel?.();
  }
  return {
    say, stop, receive,
    get active() { return remote?.ready() ? 'laptop' : 'none'; },
    get speaking() { return pending > 0; },
    get lastError() { return lastError; },
  };
}
