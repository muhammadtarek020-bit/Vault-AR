// Live link laptop <-> Quest (WebRTC via PeerJS). The laptop app hosts with a 6-digit code;
// the Quest page joins with that code. Only the code goes through the public PeerJS broker;
// the data itself flows directly between the two devices.
const PREFIX = 'catalan-vault-ar-';
const BEAT = 2000, LOST = 10000;      // the laptop says hello every 2 s and the headset answers; 10 s of silence = gone
let PeerCls = null;
async function peerClass() {
  if (!PeerCls) { const m = await import('https://esm.sh/peerjs@1.5.4'); PeerCls = m.Peer || m.default; }
  return PeerCls;
}

export async function host(code, { onMessage, onStatus, onJoin }) {
  const Peer = await peerClass();
  const conns = new Set();
  let peer, stopped = false;
  function start() {
  let taken = false;
  peer = new Peer(PREFIX + code);
  peer.on('open', () => onStatus(conns.size ? 'connected' : 'waiting'));
  peer.on('connection', c => {
    c.on('open', () => { conns.add(c); onStatus('connected'); onJoin?.(c); });
    c.on('data', d => { if (d?.type === 'beat') c.seen = Date.now(); else onMessage(d, c); });
    c.on('close', () => { conns.delete(c); onStatus(conns.size ? 'connected' : 'waiting'); });
  });
  peer.on('disconnected', () => { if (taken) return; onStatus('reconnecting'); setTimeout(() => !peer.destroyed && peer.reconnect(), 2000); });
  peer.on('error', e => {
    taken = e.type === 'unavailable-id'; onStatus(taken ? 'code-in-use' : 'error', e);
    if (taken) { peer.destroy(); setTimeout(() => !stopped && start(), 5000); }
  });
  }
  start();
  const beat = setInterval(() => conns.forEach(c => { if (c.seen && Date.now() - c.seen > LOST) c.close(); else if (c.open) c.send({ type: 'beat' }); }), BEAT);
  addEventListener('pagehide', () => peer.destroy());
  return {
    send: msg => conns.forEach(c => c.open && c.send(msg)),
    get connected() { return [...conns].some(c => c.open); },
    destroy: () => { stopped = true; clearInterval(beat); peer.destroy(); },
  };
}

export async function join(code, { onMessage, onStatus }) {
  const Peer = await peerClass();
  const peer = new Peer();
  let conn = null, timer = null, stopped = false, seen = 0;
  const retry = () => { clearTimeout(timer); if (!stopped) timer = setTimeout(connect, 4000); };
  function connect() {
    if (stopped || peer.destroyed || conn?.open) return;
    conn?.close();                                             // a failed try stays open in the browser, and after about 500 of them it refuses new ones
    onStatus('connecting'); seen = 0;
    conn = peer.connect(PREFIX + code, { reliable: true });
    conn.on('open', () => onStatus('connected'));
    conn.on('data', d => { if (d?.type === 'beat') { seen = Date.now(); conn.send(d); } else onMessage(d); });
    conn.on('close', () => { onStatus('lost'); retry(); });
    conn.on('error', retry);
  }
  const watch = setInterval(() => { if (seen && conn?.open && Date.now() - seen > LOST) { seen = 0; conn.close(); } }, BEAT);
  addEventListener('pagehide', () => peer.destroy());
  peer.on('open', connect);
  peer.on('error', e => { onStatus(e.type === 'peer-unavailable' ? 'laptop-offline' : 'error', e); retry(); });
  peer.on('disconnected', () => setTimeout(() => !peer.destroyed && peer.reconnect(), 2000));
  return {
    send: m => { if (conn?.open) conn.send(m); },
    get connected() { return !!conn?.open; },
    stop: () => { stopped = true; clearTimeout(timer); clearInterval(watch); peer.destroy(); },
  };
}
