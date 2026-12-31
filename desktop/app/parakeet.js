// Speech recognition with vice's own model: the Parakeet model file of a vice install, run by the asdex-parakeet helper
// (built from the Parakeet code in vice's whisper.cpp fork). The helper stays running with the model loaded; one recording at a time.
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const pk = { proc: null, ready: false, error: '', model: '', loadMs: 0, system: '', queue: [], busy: null, buf: '', tried: false };
function helperPath() { return path.join(__dirname, 'bin', `asdex-parakeet-${process.platform}-${process.arch}` + (process.platform === 'win32' ? '.exe' : '')); }
function fail(why) { pk.ready = false; pk.error = why; const w = pk.busy; pk.busy = null; if (w) w.resolve({ error: why }); for (const q of pk.queue.splice(0)) q.resolve({ error: why }); }
function start(model) {
  if (pk.proc || pk.tried) return; pk.tried = true; pk.model = model || '';
  const bin = process.env.ASDEX_PARAKEET || helperPath();
  if (!model) { pk.error = 'vice\'s recognition model was not found on this computer (it is in vice\'s resources folder once vice has downloaded it)'; return; }
  if (!fs.existsSync(bin)) { pk.error = 'no recognition helper for this kind of computer (' + process.platform + ' ' + process.arch + ')'; return; }
  try { if (process.platform !== 'win32') fs.chmodSync(bin, 0o755); } catch (e) { }
  const n = os.cpus().length, threads = Math.max(2, n <= 4 ? n - 1 : Math.min(6, Math.round(n / 2)));      // never all of them: with one of its threads kept waiting by another program, the rest wait too, and one second becomes nine
  try { pk.proc = spawn(bin, [model, String(threads)], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }); }
  catch (e) { pk.error = 'the recognition helper did not start: ' + e.message; return; }
  pk.proc.on('error', e => { pk.proc = null; fail('the recognition helper did not start: ' + e.message); });
  pk.proc.on('exit', code => { pk.proc = null; fail(pk.error || 'the recognition helper stopped (code ' + code + ')'); });
  pk.proc.stdin.on('error', () => { });
  pk.proc.stdout.on('data', d => {
    pk.buf += d.toString('utf8'); let i;
    while ((i = pk.buf.indexOf('\n')) >= 0) {
      const line = pk.buf.slice(0, i); pk.buf = pk.buf.slice(i + 1); let m; try { m = JSON.parse(line); } catch (e) { continue; }
      if ('ready' in m) { if (m.ready) { pk.ready = true; pk.error = ''; pk.loadMs = m.loadMs; pk.system = m.system || ''; pump(); } else { pk.error = 'vice\'s model did not load: ' + (m.error || ''); } continue; }
      const w = pk.busy; pk.busy = null; if (w) w.resolve(m.ok ? { text: String(m.text || '').trim(), ms: m.ms, engine: 'vice' } : { error: m.error || 'recognition failed' }); pump();
    }
  });
}
function pump() {
  if (!pk.ready || pk.busy || !pk.queue.length || !pk.proc) return;
  const q = pk.busy = pk.queue.shift(), f = q.samples instanceof Float32Array ? q.samples : Float32Array.from(q.samples);
  const head = Buffer.alloc(8); head.write('PCM1', 0, 'latin1'); head.writeUInt32LE(f.length, 4);
  pk.proc.stdin.write(head); pk.proc.stdin.write(Buffer.from(f.buffer, f.byteOffset, f.byteLength));
}
function resample(samples, rate) {   // the model takes 16 kHz
  if (rate === 16000) return samples;
  const n = Math.floor(samples.length * 16000 / rate), out = new Float32Array(n), k = rate / 16000;
  for (let i = 0; i < n; i++) { const x = i * k, a = Math.floor(x), b = Math.min(samples.length - 1, a + 1); out[i] = samples[a] + (samples[b] - samples[a]) * (x - a); }
  return out;
}
function hear(samples, rate) { return new Promise(resolve => { if (!pk.ready) return resolve({ error: pk.error || 'still loading' }); pk.queue.push({ samples: resample(samples, rate || 16000), resolve }); pump(); }); }
function stop() { if (pk.proc) { try { pk.proc.stdin.end(); pk.proc.kill(); } catch (e) { } } }
module.exports = { pk, start, hear, stop, helperPath };
