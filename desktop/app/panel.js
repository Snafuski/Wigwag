// What the toolbar panel in MSFS 2024 talks to: a small server for this computer only (127.0.0.1). Web pages in a browser cannot use it: anything sent
// from an http or https page is turned away, and so is any other name for this address.
const http = require('http');
const PORT = +process.env.WIGWAG_PANEL || 8043, DO = new Set(['enter', 'leave', 'planes', 'seat', 'arrange']);
class Panel {
  constructor(todo) { this.todo = todo; this.state = {}; this.at = 0; this.shot = new Map(); }
  screen(id, buf) { this.shot.set(id, { buf: Buffer.from(buf), at: Date.now() }); }
  start() {
    if (this.s) return; this.s = http.createServer((q, r) => {
      const o = q.headers.origin, h = String(q.headers.host || ''), end = (c, x) => { r.writeHead(c, { 'content-type': 'application/json', 'cache-control': 'no-store', ...(o ? { 'access-control-allow-origin': o, 'access-control-allow-headers': 'content-type,x-wigwag', 'access-control-allow-private-network': 'true' } : {}) }); r.end(JSON.stringify(x)); };
      if (!/^(127\.0\.0\.1|localhost):\d+$/.test(h) || /^https?:/i.test(o || '')) { r.writeHead(403); r.end(); return; } if (q.method === 'OPTIONS') return end(200, {});
      if (q.method === 'GET' && q.url === '/state') return end(200, Date.now() - this.at < 4000 ? this.state : { waiting: true });
      const sc = /^\/screen\/([a-z0-9]{1,12})(\?|$)/.exec(q.url); if (q.method === 'GET' && sc) {      // a screen in the Kennedy Tower cockpit asks for its picture
        this.todo({ k: 'scr', v: sc[1] }); const s = this.shot.get(sc[1]); if (!s || Date.now() - s.at > 6000) { r.writeHead(204, { 'cache-control': 'no-store', ...(o ? { 'access-control-allow-origin': o } : {}) }); r.end(); return; } r.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': s.buf.length, 'cache-control': 'no-store', ...(o ? { 'access-control-allow-origin': o } : {}) }); r.end(s.buf); return; }
      if (q.method === 'POST' && q.url === '/mouse' && q.headers['x-wigwag'] === '1') { let b = ''; q.on('data', d => { b += d; if (b.length > 2000) q.destroy(); }); q.on('end', () => { let m = null; try { m = JSON.parse(b); } catch (e) { } if (!m || !['down', 'move', 'up', 'wheel'].includes(m.t) || ![m.x, m.y].every(Number.isFinite)) return end(400, {}); this.todo({ k: 'mouse', v: String(m.id || '').slice(0, 12), t: m.t, x: m.x, y: m.y, b: +m.b || 0, d: +m.d || 0 }); end(200, { ok: true }); }); return; }
      if (q.method === 'POST' && q.url === '/do' && q.headers['x-wigwag'] === '1') { let b = ''; q.on('data', d => { b += d; if (b.length > 2000) q.destroy(); }); q.on('end', () => { let m = null; try { m = JSON.parse(b); } catch (e) { } if (!m || !DO.has(m.k)) return end(400, { error: 'not known' }); this.todo({ k: m.k, v: String(m.v || '').slice(0, 20) }); end(200, { ok: true }); }); return; }
      end(404, {}); });
    this.s.on('error', () => { this.s = null; setTimeout(() => this.start(), 15000).unref(); }); this.s.listen(PORT, '127.0.0.1');
  }
  tell(s) { this.state = s; this.at = Date.now(); }
}
module.exports = { Panel };
