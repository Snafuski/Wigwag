// Wigwag desktop shell: one window showing the simulator, plus a helper process that runs the speech model.
const { app, BrowserWindow, ipcMain, Menu, shell, utilityProcess, session, systemPreferences, screen } = require('electron');
const path = require('path');
const fs = require('fs');

// The program was called ASDE-X JFK before. Its settings and downloaded models stay in the folder they are in, where there is one.
app.setName('Wigwag');
{ const base = app.getPath('appData'), old = ['ASDE-X JFK', 'asdex-jfk'].map(n => path.join(base, n)).find(d => fs.existsSync(path.join(d, 'Local Storage')) || fs.existsSync(path.join(d, 'models')));
  const used = n => fs.existsSync(path.join(base, n, 'Local Storage'));      // settings stay where they were under the earlier names
  app.setPath('userData', process.env.WIGWAG_USERDATA || (used('Wigwag') ? path.join(base, 'Wigwag') : used('Rampage') ? path.join(base, 'Rampage') : old || path.join(base, 'Wigwag'))); }

const MODEL_NAME = 'kokoro-multi-lang-v1_0';
function findModel() {
  const places = [
    process.env.ASDEX_MODEL_DIR,
    path.join(process.resourcesPath || '', 'models', MODEL_NAME),
    path.join(app.getPath('userData'), 'models', MODEL_NAME),
    path.join(__dirname, 'models', MODEL_NAME),
  ].filter(Boolean);
  return places.find(p => fs.existsSync(path.join(p, 'model.onnx'))) || null;
}

// ---- unpacking a model archive (.tar.bz2), in a helper process and without any outside program (see unpack.js)
function unpack(archive, dir, only, onProgress) {
  return new Promise((resolve, reject) => {
    let p, settled = false; const end = (err, v) => { if (settled) return; settled = true; try { p && p.kill(); } catch (e) { } err ? reject(err) : resolve(v); };
    try { p = utilityProcess.fork(path.join(__dirname, 'unpack.js'), [], { serviceName: 'Wigwag unpacking' }); } catch (e) { return end(new Error('the unpacking helper did not start: ' + e.message)); }
    p.on('message', m => { if (m && m.progress !== undefined) { if (onProgress) onProgress(m.progress); } else if (m && m.ok) end(null, m.files); else end(new Error(m && m.error || 'unpacking failed')); });
    p.on('exit', code => end(new Error('the unpacking helper stopped (code ' + code + ')')));
    p.postMessage({ archive, dir, only: only || null });
  });
}
// Unpacks into a side folder and moves the result into place only when it is complete, so a model is never half there.
async function unpackModel(archive, name, only, onProgress) {
  const dir = path.join(app.getPath('userData'), 'models'), part = path.join(dir, '.' + name + '.part'), dest = path.join(dir, name);
  fs.mkdirSync(part, { recursive: true });
  await unpack(archive, part, only, onProgress);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.renameSync(path.join(part, name), dest);
  fs.rmSync(part, { recursive: true, force: true });
  return dest;
}

// ---- speech helper
const tts = { proc: null, ready: false, error: '', note: '', unpacking: false, nextId: 1, waiting: new Map() };
function startTts() {
  const modelDir = findModel();
  if (!modelDir) {
    // the Windows build keeps the voices as the archive it downloaded; they are unpacked the first time the app starts
    const packed = [path.join(process.resourcesPath || '', 'models', MODEL_NAME + '.tar.bz2'), path.join(__dirname, 'models', MODEL_NAME + '.tar.bz2')].find(f => fs.existsSync(f));
    if (!packed) { tts.error = 'Speech model not found. Run the build script again to download it.'; return; }
    if (tts.unpacking) return;
    tts.unpacking = true; tts.error = ''; tts.note = 'unpacking the voices (first start only, about a minute)';
    unpackModel(packed, MODEL_NAME, null, f => { tts.note = `unpacking the voices (first start only): ${Math.round(f * 100)}%`; })
      .then(() => { tts.unpacking = false; tts.note = ''; if (findModel()) startTts(); else tts.error = 'The voices were unpacked but the model is not there.'; })
      .catch(e => { tts.unpacking = false; tts.note = ''; tts.error = 'The voices could not be unpacked: ' + (e.message || e); });
    return;
  }
  try {
    tts.proc = utilityProcess.fork(path.join(__dirname, 'tts-worker.js'), [], { serviceName: 'Wigwag speech', stdio: 'pipe' });
  } catch (e) { tts.error = 'Speech helper did not start: ' + e.message; return; }
  tts.proc.stderr && tts.proc.stderr.on('data', d => { const s = String(d); if (!/WARNING/.test(s)) console.error('[speech]', s.trim()); });
  tts.proc.on('message', m => {
    if (m.type === 'ready') { tts.ready = true; tts.error = ''; tts.info = m; }
    else if (m.type === 'failed') { tts.ready = false; tts.error = m.error; }
    else if (m.type === 'audio' || m.type === 'error') {
      tts.now = 0; ttsNext(); const w = tts.waiting.get(m.id); if (!w) return; tts.waiting.delete(m.id);
      w(m.type === 'audio' ? { samples: m.samples, sampleRate: m.sampleRate, ms: m.ms } : { error: m.error });
    }
  });
  tts.proc.on('exit', code => {
    tts.jobs = []; tts.now = 0; tts.ready = false; if (!tts.error) tts.error = 'Speech helper stopped (code ' + code + ').';
    for (const w of tts.waiting.values()) w({ error: tts.error }); tts.waiting.clear();
  });
  tts.proc.postMessage({ type: 'init', modelDir, threads: Math.max(2, Math.min(4, require('os').cpus().length - 2)) });
}
tts.jobs = []; tts.now = 0;
function ttsNext() { if (tts.now || !tts.jobs.length || !tts.proc) return; const j = tts.jobs.shift(); tts.now = j.id; tts.proc.postMessage(j); }
// A game running beside this takes most of the processor, and Windows holds programs without a window of their own back: hearing and speaking ask for their turn first
const quick = pid => { if (process.platform === 'win32' && pid) try { require('os').setPriority(pid, require('os').constants.priority.PRIORITY_HIGH); } catch (e) { } };
setInterval(() => { if (process.platform !== 'win32') return; for (const p of [tts.proc && tts.proc.pid, stt.proc && stt.proc.pid, parakeet.pk.proc && parakeet.pk.proc.pid, process.pid, win && !win.isDestroyed() && win.webContents.getOSProcessId()]) if (p && !quick[p]) { quick[p] = 1; quick(p); } }, 3000);
ipcMain.handle('tts-status', () => ({ ready: tts.ready, error: tts.error, note: tts.note || '', info: tts.info || null }));
ipcMain.handle('tts', (ev, req) => new Promise(resolve => {
  if (!tts.ready) return resolve({ error: tts.error || 'Speech is still loading.' });
  const text = String(req && req.text || '').slice(0, 400), sid = Math.max(0, Math.min(52, (req && req.sid) | 0)), speed = Math.max(0.8, Math.min(1.25, +(req && req.speed) || 1.2));
  if (!text) return resolve({ error: 'Nothing to say.' });
  const id = tts.nextId++; tts.waiting.set(id, resolve); const job = { type: 'say', id, text, sid, speed };
  if (req.first) { let k = 0; while (k < tts.jobs.length && tts.jobs[k].first) k++; tts.jobs.splice(k, 0, { ...job, first: true }); } else tts.jobs.push(job); ttsNext();      // an answer to you is made before anything else that is waiting
}));

// ---- speech recognition, for speaking to pilots
// Where vice is installed its own model is used (parakeet.js). Elsewhere the app fetches one once, on request, from the sherpa-onnx releases on GitHub, checks it
// against its known checksum and unpacks the files it needs: NVIDIA's Parakeet, the model vice's was made from. The Whisper model that earlier versions fetched is
// still used where it is all there is: it mishears more and takes longer.
const STT_MODELS = [
  { kind: 'parakeet', name: 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8', bytes: 482423982, sha: '32138e576b4f074155bb3c51f3a7c242c741948b5fce2c6e670cfbf43ccd4775', files: ['encoder.int8.onnx', 'encoder.int8.weights', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt'] },
  { kind: 'whisper', name: 'sherpa-onnx-whisper-base.en', files: ['base.en-encoder.int8.onnx', 'base.en-decoder.int8.onnx', 'base.en-tokens.txt'] }];
const STT_GET = STT_MODELS[0], STT_URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${STT_GET.name}.tar.bz2`;
function findStt() {
  for (const M of STT_MODELS) { const places = [process.env.ASDEX_STT_DIR, path.join(process.resourcesPath || '', 'models', M.name), path.join(app.getPath('userData'), 'models', M.name)].filter(Boolean), dir = places.find(p => M.files.every(f => fs.existsSync(path.join(p, f)))); if (dir) return { dir, kind: M.kind }; }
  return null;
}
const viceData = require('./vice-data'), parakeet = require('./parakeet');   // vice's own data and recognition model, where vice is installed
const stt = { proc: null, ready: false, error: '', nextId: 1, waiting: new Map(), installing: false, progress: 0 };
function startStt() {
  const found = findStt(); if (!found || stt.proc) return; const modelDir = found.dir; stt.kind = found.kind;
  stt.error = '';
  try { stt.proc = utilityProcess.fork(path.join(__dirname, 'stt-worker.js'), [], { serviceName: 'Wigwag listening', stdio: 'pipe' }); }
  catch (e) { stt.error = 'Recognition helper did not start: ' + e.message; return; }
  stt.proc.stderr && stt.proc.stderr.on('data', d => { const s = String(d); if (/error|fail/i.test(s)) console.error('[listening]', s.trim()); });   // the engine is chatty about resampling
  const me = stt.proc; stt.proc.on('message', m => {
    if (stt.proc !== me) return; if (m.type === 'ready') { stt.ready = true; stt.error = ''; }
    else if (m.type === 'failed') { stt.ready = false; stt.error = m.error; }
    else if (m.type === 'text' || m.type === 'error') { const w = stt.waiting.get(m.id); if (!w) return; stt.waiting.delete(m.id); w(m.type === 'text' ? { text: m.text, ms: m.ms } : { error: m.error }); }
  });
  stt.proc.on('exit', code => { if (stt.proc !== me) return; stt.ready = false; stt.proc = null; if (!stt.error) stt.error = 'Recognition helper stopped (code ' + code + ').'; for (const w of stt.waiting.values()) w({ error: stt.error }); stt.waiting.clear(); });
  stt.proc.postMessage({ type: 'init', modelDir, kind: found.kind, threads: Math.max(2, Math.min(4, require('os').cpus().length - 2)) });
}
function download(url, file, onProgress, hops = 0) {
  return new Promise((resolve, reject) => {
    if (hops > 6 || !/^https:\/\//.test(url)) return reject(new Error('bad address'));
    require('https').get(url, { headers: { 'User-Agent': 'wigwag-simulator' } }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) { res.resume(); return resolve(download(new URL(res.headers.location, url).toString(), file, onProgress, hops + 1)); }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('the server answered ' + res.statusCode)); }
      const hash = require('crypto').createHash('sha256'), out = fs.createWriteStream(file); let got = 0;
      res.on('data', c => { hash.update(c); got += c.length; onProgress(got); });
      res.pipe(out); out.on('finish', () => resolve({ sha: hash.digest('hex'), bytes: got })); out.on('error', reject); res.on('error', reject);
    }).on('error', reject);
  });
}
async function installStt() {
  { const f = findStt(); if (f && f.kind === STT_GET.kind) { startStt(); return { ok: true }; } }
  if (stt.installing) return { ok: true };
  stt.installing = true; stt.progress = 0; stt.error = '';
  const dir = path.join(app.getPath('userData'), 'models'), tmp = path.join(dir, STT_GET.name + '.tar.bz2.part');
  try {
    fs.mkdirSync(dir, { recursive: true });
    const r = await download(STT_URL, tmp, got => { stt.progress = Math.min(99, Math.floor(got / STT_GET.bytes * 100)); });
    if (r.sha !== STT_GET.sha) throw new Error('the download did not match its checksum');
    try { await unpackModel(tmp, STT_GET.name, STT_GET.files.map(f => STT_GET.name + '/' + f)); } catch (e) { throw new Error('could not unpack the model: ' + (e.message || e)); }
    { const f = findStt(); if (!f || f.kind !== STT_GET.kind) throw new Error('the model files are not in the download'); }
    fs.rmSync(tmp, { force: true });
    stt.installing = false; stt.progress = 100; if (stt.proc) { const old = stt.proc; stt.proc = null; stt.ready = false; for (const w of stt.waiting.values()) w({ error: 'Changing to the new recognition model.' }); stt.waiting.clear(); old.kill(); } startStt(); return { ok: true };
  } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch (x) { } stt.installing = false; stt.error = 'The recognition model was not installed: ' + (e.message || e); return { error: stt.error }; }
}
ipcMain.handle('stt-status', () => { const pk = parakeet.pk; return { installed: !!findStt() || pk.ready, ready: stt.ready || pk.ready, error: pk.ready ? '' : stt.error, installing: stt.installing, progress: stt.progress,
  engine: pk.ready ? 'vice' : stt.ready ? stt.kind : '', viceWhy: pk.ready ? '' : pk.error || (pk.proc ? 'loading vice\'s model' : ''), viceLoadMs: pk.loadMs }; });
ipcMain.handle('stt-install', () => installStt());
ipcMain.handle('vice-data-info', () => viceData.info());
ipcMain.handle('vice-data-read', (ev, rel) => viceData.read(rel));
ipcMain.handle('stt', (ev, req) => new Promise(resolve => {
  if (parakeet.pk.ready) { const sm = req && req.samples; return parakeet.hear(sm instanceof Float32Array ? sm : Float32Array.from(sm || []), +(req.sampleRate) || 16000).then(r => { if (r.error && stt.ready) sttOwn(req, resolve); else resolve(r); }); }
  sttOwn(req, resolve);
}));
const sttOwn = (req, resolve) => {
  if (!stt.ready) return resolve({ error: stt.error || 'Recognition is still loading.' });
  const samples = req && req.samples; if (!samples || !samples.length || samples.length > 16000 * 60) return resolve({ error: 'Nothing recorded.' });
  const id = stt.nextId++; stt.waiting.set(id, resolve);
  stt.proc.postMessage({ type: 'hear', id, samples, sampleRate: +(req.sampleRate) || 16000 });
};
ipcMain.handle('mic-access', async () => {
  if (process.platform !== 'darwin') return true;
  try { return systemPreferences.getMediaAccessStatus('microphone') === 'granted' || await systemPreferences.askForMediaAccess('microphone'); } catch (e) { return false; }
});

// ---- vice link
const { ViceLink } = require('./vice-link');
const vice = new ViceLink((channel, payload) => { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); });
ipcMain.handle('vice-sessions', (ev, o) => vice.sessions(String(o && o.host || '127.0.0.1').trim(), +(o && o.port) || undefined));
ipcMain.handle('vice-connect', (ev, o) => vice.connect(o || {}));
ipcMain.handle('vice-disconnect', () => vice.disconnect());
ipcMain.handle('vice-command', (ev, o) => vice.command(o && o.callsign, o && o.commands));
ipcMain.handle('vice-goaround', (ev, o) => vice.goAround(o && o.callsign, o && o.runway));
ipcMain.handle('vice-launch', (ev, o) => vice.launch(o || {}));
ipcMain.handle('vice-status', () => vice.status);

// ---- the tower view in MSFS 2024 (Windows)
const { Msfs } = require('./msfs');
const msfs = new Msfs((channel, payload) => { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); });
const msfsHere = process.platform === 'win32' || !!process.env.WIGWAG_SIMCONNECT;
ipcMain.handle('msfs-start', (ev, folder) => (msfsHere ? msfs.start(folder) : { on: false, state: 'off', why: 'MSFS runs on Windows.' }));
ipcMain.handle('msfs-stop', () => msfs.stop());
ipcMain.handle('msfs-profile', (ev, icao) => msfs.profile(icao));
ipcMain.on('msfs-feed', (ev, list, time) => msfs.feed(list, time));
app.on('before-quit', () => { if (msfs.on) msfs.stop(); });
// the tower cab over MSFS: a see-through window laid exactly over the sim's own, and the sim's camera moved by it
let cabWin = null, cabKeep = null, cabTop = null, cabFull = false, cabNote = '';
const { Panel } = require('./panel'), toPage = m => { if (win && !win.isDestroyed()) win.webContents.send('cab-do', m); }, panel = new Panel(toPage);
if (msfsHere) app.whenReady().then(() => panel.start());
const SIMRECT = `$ErrorActionPreference='Stop';Add-Type 'using System;using System.Runtime.InteropServices;public struct R{public int l,t,r,b;}public struct P{public int x,y;}public class W{[DllImport("user32.dll")]public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);[DllImport("user32.dll")]public static extern bool GetClientRect(IntPtr h,out R r);[DllImport("user32.dll")]public static extern bool ClientToScreen(IntPtr h,ref P p);[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("shell32.dll")]public static extern int SHQueryUserNotificationState(out int s);}';[void][W]::SetThreadDpiAwarenessContext([IntPtr](-4));$p=Get-Process FlightSimulator2024 -ErrorAction SilentlyContinue|Where-Object {$_.MainWindowHandle -ne 0}|Select-Object -First 1;if($p){$h=$p.MainWindowHandle;if($env:WIGWAG_FRONT -eq '1'){[void][W]::SetForegroundWindow($h)};$r=New-Object R;$q=New-Object P;[void][W]::GetClientRect($h,[ref]$r);[void][W]::ClientToScreen($h,[ref]$q);$s=0;[void][W]::SHQueryUserNotificationState([ref]$s);if(-not [W]::IsIconic($h)){Write-Output "$($q.x) $($q.y) $($r.r) $($r.b) $s"}}`;
function simRect(front) {      // where the sim's picture is on the screen, in its own pixels
  return new Promise(ok => { if (process.platform !== 'win32') return ok(null); require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SIMRECT, 'utf16le').toString('base64')], { windowsHide: true, timeout: 15000, env: { ...process.env, WIGWAG_FRONT: front ? '1' : '' } }, (e, out) => { const m = /^(-?\d+) (-?\d+) (\d+) (\d+) (\d+)/m.exec(String(out || '')); if (!e && m) cabFull = m[5] === '3'; if (e) cabNote = 'The place of the MSFS window could not be read, so the cab covers the whole screen the mouse was on.'; ok(!e && m && +m[3] > 300 && +m[4] > 200 ? { x: +m[1], y: +m[2], width: +m[3], height: +m[4] } : null); }); });
}
async function cabPlace() {
  const w = cabWin; if (!w || w.isDestroyed()) return; const r = await simRect(false); if (w.isDestroyed()) return; const b = r ? screen.screenToDipRect(null, r) : screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds, n = w.getBounds(); if (['x', 'y', 'width', 'height'].some(k => Math.abs(n[k] - Math.round(b[k])) > 1)) w.setBounds({ x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) });
  cabUp();
}
function cabUp() { const w = cabWin; if (w && !w.isDestroyed() && w.isVisible() && !w.isMinimized()) { w.setAlwaysOnTop(true, 'screen-saver'); w.moveTop(); } }
function cabSay() {      // what the panel in the sim says when the cab cannot be seen
  const w = cabWin; if (!w || w.isDestroyed()) return ''; if (!w.isVisible()) return 'The cab is hidden: press Back to the cab.'; if (cabFull) return 'MSFS has the screen to itself, so the cab cannot show over it: press Alt and Enter in MSFS to make it a window, then maximize it.'; const b = w.getBounds(); return `Cab window ${b.width} by ${b.height} at ${b.x}, ${b.y}. ${cabNote}`.trim();
}
ipcMain.on('cab-start', () => { msfs.camera(true); cabNote = ''; cabPlace(); clearInterval(cabTop); cabTop = setInterval(cabUp, 1500); clearInterval(cabKeep); cabKeep = setInterval(() => { if (cabWin && !cabWin.isDestroyed() && cabWin.isVisible()) cabPlace(); }, 8000); });
ipcMain.on('cab-stop', () => { clearInterval(cabKeep); clearInterval(cabTop); msfs.camera(false); });
// Push to talk while MSFS has the keyboard (Windows): a helper that looks at that one key and nothing else, only while the sim is linked
const VK = c => ({ ControlRight: 0xA3, ControlLeft: 0xA2, ShiftRight: 0xA1, ShiftLeft: 0xA0, AltRight: 0xA5, AltLeft: 0xA4, Space: 0x20, CapsLock: 0x14, ScrollLock: 0x91, Pause: 0x13, Insert: 0x2D, Home: 0x24, End: 0x23, PageUp: 0x21, PageDown: 0x22, Backquote: 0xC0, Backslash: 0xDC, Tab: 0x09, NumpadAdd: 0x6B, NumpadSubtract: 0x6D, NumpadMultiply: 0x6A, NumpadDecimal: 0x6E, MetaRight: 0x5C, ContextMenu: 0x5D })[c] || (/^F(\d{1,2})$/.test(c) ? 0x6F + +c.slice(1) : /^Key[A-Z]$/.test(c) ? c.charCodeAt(3) : /^Digit\d$/.test(c) ? c.charCodeAt(5) : /^Numpad\d$/.test(c) ? 0x60 + +c.slice(6) : 0);
let ptt = null, pttCode = '';
function pttWatch(code) {
  if (code === pttCode && (ptt || !code)) return; pttCode = code; if (ptt) { const p = ptt; ptt = null; p.kill(); toPage({ k: 'ptt', v: 0 }); } const vk = code && VK(code); if (!vk || process.platform !== 'win32') return;
  const ps = `Add-Type 'using System;using System.Runtime.InteropServices;public class K{[DllImport("user32.dll")]public static extern short GetAsyncKeyState(int k);}';$w=0;$n=0;while($true){$d=if([K]::GetAsyncKeyState(${vk}) -band 0x8000){1}else{0};if($d -ne $w){$w=$d;[Console]::Out.WriteLine($d);[Console]::Out.Flush()};$n++;if($n%100 -eq 0 -and -not(Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue)){exit};Start-Sleep -Milliseconds 20}`;
  const p = ptt = require('child_process').spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  quick(p.pid); p.stdout.on('data', d => { if (ptt === p) for (const c of String(d)) if (c === '0' || c === '1') toPage({ k: 'ptt', v: +c }); }); p.on('error', () => { }); p.on('exit', () => { if (ptt === p) { ptt = null; toPage({ k: 'ptt', v: 0 }); } });
}
ipcMain.on('cab-screen', (ev, id, buf) => panel.screen(String(id), buf));
ipcMain.on('cab-ptt', (ev, code) => pttWatch(String(code || '')));
app.on('will-quit', () => { if (ptt) ptt.kill(); });
ipcMain.on('cab-camera', (ev, v) => msfs.look(v));
ipcMain.on('cab-hide', () => { if (cabWin && !cabWin.isDestroyed()) { cabWin.hide(); simRect(true); } });
ipcMain.on('cab-show', () => { if (cabWin && !cabWin.isDestroyed()) { if (cabWin.isMinimized()) cabWin.restore(); cabWin.show(); cabWin.focus(); cabUp(); cabPlace(); } });
ipcMain.on('cab-tell', (ev, s) => { const t = [s && s.err ? 'The cab could not be drawn: ' + s.err : '', s && s.cab === 'msfs' ? cabSay() : ''].filter(Boolean).join(' '); panel.tell({ ...s, airport: String(s && s.airport || '') + (t ? '. ' + t.replace(/\.$/, '') : '') }); });

// ---- live weather for the standalone simulator (METARs only)
const { LiveWx } = require('./live-wx');
const liveWx = new LiveWx((channel, payload) => { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); });
ipcMain.handle('wx-enable', (ev, on) => liveWx.enable(!!on));

// ---- the airports: the page asks for the list and for one airport as it starts, so these answer at once
const { Airports } = require('./airports');
const airports = new Airports(path.join(__dirname, 'airports'), path.join(app.getPath('userData'), 'airports'));
let current = '';
ipcMain.on('airports-list', ev => { try { ev.returnValue = airports.list(); } catch (e) { ev.returnValue = []; } });
ipcMain.on('airports-folder', ev => { ev.returnValue = airports.own; });
ipcMain.on('airport-load', (ev, id) => {
  let f = {}; try { f = airports.load(String(id)); } catch (e) { }
  const parse = k => { try { return f[k] ? JSON.parse(f[k]) : null; } catch (e) { return null; } }, info = parse('airport') || {};
  if (current && current !== id && vice.status.state === 'connected') vice.disconnect().catch(() => { });
  current = String(id); vice.setAirport(current, parse('vice'), ((info.weather || {}).live) || []); liveWx.setAirport(current, info.weather || {});
  delete f.vice; ev.returnValue = f;
});
ipcMain.handle('airports-open', () => airports.openOwn(shell));

// ---- several controllers in one simulation: this copy hosts, or signs on to the one that does
const { Discord } = require('./discord'), discord = new Discord();      // Rich Presence, off until an application ID is given
ipcMain.handle('discord-set', (ev, id) => discord.set(id));
ipcMain.handle('discord-status', () => discord.status());
ipcMain.on('discord-show', (ev, a) => { if (a && typeof a === 'object') discord.show({ details: a.details, state: a.state, party: Array.isArray(a.party) ? a.party.map(Number) : null }); });
app.on('before-quit', () => discord.stop());
const { Mp } = require('./mp');
const mp = new Mp((k, m) => { if (win) win.webContents.send('mp-in', m); });
ipcMain.handle('mp-status', () => mp.status());
ipcMain.handle('mp-host', (e, o) => mp.host(o));
ipcMain.handle('mp-stop', () => mp.stop());
ipcMain.handle('mp-join', (e, o) => mp.join(o || {}));
ipcMain.handle('mp-leave', () => mp.leave());
ipcMain.on('mp-send', (e, id, m) => mp.send(id, m));
ipcMain.on('mp-tell', (e, m) => mp.tell(m));
ipcMain.on('mp-kick', (e, id, why) => mp.kick(id, why));

// ---- what was ticked in the installer, and new versions
const choices = require('./choices');
ipcMain.on('choices', ev => { ev.returnValue = choices.read(); });
ipcMain.on('choices-save', (ev, c) => { if (c && typeof c === 'object') choices.save(c); });
ipcMain.handle('msfs-folder', async () => { const r = await require('electron').dialog.showOpenDialog(win, { title: 'The FSLTL folder, or the Community folder it is in', properties: ['openDirectory'] }); return r.canceled ? '' : r.filePaths[0] || ''; });
const { Updater, get: updGet } = require('./updater');
const updater = new Updater({ platform: (process.env.WIGWAG_UPDATES && process.env.WIGWAG_PLATFORM) || process.platform, app, dir: __dirname, get: updGet, emit: s => { if (win && !win.isDestroyed()) win.webContents.send('update', s); },
  before: async () => { parakeet.stop(); for (const p of [tts.proc, stt.proc]) try { p && p.kill(); } catch (e) { } await new Promise(z => setTimeout(z, 600)); } });      // the helpers let go of their files
ipcMain.handle('update-status', () => updater.status());
ipcMain.handle('update-check', () => updater.check());
ipcMain.handle('update-install', () => updater.install());
ipcMain.handle('update-page', () => shell.openExternal(updater.status().found ? updater.status().found.page : updater.status().page));

// ---- window
let win = null;
function createWindow() {
  win = new BrowserWindow({
    width: 1500, height: 980, minWidth: 900, minHeight: 600, backgroundColor: '#000000', title: 'Wigwag',
    ...(process.platform !== 'darwin' && fs.existsSync(path.join(__dirname, 'asdex.png')) ? { icon: path.join(__dirname, 'asdex.png') } : {}),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  win.loadFile(path.join(__dirname, 'web', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url, frameName, features }) => {
    if (url === 'about:blank' && frameName === 'wigwag-cabsim') return { action: 'allow', overrideBrowserWindowOptions: { ...screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds, title: 'Wigwag tower cab', transparent: true, frame: false, backgroundColor: '#00000000', hasShadow: false, resizable: false, alwaysOnTop: true, skipTaskbar: false, webPreferences: { backgroundThrottling: false } } };
    if (url === 'about:blank' && /^wigwag-/.test(frameName)) {      // Messages, the radar and so on, in a window of their own
      const f = k => { const m = new RegExp('(?:^|,)' + k + '=(-?\\d+)').exec(features); return m ? +m[1] : undefined; }, b = { x: f('left'), y: f('top'), width: f('width') || 600, height: f('height') || 400 };
      const seen = b.x !== undefined && screen.getAllDisplays().some(({ workArea: a }) => b.x + b.width > a.x + 60 && b.x < a.x + a.width - 60 && b.y >= a.y - 10 && b.y < a.y + a.height - 40); if (!seen) { delete b.x; delete b.y; }      // the screen it was on is not there now
      return { action: 'allow', overrideBrowserWindowOptions: { ...b, useContentSize: true, minWidth: 280, minHeight: 140, backgroundColor: '#0f1012', autoHideMenuBar: true, show: true, ...(process.platform !== 'darwin' && fs.existsSync(path.join(__dirname, 'asdex.png')) ? { icon: path.join(__dirname, 'asdex.png') } : {}) } };
    }
    if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' };
  });
  win.webContents.on('did-create-window', (w, d) => { if (d.frameName !== 'wigwag-cabsim') return; cabWin = w; w.setAlwaysOnTop(true, 'screen-saver'); w.showInactive(); w.moveTop(); w.on('closed', () => { if (cabWin === w) cabWin = null; clearInterval(cabKeep); clearInterval(cabTop); msfs.camera(false); }); });
  win.webContents.on('did-start-loading', () => { mp.stop(); mp.leave(); });      // a page starting afresh is nobody's host or guest
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) e.preventDefault(); });
  win.on('closed', () => { win = null; for (const w of BrowserWindow.getAllWindows()) w.destroy(); });
}
function buildMenu() {
  const isMac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [isMac ? { role: 'close' } : { role: 'quit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'toggleDevTools' }] },
    { role: 'windowMenu' },
  ]));
}
// one Wigwag at a time: a second copy would put its own pilots on the air over the first one's
const first = !!process.env.ASDEX_SELFTEST || !!process.env.ASDEX_LINKTEST || app.requestSingleInstanceLock(); if (!first) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  if (!first) return;
  // the page may use the microphone (push to talk) and nothing else
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'media'));
  session.defaultSession.setPermissionCheckHandler((wc, permission) => permission === 'media');
  buildMenu(); startTts(); startStt(); createWindow();
  // the icon wigwags while the program is open (not where the system asks for less motion)
  try {
    const calm = systemPreferences.getAnimationSettings && systemPreferences.getAnimationSettings().prefersReducedMotion, { nativeImage } = require('electron');
    const show = process.platform === 'darwin' && app.dock ? img => app.dock.setIcon(img) : process.platform === 'win32' ? img => { if (win) win.setIcon(img); } : null;
    if (show && !calm) app.once('before-quit', require('./dock-icon')(show, nativeImage));
  } catch (e) { }
  try { parakeet.start(viceData.info().model); } catch (e) { parakeet.pk.error = String(e && e.message || e); }   // vice's model when vice is installed here; the other stays as the fallback
  if (process.env.ASDEX_SELFTEST) require('./selftest')(app, () => win);
  if (process.env.ASDEX_LINKTEST) { try { require(process.env.ASDEX_LINKTEST)(app, () => win); } catch (e) { console.error(e); } }
  app.on('activate', () => { if (!win) createWindow(); });
});
app.on('window-all-closed', () => app.quit());
let quitting = false;
app.on('before-quit', () => parakeet.stop());
app.on('before-quit', e => {
  try { tts.proc && tts.proc.kill(); } catch (err) { }
  if (quitting || vice.status.state !== 'connected') return;
  // sign off from vice first (this also hands departures back to it), but never hold the quit for long
  e.preventDefault(); quitting = true;
  Promise.race([vice.disconnect().catch(() => { }), new Promise(z => setTimeout(z, 3500))]).then(() => app.quit());
});
