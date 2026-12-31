// Optional check, run with ASDEX_SELFTEST=1: loads the sim, waits for speech, has a few pilots talk, prints a report.
const fs = require('fs');
const path = require('path');
module.exports = function selftest(app, getWin) {
  const out = process.env.ASDEX_SELFTEST_OUT || path.join(app.getPath('userData'), 'selftest');
  const report = { started: new Date().toISOString(), platform: process.platform + ' ' + process.arch, electron: process.versions.electron };
  const finish = code => { try { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1)); } catch (e) { } console.log('SELFTEST ' + JSON.stringify(report)); app.exit(code); };
  setTimeout(() => { report.error = 'timed out'; finish(2); }, 300000);
  const run = async () => {
    const win = getWin(); if (!win) return setTimeout(run, 300);
    const wc = win.webContents;
    const errs = []; wc.on('console-message', (e) => { const m = e && e.message !== undefined ? e : null; if (m && (m.level === 'error' || m.level === 3)) errs.push(String(m.message).slice(0, 300)); });
    if (wc.isLoading()) await new Promise(r => wc.once('did-finish-load', r));
    report.page = await wc.executeJavaScript(`(async () => {
      const s = window.__sim, r = { native: !!window.asdexNative, voiceBox: getComputedStyle(document.getElementById('voice')).display };
      for (let i = 0; i < 360 && !s.VOICE.ok && (s.VOICE.why === 'starting' || /unpacking/.test(s.VOICE.why)); i++) await new Promise(z => setTimeout(z, 500));
      r.voiceOk = s.VOICE.ok; r.why = s.VOICE.why; r.button = (document.getElementById('voicebtn') || {}).textContent;
      r.status = await window.asdexNative.ttsStatus();
      if (!s.VOICE.ok) return r;
      const t0 = performance.now(), one = await window.asdexNative.tts(s.sayText('Kennedy Tower, DAL423 heavy, 7 mile final runway 31R.'), 12, 1.2);
      const smp = one.samples ? new Float32Array(one.samples) : null; let pk = 0; if (smp) for (const v of smp) pk = Math.max(pk, Math.abs(v));
      r.direct = { error: one.error || null, ms: Math.round(performance.now() - t0), genMs: one.ms, seconds: smp ? +(smp.length / one.sampleRate).toFixed(2) : 0, peak: +pk.toFixed(3), type: one.samples && one.samples.constructor.name };
      // through the sim: real transmissions, queued and played
      s.S.paused = false; s.S.cfg.arrPerHr = 0; s.S.cfg.depPerHr = 0;
      const said = [];
      for (const [cs, txt] of [['BAW1009', 'Kennedy Ground, BAW1009 heavy, gate 25B, ready to push.'], ['AFR824', '31L, ALPHA, JULIET, AFR824.'], ['JBU1900', 'JBU1900, holding short runway 4L/22R.']]) { s.S.radio.push({ t: s.S.t, from: cs, text: txt }); said.push(s.sayText(txt)); }
      r.voices = ['BAW1009', 'AFR824', 'JBU1900'].map(c => s.voiceFor(c));
      const before = s.VOICE.spoken, tq = performance.now();
      // call the same path radio() uses
      for (const [cs, txt] of [['BAW1009', 'Kennedy Ground, BAW1009 heavy, gate 25B, ready to push.'], ['AFR824', '31L, ALPHA, JULIET, AFR824.'], ['JBU1900', 'JBU1900, holding short runway 4L/22R.']]) s.speakTest(cs, txt);
      for (let i = 0; i < 200 && s.VOICE.spoken - before < 3; i++) await new Promise(z => setTimeout(z, 300));
      r.queue = { spoken: s.VOICE.spoken - before, ms: Math.round(performance.now() - tq), ctx: s.VOICE.ctx && s.VOICE.ctx.state, why: s.VOICE.why, said };
      return r;
    })()`).catch(e => ({ error: String(e) }));
    report.consoleErrors = errs;
    try { const img = await win.capturePage(); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'window.png'), img.toPNG()); report.screenshot = path.join(out, 'window.png'); } catch (e) { report.screenshotError = String(e); }
    const p = report.page || {};
    finish(p.voiceOk && p.direct && !p.direct.error && p.direct.peak > 0.05 && p.queue && p.queue.spoken === 3 ? 0 : 1);
  };
  run();
};
