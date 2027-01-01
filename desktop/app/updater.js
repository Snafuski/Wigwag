// New versions. Asks GitHub which releases Wigwag has, says so when one is newer than this, and, when told to, puts it in place of this one.
// Only the release's own kit is used, and only if it matches the checksum GitHub gives for it. Nothing is downloaded or changed until you press the button.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const REPO = 'Snafuski/Wigwag', PAGE = `https://github.com/${REPO}/releases`, KIT = { win32: 'Wigwag-windows.zip', darwin: 'Wigwag-mac.zip' };
const nums = v => { const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?$/.exec(String(v || '').trim()); return m ? [+m[1], +m[2], +(m[3] || 0)] : null; };
function newer(a, b) { const x = nums(a), y = nums(b); if (!x || !y) return false; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; }
// the newest release that has a kit for this computer
function pick(list, have, platform) {
  let best = null;
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || r.draft || !newer(r.tag_name, best ? best.version : have)) continue;
    const a = (r.assets || []).find(x => x.name === KIT[platform] && x.state === 'uploaded'); if (!a) continue;
    best = { version: String(r.tag_name).replace(/^v/, ''), notes: String(r.body || '').slice(0, 4000), page: `${PAGE}/tag/${encodeURIComponent(r.tag_name)}`, url: a.browser_download_url, bytes: a.size, sha: /^sha256:[0-9a-f]{64}$/.test(a.digest || '') ? a.digest.slice(7) : '' };
  }
  return best;
}
// the files of a zip, each checked; no outside program is needed
function unzip(buf) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('the download is not a zip file');
  const out = []; let p = buf.readUInt32LE(e + 16);
  for (let n = buf.readUInt16LE(e + 10); n > 0; n--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('the zip file is damaged');
    const how = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), packed = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24), nl = buf.readUInt16LE(p + 28), at = buf.readUInt32LE(p + 42), name = buf.toString('utf8', p + 46, p + 46 + nl);
    p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32); if (name.endsWith('/')) continue;
    const from = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), raw = buf.subarray(from, from + packed);
    if (how !== 0 && how !== 8) throw new Error('the zip file is packed in a way this cannot read');
    const data = how ? zlib.inflateRawSync(raw) : raw; if (data.length !== size || zlib.crc32(data) !== crc) throw new Error(name + ' is damaged'); out.push({ name, data });
  }
  return out;
}
// the new files of the app folder, by their place in it
function appFiles(zip) {
  const out = new Map();
  for (const f of zip) { const m = /^[^/]+\/app\/(.+)$/.exec(f.name); if (!m) continue; if (/\\|:|\0/.test(m[1]) || m[1].split('/').some(s => s === '..' || s === '.' || !s)) throw new Error('the zip file has a name it should not have'); out.set(m[1], f.data); }
  for (const k of ['package.json', 'main.js', 'preload.js', 'web/index.html']) if (!out.has(k)) throw new Error('the download is not complete');
  return out;
}
// Puts them in place. What was there is kept aside until all of it is done, and put back if any of it fails. A program that is running cannot be written over on Windows, but it can be moved aside.
function putInPlace(files, dir, aside) {
  fs.rmSync(aside, { recursive: true, force: true }); fs.mkdirSync(aside, { recursive: true }); const done = [];
  try {
    for (const [rel, data] of files) {
      const to = path.join(dir, rel), old = path.join(aside, rel); let was = null; try { was = fs.readFileSync(to); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (was && was.equals(data)) continue;
      const tmp = to + '.new', mode = was ? fs.statSync(to).mode : 0o644; fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(tmp, data, { mode });
      if (was) { fs.mkdirSync(path.dirname(old), { recursive: true }); done.push([to, old]); fs.renameSync(to, old); } else done.push([to, null]);
      fs.renameSync(tmp, to);
    }
  } catch (e) {
    for (const [to, old] of done.reverse()) try { fs.rmSync(to, { force: true }); if (old) fs.renameSync(old, to); } catch (x) { }
    throw new Error('the new files could not be put in place (' + (e.code || e.message) + '). Nothing was changed');
  }
  return done.length;
}
class Updater {
  constructor({ app, dir, get, emit, before, platform = process.platform }) {
    Object.assign(this, { app, dir, get, emit, before, platform }); this.have = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version;
    this.aside = path.join(path.dirname(dir), 'app.before'); this.state = 'idle'; this.found = null; this.why = ''; this.progress = 0;
    try { fs.rmSync(this.aside, { recursive: true, force: true }); } catch (e) { }      // left by the last update
  }
  // on a Mac the program is signed as a whole, so it is not changed from inside: the button opens the download instead
  get canInstall() { return this.platform === 'win32'; }
  status() { const f = this.found; return { version: this.have, state: this.state, why: this.why, progress: this.progress, canInstall: this.canInstall, found: f ? { version: f.version, notes: f.notes, page: f.page } : null, page: PAGE }; }
  say(state, why) { this.state = state; this.why = why || ''; this.emit(this.status()); return this.status(); }
  async check() {
    if (this.state === 'checking' || this.state === 'installing') return this.status(); this.say('checking');
    try { const r = await this.get(process.env.WIGWAG_UPDATES || `https://api.github.com/repos/${REPO}/releases?per_page=30`, 5e6); this.found = pick(JSON.parse(r.toString('utf8')), this.have, this.platform); return this.say(this.found ? 'found' : 'latest'); }
    catch (e) { return this.say('failed', 'GitHub could not be reached: ' + (e.message || e)); }
  }
  async install() {
    const f = this.found; if (!f || this.state === 'installing') return this.status(); if (!this.canInstall) return this.say('found', 'byhand');
    this.progress = 0; this.say('installing');
    try {
      if (!f.sha) throw new Error('GitHub gives no checksum for the download');
      let last = 0; const buf = await this.get(f.url, 3e8, n => { const p = Math.min(99, Math.floor(n / f.bytes * 100)); if (p !== last) { last = this.progress = p; this.emit(this.status()); } });
      if (crypto.createHash('sha256').update(buf).digest('hex') !== f.sha) throw new Error('the download did not match its checksum');
      const files = appFiles(unzip(buf)), pk = JSON.parse(files.get('package.json').toString('utf8'));
      if (!newer(pk.version, this.have)) throw new Error(`the kit in release ${f.version} says it is version ${pk.version}`);
      if (pk.shell && pk.shell !== process.versions.electron) return this.say('found', 'installer');      // it needs a newer app shell, which the installer brings
      await this.before(); putInPlace(files, this.dir, this.aside);
      this.noteVersion(pk.version); this.say('restarting'); this.app.relaunch(); this.app.quit(); return this.status();
    } catch (e) { return this.say('found', 'The update was not installed: ' + (e.message || e) + '.'); }
  }
  noteVersion(v) {      // in Windows' list of installed apps, where the installer put it there
    if (process.platform !== 'win32') return; const K = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Wigwag', x = require('child_process').execFileSync, o = { windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] };
    try { const at = String(x('reg.exe', ['query', K, '/v', 'InstallLocation'], o)); if (at.toLowerCase().includes(path.dirname(path.dirname(this.dir)).toLowerCase())) x('reg.exe', ['add', K, '/v', 'DisplayVersion', '/t', 'REG_SZ', '/d', v, '/f'], o); } catch (e) { }
  }
}
// a download into memory, over https (or this computer itself, for the tests)
function get(url, most, onBytes, hops = 0) {
  return new Promise((ok, no) => {
    const u = new URL(url), here = u.protocol === 'http:' && u.hostname === '127.0.0.1' && !!process.env.WIGWAG_UPDATES; if (hops > 6 || (u.protocol !== 'https:' && !here)) return no(new Error('bad address'));
    const q = require(here ? 'http' : 'https').get(u, { headers: { 'User-Agent': 'wigwag-simulator', Accept: 'application/vnd.github+json, application/octet-stream' } }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) { res.resume(); return ok(get(new URL(res.headers.location, u).toString(), most, onBytes, hops + 1)); }
      if (res.statusCode !== 200) { res.resume(); return no(new Error('the server answered ' + res.statusCode)); }
      const L = []; let n = 0; res.on('data', c => { L.push(c); n += c.length; if (n > most) { q.destroy(new Error('the download is too big')); return; } if (onBytes) onBytes(n); });
      res.on('end', () => (res.complete ? ok(Buffer.concat(L)) : no(new Error('the download stopped early')))); res.on('error', no);
    }); q.setTimeout(30000, () => q.destroy(new Error('no answer'))); q.on('error', no);
  });
}
module.exports = { Updater, get, pick, newer, unzip, appFiles, putInPlace };
