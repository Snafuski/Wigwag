// Runs the Kokoro speech model (through sherpa-onnx) off the main process, one transmission at a time.
const path = require('path');
// Windows finds the speech engine's DLLs through PATH
if (process.platform === 'win32') { const d = path.join(__dirname, 'node_modules', 'sherpa-onnx-win-' + process.arch); process.env.PATH = d + path.delimiter + (process.env.PATH || ''); }
let tts = null, busy = Promise.resolve();
process.parentPort.on('message', e => {
  const m = e.data;
  if (m.type === 'init') {
    try {
      const sherpa = require('sherpa-onnx-node');
      const M = m.modelDir, t0 = Date.now();
      tts = new sherpa.OfflineTts({
        model: { kokoro: { model: path.join(M, 'model.onnx'), voices: path.join(M, 'voices.bin'), tokens: path.join(M, 'tokens.txt'), dataDir: path.join(M, 'espeak-ng-data'),
          lexicon: path.join(M, 'lexicon-us-en.txt') + ',' + path.join(M, 'lexicon-zh.txt') }, numThreads: m.threads || 2, provider: 'cpu', debug: false },
        maxNumSentences: 1,
      });
      process.parentPort.postMessage({ type: 'ready', speakers: tts.numSpeakers, sampleRate: tts.sampleRate, loadMs: Date.now() - t0 });
    } catch (err) { process.parentPort.postMessage({ type: 'failed', error: 'Speech model did not load: ' + (err && err.message || err) }); }
  } else if (m.type === 'say') {
    busy = busy.then(async () => {
      try {
        // the plain call, with the audio copied into ordinary memory: Electron refuses buffers owned by native code
        const t0 = Date.now(), a = tts.generate({ text: m.text, sid: m.sid, speed: m.speed, enableExternalBuffer: false });
        const samples = new Float32Array(a.samples);
        process.parentPort.postMessage({ type: 'audio', id: m.id, samples, sampleRate: a.sampleRate, ms: Date.now() - t0 });
      } catch (err) { process.parentPort.postMessage({ type: 'error', id: m.id, error: String(err && err.message || err) }); }
    });
  }
});
