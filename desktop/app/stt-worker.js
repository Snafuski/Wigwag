// Turns a push to talk recording into text with a Parakeet or a Whisper model (through sherpa-onnx), off the main process.
const path = require('path');
// Windows finds the speech engine's DLLs through PATH
if (process.platform === 'win32') { const d = path.join(__dirname, 'node_modules', 'sherpa-onnx-win-' + process.arch); process.env.PATH = d + path.delimiter + (process.env.PATH || ''); }
let rec = null, sherpa = null;
process.parentPort.on('message', e => {
  const m = e.data;
  if (m.type === 'init') {
    try {
      sherpa = require('sherpa-onnx-node');
      const M = m.modelDir, t0 = Date.now();
      rec = new sherpa.OfflineRecognizer({
        featConfig: { sampleRate: 16000, featureDim: 80 },
        modelConfig: m.kind === 'parakeet' ? { transducer: { encoder: path.join(M, 'encoder.int8.onnx'), decoder: path.join(M, 'decoder.int8.onnx'), joiner: path.join(M, 'joiner.int8.onnx') }, tokens: path.join(M, 'tokens.txt'), modelType: 'nemo_transducer', numThreads: m.threads || 2, provider: 'cpu', debug: false } : { whisper: { encoder: path.join(M, 'base.en-encoder.int8.onnx'), decoder: path.join(M, 'base.en-decoder.int8.onnx'), language: 'en', task: 'transcribe', tailPaddings: -1 },
          tokens: path.join(M, 'base.en-tokens.txt'), numThreads: m.threads || 2, provider: 'cpu', debug: false },
      });
      { const s = rec.createStream(); s.acceptWaveform({ samples: new Float32Array(16000), sampleRate: 16000 }); rec.decode(s); }      // run once: the first run is slow
      process.parentPort.postMessage({ type: 'ready', loadMs: Date.now() - t0 });
    } catch (err) { process.parentPort.postMessage({ type: 'failed', error: 'Recognition model did not load: ' + (err && err.message || err) }); }
  } else if (m.type === 'hear') {
    try {
      const t0 = Date.now(), s = rec.createStream();
      s.acceptWaveform({ samples: new Float32Array(m.samples), sampleRate: m.sampleRate || 16000 });
      rec.decode(s);
      process.parentPort.postMessage({ type: 'text', id: m.id, text: String(rec.getResult(s).text || '').trim(), ms: Date.now() - t0 });
    } catch (err) { process.parentPort.postMessage({ type: 'error', id: m.id, error: String(err && err.message || err) }); }
  }
});
