// Unpacks a .tar.bz2 archive without any outside program, so it works the same on macOS and Windows
// (Windows' own tar cannot be counted on to read bzip2). bzip2 decoding is seek-bzip (MIT, in vendor/seek-bzip);
// the tar reading is below. Only plain files and folders are written, and only inside the target folder.
const fs = require('fs');
const path = require('path');
const Bunzip = require('./vendor/seek-bzip/index.js');
const Stream = require('./vendor/seek-bzip/stream.js');

// archive: the .tar.bz2 file; dir: where to write; only: optional list of archive paths to take (the rest is skipped)
// onProgress(fraction of the archive read). Returns the number of files written.
function unpackTarBz2(archive, dir, only, onProgress) {
  const want = only && only.length ? new Set(only.map(s => s.replace(/\\/g, '/'))) : null;
  const root = path.resolve(dir), fd = fs.openSync(archive, 'r'), total = fs.fstatSync(fd).size || 1;
  // ---- input: the archive, read a block at a time
  const IN = Buffer.allocUnsafe(1 << 20); let inLen = 0, inPos = 0, readTotal = 0, lastPct = -1;
  const input = Object.create(Stream.prototype);
  input.readByte = function () {
    if (inPos >= inLen) {
      inLen = fs.readSync(fd, IN, 0, IN.length, null); inPos = 0; if (inLen <= 0) return -1;
      readTotal += inLen; const pct = Math.floor(readTotal / total * 100); if (pct !== lastPct && onProgress) { lastPct = pct; onProgress(readTotal / total); }
    }
    return IN[inPos++];
  };
  // ---- output: a tar stream, read as it comes
  const OUT = Buffer.allocUnsafe(1 << 20); let outLen = 0;
  const HDR = Buffer.alloc(512); let hdrLen = 0;      // the header block being collected
  let left = 0, pad = 0, out = -1, meta = null, metaKind = '', longName = '', paxPath = '', files = 0, done = false;
  const str = (b, o, n) => { let e = o; while (e < o + n && b[e] !== 0) e++; return b.toString('utf8', o, e); };
  const safe = name => {
    const clean = name.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!clean || clean.startsWith('/') || /^[A-Za-z]:/.test(clean) || clean.split('/').includes('..')) return null;
    const full = path.resolve(root, clean); return full === root || full.startsWith(root + path.sep) ? { clean, full } : null;
  };
  const header = () => {
    if (HDR.every(b => b === 0)) { done = true; return; }                     // the end of the archive
    const size = parseInt(str(HDR, 124, 12).trim() || '0', 8) || 0, type = String.fromCharCode(HDR[156] || 48);
    let name = str(HDR, 0, 100); const prefix = str(HDR, 257, 5) === 'ustar' ? str(HDR, 345, 155) : ''; if (prefix) name = prefix + '/' + name;
    left = size; pad = (512 - (size % 512)) % 512; out = -1; meta = null;
    if (type === 'L' || type === 'x') { meta = []; metaKind = type; return; }  // a long name, or extended fields, for the next entry
    if (type === 'g') return;                                                 // global fields: nothing here uses them
    if (longName) { name = longName; longName = ''; } else if (paxPath) { name = paxPath; } paxPath = '';
    const p = safe(name); if (!p) return;                                      // outside the folder: skipped
    if (type === '5') { if (!want) fs.mkdirSync(p.full, { recursive: true }); return; }
    if (type !== '0' && type !== '7') return;                                  // links and devices are not written
    if (want && !want.has(p.clean.replace(/\/$/, ''))) return;
    fs.mkdirSync(path.dirname(p.full), { recursive: true }); out = fs.openSync(p.full, 'w'); files++;
    if (size === 0) { fs.closeSync(out); out = -1; }
  };
  const endEntry = () => {
    if (out >= 0) { fs.closeSync(out); out = -1; }
    if (meta) {
      const text = Buffer.concat(meta).toString('utf8');
      if (metaKind === 'L') longName = text.replace(/\0+$/, '');
      else { const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(text); if (m) paxPath = m[1]; }
      meta = null;
    }
  };
  const feed = (buf, len) => {
    let o = 0;
    while (o < len && !done) {
      if (left > 0) { const n = Math.min(left, len - o); if (out >= 0) fs.writeSync(out, buf, o, n); else if (meta) meta.push(Buffer.from(buf.subarray(o, o + n))); o += n; left -= n; if (left === 0) endEntry(); }
      else if (pad > 0) { const n = Math.min(pad, len - o); o += n; pad -= n; }
      else { const n = Math.min(512 - hdrLen, len - o); buf.copy(HDR, hdrLen, o, o + n); hdrLen += n; o += n; if (hdrLen === 512) { hdrLen = 0; header(); if (left === 0) endEntry(); } }
    }
  };
  const output = Object.create(Stream.prototype);
  output.writeByte = function (b) { OUT[outLen++] = b; if (outLen === OUT.length) { feed(OUT, outLen); outLen = 0; } };
  try {
    Bunzip.decode(input, output, true);
    if (outLen) { feed(OUT, outLen); outLen = 0; }
    if (left > 0 || hdrLen > 0) throw new Error('the archive ends early');
  } finally { if (out >= 0) try { fs.closeSync(out); } catch (e) { } fs.closeSync(fd); }
  return files;
}
module.exports = { unpackTarBz2 };

// As a helper process of the app: { archive, dir, only } in, { progress } and then { ok, files } or { error } out.
if (process.parentPort) process.parentPort.on('message', e => {
  const m = e.data;
  try { const files = unpackTarBz2(m.archive, m.dir, m.only, f => process.parentPort.postMessage({ progress: f })); process.parentPort.postMessage({ ok: true, files }); }
  catch (err) { process.parentPort.postMessage({ error: String(err && err.message || err) }); }
});
