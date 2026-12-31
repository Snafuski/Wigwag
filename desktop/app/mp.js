// Several controllers in one simulation. One copy of the app hosts: the traffic runs there and nowhere else. The others sign on to it over the
// network (the same room, or Tailscale) and get what is on the scope and what is said; what they tell a pilot goes to the host. This file is only the
// wire: lines of JSON over TCP, a join code, and limits on what a stranger could send. What the messages mean is the page's business.
const net = require('net'), os = require('os'), crypto = require('crypto');
const VERSION = 1, PORT = 8042, MAX_IN = 16 * 1024, MAX_OUT = 8 * 1024 * 1024, MAX_PEERS = 8;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.randomBytes(6), b => LETTERS[b % LETTERS.length]).join('');
const same = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };
const cleanName = x => String(x || '').replace(/[^A-Za-z0-9 ]/g, '').trim().slice(0, 12) || 'Guest';
function addresses() {      // Tailscale first: that is the one a friend somewhere else can reach
  const L = []; for (const [name, a] of Object.entries(os.networkInterfaces())) for (const x of a || []) if (x.family === 'IPv4' && !x.internal && !/^169\.254\./.test(x.address)) { const p = x.address.split('.').map(Number), ts = p[0] === 100 && p[1] >= 64 && p[1] < 128; L.push({ address: x.address, name, tailscale: ts }); }
  return L.sort((a, b) => b.tailscale - a.tailscale);
}
function lines(sock, max, fn, bad) {
  let buf = ''; sock.setEncoding('utf8');
  sock.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.length > max) return bad('too long'); if (!l) continue; let m; try { m = JSON.parse(l); } catch (e) { return bad('not understood'); } if (!m || typeof m !== 'object' || Array.isArray(m)) return bad('not understood'); fn(m); } if (buf.length > max) bad('too long'); });
}
class Mp {
  constructor(emit) { this.emit = emit; this.server = null; this.peers = new Map(); this.sock = null; this.next = 1; this.tries = new Map(); }
  status() { return { hosting: !!this.server, joined: !!(this.sock && this.sock.ok), code: this.code || '', port: this.port || PORT, addresses: this.server ? addresses() : [] }; }
  // ---- hosting
  host({ port, code } = {}) {
    if (this.server) return Promise.resolve({ ok: true, ...this.status() }); if (this.sock) this.leave();
    this.port = Number(port) >= 1024 && Number(port) <= 65535 ? Number(port) : PORT; this.code = /^[A-Z0-9]{4,12}$/.test(code || '') ? code : newCode();
    return new Promise(res => {
      const s = net.createServer(c => this.guest(c)); s.on('error', e => { if (this.server !== s) { res({ error: e.code === 'EADDRINUSE' ? `Port ${this.port} is in use by another program.` : e.message }); } });
      s.listen(this.port, () => { this.server = s; res({ ok: true, ...this.status() }); });
    });
  }
  guest(c) {
    const ip = c.remoteAddress || '', now = Date.now(), T = (this.tries.get(ip) || []).filter(t => now - t < 60e3); this.tries.set(ip, T);
    c.setNoDelay(true); c.setKeepAlive(true, 15e3); c.on('error', () => { });
    if (T.length >= 5) { c.destroy(); return; } if (this.peers.size >= MAX_PEERS) { c.end(JSON.stringify({ k: 'no', why: 'The session is full.' }) + '\n'); return; }
    let id = null, n = 0, tick = now; const hello = setTimeout(() => { if (!id) c.destroy(); }, 8000), drop = why => { try { c.end(JSON.stringify({ k: 'no', why }) + '\n'); } catch (e) { } c.destroySoon && c.destroySoon(); };
    lines(c, MAX_IN, m => {
      const t = Date.now(); if (t - tick > 1000) { tick = t; n = 0; } if (++n > 40) return drop('Too many messages.');
      if (!id) {
        if (m.k !== 'hello') return drop('Not a Wigwag.');
        if (m.v !== VERSION) return drop('The two copies of Wigwag are different versions. Both need the same one.');
        if (!same(String(m.code || '').toUpperCase(), this.code)) { T.push(now); return drop('That is not the join code.'); }
        clearTimeout(hello); id = 'c' + this.next++; this.peers.set(id, c); this.emit('in', { id, k: 'joined', name: cleanName(m.name), airport: String(m.airport || '').slice(0, 20), pos: Array.isArray(m.pos) ? m.pos.slice(0, 8).map(x => String(x).slice(0, 6)) : [] }); return;
      }
      if (m.k === 'ids') { const s = String(m.ids || ''); if (s.length <= 8000) this.emit('in', { id, k: 'ids', ids: s }); return; }      // a change on the shared information display
      if (m.k === 'view') { this.emit('in', { id, k: 'view', on: !!m.on }); return; }
      if (['cmd', 'say', 'pos'].includes(m.k)) this.emit('in', { id, k: m.k, text: String(m.text || '').slice(0, 400), n: Number(m.n) || 0, pos: Array.isArray(m.pos) ? m.pos.slice(0, 8).map(x => String(x).slice(0, 6)) : undefined });
    }, drop);
    c.on('close', () => { clearTimeout(hello); if (id && this.peers.delete(id)) this.emit('in', { id, k: 'left' }); });
  }
  send(id, msg) {      // to one, or to everybody
    const l = JSON.stringify(msg) + '\n'; for (const [k, c] of this.peers) if (!id || k === id) { if (c.writableLength > 4 * MAX_OUT) c.destroy(); else c.write(l); }
  }
  kick(id, why) { const c = this.peers.get(id); if (c) { c.write(JSON.stringify({ k: 'no', why: String(why || 'Signed off by the host.') }) + '\n'); c.end(); } }
  stop() { for (const c of this.peers.values()) { c.write(JSON.stringify({ k: 'no', why: 'The host has ended the session.' }) + '\n'); c.end(); } this.peers.clear(); if (this.server) this.server.close(); this.server = null; return { ok: true }; }
  // ---- joining
  join({ host, port, code, name, pos, airport }) {
    if (this.server) return Promise.resolve({ error: 'This copy is hosting. End that first.' }); this.leave();
    const h = String(host || '').trim(), p = Number(port) || PORT; if (!/^[A-Za-z0-9.\-:]{1,100}$/.test(h)) return Promise.resolve({ error: 'Enter the host\'s address.' });
    return new Promise(res => {
      let done = false; const end = r => { if (!done) { done = true; res(r); } }, c = this.sock = net.connect({ host: h, port: p }); c.setNoDelay(true); c.setKeepAlive(true, 15e3); c.setTimeout(9000);
      const over = why => { if (this.sock === c) this.sock = null; c.destroy(); if (done && c.ok) { c.ok = false; this.emit('in', { k: 'over', why }); } end({ error: why }); };
      c.on('connect', () => c.write(JSON.stringify({ k: 'hello', v: VERSION, code, name: cleanName(name), pos, airport }) + '\n'));
      c.on('timeout', () => over(c.ok ? 'Nothing has come from the host for a while.' : 'No answer from that address.'));
      c.on('error', e => over(e.code === 'ECONNREFUSED' ? 'Nobody is hosting at that address and port.' : /ENOTFOUND|EAI_AGAIN/.test(e.code || '') ? 'That address was not found.' : 'Could not reach the host: ' + (e.code || e.message)));
      c.on('close', () => over('The connection to the host was lost.'));
      lines(c, MAX_OUT, m => { if (m.k === 'no') return over(String(m.why || 'The host said no.').slice(0, 200)); if (m.k === 'welcome') { c.ok = true; end({ ok: true }); } this.emit('in', m); }, () => over('What came from the host was not understood.'));
    });
  }
  tell(m) { if (this.sock && this.sock.ok) this.sock.write(JSON.stringify(m) + '\n'); }
  leave() { const c = this.sock; this.sock = null; if (c) { c.ok = false; c.destroy(); } return { ok: true }; }
}
module.exports = { Mp, VERSION, PORT };
