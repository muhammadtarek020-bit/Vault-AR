// Catalan Vault AR – Spotify on the user's own account (needs Spotify Premium).
// Sign-in: Spotify's browser login with PKCE (no secret). The user makes a free app at developer.spotify.com and
// pastes its Client ID here; the tokens stay in this browser's localStorage only.
// Playback: first tries to make this page a Spotify player ("Vault AR (Quest)") so the sound comes from the
// headset, also in AR. If the browser cannot do that, it plays on another Spotify device that is open
// (the Spotify app on the laptop or phone, or open.spotify.com in a browser tab).
const ID_KEY = 'vaultAR.spotifyClientId', TOK_KEY = 'vaultAR.spotifyToken', PKCE_KEY = 'vaultAR.spotifyPkce';
const SCOPES = 'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state';
const API = 'https://api.spotify.com/v1';
export const redirectUri = () => location.origin + location.pathname.replace(/[^/]*$/, '');   // the folder, e.g. …/Vault-AR/

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomText = n => b64url(crypto.getRandomValues(new Uint8Array(n)));

export function createSpotify({ onChange, name = 'Vault AR (Quest)' } = {}) {
  let tok = JSON.parse(localStorage.getItem(TOK_KEY) || 'null');
  let player = null, deviceId = null, sdkError = '', state = 'stopped', title = '', volume = 70, ducked = false, sdkLoading = null;
  const changed = () => onChange?.({ state, title, signedIn: !!tok, device: deviceId ? 'headset' : sdkError ? 'other' : '' });
  const clientId = () => localStorage.getItem(ID_KEY) || '';

  // ---------- sign-in ----------
  async function login(id) {
    if (id) localStorage.setItem(ID_KEY, id.trim());
    if (!clientId()) throw new Error('Paste the Client ID of your Spotify app first.');
    const verifier = randomText(48), st = randomText(12);
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    sessionStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state: st }));
    location.href = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
      client_id: clientId(), response_type: 'code', redirect_uri: redirectUri(), scope: SCOPES,
      code_challenge_method: 'S256', code_challenge: challenge, state: st });
  }
  function save(j) {
    tok = { access: j.access_token, refresh: j.refresh_token || tok?.refresh, until: Date.now() + (j.expires_in - 60) * 1000 };
    localStorage.setItem(TOK_KEY, JSON.stringify(tok));
  }
  async function tokenRequest(body) {
    const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: clientId(), ...body }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error_description || j.error || 'sign-in failed');
    save(j);
  }
  // called once when the page loads: finishes the sign-in when Spotify sends the user back here
  async function finishLogin() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return null;
    const p = JSON.parse(sessionStorage.getItem(PKCE_KEY) || 'null');
    history.replaceState(null, '', location.pathname);                // remove ?code=… from the address bar
    sessionStorage.removeItem(PKCE_KEY);
    if (q.get('error')) return 'Spotify sign-in was cancelled (' + q.get('error') + ').';
    if (!p || p.state !== q.get('state')) return 'Spotify sign-in did not match – try Connect Spotify again.';
    try { await tokenRequest({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirectUri(), code_verifier: p.verifier }); }
    catch (e) { return 'Spotify sign-in failed: ' + e.message; }
    changed(); return 'Spotify connected.';
  }
  async function token() {
    if (!tok) throw new Error('not signed in');
    if (Date.now() > tok.until) {
      try { await tokenRequest({ grant_type: 'refresh_token', refresh_token: tok.refresh }); }
      catch (e) { logout(); throw new Error('the Spotify sign-in expired – press Connect Spotify again'); }
    }
    return tok.access;
  }
  function logout() { tok = null; localStorage.removeItem(TOK_KEY); player?.disconnect(); player = null; deviceId = null; sdkLoading = null; changed(); }

  async function api(path, opt = {}) {
    const r = await fetch(API + path, { ...opt, headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json', ...(opt.headers || {}) } });
    if (r.status === 204) return {};
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error?.message || 'Spotify error ' + r.status); e.status = r.status; e.reason = j.error?.reason; throw e; }
    return j;
  }

  // ---------- this page as a Spotify player ----------
  function startPlayer() {
    if (!tok) return Promise.resolve(null);
    return sdkLoading ||= new Promise(resolve => {
      const done = id => { deviceId = id; changed(); resolve(id); };
      const setup = () => {
        player = new window.Spotify.Player({ name, volume: volume / 100, getOAuthToken: cb => token().then(cb).catch(() => { }) });
        player.addListener('ready', ({ device_id }) => done(device_id));
        player.addListener('not_ready', () => { deviceId = null; changed(); });
        for (const ev of ['initialization_error', 'authentication_error', 'account_error'])
          player.addListener(ev, ({ message }) => { sdkError = ev === 'account_error' ? 'Spotify Premium is needed' : message; done(null); });
        player.addListener('player_state_changed', s => {
          if (!s) return;
          state = s.paused ? 'paused' : 'playing';
          const t = s.track_window?.current_track; if (t) title = `${t.name} – ${t.artists.map(a => a.name).join(', ')}`;
          changed();
        });
        player.connect();
        setTimeout(() => { if (!deviceId) { sdkError ||= 'the headset browser cannot play Spotify itself'; done(null); } }, 9000);
      };
      if (window.Spotify?.Player) return setup();
      window.onSpotifyWebPlaybackSDKReady = setup;
      const s = document.createElement('script'); s.src = 'https://sdk.scdn.co/spotify-player.js';
      s.onerror = () => { sdkError = 'Spotify player could not be loaded'; done(null); };
      document.head.appendChild(s);
    });
  }
  // browsers only allow sound after a tap: call this from a click (Connect / Enter AR)
  function unlockAudio() { try { player?.activateElement?.(); } catch (e) { } }

  async function pickDevice() {
    const mine = await startPlayer();
    if (mine) return { id: mine, name: 'the headset' };
    const { devices = [] } = await api('/me/player/devices');
    const d = devices.find(x => x.is_active) || devices.find(x => !x.is_restricted);
    return d ? { id: d.id, name: d.name } : null;
  }

  // ---------- actions for the assistant ----------
  async function play(query) {
    if (!clientId()) return 'Spotify is not connected to this app yet. Being logged in to the Spotify app on the Quest is not enough: this page needs its own one-time connection. Tell the user: on the laptop app open the Spotify card, follow its 4 steps and press Send to headset, then press Connect Spotify in the AR menu (Build). Do not offer YouTube instead unless they ask.';
    if (!tok) return 'Spotify has the Client ID but is not logged in yet: tell the user to press Connect Spotify in the AR menu (Build tab) or on the page, and log in once.';
    try {
      const q = String(query || '').trim(); if (!q) return 'Say which song to play.';
      const res = await api('/search?' + new URLSearchParams({ q, type: 'track', limit: '1' }));
      const t = res.tracks?.items?.[0];
      if (!t) return `Nothing found on Spotify for "${q}".`;
      const dev = await pickDevice();
      if (!dev) return `Found ${t.name} by ${t.artists[0].name}, but no Spotify device is open${sdkError ? ' (' + sdkError + ')' : ''}. Tell the user to open Spotify on the laptop or phone (or open.spotify.com), then ask again.`;
      await api('/me/player/play?device_id=' + encodeURIComponent(dev.id), { method: 'PUT', body: JSON.stringify({ uris: [t.uri] }) });
      title = `${t.name} – ${t.artists.map(a => a.name).join(', ')}`; state = 'playing'; changed();
      return `Playing ${t.name} by ${t.artists.map(a => a.name).join(', ')} on Spotify (${dev.name}).`;
    } catch (e) {
      if (e.reason === 'PREMIUM_REQUIRED' || e.status === 403) return 'Spotify refused: playing from other apps needs Spotify Premium, and the account must be added under User Management in the Spotify app settings.';
      return 'Spotify did not play it: ' + e.message;
    }
  }
  async function control(action, value) {
    if (!tok) return 'Spotify is not connected.';
    const dq = deviceId ? '?device_id=' + encodeURIComponent(deviceId) : '';
    try {
      if (action === 'pause') { await api('/me/player/pause' + dq, { method: 'PUT' }); state = 'paused'; changed(); return 'Paused Spotify.'; }
      if (action === 'resume') { await api('/me/player/play' + dq, { method: 'PUT' }); state = 'playing'; changed(); return 'Spotify playing again.'; }
      if (action === 'next') { await api('/me/player/next' + dq, { method: 'POST' }); return 'Next song.'; }
      if (action === 'previous') { await api('/me/player/previous' + dq, { method: 'POST' }); return 'Previous song.'; }
      if (action === 'set_volume') {
        volume = Math.max(0, Math.min(100, Math.round(value)));
        if (player && deviceId) await player.setVolume(volume / 100); else await api('/me/player/volume?volume_percent=' + volume + dq.replace('?', '&'), { method: 'PUT' });
        return `Spotify volume ${volume} percent.`;
      }
    } catch (e) { return 'Spotify: ' + e.message; }
    return 'Unknown Spotify action.';
  }
  return {
    login, logout, finishLogin, startPlayer, unlockAudio, play, control,
    pause: () => control('pause'),
    duck(b) { if (b !== ducked) { ducked = b; if (player && deviceId) player.setVolume((b ? volume * 0.2 : volume) / 100).catch?.(() => { }); } },
    get signedIn() { return !!tok; }, get clientId() { return clientId(); }, get state() { return state; }, get title() { return title; },
    get device() { return deviceId ? 'headset' : ''; }, get problem() { return sdkError; },
  };
}
