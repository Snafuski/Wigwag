// Discord Rich Presence: what you are working, shown on your Discord profile while the program runs. It talks only to the Discord app on this computer, over the
// local pipe Discord opens for this (discord-ipc-0 to 9), and only once it is switched on under Settings, Discord.
// A message is two little endian numbers (kind, length) and JSON: 0 hello, 1 message, 2 close, 3 ping, 4 pong.
const net = require('net'), path = require('path');
const places = () => { const r = []; for (let i = 0; i < 10; i++) if (process.platform === 'win32') r.push('\\\\?\\pipe\\discord-ipc-' + i); else for (const d of [process.env.XDG_RUNTIME_DIR, process.env.TMPDIR, '/tmp'].filter(Boolean)) for (const s of ['', 'app/com.discordapp.Discord', 'snap.discord']) r.push(path.join(d, s, 'discord-ipc-' + i)); return r; };
const clip = s => { s = String(s || '').replace(/[\x00-\x1f]+/g, ' ').trim().slice(0, 120); return s.length > 1 ? s : undefined; };
class Discord {
  constructor(o = {}) { Object.assign(this, { places, again: 20000, gap: 5000, ...o }); this.id = ''; this.sock = null; this.ready = false; this.want = null; this.sent = ''; this.at = 0; this.n = 0; this.state = 'off'; this.why = ''; this.start = Date.now(); }
  status() { return { state: this.state, why: this.why, who: this.who || '' }; }
  set(id) {
    id = String(id || '').trim(); if (id && id === this.id) return this.status(); this.stop(); this.id = id; this.why = '';
    if (!id) return this.status(); if (!/^\d{17,20}$/.test(id)) { this.id = ''; this.state = 'bad'; this.why = 'An application ID is 17 to 20 digits.'; return this.status(); }
    this.state = 'waiting'; this.open(); return this.status();
  }
  stop() { clearTimeout(this.timer); clearTimeout(this.later); this.timer = this.later = null; const s = this.sock; this.sock = null; this.ready = false; this.sent = ''; this.at = 0; this.who = ''; this.state = 'off'; this.id = ''; if (s) { s.removeAllListeners(); s.on('error', () => { }); s.end(); } }      // Discord clears it when the pipe closes
  retry() { if (!this.id || this.timer) return; this.timer = setTimeout(() => { this.timer = null; this.open(); }, this.again); if (this.timer.unref) this.timer.unref(); }
  open() {
    const L = this.places(), id = this.id; let i = 0;
    const next = () => { if (this.id !== id) return; if (i >= L.length) { this.state = 'waiting'; this.retry(); return; }
      const s = net.connect(L[i++]); let up = false, buf = Buffer.alloc(0); this.sock = s;
      s.on('error', () => { });
      s.on('close', () => { if (this.sock !== s) return; this.sock = null; const was = up; this.ready = false; this.sent = ''; this.at = 0; if (this.state === 'refused') return; if (was) { this.state = 'waiting'; this.retry(); } else next(); });
      s.on('connect', () => { up = true; this.send(0, { v: 1, client_id: id }); });
      s.on('data', d => { buf = Buffer.concat([buf, d]); while (buf.length >= 8) { const k = buf.readInt32LE(0), n = buf.readInt32LE(4); if (n < 0 || n > 1e6) { s.destroy(); return; } if (buf.length < 8 + n) return; let m = {}; try { m = JSON.parse(buf.toString('utf8', 8, 8 + n)); } catch (e) { } buf = buf.subarray(8 + n); this.got(k, m); } }); };
    next();
  }
  send(k, m) { if (!this.sock) return; const b = Buffer.from(JSON.stringify(m)), h = Buffer.alloc(8); h.writeInt32LE(k, 0); h.writeInt32LE(b.length, 4); this.sock.write(Buffer.concat([h, b])); }
  got(k, m) {
    if (k === 3) { this.send(4, m); return; }
    if (k === 2) { this.state = 'refused'; this.why = m.code === 4000 ? 'Discord did not recognize Wigwag.' : String(m.message || 'Discord closed the connection.').slice(0, 120); if (this.sock) this.sock.destroy(); return; }
    if (m.evt === 'READY') { this.ready = true; this.state = 'on'; this.who = m.data && m.data.user && String(m.data.user.global_name || m.data.user.username || '').slice(0, 40) || ''; this.push(); }
    else if (m.evt === 'ERROR') this.why = String(m.data && m.data.message || '').slice(0, 120);
  }
  show(a) { this.want = a; this.push(); }
  push() {
    if (!this.ready || !this.want) return; const a = this.want, act = { details: clip(a.details), state: clip(a.state), timestamps: { start: this.start }, assets: { large_image: 'wigwag', large_text: 'Wigwag' }, instance: false };
    if (a.party && a.party[0] > 1) act.party = { id: 'wigwag-' + process.pid, size: [a.party[0] | 0, Math.max(a.party[0], a.party[1] || 0) | 0] };
    const s = JSON.stringify(act); if (s === this.sent) return; const wait = this.at + this.gap - Date.now(); if (wait > 0) { if (!this.later) { this.later = setTimeout(() => { this.later = null; this.push(); }, wait); if (this.later.unref) this.later.unref(); } return; }      // Discord takes five in twenty seconds
    this.sent = s; this.at = Date.now(); this.send(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: act }, nonce: String(++this.n) });
  }
}
module.exports = { Discord };
