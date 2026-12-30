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

export async function host(code, { onMessage, onStatus, onJoin, onCall }) {
  const Peer = await peerClass();
  const conns = new Set(), heads = () => [...conns].filter(c => c.metadata !== 'phone');      // the phone camera uses the same code, but it is not the headset
  let peer, stopped = false, probe = null, probing = null;
  // the public broker sometimes accepts this laptop but passes nothing on to it. So it calls itself; when that does not arrive it signs in again (open links stay open)
  function test() {
    clearTimeout(probing); probe?.destroy(); if (stopped || !peer.open) return;
    const p = peer, q = probe = new Peer(); q.on('open', () => q.connect(PREFIX + code, { metadata: 'probe' })); q.on('error', () => { });
    probing = setTimeout(() => { q.destroy(); if (!stopped && p === peer && p.open) p.disconnect(); }, 6000);
  }
  function start() {
  let taken = false;
  peer = new Peer(PREFIX + code);
  peer.on('open', () => { onStatus(heads().length ? 'connected' : 'waiting'); test(); });
  peer.on('connection', c => {
    if (c.metadata === 'probe') { c.close(); probe?.destroy(); clearTimeout(probing); probing = setTimeout(test, 60000); return; }
    c.on('open', () => { conns.add(c); if (c.metadata === 'phone') return; onStatus('connected'); onJoin?.(c); });
    c.on('data', d => { if (d?.type === 'beat') c.seen = Date.now(); else onMessage(d, c); });
    c.on('close', () => { conns.delete(c); if (c.metadata !== 'phone') onStatus(heads().length ? 'connected' : 'waiting'); });
  });
  peer.on('call', c => onCall?.(c));                         // a live picture (view.html)
  peer.on('disconnected', () => { if (taken) return; onStatus(heads().length ? 'connected' : 'reconnecting'); const p = peer; setTimeout(() => !p.destroyed && p.disconnected && p.reconnect(), 1000); });
  peer.on('error', e => {
    taken = e.type === 'unavailable-id'; onStatus(taken ? 'code-in-use' : 'error', e);
    if (taken) { peer.destroy(); setTimeout(() => !stopped && start(), 5000); }
  });
  }
  start();
  const beat = setInterval(() => conns.forEach(c => { if (c.seen && Date.now() - c.seen > LOST) c.close(); else if (c.open) c.send({ type: 'beat' }); }), BEAT);
  addEventListener('pagehide', () => { probe?.destroy(); peer.destroy(); });
  return {
    send: msg => heads().forEach(c => c.open && c.send(msg)),
    get connected() { return heads().some(c => c.open); },
    destroy: () => { stopped = true; clearInterval(beat); clearTimeout(probing); probe?.destroy(); peer.destroy(); },
  };
}

export async function join(code, { onMessage, onStatus }, role) {
  const Peer = await peerClass();
  let peer = null, conn = null, timer = null, stopped = false, seen = 0;
  const retry = () => { clearTimeout(timer); if (!stopped) timer = setTimeout(connect, 4000); };
  function connect() {
    if (stopped || conn?.open) return;
    if (!peer.open) return fresh();
    conn?.close();                                             // a failed try stays open in the browser, and after about 500 of them it refuses new ones
    onStatus('connecting'); seen = 0;
    conn = peer.connect(PREFIX + code, { reliable: true, metadata: role });
    clearTimeout(timer); timer = setTimeout(fresh, 6000);
    conn.on('open', () => { clearTimeout(timer); onStatus('connected'); });
    conn.on('data', d => { if (d?.type === 'beat') { seen = Date.now(); conn.send(d); } else onMessage(d); });
    conn.on('close', () => { onStatus('lost'); retry(); });
    conn.on('error', retry);
  }
  // now and then the public broker loses everything sent over one connection to it, without any error: no answer in 6 s = a new connection
  function fresh() {
    if (stopped || conn?.open) return;
    peer?.destroy(); const p = peer = new Peer(); clearTimeout(timer); timer = setTimeout(fresh, 6000);
    p.on('open', () => p === peer && connect());
    p.on('error', e => { if (p !== peer || conn?.open) return; onStatus(e.type === 'peer-unavailable' ? 'laptop-offline' : 'error', e); retry(); });
    p.on('disconnected', () => setTimeout(() => !p.destroyed && p.reconnect(), 2000));
  }
  const watch = setInterval(() => { if (seen && conn?.open && Date.now() - seen > LOST) { seen = 0; conn.close(); } }, BEAT);
  addEventListener('pagehide', () => peer.destroy());
  fresh();
  return {
    send: m => { if (conn?.open) conn.send(m); },
    call: stream => peer.call(PREFIX + code, stream),
    get connected() { return !!conn?.open; },
    stop: () => { stopped = true; clearTimeout(timer); clearInterval(watch); peer.destroy(); },
  };
}
