// The iPhone's picture for people who watch: phone.html sends it (share), view.html shows it. Straight from the phone to the second laptop, over the same kind of link as the rest.
import { join } from './sync.js?v=8';
export const room = code => 'view-' + code;
const LONG = 1280, RATE = { maxBitrate: 4e6, maxFramerate: 24 };          // enough for half a screen, and little work for the phone

export async function share(code, video) {
  const now = () => video.srcObject?.getVideoTracks()[0]; let link = null, call = null, at = -1e9, on = false;
  const sender = () => call?.peerConnection?.getSenders().find(s => s.track?.kind === 'video' || s.track === null);
  function dial() {
    call?.close(); call = null; const track = now(); if (!on || !link || !track) return; call = link.call(new MediaStream([track]));
    try { const all = RTCRtpSender.getCapabilities('video').codecs, h = all.filter(c => /h264/i.test(c.mimeType)); call.peerConnection.getTransceivers()[0].setCodecPreferences([...h, ...all.filter(c => !h.includes(c))]); } catch (e) { }      // H264 is made by the phone's own video chip, the others by its processor
  }
  link = await join(room(code), { onMessage() { }, onStatus: s => { on = s === 'connected'; dial(); } }, 'view');
  const care = setInterval(() => {
    const track = now(), s = sender(); if (!on || !track) return;
    if (!call || /failed|closed/.test(call.peerConnection?.connectionState)) return dial();
    if (!s) return; if (s.track !== track) s.replaceTrack(track).catch(() => { });      // the camera was started again
    const p = s.getParameters(), e = p.encodings?.[0], { width = 0, height = 0 } = track.getSettings(), by = Math.max(1, Math.max(width, height) / LONG);
    if (e && (e.maxBitrate !== RATE.maxBitrate || Math.abs((e.scaleResolutionDownBy || 1) - by) > 0.01)) { Object.assign(e, RATE, { scaleResolutionDownBy: by }); s.setParameters(p).catch(() => { }); }
  }, 1000);
  return {
    get on() { return on; },
    send(m) { const t = performance.now(); if (!on || t - at < 150) return; at = t; link.send(m()); },
    stop() { clearInterval(care); call?.close(); link.stop(); },
  };
}
