// Catalan Vault AR – music / video from YouTube inside the page (it keeps playing in AR), plus links.
// Claude finds the video with web search and calls the `media` tool with its YouTube id; the page plays it
// in an embedded YouTube player. The volume dips automatically while you talk or the assistant speaks.
let api = null;
function loadApi() {
  return api ||= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { api = null; reject(new Error('YouTube could not be reached')); };
    document.head.appendChild(s);
  });
}
const ERR = { 2: 'invalid video id', 5: 'the video cannot play here', 100: 'video not found or private', 101: 'the owner does not allow playing it in other apps', 150: 'the owner does not allow playing it in other apps' };

export function createMedia({ box, onChange }) {
  let player = null, ready = null, volume = 70, ducked = false, title = '', state = 'stopped', waiter = null;
  const apply = () => player?.setVolume?.(ducked ? Math.round(volume * 0.2) : volume);
  const changed = () => onChange?.({ state, title, volume });

  function ensure() {
    return ready ||= loadApi().then(YT => new Promise(resolve => {
      const el = document.createElement('div'); box.appendChild(el);
      player = new YT.Player(el, {
        width: 320, height: 180, playerVars: { autoplay: 1, playsinline: 1, rel: 0 },
        events: {
          onReady: () => { apply(); resolve(player); },
          onStateChange: e => {
            const s = { 1: 'playing', 2: 'paused', 0: 'ended' }[e.data];
            if (s) { state = s; changed(); }
            if (e.data === 1 && waiter) { waiter.resolve('playing'); waiter = null; }
          },
          onError: e => { state = 'stopped'; changed(); if (waiter) { waiter.resolve('error: ' + (ERR[e.data] || 'code ' + e.data)); waiter = null; } },
        },
      });
    })).catch(e => { ready = null; throw e; });
  }
  async function play(id, name) {
    id = String(id || '').trim().replace(/^.*(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11}).*$/, '$1');
    if (!/^[\w-]{11}$/.test(id)) return 'Not a YouTube video id. Find the video with web_search and pass its 11-character id (the part after v= in the link).';
    const p = await ensure();
    title = name || ''; box.hidden = false;
    const result = new Promise(resolve => { waiter = { resolve }; setTimeout(() => { if (waiter) { waiter = null; resolve('timeout'); } }, 6000); });
    p.loadVideoById(id); apply();
    const r = await result;
    if (r === 'playing') { const real = p.getVideoData?.().title; return `Playing now. The video is called "${real || title || id}". If that is not what the user asked for, find another id and play that.`; }
    if (r === 'timeout') return `Loading ${title || id}… (not confirmed as playing yet; the headset may need a tap on the page to allow sound).`;
    return `Could not play this one (${r.slice(7)}). Try another video id for the same song.`;
  }
  return {
    play,
    pause() { player?.pauseVideo?.(); return title ? `Paused ${title}.` : 'Paused.'; },
    resume() { if (!player) return 'Nothing is loaded.'; player.playVideo(); return 'Playing again.'; },
    stop() { player?.stopVideo?.(); state = 'stopped'; box.hidden = true; changed(); return 'Stopped the music.'; },
    setVolume(v) { volume = Math.max(0, Math.min(100, Math.round(v))); apply(); changed(); return `Volume ${volume} percent.`; },
    duck(b) { if (b !== ducked) { ducked = b; apply(); } },
    get volume() { return volume; }, get state() { return state; }, get title() { return title; },
  };
}
