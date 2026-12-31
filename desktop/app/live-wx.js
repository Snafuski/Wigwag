// Live weather for the standalone simulator: the current METARs for the airport and its neighbours, as plain text, and
// the D-ATIS broadcasts of those that have one (airport.json, weather), from the SwimReader service. Weather only: nothing about
// traffic is read. Four small requests every five minutes, and none while the page has it switched off or a vice
// session supplies the weather.
const BASE = (process.env.ASDEX_WX_URL || 'https://swim.vncrcc.org').replace(/\/+$/, '');
let AIRPORT = 'KJFK', STATIONS = ['KJFK', 'KLGA', 'KEWR', 'KFRG'], DATIS = ['KJFK', 'KLGA', 'KEWR'];
const HEADERS = { 'User-Agent': 'Wigwag-simulator/1 (weather for a personal tower simulator)', Accept: 'application/json, text/plain' };
const EVERY_MS = 5 * 60e3, MAX_AGE_MS = 3 * 3600e3;

// "METAR KJFK 270151Z 31012KT ..." or "KJFK 270151Z ...", one report a line -> { KJFK: report, ... }; old reports are left out
function parseMetars(text, now) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const raw = line.replace(/\s+/g, ' ').trim(), m = /^(?:(?:METAR|SPECI) )?([A-Z][A-Z0-9]{3}) (\d{2})(\d{2})(\d{2})Z /.exec(raw);
    if (!m || !STATIONS.includes(m[1]) || raw.length > 600) continue;
    if (!/\b(?:\d{3}|VRB)\d{2,3}(?:G\d{2,3})?KT\b/.test(raw) && !/\bA\d{4}\b/.test(raw)) continue;   // neither wind nor altimeter: not a report
    const d = new Date(now); let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), +m[2], +m[3], +m[4]);
    if (t - now > 12 * 3600e3) t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, +m[2], +m[3], +m[4]);   // a day number from the end of last month
    if (now - t > MAX_AGE_MS || t - now > 3600e3) continue;
    out[m[1]] = raw;
  }
  return out;
}

// The D-ATIS reply for one airport. Its layout is not published, so this does not depend on it: it looks through
// whatever comes back for the broadcast text itself, which always carries the code and time the same way
// ("JFK ATIS INFO Q 0251Z", "JFK ARR INFO B 1351Z"), and takes the arrival broadcast if there are two, the newest if
// there are several. Returns { letter, time, type, text } or null when no broadcast is found.
function parseDatis(body, now) {
  const texts = [];
  const walk = (v, depth) => {
    if (depth > 8 || v === null || v === undefined) return;
    if (typeof v === 'string') { if (v.length >= 12 && v.length < 6000) texts.push(v); return; }
    if (Array.isArray(v)) { for (const x of v.slice(0, 200)) walk(x, depth + 1); return; }
    if (typeof v === 'object') for (const k of Object.keys(v).slice(0, 200)) walk(v[k], depth + 1);
  };
  let j = null; try { j = JSON.parse(body); } catch (e) { }
  if (j !== null) walk(j, 0); else texts.push(String(body).slice(0, 20000));
  const found = [];
  for (const t of texts) {
    const re = /\b(?:(ARR|ARRIVAL|DEP|DEPARTURE|ATIS)\s+)?INFO(?:RMATION)?\s+([A-Z])\s+(\d{2})(\d{2})\s?Z\b/g; let m;
    while ((m = re.exec(t.toUpperCase()))) {
      const d = new Date(now); let at = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), +m[3], +m[4]);
      if (at - now > 3600e3) at -= 86400e3;                       // a time from yesterday evening
      if (now - at > 4 * 3600e3 || +m[3] > 23 || +m[4] > 59) continue;
      const type = /^ARR/.test(m[1] || '') ? 'ARR' : /^DEP/.test(m[1] || '') ? 'DEP' : 'ATIS';
      found.push({ letter: m[2], time: m[3] + m[4], type, at, text: t.replace(/\s+/g, ' ').trim().slice(0, 1500) });
    }
  }
  if (!found.length) return null;
  const rank = { ARR: 0, ATIS: 1, DEP: 2 };
  found.sort((a, b) => rank[a.type] - rank[b.type] || b.at - a.at);
  const f = found[0]; return { letter: f.letter, time: f.time, type: f.type, text: f.text };
}

class LiveWx {
  constructor(notify) { this.notify = notify; this.on = false; this.timer = null; this.metars = null; this.at = 0; this.error = ''; this.busy = false; this.atis = null; this.atisWhy = ''; }
  state() { return { metars: this.metars, at: this.at, error: this.error, atis: this.atis, atisWhy: this.atisWhy }; }
  setAirport(id, w) {      // the reports in hand are for the other airport: start again
    const ok = x => /^[A-Z][A-Z0-9]{3}$/.test(x); if (!ok(id)) return;
    STATIONS = [...new Set([id, ...(w.live || [])])].filter(ok).slice(0, 8); DATIS = (w.datis || []).filter(ok).slice(0, 6); if (id === AIRPORT) return;
    AIRPORT = id; this.metars = null; this.atis = null; this.at = 0; this.error = ''; this.atisWhy = ''; this.gen = (this.gen || 0) + 1; this.busy = false; if (this.on) { clearTimeout(this.timer); this.poll(); }
  }
  enable(on) {
    on = !!on; if (on === this.on) return this.state();
    this.on = on; clearTimeout(this.timer); this.timer = null;
    if (on) this.poll();
    return this.state();
  }
  async poll() {
    if (this.busy) return; this.busy = true; const gen = this.gen;
    try {
      const r = await fetch(`${BASE}/api/metars?ids=${STATIONS.join(',')}`, { headers: HEADERS, redirect: 'error', signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`the weather server answered ${r.status}`);
      const m = parseMetars((await r.text()).slice(0, 20000), Date.now());
      if (gen !== this.gen) return;
      if (!m[AIRPORT]) throw new Error(`the weather server sent no current report for ${AIRPORT}`);
      this.metars = m; this.at = Date.now(); this.error = '';
      // the D-ATIS codes, for the airports that broadcast one; a failure here leaves the weather as it is
      const atis = {}, why = [];
      await Promise.all(DATIS.map(async ap => {
        try {
          const q = await fetch(`${BASE}/api/datis/${ap}`, { headers: HEADERS, redirect: 'error', signal: AbortSignal.timeout(15000) });
          if (!q.ok) { why.push(`${ap}: the server answered ${q.status}`); return; }
          const a = parseDatis((await q.text()).slice(0, 200000), Date.now());
          if (a) atis[ap] = a; else why.push(`${ap}: no broadcast found in the reply`);
        } catch (e) { why.push(`${ap}: ${e && e.name === 'TimeoutError' ? 'no answer' : String(e && e.message || e).slice(0, 60)}`); }
      }));
      if (gen !== this.gen) return;
      this.atis = Object.keys(atis).length ? atis : null; this.atisWhy = atis[AIRPORT] ? '' : (why.find(w => w.startsWith(AIRPORT)) || why[0] || '');
    } catch (e) {
      if (gen !== this.gen) return;
      const c = e && e.cause && e.cause.code;
      this.error = e && e.name === 'TimeoutError' ? 'the weather server did not answer' : c === 'ENOTFOUND' || c === 'EAI_AGAIN' || c === 'ECONNREFUSED' || c === 'ENETUNREACH' ? 'the weather server could not be reached' : String(e && e.message || e).slice(0, 120);
    }
    this.busy = false;
    this.notify('live-wx', this.state());
    if (this.on) { clearTimeout(this.timer); this.timer = setTimeout(() => this.poll(), EVERY_MS); }
  }
}
module.exports = { LiveWx, parseMetars, parseDatis };
