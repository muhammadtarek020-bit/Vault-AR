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
// is there such a video, and may it play here? (YouTube's own lookup, 0.2 s; no answer: just try it)
async function lookup(id) {
  try { const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { signal: AbortSignal.timeout(3000) }); return { code: r.status, title: r.ok ? (await r.json()).title : '' }; } catch (e) { return { code: 0, title: '' }; }
}
const ERR = { 2: 'invalid video id', 5: 'the video cannot play here', 100: 'video not found or private', 101: 'the owner does not allow playing it in other apps', 150: 'the owner does not allow playing it in other apps' };

export function createMedia({ box, onChange }) {
  let player = null, ready = null, volume = 70, level = 1, title = '', state = 'stopped', waiter = null;
  const apply = () => player?.setVolume?.(Math.round(volume * level));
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
            if (e.data === 1) waiter?.('playing');
          },
          onError: e => { state = 'stopped'; changed(); waiter?.('error: ' + (ERR[e.data] || 'code ' + e.data)); },
          onAutoplayBlocked: () => waiter?.('tap'),
        },
      });
    })).catch(e => { ready = null; throw e; });
  }
  async function play(id, name) {
    id = String(id || '').trim().replace(/^.*(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11}).*$/, '$1');
    if (!/^[\w-]{11}$/.test(id)) return 'Not a YouTube video id. Find the video with web_search and pass its 11-character id (the part after v= in the link).';
    const search = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(name || id), elsewhere = `If a second try fails too, call open_website with ${search} so the user can pick it there.`;
    const found = await lookup(id);
    if ([400, 404].includes(found.code)) return `There is no video with the id ${id}. Do not guess: search again and copy the id from a real result. ${elsewhere}`;
    if ([401, 403].includes(found.code)) return `The owner of this video does not let it play inside other apps. Try another upload of the same song, or open it with open_website: https://www.youtube.com/watch?v=${id}`;
    const p = await ensure();
    waiter?.('replaced'); title = found.title || name || ''; box.hidden = false;
    const r = await new Promise(resolve => {
      const done = v => { clearInterval(look); if (waiter === done) waiter = null; resolve(v); }, end = Date.now() + 12000;
      // an advert runs with the state "not started" while the time moves on; the song follows by itself
      const look = setInterval(() => { if (p.getPlayerState?.() === -1 && p.getCurrentTime?.() > 0.3) done('advert'); else if (Date.now() > end) done('slow'); }, 250);
      waiter = done; p.loadVideoById(id); apply();
    });
    const what = `"${title || id}"`, wrong = 'If that is not what the user asked for, find another id and play that.';
    if (r === 'playing') return `Playing now: ${what}. ${wrong}`;
    if (r === 'advert') return `It works: YouTube shows a short advert first, then ${what} starts by itself. ${wrong}`;
    if (r === 'tap') return `${what} is loaded, but the browser wants one tap on the video on the page before it may play sound. Ask the user to tap it once.`;
    if (r === 'slow') return `${what} is still loading; the internet connection may be slow. It starts by itself.`;
    if (r === 'replaced') return 'Another video was started instead.';
    return `Could not play this one (${r.slice(7)}). Try another upload of the same song. ${elsewhere}`;
  }
  return {
    play,
    pause() { player?.pauseVideo?.(); return title ? `Paused ${title}.` : 'Paused.'; },
    resume() { if (!player) return 'Nothing is loaded.'; player.playVideo(); return 'Playing again.'; },
    stop() { player?.stopVideo?.(); state = 'stopped'; box.hidden = true; changed(); return 'Stopped the music.'; },
    setVolume(v) { volume = Math.max(0, Math.min(100, Math.round(v))); apply(); changed(); return `Volume ${volume} percent.`; },
    duck(l) { if (l !== level) { level = l; apply(); } },      // 1 = full volume
    get volume() { return volume; }, get state() { return state; }, get title() { return title; },
  };
}
