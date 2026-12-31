// Client for a vice server: TCP, a raw DEFLATE stream each way, then Go net/rpc messages in MessagePack
// (a header {ServiceMethod, Seq} followed by the argument; replies are {ServiceMethod, Seq, Error} then the result).
const net = require('net');
const zlib = require('zlib');
const { Encoder, Decoder, ExtensionCodec, decodeMultiStream } = require('./msgpack.min.js');

// Go's time.Time arrives as the MessagePack timestamp extension; keep it as a Date with the nanoseconds alongside.
const ext = new ExtensionCodec();
ext.register({
  type: -1,
  encode: v => {
    if (!(v instanceof Date)) return null;
    const ms = v.getTime(), sec = Math.floor(ms / 1000), nsec = (ms - sec * 1000) * 1e6;
    const b = new Uint8Array(12), dv = new DataView(b.buffer);
    dv.setUint32(0, nsec); dv.setBigInt64(4, BigInt(sec)); return b;
  },
  decode: data => {
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let sec, nsec = 0;
    if (data.byteLength === 4) sec = dv.getUint32(0);
    else if (data.byteLength === 8) { const hi = dv.getUint32(0), lo = dv.getUint32(4); nsec = hi >>> 2; sec = (hi & 3) * 4294967296 + lo; }
    else { nsec = dv.getUint32(0); sec = Number(dv.getBigInt64(4)); }
    return new Date(sec * 1000 + nsec / 1e6);
  },
});
const keyOf = k => (k !== null && typeof k === 'object') ? JSON.stringify(k) : k;

class ViceRPC {
  constructor() { this.seq = 0; this.pending = new Map(); this.closed = true; this.onclose = null; }
  connect(host, port, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      const sock = net.createConnection({ host, port });
      const fail = e => { this.closed = true; reject(e); };
      const timer = setTimeout(() => { sock.destroy(); fail(new Error('timed out connecting to ' + host + ':' + port)); }, timeoutMs);
      sock.once('error', e => { clearTimeout(timer); fail(e); });
      sock.once('connect', () => {
        clearTimeout(timer); sock.setNoDelay(true); this.sock = sock; this.closed = false;
        this.deflate = zlib.createDeflateRaw({ level: 3 }); this.deflate.pipe(sock);
        this.inflate = zlib.createInflateRaw(); sock.pipe(this.inflate);
        this.enc = new Encoder({ extensionCodec: ext, useBigInt64: false, ignoreUndefined: true, forceFloat32: true });
        const shut = why => { if (this.closed) return; this.closed = true; for (const p of this.pending.values()) p.reject(new Error(why)); this.pending.clear(); try { sock.destroy(); } catch (e) { } if (this.onclose) this.onclose(why); };
        sock.on('error', e => shut('connection error: ' + e.message)); sock.on('close', () => shut('connection closed'));
        this.inflate.on('error', e => shut('bad data from server: ' + e.message));
        this._read().catch(e => shut('read failed: ' + e.message));
        resolve();
      });
    });
  }
  async _read() {
    let head = null;
    for await (const v of decodeMultiStream(this.inflate, { extensionCodec: ext, mapKeyConverter: keyOf, useBigInt64: false })) {
      if (!head) { head = v; continue; }
      const p = this.pending.get(head.Seq); this.pending.delete(head.Seq);
      if (p) { clearTimeout(p.timer); if (head.Error) p.reject(Object.assign(new Error(head.Error), { server: true })); else p.resolve(v); }
      head = null;
    }
  }
  call(method, arg, timeoutMs = 15000) {
    if (this.closed) return Promise.reject(new Error('not connected'));
    return new Promise((resolve, reject) => {
      const seq = ++this.seq;
      const timer = setTimeout(() => { this.pending.delete(seq); reject(new Error(method + ' timed out')); }, timeoutMs);
      this.pending.set(seq, { resolve, reject, timer });
      const h = this.enc.encode({ ServiceMethod: method, Seq: seq }), a = this.enc.encode(arg === undefined ? null : arg);
      const buf = Buffer.concat([Buffer.from(h), Buffer.from(a)]);
      this.deflate.write(buf); this.deflate.flush(zlib.constants.Z_SYNC_FLUSH);
    });
  }
  close() { this.closed = true; try { this.sock.destroy(); } catch (e) { } }
}
module.exports = { ViceRPC };
