/* Wigwag: a ground and tower simulator with an ASDE-X style display. Everything about one airport is in its own folder of files
   (airports/<ICAO>, see airports/README.txt); nothing in here belongs to a single airport. Coordinates are feet: x east, y north, from the airport reference point. */
(() => {
'use strict';
// ---------------------------------------------------------------- windows of their own
// A window can be taken out of the main one (to a second screen) and put back. It stays part of this page: the same elements, moved into the
// other window, so what looks elements up looks there too, and the page's own mouse and key handlers are given to it.
const POP = new Map(), HUB = [];      // id -> { win, el }
{ const byId = document.getElementById.bind(document), qa = document.querySelectorAll.bind(document), q1 = document.querySelector.bind(document), act = Object.getOwnPropertyDescriptor(Document.prototype, 'activeElement');
  const docs = () => [...POP.values()].map(p => p.win.document).filter(Boolean);
  document.getElementById = id => { let e = byId(id); if (!e) for (const d of docs()) if ((e = d.getElementById(id))) break; return e; };
  document.querySelectorAll = x => (POP.size ? [...qa(x), ...docs().flatMap(d => [...d.querySelectorAll(x)])] : qa(x));
  document.querySelector = x => { let e = q1(x); if (!e) for (const d of docs()) if ((e = d.querySelector(x))) break; return e; };
  Object.defineProperty(document, 'activeElement', { configurable: true, get() { for (const d of docs()) if (d.hasFocus()) return act.get.call(d); return act.get.call(document); } });
  for (const T of [document, window]) { const add = T.addEventListener.bind(T); T.addEventListener = (type, fn, o) => { if (/^(mouse|key|click|input|change|blur)/.test(type)) HUB.push([T === window, type, fn, o]); add(type, fn, o); }; } }

// ---------------------------------------------------------------- the airport
// Where the airports come from: in the desktop app from its airports folder and your own (asdexNative.airports), on the web page from
// the copies inside the page. The one picked last is used; if its files cannot be read, the first one that can.
// A file in your own folder holds only what you want different. It is laid over the app's file of the same name, name by name.
const AIRPORTS = (() => {
  const shell = window.asdexNative && window.asdexNative.airports, page = JSON.parse(document.getElementById('airport-data').textContent.trim() || '{}');
  const list = shell ? shell.list() : Object.keys(page).map(id => ({ id, name: page[id].airport.name }));
  return { list, raw: id => (shell ? shell.load(id) : page[id]), where: shell ? shell.folder() : '', open: shell ? shell.open : null, error: '', notes: [], mine: [] };
})();
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x), lineAt = (text, i) => text.slice(0, i).split('\n').length;
// JSON as people write it: // and /* */ comments and a comma too many are fine. Everything keeps its place, so the line numbers hold.
function plainJson(text) {
  let out = '', i = 0; const blank = x => x.replace(/[^\n]/g, ' ');
  while (i < text.length) { const c = text[i];
    if (c === '"') { let j = i + 1; while (j < text.length && text[j] !== '"' && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1; out += text.slice(i, j + 1); i = j + 1; }
    else if (c === '/' && text[i + 1] === '/') { let j = text.indexOf('\n', i); if (j < 0) j = text.length; out += blank(text.slice(i, j)); i = j; }
    else if (c === '/' && text[i + 1] === '*') { let j = text.indexOf('*/', i); j = j < 0 ? text.length : j + 2; out += blank(text.slice(i, j)); i = j; }
    else if (c === ',') { let j = i + 1; for (;;) { while (/\s/.test(text[j] || '')) j++; if (text[j] === '/' && text[j + 1] === '/') { j = text.indexOf('\n', j); if (j < 0) j = text.length; } else if (text[j] === '/' && text[j + 1] === '*') { j = text.indexOf('*/', j); j = j < 0 ? text.length : j + 2; } else break; } out += text[j] === '}' || text[j] === ']' ? ' ' : ','; i++; }
    else { out += c; i++; } }
  return out.replace(/^\uFEFF/, ' ');
}
function readJson(name, text) {
  const t = plainJson(text);
  try { return JSON.parse(t); } catch (e) {
    const m = /position (\d+)/.exec(e.message), at = m ? +m[1] : t.trimEnd().length, bad = (t[at] || ''), said = /double-quoted property/.test(e.message) ? 'a name needs double quotes around it' : /after property name|':'/.test(e.message) ? 'a colon is missing after a name' : /end of JSON/.test(e.message) || at >= t.trimEnd().length ? 'the file ends early: a closing bracket is missing' : bad === '"' || bad === '{' || bad === '[' ? 'a comma is missing, here or at the end of the line above' : /control character|string literal/.test(e.message) ? 'a closing quote is missing' : `${bad ? `"${bad}"` : 'something'} is not expected here`;
    throw new Error(`${name}.json, line ${lineAt(t, at)}: ${said}`); }
}
// your changes over the app's: names are added or changed, null takes one out, lists are replaced whole
const WHOLE = new Set(['aircraft', 'size', 'landingsByHour', 'takeoffsByHour']);
function layOver(a, b) {
  if (!isObj(a) || !isObj(b)) return b; const o = { ...a };
  if (b.busyHours !== undefined) { delete o.landingsByHour; delete o.takeoffsByHour; } else if (b.landingsByHour || b.takeoffsByHour) delete o.busyHours;
  for (const k of Object.keys(b)) if (b[k] === null) delete o[k]; else o[k] = k in o && !WHOLE.has(k) ? layOver(o[k], b[k]) : b[k];
  return o;
}
const FILE_KEYS = { airport: 'format icao iata name radio departure timeZone reference tower elevation magVar positions runways taxi terminals defaultTerminal overflowTerminals cargoRamp vehicles weather vice radar text',
  traffic: 'format airlines gates terminalGuide terminalRules flightNumbers flights generalAviation freighters tows fliesFor rolloutExits destinations distances', departures: '', gates: '',
  airline: 'name terminal movementsPerDay aircraft busyHours landingsByHour takeoffsByHour cargo', gate: 'name nose maxWingspan pushFaces leaveBy hardStand blocks size airlines closed' };
const nearest = (x, L) => { const d = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } return p[b.length]; }, u = String(x).toLowerCase(), c = L.map(k => [d(u, String(k).toLowerCase()), k]).sort((p, q) => p[0] - q[0])[0]; return c && c[0] <= Math.max(1, Math.floor(u.length / 3)) ? c[1] : null; };
const meant = (x, L) => { const n = nearest(x, L); return n ? ` (did you mean ${n}?)` : ''; };
const remark = k => /^(_|\/\/|#)|^(note|notes|comment|comments)$/i.test(k);
// one airport's files, read, laid over each other and checked: { files, notes (what was wrong, in words), mine (your files that are in use) }
function airportRead(id, raw) {
  const notes = [], texts = {}, own = {}, F = {}, note = x => { if (notes.length < 30 && !notes.includes(x)) notes.push(x); };
  for (const k of Object.keys(raw || {})) if (!k.startsWith('own/')) F[k] = typeof raw[k] === 'string' ? readJson(k, (texts[k] = raw[k])) : raw[k];
  for (const k of Object.keys(raw || {})) if (k.startsWith('own/')) { const f = k.slice(4); try { own[f] = readJson(f, (texts['own/' + f] = raw[k])); if (!isObj(own[f])) throw new Error(`${f}.json: the file has to begin with { and end with }`); } catch (e) { delete own[f]; note(e.message + '. Your file is not used'); } }
  // where a name stands: your file first, then the app's
  const at = (f, key, mine) => { for (const n of mine === false ? [f] : ['own/' + f, f]) { const t = texts[n]; if (!t) continue; const m = new RegExp(`"${String(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\s*:`).exec(plainJson(t)); if (m) return `${f}.json, line ${lineAt(t, m.index)}: `; } return `${f}.json: `; };
  for (const f of ['airport', 'traffic']) for (const k of Object.keys(own[f] || {})) { const L = FILE_KEYS[f].split(' '); if (!L.includes(k) && !remark(k)) { note(`${at(f, k)}"${k}" is not one of its names${meant(k, L)}`); delete own[f][k]; } }
  const base = {}; for (const k of Object.keys(F)) base[k] = F[k];
  for (const k of Object.keys(own)) F[k] = !F[k] || (k === 'map' && own.map.graph) || k === 'radar' ? own[k] : layOver(F[k], own[k]);
  airportCheck(id, F, base, own, note, at);
  return { files: F, notes, mine: Object.keys(own) };
}
const numIn = (x, a, b) => typeof x === 'number' && isFinite(x) && x >= a && x <= b;
const hoursOf = x => { const m = /^(\d{1,2}):?(\d{2})?\s*(?:-|to)\s*(\d{1,2}):?(\d{2})?$/.exec(String(x).trim()); if (!m || +m[1] > 24 || +m[3] > 24) return null; const a = +m[1] % 24, b = +m[3] % 24, h = []; for (let k = a, n = 0; n < 24 && (n === 0 || k !== b); k = (k + 1) % 24, n++) h.push(k); return h; };
function airportCheck(id, F, base, own, note, at) {      // what an airport cannot do without stops it; a mistake in one airline or gate only leaves that one as it was
  const need = (o, f, ks) => { for (const k of ks) if (o[k] === undefined) throw new Error(`${f}.json has no "${k}"`); };
  for (const f of ['airport', 'map', 'traffic']) if (!F[f]) throw new Error(`${f}.json is missing`);
  need(F.map, 'map', ['runways', 'graph', 'terminals', 'gates', 'cta', 'pavement']); need(F.traffic, 'traffic', ['airlines']);
  const ends = F.map.runways.flatMap(x => x.ids), names = [...new Set(F.map.graph.edges.map(e => e[2]).filter(Boolean))];
  const checkAirport = A => {
    need(A, 'airport', ['icao', 'iata', 'name', 'radio', 'timeZone', 'reference', 'magVar', 'positions', 'runways', 'terminals', 'defaultTerminal']);
    if (A.icao !== id.split('-')[0]) throw new Error(`${at('airport', 'icao')}it is for ${A.icao}, in the folder ${id}`);
    const R = A.runways; if (!R.start || !Array.isArray(R.start.land) || !Array.isArray(R.start.depart)) throw new Error(`${at('airport', 'start')}runways.start needs "land" and "depart"`);
    for (const [w, k] of [[[...R.start.land, ...R.start.depart], 'start'], [(R.configs || []).flat(2), 'configs']]) for (const x of w) if (!ends.includes(x)) throw new Error(`${at('airport', k)}there is no runway ${x} on the map${meant(x, ends)}`);
    for (const p of A.positions) { if (p.freq !== undefined && !(+p.freq >= 118 && +p.freq < 137)) throw new Error(`${at('airport', 'positions')}${p.name || p.id}: ${p.freq} is not a tower frequency`); for (const r of p.runways || []) if (!String(r).split('/').every(x => ends.includes(x))) throw new Error(`${at('airport', 'positions')}${p.name}: there is no runway ${r}`); }
    for (const t of F.map.terminals) if (!A.terminals[t.name]) throw new Error(`${at('airport', 'terminals')}it does not describe ${t.name}, which is on the map`);
    if (!A.terminals[A.defaultTerminal]) throw new Error(`${at('airport', 'defaultTerminal')}there is no ${A.defaultTerminal}${meant(A.defaultTerminal, Object.keys(A.terminals))}`);
    try { new Intl.DateTimeFormat('en-US', { timeZone: A.timeZone }); } catch (e) { throw new Error(`${at('airport', 'timeZone')}"${A.timeZone}" is not a time zone, such as America/New_York`); } };
  try { checkAirport(F.airport); } catch (e) { if (!own.airport || !base.airport) throw e; checkAirport(base.airport); F.airport = base.airport; note(e.message + '. Your airport.json is not used'); delete own.airport; }
  const T = Object.keys(F.airport.terminals), term = x => T.includes(x);
  // ---- gates.json: what each gate takes and who uses it, over the gates on the map
  const G = F.map.gates, byId = new Map(G.map(g => [g.id, g])), gids = [...byId.keys()], use = {}, SIZE = { regional: 'r', narrow: 'n', wide: 'w', super: 's' }, gk = FILE_KEYS.gate.split(' ');
  const gateWrong = (g, e) => { if (!isObj(e)) return 'needs { } around what it says'; for (const k of Object.keys(e)) if (!gk.includes(k) && !remark(k)) return `"${k}" is not one of a gate's names${meant(k, gk)}`;
    for (const k of ['nose', 'pushFaces']) if (e[k] !== undefined && !numIn(e[k], 0, 360)) return `"${k}" is a heading from 0 to 360`; if (e.maxWingspan !== undefined && !numIn(e.maxWingspan, 30, 300)) return '"maxWingspan" is in feet, 30 to 300';
    if (e.leaveBy !== undefined && !names.includes(e.leaveBy)) return `there is no taxiway ${e.leaveBy}${meant(e.leaveBy, names)}`; for (const b of e.blocks || []) if (!byId.has(b)) return `it blocks ${b}, which is not on the map${meant(b, gids)}`;
    for (const k of Object.keys(e.size || {})) if (!SIZE[k]) return `"${k}" is not a size: regional, narrow, wide or super`; for (const [a, w] of Object.entries(e.airlines || {})) { if (!/^[A-Z]{3}$/.test(a)) return `"${a}" is not an airline's three letter code`; if (!numIn(w, 0, 1e6)) return `${a}: how often is a number, such as 5`; } return ''; };
  for (const [k, e0] of Object.entries(F.gates || {})) { if (remark(k) || k === 'format') continue; const g = byId.get(k), touched = own.gates && own.gates[k]; let e = e0, w;
    if (!g) { note(`${at('gates', k)}there is no gate ${k} on the map${meant(k, gids)}`); continue; }
    if ((w = gateWrong(g, e))) { note(`${at('gates', k)}${k}: ${w}`); e = touched && base.gates && base.gates[k]; if (!e || gateWrong(g, e)) continue; }
    if (e.closed) { g.shutGate = true; continue; }
    if (e.name !== undefined) g.name = String(e.name); if (e.nose !== undefined) g.hdg = e.nose; if (e.maxWingspan !== undefined) g.max = e.maxWingspan; if (e.leaveBy !== undefined) g.exitVia = e.leaveBy;
    if (base.gates && base.gates[k] === e || !g.blocks) g.blocks = e.blocks || []; else if (e.blocks) g.blocks = e.blocks; if (e.hardStand !== undefined) g.remote = !!e.hardStand; else if (g.remote === undefined) g.remote = false;
    if (e.size) g.mix = Object.fromEntries(Object.entries(e.size).map(([s, v]) => [SIZE[s], v])); if (e.pushFaces !== undefined) g.pushHdg = e.pushFaces;
    if (touched && e === e0 && touched.pushFaces !== undefined) { g.hdgSet = !!g.startup; delete g.pushReal; delete g.startupHeavy; }      // yours: the push ends facing that way, whatever the tracks say
    for (const [a, v] of Object.entries(e.airlines || {})) if (v) (use[a] = use[a] || {})[k] = v; }
  for (const g of G) if (!g.blocks) g.blocks = [];
  for (const t of F.map.terminals) { const L = G.filter(g => g.term === t.name && !g.remote), shut = L.filter(g => g.shutGate);      // closed to the last gate: that is a closed terminal
    if (shut.length && shut.length === L.length) { note(`${at('gates', shut[0].id)}every gate of ${t.name} is closed. To close a terminal, give it "closed" in airport.json. They are kept open`); for (const g of L) delete g.shutGate; } }
  if (G.some(g => g.shutGate)) { F.map.gates = G.filter(g => !g.shutGate); { const off = new Set(G.filter(g => g.shutGate).map(g => g.node)); for (const t of F.map.terminals) t.gates = t.gates.filter(n => !off.has(n)); } for (const g of F.map.gates) g.blocks = g.blocks.filter(b => !byId.get(b) || !byId.get(b).shutGate); }
  // ---- traffic.json: the airlines, to the rows the traffic is drawn from
  const tr = F.traffic, ak = FILE_KEYS.airline.split(' ');
  if (tr.gates) for (const a of Object.keys(tr.gates)) use[a] = { ...use[a], ...tr.gates[a] };      // the older way: gates by airline in traffic.json
  tr.gates = use;
  const airWrong = (k, e) => { if (!/^[A-Z]{3}( \S+)?$/.test(k)) return `"${k}" is not an airline's three letter code, such as DAL`; if (!isObj(e)) return 'needs { } around what it says'; for (const x of Object.keys(e)) if (!ak.includes(x) && !remark(x)) return `"${x}" is not one of an airline's names${meant(x, ak)}`;
    if (!e.terminal) return 'it needs a "terminal"'; if (!term(e.terminal)) return `there is no terminal ${e.terminal}${meant(e.terminal, T)}`; if (F.airport.terminals[e.terminal].closed) return `${e.terminal} is closed`; if (!numIn(e.movementsPerDay, 0, 5000)) return '"movementsPerDay" is a number: its landings and takeoffs in a day';
    if (!isObj(e.aircraft) || !Object.keys(e.aircraft).length) return 'it needs "aircraft", such as { "A320": 3, "B738": 1 }'; for (const [t, v] of Object.entries(e.aircraft)) if (!numIn(v, 0, 1e6)) return `${t}: how often is a number`;
    for (const h of ['landingsByHour', 'takeoffsByHour']) if (e[h] !== undefined && !(Array.isArray(e[h]) && e[h].length === 24 && e[h].every(v => numIn(v, 0, 1e6)))) return `"${h}" is 24 numbers, from midnight on${Array.isArray(e[h]) ? ` (it has ${e[h].length})` : ''}`; if (e.busyHours !== undefined && !hoursOf(e.busyHours)) return '"busyHours" is written "0600-2300"'; return ''; };
  const row = (k, e) => { const n = Math.round(e.movementsPerDay * 14), H = hoursOf(e.busyHours || '0600-2300'), flat = Array.from({ length: 24 }, (_, h) => (H.includes(h) ? n / 2 / H.length : 0)); let a = e.landingsByHour || flat, d = e.takeoffsByHour || flat;
    const sum = [...a, ...d].reduce((x, y) => x + y, 0), f = sum ? n / sum : 1; if (Math.abs(f - 1) > 0.05) { a = a.map(x => x * f); d = d.map(x => x * f); }      // the hours give the shape of the day, movementsPerDay how much of it
    return [k.slice(0, 3), e.terminal, n, e.aircraft, a, d, ...(e.cargo ? ['cargo'] : [])]; };
  if (isObj(tr.airlines)) { const rows = []; for (const [k, e0] of Object.entries(tr.airlines)) { if (remark(k)) continue; let e = e0, w; const was = base.traffic && isObj(base.traffic.airlines) && base.traffic.airlines[k];
      if ((w = airWrong(k, e))) { { const two = Object.keys(tr.airlines).filter(x => x.startsWith(k + ' ')); if (two.length && !e.terminal) w = `it has an entry for each terminal here: change ${two.map(x => `"${x}"`).join(' or ')}`; } note(`${at('traffic', k)}${k}: ${w}`); e = was; if (!e || airWrong(k, e)) continue; } rows.push(row(k, e)); }
    tr.airlines = rows; }
  if (!Array.isArray(tr.airlines) || !tr.airlines.length) throw new Error('traffic.json has no airline that can be used');
  for (const a of tr.airlines) if (!term(a[1])) throw new Error(`traffic.json puts ${a[0]} at ${a[1]}, which airport.json does not describe`);
  if (own.traffic && isObj(own.traffic.airlines)) { tr.terminalGuide = { ...tr.terminalGuide }; for (const k of Object.keys(own.traffic.airlines)) { const r = tr.airlines.find(a => a[0] === k.slice(0, 3)); if (r && !r[6]) tr.terminalGuide[r[0]] = r[1]; } }
  const drop = (o, f, k, ok) => { for (const x of Object.keys(o || {})) if (!remark(x)) { const w = ok(x, o[x]); if (w) { note(`${at(f, k || x)}${w}`); delete o[x]; } } };
  drop(tr.terminalGuide, 'traffic', 'terminalGuide', (a, t) => (term(t) ? '' : `terminalGuide sends ${a} to ${t}, and there is no such terminal`));
  if (tr.terminalRules) tr.terminalRules = tr.terminalRules.filter(u => term(u.terminal) || note(`${at('traffic', 'terminalRules')}a rule sends ${u.airline} to ${u.terminal}, and there is no such terminal`));
  drop(tr.rolloutExits, 'traffic', null, (r, v) => { if (!ends.includes(r)) return `there is no runway ${r}`; const x = [...(v.n || []), ...(v.h || [])].find(q => !names.includes(q[0])); return x ? `runway ${r}: there is no taxiway ${x[0]}${meant(x[0], names)}` : ''; });
  if (F.departures) { drop(F.departures.runways, 'departures', null, r => (ends.includes(String(r).split(/[^0-9LRC]/)[0]) ? '' : `there is no runway ${r}`)); }
  return F;
}
// "KJFK-MSFS" is Kennedy as the MSFS scenery has it: not an airport of its own in the list but a switch beside it, off until it is ticked
const msfsOf = id => (/-MSFS$/.test(id) || !AIRPORTS.list.some(a => a.id === id + '-MSFS') ? '' : id + '-MSFS'), baseOf = id => { const b = String(id).replace(/-MSFS$/, ''); return AIRPORTS.list.some(a => a.id === b) ? b : id; };
// what was ticked in the installer is taken up once for each time it was run
const CHOICES = (() => { const n = window.asdexNative, c = n && n.choices && n.choices.read(); try { if (c && c.at && c.at !== localStorage.getItem('wigwag.choicesAt')) { localStorage.setItem('wigwag.choicesAt', c.at); localStorage.setItem('wigwag.msfsVersion', c.iniBuilds ? '1' : '0'); localStorage.setItem('wigwag.msfsAuto', c.fsltl ? '1' : '0'); localStorage.setItem('wigwag.fsltl', c.folder); } } catch (e) { } return n && n.choices || null; })();
const LOADED = (() => {
  let want = ''; try { want = localStorage.getItem('wigwag.airport') || localStorage.getItem('rampage.airport') || ''; } catch (e) { }
  const ids = AIRPORTS.list.map(a => a.id), bad = []; want = baseOf(want); if (!ids.includes(want)) want = ids.find(x => baseOf(x) === x) || ids[0];
  try { if (localStorage.getItem('wigwag.msfsVersion') === '1') want = msfsOf(want) || want; } catch (e) { }
  for (const id of [...new Set([want, baseOf(want), ...ids.filter(x => baseOf(x) === x)])].filter(x => ids.includes(x))) {
    try { const R = airportRead(id, AIRPORTS.raw(id)); AIRPORTS.error = bad.join('; '); AIRPORTS.notes = R.notes; AIRPORTS.mine = R.mine; AIRPORTS.id = id; return R.files; } catch (e) { bad.push(`${id} could not be loaded: ${e.message}`); }
    // with your own changes left out, if they are what is wrong
    const raw = AIRPORTS.raw(id), only = Object.fromEntries(Object.entries(raw || {}).filter(([k]) => !k.startsWith('own/'))); if (Object.keys(only).length === Object.keys(raw || {}).length) continue;
    try { const R = airportRead(id, only); AIRPORTS.error = bad.join('; ') + '. It is running without your changes'; AIRPORTS.id = id; return R.files; } catch (e) { }
  }
  document.body.textContent = bad.join('; ') || 'No airports were found.'; throw new Error('no airport to show');
})();
const INFO = LOADED.airport, TRAFFIC = LOADED.traffic, PROC = LOADED.departures || {}, AP = Object.assign(LOADED.map, { stars: LOADED.radar });
const esc = x => String(x === undefined ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const APT = AIRPORTS.id || INFO.icao, ICAO = INFO.icao, IATA = INFO.iata, RN = INFO.radio, MAGVAR = INFO.magVar, RING = { cw: (INFO.taxi || {}).clockwise || 'A', ccw: (INFO.taxi || {}).counterclockwise || 'B' };
const KEEP = k => k + (ICAO === 'KJFK' ? '' : '.' + ICAO);      // settings that belong to one airport are kept by airport (Kennedy's under the names they have always had)
// the words of the page that name the airport
{ const fill = { icao: ICAO, iata: IATA, name: INFO.name, radio: RN, start: [...INFO.runways.start.land, ...INFO.runways.start.depart].join(' and '), ...(INFO.text || {}) }, sub = x => x.replace(/\{\{(\w+)\}\}/g, (m, k) => (fill[k] === undefined ? '' : fill[k]));
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => (/^(SCRIPT|STYLE)$/.test(n.parentNode.nodeName) || !n.data.includes('{{') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) }); const L = []; while (w.nextNode()) L.push(w.currentNode); for (const n of L) n.data = sub(n.data);
  for (const el of document.querySelectorAll('[aria-label*="{{"]')) el.setAttribute('aria-label', sub(el.getAttribute('aria-label')));
  document.title = 'Wigwag ' + IATA; for (const el of document.querySelectorAll('[data-needs]')) if (!el.textContent.trim() || !fill[el.dataset.needs]) el.style.display = 'none'; }
const NM = 6076.12;
const KT = NM / 3600; // ft per second per knot

// ---------------------------------------------------------------- geometry
const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
  mul: (a, s) => [a[0] * s, a[1] * s],
  len: a => Math.hypot(a[0], a[1]),
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  norm: a => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
};
const hdgOf = d => (Math.atan2(d[0], d[1]) * 180 / Math.PI + 360) % 360;
const dirOf = h => [Math.sin(h * Math.PI / 180), Math.cos(h * Math.PI / 180)];
const angDiff = (a, b) => { let d = (b - a) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
function inPoly(p, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function segInter(p, p2, q, q2) {
  const r = V.sub(p2, p), s = V.sub(q2, q);
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-9) return null;
  const t = ((q[0] - p[0]) * s[1] - (q[1] - p[1]) * s[0]) / den;
  const u = ((q[0] - p[0]) * r[1] - (q[1] - p[1]) * r[0]) / den;
  return (t >= 0 && t <= 1 && u >= 0 && u <= 1) ? { t, u, p: V.add(p, V.mul(r, t)) } : null;
}
const zero = s => String(s).replace(/0/g, '\u00D8'); // slashed zeros, as on the scope

// ---------------------------------------------------------------- runways
const RWY = AP.runways.map(r => {
  const [e0, e1] = r.ends;
  const d = V.norm(V.sub(e1, e0));
  const n = [-d[1], d[0]];
  const w = r.width / 2;
  r.dir = d;
  r.poly = [V.add(e0, V.mul(n, w)), V.add(e1, V.mul(n, w)), V.sub(e1, V.mul(n, w)), V.sub(e0, V.mul(n, w))];
  r.closed = false;
  r.name = `${r.ids[0]} - ${r.ids[1]}`;
  return r;
});
// one entry per landing direction
const RWYEND = {};
for (const r of RWY) {
  RWYEND[r.ids[0]] = { rwy: r, id: r.ids[0], start: r.ends[0], far: r.ends[1], thr: r.thr[0], hdg: hdgOf(r.dir), dir: r.dir };
  RWYEND[r.ids[1]] = { rwy: r, id: r.ids[1], start: r.ends[1], far: r.ends[0], thr: r.thr[1], hdg: hdgOf(V.mul(r.dir, -1)), dir: V.mul(r.dir, -1) };
}
const runwayAt = p => RWY.find(r => inPoly(p, r.poly)) || null;

// ---------------------------------------------------------------- taxi graph
const G = { nodes: AP.graph.nodes, adj: AP.graph.nodes.map(() => []), edges: [] };
AP.graph.edges.forEach((e, i) => {
  const [a, b, name, kind, pts] = e;
  const poly = pts && pts.length ? pts : [G.nodes[a], G.nodes[b]];
  let L = 0; for (let k = 1; k < poly.length; k++) L += V.dist(poly[k - 1], poly[k]);
  const edge = { i, a, b, name: name || '', kind, pts: poly, len: L, rwy: kind.startsWith('rwy') ? kind.slice(4) : null, flow: e[5] || '' };
  G.edges.push(edge); edge.heavyOnly = !!(AP.apcHeavy && AP.apcHeavy.includes(i));
  if (kind === 'void') { edge.closed = true; edge.len = 1e9; return; }   // a retired line: it keeps its number, and nothing routes on it or draws it
  if (edge.name && (AP.unused || []).includes(edge.name)) edge.closed = true;
  G.adj[a].push(i); G.adj[b].push(i);
});
const edgeOther = (e, n) => (e.a === n ? e.b : e.a);
// Closed areas drawn on the scope (TEMP DATA) close the pavement under them: a taxiway or taxilane whose centreline runs through a
// closed area takes no new traffic until the area is deleted. A hidden area still closes it. Restricted areas and text change
// nothing. Aircraft already cleared over it keep their route (the controller amends it), and vehicles are not held to it.
const CLOSED_TWY = new Set(AP.unused || []);   // names with a closed piece
let CLOSE_SIG = '';
function closureSync() {
  const areas = (S.temp || []).filter(it => it.kind === 'closed' && it.pts && it.pts.length >= 3);
  const sig = areas.map(it => it.pts.map(p => Math.round(p[0]) + ',' + Math.round(p[1])).join(' ')).join('|');
  if (sig === CLOSE_SIG) return; CLOSE_SIG = sig; CLOSED_TWY.clear();
  for (const e of G.edges) {
    e.closed = e.kind === 'void'; if (e.name && (AP.unused || []).includes(e.name)) { e.closed = true; CLOSED_TWY.add(e.name); }      // on the airport, but aircraft do not use it (A15)
    if (e.closed || e.rwy || e.kind === 'stand' || !areas.length) continue;
    scan: for (let k = 0; k + 1 < e.pts.length; k++) {
      const p0 = e.pts[k], p1 = e.pts[k + 1], n = Math.max(1, Math.ceil(V.dist(p0, p1) / 15));
      for (let i = 0; i <= n; i++) { const p = [p0[0] + (p1[0] - p0[0]) * i / n, p0[1] + (p1[1] - p0[1]) * i / n]; if (areas.some(it => inPoly(p, it.pts))) { e.closed = true; if (e.name) CLOSED_TWY.add(e.name); break scan; } }
    }
  }
  gateCut();
}
const edgePts = (e, from) => (from === e.a ? e.pts : e.pts.slice().reverse());
// a node only vehicle roads meet is not a place for an aircraft: left out unless asked for
const ROAD_ONLY = G.nodes.map((_, i) => G.adj[i].length > 0 && G.adj[i].every(ei => G.edges[ei].kind === 'road'));
function nearestNode(p, filter, roads) {
  let best = -1, bd = 1e18;
  G.nodes.forEach((q, i) => {
    if (!G.adj[i].length || (ROAD_ONLY[i] && !roads) || (filter && !filter(i))) return;
    const d = V.dist(p, q); if (d < bd) { bd = d; best = i; }
  });
  return best;
}
const NODE_AT = new Map(G.nodes.map((p, i) => [p.join(), i]));
const nodeHasName = (n, name) => G.adj[n].some(ei => G.edges[ei].name === name);
const nodeOnRunway = (n, id) => G.adj[n].some(ei => { const e = G.edges[ei]; return e.rwy && e.rwy.split('/').includes(id); });

// a stand's own lead line, with its curves each way onto the lane: only for going to that stand or leaving it, never a way through
let SPUR_ = null; const spur = n => (SPUR_ || (SPUR_ = new Set((AP.gates || []).filter(g => g.spur).map(g => g.push)))).has(n);
const stepCost = (e, ei, n, cost, flow) => (cost ? cost(e) : e.len) * (flow && e.cw !== undefined && (e.cw === (n === e.a)) !== (e.name === RING.cw) ? 60 : flow && e.kind === 'lane' ? 4 : 1) * (flow && AGAINST && ((AGAINST.get(ei) || 0) & (n === e.a ? 2 : 1)) ? 15 : 1) + (flow && e.xr ? 1e5 * e.xr : 0);
function dijkstra(src, isTarget, edgeOk, cost, flow) {
  const dist = new Map([[src, 0]]), prev = new Map(), done = new Set();
  const heap = [[0, src]];
  while (heap.length) {
    let bi = 0; for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[bi][0]) bi = i;
    const [d, n] = heap.splice(bi, 1)[0];
    if (done.has(n)) continue; done.add(n);
    if (n !== src && isTarget(n)) {
      const path = []; let c = n;
      while (c !== src) { const [p, ei] = prev.get(c); path.unshift({ from: p, ei }); c = p; }
      return path;
    }
    if (n !== src && spur(n) && !G.adj[n].some(ei => G.edges[ei].kind === 'stand' && isTarget(edgeOther(G.edges[ei], n)))) continue;
    for (const ei of G.adj[n]) {
      const e = G.edges[ei]; if (!edgeOk(e) || wrongWay(e, n)) continue;
      const m = edgeOther(e, n), nd = d + stepCost(e, ei, n, cost, flow);
      if (nd < (dist.has(m) ? dist.get(m) : 1e18)) { dist.set(m, nd); prev.set(m, [n, ei]); heap.push([nd, m]); }
    }
  }
  if (isTarget(src)) return [];
  return null;
}
// Terminal 5's middle ramp lane is for heavy aircraft: others stay off it, heavies take it for choice. NOHVY is set while a route is planned.
let NOHVY = null;
// Stands with one way out of the ramp (the south side of Terminal 5 leaves at A7): the lanes their departures never use.
// The ways into the ramps that have a name (A7, A8, A10 ...). A clearance that ends with one means that one. Terminal 4's flights come in
// at A10, A11 or A12 unless told otherwise (or their gate is beside A8), and of those not at one that is busy when they are cleared, where there is another.
const ENTRY_NAME = new RegExp((INFO.taxi || {}).rampEntries || '^$');
let ENTRYSHUT = null; const ENTRY_EDGES = {}; for (const e of G.edges) if (e.kind === 'lane' && ENTRY_NAME.test(e.name || '')) (ENTRY_EDGES[e.name] = ENTRY_EDGES[e.name] || new Set()).add(e.i);
const ENTRY_USUAL = (INFO.taxi || {}).usualEntries || {}, ENTRY_NEAR = (INFO.taxi || {}).nearEntries || {};
// the entries open to a flight for this gate: its terminal's usual ones, and one more for the gates right beside it (A8 for Terminal 4's gates 3 to 16)
const usualFor = g => { const u = g && ENTRY_USUAL[g.term]; if (!u) return u; const near = Object.keys(ENTRY_NEAR).filter(nm => ENTRY_EDGES[nm] && !u.includes(nm) && ENTRY_NEAR[nm].includes(g.id)); return near.length ? [...near, ...u] : u; };
const entryOf = r => { const pts = r.kinds || r.pathKinds || [], nm = r.names || r.pathNames || []; for (let k = 1; k < pts.length; k++) if (pts[k] === 'lane' && pts[k - 1] === 'twy') { for (let j = k; j >= Math.max(0, k - 12); j--) if (ENTRY_EDGES[nm[j]]) return nm[j]; for (let j = k; j < Math.min(k + 12, nm.length); j++) if (ENTRY_EDGES[nm[j]]) return nm[j]; return nm[k - 1] || ''; } return ''; };
const entrySaid = via => { for (let k = (via || []).length - 1; k >= 0; k--) if (ENTRY_EDGES[via[k]]) return via[k]; return null; };
// somebody is held there already, or is coming out that way
const entryBusy = (nm, t) => S.targets.some(o => { if (o === t || o.role === 'veh') return false; if (o.rampHeld && o.entry === nm) return true;
  if (!(o.role === 'dep' && (o.phase === 'push' || o.phase === 'ready' || (o.phase === 'taxi' && o.rampIs)))) return false; const x = [...ENTRY_EDGES[nm]].flatMap(i => [G.edges[i].pts[0], G.edges[i].pts[G.edges[i].pts.length - 1]]), P = exitPathOf(o); return P.length > 1 && polyNear(x, P, 60); });
// feet of a route run against the flow: A goes clockwise round the terminals, B the other way
const againstRing = r => { let L = 0; for (let k = 0; k + 1 < r.pts.length; k++) { const nm = r.names[k]; if (nm !== RING.cw && nm !== RING.ccw) continue; const a = V.sub(r.pts[k], AP.cta), d = V.sub(r.pts[k + 1], r.pts[k]), cw = a[0] * d[1] - a[1] * d[0] < 0; if (cw !== (nm === RING.cw)) L += V.len(d); } return L; };
const shutOthers = keep => { const b = new Set(); for (const [k, v] of Object.entries(ENTRY_EDGES)) if (!keep.includes(k)) v.forEach(i => b.add(i)); return b; };
let EXITSHUT = null; const EXIT_SHUT = Object.fromEntries(Object.entries(AP.exitShut || {}).map(([k, v]) => [k, new Set(v)]));
const twyCost = e => e.len * (e.rwy ? 6 : e.kind === 'lane' ? 3 : 1) * (e.heavyOnly && NOHVY !== null ? (NOHVY ? 25 : 0.6) : 1);
// A pilot who picks the route himself does not set off down a taxiway another aircraft is coming along the other way.
// AGAINST: edge -> 1 (someone is travelling a to b), 2 (b to a), 3 (both). Set only while such a route is planned.
let AGAINST = null;
function againstFor(t) {
  const keys = new Set();
  for (const o of S.targets) {
    if (o === t || o.role === 'veh' || !o.path || !['taxi', 'exit', 'lineup'].includes(o.phase) || o.pi >= o.path.length - 1) continue;
    let acc = 0, a = o.pos;
    for (let k = o.pi; k < o.path.length - 1 && acc < 5000; k++) { const p = o.path[k], q = o.path[k + 1]; keys.add(p[0] + ',' + p[1] + '>' + q[0] + ',' + q[1]); acc += V.dist(a, q); a = q; }
  }
  if (!keys.size) return null;
  const w = new Map();
  for (const e of G.edges) {
    if (e.rwy || e.kind === 'stand' || e.kind === 'road') continue;
    const p = e.pts; let m = 0;
    for (let i = 0; i < p.length - 1; i++) { const u = p[i][0] + ',' + p[i][1], v = p[i + 1][0] + ',' + p[i + 1][1]; if (keys.has(u + '>' + v)) m |= 1; if (keys.has(v + '>' + u)) m |= 2; }
    if (m) w.set(e.i, m);
  }
  return w.size ? w : null;
}
// Build a taxi route: from node, via named taxiways, to a target test.
// Build a taxi route from node src along the named taxiways in `via` to a node passing isTarget.
// The traced names have small gaps at junctions, so a leg may step off its taxiway briefly, but
// not for long: then the pilot says the taxiways don't connect.
const OFF_NAME_LIMIT = 900, TAIL_LIMIT = 2500;
let PROGRESSIVE = false;      // a progressive taxi instruction: one turn, without the rest of the route
const okEdgeBase = e => !e.rwy && e.kind !== 'stand' && e.kind !== 'road' && !e.closed;
let BLOCK = null; // edges a route may not use (behind an aircraft that has just been pushed back)
let ONEDIR = null; // the way round a ring taxiway (A, B) that the turn given means: { name, cw }. Not used the other way on that route
const wrongWay = (e, n) => !!ONEDIR && e.name === ONEDIR.name && e.cw !== undefined && (e.cw === (n === e.a)) !== ONEDIR.cw;
let BLOCK2 = null; // ends of a taxiway not to be taken because the turn given was the other way
const okEdge = e => !e.rwy && e.kind !== 'stand' && e.kind !== 'road' && !e.closed && !(BLOCK && BLOCK.has(e.i)) && !(BLOCK2 && BLOCK2.has(e.i)) && !(EXITSHUT && EXITSHUT.has(e.i)) && !(ENTRYSHUT && ENTRYSHUT.has(e.i));
// Taxiway A runs clockwise around the terminals and B counterclockwise (chart note; 9 in 10 real movements follow it).
// e.cw: travelling a -> b is clockwise about the terminal area. Routes the pilot picks alone follow the flow.
for (const e of G.edges) if ((e.kind === 'twy' && (e.name === RING.cw || e.name === RING.ccw)) || e.flow) {   // e.flow: a vehicle link that runs along A or B
  const a = e.pts[0], b = e.pts[e.pts.length - 1], mid = [(a[0] + b[0]) / 2 - AP.cta[0], (a[1] + b[1]) / 2 - AP.cta[1]], d = [b[0] - a[0], b[1] - a[1]];
  const cr = mid[0] * d[1] - mid[1] * d[0];
  if (Math.abs(cr) > 0.7 * Math.hypot(...mid) * Math.hypot(...d)) e.cw = cr < 0;
}
// e.xr: runway crossing halves. A taxiway meets a runway at a node on the centreline, so a crossing is two edges
// that each touch such a node. A route the pilot picks alone never crosses a runway it doesn't have to.
{
  const RN = new Set(); for (const e of G.edges) if (e.rwy) { RN.add(e.a); RN.add(e.b); }
  for (const e of G.edges) if (!e.rwy && e.kind !== 'stand') { const n = (RN.has(e.a) ? 1 : 0) + (RN.has(e.b) ? 1 : 0); if (n) e.xr = n; }
  // A taxiway can also cross a runway's pavement with no junction on the centreline (C1 and U round the very end of
  // 13L): that is a whole crossing in one piece.
  for (const e of G.edges) if (!e.rwy && e.kind !== 'stand' && e.kind !== 'road' && !e.xr)
    for (const r of AP.runways) { let hit = false; for (let i = 0; i < e.pts.length - 1 && !hit; i++) if (segInter(e.pts[i], e.pts[i + 1], r.ends[0], r.ends[1])) hit = true; if (hit) { e.xr = 2; break; } }
}
function legEnd(p, cur) { return p.length ? edgeOther(G.edges[p[p.length - 1].ei], p[p.length - 1].from) : cur; }
function offName(p, name) { let s = 0; for (const l of p) { const e = G.edges[l.ei]; if (e.name && e.name !== name) s += e.len; } return s; }
// A runway named in the route ('@13L') is taxied along, from where the taxiway before it meets it to the one after it. Only when told to:
// no route a pilot picks alone ever uses one.
let ALONG = null;      // the taxiway it is on
let ONRWY = null;      // the runway it is taxiing along now ("13L/31R"): it may go on along it to the taxiway it is told to leave by
const runOf = v => (v && v[0] === '@' ? rwyIdsOf(findRwy(v.slice(1))) : null);
const edgeIs = (e, v) => (v[0] === '@' ? e.rwy === runOf(v) : e.name === v);
const nodeIs = (n, v) => (v[0] === '@' ? G.adj[n].some(ei => edgeIs(G.edges[ei], v)) : nodeHasName(n, v));
// An aircraft does not turn round on a point. The plain search above knows junctions only as points, so where a taxiway meets a ramp by a curve each way it
// could go in by one curve, swing right round and leave by the other. A way with a turn like that in it (more than 100 degrees at one junction) is looked
// for again counting each such turn as a long way to go, so it is used only where there is nothing else near. CAME: the way it is heading at the start.
let CAME = null; const SPOT = 100, SPOT_FT = 15000;
const edgeDirs = (e, from) => { const c = e._dirs || (e._dirs = {}); if (c[from]) return c[from]; const P = edgePts(e, from), n = P.length; let i = 1; while (i < n - 1 && V.dist(P[0], P[i]) < 6) i++; let j = n - 2; while (j > 0 && V.dist(P[n - 1], P[j]) < 6) j--; return (c[from] = [hdgOf(V.sub(P[i], P[0])), hdgOf(V.sub(P[n - 1], P[j]))]); };
// a piece where the taxiway bends in or out (B by Terminal 7, A at NB) goes the way of the piece it runs straight on from
for (let more = true, n = 0; more && n < 12; n++) { more = false;
  for (const e of G.edges) if (e.kind === 'twy' && e.cw === undefined && (e.name === RING.cw || e.name === RING.ccw)) for (const at of [e.a, e.b]) {
    const h = edgeDirs(e, at)[0], o = G.adj[at].map(i => G.edges[i]).find(f => f !== e && f.kind === 'twy' && f.name === e.name && f.cw !== undefined && Math.abs(angDiff((edgeDirs(f, at)[0] + 180) % 360, h)) < 35); if (!o) continue;
    const away = o.cw === (at === o.a);      // clockwise is away from this junction along the other piece, so it is towards it along this one
    e.cw = (at === e.a) ? !away : away; more = true; break; } }
const spotTurns = (p, came) => { let h = came, c = 0; for (const l of p) { const d = edgeDirs(G.edges[l.ei], l.from); if (h !== null && Math.abs(angDiff(h, d[0])) > SPOT) c++; h = d[1]; } return c; };
// the same without the last part, inside the ramp: how sharply it swings onto its stand says nothing about the turn it was given out on the taxiway
const twyPart = p => { let k = p.length; while (k > 0 && G.edges[p[k - 1].ei].kind !== 'twy') k--; return p.slice(0, k); };
function wayTo(src, isTarget, edgeOk, cost, flow) {
  const p = dijkstra(src, isTarget, edgeOk, cost, flow); if (!p || !p.length || !spotTurns(p, CAME)) return p;
  const q = dijkstraTurns(src, isTarget, edgeOk, cost, flow, CAME); return q && spotTurns(q, CAME) < spotTurns(p, CAME) ? q : p;
}
function dijkstraTurns(src, isTarget, edgeOk, cost, flow, came) {      // as dijkstra, by the piece it is on and which way it is going along it
  const dist = new Map(), prev = new Map(), done = new Set(), heap = [], less = (a, b) => a[0] < b[0];
  const push = x => { let i = heap.push(x) - 1; while (i > 0) { const q = (i - 1) >> 1; if (!less(heap[i], heap[q])) break; [heap[i], heap[q]] = [heap[q], heap[i]]; i = q; } };
  const pop = () => { const top = heap[0], x = heap.pop(); if (heap.length) { heap[0] = x; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && less(heap[c + 1], heap[c])) c++; if (!less(heap[c], heap[i])) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return top; };
  push([0, -1, src, came]);
  while (heap.length) {
    const [d, st, n, h] = pop(); if (st >= 0) { if (done.has(st)) continue; done.add(st); }
    if (st >= 0 && isTarget(n)) { const path = []; let c = st; while (c >= 0) { const e = G.edges[c >> 1]; path.unshift({ from: c & 1 ? e.b : e.a, ei: c >> 1 }); c = prev.get(c); } return path; }
    if (n !== src && spur(n) && !G.adj[n].some(ei => G.edges[ei].kind === 'stand' && isTarget(edgeOther(G.edges[ei], n)))) continue;
    for (const ei of G.adj[n]) {
      const e = G.edges[ei]; if (!edgeOk(e) || (st >= 0 && ei === st >> 1)) continue;
      const to = 2 * ei + (n === e.a ? 0 : 1); if (done.has(to)) continue; const dr = edgeDirs(e, n);
      const nd = d + stepCost(e, ei, n, cost, flow) + (h !== null && Math.abs(angDiff(h, dr[0])) > SPOT ? SPOT_FT : 0);
      if (nd < (dist.has(to) ? dist.get(to) : 1e18)) { dist.set(to, nd); prev.set(to, st); push([nd, to, edgeOther(e, n), dr[1]]); }
    }
  }
  return null;
}
// The nearest place to join a taxiway can be the curve that leads the other way: out of the ramp at Alpha 11, the left curve meets Alpha five feet
// sooner than the right one. A way that swings out one way and then back the other within a few hundred feet is planned again without the piece
// that started it, and the better one is flown, as long as it is the same clearance and not much longer.
function swingOf(pts, skip) {      // the worst of turning left and then right (or the other way about) inside 450 ft: { deg, i: the point it begins at, j: where it ends }
  const S_ = []; let acc = 0; for (let i = 1; i < pts.length; i++) { const L = V.dist(pts[i - 1], pts[i]); if (L >= 2) S_.push([acc, hdgOf(V.sub(pts[i], pts[i - 1])), i]); acc += L; }
  let w = { deg: 0, i: 0, j: 0 };
  for (let i = 0; i < S_.length; i++) { if (skip && skip.some(p => V.dist(p, pts[S_[i][2]]) < 260)) continue; let l = 0, r = 0; for (let j = i + 1; j < S_.length && S_[j][0] - S_[i][0] < 450; j++) { const d = angDiff(S_[j - 1][1], S_[j][1]); if (d < 0) l -= d; else r += d; const m = Math.min(l, r); if (m > w.deg + 1) w = { deg: m, i: S_[i][2], j: S_[j][2] }; } }
  return w;
}
// The whole clearance at once: the shortest way that uses the named taxiways in their order, with the turns it would have to make counted. Taken one taxiway at a
// time (planRoute0) the nearest place to join the first can face the wrong way for the next, and it then went a long way round to turn: out of Alpha 12 it went right on
// Bravo for Kilo Echo, which is to the left.
function wholeWay(src, via, isTarget) {
  if (!via.length || via.some(v => v[0] === '@')) return null; const n = via.length, K = n + 1, on0 = nodeHasName(src, via[0]) ? 1 : 0;
  const dist = new Map(), prev = new Map(), done = new Set(), H = [], up = x => { let i = H.push(x) - 1; while (i > 0) { const q = (i - 1) >> 1; if (H[i][0] >= H[q][0]) break; [H[i], H[q]] = [H[q], H[i]]; i = q; } };
  const down = () => { const top = H[0], x = H.pop(); if (H.length) { H[0] = x; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= H[i][0]) break; [H[i], H[c]] = [H[c], H[i]]; i = c; } } return top; };
  up([0, -1, src, CAME, 0]);      // stage: how many of the named taxiways it has been on
  while (H.length) {
    const [d, st, at, h, k] = down(); if (st >= 0) { if (done.has(st)) continue; done.add(st); }
    if (st >= 0 && k === n && isTarget(at)) { const p = []; let c = st; while (c >= 0) { const ei = Math.floor(c / (2 * K)), e = G.edges[ei]; p.unshift({ from: Math.floor(c / K) % 2 ? e.b : e.a, ei }); c = prev.get(c); } return p; }
    if (at !== src && spur(at) && !G.adj[at].some(ei => G.edges[ei].kind === 'stand' && isTarget(edgeOther(G.edges[ei], at)))) continue;
    for (const ei of G.adj[at]) {
      const e = G.edges[ei]; if (!okEdge(e) || wrongWay(e, at) || (st >= 0 && ei === Math.floor(st / (2 * K)))) continue;
      const dr = edgeDirs(e, at), k2 = k < n && e.name === via[k] ? k + 1 : k, own = k2 > 0 && e.name === via[k2 - 1];
      if (k2 > 0 && !own && e.name && e.kind === 'twy' && k2 < n && e.len > OFF_NAME_LIMIT) continue;
      const to = 2 * K * ei + (at === e.a ? 0 : K) + k2; if (done.has(to)) continue;
      const nd = d + (own ? e.len : k2 === 0 ? twyCost(e) * (e.name && e.kind === 'twy' && !ENTRY_NAME.test(e.name) ? 4 : 1) : e.len * 6) + (e.xr ? 1e4 * e.xr : 0) + (h !== null && Math.abs(angDiff(h, dr[0])) > SPOT ? SPOT_FT : 0);
      if (nd < (dist.has(to) ? dist.get(to) : 1e18)) { dist.set(to, nd); prev.set(to, st); up([nd, to, edgeOther(e, at), dr[1], k2]); }
    }
  }
  return null;
}
// The turn the controller gave, taken where the taxiway is met, and from there whatever way leads to where it is going, however far round: { name, dir, hdg }
let TURNTO = null;
function turnWay(src, via, isTarget) {
  const { name, dir, hdg } = TURNTO, h0 = CAME === null ? hdg : CAME, at = G.nodes[src], len = L => L.reduce((a, l) => a + G.edges[l.ei].len, 0), was = CAME; let C = [];
  for (const e of G.edges) if (e.name === name && e.kind === 'twy' && okEdge(e)) for (const from of [e.a, e.b]) { if (V.dist(G.nodes[from], at) > 700) continue;
    CAME = h0; const p = from === src ? [] : wayTo(src, n => n === from, x => okEdge(x) && x.name !== name, x => x.len); CAME = was; if (!p) continue;
    const L = [...p, { from, ei: e.i }], d = angDiff(h0, edgeDirs(e, from)[1]); if (len(p) > 900 || spotTurns(L, h0) || Math.abs(d) < 20 || (d > 0) !== (dir === 'R')) continue; C.push({ L, n: len(p) }); }
  C.sort((a, b) => a.n - b.n); const rest = via.slice(via.indexOf(name));
  for (const c of C.slice(0, 3)) { const l = c.L[c.L.length - 1], end = edgeOther(G.edges[l.ei], l.from), out = edgeDirs(G.edges[l.ei], l.from)[1];
    for (const v of rest.length > 1 ? [rest] : [rest, []]) { CAME = out; let q; try { q = isTarget(end) ? { legs: [] } : planRoute0(end, v, isTarget); if (q.err || (q.legs.length && q.legs[0].ei === l.ei) || spotTurns(twyPart(q.legs), out)) continue; CAME = h0; q = planRoute0(src, via, isTarget, [...c.L, ...q.legs]); } finally { CAME = was; } if (!q.err) return q; } }
  return { err: 'NO SUCH TURN', say: `that turn, we don't see that, can you confirm` };
}
let KEEPWAY = false;      // the way that keeps to what was said, however much longer
function planRoute(src, via, isTarget) {
  if (TURNTO) return turnWay(src, via, isTarget);
  let r = planRoute0(src, via, isTarget); if (r.err) return r; const was = BLOCK, len = q => q.pts.reduce((a, p, k) => (k ? a + V.dist(p, q.pts[k - 1]) : 0), 0);
  // runways it goes over: a smoother way is never one across another runway
  const over = q => { let c = 0; for (const R of RWY) { let was_ = inPoly(q.pts[0], R.poly); for (let k = 1; k < q.pts.length; k++) { const now = inPoly(q.pts[k], R.poly); if ((now && !was_) || (!now && !was_ && V.dist(q.pts[k], q.pts[k - 1]) > 60 && R.poly.some((p, i) => segInter(q.pts[k - 1], q.pts[k], p, R.poly[(i + 1) % 4])))) c++; was_ = now; } } return c; };
  if (via.length && !ONRWY) { const L = wholeWay(src, via, isTarget); if (L && L.length) { const q = planRoute0(src, via, isTarget, L); const off = z => z.legs.reduce((a, l) => { const e = G.edges[l.ei]; return a + (e.name && e.kind === 'twy' && !e.rwy && !via.includes(e.name) && !ENTRY_NAME.test(e.name) ? e.len : 0); }, 0), gain = q.err ? 0 : len(r) - len(q);
    if (!q.err && (KEEPWAY || gain > 300 || (gain > -700 && off(q) < off(r) - 200)) && over(q) <= over(r) && spotTurns(q.legs, CAME) <= spotTurns(r.legs, CAME)) r = q; } }
  // nor one that leaves the taxiways it was given for others: a square corner onto Alpha is a turn like any other
  const astray = z => (via.length ? z.legs.reduce((a, l) => { const e = G.edges[l.ei]; return a + (e.name && e.kind === 'twy' && !e.rwy && !via.includes(e.name) && !ENTRY_NAME.test(e.name) ? e.len : 0); }, 0) : 0);
  let w = swingOf(r.pts), n = 0, X0 = null; const S0 = astray(r) + 250; const skip = [], shut = new Set(was || []);
  try {
    for (let g = 0; g < 7 && w.deg > 40; g++) {
      let best = null; const L0 = len(r), E = r.legs.filter(l => l.at1 > w.i - 2 && l.at0 < w.j && G.edges[l.ei].len < 700).slice(0, 5);
      for (const l of E) { if (n++ > 18) break; BLOCK = new Set([...shut, l.ei]); const q = planRoute0(src, via, isTarget); if (q.err || len(q) > L0 + 500 || astray(q) > S0) continue; if (X0 === null) X0 = over(r); if (over(q) > X0) continue; const x = swingOf(q.pts, skip); if (x.deg < w.deg - 25 && (!best || x.deg < best.x.deg - 5)) best = { q, x, ei: l.ei }; }
      if (!best) { skip.push(r.pts[w.i]); w = swingOf(r.pts, skip); continue; }      // that one is how the taxiways are laid: on to the next
      r = best.q; w = best.x; shut.add(best.ei);
    }
  } finally { BLOCK = was; }
  return r;
}
function planRoute0(src, via, isTarget, given) {
  // a route that fails where one of its taxiways has a closed piece fails because of the closure
  const shut = (r, ...nm) => { const c = nm.find(x => CLOSED_TWY.has(x)); return c ? { err: `TWY ${c} CLOSED`, say: `taxiway ${phon(c)} is closed` } : r; };
  const legs = [], here = ONRWY, onEdge = v => { const r = runOf(v); return e => okEdge(e) || (!!r && e.rwy === r); }, offEdge = e => okEdge(e) || (!!here && e.rwy === here), offCost = e => (here ? e.len * (e.rwy ? 1 : 4) : twyCost(e));
  let cur = src; const came0 = CAME, went = () => { const l = legs[legs.length - 1]; if (l) CAME = edgeDirs(G.edges[l.ei], l.from)[1]; };
  try {
  if (given) { legs.push(...given); cur = legEnd(given, src); }
  for (let k = given ? via.length : 0; k < via.length; k++) {
    const name = via[k];
    if (!G.edges.some(e => edgeIs(e, name))) return { err: `NO TAXIWAY ${name}`, say: `taxiway ${phon(name)}, we don't see that, can you confirm` };
    if (k === 0 && !nodeIs(cur, name)) {
      // get onto the first taxiway from the ramp or wherever we are
      let p = wayTo(cur, n => nodeIs(n, name), offEdge, offCost);
      // Out of a ramp by the entrance that was named: the way to it through the ramp itself, where there is one that is not far
      // round, and not out by a nearer entrance and along another taxiway to it.
      { const len_ = q => q.reduce((a_, l) => a_ + G.edges[l.ei].len, 0), pl = p && p.some(l => G.edges[l.ei].kind === 'twy') ? wayTo(cur, n => nodeIs(n, name), e => okEdge(e) && e.kind === 'lane', e => e.len) : null;
        if (pl && len_(pl) <= 1.6 * len_(p) + 600) p = pl; }
      if (!p) return shut({ err: `NO ROUTE TO ${name}`, say: `${phon(name)} from here, we don't see that, can you confirm` }, name);
      legs.push(...p); cur = legEnd(p, cur); went();
    }
    const next = via[k + 1];
    const cost = e => edgeIs(e, name) ? e.len : e.len * 6, okHere = onEdge(name);
    if (!next) {
      // last named taxiway: ride it as far as it helps, then finish to the destination
      const p = wayTo(cur, isTarget, okHere, cost);
      if (!p) return shut({ err: 'NO ROUTE', say: `via ${phon(name)}, we don't see that, can you confirm` }, name);
      // the part after leaving the last named taxiway should be short
      let tail = 0, seen = false; const closedMsg = { err: `TWY ${name} CLOSED`, say: `taxiway ${phon(name)} is closed` };
      for (let q = p.length - 1; q >= 0; q--) { const e = G.edges[p[q].ei]; if (edgeIs(e, name)) { seen = true; break; } if (e.name) tail += e.len; }
      // Told to use this taxiway and standing where it starts, the pilot does use it: the way that sets off along it, where there is
      // one that is not far out of the way. (An entrance to a ramp was being read back and then not used when the next
      // entrance was nearer the gate.)
      if (!seen && p.length && nodeIs(cur, name)) {
        const plen = q => q.reduce((a, l) => a + G.edges[l.ei].len, 0); let alt = null;
        for (const ei of G.adj[cur]) {
          const e = G.edges[ei]; if (!edgeIs(e, name) || !okHere(e)) continue;
          const m = edgeOther(e, cur), q = isTarget(m) ? [] : wayTo(m, isTarget, x => okHere(x) && x !== e, cost); if (!q) continue;
          const full = [{ from: cur, ei }, ...q]; if (!alt || plen(full) < plen(alt)) alt = full;
        }
        if (alt && plen(alt) < 2 * plen(p) + 1500) { p.length = 0; p.push(...alt); seen = true; tail = 0; for (let q = p.length - 1; q >= 0; q--) { const e = G.edges[p[q].ei]; if (edgeIs(e, name)) break; if (e.name) tail += e.len; } }
      }
      if (!seen && p.length && CLOSED_TWY.has(name)) return closedMsg;
      if (!seen && p.length && !nodeIs(cur, name)) return shut({ err: `${name} NOT ON ROUTE`, say: `${phon(name)}, we don't see that, can you confirm` }, name);
      if (tail > TAIL_LIMIT && !PROGRESSIVE) return shut({ err: `${name} DOESN'T REACH`, say: `the route after ${phon(name)}, we don't see that, can you confirm` }, name);
      legs.push(...p); cur = legEnd(p, cur); went();
      break;
    }
    if (!G.edges.some(e => edgeIs(e, next))) return { err: `NO TAXIWAY ${next}`, say: `taxiway ${phon(next)}, we don't see that, can you confirm` };
    // coming along this taxiway and at the next one already: onto it here, not on to the junction after
    const p = k === 0 && name === ALONG && !legs.length && nodeIs(cur, next) ? [] : wayTo(cur, n => nodeIs(n, next), okHere, cost);
    const legLen = p ? p.reduce((s, l) => s + G.edges[l.ei].len, 0) : 0;
    if (p && p.length && CLOSED_TWY.has(name) && !p.some(l => G.edges[l.ei].name === name)) return { err: `TWY ${name} CLOSED`, say: `taxiway ${phon(name)} is closed` };
    // "via Alpha, Kilo 3" with Kilo left out: a numbered stub is reached along the taxiway it belongs to, and that is the way the pilot takes
    if (!p || offName(p, name) > Math.max(OFF_NAME_LIMIT, 0.4 * legLen)) { const own = k + 2 === via.length && (/^([A-Z]+)\d+$/.exec(next) || [])[1]; if (own && !via.includes(own) && G.edges.some(e => edgeIs(e, own) && okEdge(e))) { const q = planRoute0(src, [...via.slice(0, k + 1), own, next], isTarget); if (!q.err) return q; } }
    if (!p || offName(p, name) > Math.max(OFF_NAME_LIMIT, 0.4 * legLen)) return shut({ err: `${name} DOESN'T JOIN ${next}`, say: `${phon(name)} to ${phon(next)}, we don't see that, can you confirm` }, name, next);
    legs.push(...p); cur = legEnd(p, cur); went();
  }
  if (!isTarget(cur)) {
    const p = wayTo(cur, isTarget, here && !via.length ? offEdge : okEdge, here && !via.length ? offCost : twyCost, !via.length);
    if (!p) return { err: 'NO ROUTE', say: `that route, we don't see that, can you confirm` };
    legs.push(...p); cur = legEnd(p, cur); went();
  }
  } finally { CAME = came0; }
  const pts = [G.nodes[src]];
  let names = [], kinds = [];
  for (const l of legs) {
    const e = G.edges[l.ei];
    const ep = edgePts(e, l.from); l.at0 = pts.length - 1; l.at1 = l.at0 + ep.length - 1;
    for (let k = 1; k < ep.length; k++) { pts.push(ep[k]); names.push(e.rwy ? 'RWY ' + e.rwy : e.name); kinds.push(e.rwy ? 'twy' : e.kind); }
  }
  // onto the runway's centreline and off it again in a turn, not on the spot
  if (names.some(n => /^RWY/.test(n))) {
    const Z = names.map((n, i) => [n, kinds[i]]), on = i => /^RWY/.test(Z[i][0]);
    for (let i = Z.length - 1; i > 0; i--) if (on(i) !== on(i - 1)) roundTurn(pts, Z, i, 160, 160);
    names = Z.map(z => z[0]); kinds = Z.map(z => z[1]);
  }
  // the taxiways the route really uses, for readbacks: drop unnamed bits and short slivers at junctions
  let runs = [];
  for (const l of legs) { const e = G.edges[l.ei]; const nm = e.rwy ? '@' + ((via.find(v => runOf(v) === e.rwy) || '@' + e.rwy.split('/')[0]).slice(1)) : e.name; if (!nm) continue; if (runs.length && runs[runs.length - 1][0] === nm) runs[runs.length - 1][1] += e.len; else runs.push([nm, e.len]); }
  for (let pass = 0; pass < 3; pass++) {
    runs = runs.filter(r => r[1] >= 600 || via.includes(r[0]));
    const m = []; for (const r of runs) { if (m.length && m[m.length - 1][0] === r[0]) m[m.length - 1][1] += r[1]; else m.push(r.slice()); } runs = m;
  }
  const viaNames = runs.map(r => r[0]);
  return { pts, names, kinds, end: cur, viaNames, legs };
}

// ---------------------------------------------------------------- traffic data
// Who flies here and when (traffic.json): airline, terminal or cargo ramp, movements in two weeks, how often each type, then landings
// and takeoffs by local hour, and 'cargo' for a freight airline.
const AIRLINES = TRAFFIC.airlines;
const pickW = (list, w) => { const W = list.map(w); let r = Math.random() * W.reduce((x, y) => x + y, 0); for (let k = 0; k < list.length; k++) { r -= W[k]; if (r <= 0) return list[k]; } return list[list.length - 1]; };
// how likely this airline is to have a movement of this kind at this hour
function alWeight(a, role, hour) {
  const h = role === 'arr' ? a[4] : a[5], at = x => h[(x + 24) % 24]; let w = 0.6 * at(hour) + 0.2 * (at(hour - 1) + at(hour + 1)) + 0.004 * a[2];
  if (a[2] < 400 && S.targets.some(o => o.al === a[0] && o.role === role && o.born !== undefined && S.t - o.born < 2400)) w *= 0.08;   // not two of the same long haul carrier on top of each other
  return w;
}
// Wake categories (FAA consolidated wake turbulence, A to I) for every type vice knows, from the aircraft table in
// the vice repository, so traffic from vice's schedule gets the right icon and "heavy".
const CWT = {};
{ const all = {"A": "A388", "B": "A332 A333 A343 A345 A346 A359 B742 B744 B748 B772 B773 B77L B77W B788 B789 C5", "C": "A306 A30B A310 B762 B763 B764 C17 CONC DC10 K35R MD11 R135", "D": "A124 A338 A339 A35K B741 B743 B74S B78X DC87 IL62 IL76 IL96 L101", "E": "B752 B753", "F": "A148 A20N A21N A318 A319 A320 A321 AN12 AN24 AN72 ATP B38M B39M B712 B717 B722 B732 B733 B734 B735 B736 B737 B738 B739 BCS1 BCS3 C130 C30J DC93 DC95 DH8D E190 E290 E295 F100 F50 F70 GA5C GA6C GA7C GL5T GL7T GLEX GLF5 GLF6 MD81 MD82 MD83 MD87 MD88 MD90 SU9 SU95 T134 T154 T204", "G": "A10 AT43 AT45 AT46 AT72 AT73 AT75 AT76 B462 B463 CL60 CRJ1 CRJ2 CRJ5 CRJ7 CRJ9 CRJX DH8A DH8B DH8C E135 E140 E145 E170 E35L E45X E75L E75S F15 F16 F18S F900 GLF4 H47 RJ1H RJ70 RJ85 SB20 SF34 V22", "H": "A139 ASTR AT8T B190 B350 BE30 BE40 BE4W C408 C560 C56X C650 C680 C68A C700 C750 CL30 CL35 D328 E120 E545 E550 E55P F2TH FA10 FA20 FA50 FA6X FA7X G150 G280 GALX H25A H25B H25C H60 HA4T J328 JS31 JS32 JS41 LJ31 LJ35 LJ40 LJ45 LJ55 LJ60 LJ70 LJ75 PC24 PRM1 SH36 SW3 SW4 WW23 WW24", "I": "A109 A119 AA1 AA5 AC11 AC50 AC52 AC56 AC68 AC6L AC72 AC80 AC90 AC95 AEST AS50 AS65 B06 B212 B36T B407 B429 B505 B58T B60T BE10 BE19 BE20 BE23 BE24 BE33 BE35 BE36 BE50 BE55 BE56 BE58 BE60 BE65 BE70 BE76 BE77 BE80 BE88 BE95 BE99 BE9L BE9T BL17 BL8 BN2P BT36 C140 C150 C152 C162 C170 C172 C175 C177 C180 C182 C185 C206 C208 C210 C240 C25A C25B C25C C25M C303 C310 C320 C337 C340 C402 C404 C414 C421 C425 C441 C500 C501 C510 C525 C550 C72R C77R C82R C82S C82T CC11 CC19 CH7A CH7B COL3 COL4 CRUZ D228 DA40 DA42 DA50 DA62 DHC6 DV20 E110 E300 E50P EA50 EC30 EC35 EC45 EC55 ECHO EPIC EVOP EVOT F5 FDCT FOX GA7 GC1 GLAS GLST H500 HAWK HDJT HUSK K100 K900 L410 LA25 LEG2 LNC2 LNC4 LNP4 M20P M20T M600 M7 M700 MU2 NAVI P06T P180 P208 P210 P212 P28A P28B P28R P28S P32R P32T P337 P46T PA18 PA22 PA23 PA24 PA27 PA30 PA31 PA32 PA34 PA38 PA44 PA46 PAY1 PAY2 PAY3 PAY4 PC12 PIAT R22 R44 R66 RV10 RV12 RV14 RV4 RV6 RV7 RV8 RV9 S22T S76 SF50 SLG2 SLG4 SR20 SR22 T206 T210 T34P T34T T38 T6 TB20 TBM7 TBM8 TBM9 TEX2 TOBA TWEN UH1 VELO"};
  for (const c in all) for (const t of all[c].split(' ')) CWT[t] = c;
}
for (const a of TRAFFIC.airlines) for (const t of Object.keys(a[3])) if (!CWT[t] && AIRPORTS.notes.length < 30) { const x = `traffic.json: ${a[0]} flies ${t}, a type the program does not know${meant(t, Object.keys(CWT))}. It is shown as a narrow body`; if (!AIRPORTS.notes.includes(x)) AIRPORTS.notes.push(x); }
const FIX_RULES = PROC.fixCodes || [];   // the ASDE-X fix codes: route pattern -> code shown in the data block
const FIXES = [...new Set(FIX_RULES.map(r => r[1]))];
// the code for a departure's exit, by those rules ('#' stands for a digit); none if no rule fits
function fixCode(exit) { const x = String(exit || '').toUpperCase(); for (const [p, c] of FIX_RULES) { const b = p.replace('#', ''); if (x === b || (x.startsWith(b) && /^\d?$/.test(x.slice(b.length)))) return c; } return ''; }
const PHON = { I: 'INDIA', O: 'OSCAR', X: 'XRAY', A: 'ALPHA', B: 'BRAVO', C: 'CHARLIE', D: 'DELTA', E: 'ECHO', F: 'FOXTROT', G: 'GOLF', H: 'HOTEL', J: 'JULIET', K: 'KILO', L: 'LIMA', M: 'MIKE', N: 'NOVEMBER', P: 'PAPA', Q: 'QUEBEC', R: 'ROMEO', S: 'SIERRA', T: 'TANGO', U: 'UNIFORM', V: 'VICTOR', W: 'WHISKEY', Y: 'YANKEE', Z: 'ZULU' };
const rnd = a => a[Math.floor(Math.random() * a.length)];
const phon = x => String(x)[0] === '@' ? 'runway ' + String(x).slice(1) : String(x).replace(/\d+$/, '').split('').map(c => PHON[c] || c).concat((/\d+$/.exec(String(x)) || [])).join(' ');
const usedCs = new Set();
// Flight numbers. First the flights the airline really has here that way round (traffic.json, flights), for this type if there is one; then a number
// from the block it uses (flightNumbers). Every number is flown once before one comes round again, and never two at a time.
const REAL = {}; for (const [al, r] of Object.entries(TRAFFIC.flights || {})) { REAL[al] = {}; for (const k of ['dep', 'arr']) REAL[al][k] = String(r[k] || '').split(',').map(x => x.trim().split(/\s+/)).filter(x => x.length === 3).map(x => ({ cs: al + x[0], ap: x[1], type: x[2] })); }
const byFlight = al => (TRAFFIC.terminalRules || []).some(u => u.airline === al && u.flight);      // its terminal goes by the flight number
const csUp = cs => S.targets.some(t => t.cs === cs && t.phase !== 'gone');
function realFlights(al, term, role) { const r = REAL[al]; return !r ? [] : (role ? r[role] : r.dep.concat(r.arr)).filter(f => !term || !byFlight(al) || termOf(al, f.cs, '') === term); }
function newFlight(al, term, role, type) {
  const heavy = t => 'ABCDE'.includes(CWT[t] || 'F'), free = realFlights(al, term, role).filter(f => !csUp(f.cs)), kind = free.filter(f => !type || freightTerm(al, f.type) === freightTerm(al, type)), L = kind.length ? kind : free, fit = l => { const x = l.filter(f => f.type === type), y = l.filter(f => heavy(f.type) === heavy(type)); return x.length ? x : y.length ? y : block ? [] : l; };
  const own = (TRAFFIC.flightNumbers || {})[al], block = own ? own[term] || own.other : null, take = f => { usedCs.add(f.cs); return f; };
  const fresh = fit(L.filter(f => !usedCs.has(f.cs))); if (fresh.length) return take(rnd(fresh));
  if (!block && L.length) return take(rnd(fit(L)));
  const all = realFlights(al, term, ''), n0 = !block && all.length ? +/\d+/.exec(rnd(all).cs.slice(3))[0] : 0, b = block || (n0 ? [Math.max(1, n0 - 10), 21] : [100, 2900]);      // all of them are here already: a number close to them
  for (let n = 0; ; n++) { const w = b[1] + (block ? 0 : n), cs = al + (Math.floor(Math.random() * w) + b[0]); if (csUp(cs) || (usedCs.has(cs) && n < 200)) continue; return take({ cs, ap: '' }); }
}
const newCallsign = (al, term) => newFlight(al, term, '', '').cs;
function flightTarget(al, term, role, type, cat) { const f = newFlight(al, term, role, type), t = baseTarget(f.cs, al, type, cat, term); if (f.ap) t[role === 'dep' ? 'dest' : 'from'] = f.ap; return t; }
let nextTrackId = 300;
const suspendLetters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'.split('');

// ---------------------------------------------------------------- state
const S = {
  t: 1, paused: true, rate: 1,      // seconds, from 1: a time of 0 means none in many places
  fresh: true,      // nothing has run yet: the first aircraft come when it does
  cfg: { arr: INFO.runways.start.land.slice(), dep: INFO.runways.start.depart.slice(), arrPerHr: 20, depPerHr: 18, arrAuto: true, depAuto: true, name: INFO.runways.start.land.join(' ') + '/' + INFO.runways.start.depart.join(' ') },
  targets: [], alerts: [], radio: [],
  nextArr: 30, nextDep: 5, nextVeh: 0,
};
// landing and departure runways: any number of each. arrRwy and depRwy stay as the first of each list.
Object.defineProperty(S.cfg, 'arrRwy', { get() { return this.arr[0] || ''; }, set(v) { this.arr = [v]; cfgName(); } });
Object.defineProperty(S.cfg, 'depRwy', { get() { return this.dep[0] || ''; }, set(v) { this.dep = [v]; cfgName(); } });
S.coasted = [];
// A track whose reports stop while it is still in coverage coasts: it carries on along its last heading and speed, shows CST as its
// sensor, and joins the coast list; after 15 seconds without reports it is taken off the display, and off the list at 45.
function coastStart(t) { if (!t.tagged || !t.cs) { t.phase = 'gone'; return; } t.phase = 'coast'; t.link = false; t.coastAt = S.t; coastAdd('C', t); }
function coastAdd(kind, t) { S.coasted = S.coasted.filter(c => c.cs !== t.cs); S.coasted.push({ kind, tid: String(t.tid % 1000).padStart(3, '0'), cs: t.cs, type: t.type, cat: t.cat, fix: t.fix, until: S.t + 45 }); }
S.wx = { raw: '', atis: 'A', own: true };
// Standalone weather. In the desktop app the real current METARs for the airport and its neighbours come from the
// SwimReader service (weather only: no traffic is read from it). Without them the report is made up: wind down the
// first landing (or departure) runway, good visibility. The ATIS code is this simulator's own either way: the next
// letter when the runways or the report change.
const LIVEWX = { metars: null, at: 0, error: '', on: false, atis: null, atisWhy: '' };
const VD = { metar: [], days: [], flights: null, start: 0, at: 0, fpos: -1, traffic: 'rates', month: null, loaded: false, loading: false, err: '', note: '', where: '', filterErr: '' };   // a start time from vice's own data: see the section near the end
const LIVEWX_KEEP = 20 * 60e3;   // a report is used this long after the last time it was received
function liveMetars() { return !VD.start && typeof OPT !== 'undefined' && OPT.liveWx !== false && LIVEWX.metars && LIVEWX.metars[ICAO] && Date.now() - LIVEWX.at < LIVEWX_KEEP ? LIVEWX.metars : null; }
function wxOwn() {
  if (typeof RWYEND === 'undefined') return;
  const id = S.cfg.arr[0] || S.cfg.dep[0] || INFO.runways.start.depart[0], e = RWYEND[id], d = new Date(), p2 = n => String(n).padStart(2, '0');
  const dir = Math.round((((e ? e.hdg : INFO.runways.windIfUnknown || 0) + MAGVAR + 360) % 360) / 10) * 10 || 360;
  const live = liveMetars(), prev = S.wx, had = prev && (prev.own || prev.live || prev.hist);
  const hist = VD.start && VD.metar.length ? vdAt(vdNow()) : null;   // a start time picked from vice's data: the report for that moment
  const raw = hist ? mStrip(hist.raw) : live ? live[ICAO] : `${ICAO} ${p2(d.getUTCDate())}${p2(d.getUTCHours())}51Z ${String(dir).padStart(3, '0')}08KT 10SM FEW250 15/05 A3000`;
  const changed = had && ((prev.rwy && prev.rwy !== id) || !!prev.live !== !!live || !!prev.hist !== !!hist || ((live || hist) && prev.raw !== raw));
  const pa = prev && /^[A-Z]$/.test(prev.atis || '') ? prev.atis : 'A';
  const atis = had ? (changed ? String.fromCharCode(65 + (pa.charCodeAt(0) - 64) % 26) : pa) : 'A';
  if (live) {
    // the real ATIS codes (D-ATIS) where they were received; otherwise the code is this simulator's own
    const da = LIVEWX.atis || {}, all = {}; for (const ap of Object.keys(live)) if (ap !== ICAO) all[ap] = { raw: live[ap], atis: da[ap] ? da[ap].letter : '' };
    S.wx = { own: false, live: true, atis: da[ICAO] ? da[ICAO].letter : atis, atisLive: !!da[ICAO], atisText: da[ICAO] ? da[ICAO].text : '', rwy: id, raw, all };
  }
  else if (hist) S.wx = { own: false, hist: true, atis, rwy: id, raw };
  else S.wx = { own: true, atis, rwy: id, raw };
}
function liveWx(u) {   // from the desktop app: { metars, at, error }
  if (u && u.metars) { LIVEWX.metars = u.metars; LIVEWX.at = u.at; }
  if (u && 'atis' in u) { LIVEWX.atis = u.atis || null; LIVEWX.atisWhy = u.atisWhy || ''; }
  LIVEWX.error = (u && u.error) || '';
  if (!LINK_ON()) wxOwn();
}
function liveWxWant() { const on = typeof OPT !== 'undefined' && OPT.liveWx !== false && !LINK_ON(); if (NATIVE && NATIVE.wx && on !== LIVEWX.on) { LIVEWX.on = on; NATIVE.wx.enable(on); } }
function wxNow() {   // wind and altimeter read from the METAR text
  const raw = S.wx.raw || '', w = /\b(\d{3}|VRB)(\d{2,3})(G\d{2,3})?KT\b/.exec(raw), a = /\bA(\d{4})\b/.exec(raw), q = /\bQ(\d{4})\b/.exec(raw);
  return { wind: w ? w[0] : '', alt: a ? a[1].slice(0, 2) + '.' + a[1].slice(2) : q ? (+q[1] * 0.02953).toFixed(2) : '', metar: raw.split(' RMK')[0], atis: S.wx.atis || '' };
}
function cfgName() { if (MP.client) { const c = S.cfg, a = c.arr.join(' '), d = c.dep.join(' '); c.name = a === d ? a : `${a || 'NONE'}/${d || 'NONE'}`; return; } cfgName_(); }
function cfgName_() { const c = S.cfg, a = c.arr.join(' '), d = c.dep.join(' '); c.name = a === d ? a : `${a || 'NONE'}/${d || 'NONE'}`; if (!LINK_ON()) wxOwn(); }
const LINK_ON = () => typeof LINK !== 'undefined' && LINK.on;
// Runways a type does not use here (airport.json, runways.notFor): kind is 'land' or 'depart'.
const notFor = (kind, type) => (((INFO.runways.notFor || {})[kind] || {})[type]) || [];
// The runway a departure expects before ground says otherwise. Of a parallel pair both departing, the preferred one
// (runways.departPreferred); otherwise departures alternate.
function depRwyFor(d) {
  let D = S.cfg.dep.slice(); if (!D.length) return '';
  if (d && D.length > 1) { const no = notFor('depart', d.type), k = D.filter(r => !no.includes(r)); if (k.length) D = k; }
  for (const [a, b] of Object.entries(INFO.runways.departPreferred || {})) if (D.includes(a) && D.includes(b)) D = D.filter(r => r !== a);
  return D[(S.depTurn = (S.depTurn || 0) + 1) % D.length];
}
const TERMINAL = {}, GATES = {}; // terminal name -> first gate node, all gate nodes
for (const t of AP.terminals) { GATES[t.name] = t.gates; TERMINAL[t.name] = t.gates[0]; }
const GATE = {}, GATE_AT = {}; // gate id -> gate, stand node -> gate
for (const g of AP.gates || []) { GATE[g.id] = g; GATE_AT[g.node] = g; }
// Stands cut off by a closed area (no way left between the stand and A or B) are out of use while it stands: nothing is put on
// them or sent to them.
const GATES_ALL = {}; for (const k of Object.keys(GATES)) GATES_ALL[k] = GATES[k].slice();
function gateCut() {
  for (const k of Object.keys(GATES_ALL)) {
    const ok = GATES_ALL[k].filter(n => { const g = GATE_AT[n]; if (!g || g.push === undefined) return true; const r = !!dijkstra(g.push, m => nodeHasName(m, RING.cw) || nodeHasName(m, RING.ccw), okEdgeBase); g.cutOff = !r; return r; });
    GATES[k] = ok.length ? ok : GATES_ALL[k].slice(); TERMINAL[k] = GATES[k][0];
  }
}
const gateSay = id => 'gate ' + id.split(':')[1];
// what each terminal, cargo ramp and hangar is, and is called on the radio (airport.json, terminals)
const TERMS = INFO.terminals, isPax = term => (TERMS[term] || {}).kind === 'passenger', isCargo = term => (TERMS[term] || {}).kind === 'cargo', isShut = term => !!(TERMS[term] || {}).closed;      // closed for good: the building stays on the map, its gates are not used
const termSay = term => (TERMS[term] || {}).say || String(term || 'the ramp');
// Corrections made in the stand editor: kept on this computer, applied over the airport data each time the sim starts.
const STAND = { open: false, sel: null, pick: false, base: {}, fix: {} };
try { STAND.fix = JSON.parse(localStorage.getItem((APT === ICAO ? KEEP('asdex.stands') : 'asdex.stands.' + APT)) || '{}') || {}; } catch (e) { STAND.fix = {}; }
const STAND_KEYS = ['name', 'hdg', 'pushTo', 'pushHdg', 'startup'];
for (const g of AP.gates || []) { STAND.base[g.id] = { name: g.name, hdg: g.hdg, pushTo: g.pushTo ? g.pushTo.slice() : null, pushHdg: g.pushHdg === undefined ? null : g.pushHdg, startup: g.startup || null, heavy: g.startupHeavy || null }; }
function standApply(g) {   // the data as built, then this computer's corrections
  const b = STAND.base[g.id], f = STAND.fix[g.id] || {}, v = k => (f[k] !== undefined && f[k] !== null ? f[k] : b[k]);
  g.name = String(v('name')); g.hdg = +v('hdg'); const to = v('pushTo'), ph = v('pushHdg');
  // on a charted start up point: the nose goes on the point; dragged anywhere else, the aircraft's middle ends there
  const pt = f.startup && (AP.startups || []).find(s => s.term === g.term && s.id === f.startup); g.startup = pt ? pt.id : f.pushTo ? null : b.startup; g.hdgSet = !!g.startup && f.pushHdg !== undefined; g.startupHeavy = pt || f.pushTo || g.hdgSet ? null : b.heavy;
  if (pt) { g.pushTo = pt.pos.slice(); g.pushHdg = f.pushHdg !== undefined ? +f.pushHdg : pt.hdg; if (!g.pushK) g.pushK = 0.45; } else if (to) { g.pushTo = to.slice(); g.pushHdg = ph === null ? (g.hdg + 180) % 360 : +ph; if (!g.pushK) g.pushK = 0.45; } else { delete g.pushTo; delete g.pushHdg; }
}
for (const g of AP.gates || []) if (STAND.fix[g.id]) standApply(g);
let standOnTwy = () => { };
{
  const segs = [];
  for (const e of AP.graph.edges) if (e[3] === 'twy' && e[2]) for (let k = 0; k + 1 < e[4].length; k++) segs.push([e[4][k], e[4][k + 1]]);
  const distTwy = p => { let best = 1e18; for (const [a, b] of segs) { const ab = [b[0] - a[0], b[1] - a[1]]; const L = ab[0] * ab[0] + ab[1] * ab[1] || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / L)); best = Math.min(best, Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t)); } return best; };
  // a charted start-up point (Terminals 5, 4 and 1) is in the ramp, ramp control's: never a push that needs ground
  standOnTwy = g => { g.atStartup = g.startup || null; g.pushOntoTwy = !g.atStartup && !g.rampPush && distTwy(g.pushTo || AP.graph.nodes[g.push]) < (g.pushTo ? 110 : 150); };
  for (const g of AP.gates || []) standOnTwy(g);
}
const termNames = Object.keys(TERMINAL);
// a stand is taken if something is parked on it or heading for it; shared stands (20A/20/20B, 8X...) block each other
const gateTaken = n => S.targets.some(o => o.phase !== 'gone' && ((o.gate && o.gate.node === n && ['atgate', 'push'].includes(o.phase)) ||
  (o.gateDest && o.gateDest.node === n) || (o.phase === 'parked' && V.dist(o.pos, G.nodes[n]) < 40)));
const gateBusy = n => { const g = GATE_AT[n]; return gateTaken(n) || (g && (g.blocks || []).some(id => GATE[id] && gateTaken(GATE[id].node))); };
// room for this aircraft on the stand beside whatever stands (or is going to stand) next to it
const gateRoom = (n, t) => { const g = GATE_AT[n]; if (!t || !g) return true; const H = hullAt(t, G.nodes[n], g.hdg), way = [];
  if (g.push !== undefined) { const a = G.nodes[g.push], b = G.nodes[n], L = V.dist(a, b), h = hdgOf(V.sub(b, a)); for (let d = 0; d < L; d += 25) way.push(hullAt(t, V.add(a, V.mul(V.sub(b, a), d / L)), h)); }
  return !S.targets.some(o => { if (o === t || o.role === 'veh' || o.phase === 'gone') return false; const og = ['parked', 'atgate', 'push'].includes(o.phase) ? (o.gate || o.gateDest) : o.gateDest; if (!og || og === g || V.dist(G.nodes[og.node], G.nodes[n]) > 330) return false; const Q = hullAt(o, G.nodes[og.node], og.hdg); return hullGap(H, Q) < 8 || way.some(q => hullGap(q, Q) < 4); }); };
// how far this type, standing on that stand, is from the nearest ramp lane's centreline: a big one is not put where it would stick out into the lane
const LANE_ROOM = new Map(); let SPUR_ENDS = null;
const SPURS = () => SPUR_ENDS || (SPUR_ENDS = new Set(AP.gates.filter(g => g.spur).map(g => g.push)));      // a stand's own line in is not a lane others use
const roomWanted = t => (isCargo(t.term) && TERMS[t.term].ramp !== 'own' ? 92 : 60);      // on the cargo ramps the ones going by are wide bodies
const laneRoom = (n, t) => { const g = GATE_AT[n]; if (!t || !g) return 999; const k = n + t.type; if (LANE_ROOM.has(k)) return LANE_ROOM.get(k);
  const H = hullAt(t, G.nodes[n], g.hdg), at = G.nodes[n]; let m = 999; for (const e of G.edges) { if (e.kind !== 'lane' || SPURS().has(e.a) || SPURS().has(e.b)) continue; for (let i = 0; i + 1 < e.pts.length; i++) { const a = e.pts[i], b = e.pts[i + 1]; if (Math.min(V.dist(a, at), V.dist(b, at)) > 400 + V.dist(a, b)) continue; m = Math.min(m, hullGap(H, [a, b, a, b])); } }
  LANE_ROOM.set(k, m); return m; };
// The largest span each stand takes (g.max, apc/facing.py: what is really seen on it). An aircraft only ever goes to one it fits.
const spanOf = t => 2 * hsOf(t), sizeKey = t => { const w = spanOf(t); return w > 240 ? 's' : w > 140 ? 'w' : w > 100 ? 'n' : 'r'; };
const gateFits = (g, t) => !t || !t.type || !g.max || spanOf(t) <= g.max + 2;
const fitGates = (term, t) => { const all = GATES[term] || [], G_ = isPax(term) ? all.filter(n => !GATE_AT[n].remote) : [], L = G_.length ? G_ : all, F = L.filter(n => gateFits(GATE_AT[n], t)); /* a passenger flight is never on a hard stand */ if (F.length) return F; const m = Math.max(...L.map(n => GATE_AT[n].max || 0)); return L.filter(n => (GATE_AT[n].max || 0) === m); };
const freeGate = (term, t) => { const fits = fitGates(term, t), free = fits.filter(n => !gateBusy(n)), fit = free.filter(n => laneRoom(n, t) >= roomWanted(t)), room = fit.filter(n => gateRoom(n, t)), next = room.length ? room : free.filter(n => gateRoom(n, t)), all = next.length ? next : free; const c = all.filter(n => !GATE_AT[n].remote); let f = c.length ? c : all;
  if (f.length) { if (t && t.type) { const k = sizeKey(t), al = AL_GATES[t.al], usual = al ? free.filter(n => al[GATE_AT[n].id] && gateRoom(n, t)) : [];
    if (usual.length) return pickW(usual, n => al[GATE_AT[n].id] * (0.1 + (GATE_AT[n].mix ? GATE_AT[n].mix[k] || 0 : 1)));      // the airline's own gates, as often as it uses each
    const own = f.filter(n => GATE_AT[n].mix && (GATE_AT[n].mix[k] || 0) >= 0.15); if (own.length) f = own; else { const m = Math.min(...f.map(n => GATE_AT[n].max || 0)); f = f.filter(n => (GATE_AT[n].max || 0) === m); } } return rnd(f); }      // where its size usually goes, or the smallest that takes it
  // every stand taken: the aircraft parked there longest has gone (towed off), and its stand is the one
  const old = S.targets.filter(o => o.phase === 'parked' && !o.tagged && o.gateDest && fits.includes(o.gateDest.node)).sort((x, y) => x.parkedAt - y.parkedAt)[0];
  if (old) { old.phase = 'gone'; return old.gateDest.node; } return undefined; };
// What stands on a stand (or across it, on one that shares its ground) and is not on its way off it.
const onGate = (t, g) => S.targets.find(o => o !== t && ((['atgate'].includes(o.phase) && o.gate && (o.gate === g || (g.blocks || []).includes(o.gate.id))) || (o.phase === 'parked' && o.gateDest && (o.gateDest === g || (g.blocks || []).includes(o.gateDest.id)))));
// Ramp control's plan for an arrival: its gate is set while it is still on final, and changed if that one is still taken when it lands and another is open.
function planGate(t) {
  if (t.gateDest && (t.gateDest.term !== t.term || onGate(t, t.gateDest))) { const n = freeGate(t.term, t); if (n !== undefined) t.gateDest = GATE_AT[n]; }
  if (!t.gateDest) { const n = freeGate(t.term, t) ?? nextGate(t.term, t); t.gateDest = n !== undefined ? GATE_AT[n] : null; }
}
// Nothing open that it fits: it is planned on the one that opens next, and holds for it as it would for any gate still taken.
const nextGate = (term, t) => { const F = fitGates(term, t), on = n => S.targets.find(o => o.gate === GATE_AT[n] && o.role === 'dep' && ['atgate', 'push', 'ready'].includes(o.phase)), k = n => { const o = on(n); return S.targets.some(x => x !== t && x.role === 'arr' && x.gateDest === GATE_AT[n]) ? 1e9 : !o ? 5e8 : o.phase !== 'atgate' ? 0 : o.rampPushAt || o.readyCallAt || o.tagAt || 1e8; }; return F.slice().sort((a, b) => k(a) - k(b))[0]; };
const termFor = t => TERMINAL[t] !== undefined && !isShut(t) ? t : rnd(termNames.filter(t => (INFO.overflowTerminals || [INFO.defaultTerminal]).includes(t)));

// Frequencies and positions (airport.json, positions). The towers with runways of their own answer for those.
const mhz = f => String(+f).includes('.') ? String(+f) : (+f).toFixed(1), TWR_POS = INFO.positions.filter(p => p.runways).map(p => ({ id: p.id, name: p.name, freq: p.freq, rwys: p.runways }));
const FREQ = { gnd: mhz((INFO.positions.find(p => /Ground/.test(p.radio) && p.staffed) || INFO.positions[0]).freq), dep: mhz((INFO.departure || {}).freq || '0'), twr: id => mhz((TWR_POS.find(p => p.rwys.some(r => r.split('/').includes(id))) || TWR_POS[0]).freq) };
// How a frequency is said on the air: tower 119.1 is "nineteen one", ground 121.9 is "point nine"
const freqSay = f => { const [a, b] = String(f).split('.'); return f === FREQ.gnd && a === '121' ? `point ${b}` : `${a.slice(1)}.${b}`; };
const rwSay = id => (/[LRC]$/.test(id) ? id : 'runway ' + id);      // a runway in a short readback: "four left"
const CALLUP = new RegExp(`^(${RN} )?(Ground|Tower), `), TO_GND = new RegExp(`^(${RN} )?Ground, `);
const partOfDay = () => { const h = +new Intl.DateTimeFormat('en-US', { timeZone: INFO.timeZone, hour: 'numeric', hourCycle: 'h23' }).format(simNow()) % 24; return h >= 4 && h < 12 ? 'morning' : h >= 12 && h < 18 ? 'afternoon' : 'evening'; };
// The first call on a frequency: now and then with a greeting
function callUp(t, who) { const h = t._hi || (t._hi = {}), first = !h[who]; h[who] = true; return `${Math.random() < 0.5 ? RN + ' ' : ''}${who}, ${first && Math.random() < 0.4 ? 'good ' + partOfDay() + ', ' : ''}${t.cs}${wakeSay(t)}`; }
const signOff = () => (Math.random() < 0.3 ? `, ${anyOf('good day', 'have a good one', 'have a good ' + (partOfDay() === 'evening' ? 'night' : 'day'))}` : '');
const withAtis = () => { const l = PHON[S.wx.atis || '']; return l ? ' with ' + l[0] + l.slice(1).toLowerCase() : ''; };
// a line in Messages from the simulator itself (the vice link, mostly): shown, never spoken
function sysNote(text) { if (!text) return; S.radio.push({ t: S.t, from: '', text, sys: true }); if (S.radio.length > 150) S.radio.shift(); renderRadio(); }
// REPLYING is above zero while a pilot is answering an instruction just given: that answer goes out before anything
// another pilot was waiting to say, the way a readback does on a real frequency.
let REPLYING = 0;
// Everything a pilot reads back to one transmission goes out as one transmission, with the callsign once at the end (as vice
// does it). A call the pilot then makes on another frequency ("Kennedy Tower, ... holding short") stays a call of its own.
let RB_JOIN = null;
function rbFlush(j) {
  if (j.parts.length) {
    const strip = p => p.replace(new RegExp('[,.]? ?' + j.cs + '[.?]?$'), '').replace(/[.,]$/, ''), low = p => (/^(We|I|Runway|Taxi|Tower|Ground|Departure|IMC|[A-Z]{2,})\b/.test(p) || p.startsWith(RN + ' ') ? p : p[0].toLowerCase() + p.slice(1));
    const once = new Set(), uniq = p => p.split(', ').filter(c => { const k = c.toLowerCase().trim(); if (!/^(hold|cross|continue|runway|follow|give way|contact|tower|ground|line up)\b/.test(k)) return true; if (once.has(k)) return false; once.add(k); return true; }).join(', ');
    const moving = j.parts.some(p => /taxi (via|left|right)|\bto (the (ramp|gate|hangar|hardstand)|Terminal)|^(Continue )?(left |right )?[A-Z]{4,}\b|^(Runway )?\d{1,2}[LRC]?\b.*(, | via )|^Cross \d|cross (runway )?\d|^Follow/.test(p));
    if (j.parts.length > 1) j.parts = j.parts.filter(p => !(moving && /^Continue taxi\b/i.test(p)));                 // told a route and to continue: one thing, said once
    const parts = j.parts.map(strip).map(uniq).filter(Boolean), named = j.parts.some(p => p.includes(j.cs));
    let text = j.parts.length === 1 ? j.parts[0] : parts.map((p, n) => (n ? low(p) : p)).join(', ') + (named ? ', ' + j.cs : '') + '.';
    if (j.slip && !saysNo(text)) { const q = S.targets.find(x => x.cs === j.cs); text = (q && slipText(q, text)) || text; }
    REPLYING++; MP.rpos = j.pos || null; try { radio(j.cs, text); } finally { REPLYING--; MP.rpos = null; }
  }
  for (const [cs, text] of j.after) radio(cs, text);
}
// How long the crew takes before it answers, in seconds: anywhere between the two (Settings, Pilot voices), as vice does for its pilots' delays
const RB_WAIT = { lo: 0, hi: 0, due: 0 };
function rbLater(j) {
  const s = RB_WAIT.lo + Math.random() * (RB_WAIT.hi - RB_WAIT.lo); if (!NATIVE || s < 0.05 || !(j.parts.length || j.after.length)) { rbFlush(j); return; }
  RB_WAIT.due++; setTimeout(() => { RB_WAIT.due--; rbFlush(j); }, s * 1000 / Math.max(1, S.rate));
}
// Only aircraft on this position's frequencies are heard: not one still with approach, one handed to departure, or one with ramp
// control or shut down at its gate. (An answer to an instruction just given always comes.)
function onFreq(cs) {
  const t = S.targets.find(x => x.cs === cs && x.phase !== 'gone'); if (!t || t.role === 'veh') return true;
  if (t.phase === 'parked' || t.phase === 'coast') return false;
  if (t.role === 'arr' && (t.phase === 'final' || t.phase === 'goaround') && !t.onTwr) return false;
  return !(t.onDep && ['climb', 'goaround', 'takeoff'].includes(t.phase));
}
let MUTE = false;
// While you are talking, or the pilot you spoke to has yet to read back, nobody else calls: they wait for a gap, on screen as well.
// ---------------------------------------------------------------- several controllers
// One copy of the app hosts and runs the traffic; the others sign on to it and are shown it. Each works some of the staffed positions (airport.json,
// positions): Ground, and the tower positions with their runways. Whoever works a position hears the pilots on its frequency and only he can talk
// to them. The host works every position nobody else has.
const POS = INFO.positions.filter(p => p.staffed), GND_POS = (POS.find(p => !p.runways) || POS[0]).id;
const twrPosOf = rwy => (POS.find(p => p.runways && p.runways.some(r => r.split('/').includes(rwy))) || POS.find(p => p.runways) || POS[0]).id;
const MP = { on: false, client: false, id: 'host', name: '', mine: new Set(POS.map(p => p.id)), own: {}, guests: new Map(), ctl: null, rpos: null, n: 0, sent: 0, last: new Map(), inq: [], who: [], said: new Map() };
const works = pos => !MP.on || !pos || MP.mine.has(pos), covers = (ctl, pos) => !MP.on || !pos || (MP.own[pos] || 'host') === ctl;
function posOf(t) {      // whose frequency it is on
  if (!t || !t.cs) return null;
  if (t.arff) { const g = FIRE.G.find(x => x.trucks.includes(t)), r = g && (g.at ? g.at.r.ids[0] : g.phase !== 'home' && !isGoneAc(g.ac) && RWYEND[g.ac.rwy] ? g.ac.rwy : null); return r ? twrPosOf(r) : GND_POS; }
  if (t.role === 'veh') return t.ops && (t.stopReason || '').startsWith('hs:') && t._hsRwy ? twrPosOf(t._hsRwy.ids[0]) : GND_POS;
  if (t.tow) return GND_POS;
  if (t.role === 'arr') return ['final', 'rollout', 'goaround'].includes(t.phase) || (['exit', 'clear'].includes(t.phase) && !t.onGnd) ? twrPosOf(t.rwy) : GND_POS;
  return t.onTwr || ['lineup', 'lined', 'takeoff', 'climb'].includes(t.phase) ? twrPosOf(t.rwy) : GND_POS;
}
// And while one pilot is being heard, or his voice is still being made (slow on some computers), the next one waits; after a call that wants
// an answer from you there is a gap to give it in.
const WAITING = [], freqBusy = () => !!NATIVE && (pttBusy() || VOICE.playing || RB_WAIT.due > 0 || performance.now() < Math.max(VOICE.clearAt || 0, VOICE.gapTo || 0));
// After a pilot calls, the others leave the frequency to you until you have answered, or for ANSWER_MS if you do not. Said at once whatever is waiting:
// a go-around, an emergency, and an aircraft about to land with no clearance; those wait only for whoever is talking.
const ANSWER_MS = 15000, URGENT = /going around|cleared to land\?$|^(mayday|pan.?pan)|\b(mayday|pan.?pan)\b|we have to land|emergency aircraft/i;
const calledYou = text => { VOICE.gapTo = performance.now() + (VOICE.on && VOICE.ok ? 0 : text.length * 60) + ANSWER_MS / Math.max(1, S.rate); }, answered = () => { VOICE.gapTo = 0; };
const talking = () => !!NATIVE && (pttBusy() || VOICE.playing || RB_WAIT.due > 0 || performance.now() < (VOICE.clearAt || 0));
setInterval(() => { while (WAITING.length && !(URGENT.test(WAITING[0][1]) ? talking() : freqBusy())) { const [f, x, at, ph] = WAITING.shift(), t = ph && S.targets.find(o => o.cs === f && o.phase !== 'gone'); if (ph ? t && sameWait(ph, t) : S.t - at < 60 && !(/cleared to land\?$/.test(x) && S.targets.some(o => o.cs === f && o.phase !== 'gone' && (o.landClr || o.phase !== 'final')))) radio(f, x); } }, 300);
function waitTurn(from, text) {      // one that already has something to say says it all in one go
  if (URGENT.test(text)) { for (let k = WAITING.length - 1; k >= 0; k--) if (WAITING[k][0] === from) WAITING.splice(k, 1); const k = WAITING.findIndex(q => !URGENT.test(q[1])); WAITING.splice(k < 0 ? WAITING.length : k, 0, [from, text, S.t, null]); return; }      // to the front, and in place of anything it had to say before
  const w = WAITING.find(q => q[0] === from), t = S.targets.find(o => o.cs === from && o.phase !== 'gone'), ph = t && ASKS.test(text) && !NOT_ASK.test(text) ? t.phase : null;
  if (!w || CALLUP.test(text)) { if (!w || w[1] !== text) WAITING.push([from, text, S.t, ph]); return; }
  const more = text.replace(new RegExp('^' + from + ', '), ''); if (!w[1].includes(more.replace(/\.$/, ''))) w[1] = w[1].replace(/\.$/, '') + ', ' + more; if (ph) w[3] = ph;
}
// a call that wants an answer from you; it is made again if none comes
const ASKS = /ready (to|for)|request|if that works|clear of \d.*, (for|request)|\bwith [A-Z][a-z-]+\.$/, NOT_ASK = /holding short|mile final|ready to continue|cleared|going around/;
// at its own departure runway it says so once, and then waits: it is not going anywhere without you
const atOwnRwy = (from, text) => { const t = /holding short runway|ready for/.test(text) && S.targets.find(o => o.cs === from && o.phase !== 'gone'); return !!t && t.role === 'dep' && !!t.rwy && (text.includes('runway ' + t.rwy) || t.phase === 'holding'); };
// Airborne and still with the tower: after a while the crew asks, and asks again.
function askDeparture(t) {
  if (!['climb', 'goaround'].includes(t.phase) || t.onDep || !t.cs || t.alt < 600 || (t.role === 'arr' && !t.onTwr)) { if (t._dq && !['climb', 'goaround'].includes(t.phase)) t._dq = null; return; }
  const q = t._dq || (t._dq = { alt: 1900 + Math.random() * 900, n: 0, next: 0 }); if (t.alt < q.alt || S.t < q.next || q.n >= 4) return;
  const n = q.n++; q.next = S.t + 40 + Math.random() * 20;
  radio(t.cs, n ? `${RN} Tower, ${t.cs}, ${anyOf('still with you, should we go to departure', 'did you want us over to departure', 'do you want us on departure')}?` : `${t.cs}, ${anyOf('do you want us to switch to departure', 'should we go to departure', 'are we going over to departure', 'okay to switch to departure')}?`);
}
// Now and then a crew has something of its own to say, one or two an hour in all, and only what fits what it is doing: the ride or birds, a gate that is
// not open, a delay before it can go, a flight that has to go back in. What it says holds: it does not take the runway before it is ready.
const inWords = n => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][n] || String(n);
const CREW = { next: 0, t: 0 };
function notYet(t, rb) {
  if (t.goBack) { rb(`Unable, we need to go back to the gate, ${t.cs}.`); return true; } if (t.birds > S.t) { rb(`Unable, still waiting on the birds, ${t.cs}.`); return true; }
  const w = t.wait; if (!w || (w.at ? +simNow() >= w.at - (w.rel ? 2 : 5) * 60e3 : S.t >= w.until)) return false;
  const m = Math.max(1, Math.round((w.until - S.t) / 60)); rb(w.rel ? `Unable, we're released at ${w.z}, ${t.cs}.` : w.z ? `Unable, our wheels up time is ${w.z}, ${t.cs}.` : `Unable, we still need about ${m} minute${m > 1 ? 's' : ''} to burn fuel, ${t.cs}.`); return true;
}
function crewSay(t, kind) {
  const g = mWind(S.wx.raw || ''), ownWay = t.role === 'dep' && !t.link && !t.viceDep && !LINK.on && t.phase === 'taxi' && !t.rampSelf && !t.onTwr && !t.wait && !t.goBack && t.taxiSpec && t.taxiSpec.kind === 'rwy' && t.gs > 3;
  if (kind === 'ride') { if (!g || !(g.gust || g.spd >= 18)) return ''; const c = anyOf('light to moderate chop', 'moderate chop', 'light chop, occasional moderate');
    if (t.phase === 'final' && t.onTwr && t.alt > 450 && t.alt < 950) return `${t.cs}, ${c} on final, from about two thousand down to ${inWords(Math.floor(t.alt / 100))} hundred.`; if (t.phase === 'climb' && !t.onDep && t.role === 'dep' && t.alt > 700) return `${t.cs}, ${c} on the climbout.`; return ''; }
  if (kind === 'birds') { if (t.phase === 'exit' && t.role === 'arr' && !t.onGnd) return `${t.cs}, ${anyOf('there were some birds crossing the runway as we touched down', `we had a few birds on ${rwSay(t.rwy)} during the rollout`)}.`;
    if (t.phase === 'climb' && !t.onDep && t.role === 'dep' && t.alt < 700) return `${t.cs}, flock of birds off the departure end of ${rwSay(t.rwy)}, about ${inWords(Math.max(2, Math.round(t.alt / 100)))} hundred feet.`; return ''; }
  if (kind === 'gate') { const o = t.role === 'arr' && t.phase === 'taxi' && !t.hold && t._cause === 'ramp' && t._hold0 !== undefined && S.t - t._hold0 > 150 ? rampBusyFor(t) : null; return o ? `${callUp(t, 'Ground')}, ${gateWhy(t, o)}.` : ''; }
  if (kind === 'burn') { if (!ownWay || !t.pathCum || pathRemainingTo(t, t.path.length - 1) < 5000) return ''; const m = anyOf(5, 8, 10); t.wait = { until: S.t + m * 60 }; return `${t.cs}, we're a little over our takeoff weight, we'll need about ${m} minutes to burn some fuel.`; }
  if (kind === 'time') { if (!ownWay || !t.pathCum || pathRemainingTo(t, t.path.length - 1) < 5000 || IDS.rel.some(r => r.cs === t.cs && !r.done)) return ''; const m = 14 + Math.floor(Math.random() * 12), z = new Date(+simNow() + m * 60e3).toISOString().slice(11, 16).replace(':', ''); t.wait = { until: Infinity, z, at: +simNow() + m * 60e3 }; return `${t.cs}, we just got a new wheels up time, ${z} Zulu.`; }
  if (kind === 'back') { if (!ownWay) return ''; t.goBack = true; return `${t.cs}, ${anyOf('we have a maintenance issue', 'company needs us back', "we've got a passenger issue")}, request taxi back to the gate.`; }
  return '';
}
// A runway check, every few hours: an operations vehicle goes to a runway in use, holds short, asks for it, runs the length of it and says when it is off.
function inspectBegin() {
  const ids = [...new Set([...S.cfg.dep, ...S.cfg.arr])].filter(r => RWYEND[r] && !RWYEND[r].rwy.closed), V_ = S.targets.filter(t => t.ops && !isUnit(t) && t.phase !== 'gone' && !t.inspect && !t.opsPark && !t.opsAside && !t.opsHeld && !t.opsCrossing && !(t.stopReason || '').startsWith('hs:') && t.path);
  for (const id of ids.sort(() => Math.random() - 0.5)) for (const t of V_.sort((a, b) => V.dist(a.pos, RWYEND[id].start) - V.dist(b.pos, RWYEND[id].start)).slice(0, 2)) if (opsVia(t, { via: ['@' + id], holds: [id], cross: [] })) { t.inspect = { id, r: RWYEND[id].rwy, at: S.t, on: false }; return true; }
  return false;
}
function inspectStep(t) {
  const I = t.inspect, on = inPoly(t.pos, I.r.poly); if (on) { I.on = true; return; }
  if (I.on) { t.inspect = null; radio(t.cs, `${RN} Tower, ${t.cs}, clear of runway ${I.id}, inspection complete, ${anyOf('no findings', 'runway looks good')}.`); } else if (S.t - I.at > 2400 || !(t.path && goesAlong(t, I.r))) t.inspect = null;
}
// Now and then, an hour or so apart, a crew gets a readback wrong or does not hear a call at all (Settings). The number heard back is the one to listen for:
// most put it right themselves; a wrong heading is flown until it is corrected.
const SLIP = { next: 0 };
function slipDue(t, cmds) { return OPT.slips !== false && SLIP.next > 0 && S.t >= SLIP.next && t.role !== 'veh' && !t.tow && !cmds.some(c => /^(HP|DLY|GA|CTC|CLUAW|UP|AGAIN|RBH|ROGER|STBY|ALIGN|CALLSIGN|POS)\b/.test(c)); }
function slipText(t, text) {
  const opts = [], other = id => { const o = { L: 'R', R: 'L' }[id.slice(-1)], x = id.slice(0, -1) + o; return o && RWYEND[x] ? x : null; };
  const m = /\b(\d{1,2}[LR])\b/.exec(text), h = /\bheading (\d{3})\b/.exec(text), hs = /, hold short (?:runway )?\d{1,2}[LRC]?(?=,)/.exec(text);
  if (m && other(m[1])) { const w = other(m[1]); opts.push(() => text.replace(m[1], `${w}, ${anyOf('correction', 'sorry')}, ${m[1]}`), () => text.replace(m[1], w)); }
  if (hs) opts.push(() => text.replace(hs[0], ''));
  if (h && t.twrHdg) opts.push(() => { const w = String((+h[1] + (Math.random() < 0.5 ? 10 : -10) + 359) % 360 + 1).padStart(3, '0'); t.twrHdg.h = +w; t.dp = null; return text.replace('heading ' + h[1], 'heading ' + w); });
  if (!opts.length) return null; SLIP.next = S.t + 2400 + Math.random() * 3000; return rnd(opts)();
}
function crewCalls() {
  for (const t of S.targets) {
    if (t.rampQ && S.t >= t.rampQ) { t.rampQ = 0; if (t.role === 'arr' && ['clear', 'taxi', 'holding'].includes(t.phase)) { const o = rampBusyFor(t); radio(t.cs, `${t.cs}, ${o ? gateWhy(t, o) : anyOf("ramp says our gate's open", 'gate is open, ramp can take us')}.`); } }
    if (t.wait && t.wait.at && +simNow() > t.wait.at + 5 * 60e3) { const z = t.wait.z; t.wait = null; if (t.role === 'dep' && ['ready', 'taxi', 'holding'].includes(t.phase)) radio(t.cs, `${t.cs}, we've missed our wheels up time of ${z}, request a new one.`); }
    if (t.birds && S.t >= t.birds) { t.birds = 0; if (t.phase === 'lined') radio(t.cs, `${t.cs}, birds are clear, ready to go.`); }
    if (t.wait && !t.wait.z && S.t >= t.wait.until) { t.wait = null; if (t.role === 'dep' && ['taxi', 'holding'].includes(t.phase)) radio(t.cs, `${t.cs}, ready to go now.`); }
  }
  if (S.t < (CREW.t || 0) - 5 || !CREW.birds) { CREW.birds = S.t + 1800 + Math.random() * 7200; CREW.insp = S.t + 3600 + Math.random() * 7200; SLIP.next = S.t + 600 + Math.random() * 1800; }
  if (opsOn() && OPT.crew !== false && S.t >= CREW.insp) CREW.insp = S.t + (inspectBegin() ? 10800 + Math.random() * 7200 : 120);
  for (const t of S.targets) if (t.inspect) inspectStep(t);
  if (OPT.crew === false) return; if (S.t < CREW.t - 5 || !CREW.next) CREW.next = S.t + 600 + Math.random() * 1500; CREW.t = S.t; if (S.t < CREW.next) return;
  const kinds = ['ride', 'ride', 'birds', 'birds', 'gate', 'burn', 'time', 'back'].sort(() => Math.random() - 0.5).slice(0, 3), T = S.targets.filter(t => t.cs && !t.tow && t.role !== 'veh' && !t._crew && t.tagged && onFreq(t.cs)).sort(() => Math.random() - 0.5);
  for (const k of kinds) for (const t of T) { const x = crewSay(t, k); if (!x) continue; t._crew = true; CREW.next = S.t + 1500 + Math.random() * 1500; radio(t.cs, x); return; }
}
function askAgain() {
  crewCalls(); brakeCalls(); emStep(); flwStep();
  for (const t of S.targets) askDeparture(t);
  for (const t of S.targets) { const a = t._ask; if (!a || S.t < a.next) continue;
    if (!sameWait(a.phase, t) || (a.phase === 'taxi' && t.role === 'dep' && t.phase === 'taxi' && !t.rampSelf && /with [A-Z]|ready to taxi/.test(a.text)) || (a.gs < 1 && t.gs > 5) || t.phase === 'gone' || a.n >= 8) { t._ask = null; continue; }
    if (!onFreq(t.cs)) { a.next = S.t + 20; continue; }
    const n = a.n; radio(t.cs, a.text); if (t._ask) t._ask.n = n + 1; }
}
// A tug is called by whose aircraft it has ("JetBlue Tug 3"); its data tag is just TUG3.
const tugName = (cs, text) => { const t = S.targets.find(o => o.cs === cs), al = t && t.al && CALLSIGN_SAY[t.al]; return al ? text.replace(new RegExp('\\b' + cs + '\\b', 'g'), `${al} Tug ${cs.slice(3)}`) : text; };
const unTug = text => { text = text.replace(/\bhard ?stands?\b(,? (?:hotel|h|alpha|bravo|charlie|delta|echo)?[ -]?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|sixty (?:two|three))?[ab]?)?(?=,? |$)/gi, (m, x) => (x && /\bvia\b/.test(x) ? m : 'hardstand')); for (const l of TOW.lines) { const n = CALLSIGN_SAY[l.al]; if (n) text = text.replace(new RegExp('\\b' + n.replace(/([a-z])([A-Z])/, '$1 ?$2') + ',? (?=tug\\b)', 'gi'), ''); } return text; };
const saysNo = x => /\bunable\b/i.test(x) || /minimum we can do/i.test(x) || /^(Say again|Standing by|Which taxiway|Say the taxiway|Confirm|Verify|Negative)/.test(x);
// ---------------------------------------------------------------- what the weather does: to a runway, and a little to every aircraft
// From the METAR in use. A wet runway stops an aircraft a little less well, snow and ice less again; crews taxi slower on it; a hot day makes a longer takeoff
// roll and a cold one a shorter; a wind down the runway takes from the speed over the ground. All of it is slight, about the figures measured at Kennedy,
// which are for a dry day at 15 degrees with 8 knots on the nose. rank is how bad the braking is (7110.65 3-3-4): crews report it only from "good to medium" on.
const BRAKING = ['good', 'good to medium', 'medium', 'medium to poor', 'poor'];
const WXP = { raw: null, v: null }, clampTo = (x, a, b) => Math.max(a, Math.min(b, x));
function wxPerf() {
  const raw = S.wx.raw || ''; if (WXP.v && WXP.raw === raw) return WXP.v; const o = { rank: 0, brake: 1, taxi: 1, roll: 1, wind: null }, body = ' ' + raw.split(' RMK')[0] + ' ';
  const T = /\s(M)?(\d{2})\/(?:M?\d{2})?\s/.exec(body), temp = T ? (T[1] ? -1 : 1) * +T[2] : null, worse = (rank, brake, taxi) => { o.rank = Math.max(o.rank, rank); o.brake = Math.min(o.brake, brake); o.taxi = Math.min(o.taxi, taxi); };
  for (const m of body.matchAll(/\s([+-])?(MI|BC|PR|DR|BL|SH|TS|FZ)?((?:DZ|RA|SN|SG|IC|PL|GR|GS|UP)+)(?=\s)/g)) {
    const k = m[1] === '-' ? 0 : m[1] === '+' ? 2 : 1;
    if (m[2] === 'FZ') worse(k + 2, [0.8, 0.76, 0.7][k], [0.8, 0.75, 0.7][k]);
    else if (/SN|SG|PL|GS|IC/.test(m[3])) { if (temp !== null && temp > 2) worse(k === 2 ? 2 : k === 1 ? 1 : 0, [0.94, 0.88, 0.82][k], [0.95, 0.9, 0.85][k]); else worse(k + 1, [0.88, 0.82, 0.76][k], [0.88, 0.82, 0.76][k]); }
    else worse(k === 2 ? 1 : 0, [0.96, 0.93, 0.88][k], [0.98, 0.96, 0.92][k]);
  }
  const vis = raw ? mVis(raw) : null; if (vis !== null && vis < 0.5) o.taxi *= 0.88;
  if (temp !== null) o.roll = 1 + clampTo((temp - 15) * 0.006, -0.1, 0.13); if (o.rank > 1) o.roll *= 1.05;
  o.wind = raw ? mWind(raw) : null; WXP.raw = raw; return (WXP.v = o);
}
// knots over the ground to add for the wind along that runway: less into a wind stronger than usual, more with none or one behind
function windKt(rwy) { const w = wxPerf().wind, e = RWYEND[rwy]; if (!w || !e) return 0; return clampTo((8 - (w.vrb ? 0 : w.spd * Math.cos((w.dir - e.hdg) * Math.PI / 180))) * 0.7, -12, 6); }
// Braking action, from the crews that have just landed: the first one down when there is something to report, when it has changed, and about one in five after that.
const BRK = { by: {} };
const brakeWord = t => { if (t._brkW !== undefined) return t._brkW; const r = wxPerf().rank, u = Math.random(); return (t._brkW = BRAKING[r ? clampTo(r + (u < 0.2 ? -1 : u > 0.85 ? 1 : 0), 0, 4) : 0]); };
function brakeNote(t) {
  const w = brakeWord(t), n = BRAKING.indexOf(w); BRK.by[t.rwy] = { word: w, at: S.t, rank: wxPerf().rank };
  if (n) idsMsg(n > 1 ? 2 : 1, `BRAKING ACTION ${w.toUpperCase()} RWY ${t.rwy}, ${t.type || 'UNKNOWN TYPE'}`);
}
function brakeCalls() {
  const r = wxPerf().rank; if (!r) return; for (const k of Object.keys(BRK.by)) if (BRK.by[k].at > S.t) delete BRK.by[k];
  for (const t of S.targets) {
    if (t.role !== 'arr' || t.link || t.tow || !['exit', 'clear'].includes(t.phase) || !t.touch || t._brkSaid || t.gs > 40 || !onFreq(t.cs)) continue; t._brkSaid = true;
    const L = BRK.by[t.rwy]; if (!t._brkAsk && (OPT.crew === false || (L && L.rank === r && S.t - L.at < 1500 && Math.random() > 0.2))) continue;
    brakeNote(t); radio(t.cs, `${t.cs}, braking action ${brakeWord(t)}${t._brkAsk ? '' : anyOf('', ` on ${rwSay(t.rwy)}`)}.`);
  }
}
// ---------------------------------------------------------------- emergencies
// The same kinds, in the same stages, and set the same way as in vice: so many an hour (none unless you ask for some), or one you pick, started now. An emergency comes to
// an aircraft on the tower's frequency, or an arrival about to call. Each stage is something the crew says and what it then does: level off, run a
// checklist, wait somewhere, come back, want the equipment out, declare. on: dep, a departure just off the runway; arr, an arrival; apr, one already on final with the tower.
// One that needs time leaves the final (or the departure) and flies a holding pattern beside the final until it is ready, then comes in to land.
const EMK = [
  { id: 'elec', name: 'Electrical failure', on: ['dep'], w: 1, s: [{ say: ['we have an electrical failure', "we've lost part of our electrics"], stop: 1, chk: 1, delay: 1, min: [5, 10] }, { say: ["we've done what we can with it"], ret: 1 }] },
  { id: 'gearup', name: 'Gear will not retract', on: ['dep'], w: 1, s: [{ say: ["our gear hasn't come up all the way", 'we have a gear disagree light'], stop: 1, chk: 1, delay: 1, min: [5, 10] }, { say: ['we still have the gear problem'], ret: 1, equip: 1 }] },
  { id: 'geardn', name: 'Gear will not extend', on: ['apr'], w: 1.5, s: [{ say: ["we don't have three green", "our gear isn't coming down"], chk: 1, delay: 1, min: [7, 12] }, { say: ["we've put the gear down by hand, we'd like the longest runway"], equip: 1 }] },
  { id: 'fuel', name: 'Minimum fuel', on: ['arr'], w: 2, s: [{ say: ['minimum fuel'] }, { late: 1, dec: 1, say: ["we're now fuel critical, we need to come straight back in"] }] },
  { id: 'hyd', name: 'Hydraulic failure', on: ['arr'], w: 1, s: [{ say: ["we've lost a hydraulic system"], chk: 1, delay: 1, min: [4, 8] }, { dec: 1, say: ["we didn't get the hydraulics back"], equip: 1 }] },
  { id: 'flaps', name: 'Flaps stuck', on: ['arr'], w: 1.5, s: [{ say: ['our flaps are stuck', 'we have a flap problem'], chk: 1, delay: 1, min: [3, 6] }, { say: ["we only have part of the flaps, we'll be fast over the threshold"], fast: 18, equip: 1 }] },
  { id: 'slats', name: 'Slat failure', on: ['dep'], w: 0.8, s: [{ say: ['our slats have failed', 'we have a slat problem'], ret: 1 }] },
  { id: 'fire', name: 'Engine fire', on: ['arr', 'dep'], w: 0.5, s: [{ dec: 1, say: ['we have a fire light on the number one engine', 'we have a fire light on the number two engine', 'we have an engine fire'], equip: 1, ret: 1 }] },
  { id: 'smoke', name: 'Cargo smoke', on: ['arr', 'dep'], w: 0.7, s: [{ say: ['we have a cargo smoke light, stand by while we look at it'], min: [2, 4] }, { dec: 1, say: ['the smoke light is still on, we need to be on the ground as soon as we can'], equip: 1, ret: 1 }] },
  { id: 'med', name: 'Medical', on: ['arr', 'dep'], w: 1, s: [{ say: ["we have a sick passenger, we'd like paramedics to meet us at the gate", "we have a medical emergency on board, we'd like medics at the gate"], ret: 1 }] },
  { id: 'nav', name: 'Navigation failure', on: ['arr', 'dep'], w: 1, s: [{ say: ["we've lost our navigation"], chk: 1, delay: 1, nav: 1, min: [8, 15] }, { say: ['our navigation is back'], done: 1 }] },
  { id: 'bird', name: 'Bird strike, carries on', on: ['dep'], w: 1.5, s: [{ say: ['we hit a bird on the way up', 'we took a bird'], stop: 1, chk: 1, min: [3, 6] }, { say: ["everything looks normal, we'll continue"], done: 1 }] },
  { id: 'birdret', name: 'Bird strike, comes back', on: ['dep'], w: 1.5, s: [{ say: ['we hit several birds', 'we took a few birds'], stop: 1, chk: 1, delay: 1, min: [3, 6] }, { say: ["we'd like to have it looked at"], ret: 1 }] },
  { id: 'engine', name: 'Engine failure', on: ['arr', 'dep'], w: 0.3, s: [{ dec: 1, say: ["we've shut down an engine", "we've lost the number two engine"], ret: 1 }] },
  { id: 'pipe', name: 'Engine duct overheat', on: ['dep'], w: 0.5, s: [{ dec: 1, say: ['we have an engine overheat light'], equip: 1, ret: 1 }] },
  { id: 'trim', name: 'Runaway trim', on: ['dep'], w: 0.5, s: [{ dec: 1, say: ['our trim ran away on us'], equip: 1, ret: 1 }] },
];
const EMG = { next: 0, t: 0, want: null, note: '' };
const emRate = () => (LINK.on || MP.client ? 0 : clampTo(+OPT.emRate || 0, 0, 20));
function emPlan() { const r = emRate(); EMG.next = r ? S.t + Math.max(300, -Math.log(1 - Math.random() * 0.95) * 3600 / r) : 0; EMG.t = S.t; }
// can this one have it now?
function emFits(K, t) {
  if (t.em || t.link || t.viceDep || t.tow || t.role === 'veh' || !t.cs || t.phase === 'gone') return false;
  if (K.id === 'med' && t.role === 'dep' && t.phase === 'taxi') return !t.rampSelf && !t.onTwr && !t.wait && !t.goBack && !!t.taxiSpec && t.taxiSpec.kind === 'rwy' && t.gs > 3;
  if (t.role === 'dep') return K.on.includes('dep') && t.phase === 'climb' && !t.onDep && t.alt > 450 && t.alt < 4000;
  if (t.role !== 'arr' || t.phase !== 'final' || t.ga || t.landClr === 'x') return false; const d = toGo(t);
  return K.on.includes('apr') ? t.onTwr && d > 2 * NM && d < 6.5 * NM : K.on.includes('arr') && d > 2.5 * NM && d < 12 * NM;
}
function emBegin(K, t) {
  if (!t) { const L = S.targets.filter(x => emFits(K, x)); if (!L.length) return null; t = rnd(L); }
  t.em = { id: K.id, n: 0, at: S.t + 1, dec: false }; return t;
}
function emStart(id) {      // one you picked: now if there is an aircraft it can happen to, else the next that there is
  const K = EMK.find(k => k.id === id); if (!K) return; if (emBegin(K)) { EMG.want = null; EMG.note = ''; } else { EMG.want = K; EMG.note = `${K.name}: waiting for ${K.on.includes('arr') || K.on.includes('apr') ? 'an arrival' : 'a departure'}${K.on.length > 1 ? ' or a departure' : ''} it can happen to.`; }
}
// people and fuel on board: the same every time it is asked
function soulsOn(t) { if (t.souls) return t.souls; const P = { A388: 480, B748: 360, B744: 350, B77W: 350, B77L: 290, B772: 300, B788: 230, B789: 280, B78X: 310, A332: 240, A333: 280, A339: 280, A359: 300, A35K: 340, B763: 210, B764: 240, B752: 190, B738: 160, B739: 175, B38M: 170, B39M: 180, A319: 130, A320: 155, A20N: 170, A321: 185, A21N: 190, BCS1: 110, BCS3: 135, E75L: 76, E170: 70, CRJ9: 76, CRJ7: 66, CRJ2: 50, E145: 50 }, cargo = isCargo(t.term) || (t.gate && t.gate.cargo); return (t.souls = cargo ? 2 + Math.floor(Math.random() * 3) : Math.round((P[t.type] || (t.heavy ? 260 : 120)) * (0.72 + Math.random() * 0.26)) + (t.heavy ? 11 : 5)); }
function fuelOn(t) {      // { lb, min }: what it burns an hour at these heights, and how long it could go on
  if (t.fuel) return t.fuel; const burn = isSuper(t) ? 26000 : t.heavy ? 14000 : /^(CRJ|E)/.test(t.type || '') ? 3600 : 5600, low = t.em && t.em.id === 'fuel';
  const min = low ? 32 + Math.random() * 13 : t.role === 'arr' && !t.emBack ? 65 + Math.random() * 60 : 90 + (DIST[t.dest] ?? DIST['K' + t.dest] ?? 1200) / 7.5; return (t.fuel = { lb: Math.max(500, Math.round(burn * min / 6000) * 100), min: Math.round(min / 5) * 5 });
}
const inTens = n => { const D = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']; return String(n).split('').map(c => D[+c]).join(' '); };      // people, digit by digit
const lbSay = n => { const th = Math.floor(n / 1000), h = Math.round((n % 1000) / 100); return `${th ? th + ' thousand' : ''}${th && h ? ' ' : ''}${h ? h + ' hundred' : ''} pounds`; };
const forSay = m => { const h = Math.floor(m / 60), r = m % 60; return [h ? `${h} hour${h > 1 ? 's' : ''}` : '', r ? `${r} minutes` : ''].filter(Boolean).join(' '); };
const soulsSay = t => { const f = fuelOn(t); return `${inTens(soulsOn(t))} souls on board, ${lbSay(f.lb)} of fuel, about ${forSay(f.min)}`; };
const emK = t => (t.em ? EMK.find(k => k.id === t.em.id) : null);
// Back to land where it came from: the longest landing runway in use that takes it, by way of the holding pattern when it needs the time
function emReturn(t, wait) {
  if (t.role !== 'dep' || t.phase !== 'climb') return false; const len = r => RWYEND[r].rwy.len || 0, ok = L => L.filter(r => RWYEND[r] && !RWYEND[r].rwy.closed && !notFor('land', t.type).includes(r)).sort((a, b) => len(b) - len(a)), r = ok(S.cfg.arr)[0] || ok(S.cfg.dep)[0]; if (!r) return false;
  const e = RWYEND[r], cross = (t.pos[0] - e.thr[0]) * -e.dir[1] + (t.pos[1] - e.thr[1]) * e.dir[0];
  Object.assign(t, { role: 'arr', phase: 'goaround', rwy: r, emBack: true, from: ICAO, onGnd: false, onTwr: !t.onDep, landClr: false, clrAsked: false, gaSent: false, cto: false, luaw: false, gate: null, gateDest: null, apr: null, dp: null, vec: null, onCourse: null, twrHdg: null, wait: null,
    path: null, pathCum: null, pi: 0, taxiSpec: null, pendTaxi: null, depStart: null, rwyAt: '', rwyEntries: [], stopReason: '', roll: null, touch: null, exitName: null, exitAsked: false, exitSaid: false, _offSaid: false, spd: null, _pgAt: 0, _dq: null });
  t.ga = { leg: 'hdg', side: cross >= 0 ? 1 : -1, hdg: t.hdg, t0: S.t - (wait ? 0 : 30) }; return true;
}
function emSay(t, st, K) {
  const E = t.em, L = [], back = t.role === 'dep';
  if (st.dec && !E.dec) { E.dec = true; L.push(HOME_AP[t.al] ? 'pan-pan, pan-pan, pan-pan' : anyOf("mayday, mayday, mayday, we're declaring an emergency", "we're declaring an emergency")); }
  L.push(anyOf(...st.say)); const wait = st.min ? (st.min[0] + Math.random() * (st.min[1] - st.min[0])) * 60 : 0;
  if (st.fast) E.fast = st.fast;
  // out of the clouds it can do without its navigation
  if (st.nav && t.role === 'arr' && wxSeeing().vmc) { L.push('we have the field in sight, we can continue visually'); E.done = true; return L; }
  if (st.stop && back && t.alt < 9500) { const at = Math.max(3000, Math.ceil((t.alt + 300) / 1000) * 1000); E.top = at; L.push(anyOf(`we'd like to level off at ${inWords(at / 1000)} thousand`, `leveling at ${inWords(at / 1000)} thousand`)); }
  if (st.chk) L.push(anyOf('we need to run a checklist', 'give us a few minutes with the checklist'));
  const later = K.s.slice(E.n).some(x => x.ret);
  if (back && (st.ret || (st.delay && later))) { if (emReturn(t, wait)) L.push(st.ret ? anyOf("we'd like to come back and land", 'we need to come back to Kennedy'.replace('Kennedy', RN)) : anyOf("we'd like somewhere to hold", "we'd like vectors while we work on it")); }
  else if (st.delay && t.role === 'arr') { if (t.phase === 'final') goAround(t); L.push(anyOf("we're breaking off the approach", 'we need to go around')); }
  else if (st.delay) L.push("we'd like to stay on this heading");
  if (st.equip) L.push(anyOf("we'd like the trucks standing by", "we'd like the equipment out"));
  if (wait) E.until = S.t + wait;
  if (st.dec && Math.random() < 0.5) L.push(soulsSay(t));
  return L;
}
function emRun(t) {
  const K = emK(t), E = t.em, st = K.s[E.n]; E.at = 0; if (!st) return; E.n++;
  if (K.id === 'med' && t.role === 'dep' && t.phase === 'taxi') { t.goBack = true; radio(t.cs, `${t.cs}, ${anyOf('we have a sick passenger', 'we have a medical emergency on board')}, request taxi back to the gate, and we'd like paramedics to meet us.`); idsMsg(2, `${t.cs} ${t.type || ''} MEDICAL, RETURNING TO THE GATE`); medSend(t); return; }
  const L = emSay(t, st, K), nx = K.s[E.n]; radio(t.cs, `${t.cs}, ${L.join(', ')}.`);
  const nat = K.name.toUpperCase().replace(/,.*/, ''), where = t.role === 'arr' && t.rwy ? ` RWY ${t.rwy}` : '';
  idsMsg(E.dec ? 3 : 2, `${t.cs} ${t.type || ''} ${nat}${st.done || E.done ? ' RESOLVED' : `${E.dec ? ', EMERGENCY' : ''}${E.until > S.t && t.phase === 'goaround' ? ', HOLDING' : ''}${t.emBack ? ', RETURNING' : ''}${where}${st.equip ? ', WANTS EQUIPMENT' : ''}${E.dec ? `, ${soulsOn(t)} ON BOARD` : ''}`}`);
  if (st.done || E.done) { t.em = null; return; }
  if (K.id === 'med') medSend(t); else if (E.dec || st.equip) fireSend(t, (E.dec || SERIOUS.has(K.id)) && K.id !== 'fuel');
  if (nx && !nx.late) E.at = st.min ? (E.until && !(t.role === 'arr' && t.phase === 'final') ? E.until : S.t + 35 + Math.random() * 40) : S.t + 30;
}
function emStep() {
  if (S.t < EMG.t - 5) { emPlan(); EMG.want = null; } if (emRate() !== EMG.rate) { EMG.rate = emRate(); emPlan(); } EMG.t = S.t;
  if (EMG.want && !LINK.on && !MP.client && emBegin(EMG.want)) { EMG.want = null; EMG.note = ''; const n = $('emgnote'); if (n) n.textContent = ''; }
  if (EMG.next && S.t >= EMG.next) { let u = Math.random() * EMK.reduce((a, k) => a + k.w, 0); const K = EMK.find(k => (u -= k.w) <= 0) || EMK[0]; if (emBegin(K)) emPlan(); }      // no one for it: another kind next time round
  for (const t of S.targets) { const E = t.em; if (!E) continue; if (E.at && S.t >= E.at && (t.role !== 'arr' || t.phase !== 'final' || t.onTwr || E.n)) { if (!E.n && t.role === 'arr' && t.onTwr && !E.in) { E.in = true; E.at = S.t + 4; } else if (['rollout', 'exit', 'clear', 'taxi', 'parked'].includes(t.phase) && !(t.role === 'dep' && t.phase === 'taxi' && E.id === 'med')) E.at = 0; else emRun(t); } if (t.phase === 'parked') t.em = null; }
}
function radio(from, text) {
  if (!text || MUTE) return;
  const who = from ? S.targets.find(x => x.cs === from && x.phase !== 'gone') : null, pos = MP.rpos || (TO_GND.test(text) ? GND_POS : posOf(who));
  if (from && !REPLYING && works(pos) && (URGENT.test(text) ? talking() : freqBusy())) { waitTurn(from, text); return; }
  if (from && !REPLYING && ASKS.test(text) && !NOT_ASK.test(text) && !atOwnRwy(from, text)) { const t = S.targets.find(o => o.cs === from && o.phase !== 'gone'); if (t) t._ask = { text, phase: t.phase, gs: t.gs, n: 0, next: S.t + 75 + Math.random() * 45 }; }
  if (from && !REPLYING && !onFreq(from)) return;
  if (RB_JOIN && REPLYING && (!RB_JOIN.cs || from === RB_JOIN.cs)) { RB_JOIN.cs = from; if (CALLUP.test(text) || RB_JOIN.after.length) RB_JOIN.after.push([from, text]); else RB_JOIN.parts.push(text); return; }
  if (/^TUG\d/.test(from || '')) text = tugName(from, text);
  S.radio.push(radioNote({ t: S.t, from, text, pos, n: ++MP.n }, REPLYING > 0)); { const o = from && S.targets.find(x => x.cs === from && x.phase !== 'gone'); if (o) o.lastSaid = text; }      // for "say again"
  if (S.radio.length > 150) S.radio.shift();
  if (from && !REPLYING) S.lastTx = from;   // who called last, for "say callsign"
  renderRadio();
  if (NATIVE && from && !REPLYING && works(pos) && !(who && who.role === 'veh' && !ASKS.test(text))) calledYou(text);
  if (works(pos)) speak(from, text, REPLYING > 0);
}

// ---------------------------------------------------------------- pilot voices (desktop app only)
// The desktop app runs the Kokoro speech model on this machine and hands back the audio; here each transmission is
// turned into spoken words, given that aircraft's voice, and played through a VHF radio sound, one at a time.
const NATIVE = (typeof window !== 'undefined' && window.asdexNative) || null;
const VOICE = { on: true, vol: 0.8, ok: false, why: 'starting', q: [], playing: false, ctx: null, byCs: new Map(), pools: {}, spoken: 0 };
const DIGIT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'niner'];
const TEENS = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const sayDigits = s => String(s).split('').map(c => DIGIT[+c] ?? c).join(' ');
const sayPair = n => n < 10 ? 'zero ' + DIGIT[n] : n < 20 ? TEENS[n - 10] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + DIGIT[n % 10].replace('niner', 'nine') : '');
// flight numbers the way US crews say them: "four twenty three", "eighteen sixty seven", "two zero five"
function sayFlight(num) {
  const s = String(num);
  if (s.length <= 2) return s.length === 1 ? DIGIT[+s] : sayPair(+s).replace(/^zero /, 'zero ');
  if (s.length === 3) return s.slice(1) === '00' ? DIGIT[+s[0]] + ' hundred' : DIGIT[+s[0]] + ' ' + (s[1] === '0' ? 'zero ' + DIGIT[+s[2]] : sayPair(+s.slice(1)));
  const a = +s.slice(0, 2), b = +s.slice(2);
  if (b === 0) return a % 10 === 0 ? DIGIT[a / 10] + ' thousand' : sayPair(a) + ' hundred';
  return (a < 10 ? sayDigits(s.slice(0, 2)) : sayPair(a)) + ' ' + sayPair(b);
}
const sayRunway = id => id.replace(/^(\d{1,2})([LRC]?)$/, (m, n, side) => sayDigits(n) + (side ? ' ' + { L: 'left', R: 'right', C: 'center' }[side] : ''));
// Radio names the voice's own spelling rules get wrong, written the way they sound. For the voice only: the screen and the recognition keep the real names.
// Checked against the CMU Pronouncing Dictionary and vice's sayairline.json where they have the name.
const SAY_AS = { Abex: 'Eigh bex', Avianca: 'Ahviyonka', Lufthansa: 'Looft hahnza', Qantas: 'Quantus', Cathay: 'Kuh thay', Emirates: 'Emmer its', Galapagos: 'Guh lah puh gohs', Egyptair: 'Egypt air', Maroc: 'Ma rock',
  Nippon: 'Nip pon', Saudia: 'Saudi ah', Aeroenlaces: 'Aero en lahsess', Itarrow: 'Eet arrow', Israir: 'Izz rare', Xiamen: 'Shyah men', Azores: 'A zores', Chronos: 'Krone oss' };
const SAY_RE = new RegExp('\\b(' + Object.keys(SAY_AS).join('|') + ')\\b', 'gi'), SAY_LOW = Object.fromEntries(Object.entries(SAY_AS).map(([k, v]) => [k.toLowerCase(), v]));
function sayText(text) {
  let s = text;
  s = s.replace(/\b(\d{1,2}[LRC]?)\s*[\/-]\s*\d{1,2}[LRC]?\b/g, '$1');                         // "4L/22R": the pilot names one end
  // an operations vehicle is "ops one": the word, not its letters
  s = s.replace(/\b(OPS|RESCUE|MEDIC)\s?(\d{1,2})\b/g, (m, w, n) => w.toLowerCase() + ' ' + (n.length === 1 ? DIGIT[+n].replace('niner', 'nine') : sayPair(+n)));
  // an airline callsign: its radio name, the number, and any letters after it by the phonetic alphabet (UAE69R: Emirates sixty nine romeo)
  s = s.replace(/\b([A-Z]{3})(\d{1,4})([A-Z]{0,2})\b/g, (m, al, n, suf) => (CALLSIGN_SAY[al] || al.split('').map(c => PHON[c] || c).join(' ')) + ' ' + sayFlight(n) + suf.split('').map(c => ' ' + (PHON[c] || c).toLowerCase()).join(''));
  // said letter by letter
  s = s.replace(/\bRNAV\b/g, 'R nav').replace(/\b(ILS|KLM|DHL|UPS|ABX|VOR|IMC|VMC|VFR|IFR|RVR|CRJ|ERJ|ATR|MD|DC|JFK)(?=\b|\d)/g, w => w.split('').join(' ') + ' ').replace(/ ([,.])/g, '$1');
  s = s.replace(/\bE-Jet\b/g, 'E jet');
  s = s.replace(/\b([AB])(\d{3})(?=\b|[A-Za-z])/g, (m, c, n) => (c === 'B' ? '' : 'A ') + n);                      // B737, A320
  s = s.replace(/\b(\d{3})s\b/g, '$1');
  s = s.replace(/\b(\d{3})\.(\d{1,3})\b/g, (m, a, b) => sayDigits(a) + ' point ' + sayDigits(b));  // frequencies
  s = s.replace(/(^|[^\d.])(\d{2})\.(\d{1,3})\b/g, (m, x, a, b) => x + sayPair(+a) + ' ' + sayDigits(b).replace('niner', 'nine'));   // 19.1, a frequency in short
  s = s.replace(/\b(runway|of|clear of)\s+(\d{1,2}[LRC]?)\b/gi, (m, w, id) => w + ' ' + sayRunway(id));
  s = s.replace(/\bgate\s+([A-Z]?)(\d+)([A-Z]?)\b/g, (m, a, n, b) => 'gate ' + (a ? (PHON[a] || a) + ' ' : '') + sayDigits(n) + (b ? ' ' + (PHON[b] || b) : ''));
  s = s.replace(/\b(\d{1,2})([LRC])\b/g, (m, n, side) => sayRunway(n + side));
  s = s.replace(/\b(\d+)\b/g, (m, n) => n.length > 2 ? sayDigits(n) : +n < 10 ? DIGIT[+n].replace('niner', 'nine') : sayPair(+n));
  s = s.replace(/\b[A-Z]{2,}\b/g, w => w.toLowerCase());                                            // ALPHA, KILO ECHO
  s = s.replace(SAY_RE, w => SAY_LOW[w.toLowerCase()]);
  return s.replace(/\s+/g, ' ').trim();
}
// One voice per aircraft for the whole session, drawn from its airline's own voices, as vice hands them out (sim/voices.go): each group
// is shuffled and gone through before a voice comes round again. The rest speak American English.
const VOICE_IDS = { us: [0, 1, 2, 3, 7, 5, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18], gb: [20, 21, 22, 23, 24, 25, 26, 27], es: [28, 29], fr: [30], it: [35, 36], pt: [42, 43, 44], hi: [31, 32, 33, 34], ja: [37, 38, 39, 40, 41], zh: [45, 46, 47, 49, 50, 51, 52] };
const VOICE_GROUP = Object.fromEntries(Object.entries({ gb: 'BAW VIR DLH KQA', es: 'AMX IBE', fr: 'AFR', it: 'ITY LOT', pt: 'TAP TAM ELY', hi: 'AIC', ja: 'JAL ANA KAL', zh: 'CAL CCA CES CSN CXA SIA' }).flatMap(([g, l]) => l.split(' ').map(a => [a, g])));
const isZh = v => v >= 45 && v <= 52, ZH_SLOW = 1.3 / 1.75;      // the Chinese voices speak slower (vice's figure)
function voiceFor(cs) {
  if (VOICE.byCs.has(cs)) return VOICE.byCs.get(cs);
  const g = VOICE_GROUP[cs.slice(0, 3)] || 'us';
  if (!VOICE.pools[g] || !VOICE.pools[g].length) VOICE.pools[g] = VOICE_IDS[g].slice().sort(() => Math.random() - 0.5);
  const v = VOICE.pools[g].pop(); VOICE.byCs.set(cs, v);
  if (VOICE.byCs.size > 400) VOICE.byCs.delete(VOICE.byCs.keys().next().value);
  return v;
}
// A transmission is made whole where this computer does that quickly enough, so it is spoken in one breath. Where it would take longer than about a second it is
// made in two or three pieces, cut at commas: the pilot starts on the first while the rest is made. VOICE.perChar is how long a character takes here, in ms.
function speechParts(t, per = VOICE.perChar || 30) {
  if (t.length * per <= 900) return [t]; const L = t.split(/(?<=,)\s+/), out = ['']; const add = p => { const k = out.length - 1; out[k] += (out[k] ? ' ' : '') + p; };
  for (let i = 0; i < L.length; i++) { const cur = out[out.length - 1], left = L.slice(i).join(' ').length; if (cur && left >= 14 && (out.length === 1 ? cur.length >= 9 && cur.length + L[i].length > 30 : cur.length + left > 95 && cur.length + L[i].length > 60)) out.push(''); add(L[i]); } return out;
}
const synth = item => { if (item.audio) return item.audio; const v = voiceFor(item.cs), sp = v !== undefined && isZh(v) ? Math.min(SPEECH_SPEED * ZH_SLOW, 1.25) : MODEL_SPEED; item.texts = speechParts(item.said); item.ready = [];
  item.parts = item.texts.map((x, i) => NATIVE.tts(x, v, sp, !!item.reply).catch(e => ({ error: String(e) })).then(a => { item.ready[i] = true; if (a && a.ms && x.length > 8) VOICE.perChar = (VOICE.perChar || a.ms / x.length) * 0.7 + a.ms / x.length * 0.3; return a; })); return (item.audio = item.parts[0]); };
function speak(cs, text, reply) {
  if (!NATIVE || !VOICE.on || !VOICE.ok || S.rate > 2) return;
  while (VOICE.q.length >= 5) { const k = VOICE.q.findIndex(x => !x.reply); VOICE.q.splice(k < 0 ? 0 : k, 1); }   // a frequency this far behind has moved on
  const item = { at: performance.now(), cs, said: sayText(text), reply: !!reply, asks: !reply && ASKS.test(text) && !NOT_ASK.test(text) };
  if (reply || !VOICE.playing) synth(item);      // the others only as their turn comes, so a readback never waits behind them
  if (reply) { let k = 0; while (k < VOICE.q.length && VOICE.q[k].reply) k++; VOICE.q.splice(k, 0, item); } else VOICE.q.push(item);
  pumpVoice();
}
function dropCalls(cs) { for (let k = WAITING.length - 1; k >= 0; k--) if (WAITING[k][0] === cs) WAITING.splice(k, 1); for (let k = VOICE.q.length - 1; k >= 0; k--) if (VOICE.q[k].cs === cs && !VOICE.q[k].reply) VOICE.q.splice(k, 1); if (VOICE.next && VOICE.next.cs === cs && !VOICE.next.reply) VOICE.next.dropped = true; }
// One voice on the frequency at a time. Nobody starts while you are transmitting or while what you said is being
// worked out; when you finish, the pilot you spoke to answers first, and anyone else waits a moment after that.
let pttBusy = () => false;   // set once speaking to pilots is set up
const pause = ms => new Promise(r => setTimeout(r, ms));
async function pumpVoice() {
  if (VOICE.playing) return; VOICE.playing = true;
  try {
    while (VOICE.q.length) {
      for (let n = 0; n < 600 && VOICE.q.length && (pttBusy() || (!VOICE.q[0].reply && performance.now() < (VOICE.clearAt || 0))); n++) await pause(100);
      if (!VOICE.q.length) break;
      const item = VOICE.next = VOICE.q.shift(), a = await synth(item); if (item.dropped) continue;
      // while its audio was being made you spoke to somebody else: that readback goes first
      if (!item.reply && !pttBusy() && (VOICE.q.some(x => x.reply) || performance.now() < (VOICE.clearAt || 0))) { VOICE.next = null; let k = 0; while (k < VOICE.q.length && VOICE.q[k].reply) k++; VOICE.q.splice(k, 0, item); if (!k) await pause(100); continue; }
      if (!a || a.error || !a.samples) { if (a && a.error) VOICE.why = a.error; continue; }
      { const x = S.targets.find(o => o.cs === item.cs); if (!item.reply && x && !onFreq(item.cs)) continue; }   // it has left the frequency since
      if (!VOICE.on || performance.now() - item.at > 45000) continue;   // stale by the time it could be said
      if (pttBusy()) { VOICE.next = null; VOICE.q.unshift(item); continue; }               // you keyed the microphone while it was getting ready
      VOICE.saying = item; if (VOICE.q[0]) synth(VOICE.q[0]);
      if (item.reply && STT.upAt) { STT.times = [STT.heardMs, Math.round(performance.now() - STT.upAt)]; STT.upAt = 0; const g = STT.log && STT.log[STT.log.length - 1]; if (g) g.ms = STT.times; showStt(); } await playRadio(item); VOICE.spoken++; VOICE.saying = null; if (!item.reply && (VOICE.gapTo || 0) > 0) VOICE.gapTo = performance.now() + ANSWER_MS / Math.max(1, S.rate);
      await pause(350);                                                 // a breath between transmissions
    }
  } finally { VOICE.playing = false; VOICE.saying = null; }
}
// The radio sound and the speaking rate follow vice's settings (its speech/tts/radio.go and engine.go), so pilots
// sound the same in both programs. Each aircraft draws its own radio from its callsign, as vice does:
//   high pass 340 to 400 Hz, low pass 2,300 to 2,550 Hz applied twice, level pushed to 0.78 of full scale,
//   soft clipping with a drive of 1.45 to 2.05 and a hard limit at 0.78, static in the same band at 0.10 to 0.20,
//   low rumble (below 230 Hz) at 0.025 to 0.075, 20 ms of open carrier before and after the words,
//   squelch opening over 4 ms and closing over 10 ms (voice) and 35 ms (noise).
const hashCs = cs => { let h = 2166136261; for (let i = 0; i < cs.length; i++) { h ^= cs.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const seeded = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function butterworth(kind, rate, hz) { // second order, Audio EQ Cookbook
  const w = 2 * Math.PI * hz / rate, sn = Math.sin(w), cs = Math.cos(w), al = sn / Math.SQRT2, a0 = 1 + al;
  const m = kind === 'low' ? 1 - cs : -(1 + cs), e = (kind === 'low' ? m / 2 : -m / 2) / a0, b1 = m / a0, a1 = -2 * cs / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => { const y = e * x + b1 * x1 + e * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
// The words and the carrier are two sounds: the static runs without a break from the moment the pilot keys the microphone until it is let go, whatever the voice does.
function radioTone(seed) { const R = seeded(seed), pick = (lo, hi) => lo + (hi - lo) * R(); return { hpHz: Math.floor(pick(340, 401)), lpHz: Math.floor(pick(2300, 2551)), staticGain: pick(0.10, 0.20), rumbleGain: pick(0.025, 0.075), drive: pick(1.45, 2.05) }; }
function radioEffect(speech, rate, seed, loud) {      // loud: { peak }, the loudest so far in this transmission, so one piece of it is not turned up more than another
  const { hpHz, lpHz, drive } = radioTone(seed), n = speech.length, out = new Float32Array(n), hp = butterworth('high', rate, hpHz), lpA = butterworth('low', rate, lpHz), lpB = butterworth('low', rate, lpHz);
  let peak = 0; for (let i = 0; i < n; i++) { const x = lpB(lpA(hp(speech[i]))); out[i] = x; const m = Math.abs(x); if (m > peak) peak = m; }
  if (loud) peak = loud.peak = Math.max(loud.peak || 0, peak);
  const norm = peak > 0.001 ? 0.78 / peak : 0.78, unit = 1 / Math.tanh(drive), open = Math.floor(rate * 0.004), close = Math.floor(rate * 0.010);
  for (let i = 0; i < n; i++) { let v = Math.tanh(out[i] * norm * drive) * unit; v = v > 0.78 ? 0.78 : v < -0.78 ? -0.78 : v; if (i < open) v *= (i / open) ** 2; if (i >= n - close) v *= (n - i) / close; out[i] = v; }
  return out;
}
function radioCarrier(rate, seed, secs = 4) {      // static to go round and round: its end runs over into its start
  const { hpHz, lpHz, staticGain, rumbleGain } = radioTone(seed), n = Math.round(rate * secs), f = Math.round(rate * 0.05), x = new Float32Array(n + f), hp = butterworth('high', rate, hpHz), a = butterworth('low', rate, lpHz), b = butterworth('low', rate, lpHz), r = butterworth('low', rate, 230);
  for (let i = 0; i < n + f; i++) x[i] = hp(b(a(Math.random() * 2 - 1))) * staticGain + r(Math.random() * 2 - 1) * rumbleGain;
  for (let i = 0; i < f; i++) { const w = i / f; x[i] = x[i] * Math.sqrt(w) + x[n + i] * Math.sqrt(1 - w); } return x.subarray(0, n);
}
// vice plays speech at 1.5 by default: the model is asked for 1.25 (faster than that it swallows syllables) and the
// rest is made up by shortening the audio without changing its pitch. The tempo figures are vice's measurements.
const KOKORO_TEMPO = [[1, 1], [1.25, 1.161], [1.3, 1.205], [1.35, 1.484], [1.4, 1.531], [1.45, 1.565], [1.5, 1.597], [1.75, 1.703], [2, 1.853], [2.25, 1.951], [2.5, 2.009]];
function kokoroTempo(speed) { let i = 1; while (i < KOKORO_TEMPO.length - 1 && KOKORO_TEMPO[i][0] < speed) i++; const a = KOKORO_TEMPO[i - 1], b = KOKORO_TEMPO[i]; return a[1] + (b[1] - a[1]) * (speed - a[0]) / (b[0] - a[0]); }
let SPEECH_SPEED = 1.5, MODEL_SPEED = 1.25, STRETCH = 1;   // vice's default playback speed is 1.5
function setSpeechSpeed(v) { SPEECH_SPEED = Math.max(1, Math.min(2.5, +v || 1.5)); MODEL_SPEED = Math.min(SPEECH_SPEED, 1.25); STRETCH = kokoroTempo(SPEECH_SPEED) / kokoroTempo(MODEL_SPEED); }
setSpeechSpeed(1.5);
// shorten speech by `rate` at the same pitch: overlapping 30 ms windows taken `rate` times farther apart than they
// are laid down, each nudged by up to 8 ms to where it lines up best with what the last one led into
function timeStretch(x, sampleRate, rate) {
  if (Math.abs(rate - 1) < 0.02 || x.length < sampleRate * 0.2) return x;
  const W = Math.round(sampleRate * 0.030) & ~1, hop = W >> 1, reach = Math.round(sampleRate * 0.008);
  const win = new Float32Array(W); for (let i = 0; i < W; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / W);
  const out = new Float32Array(Math.ceil(x.length / rate) + 2 * W); let prev = 0, k = 0, end = 0;
  for (; ; k++) {
    const target = Math.round(k * hop * rate); if (target + W + reach >= x.length) break;
    let pos = target;
    if (k > 0) {
      const ref = prev + hop; let best = -Infinity;
      if (ref + W < x.length) for (let s = -reach; s <= reach; s++) {
        const p = target + s; if (p < 0) continue;
        let c = 0; for (let i = 0; i < W; i += 2) c += x[ref + i] * x[p + i];
        if (c > best) { best = c; pos = p; }
      }
    }
    const o = k * hop; for (let i = 0; i < W; i++) out[o + i] += x[pos + i] * win[i];
    prev = pos; end = o + W;
  }
  return out.subarray(0, end);
}
function radioAudio(samples, rate, cs, loud) { const z = isZh(VOICE.byCs.get(cs)), sp = SPEECH_SPEED * ZH_SLOW; return radioEffect(timeStretch(samples, rate, z ? Math.max(1, kokoroTempo(Math.max(1, sp)) / kokoroTempo(Math.max(1, Math.min(sp, 1.25)))) : STRETCH), rate, hashCs(cs), loud); }
// Kokoro leaves quiet at both ends of what it makes: between two pieces only a comma's worth of it stays
function trimQuiet(x, rate, head, tail) { let a = 0, b = x.length; const lim = 0.012; if (head) { while (a < b && Math.abs(x[a]) < lim) a++; a = Math.max(0, a - Math.round(rate * 0.02)); } if (tail) { while (b > a && Math.abs(x[b - 1]) < lim) b--; b = Math.min(x.length, b + Math.round(rate * 0.09)); } return x.subarray(a, b); }
// Crews on the real frequency hardly pause inside a readback, about a tenth of a second: a longer quiet than that is shortened to it
function tightPauses(x, rate, most = 0.14) {
  const H = Math.round(rate / 100), n = Math.floor(x.length / H), E = new Float32Array(n); let top = 0; for (let i = 0; i < n; i++) { let e = 0; for (let k = 0; k < H; k++) e += x[i * H + k] ** 2; E[i] = Math.sqrt(e / H); if (E[i] > top) top = E[i]; }
  const keep = Math.round(most * 50), out = new Float32Array(x.length); let o = 0, q = 0; const put = (a, b) => { if (b > a) { out.set(x.subarray(a, b), o); o += b - a; } };
  for (let i = 0, from = 0; i <= n; i++) { if (i < n && E[i] < top * 0.03) { q++; continue; } if (q > keep * 2 && i < n && i > q) { put(from * H, (i - q + keep) * H); from = i - keep; } q = 0; if (i === n) put(from * H, x.length); }
  return out.subarray(0, o);
}
async function playRadio(item) {
  const C = VOICE.ctx || (VOICE.ctx = new AudioContext()); if (C.state === 'suspended') C.resume();
  const out = VOICE.out = C.createGain(); out.gain.value = pttBusy() && STT.down ? 0 : VOICE.vol; out.connect(C.destination);
  for (const x of [VOICE.src, VOICE.hiss]) if (x) { try { x.stop(); } catch (e) { } }      // never two at once
  const N = item.parts.length, loud = {}, len = item.texts.map(x => x.length); let t = 0, key = null;
  for (let i = 0; i < N; i++) {
    const a = await Promise.race([item.parts[i], pause(12000)]); if (!a || !a.samples) continue; const rate = a.sampleRate, pcm = radioAudio(tightPauses(trimQuiet(new Float32Array(a.samples), rate, true, true), rate), rate, item.cs, loud); if (!pcm.length) continue;
    const buf = C.createBuffer(1, pcm.length, rate); buf.copyToChannel(pcm, 0); const src = C.createBufferSource(); src.buffer = buf; src.connect(out);
    if (!key) {
      // it starts late enough that no later piece is still being made when its turn comes
      let wait = 0, made = 0, said = buf.duration; const per = (VOICE.perChar || 30) * 1.15 / 1000, talk = buf.duration / Math.max(1, len[i]); for (let k = i + 1; k < N; k++) { if (!item.ready[k]) made += len[k] * per; wait = Math.max(wait, made + (made ? 0.08 : 0) - said); said += len[k] * talk; }
      t = C.currentTime + 0.05 + Math.min(4, wait);
      const hiss = C.createBufferSource(), h = radioCarrier(rate, hashCs(item.cs)), hb = C.createBuffer(1, h.length, rate); hb.copyToChannel(h, 0); hiss.buffer = hb; hiss.loop = true; key = C.createGain(); key.gain.value = 0; hiss.connect(key); key.connect(out); hiss.start(t - 0.02); VOICE.hiss = hiss; key.gain.setValueAtTime(0, t - 0.02); key.gain.linearRampToValueAtTime(1, t - 0.016);
    }
    const at = Math.max(C.currentTime + 0.02, t); if (i && at > t + 0.02) VOICE.late = (VOICE.late || 0) + 1; t = at + buf.duration; VOICE.src = src; src.start(at);
  }
  if (key) { const end = t + 0.02; await pause(Math.max(0, (end - C.currentTime) * 1000 - 60)); const c = Math.max(end, C.currentTime); key.gain.setValueAtTime(1, c); key.gain.linearRampToValueAtTime(0, c + 0.035); try { VOICE.hiss.stop(c + 0.05); } catch (e) { } await pause(Math.max(0, (c + 0.05 - C.currentTime) * 1000)); VOICE.src = VOICE.hiss = null; }
  await pause(250);   // a breath between transmissions
}
if (NATIVE) {   // Settings, Pilot voices
  const f = id => document.getElementById(id), off = f('ttsoff'), spd = f('ttsspeed'), vol = f('voicevol'), note = f('voicenote');
  if (off && spd && vol) {
    try { const sv = JSON.parse(localStorage.getItem('asdex.voice') || '{}'); if (sv.on === false) VOICE.on = false; if (sv.vol >= 0) VOICE.vol = sv.vol; if (sv.speed) setSpeechSpeed(sv.speed); if (sv.rb) [RB_WAIT.lo, RB_WAIT.hi] = sv.rb.map(x => Math.max(0, Math.min(15, +x || 0))); } catch (e) { }
    const rbl = f('rblo'), rbh = f('rbhi'); rbl.oninput = () => { RB_WAIT.lo = +rbl.value; RB_WAIT.hi = Math.max(RB_WAIT.hi, RB_WAIT.lo); save(); show(); }; rbh.oninput = () => { RB_WAIT.hi = +rbh.value; RB_WAIT.lo = Math.min(RB_WAIT.hi, RB_WAIT.lo); save(); show(); }; rbl.onchange = rbh.onchange = e => e.target.blur();
    const show = () => { rbl.value = RB_WAIT.lo; rbh.value = RB_WAIT.hi; f('rblov').textContent = RB_WAIT.lo.toFixed(1) + ' s'; f('rbhiv').textContent = RB_WAIT.hi.toFixed(1) + ' s'; off.checked = !VOICE.on; spd.value = SPEECH_SPEED; f('ttsspeedv').textContent = SPEECH_SPEED.toFixed(2) + 'x'; vol.value = Math.round(VOICE.vol * 100); note.textContent = VOICE.ok ? 'Kokoro voices through the same radio effect as vice.' : VOICE.why === 'starting' ? 'Loading the voices...' : 'Voices unavailable: ' + VOICE.why; };
    const save = () => { try { localStorage.setItem('asdex.voice', JSON.stringify({ on: VOICE.on, vol: VOICE.vol, speed: SPEECH_SPEED, rb: [RB_WAIT.lo, RB_WAIT.hi] })); } catch (e) { } };
    off.onchange = () => { VOICE.on = !off.checked; if (!VOICE.on) VOICE.q.length = 0; if (VOICE.ctx && VOICE.ctx.state === 'suspended') VOICE.ctx.resume(); save(); show(); off.blur(); };
    spd.oninput = () => { setSpeechSpeed(spd.value); save(); show(); }; spd.onchange = () => spd.blur();
    vol.oninput = () => { VOICE.vol = vol.value / 100; save(); }; vol.onchange = () => vol.blur();
    show();
    const poll = () => NATIVE.ttsStatus().then(st => { VOICE.ok = !!st.ready; VOICE.why = st.ready ? '' : (st.error || st.note || 'starting'); show(); if (!st.ready && !st.error) setTimeout(poll, 700); }).catch(e => { VOICE.why = String(e); show(); });
    poll();
  }
}

// Taxi behaviour is set from real JFK surface tracks (ADS-B, one full day, about 1,100 movements):
// the fastest speed each aircraft held for 10 s had quartiles 17 / 20 / 25 kt and a top decile above 30,
// with no difference between narrowbodies and heavies; the A380 and 747-8 stayed at 13 to 17.
const QPEAK = [[0, 13], [0.1, 14.5], [0.25, 17], [0.5, 20.5], [0.75, 25], [0.9, 31], [1, 34]];
const wakeSay = t => (t.cat === 'A' ? ' super' : t.cat && 'BCD'.includes(t.cat) ? ' heavy' : '');   // after the callsign, as vice says it: CWT category A is super, B to D heavy
const isSuper = t => t.type === 'A388' || t.type === 'B748';
function taxiMax(t) {
  if (t.tow) { t.rampKt = 3.5; return TOW_KT; }      // behind a tug: at a walk in the ramp, with the wing walkers beside it (AC 00-65A 11.14)
  if (t.taxiKt) return t.taxiKt * wxPerf().taxi;
  const r = Math.random();
  if (isSuper(t)) t.taxiKt = 13 + r * 4;
  else { let k = 1; while (QPEAK[k][0] < r) k++; const [r0, v0] = QPEAK[k - 1], [r1, v1] = QPEAK[k]; t.taxiKt = v0 + (v1 - v0) * (r - r0) / (r1 - r0); }
  t.rampKt = (t.heavy ? 4 : 4.5) + Math.random() * 6;   // ramps: median 5 to 6 kt, nine in ten below 11
  return t.taxiKt * wxPerf().taxi;
}
// speed through a turn, by how far the route bends over the next 250 ft: [35-60, 60-100, over 100 degrees]
const turnKt = t => { if (t.tow) return [7, 5, 4]; const k = (t.expUntil > S.t ? 1.35 : 1) * Math.sqrt(wxPerf().taxi); return (isSuper(t) ? [7.5, 6, 5] : t.heavy ? [9, 7, 6] : [11, 9, 8]).map(v => v * k); };
const TOW_KT = 12;
const taxiAcc = t => t.tow ? 0.3 : (isSuper(t) ? 0.4 : t.heavy ? 0.6 : 0.65) * (t.expUntil > S.t ? 1.9 : 1);   // kt per second; real aircraft gather speed slowly
const LANE_PTS = G.edges.filter(e => e.kind === 'lane' || e.kind === 'stand').flatMap(e => e.pts.slice(0, -1).map((p, k) => [p, e.pts[k + 1]]));
const APRON_OUT = (AP.aprons || []).map(r => r[0]);
function onRamp(t) {
  if (t.rampAt && S.t - t.rampAt < 1) return t.rampIs;
  t.rampAt = S.t;
  const p = t.pos; t.rampIs = APRON_OUT.some(r => inPoly(p, r)) || LANE_PTS.some(([a, b]) => { const x = b[0] - a[0], y = b[1] - a[1]; const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); return Math.hypot(p[0] - a[0] - x * u, p[1] - a[1] - y * u) < 25; });
  return t.rampIs;
}
function makeTarget(role) {
  const hour = +new Intl.DateTimeFormat('en-US', { timeZone: INFO.timeZone, hour: 'numeric', hourCycle: 'h23' }).format(simNow()) % 24;
  const one = () => pickW(AIRLINES.filter(a => a[6] !== 'cargo' || (OPT.cargo !== false && GATES[INFO.cargoRamp])), a => alWeight(a, role, hour)); let al = one();
  for (let k = 0; k < 12 && REAL[al[0]] && !(TRAFFIC.flightNumbers || {})[al[0]] && !realFlights(al[0], al[1], role).some(f => !csUp(f.cs)); k++) al = one();      // every flight it has is here already
  const type = pickW(Object.keys(al[3]), k => al[3][k]);
  const t = flightTarget(al[0], al[1], role, type, CWT[type] || 'F'); t.born = S.t; return t;
}
// Where a flight goes or comes from, when no schedule says: one of the airports its airline serves from here (traffic.json, destinations) that its type reaches.
// A wide body is mostly on the long ones, and a narrow one seldom over an ocean.
function airportFor(t) {
  const L = String((TRAFFIC.destinations || {})[t.al] || HOME_AP[t.al] || '').split(/\s+/).filter(Boolean); if (!L.length) return '';
  const far = a => DIST[a] ?? DIST['K' + a] ?? 0, R_ = 1.1 * (RANGE[t.type] || (t.heavy ? 6500 : 3000)), ok = L.filter(a => far(a) <= R_);
  return ok.length ? pickW(ok, a => (t.heavy ? (far(a) < 1500 ? 0.1 : 1) : far(a) > 2700 ? 0.1 : 1)) : L.reduce((a, b) => (far(b) < far(a) ? b : a));
}
// its exit goes with where it is going (departures.json, exitsFor): the code of one of the fixes on that side
function exitOf(t) {
  if (!t.dest) t.dest = airportFor(t); if (t.beacon === NO_CODE) giveCode(t, ICAO, t.dest); const r = (PROC.exitsFor || []).find(x => x[1].split(' ').includes(t.dest)), F = r ? r[0].split(' ').map(fixCode).filter(Boolean) : [];
  return rnd(F.length ? F : FIXES);
}
// a passenger airline's freighters go to the cargo ramp, not to its terminal
// One the files say nothing about whose name says what it carries goes to the cargo ramp too, never to a passenger terminal.
const cargoName = al => !AIRLINES.some(a => a[0] === al) && !GUIDE[al] && /\b(cargo|freight\w*|air ?bridge|parcel|express cargo|logistics)\b/i.test(CALLSIGN_SAY[al] || '');
const freightTerm = (al, type) => { if (cargoName(al)) return INFO.cargoRamp; const f = (TRAFFIC.freighters || []).find(f => (!f.airline || f.airline === al) && (!f.type || f.type === type) && (!f.passengerAirline || isPax(GUIDE[al]))); return f ? f.terminal : null; };
// --- beacon codes, as they are really given out. The center a flight departs from assigns its code: one of the center's external blocks, or of its internal
// blocks when the flight stays inside the center. The blocks are the FAA's (Order JO 7110.66H, National Beacon Code Allocation Plan, table B-3), for each center
// external primary | secondary | tertiary | internal primary | the other internal; two digits are a whole block (11: 1101 to 1177, 1100 itself is never given).
const BCN_BLOCKS = 'ZAB 07 26|15 16 41|3001-3020 3101-3134 3501-3515 5601-5621 6024-6047|42 43|55;ZAN 34 41 57 72|40 56||22 23 42 45 46 47 51 52|31 35;ZAU 13 31 62 65|32 35 56 72|05 22|43 53|0001-0007 0011-0017 0021-0027 0031-0037 0041-0047 0051-0057 0061-0067 0071-0077 47 55;ZBW 34 35|13 14 2000-2007 73|24 70|53|00 46 47 55;ZDC 05 21 24 36 56 70|13 62 65|35 37|46 53|00 47 55;ZDV 14|06 27 37 65|2212-2235 3333-3377 3401-3427 5622-5642 6644-6655 7441-7453|51|00 43 55;ZFW 05 22 23|34 36 62|0613-0677 3021-3077 3241-3264 7041-7077|51 52|45 53;ZHU 24 25|27 40 72 73 74|66 67|45 46|42 00 47 5101-5127 52 5146-5177;ZID 40 66 67|14 34 37 73|2601-2642 2701-2735 3001-3042|42 45|55;ZJX 07 10 26|15 16 30 32 62 73|27 65 67 7610-7676 7710-7776|34 42 55|74 43;ZKC 11 17 21|25 57|2001-2020 3301-3311 6001-6023 7101-7120 7401-7440|46 47|52;ZLA 10 72 73|13 20 67|24 7610-7675 7710-7776|46 47|51 53;ZLC 60|05 31 40|0701-0710 0716-0720 0726-0730 2201-2211 2301-2332 2501-2512 41 5601-5611 6201-6211 7401-7411 7610-7676 7710-7776|43|42 52 53;ZMA 14 36 37 74|11 13 21 23 33 35 57 60 66|05 22 56 70 71 7610-7676 7710-7776|00 45 46 47|42 51 53;ZME 15 16 56|07 10 13|7610-7676 7710-7776|43 55|45 53;ZMP 24 26 36|16 30 70|1501-1532 3312-3332 67|42 45|46 52;ZNY 11 15 16 17 26 27 30 33 71|10 22 23 40 6601-6666|6725-6777 7610-7676 7710-7776|42|45 46;ZOA 32 33|17 36 37 63|0601-0647 2212-2235 3001-3020 7441-7464|42 45|43 55 70;ZOB 41 57 74|10 21 23 25 60 72|05 06 07 63|51 52|45;ZSE 35 66|15 16|0650-0677 2236-2277 3430-3477 7412-7477|46 47|51 52;ZTL 20 25 31 71|11 17 22 33 35 4134-4177 57 60 72||51 52|26 47 53';
// which airport is under which center (K left out)
const BCN_CENTER = 'ZAB ABQ AEG ALM AMA ATS AVQ AXX BGD BIF BXK CAO CGZ CHD CMR CNM CVN DGL DHT DMN DNA DUG DUX DVT ELP FFZ FHU FLG FST FSU GAX GEU GNT GUP GXF HHF HMN HRX IWA JTC LAM LRU LSB LUF LVS MRF MZJ OLS ONM PAN PEQ PHX PPA PRC PRS PRZ ROW RQE RTN RYN SAD SAF SDL SJN SKX SOW SRR SVC SXU TCC TCS TDW TUS TYL XNI;ZAN FAI KBE KCC KCR KEB KEK KGZ KKB KKI KKL KKU KOY KPB KPR KPY KTB KWP KXA PAFA PANC;ZAU AAA ALO ANQ ARR ASW ATW AWG AZO BEH BIV BMI BRL BTL BUU CID CMI CMY CNC CTK CWI DAF DBQ DKB DNV DPA DTG DVN EFT EKM ENW ETB EZI FEP FFL FFX FKR FLD FSW FWA GBG GGI GGP GRR GSH GUS GWB GYY HAI HXF IIB IKK IOW JOT JVL LAF LOT MCX MDW MGC MIW MKE MKG MLI MPZ MQB MRJ MSN MUT MWC MXO MZZ OEB OKK OOA ORD OSH OTM OVS OXI OXV PDC PEA PIA PNT PPO PVB PWK RAC RCR RFD RPJ RWN RYV RZL SBM SBN SFY SMD SQI TIP TNU TVK TYQ TZT UNU VOK VPZ VTI VYS;ZBW ACK AFN ALB AQW ART ASH AUG BAF BDL BED BGR BHB BID BOS BST BTV BVY BXM CAR CDA CEF CNH CON CQX DAW DDH EEN EFK EPM ERR EWB FIT FSO FZY GBR GDM GFL GHG GTB HFD HUL HYA IJD IWI IZG LCI LEB LEW LKP LRG LWM LZD MHT MLT MMK MPV MSS MTP MVL MVM MVY OGS OIC OLD OQU ORE ORH OWD OWK OXC PBG PNN PQI PSF PSM PTD PVC PVD PWM PYM RKD RME RUT SCH SFM SFZ SLK SYR TAN UUU VGC VSF WST WVL;ZDC ACY ACZ ADW AKQ ANP APG APH ASJ AVC BCB BKT BWI CGS CHO CJR CPK CTZ CXE DAA DAN DCA DOV DPL ECG EDE EDG EKN EMV ESN ETC EVY EWN EZF FAF FAY FBG FCI FDK FFA FKN FME FRR FVX FYJ GAI GED GSB GVE GWW HEF HGR HNZ HRJ HSE HSP HWY IAD ILG ILM ISO IXA JGG JNX JPN JYO LBT LFI LKU LUA LVL LWB LYH MCZ MEB MFV MIV MQI MRB MRH MTN MTV NCA NCY NDY NFE NHK NJM NKT NYG OAJ OBI OCW OFP OKV OMH ONX ORF OXB PGV PHF PMZ PNE POB PTB PVG RCZ RDU RIC RJD RMN ROA RWI SBY SCR SHD SIF SOP SUT TDF TGI TTA TTN VBW VKX WAL WWD XSA;ZDV ADT AEJ AFF AIA AJZ AKO ALS ANK ANW APA ASE BBW BDG BDU BFF BJC BKF BUB CAG CBK CDR CEZ CFO CNP CNY COS CPR CQJ CSB CUT CYS CZD DEN DGW DRO DWX EAN ECS EFC EGE EIK FCS FEW FMM FMN GCC GGF GJT GNB GRN GTE GUC GUR GWS GXY HAD HDE HDN HEQ HLC HSR IBM IEN IML LAA LAR LBF LMO LSK LXN LXV MCK MTJ MVI NRN OEL OGA OIN OKS PGA PHG PHP PSO PUB RAP RBE RCA RCV RIL RWL SAA SBS SNY SPF STK SUO SYF TAD TEX TIF TOR TQK VTN;ZFW AAC ABI ACT ADH ADM ADS AFW AGO AQR ASL ATA AXS BAD BFE BKD BPG BQP BWD CDH CDS CLK CNW COM CPT CRS CSM CWC DAL DEQ DFW DTN DTO DUA DUC DYS ELD ELK FDR FSI FTW FWS GDJ GGG GKY GLE GNC GOP GPM GYI GZL GZN HBR HHW HMY HOB HQZ HSD IER INJ INK JDD JKE JSO JWY JXI LAW LBB LIU LLN LNC LTS LUD LUV LXY MAF MDD MKN MKO MLC MLU MNE MNZ MWL NFW OCH ODO OKC OKM ONY OSA PRX PSN PVJ PVW PWA PWG RCE RFI RPH RQO RSN SEP SHV SJT SLR SNK SNL SPH SPS SRE SWI TIK TKI TXK TYR WEA XBP;ZHU ACP AEX ALI APS APY AQO ARA ARM ASD AUS AXH BAZ BBD BEA BFM BIX BKS BMQ BMT BPT BRO BTR BXA BYY CFD CLL COT CRP CVB CWF CXO CZT DKR DLF DRI DRT DWH DZB EBG ECU EDC EFD ELA ERV ESF GAO GLS GPT GRK GYB HBG HBV HDC HDO HEZ HLR HOU HPY HRL HSA HUM HYI HZR IAH IKG ILE IWS IYA JAS JCT LBX LCH LFK LFT LHB LNQ LRD LVJ LZZ MCB MDA MFE MJD MKV MOB MSY NGP NGT NGW NOG NQI NWL OPL ORG OZA PIB PIL PKV POE PQL PSX PTN RAS RBO RCK REG RFG RKP RND RWV SAT SGR SKF SLJ SOA SSF TFP TME TPL TXW UTS UVA UXL VCT;ZID AAS AID AJG AMT AOH AXV BAK BFR BKW BLF BRY BYL CEV CFJ CMH CQA CRW CUL CVG CYO DAY DLZ DVK DWU EDJ EHR EKQ EKX EOP EVV EYE FFO FFT FGX FRH FTK GAS GEO GEZ GFD GPC HAO HFY HLB HNB HOC HTS HTW HUF ILN IMS IND IOB JFZ JKL JQD JRO JVY LCK LEX LHQ LNP LOU LOZ LUK LWV MGY MIE MQJ MRT MWO OSU OVO OWB OXD PBX PKB PMH PRG RGA RID RSV RZT SCX SDF SER SGH SIV SJS SME SYM TEL TZR UMP USW UWL VES VNW VTA ZZV;ZJX AAF ABY AIK AMG AQX ARW AYS AZE BBP BGE BHC BIJ BKV BNL BQK CAE CDK CDN CEW CGC CHS CKF CKI CLW CPC CQF CQW CRG CTY CUB CWV CXU DAB DED DHN DLC DQH DTS DYB ECP EDN EGI EVB EZM FDW FIN FLO FPY GGE GNV GZH HEG HEY HOE HRT HVS HXD HYW INF JAX JES JKA JYL JZI LCQ LEE LHW LOR LRO MAI MAO MCO MGR MHP MKS MMT MNI MQW MUL MYR NBJ NBV NDZ NEN NFD NFJ NGS NIP NPA NRB NRQ NSE NSX NVI NZX OCF OGB OMN ORL OZR PAM PHH PNS PYG RBW RVJ SAV SFB SGJ SMS SSC SSI SVN SXS SYV TBR TLH TMA TVI UDG VAD VDF VDI VLD VPS VQQ XNO ZPH;ZKC AAO ALN ANY AOV AVK BBG BEC BKN BLV BUM BVO CEA CFV CHT CKA CNK COU CPS CQB CUH CYW DDC DEC DMO EGT EHA EMP END ENL EOK EOS EQA EWK EZZ FAM FLV FNB FOA FOE FRI FSK FTT FWB FYG GAG GBD GCK GCM GLY GOK GPH GRE GUY HAE HIG HQG HRU HSB HUT HYS IAB ICT IJX IRK IXD JEF JLN JWG LBL LLU LQR LRY LWC LXT LYO MBY MCI MDF MDH MHK MHL MKC MNF MPR MTO MVN MWA MYJ MYZ NVD OJC OLY OWI OWP OZS PCD PJY PNC PPF PPQ PTS PTT PYX RCM RSL RVS SAR SET SGF SLN SLO SPI STL SUD SWO TAZ TBN TOP TRX TUL TVB UBX UIN UKL ULS UUV VER VIH VLA WDG WLD WWR;ZLA AJO APV AVX AZC BFL BLH BNG BTY BUR BVU BYS CCB CLR CMA CNO CPM CRQ CXL DAG DLO EDW EED EMT FUL GCN HHR HII HND IFP IGM INS IPL IZA KNB LAS LAX LDR LGB LPC LSV MHV MIT MYF NFG NID NJK NKX NRS NSI NTD NUC NXP NYL OKB ONT OXR PAI PMD POC PSP PTV RAL REI RIR RIV RNM SAN SAS SBA SBD SBP SDM SEE SGU SLI SMO SMX SNA SZP TNP TNX TRM TSP UDD VBG VCV VGT VNY WHP WJF;ZLC AFO BAM BCE BHK BIL BKE BMC BNO BOI BPI BTF BTM BWW BYG BYI BZN CDC CII COD CTB DIJ DLN DPG DTA DUB EKO EKS ELY EMM ENV EUL EVW FBR FOM GDV GEY GFA GGW GNG GPI GTF HCR HLN HRF HSG HVE HVR HWQ IDA JAC JDN JER LGU LLJ LND LTY LVM LWL LWT MAN MLD MLF MLS MSO MUO MYL OGD OLF ONO PIH PNA POY PUC PVU PWD RED REO RIF RIW RKS RPX RVF RXE SBX SDY SHR SLC SMN SPK SUN TMT TVY TWF VEL WMC WRL WYS XWA;ZMA AGR APF AVO BCT BOW CHN COF COI DJT EYW FLL FMY FPR FXE GIF HST HWO IMM ISM LAL LNA MCF MIA MKY MLB MTH NQX OBE OPF PBI PCM PGD PHK PIE PMP RSW SEF SPG SRQ TIX TMB TNT TPA TPF TTS VNC VRB XMR;ZME ADF AIV APT ARG ASG AWM AYX AZU BDQ BGF BNA BPK BVX BWG BYH CBM CCA CEY CGI CHQ CIR CKM CKV CMD CRT CRX CVK CXW DCU DRP DXE DYR EIW EOD FCY FLP FSM FYE FYM FYV GDA GHM GLH GLW GNF GTR GWO GZS HAB HBZ HEE HKA HKS HOP HOT HRO HSV HUA HVC HZD IDL JAN JBR JSV JWN LIT LLQ LMS LRF LUG LUL MAW MBO MBT MDQ MEI MEM MKL MMS MPE MPJ MQY MRC MSL NJW NMM NQA ORK OSX PAH PBF PGR PLK PMU PVE PYN RBM RKR RNC RNV ROG RUE SGT SIK SLG SNH SRB SRC STF SUZ SYI SZY THA TKX TQH TUP TVR TZV UBS UCY UNO UOS UOX UTA VBT VKS XNA XNX;ZMP ABR ACB ACQ ADC ADU AEL AFK AGZ AHH AHQ AIG AIO AIT AMW ANE ANJ APN AQP ARV ASX ATY AUM AUW AXA AXN BAC BBB BCK BDE BDH BDJ BFA BIE BIS BKX BNW BRD BTA BTN BVN CAD CAV CBF CBG CCY CDD CEK CFE CHU CIN CIU CJJ CKC CKN CKP CLI CMX CNB COQ CQM CSQ CVX CWA DIK DLH DNS DRM DSM DTL DVL DVP DXX DYT EAG EAR EAU EBS EFW EGQ EGV ELO ERY ESC EST ETH EVM EVU EZS FAR FBL FBY FCM FET FFM FKA FKS FOD FOZ FRM FSD FXY GAF GCT GDB GDW GFK GFZ GHW GLR GOV GPZ GRB GRI GTG GWR GYL HBC HCD HCO HEI HIB HJH HNR HON HPT HSI HTL HYR HZE HZX ICL ICR IDG IFA IKV IKW IMT INL ISB ISQ ISW IWD JMR JMS JYG JYR LCG LEM LJF LNK LNL LRJ LSE LUM LVN LXL LYV MBG MBL MCD MCW MDS MDZ MEY MFI MGG MGN MHE MIB MIC MJQ MKA MKT MLE MML MNM MOP MOT MSP MTW MVE MWM MZH OCQ ODX OEO OFK OGM OLG OLU OMA ONA ONL OSC OTG OVL OWA PBH PCZ PEX PIR PKD PKF PLN PMB PMV PNM POH PQN PRO PWC PZQ RCX RDK RDR RGK RHI ROS ROX RPB RPD RQB RRL RRT RST RUG RWF RYM SAW SAZ SBU SCB SDA SGS SHL SKI SLH SPW SSQ STC STE STP SUE SUW SUX SWT SXK SYN TKC TKO TOB TQE TVC TVF TWM ULM VIQ VMR VVV VWU XVG YKN;ZNY ABE AVP BDR BGM BLM CDW CKZ CXY CZG DMW DXR DYL ELM EWR FOK FRG FWN HPN HVN HWV HZL IPT ISP ITH JFK JPX JRA JRB JSD LDJ LGA LHV LNS LOM MDT MGJ MJX MMU MPO MQS MSV MUI NEL OQN PHL PSB RDG RVL SMQ SNC SWF TEB THV UKT UNV WBW WRI XLL ZER;ZOA AHC APC AUN BIH BLU CCR CIC CPU CVH CXP DVO DWA EDU FAT FCH FLX GAB GOO HAF HES HGT HJO HTH HWD JAQ JMC KIC LHM LLR LOL LSN LVK MAE MCC MCE MER MEV MHR MMH MOD MPI MRY MYV NFL NLC OAK OAR OVE PAO PRB PVF RBL RDD RHV RIU RNO RTS SAC SCK SFO SJC SMF SNS SPZ SQL STS SUU SVE SYL TCY TLR TRK TVL VCB VIS WLW WVI;ZOB ADG AFJ AGC AKR AMN AOO AXQ BAX BFD BJJ BKL BQR BTP BUF BVI CAK CBE CDI CFS CGF CKB CLE DET DFI DKK DSV DTW DUH DUJ ELZ ERI FDY FIG FKL FNT FPK FZI GKJ GQQ GVQ HLG HMZ HTF HZY IAG IDI JHW JST JXN LAN LBE LNN LPR MBS MFD MGW MNN MPG MTC OLE ONZ OYM OZW PCW PEO PHD PIT PJC POV PTK RMY RNP ROC SDC TDZ TOL TSO TTF UCP USE VLL VVS WAY YIP YNG;ZSE AAT ACV ALW AST AWO BDN BFI BLI BOK BVS CEC CLM COE CVO DEW DLS EAT EBY EKA ELN EPH ESW EUG FCT FHR FOT GCD GEG GIC GRF HQM HRI JSY LGD LKV LMT LWS MFR MMV MWH NOW NRA NUW OLM OMK ONP ORS OTH PAE PDT PDX PFC PLU PSC PUW PWT RBG RDM RLD RNT SEA SFF SHN SIY SLE SPB SZT TCM TDO THM TIW TMK TTD UAO UIL VUO YKM;ZTL ACJ AFP AGS AHN AJR ALX ANB AND ASN ATL AUO AVL BHM BXG CCO CEU CHA CLT CNI CSG CSV CTJ CVC CZL DBN DCM DKX DNL DNN DYA DZJ EBA EET EHO EOE EQY EUF EXX FFC FGU FTY GAD GCY GEV GKT GMU GSO GSP GVL GYH HBI HKY HLX HMP HQU IIY INT IPJ JAU JCA JFX JQF JZP LGC LKR LQK LSF LUX LZU MAC MCN MGM MLJ MMI MNV MOR MRN MVC MWK OKZ OPN PDK PIM PLR PRN PSK PUJ PXE PYP RHP RKW RMG RUQ RVN RYY RZR SBO SCD SEM SPA SVH TCL TOC TRI TYS UKF UZA VJI VPC VUJ WDR WRB ZEF';
// Flights from abroad come with a code from another country, which the order does not cover: the blocks most seen on real flights into the US, 30 December 2026,
// by the start of the airport's code, the longest that fits.
const BCN_ABROAD = [['C', '05 10 13 22 26 63 70'], ['EG EI ED EH', '07 07 24 72'], ['E L G B D F H O U V', '24 72 07'], ['R Z VH VT W', '11 27 74'], ['MM', '61 61 42 32 21 26'], ['MK', '67'], ['MD', '41 31'], ['T M S', '05 11 13 14 23 33 57 72'], ['P', '11 24 37']];
const NO_CODE = '2000';      // what an aircraft squawks before it has a code of its own, such as one under tow
const BCN = {}, CENTER_OF = {}, oct4 = n => n.toString(8).padStart(4, '0'), bcnSpan = b => (b.length === 2 ? [parseInt(b, 8) * 64 + 1, parseInt(b, 8) * 64 + 63] : b.split('-').map(x => parseInt(x, 8)));
for (const r of BCN_BLOCKS.split(';')) BCN[r.slice(0, 3)] = r.slice(4).split('|').map(g => g.split(' ').filter(Boolean)); for (const r of BCN_CENTER.split(';')) for (const a of r.slice(4).split(' ')) CENTER_OF[a.length === 3 ? 'K' + a : a] = r.slice(0, 3);
const bcnAp = a => { a = String(a || '').toUpperCase(); return a.length === 3 ? 'K' + a : a; };
function bcnFrom(from, to) {      // the blocks to take a code from, best first
  from = bcnAp(from); const c = CENTER_OF[from], home = CENTER_OF[ICAO], B = BCN[c];
  if (!B) { const k = BCN_ABROAD.flatMap(([p, b]) => p.split(' ').map(x => [x, b])).filter(([x]) => from.startsWith(x)).sort((a, b) => b[0].length - a[0].length)[0], own = BCN[home]; return k && from[0] !== 'K' ? [k[1].split(' ')] : own ? [own[0], own[1]] : [['11']]; }
  if (c === CENTER_OF[bcnAp(to)] && B[3].length) return [B[3], B[4]];
  // the primary blocks first; New York has nine and seldom needs more, the others are into their secondary ones for half of their flights
  const x = Math.random(), i = c === 'ZNY' ? (x < 0.93 ? 0 : x < 0.99 ? 1 : 2) : x < 0.5 ? 0 : x < 0.92 ? 1 : 2; return [B[i], B[0], B[1], B[2]];
}
function giveCode(t, from, to) {
  const used = new Set(S.targets.map(o => o.beacon));
  for (const L of bcnFrom(from, to)) for (let k = 0; k < 12 && L.length; k++) { const [a, b] = bcnSpan(L[Math.floor(Math.random() * L.length)]), n = a + Math.floor(Math.random() * (b - a + 1)), c = oct4(n); if (n % 64 && !used.has(c)) { t.beacon = c; return; } }
}
// Business and private aircraft (traffic.json, generalAviation): by operator, by type, or an N-number. They have a ramp of their own.
const GENAV = TRAFFIC.generalAviation || {}, bizTerm = (cs, al, type) => (GENAV.terminal && GATES[GENAV.terminal] && ((GENAV.airlines || []).includes(al) || (GENAV.types || []).includes(type) || /^N\d/.test(cs || '')) ? GENAV.terminal : null);
function baseTarget(cs, al, type, cat, term) {
  return {
    cs, al, type, cat, heavy: 'ABCDE'.includes(cat),
    term: bizTerm(cs, al, type) || freightTerm(al, type) || termFor(term), beacon: NO_CODE,
    tid: nextTrackId++, pos: [0, 0], hdg: 0, gs: 0, alt: 0, tagged: true, susp: null,
    inhib: false, hist: [], disp: null, dispHdg: 0, ldr: null, sp1: '', sp2: '', fix: '',
    path: null, pi: 0, holdShort: null, clearedRwy: new Set(), stopReason: '', crossCleared: new Set(),
  };
}

// ---------------------------------------------------------------- vice link (desktop app only)
// When the app is signed on to a vice session, arrivals are vice's: they show here on final where vice has them,
// call the tower when approach switches them over, and become this sim's aircraft at touchdown, where vice lets go.
// vice has no landing clearance, so one that isn't cleared by short final is sent around through vice.
const LL0 = INFO.reference, FT_PER_LAT = 364000, FT_PER_LON = 364000 * Math.cos(LL0[1] * Math.PI / 180), FIELD_ELEV = INFO.elevation || 0;
const lonLatFt = (lon, lat) => [(lon - LL0[0]) * FT_PER_LON, (lat - LL0[1]) * FT_PER_LAT];
// The airport map comes from the FAA diagram, which is not exactly to scale: a position from vice lands on it through
// the same small correction the hold bars use (the fit of the FAA's published thresholds to the map's own).
const GEO = AP.geo || { x: [1, 0, 0], y: [0, 1, 0] };
const geoFt = (lon, lat) => { const p = lonLatFt(lon, lat); return [GEO.x[0] * p[0] + GEO.x[1] * p[1] + GEO.x[2], GEO.y[0] * p[0] + GEO.y[1] * p[1] + GEO.y[2]]; };
const AIR_NM = 15;   // airborne targets show, and are kept, out to here
const LINK = { on: false, deps: false, depSeen: new Set(), status: { state: 'off' }, info: null, seq: 0, note: '' };
// Where a carrier parks when there is no stand data for it (traffic.json, terminalGuide), and the airlines that use more than one
// terminal (terminalRules): the first rule that fits, by flight number, or for arrivals from abroad between two local times.
const GUIDE = TRAFFIC.terminalGuide || {}, hm2m = x => +x.slice(0, 2) * 60 + +x.slice(3);
function termOf(al, cs, from) {
  for (const u of TRAFFIC.terminalRules || []) { if (u.airline !== al || (u.flight && !new RegExp(u.flight).test(cs || '')) || (u.fromAbroad && (!from || /^(K|TJ|TI)/.test(from)))) continue;
    if (u.between) { const hm = new Intl.DateTimeFormat('en-US', { timeZone: INFO.timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).format(new Date(+simNow())).split(':'), m = (+hm[0] % 24) * 60 + +hm[1], a = hm2m(u.between[0]), b = hm2m(u.between[1]); if (a <= b ? m < a || m >= b : m < a && m >= b) continue; }
    return u.terminal; }
  const k = AIRLINES.find(a => a[0] === al); return k ? k[1] : GUIDE[al];
}
// the gates each airline parks at, with how often
const AL_GATES = TRAFFIC.gates || {};
// The approach it is flying, as the crew gives it on the first call. From vice: the one vice has it on (departures.json, approaches.names).
// Otherwise what the runway is worked with: visual when the weather allows it (a few ask for the ILS all the same), else the ILS, or
// what a runway without one has.
const APCH = Object.assign({ names: {}, visual: {}, instrument: {} }, PROC.approaches);
// An approach that is not straight in (departures.json, approaches.paths: its published fixes). Flown in visual conditions; one marked always, whatever the weather,
// where the runway has no other. bigTo: the types that take the other runway while it is in use.
const APATH = {};
const apOn = id => { const p = (APCH.paths || {})[id]; return !!p && !!RWYEND[id] && (p.always || wxSeeing().vmc); };
// The charted route onto a straight-in approach (departures.json, approaches.instrumentPaths): the ILS to 13L, by way of KMCHI and BUZON to TELEX, where the final
// begins. For the runway's bad weather, when its other approach is not flown. join: miles from the threshold to where the final begins; heights: feet, at so many miles.
const IROUTE = {}, iRoute = id => ((APCH.instrumentPaths || {})[id] && RWYEND[id] && !apOn(id) ? APCH.instrumentPaths[id] : null);
function routeFin(id, len) {
  const R = APCH.instrumentPaths[id], end = RWYEND[id]; let A = IROUTE[id];
  if (!A) {
    const on = R.join * NM; A = IROUTE[id] = { ...cutPath([...R.path.map(q => geoFt(q[1], q[0])), end.thr.slice()]), on };
    for (let k = 0; k < A.P.length; k++) if (Math.abs(offLine(A.P[k], end)) < 15 && A.cum[k] < on + 0.5 * NM) { A.on = A.cum[k]; break; }      // out of the turn
    A.side = offLine(A.P[0], end) < 0 ? -1 : 1;
  }
  return len > A.cum[0] ? null : { id, P: A.P, cum: A.cum, on: A.on, done: A.on - 0.3 * NM, d: len, off: null, side: A.side, alt: R.heights[0][1], heights: R.heights };
}
// turns, not corners, and how far it is from each point to the end
function cutPath(P) {
  for (let g = 0; g < 4; g++) { const Q = [P[0]]; for (let k = 0; k + 1 < P.length; k++) { const c = Math.min(0.25, 0.7 * NM / V.dist(P[k], P[k + 1]) * 0.9 ** g); Q.push(V.add(P[k], V.mul(V.sub(P[k + 1], P[k]), c)), V.add(P[k], V.mul(V.sub(P[k + 1], P[k]), 1 - c))); } Q.push(P[P.length - 1]); P = Q; }
  const cum = new Array(P.length).fill(0); for (let k = P.length - 2; k >= 0; k--) cum[k] = cum[k + 1] + V.dist(P[k], P[k + 1]); return { P, cum };
}
function apPath(id) {
  if (APATH[id]) return APATH[id]; const end = RWYEND[id], fx = APCH.paths[id].path.map(q => geoFt(q[1], q[0])), u = V.norm(V.sub(fx[0], fx[1])), last = fx[fx.length - 1], al = (end.thr[0] - last[0]) * end.dir[0] + (end.thr[1] - last[1]) * end.dir[1];
  let P = [V.add(fx[0], V.mul(u, 12 * NM)), ...fx, V.sub(end.thr, V.mul(end.dir, Math.min(4200, al * 0.6)))];
  for (let g = 0; g < 4; g++) { const Q = [P[0]]; for (let k = 0; k + 1 < P.length; k++) { const c = Math.min(0.25, 1.1 * NM / V.dist(P[k], P[k + 1]) * 0.9 ** g); Q.push(V.add(P[k], V.mul(V.sub(P[k + 1], P[k]), c)), V.add(P[k], V.mul(V.sub(P[k + 1], P[k]), 1 - c))); } Q.push(P[P.length - 1]); P = Q; }      // turns, not corners
  P.push(end.thr.slice()); const cum = new Array(P.length).fill(0); for (let k = P.length - 2; k >= 0; k--) cum[k] = cum[k + 1] + V.dist(P[k], P[k + 1]);
  let j = 0; for (let k = 0; k < P.length; k++) if (V.dist(P[k], fx[0]) < V.dist(P[j], fx[0])) j = k; return (APATH[id] = { P, cum, len: cum[j], id });      // len: from the first fix to the threshold
}
function apAt(A, d) { let k = 0; while (k < A.P.length - 2 && A.cum[k + 1] > d) k++; const a = A.P[k], b = A.P[k + 1], L = A.cum[k] - A.cum[k + 1], f = L > 0 ? (A.cum[k] - d) / L : 0; return { pos: V.add(a, V.mul(V.sub(b, a), f)), hdg: hdgOf(V.sub(b, a)) }; }
// The way in to a straight-in approach: a base leg, a cut of 25 or 30 degrees onto the final, and joining it further out or closer in. How far, from which side and
// at what angle is measured at Kennedy, runway by runway (740 landings of 29 to 31 December 2026; departures.json, approaches.joins; far: the share already lined up
// at nine and a half miles). The ILS to 13L has its charted route (routeFin). A runway with no figures is flown straight in from the edge, as is one where nothing else fits.
const between = q => { const x = Math.random() * (q.length - 1), k = Math.min(q.length - 2, Math.floor(x)); return q[k] + (q[k + 1] - q[k]) * (x - k); };
const offLine = (p, end) => (p[0] - end.thr[0]) * end.dir[1] - (p[1] - end.thr[1]) * end.dir[0];      // feet right of the final, looking down it to the runway
function finMake(id, len) {
  if (iRoute(id)) return routeFin(id, len);
  const J = (APCH.joins || {})[id], end = RWYEND[id]; if (!J || !end) return null;
  const vmc = wxSeeing().vmc, far = Math.random() < J.far, at = (far ? 9.4 + Math.random() * 5 : vmc ? between(J.near) : Math.max(8, between(J.near))) * NM; if (at > len - 0.8 * NM) return null;
  // two parallels both landing: each from its own side, never across the other's final
  const sib = S.cfg.arr.find(r => r !== id && RWYEND[r] && Math.abs(angDiff(RWYEND[r].hdg, end.hdg)) < 5), o = sib ? offLine(RWYEND[sib].thr, end) : 0;
  const side = sib ? (o > 0 ? -1 : 1) : Math.random() < J.left ? -1 : 1, cut = between(J.angle), base = 66 + Math.random() * 20, leg = (1.6 + Math.random() * 1.8) * NM;
  const from = (p, ang, L) => V.sub(p, V.mul(dirOf(end.hdg - side * ang), L)), J0 = V.sub(end.thr, V.mul(end.dir, at)), B = from(J0, cut, leg), C = from(B, base, 20 * NM);
  const P = [C], arc = (a, v, b) => { const u = V.norm(V.sub(a, v)), h0 = hdgOf(V.sub(v, a)), turn = angDiff(h0, hdgOf(V.sub(b, v))), tn = Math.tan(Math.abs(turn) * Math.PI / 360), k = Math.min(0.85 * NM * tn, 0.45 * V.dist(v, b), 0.45 * V.dist(a, v)), n = Math.max(3, Math.ceil(Math.abs(turn) / 3)), st = 2 * k / tn * Math.sin(Math.abs(turn) * Math.PI / 360 / n);
    let q = V.add(v, V.mul(u, k)); P.push(q); for (let i = 0; i < n; i++) { q = V.add(q, V.mul(dirOf(h0 + turn * (i + 0.5) / n), st)); P.push(q); } };
  arc(C, B, J0); arc(B, J0, end.thr);
  // through the line a little and back: mostly not to be seen, now and then a few hundred feet
  const ov = Math.min(450, 60 * Math.exp(Math.random() * 1.6 - 0.5) + (Math.random() < 0.06 ? 250 : 0)), a0 = V.dist(P[P.length - 1], end.thr), rt = [end.dir[1], -end.dir[0]], L = Math.min(1.5 * NM, a0 - 2 * NM);
  for (let i = 1; i <= 16; i++) P.push(V.add(V.sub(end.thr, V.mul(end.dir, a0 - L * i / 16)), V.mul(rt, -side * ov * Math.sin(Math.PI * i / 16) ** 2)));
  P.push(end.thr.slice()); const cum = new Array(P.length).fill(0); for (let k = P.length - 2; k >= 0; k--) cum[k] = cum[k + 1] + V.dist(P[k], P[k + 1]);
  return { id, P, cum, on: cum[cum.length - 18], done: cum[cum.length - 2], d: len, off: null, side, alt: at > 9.4 * NM || (at > 8.8 * NM && Math.random() < 0.5) ? 3000 : at < 5.6 * NM ? 1800 : 2000 };
}
const turningIn = t => !!t.fin && t.fin.d > t.fin.on;      // not on the final yet
const toGo = t => (t.apr ? t.apr.d : t.fin ? t.fin.d : V.dist(t.pos, RWYEND[t.rwy].thr));      // to the threshold the way it flies
// how far one is in front of the other on the way in: both on the same stretch in from the first fix, whichever of the two runways they end up on
const apAhead = (o, t) => (apPath(o.rwy).len - o.apr.d) - (apPath(t.rwy).len - t.apr.d);
function apchSay(t, rwy, id) {
  if (!id && t.apr) t.apch = APCH.paths[rwy].name;
  if (id) t.apch = APCH.names[id] || (/^I/.test(id) ? 'ILS' : /^RX/.test(id) ? 'RNAV X-ray' : /^RY/.test(id) ? 'RNAV Yankee' : /^R3/.test(id) ? 'RNAV Zulu' : /^R/.test(id) ? 'RNAV' : /^V/.test(id) ? 'VOR' : t.apch || 'ILS');
  if (!t.apch) { const w = wxSeeing(), vmc = (w.vis === null || w.vis >= 5) && (w.ceil === null || w.ceil >= 3000);
    t.apch = vmc && Math.random() < 0.8 ? APCH.visual[rwy] || 'visual' : APCH.instrument[rwy] || 'ILS'; }
  return `${t.apch} ${rwSay(rwy)}`;
}
function linkedArrival(tr, pos) {
  const al = tr.cs.slice(0, 3), known = AIRLINES.find(a => a[0] === al);
  const cat = CWT[tr.type] || ('ABCDEFGHI'.includes(tr.cwt) && tr.cwt) || 'F';
  const t = baseTarget(tr.cs, al, tr.type || '', cat, termOf(al, tr.cs, tr.from || (tr.strip && tr.strip.from) || '') || INFO.defaultTerminal); if (/^[0-7]{4}$/.test((tr.strip && tr.strip.sq) || '')) t.beacon = tr.strip.sq; else giveCode(t, tr.from || (tr.strip && tr.strip.from) || '', ICAO);
  usedCs.add(tr.cs);
  t.role = 'arr'; t.phase = 'final'; t.rwy = tr.rwy; t.pos = pos; t.hdg = tr.hdg; t.gs = tr.gs; t.alt = Math.max(0, tr.alt - FIELD_ELEV);
  t.landClr = false; t.link = true; t.vice = true; t.onTwr = false;
  return t;
}
// vice's departures from here that are due at the gate: park each at a stand of its airline's terminal, as one of ours
function linkDepartures(list) {
  const have = new Map(); for (const t of S.targets) if (t.viceDep) have.set(t.viceDep.key, t);
  let made = 0;
  for (const f of list) {
    const key = f.cs + '/' + f.day + '/' + f.minute, fix = fixCode(f.exit);
    const old = have.get(key); if (old) { if (fix && !old.fix) old.fix = fix; continue; }
    if (LINK.depSeen.has(key) || made >= 2) continue;                    // two new ones a second at most
    if (S.targets.some(t => t.cs === f.cs && t.phase !== 'gone')) continue; // that callsign is still here as an arrival
    const al = f.cs.slice(0, 3), known = AIRLINES.find(a => a[0] === al), cat = CWT[f.type] || 'F';
    const d = baseTarget(f.cs, al, f.type || '', cat, termOf(al, f.cs, '') || INFO.defaultTerminal);
    const pk = turnedAround(al, f.cs); let g;
    if (pk) { turnAround(pk, d); g = d.gate; usedCs.add(f.cs); d.fix = fix; d.rwy = depRwyFor(d); }
    else {
      const node = freeGate(d.term, d) ?? freeGate(termFor('?'), d); if (node === undefined) continue;
      g = GATE_AT[node]; usedCs.add(f.cs);
      d.role = 'dep'; d.phase = 'atgate'; d.node = node; d.gate = g; d.pos = G.nodes[node].slice(); d.fix = fix; d.rwy = depRwyFor(d); d.hdg = g ? g.hdg : 0;
      S.targets.push(d);
    }
    LINK.depSeen.add(key); made++;
    d.dest = f.dest; giveCode(d, ICAO, f.dest); d.viceDep = { key, day: f.day, minute: f.minute, off: f.off || 0, sent: false };
    depAtGate(d);
  }
}
function viceGoAround(t) {
  NATIVE.vice.goAround(t.cs, t.rwy).then(r => {
    if (r && r.ok) { if (t.link && t.phase === 'final') t.phase = 'goaround'; return; }
    // vice would not send it around (it lands there regardless), so it lands here too
    LINK.note = `vice did not take the go around for ${t.cs}: ${r && r.error || 'no answer'}`; showLink();
    if (t.phase === 'final' || t.phase === 'goaround') { t.phase = 'final'; t.landClr = true; }
  });
}
function linkFlown(list) {
  for (const t of S.targets) {
    if (!t.viceDep || t.viceDep.sent || t.phase === 'gone' || !list.includes(t.cs)) continue;
    if (['takeoff', 'climb'].includes(t.phase)) continue;
    t.phase = 'gone'; usedCs.delete(t.cs); sysNote(`vice launched ${t.cs} by itself, so it is taken off this scope.`);
  }
}
function linkTraffic(snap) {
  if (!LINK.on) return;
  if (snap.wx && snap.wx.raw) S.wx = { raw: snap.wx.raw, atis: snap.wx.atis || '', own: false, all: snap.wx.all || null };
  if (snap.radar) LINK.radar = snap.radar;
  LINK.seq = snap.seq; if (snap.simTime) { LINK.simTime = +new Date(snap.simTime); LINK.simAt = performance.now(); }
  if (S.paused !== snap.paused && !S.fresh) { S.paused = snap.paused; syncBar(); }      // not once this scope has started over on its own and the link is on its way out
  const rate = Math.max(1, Math.min(10, snap.rate || 1));
  if (S.rate !== rate) { S.rate = rate; syncBar(); }
  if (snap.deps) linkDepartures(snap.deps);
  if (snap.flown && snap.flown.length) linkFlown(snap.flown);
  const mine = new Map(); for (const t of S.targets) if (t.vice && t.phase !== 'gone') mine.set(t.cs, t);
  LINK.arrs = snap.tracks.filter(tr => tr.arr);
  for (const tr of snap.tracks) {
    if (!tr.arr) {
      const d = tr.dep ? S.targets.find(o => o.cs === tr.cs && o.role === 'dep' && o.phase !== 'gone') : null;
      if (d) {
        if (tr.strip) d.vstrip = tr.strip;
        // once it is climbing, the departure on this scope is vice's own track: it turns and climbs as vice flies it
        const agl = Math.max(0, tr.alt - FIELD_ELEV);
        if (d.viceDep && d.viceDep.sent && d.phase === 'climb' && !d.link && agl > 150) { d.link = true; d.vice = true; }
        if (d.link) { d.pos = geoFt(tr.lon, tr.lat); d.gs = tr.gs; d.alt = agl; d.hdg = tr.hdg; d.viceSeq = snap.seq; }
      }
      continue;
    }
    const end = RWYEND[tr.rwy], pos = geoFt(tr.lon, tr.lat), agl = Math.max(0, tr.alt - FIELD_ELEV);
    if (end && tr.on && LINK.info && LINK.info.known === false && !S.cfg.arr.includes(tr.rwy)) setRunways([...S.cfg.arr, tr.rwy], S.cfg.dep);
    let t = mine.get(tr.cs);
    if (!t) {
      if (!end || !tr.on || V.dist(pos, end.thr) > AIR_NM * NM || agl > 6000) continue;   // not yet established on an approach here
      t = linkedArrival(tr, pos); S.targets.push(t);
    }
    t.viceSeq = snap.seq; if (tr.strip) t.vstrip = tr.strip;
    if (t.phase === 'coast') { t.phase = 'final'; t.link = true; S.coasted = S.coasted.filter(c => c.cs !== t.cs); }
    if (t.link) {
      t.pos = pos; t.gs = tr.gs; t.alt = agl; t.hdg = tr.hdg;
      if (end && t.phase === 'final' && t.rwy !== tr.rwy) t.rwy = tr.rwy;
      // a go around that approach has brought back: established again, well out, pointing at the runway
      if (end && t.phase === 'goaround' && tr.on) {
        const al = (pos[0] - end.thr[0]) * end.dir[0] + (pos[1] - end.thr[1]) * end.dir[1];
        if (al < -2.5 * NM && Math.abs(angDiff(tr.hdg, end.hdg)) < 40) { t.phase = 'final'; t.rwy = tr.rwy; t.landClr = false; t.gaSent = false; t.onTwr = false; }
      }
    }
    if (tr.freq === '_TOWER' && !t.onTwr && t.phase === 'final') {
      t.onTwr = true; const e = RWYEND[t.rwy];
      radio(t.cs, `${callUp(t, 'Tower')}, ${Math.random() < 0.35 ? Math.max(1, Math.round(V.dist(t.pos, e.thr) / NM)) + ' mile final, ' : ''}${apchSay(t, e.id, tr.app)}.`);
    }
  }
  for (const t of S.targets) {
    if (!t.vice || !t.link || t.viceSeq === snap.seq || t.phase === 'coast') continue;      // vice no longer has this one
    const end = RWYEND[t.rwy];
    if (t.role === 'dep') { t.phase = 'gone'; continue; }   // vice has let go of the departure
    if (t.phase === 'final' && V.dist(t.pos, end.thr) < 1.0 * NM && t.alt < 600) {
      // it touched down there: from here it is this sim's aircraft, on the runway centreline
      const al = (t.pos[0] - end.thr[0]) * end.dir[0] + (t.pos[1] - end.thr[1]) * end.dir[1];
      t.link = false; t.pos = V.add(end.thr, V.mul(end.dir, al)); t.hdg = end.hdg; t.landClr = true;
    } else if (t.phase !== 'coast') coastStart(t);   // lost while in coverage: the track coasts
  }
}
function linkStatus(st) {
  LINK.status = st || { state: 'off' };
  const was = LINK.on; LINK.on = LINK.status.state === 'connected'; LINK.info = LINK.on ? LINK.status.info : null;
  LINK.deps = LINK.on && LINK.info.departures === 'vice';
  if (LINK.on && !was) {
    S.fresh = false; LINK.note = ''; LINK.lostSaid = new Set(); LINK.resetsSaid = 0; vsReset();   // the strips of this scope's own traffic go when a vice session takes over
    for (const t of S.targets) if (t.role === 'arr' && t.phase === 'final' && !t.vice) t.phase = 'gone';   // the sim's own arrivals make way
    // and so do its own departures still at the gate, when vice supplies the departures
    if (LINK.deps) { LINK.depSeen.clear(); for (const t of S.targets) if (t.role === 'dep' && !t.viceDep && !t.tow && ['atgate', 'push', 'ready'].includes(t.phase)) { t.phase = 'gone'; usedCs.delete(t.cs); } }
    const info = LINK.info, a = (info.arr || []).filter(r => RWYEND[r]), d = (info.depRunways && info.depRunways.length ? info.depRunways : info.dep || []).filter(r => RWYEND[r]);
    // a scenario this app has no runway data for: the landing runways are learned from the arrivals as they come
    setRunways(a.length ? a : info.known === false ? [] : S.cfg.arr, d.length ? d : S.cfg.dep);
    sysNote(`Joined vice session ${info.session} (${info.scenario}).`);
    sysNote(info.departures === 'vice' ? 'Departures: vice\'s flights. Each parks at a gate here and vice flies it when you clear it for takeoff.' : `DEPARTURES ARE NOT LINKED TO VICE (${info.departuresWhy || 'not linked'}): the ones on this scope are its own and vice will not see them.`);
    if (!info.privileged) sysNote('No instructor privileges in this session: vice will not take go arounds from here. Whoever creates the session ticks "Sign in with instructor/RPO privileges".');
  }
  if (LINK.on && was && LINK.info.lost && LINK.info.lost.length) { LINK.lostSaid = LINK.lostSaid || new Set(); for (const cs of LINK.info.lost) if (!LINK.lostSaid.has(cs)) { LINK.lostSaid.add(cs); sysNote(`vice accepted the launch of ${cs} but is not flying it: approach will not see that departure.`); } }
  if (LINK.on && was && LINK.info.modeResets && LINK.info.modeResets !== LINK.resetsSaid) { LINK.resetsSaid = LINK.info.modeResets; sysNote('vice was put back on automatic departures; this scope switched it to manual again.'); }
  if (!LINK.on && was) { for (const t of S.targets) if (t.link) coastStart(t); wxOwn(); LINK.radar = null; linkPrecip(null); }
  showLink(); liveWxWant();
}
function showLink() {
  const msg = document.getElementById('vicemsg'), tl = document.getElementById('tlink');
  const st = LINK.status, i = st.info;
  if (tl) tl.textContent = st.state === 'connected' ? `vice: ${i.session} (${i.tcw})` : st.state === 'connecting' ? 'vice: connecting' : '';
  const lines = [];
  if (st.state === 'connected') {
    lines.push(`Connected to "${i.session}" (${i.scenario}) as position ${i.tcw}.`);
    lines.push(`Landing ${i.arr.join(', ') || 'none'}, departing ${i.dep.join(', ') || 'none'}. Arrivals now come from vice; pause and speed follow vice.`);
    lines.push(i.departures === 'vice' ? 'Departures are vice\'s scheduled flights: they park at the gates here, and vice flies each one when it is cleared for takeoff.' : `Departures are still this scope's own (${i.departuresWhy || 'not linked'}).`);
    if (i.modeResets) lines.push(`vice was put back on automatic departures ${i.modeResets} time${i.modeResets > 1 ? 's' : ''} and this scope switched it to manual again; a departure vice launched meanwhile is taken off this scope.`);
    if (i.modeError) lines.push(`vice would not switch to manual departures: ${i.modeError}`);
    if (!i.privileged) lines.push('This sign on has no instructor privileges, so vice will not take go arounds from here: an arrival you do not clear lands anyway. For go arounds, whoever creates the session ticks "Sign in with instructor/RPO privileges".');
  } else if (st.state === 'connecting') lines.push('Connecting…');
  else if (st.state === 'error') lines.push(st.error);
  else lines.push(`Not connected. This build talks to vice ${st.release || '0.15.6'} (port ${st.port || 8031}).`);
  if (LINK.note) lines.push(LINK.note);
  if (msg) msg.textContent = lines.join(' '); { const v = document.getElementById('vicestate'); if (v) v.textContent = st.state === 'connected' ? `connected to ${i.session}` : st.state === 'connecting' ? 'connecting' : st.state === 'error' ? 'could not connect' : 'not connected'; }
  if (typeof showScenario === 'function') showScenario();
  const dis = document.getElementById('vicedisc'); if (dis) dis.disabled = st.state !== 'connected';
}
if (NATIVE && NATIVE.vice) {
  const box = document.getElementById('vicebox');
  if (box) {
    box.style.display = 'block'; document.getElementById('novice').style.display = 'none';
    const f = id => document.getElementById(id);
    try { const sv = JSON.parse(localStorage.getItem('asdex.vice') || '{}'); if (sv.host) f('vicehost').value = sv.host; if (sv.port) f('viceport').value = sv.port; if (sv.initials) f('viceinit').value = sv.initials; } catch (e) { }
    const remember = () => { try { localStorage.setItem('asdex.vice', JSON.stringify({ host: f('vicehost').value, port: f('viceport').value, initials: f('viceinit').value })); } catch (e) { } };
    f('vicefind').onclick = async () => {
      f('vicemsg').textContent = 'Looking for sessions…'; remember();
      const r = await NATIVE.vice.sessions(f('vicehost').value, +f('viceport').value);
      const sel = f('vicesess'); sel.innerHTML = '';
      if (!r.ok) { f('vicemsg').textContent = r.error; return; }
      for (const s of r.sessions) { const o = document.createElement('option'); o.value = s.name; o.textContent = `${s.name}: ${s.scenario}${s.password ? ' (password)' : ''}`; sel.appendChild(o); }
      f('vicemsg').textContent = r.sessions.length ? `${r.sessions.length} session${r.sessions.length > 1 ? 's' : ''} running. Pick one and connect.` : 'The server is up but no session is running. Start one in vice first.';
    };
    f('vicego').onclick = async () => {
      remember(); LINK.note = '';
      const r = await NATIVE.vice.connect({ host: f('vicehost').value, port: +f('viceport').value, session: f('vicesess').value, password: f('vicepass').value, initials: f('viceinit').value });
      if (r && r.ok && document.activeElement) document.activeElement.blur();
    };
    f('vicedisc').onclick = () => NATIVE.vice.disconnect();
    NATIVE.vice.onStatus(linkStatus); NATIVE.vice.onTraffic(linkTraffic); if (NATIVE.vice.onPrecip) NATIVE.vice.onPrecip(linkPrecip);
    NATIVE.vice.status().then(linkStatus);
  }
}

// Separation on final. Wake: FAA JO 7110.126B TBL 5-5-2 (on approach, the table vice uses), front category by row and back by
// column; 0 is no wake requirement, so minimum radar separation, 3 miles. It has to hold all the way to the threshold, where the
// one in front is at its slowest and the gap at its smallest.
const CWT_APP = [[0, 5, 6, 6, 7, 7, 7, 8, 8], [0, 3, 4, 4, 5, 5, 5, 5, 6], [0, 0, 0, 0, 3.5, 3.5, 3.5, 5, 6], [0, 3, 4, 4, 5, 5, 5, 6, 6], [0, 0, 0, 0, 0, 0, 0, 0, 4], [0, 0, 0, 0, 0, 0, 0, 0, 4], [0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0]];
const cwtOf = t => { const c = 'ABCDEFGHI'.indexOf(t.cat || ''); return c >= 0 ? c : t.heavy ? 2 : 5; };
const finalSep = (front, back) => CWT_APP[cwtOf(front)][cwtOf(back)] || 3;
// Final approach speed over the ground by type, with eight knots on the nose (windKt is from there): the middle one of each at Kennedy. It is the type and not the weight
// class that decides it. Crews differ from it by a few knots, in the speed they carry in, and in how far out they come back to it: most four to five and a half miles.
const VAPP = { A20N: 125, A21N: 128, A319: 124, A320: 131, A321: 135, A306: 121, A332: 130, A333: 129, A339: 131, A35K: 131, A359: 126, A388: 127, B38M: 139, B39M: 144, B738: 141, B739: 141, B744: 148, B748: 148, B752: 127, B763: 134, B764: 143, B772: 129, B77L: 140, B77W: 136, B788: 131, B789: 137, B78X: 140, BCS1: 121, BCS3: 129, CRJ9: 128, E75L: 129, E75S: 127, MD11: 141, C68A: 101, C56X: 112, C700: 105, F2TH: 122, LJ31: 112, PC24: 106, C402: 116, SR22: 92 };
const vappOf = t => VAPP[t.type] || (t.heavy ? 137 : /^(CRJ|E1[3-9]|E45|E75|E29)/.test(t.type || '') ? 127 : t.cat === 'I' ? 100 : 132);
const bell = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.73;
const flownBy = t => t.fly || (t.cs ? (t.fly = { v: Math.round(clampTo(bell() * 3.2, -7, 8)), hold: Math.round(Math.max(vappOf(t) + 12, 168 + bell() * 13)), slow: clampTo(4.75 + bell() * 0.95, 3, 7.3) * NM, in: Math.round(200 + bell() * 14) }) : { v: 0, hold: 165, slow: 4.75 * NM, in: 200 });
function finalKt(t, d) {
  const f = flownBy(t), v = vappOf(t) + f.v, w = windKt(t.rwy) + (t.em && t.em.fast || 0); if (d <= f.slow) return v + w;
  const n = Math.min(f.hold, v + 5 + (d - f.slow) / NM * 26); return (d > 9.5 * NM ? Math.min(Math.max(f.in, f.hold), n + (d - 9.5 * NM) / NM * 11) : n) + w;
}
// seconds for an arrival flying those speeds to come from d0 down to d1 (feet from the threshold), starting at gs0
// A speed from the tower (7110.65 5-7-1 to 5-7-4): held to five miles from the runway, or to the point given with it. From there, or when what was given is slower than
// it would fly by then, it goes on down to its final approach speed. Nobody flies slower than that.
const minKt = t => finalKt(t, 0), SPD_IN = 5 * 6076.12;
function spdTarget(t, d) {
  const n = finalKt(t, d), a = t.spd; if (!a) return n; if (a.min) return minKt(t);
  return d > (a.until || 5) * 6076.12 ? Math.max(minKt(t), a.kt) : Math.max(minKt(t), Math.min(n, a.kt));
}
const SPD_CMD = /^(S(\d{2,3})(\/U(\d{1,2}))?|SMIN|SMAX|SPRES|SS|S)$/;
function speedCmd(t, cmd, rb) {
  const cs = t.cs, m = SPD_CMD.exec(cmd), d = toGo(t), inside = d < SPD_IN, lo = minKt(t), now = Math.round(t.gs / 5) * 5, send = c => { if (t.link && NATIVE) NATIVE.vice.command(t.cs, c).then(r => { if (!r || !r.ok) { LINK.note = `vice did not take the speed for ${cs}: ${r && r.error || 'no answer'}`; showLink(); } }); };
  if (cmd === 'SS') { rb(`${now} knots, ${cs}.`); return ''; }
  if (cmd === 'S') { t.spd = null; send('S'); rb(`${anyOf('Resume normal speed', 'Normal speed')}, ${cs}.`); return ''; }
  if (inside && t.gs <= lo + 6 && (cmd === 'SMIN' || (m[2] && +m[2] <= t.gs + 3))) { rb(`${anyOf("We're already at final approach speed", "That's as slow as we can go", "We're at our approach speed")}, ${cs}.`); return ''; }
  if (cmd === 'SMIN') { t.spd = { min: true }; send('SMIN'); rb(`${inside ? anyOf('Slowing to final approach speed', 'Back to final approach speed') : anyOf('Slowest practical speed', 'Slowing to final approach speed')}, ${cs}.`); return ''; }
  if (inside && (cmd === 'SMAX' || cmd === 'SPRES' || +m[2] > t.gs + 5)) { rb(`Unable, we're slowing to final approach speed, ${cs}.`); return ''; }
  if (cmd === 'SMAX') { t.spd = { kt: 190 }; send('SMAX'); rb(`Maximum forward speed, ${cs}.`); return ''; }
  if (cmd === 'SPRES') { t.spd = { kt: now }; send('SPRES'); rb(`Maintain ${now} knots, ${cs}.`); return ''; }
  const kt = +m[2], u = +m[4] || 0; if (kt < 80 || kt > 250 || u > 20) return 'SPEED 80 TO 250';
  if (kt < lo - 3) { t.spd = { min: true }; send('SMIN'); rb(`Unable ${kt}, ${`minimum we can do is ${lo}`}, ${cs}.`.replace(/^Unable \d+, m/, m => anyOf(m, 'M'))); return ''; }
  if (kt > 210) { rb(`Unable ${kt} knots on final, ${cs}.`); return ''; }
  t.spd = { kt, until: u }; send(cmd); const g = kt < t.gs - 4 ? anyOf('Reduce speed to ', 'Slow to ', 'Reduce to ') : kt > t.gs + 4 ? 'Increase speed to ' : 'Maintain ';
  rb(`${g}${kt}${g === 'Maintain ' ? ' knots' : ''}${u ? ` until ${u} mile final` : ''}, ${cs}.`); return '';
}
function finalSecs(t, d0, d1, gs0) { let d = d0, gs = gs0, n = 0; while (d > d1 && n < 3000) { gs += Math.max(-1.5, Math.min(1.5, finalKt(t, d) - gs)); d -= gs * KT; n++; } return n; }
// down to the height it joins at a mile before it does
const finAlt = t => (t.fin.heights ? heightAt(t.fin.heights, t.fin.d / NM) : t.fin.alt + Math.max(0, Math.min(2500, (t.fin.d - t.fin.on - NM) / NM * 280)));
const heightAt = (H, d) => { for (let k = 0; k + 1 < H.length; k++) if (d < H[k + 1][0]) return H[k][1] + Math.max(0, d - H[k][0]) / (H[k + 1][0] - H[k][0]) * (H[k + 1][1] - H[k][1]); return H[H.length - 1][1]; };
function spawnArrival(sched) {   // sched: a flight of the day's schedule (vice's historical data), when that is the traffic
  // the landing runways take turns; one where the new arrival would not have its separation behind the one in front is skipped
  const dist = AIR_NM * NM, prev = S.targets.filter(t => t.role === 'arr' && (t.phase === 'final' || (t.phase === 'goaround' && t.ga && (t.ga.leg === 'base' || (t.ga.leg === 'toap' && t.ga.near)))));   // a go-around turning back in has its place in the sequence
  const ids = S.cfg.arr.filter(r => RWYEND[r]); let end = null;
  let a = sched ? vdTarget(sched) : makeTarget('arr');
  // not another flight for a terminal that has no gate left for it: every gate taken or spoken for by an arrival already inbound
  const gateLeft = t => { const g = GATES[t.term] && fitGates(t.term, t); if (!g) return true; if (!g.some(n => !gateBusy(n) && gateRoom(n, t))) return false; return g.length - S.targets.filter(o => o !== t && o.term === t.term && o.phase !== 'gone' && (o.gateDest || o.gate ? g.includes((o.gateDest || o.gate).node) && (o.role === 'arr' || ['atgate', 'push', 'parked'].includes(o.phase)) : o.role === 'arr' && sizeKey(o) === sizeKey(t))).length > 0; };
  for (let k = 0; k < 10 && !sched && !gateLeft(a); k++) { usedCs.delete(a.cs); a = makeTarget('arr'); }
  // room behind p: three miles at the start, and still the full separation (and a quarter mile) when p is over the threshold
  // two of them turning in from different places: never closer than the radar minimum, all the way to the final
  const clearOf = (fn, e, p) => { if (p.apr ? !fn : !fn && !p.fin) return true; const A = fn || (apOn(e.id) ? apPath(e.id) : null), B = p.fin || (p.apr ? apPath(p.rwy) : null), at_ = (f, d) => (f && d > (f.done || 0) ? apAt(f, d).pos : V.sub(e.thr, V.mul(e.dir, d))); let d1 = dist, d2 = toGo(p), g1 = finalKt(a, dist), g2 = p.gs;
    for (let k = 0; k < 40 && d2 > 0 && ((fn && d1 > fn.on) || (p.fin && d2 > p.fin.on) || (p.apr && d2 > 3 * NM)); k++) { if (V.dist(at_(A, d1), at_(B, d2)) < 2.9 * NM) return false; g1 += clampTo(finalKt(a, d1) - g1, -12, 12); g2 += clampTo(finalKt(p, d2) - g2, -12, 12); d1 -= g1 * KT * 8; d2 -= g2 * KT * 8; } return true; };
  const wayIn = e => { if (apOn(e.id)) return null; const W = a._in || (a._in = {}); return e.id in W ? W[e.id] : (W[e.id] = finMake(e.id, dist)); };
  const room = e => { const fn = wayIn(e), at = fn ? apAt(fn, dist).pos : apOn(e.id) ? apAt(apPath(e.id), dist).pos : V.sub(e.thr, V.mul(e.dir, dist)), s0 = apOn(e.id) ? apPath(e.id).len - dist : 0;
    if (apOn(e.id) && prev.some(p => (p.apr ? apPath(p.rwy).len - p.apr.d - s0 < Math.max(3.2, finalSep(p, a) + 0.2) * NM : p.phase === 'goaround' && V.dist(p.pos, at) < 8 * NM))) return false;
    return !prev.some(p => p.rwy === e.id && ((p.phase === 'final' && !p.apr && dist - toGo(p) < Math.max(3.2, finalSep(p, a) + 0.2) * NM) || V.dist(p.pos, at) < (p.phase === 'final' ? 3.2 : 6.5) * NM || (p.phase === 'final' && !clearOf(fn, e, p)) ||
    (p.phase === 'final' && finalSecs(a, dist, (finalSep(p, a) + 0.25) * NM, finalKt(a, dist)) < finalSecs(p, toGo(p), 0, p.gs)))); };
  for (let k = 0; k < ids.length && !end; k++) {
    const e = RWYEND[ids[(S.arrTurn = (S.arrTurn || 0) + 1) % ids.length]];
    if (room(e)) { end = e; break; }
    // too quick for the one in front, or turning in where that does not fit: approach has it at the other's speed, and then straight in as well
    const p = prev.filter(q => q.rwy === e.id && q.phase === 'final').sort((x, y) => toGo(y) - toGo(x))[0]; if (!p) continue;
    const was = flownBy(a), f = flownBy(p).own || flownBy(p), fin = a._in && a._in[e.id]; a.fly = { ...was, own: was, hold: Math.max(vappOf(a) + 8, Math.min(was.hold, f.hold)), slow: Math.max(was.slow, f.slow), in: Math.min(was.in, f.in) };
    if (room(e)) { end = e; break; } if (fin && !iRoute(e.id)) { a._in[e.id] = null; if (room(e)) { end = e; break; } a._in[e.id] = fin; } a.fly = was;
  }
  for (let k = 0; k < 8 && end && !sched && notFor('land', a.type).includes(end.id); k++) { usedCs.delete(a.cs); a = makeTarget('arr'); }   // a type that does not land there
  if (!a.from) a.from = airportFor(a); giveCode(a, a.from, ICAO);
  // the largest take the longer runway while the shorter one is worked with the curved approach; the rest do not
  if (end) { const T = APCH.bigTo || {}, B = T[end.id], from = Object.keys(T).find(k => T[k].runway === end.id && ids.includes(k)); if (B && apOn(end.id) && RWYEND[B.runway] && !RWYEND[B.runway].rwy.closed && B.types.includes(a.type)) end = RWYEND[B.runway]; else if (from && apOn(from) && !T[from].types.includes(a.type)) end = RWYEND[from]; }
  if (end && !room(end)) end = null;
  if (!end) { usedCs.delete(a.cs); return false; }
  a.role = 'arr'; a.phase = 'final'; a.rwy = end.id;
  a.pos = V.sub(end.thr, V.mul(end.dir, dist));
  a.hdg = end.hdg; a.gs = finalKt(a, dist); a.alt = 3000; a.landClr = false; a.onTwr = false; a.callAt = (6.5 + Math.random() * 1.5) * NM;   // approach sends it over about here
  if (apOn(end.id)) { const q = apAt(apPath(end.id), dist); a.apr = { id: end.id, d: dist, off: null }; a.pos = q.pos; a.hdg = q.hdg; }
  else { const fn = wayIn(end); if (fn) { a.fin = fn; const q = apAt(fn, dist); a.pos = q.pos; a.hdg = q.hdg; a.alt = finAlt(a); } }
  delete a._in; S.targets.push(a);
  return true;
}

// A departure first shows at its gate as an untagged target (the diamond). Its data tag comes up a few minutes later (2 to 5; under
// a minute and a half for the ones already at a gate when the scenario starts), and only then does it call for its push, or push
// with ramp control where the push stays in the non-movement area.
function depAtGate(d) { d.tagged = false; d.tagAt = S.t + (S.t < 30 ? 20 + Math.random() * 60 : 120 + Math.random() * 180); }
function depTagged(t) {
  t.tagAt = null; t.tagged = true; const g = t.gate;
  if (g && g.pushOntoTwy) t.readyCallAt = S.t + 15 + Math.random() * 45;
  else t.rampPushAt = S.t + 20 + Math.random() * 100;   // ramp control handles the push in the non-movement area
}
// How long an aircraft is on the gate between flights: narrow bodies and regional jets 30 to 40 minutes, heavies about an hour
// and a half, the A380 a little longer.
const turnaroundSec = t => 60 * (t.cat === 'A' ? 95 + Math.random() * 20 : t.heavy ? 80 + Math.random() * 20 : 30 + Math.random() * 10);
const turnedAround = (al, cs) => S.targets.filter(o => o.phase === 'parked' && !o.tagged && !(o.gateDest && o.gateDest.hangar) && o.turnAt && S.t >= o.turnAt && (!al || o.al === al) && (!cs || !byFlight(al) || o.term === termOf(al, cs, ''))).sort((x, y) => x.turnAt - y.turnAt)[0] || null;
// The parked aircraft becomes the next departure: the same target on the same stand, a new flight of the same airline.
function turnAround(o, d) {
  const g = o.gateDest || (AP.gates || []).reduce((b, x) => (!b || V.dist(G.nodes[x.node], o.pos) < V.dist(G.nodes[b.node], o.pos) ? x : b), null);
  d.tid = o.tid; d.role = 'dep'; d.phase = 'atgate'; d.gate = g; d.node = g ? g.node : o.node; d.pos = o.pos.slice(); d.hdg = o.hdg; d.term = g ? g.term : o.term; d.tagged = false;
  usedCs.delete(o.cs); S.targets[S.targets.indexOf(o)] = d; return d;
}
function spawnDeparture(sched) {
  if (!S.cfg.dep.length) return false;
  { const o = sched ? turnedAround(sched.cs.slice(0, 3), sched.cs) : turnedAround();
    if (o) { const d = turnAround(o, sched ? vdTarget(sched) : flightTarget(o.al, o.term, 'dep', o.type, o.cat)); d.fix = exitOf(d); d.rwy = depRwyFor(d); depTagged(d); return true; } }
  let d = sched ? vdTarget(sched) : makeTarget('dep');
  for (let k = 0; k < 8 && !sched && S.cfg.dep.every(r => notFor('depart', d.type).includes(r)); k++) { usedCs.delete(d.cs); d = makeTarget('dep'); }
  const node = freeGate(d.term, d);
  if (node === undefined) { usedCs.delete(d.cs); return false; }
  const p = G.nodes[node];
  const g = GATE_AT[node];
  d.role = 'dep'; d.phase = 'atgate'; d.node = node; d.gate = g; d.pos = p.slice(); d.fix = exitOf(d); d.rwy = depRwyFor(d);
  d.hdg = g ? g.hdg : 0;
  S.targets.push(d);
  depAtGate(d);
  return true;
}

// ---------------------------------------------------------------- tows
// Aircraft towed between their gates and their airline's hangar: JetBlue off TT, American between SC and SD. Ramp control sees to the push;
// at the ramp's edge the tug calls Ground and goes nowhere without a clearance. A tug with nothing on its bar keeps to the service roads.
const TOWS = TRAFFIC.tows || {}, TOW = { next: 0, seeded: false, max: TOWS.max || 1, n: 0, every: TOWS.every || [2400, 4800], base: TOWS.base || INFO.defaultTerminal,
  lines: (TOWS.hangars || []).map(l => ({ al: l.airline, term: l.terminal, hangar: l.hangar, types: l.types })),
  // The hard stands, and who leaves aircraft on them between flights: how many at once, how long, and how many moves a day on to them (w) against the hangar's (h).
  hard: (TOWS.hardStands || []).map(l => ({ al: l.airlines, term: l.terminal, w: l.perDay, h: l.hangarPerDay, max: l.max, min: l.minutes, seed: l.atStart, names: new RegExp(l.stands) })) };
const isHard = g => !!g && g.remote && isPax(g.term);
const hardSay = g => `hardstand ${/^[A-Z]/.test(g.name) ? phon(g.name) : g.name}`;
// a hard stand of that terminal that is open and takes it
const freeHard = (L, o) => { const c = (AP.gates || []).filter(g => g.term === L.term && g.remote && L.names.test(g.name) && gateFits(g, o) && !gateBusy(g.node) && gateRoom(g.node, o)); return c.length ? rnd(c).node : undefined; };
const hardFor = o => TOW.hard.find(L => L.al.includes(o.al));
const towSay = t => { const a = acTypeSay(t.type) || t.type; return `${/^[AEIOU]/i.test(a) ? 'an' : 'a'} ${a}`; };
const towAim = t => (t.tow.to.hangar ? `the ${termSay(t.tow.to.term)}` : isHard(t.tow.to) ? `${termSay(t.tow.to.term)}, ${hardSay(t.tow.to)}` : `${termSay(t.tow.to.term)}`);
function towCall(t, exit) { radio(t.cs, `${RN} Ground, ${t.cs}, ${t.gate && t.gate.hangar ? termSay(t.gate.term) : isHard(t.gate) && !exit ? hardSay(t.gate) : termSay(t.term) + ' ramp'}${exit ? ' at ' + phon(exit) : ''}, ${towSay(t)} in tow, request taxi to ${towAim(t)}.`); }
function tugDrive(a, b) {      // an empty tug from one place to the other by the service roads
  const road = n => G.adj[n].some(ei => G.edges[ei].kind === 'road'), n0 = nearestNode(a, road, true), n1 = nearestNode(b, road, true); if (n0 < 0 || n1 < 0 || n0 === n1) return null;
  const st = dijkstra(n0, n => n === n1, e => e.kind === 'road'); if (!st || !st.length) return null; const pts = [G.nodes[n0].slice()]; for (const l of st) pts.push(...edgePts(G.edges[l.ei], l.from).slice(1).map(p => p.slice()));
  const t = { cs: '', role: 'veh', phase: 'veh', tug: true, tagged: false, pos: pts[0].slice(), hdg: 0, gs: 0, alt: 0, vehKt: 18, node: n1, hist: [], tid: nextTrackId++, inhib: false, path: null, pi: 0, type: '', cat: '', heavy: false, sp1: '', sp2: '', crossCleared: new Set(), stopReason: '' };
  setPath(t, { pts, names: pts.map(() => ''), end: n1 }); t.rwyEntries = []; S.targets.push(t); return t.pathCum[0] / (18 * KT);
}
function towBegin(o, to) {
  let n = 0; for (let k = 1; k <= 9; k++) { const c = 'TUG' + ((TOW.n + k - 1) % 9 + 1); if (!S.targets.some(x => x.cs === c)) { n = c; break; } } if (!n) return false; TOW.n++;
  const from = o.gateDest, home = (AP.gates || []).find(g => g.term === (from.hangar ? TOW.base : to.term)), secs = tugDrive(G.nodes[(home || to).node], G.nodes[from.node]);
  o.role = 'dep'; o.phase = 'atgate'; o.gate = from; o.node = from.node; o.pos = G.nodes[from.node].slice(); o.hdg = from.hdg; o.term = from.term; o.tagged = false; o.tagAt = null; o.turnAt = null; o.rampPushAt = null; o.readyCallAt = null; o.pushApproved = false; o.pushDir = ''; o._pTry = 0;
  o.rwy = undefined; o.fix = ''; o.pushed = false; o.pushedOut = false; o.push = null; o.rampSelf = null; o.atEdge = false; o.suNose = null; o.taxiSpec = null; o.stopReason = ''; o.onGnd = true; o.onTwr = false; o.luaw = o.cto = false; o.link = false; o.saidTurns = null; o.crossCleared = new Set();
  o.tow = { to, own: o.cs, at: S.t + Math.min(secs || 60, 240) + 40 }; o.gateDest = to; o.cs = n; return true;
}
function towDone(t) {
  const w = t.tow; t.tow = null; t.cs = w.own; t.role = 'arr'; t.gate = null; t.gateDest = w.to; t.term = w.to.term; t.tagged = false; { const L = isHard(w.to) && hardFor(t); t.turnAt = w.to.hangar || L ? null : S.t + turnaroundSec(t); t.hangarTill = S.t + 60 * (L ? L.min[0] + Math.random() * (L.min[1] - L.min[0]) : 20 + Math.random() * 40); } t.node = w.to.node;
  const back = (AP.gates || []).find(g => g.term === (w.to.hangar ? TOW.lines.find(l => l.hangar === w.to.term).term : w.to.term)); if (back) tugDrive(t.pos, G.nodes[back.node]);
}
function towStep() {
  if (S.t < (TOW.t || 0) - 5) { TOW.next = 0; TOW.seeded = false; } TOW.t = S.t;      // a new session
  if (!TOW.seeded) { TOW.seeded = true; TOW.next = S.t + 900 + Math.random() * 1200;      // one or two already in each hangar
    for (const l of TOW.lines) for (let k = 0; k < 2; k++) { const ty = rnd(l.types), o = baseTarget(newCallsign(l.al), l.al, ty, '', l.hangar), n = freeGate(l.hangar, o); if (n === undefined) { usedCs.delete(o.cs); continue; } const g = GATE_AT[n];
      Object.assign(o, { role: 'arr', phase: 'parked', tagged: false, gateDest: g, term: l.hangar, node: n, pos: G.nodes[n].slice(), hdg: g.hdg, gs: 0, alt: 0, parkedAt: S.t, turnAt: null, hangarTill: S.t + 60 * (5 + Math.random() * 30) }); S.targets.push(o); }
    // and those standing on the hard stands
    for (const L of TOW.hard) for (let k = 0; k < L.seed; k++) { const al = rnd(L.al), R_ = AIRLINES.find(a => a[0] === al), ty = al === 'JBU' || al === 'AAL' ? rnd(TOW.lines.find(l => l.al === al).types) : rnd(Object.keys(R_ ? R_[3] : { A320: 1 }).filter(x => !/^A33/.test(x))), o = baseTarget(newCallsign(al), al, ty, CWT[ty] || 'F', L.term), n = freeHard(L, o); if (n === undefined) { usedCs.delete(o.cs); continue; } const g = GATE_AT[n];
      Object.assign(o, { role: 'arr', phase: 'parked', tagged: false, gateDest: g, term: L.term, node: n, pos: G.nodes[n].slice(), hdg: g.hdg, gs: 0, alt: 0, parkedAt: S.t, turnAt: null, hangarTill: S.t + 60 * (15 + Math.random() * L.min[1]) }); S.targets.push(o); }
    return; }
  if (S.t < TOW.next) return; TOW.next = S.t + 20; if (S.targets.filter(t => t.tow).length >= TOW.max) return;
  const pick = [];      // [aircraft, where to, how often against the others]
  for (const o of S.targets) { if (o.phase !== 'parked' || o.tagged || o.heavy || !o.gateDest || o.link) continue;
    const l = TOW.lines.find(q => q.al === o.al), L = hardFor(o), at = o.gateDest, n = (f, m) => S.targets.filter(x => x.phase !== 'gone' && x.gateDest && f(x.gateDest)).length < m;
    if (l && at.term === l.hangar) { if (S.t >= (o.hangarTill || 0)) pick.push([o, () => freeGate(l.term, o), L ? L.h : 4]); }
    else if (isHard(at)) { if (L && S.t >= (o.hangarTill || 0)) pick.push([o, () => freeGate(L.term, o), L.w]); }
    else if (o.turnAt && o.turnAt - S.t > 600) {
      if (l && at.term === l.term && n(g => g.term === l.hangar, 5)) pick.push([o, () => freeGate(l.hangar, o), L ? L.h / 4 : 1]);
      if (L && at.term === L.term && n(g => isHard(g) && g.term === L.term, L.max)) pick.push([o, () => freeHard(L, o), L.w / 4]); } }
  if (!pick.length) return; const [o, where] = pickW(pick, q => q[2]), n = where(); if (n === undefined) return;
  if (towBegin(o, GATE_AT[n])) TOW.next = S.t + TOW.every[0] + Math.random() * (TOW.every[1] - TOW.every[0]);
}
let VEH_ROADS = [];
function spawnVehicle() {
  // ramp vehicles keep to the service roads by the terminals, not the aircraft taxilanes
  const near = VEH_ROADS.length ? VEH_ROADS : (VEH_ROADS = G.edges.filter(e => e.kind === 'road' && e.len > 60 && (AP.gates || []).some(g => V.dist(G.nodes[g.node], e.pts[0]) < 900)));
  if (!near.length) return;
  const e = rnd(near); if (S.targets.some(o => V.dist(o.pos, e.pts[0]) < 250)) return;
  S.targets.push({ cs: '', role: 'veh', phase: 'veh', tagged: false, pos: e.pts[0].slice(), hdg: 0, gs: 8, alt: 0,
    node: e.a, hist: [], tid: nextTrackId++, inhib: false, path: null, pi: 0, type: '', cat: '', heavy: false, sp1: '', sp2: '', crossCleared: new Set(), stopReason: '' });
}

// ---------------------------------------------------------------- operations vehicles
// Port Authority operations vehicles (OPS1, OPS2 ...) patrol the taxiways. They follow the flow (A clockwise, B the other way),
// never pass or meet each other head on, keep off the runways, and get out of an aircraft's way by pulling onto the grass, so
// they never call and are never given an instruction. Now and then one parks for a while, off the pavement, at one of three places.
const VEH = INFO.vehicles || { names: [], homes: {} }, OPS = { want: VEH.names.length, names: VEH.names, comp: [], bays: [], parks: [] };
const opsWay = (e, from) => e.cw === undefined || ((e.cw === (from === e.a)) === ((e.flow || e.name) === RING.cw));   // one way on A and B, like the aircraft
function edgeCum(e) { if (!e.cum) { e.cum = [0]; for (let k = 1; k < e.pts.length; k++) e.cum.push(e.cum[k - 1] + V.dist(e.pts[k - 1], e.pts[k])); } return e.cum; }
function edgeAt(e, s) { const c = edgeCum(e); let k = 1; while (k < c.length - 1 && c[k] < s) k++; const f = (s - c[k - 1]) / ((c[k] - c[k - 1]) || 1); return [e.pts[k - 1][0] + (e.pts[k][0] - e.pts[k - 1][0]) * f, e.pts[k - 1][1] + (e.pts[k][1] - e.pts[k - 1][1]) * f]; }
// the points of edge e from the place s ft along it (not included) to one of its nodes (included)
function edgeCut(e, s, toNode) { const c = edgeCum(e); return toNode === e.b ? e.pts.filter((p, k) => c[k] > s + 1).map(p => p.slice()) : e.pts.filter((p, k) => c[k] < s - 1).map(p => p.slice()).reverse(); }
{
  const rel = (p, r) => { const v = V.sub(p, r.ends[0]); return [v[0] * r.dir[0] + v[1] * r.dir[1], Math.abs(v[0] * -r.dir[1] + v[1] * r.dir[0]), V.dist(r.ends[0], r.ends[1])]; };
  const beside = p => RWY.some(r => { const [al, la, L] = rel(p, r); return al >= 0 && al <= L && la < 300; });
  const behind = p => RWY.find(r => { const [al, la, L] = rel(p, r); return ((al < 0 && al > -800) || (al > L && al < L + 800)) && la < 400; }) || null;
  const along = e => { const out = []; for (let k = 0; k + 1 < e.pts.length; k++) { const a = e.pts[k], b = e.pts[k + 1], n = Math.max(1, Math.ceil(V.dist(a, b) / 60)); for (let j = 0; j <= n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]); } return out; };
  // taxiways only, clear of the runways' sides. Behind a runway's end a
  // taxiway is usable, but only while that runway is quiet (e.opsGate).
  for (const e of G.edges) {
    e.ops = false; e.opsGate = null;
    if (e.kind === 'road') { e.ops = true; e.road = true; continue; }   // a vehicle service road (OpenStreetMap): two way, never drawn
    if (e.kind !== 'twy' || e.rwy || e.xr) continue;
    const pts = along(e);
    if (pts.some(beside)) continue;
    e.ops = true; e.opsGate = pts.map(behind).find(Boolean) || null;
  }
  OPS.comp = G.nodes.map(() => -1); OPS.deg = G.nodes.map((_, n) => G.adj[n].filter(ei => G.edges[ei].ops).length); let nc = 0;
  G.nodes.forEach((_, n0) => {
    if (OPS.comp[n0] >= 0 || !OPS.deg[n0]) return;
    const c = nc++; OPS.comp[n0] = c; const todo = [n0];
    while (todo.length) { const n = todo.pop(); for (const ei of G.adj[n]) { const e = G.edges[ei]; if (!e.ops) continue; const m = edgeOther(e, n); if (OPS.comp[m] < 0) { OPS.comp[m] = c; todo.push(m); } } }
  });
  const size = []; OPS.comp.forEach(c => { if (c >= 0) size[c] = (size[c] || 0) + 1; });
  OPS.ok = G.nodes.map((_, n0) => {
    if (OPS.comp[n0] < 0 || OPS.deg[n0] < 2) return false;
    const seen = new Set([n0]), todo = [n0];
    while (todo.length) { const n = todo.pop(); for (const ei of G.adj[n]) { const e = G.edges[ei]; if (!e.ops || !opsWay(e, n)) continue; const m = edgeOther(e, n); if (!seen.has(m)) { seen.add(m); todo.push(m); } } }
    return seen.size >= 0.6 * size[OPS.comp[n0]];
  });
  const O = AP.ops || {};
  for (const [ei, s_, qx, qy] of O.bays || []) { const e = G.edges[ei]; if (e && e.ops && !e.opsGate) OPS.bays.push({ ei, s: s_, p: edgeAt(e, s_), q: [qx, qy] }); }
  for (const pk of O.parks || []) { const e = G.edges[pk.ei]; if (e && e.ops && pk.spots.length) OPS.parks.push({ name: pk.name, ei: pk.ei, s: pk.s, p: edgeAt(e, pk.s), spots: pk.spots, comp: OPS.comp[e.a] }); }
}
const opsOn = () => OPT.ops !== false;
const opsAircraft = o => o.role !== 'veh' && o.path && ['taxi', 'exit', 'lineup'].includes(o.phase) && o.pi < o.path.length - 1;
const opsOnPavement = o => o.ops && !o.arff && o.phase !== 'gone' && !o.opsPark && !o.opsAside;
const ROAD_EDGES = G.edges.filter(e => e.kind === 'road');
function opsOnRoad(t) { if (t._rdAt === undefined || S.t - t._rdAt >= 1 || S.t < t._rdAt) { t._rdAt = S.t; t._rd = ROAD_EDGES.some(e => Math.abs(e.pts[0][0] - t.pos[0]) < 4000 && Math.abs(e.pts[0][1] - t.pos[1]) < 4000 && polyNear([t.pos], e.pts, 10)) && !G.edges.some(e => e.kind === 'twy' && Math.abs(e.pts[0][0] - t.pos[0]) < 3000 && Math.abs(e.pts[0][1] - t.pos[1]) < 3000 && polyNear([t.pos], e.pts, 45)); } return t._rd; }
// nothing landing on, rolling on, lined up on or just off this runway
function opsQuiet(r) {
  for (const o of S.targets) {
    if (o.role === 'veh' || o.phase === 'gone') continue;
    if (inPoly(o.pos, r.poly) && (o.alt || 0) < 200) return false;
    if (!o.rwy || !r.ids.includes(o.rwy)) continue;
    if (['rollout', 'takeoff', 'lineup', 'lined'].includes(o.phase)) return false;
    const e = RWYEND[o.rwy];
    if (o.phase === 'final' && V.dist(o.pos, e.thr) < 4 * NM) return false;
    if ((o.phase === 'goaround' || o.phase === 'climb') && V.dist(o.pos, e.thr) < 3 * NM) return false;
  }
  return true;
}
const opsShut = e => e.opsGate && e.opsGate.ids.some(id => S.cfg.arr.includes(id) || S.cfg.dep.includes(id));   // behind the end of a runway in use: not for a patrol
let RUNON = null;      // the runways a vehicle was told to proceed on
function opsRoute(src, dst, cost, wide) {
  const dist = new Map([[src, 0]]), prev = new Map(), done = new Set(), heap = [[0, src]];
  while (heap.length) {
    let bi = 0; for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[bi][0]) bi = i;
    const [d, n] = heap.splice(bi, 1)[0]; if (done.has(n)) continue; done.add(n);
    if (n === dst) { const steps = []; let c = n; while (c !== src) { const [p, ei] = prev.get(c); steps.unshift({ from: p, ei }); c = p; } return steps; }
    for (const ei of G.adj[n]) {
      const e = G.edges[ei]; if (!(e.ops || (wide && ((e.kind === 'twy' && !e.rwy) || (RUNON && RUNON.includes(e.rwy))))) || !opsWay(e, n) || (!wide && opsShut(e))) continue;
      const m = edgeOther(e, n), nd = d + e.len * (cost ? cost(e) : 1) * (e.road ? 0.1 : e.ops ? 1 : 5);
      if (nd < (dist.has(m) ? dist.get(m) : 1e18)) { dist.set(m, nd); prev.set(m, [n, ei]); heap.push([nd, m]); }
    }
  }
  return null;
}
// the points of a route and, for each, the runway whose end it passes behind (or null)
function opsPts(src, steps) {
  const pts = [G.nodes[src].slice()], gate = [null];
  for (const st of steps) { const e = G.edges[st.ei]; for (const q of edgePts(e, st.from).slice(1)) { pts.push(q.slice()); gate.push(e.opsGate); } }
  return { pts, gate };
}
function opsSet(t, pts, gate) { setPath(t, { pts, names: pts.map(() => ''), end: undefined }); t.opsG = gate; }
// what a new route should keep off: taxiways an aircraft is about to use, and two-way ones another patrol is coming along
function opsCost(t) {
  const ac = S.targets.filter(opsAircraft), vs = S.targets.filter(o => o !== t && opsOnPavement(o) && o.path), w = new Map();
  for (const e of G.edges) {
    if (!e.ops) continue; const m = e.pts[Math.floor(e.pts.length / 2)];
    if (e.cw === undefined && !e.road && vs.some(o => alongRoute(o, m, 5000, 50) !== null)) w.set(e.i, 30);
    else if (ac.some(o => Math.abs(o.pos[0] - m[0]) < 6000 && Math.abs(o.pos[1] - m[1]) < 6000 && alongRoute(o, m, 6000, 100) !== null)) w.set(e.i, 6);
  }
  return e => w.get(e.i) || 1;
}
// the junctions a patrol at `from` can reach just now, keeping to the flow and off any stretch that is shut
function opsReach(from) {
  const seen = new Set([from]), todo = [from];
  while (todo.length) { const n = todo.pop(); for (const ei of G.adj[n]) { const e = G.edges[ei]; if (!e.ops || !opsWay(e, n) || opsShut(e)) continue; const m = edgeOther(e, n); if (!seen.has(m)) { seen.add(m); todo.push(m); } } }
  return seen;
}
// The service roads fall into separate stretches, joined only by taxiways. A vehicle works along the one it is on, and only now and
// then goes out on the taxiways to another.
const ROAD_PART = (() => { const c = G.nodes.map(() => -1); let k = 0; G.nodes.forEach((_, n0) => { if (c[n0] >= 0 || !G.adj[n0].some(ei => G.edges[ei].kind === 'road')) return; const id = k++, todo = [n0]; c[n0] = id; while (todo.length) { const n = todo.pop(); for (const ei of G.adj[n]) { const e = G.edges[ei]; if (e.kind !== 'road') continue; const m = edgeOther(e, n); if (c[m] < 0) { c[m] = id; todo.push(m); } } } }); return c; })();
const ROAD_SIZE = ROAD_PART.reduce((o, c) => { if (c >= 0) o[c] = (o[c] || 0) + 1; return o; }, {});
function opsDest(from, reach) {
  { const all = [...(reach || opsReach(from))].filter(n => n !== from && ROAD_PART[n] >= 0 && ROAD_SIZE[ROAD_PART[n]] >= 8 && ROAD_ONLY[n]), here = ROAD_PART[from], p0 = G.nodes[from];
    if (here >= 0 && ROAD_SIZE[here] >= 8 && Math.random() < 0.96) { const c = all.filter(n => ROAD_PART[n] === here), far = c.filter(n => V.dist(G.nodes[n], p0) > 900); if (far.length) return rnd(far); if (c.length) return rnd(c); }
    if (all.length) { if (here < 0) { const c = all.sort((a, b) => V.dist(G.nodes[a], p0) - V.dist(G.nodes[b], p0)); return c[Math.floor(Math.random() * Math.min(3, c.length))]; } const o = all.filter(n => ROAD_PART[n] !== here); if (o.length) return rnd(o); } }
  const R = [...(reach || opsReach(from))].filter(n => n !== from && OPS.ok[n]), p = G.nodes[from];
  const onRoad = Math.random() < 0.7;   // most runs are along the service roads; the rest are out on the taxiways
  for (const far of [2500, 900, 300]) { const c = R.filter(n => V.dist(G.nodes[n], p) > far), c2 = c.filter(n => ROAD_ONLY[n] === onRoad); if (c2.length) return rnd(c2); if (c.length) return rnd(c); }
  return -1;
}
const opsSpotFree = q => !S.targets.some(o => o.ops && o.phase !== 'gone' && o.opsSpot && V.dist(o.opsSpot, q) < 20);
// from a node: the next leg, a patrol to somewhere else on its part of the field or, now and then, to a parking place
function opsNext(t) {
  const from = t.opsNode, cost = opsCost(t), reach = opsReach(from), room = reach.size > 12;
  if ((S.t >= (t.opsNoPark || 0) || !room) && Math.random() < (ROAD_PART[from] >= 0 && ROAD_SIZE[ROAD_PART[from]] >= 8 ? 0.03 : room && !t.opsShort ? 0.3 : 0.75)) {   // more often where there is little room to patrol
    const pks = OPS.parks.filter(pk => pk.spots.some(opsSpotFree) && (reach.has(G.edges[pk.ei].a) || reach.has(G.edges[pk.ei].b)));
    if (pks.length) {
      const pk = rnd(pks), e = G.edges[pk.ei], spot = rnd(pk.spots.filter(opsSpotFree)); let best = null;
      for (const u of [e.a, e.b]) {   // come to it along the edge, the way the flow allows
        if (!opsWay(e, u)) continue; const st = u === from ? [] : opsRoute(from, u, cost); if (!st) continue;
        const r = opsPts(from, st), head = edgeCut(e, pk.s, u).reverse().slice(1), pts = [...r.pts, ...head, pk.p.slice(), spot.slice()], gate = [...r.gate, ...head.map(() => e.opsGate), e.opsGate, null];
        let L = 0; for (let k = 1; k < pts.length; k++) L += V.dist(pts[k - 1], pts[k]);
        if (!best || L < best.L) best = { pts, gate, L };
      }
      if (best) { opsSet(t, best.pts, best.gate); t.opsGoal = 'park'; t.opsSpot = spot.slice(); t.opsParkAt = pk; return true; }
    }
  }
  // now and then to another part of the field, across a runway: it holds short and asks the tower for the crossing
  if (OPT.opsCross !== false && S.t >= (t.opsNoCross || 0) && (S.t >= (OPS.crossNext || 0) || OPS.crossNext > S.t + 301) && Math.random() < 0.04) {
    const other = []; for (let n = 0; n < G.nodes.length; n++) if (OPS.ok[n] && !reach.has(n) && V.dist(G.nodes[n], G.nodes[from]) < 9000) other.push(n);
    for (let k = 0; k < 4 && other.length; k++) {
      const d = rnd(other); if (opsReach(d).size <= 12) continue;                      // somewhere it can go on from
      const st = opsRoute(from, d, cost, true); if (!st || !st.length) continue;
      const r = opsPts(from, st); r.pts[0] = t.pos.slice(); opsSet(t, r.pts, r.gate.map(() => null));
      if (!t.rwyEntries.length || t.rwyEntries.length > 2) continue;                 // one crossing at a time
      t.opsGoal = 'patrol'; t.opsNode = d; t.opsShort = false; t.opsCrossing = true; OPS.crossNext = S.t + 300; t.opsNoCross = S.t + 600 + Math.random() * 600; t.crossCleared = new Set(); return true;
    }
  }
  t.opsCrossing = false;
  for (let k = 0; k < 6; k++) {
    const d = opsDest(from, reach); if (d < 0) break; const st = opsRoute(from, d, cost); if (!st || !st.length) continue;
    const r = opsPts(from, st); r.pts[0] = t.pos.slice(); opsSet(t, r.pts, r.gate); t.opsGoal = 'patrol'; t.opsNode = d; t.opsShort = t.pathCum[0] < 2200; return true;
  }
  return false;
}
// back onto the taxiway from a parking place, and off on patrol
function opsLeavePark(t) {
  const pk = t.opsParkAt, e = G.edges[pk.ei], ends = [e.b, e.a].filter(u => opsWay(e, edgeOther(e, u)));   // leave the way the flow runs
  if (!opsClearAt(pk.p)) { t.opsPark = S.t + 10; return; }
  for (const u of Math.random() < 0.5 ? ends : ends.slice().reverse()) {
    const d = opsDest(u), st = d >= 0 ? opsRoute(u, d, opsCost(t)) : null; if (!st) continue;
    const r = opsPts(u, st), tail = edgeCut(e, pk.s, u);
    opsSet(t, [t.pos.slice(), pk.p.slice(), ...tail, ...r.pts.slice(1)], [null, e.opsGate, ...tail.map(() => e.opsGate), ...r.gate.slice(1)]);
    t.opsPark = 0; t.opsSpot = null; t.opsParkAt = null; t.opsGoal = 'patrol'; t.opsNode = d; t.opsNoPark = S.t + (t.pathCum[0] < 2200 ? 120 : 480) + Math.random() * 600; return;
  }
  t.opsPark = S.t + 15;
}
// nothing about to come through this point of a taxiway
function opsClearAt(p) {
  for (const o of S.targets) {
    if (o.role === 'veh' || o.phase === 'gone' || (o.alt || 0) > 50) continue;
    if (V.dist(o.pos, p) < 300 && o.gs > 1) return false;
    if (opsAircraft(o)) { const d = alongRoute(o, p, 3500, 120); if (d !== null && (o.gs >= 1 || d < 350)) return false; }
  }
  return true;
}
// the way ahead (points from where the vehicle would set off) is free: nothing standing on it, no aircraft about to cross it,
// no busy runway end to pass behind
function opsWayClear(pts, gate) {
  let acc = 0;
  for (let k = 1; k < pts.length && acc < 600; k++) {
    const a = pts[k - 1], b = pts[k], L = V.dist(a, b); acc += L;
    if (gate[k] && acc < 320 && !opsQuiet(gate[k])) return false;
    for (const o of S.targets) {
      if (o.phase === 'gone' || (o.alt || 0) > 50 || o.opsPark || o.opsAside || ['atgate', 'parked'].includes(o.phase)) continue;
      if (Math.abs(o.pos[0] - b[0]) > 2000 || Math.abs(o.pos[1] - b[1]) > 2000) continue;
      if (L > 0.5) { const u = Math.max(0, Math.min(1, ((o.pos[0] - a[0]) * (b[0] - a[0]) + (o.pos[1] - a[1]) * (b[1] - a[1])) / (L * L))); if (Math.hypot(o.pos[0] - a[0] - (b[0] - a[0]) * u, o.pos[1] - a[1] - (b[1] - a[1]) * u) < 90 && acc < 450) return false; }
      if (opsAircraft(o)) { const d = alongRoute(o, b, 1500, 70); if (d !== null && (o.gs >= 1 || d < 350)) return false; }
    }
  }
  return true;
}
// Off the pavement to let o by: into the nearest pull-off the vehicle can reach before o gets there, ahead if there is one,
// else a short way back. It waits there until the taxiway is clear and then carries on where it was going.
function opsPullOff(t, o, near) {
  const vO = o ? Math.max(o.gs, o.role === 'veh' ? 15 : 14) * KT : 1, eta = p => { if (!o) return null; if (!o.path) return V.dist(o.pos, p) < 350 ? 0 : null; const d = alongRoute(o, p, 5000, 110); return d === null ? null : d / vO; };
  const taken = q => S.targets.some(x => x !== t && x.ops && x.opsAside && V.dist(x.opsAside.q, q) < 60);
  let best = null;
  for (const b of OPS.bays) {
    if (Math.abs(b.p[0] - t.pos[0]) > 1900 || Math.abs(b.p[1] - t.pos[1]) > 1900 || taken(b.q)) continue;
    const dv = alongRoute(t, b.p, near || 1800, 4); if (dv === null) continue;
    const tA = eta(b.p); if (tA !== null && tA - (dv / (30 * KT) + 3) < 6) continue;
    if (!best || dv < best.dv) best = { b, dv };
  }
  if (best) {
    const b = best.b; let k = t.pi, acc = 0, a = t.pos;   // the piece of the route the pull-off leaves from
    for (; k < t.path.length - 1; k++) { const L = V.dist(a, t.path[k + 1]); if (acc + L >= best.dv - 0.5) break; acc += L; a = t.path[k + 1]; }
    const rest = t.path.slice(k + 1), gate = t.opsG.slice(k + 1), head = [t.pos.slice(), ...t.path.slice(t.pi + 1, k + 1), b.p.slice(), b.q.slice()];
    t.opsAside = { p: b.p, q: b.q, rest, gate, until: near ? S.t + 30 : 0 }; opsSet(t, head, head.map(() => null)); t.vehKt = near ? 15 : 30; return true;
  }
  // none ahead in time: one just behind
  let back = [t.pos.slice()], cum = [0], j = t.pi;
  for (; j >= 0 && cum[cum.length - 1] < 450; j--) {
    const a0 = back[back.length - 1], q0 = t.path[j];
    if (V.dist(a0, q0) > 1 && opsOneWayAt([(a0[0] + q0[0]) / 2, (a0[1] + q0[1]) / 2])) break;   // never back against the flow of A or B
    cum.push(cum[cum.length - 1] + V.dist(a0, q0)); back.push(q0);
  }
  for (const b of OPS.bays) {
    if (Math.abs(b.p[0] - t.pos[0]) > 500 || Math.abs(b.p[1] - t.pos[1]) > 500 || taken(b.q)) continue;
    for (let k = 0; k + 1 < back.length; k++) {
      const A_ = back[k], B_ = back[k + 1], L = V.dist(A_, B_); if (L < 0.5) continue;
      const u = ((b.p[0] - A_[0]) * (B_[0] - A_[0]) + (b.p[1] - A_[1]) * (B_[1] - A_[1])) / (L * L); if (u < 0 || u > 1) continue;
      if (Math.hypot(b.p[0] - A_[0] - (B_[0] - A_[0]) * u, b.p[1] - A_[1] - (B_[1] - A_[1]) * u) > 4) continue;
      const dv = cum[k] + u * L, tA = eta(b.p); if (tA !== null && tA - (dv / (30 * KT) + 5) < 4) continue;
      if (!best || dv < best.dv) best = { b, dv, k };
    }
  }
  if (!best) return false;
  const b = best.b, jj = t.pi - best.k;            // back[k + 1] is t.path[t.pi - k]: the route is rejoined from the pull-off onwards
  const rest = t.path.slice(jj + 1), gate = t.opsG.slice(jj + 1), head = [...back.slice(0, best.k + 1).map(p => p.slice()), b.p.slice(), b.q.slice()];
  t.opsAside = { p: b.p, q: b.q, rest, gate, until: near ? S.t + 30 : 0 }; opsSet(t, head, head.map(() => null)); t.vehKt = near ? 15 : 30; return true;
}
// Nowhere to pull off and the way ahead shut for good (another patrol coming the other way, a queue): back to the last junction
// and off another way. The one time a patrol turns round on a taxiway.
const opsOneWayAt = p => G.edges.some(e => e.cw !== undefined && e.ops && polyNear([p], e.pts, 6));
function opsTurnBack(t, force) {
  if (!t.path) return false;
  const back = [t.pos.slice()]; let node = -1;
  for (let j = t.pi; j >= 0; j--) { back.push(t.path[j].slice()); const n = NODE_AT.get(t.path[j].join()); if (n !== undefined && OPS.deg[n] >= 1 && V.dist(t.path[j], t.pos) > 20) { node = n; break; } }
  if (node < 0) { if (t.pi === 0 && t.opsNode !== undefined && t.opsGoal === 'patrol') { const n0 = NODE_AT.get(t.path[0].join()); if (n0 !== undefined) { t.opsNode = n0; t.path = null; return true; } } return false; }   // still at the junction it set off from: just go another way
  if (!force) for (let j = 0; j + 1 < back.length; j++) if (V.dist(back[j], back[j + 1]) > 30 && opsOneWayAt([(back[j][0] + back[j + 1][0]) / 2, (back[j][1] + back[j + 1][1]) / 2])) return false;   // not back against the flow of A or B
  opsSet(t, back, back.map(() => null)); t.opsNode = node; t.opsGoal = 'patrol'; t.opsSpot = null; t.opsParkAt = null; t.vehKt = 22; return true;
}
// An aircraft's route runs along the taxiway this vehicle is on: it leaves that route at the next junction, by taxiway, for a
// place the aircraft is not going. It does not drive onto the grass for it.
function opsVacate(t, o, avoid, maxAhead) {
  let k = t.pi + 1, node, ahead = V.dist(t.pos, t.path[Math.min(k, t.path.length - 1)]); for (; k < t.path.length; k++) { node = NODE_AT.get(t.path[k].join()); if (node !== undefined && OPS.deg[node] >= 2) break; if (k + 1 < t.path.length) ahead += V.dist(t.path[k], t.path[k + 1]); }
  if (k >= t.path.length || (maxAhead !== undefined && ahead > maxAhead)) return false;
  const nearPts = (pts, p) => { let acc = 0; for (let j = 0; j + 1 < pts.length && acc < 2500; j++) { const A_ = pts[j], B_ = pts[j + 1], L2 = (B_[0] - A_[0]) ** 2 + (B_[1] - A_[1]) ** 2 || 1, u = Math.max(0, Math.min(1, ((p[0] - A_[0]) * (B_[0] - A_[0]) + (p[1] - A_[1]) * (B_[1] - A_[1])) / L2)); if (Math.hypot(p[0] - A_[0] - (B_[0] - A_[0]) * u, p[1] - A_[1] - (B_[1] - A_[1]) * u) < 120) return true; acc += Math.sqrt(L2); } return false; };
  const cost = opsCost(t), cand = [...opsReach(node)].filter(n => n !== node && OPS.ok[n] && (!o || !o.path || alongRoute(o, G.nodes[n], 8000, 130) === null)).sort((x, y) => V.dist(G.nodes[x], G.nodes[node]) - V.dist(G.nodes[y], G.nodes[node])).slice(0, 10);
  let best = null;
  for (const d of cand) { const st = opsRoute(node, d, cost); if (!st || !st.length) continue; if (avoid && nearPts(opsPts(node, st).pts, avoid)) continue; let c = 0; for (const x of st) c += G.edges[x.ei].len * cost(G.edges[x.ei]); if (!best || c < best.c) best = { d, st, c }; }
  if (!best) return false;
  const r = opsPts(node, best.st), lead = t.path.slice(t.pi + 1, k).map(p => p.slice());
  opsSet(t, [t.pos.slice(), ...lead, ...r.pts], [null, ...lead.map(() => null), ...r.gate]); t.opsGoal = 'patrol'; t.opsNode = best.d; t.opsSpot = null; t.opsParkAt = null; t.opsCrossing = false; return true;
}
// "OPS 2, proceed via Alpha, Bravo, hold short of ...": out on to those taxiways in that order, along the last of them, and then on with its patrol.
// Behind a runway's end and across runways it goes only as it is told, and holds short like anyone else.
function opsVia(t, sp, far) {
  const run = sp.via.filter(v => v[0] === '@'); if (!run.length) return opsVia1(t, sp, far);
  const S0 = { ...sp, via: sp.via.map(v => (v[0] === '@' ? '@' + runOf(v) : v)), run: run.map(runOf) }, tries = [], end = S0.via[S0.via.length - 1];
  if (end[0] !== '@') tries.push(S0.via);
  else {      // no taxiway to leave by was given: to the far end, and off there
    const r = findRwy(run[run.length - 1].slice(1)), e = V.dist(t.pos, r.ends[0]) > V.dist(t.pos, r.ends[1]) ? r.ends[0] : r.ends[1];
    const nm = [...new Set(G.nodes.map((q, n) => n).filter(n => nodeIs(n, end)).sort((a, b) => V.dist(G.nodes[a], e) - V.dist(G.nodes[b], e)).flatMap(n => G.adj[n].map(ei => G.edges[ei]).filter(x => x.kind === 'twy' && x.name && !x.rwy && !x.closed && !CLOSED_TWY.has(x.name)).map(x => x.name)))];
    for (const x of nm.slice(0, 4)) tries.push([...S0.via, x]);
  }
  RUNON = S0.run; try { return tries.some(via => opsVia1(t, { ...S0, via }, true)); } finally { RUNON = null; }
}
function opsVia1(t, sp, far) {      // far: over a runway to get there, where nothing else will do; it holds short and asks
  if (!sp.via.length) return false; if (t.opsPark) { opsLeavePark(t); if (t.opsPark) return false; }
  const keep = {}; for (const k of ['path', 'pi', 'pathNames', 'pathEnd', 'pathKinds', 'pathCum', 'rwyEntries', 'opsG', 'stopReason']) keep[k] = t[k];
  let lead = [], node = t.opsNode;
  if (t.opsAside) lead = [t.opsAside.p.slice(), ...t.opsAside.rest.map(p => p.slice())];
  else if (t.path) for (let k = t.pi + 1; k < t.path.length; k++) { const n = NODE_AT.get(t.path[k].join()); lead.push(t.path[k].slice()); if (n !== undefined && G.adj[n].length > 1) { node = n; break; } }
  { const n = lead.length ? NODE_AT.get(lead[lead.length - 1].join()) : undefined; if (n !== undefined) node = n; } if (node === undefined) return false;
  const last = sp.via[sp.via.length - 1], rw = [...sp.holds, ...sp.cross, ...(sp.run || [])].map(findRwy).filter(Boolean), ht = sp.holds.filter(h => !findRwy(h)), wide = !!far || rw.length > 0, cands = [];
  const cost = e => (sp.via.includes(e.rwy ? '@' + e.rwy : e.name) ? 0.05 : 1) * (e.road ? 10 : 1);      // the taxiways named, not the service road beside them
  for (let n = 0; n < G.nodes.length; n++) if (n !== node && G.adj[n].some(ei => G.edges[ei].name === last && G.edges[ei].kind === 'twy' && (wide || G.edges[ei].ops)) && (wide || OPS.ok[n])) cands.push(n);
  let best = null, ways = d => [opsRoute(node, d, cost, wide)];
  if (sp.run && sp.run.length === 1 && sp.via[0][0] === '@') {      // straight to a runway: onto it by a way in that is near and leaves some of it to go along, then off where told
    const id = sp.run[0], r = findRwy(id.split('/')[0]), off = n => Math.abs((G.nodes[n][0] - r.ends[0][0]) * r.dir[1] - (G.nodes[n][1] - r.ends[0][1]) * r.dir[0]);
    const near = cands.filter(n => !nodeOnRunway(n, r.ids[0]) && off(n) < 1500).sort((a, b) => off(a) - off(b)).slice(0, 5); if (near.length) cands.splice(0, cands.length, ...near);
    RUNON = null; const ins = G.nodes.map((q, n) => n).filter(n => nodeOnRunway(n, r.ids[0]) && G.adj[n].some(ei => G.edges[ei].kind === 'twy' && !G.edges[ei].closed)).map(n => ({ n, st: n === node ? [] : opsRoute(node, n, null, true) })).filter(x => x.st && !x.st.slice(0, -1).some(q => nodeOnRunway(edgeOther(G.edges[q.ei], q.from), r.ids[0])));
    RUNON = sp.run; for (const x of ins) x.L = x.st.reduce((q, y) => q + G.edges[y.ei].len, 0);
    const pick = ins.sort((a, b) => a.L - b.L).filter((x, i, A) => i < 3 || x.L < A[0].L + 6000).slice(0, 8);
    ways = d => pick.map(x => { const b = opsRoute(x.n, d, cost, true); return b && b.length ? [...x.st, ...b] : null; });
  }
  for (const d of cands) for (const st of ways(d)) {
    if (!st || !st.length) continue; const seq = [], names = [], on = sp.run ? st.reduce((q, x) => q + (G.edges[x.ei].rwy ? G.edges[x.ei].len : 0), 0) : 0; let L = 0;
    for (const x of st) { const e = G.edges[x.ei]; const nm = e.rwy ? '@' + e.rwy : e.name; if (nm && seq[seq.length - 1] !== nm) seq.push(nm); if (e.name === last) L += e.len; }
    let i = 0; for (const n of seq) if (n === sp.via[i]) i++; if (i < sp.via.length || seq[seq.length - 1] !== last) continue;
    const r = opsPts(node, st); for (const x of st) { const e = G.edges[x.ei]; for (let j = 1; j < e.pts.length; j++) names.push(e.rwy ? 'RWY ' + e.rwy : e.name || ''); }
    const pts = [t.pos.slice(), ...lead.slice(0, Math.max(0, lead.length - (lead.length ? 1 : 0))), ...r.pts], ex = pts.length - r.pts.length;
    opsSet(t, pts, pts.map(() => null)); const en = t.rwyEntries.map(q => q.rwy); if (en.length > (sp.run ? 5 : 2)) continue;
    const tot = st.reduce((q, x) => q + G.edges[x.ei].len, 0), sc = (sp.run ? Math.max(0, 3500 - on) : 0) + Math.abs(L - 2500) + (tot - L) * 0.7 + en.filter(q => !rw.includes(q)).length * 8000 - en.filter(q => rw.includes(q)).length * 4000 - (ht.length && ht.every(h => st.some(x => nodeHasName(x.from, h))) ? 3000 : 0); if (!best || sc < best.sc) best = { sc, pts, names: [...new Array(ex).fill(''), ...names], d, en: en.length };
  }
  Object.assign(t, keep); if (!best) return !wide && opsVia1(t, sp, true);
  opsSet(t, best.pts, best.pts.map(() => null)); t.pathNames = best.names; while (t.pathNames.length < best.pts.length) t.pathNames.push('');
  Object.assign(t, { opsAside: null, opsHeld: false, hold: false, opsGoal: 'patrol', opsNode: best.d, opsSpot: null, opsParkAt: null, opsCrossing: best.en > 0, opsFar: OPS.ok[best.d] && opsReach(best.d).size > 12 ? 0 : 1, opsStill: 0, holdShorts: ht, opsForce: S.t + 45, stopReason: '' });
  t.crossCleared = new Set([...sp.cross, ...(sp.run || [])].map(c => findRwy(c).name)); for (const h of sp.holds) { const r = findRwy(h); if (r) t.crossCleared.delete(r.name); } return true;
}
function spawnOps() {
  const used = new Set(S.targets.filter(t => t.ops && t.phase !== 'gone').map(t => t.cs)), name = OPS.names.find(n => !used.has(n));
  if (!name) return;
  // those with a home of their own (airport.json, vehicles) work from there; the others work the ring of taxiways
  const k = OPS.names.indexOf(name), home = OPS.parks.find(p => p.name === VEH.ring), own = (VEH.homes || {})[name] ? OPS.parks.find(p => p.name === VEH.homes[name]) : null;
  const c = home ? home.comp : OPS.comp.find(x => x >= 0);
  const t = { cs: name, role: 'veh', phase: 'veh', ops: true, tagged: true, pos: [0, 0], hdg: 0, gs: 0, alt: 0, vehKt: 22, node: 0, hist: [], tid: nextTrackId++, inhib: false, path: null, pi: 0,
    type: '', cat: '', heavy: false, sp1: '', sp2: '', crossCleared: new Set(), stopReason: '', opsG: [] };
  // each starts out on a service road of its own
  { const big = Object.keys(ROAD_SIZE).map(Number).filter(c => ROAD_SIZE[c] >= 11).sort((a, b) => ROAD_SIZE[b] - ROAD_SIZE[a]), pt = big[k % big.length], c = G.nodes.map((_, n) => n).filter(n => ROAD_PART[n] === pt && ROAD_ONLY[n] && OPS.ok[n] && !S.targets.some(o => V.dist(o.pos, G.nodes[n]) < 400));
    for (let i = 0; i < 12 && c.length; i++) { const n = rnd(c); t.pos = G.nodes[n].slice(); t.opsNode = n; t.opsNoPark = S.t + 600; if (!opsNext(t)) continue; if (t.path.length > 1) t.hdg = hdgOf(V.sub(t.path[1], t.path[0])); S.targets.push(t); return; } }
  if (own && own.spots.some(opsSpotFree)) {
    const spot = own.spots.find(opsSpotFree); t.pos = spot.slice(); t.hdg = hdgOf(V.sub(spot, own.p)); t.opsSpot = spot.slice(); t.opsParkAt = own; t.opsGoal = 'park'; t.hid = true; t.opsPark = S.t + 60 + Math.random() * 300;
    S.targets.push(t); return;
  }
  if (k >= 2) return;
  for (let i = 0; i < 80; i++) {
    const n = Math.floor(Math.random() * G.nodes.length);
    if (OPS.comp[n] !== c || !OPS.ok[n] || S.targets.some(o => V.dist(o.pos, G.nodes[n]) < 900)) continue;
    t.pos = G.nodes[n].slice(); t.opsNode = n; t.opsNoPark = S.t + 120 + Math.random() * 600;
    if (!opsNext(t)) continue;
    if (t.path.length > 1) t.hdg = hdgOf(V.sub(t.path[1], t.path[0]));
    S.targets.push(t); return;
  }
}
// the ground a pushback still needs: where it stands and the rest of its push (not the whole ramp round it)
const pushGround = o => { if (o._pgT !== S.t) { o._pgT = S.t; o._pg = [hullAt(o, o.pos, o.hdg), ...sweepOf(o)]; } return o._pg; };
// An aircraft that has pushed, or is about to come out of a ramp, needs the piece of taxiway this vehicle is standing on: it goes, it does not wait there.
function opsInTheWay(t) { return S.targets.find(o => o.role === 'dep' && V.dist(o.pos, t.pos) < 1300 && (o.phase === 'ready' || (o.phase === 'push' && o.push && o.push.done) || (o.phase === 'taxi' && o.gs < 1)) && (o.phase === 'taxi' ? alongRoute(o, t.pos, 900, 110) !== null : polyNear([t.pos], exitPathOf(o), 110))) || null; }
// "vacate the taxiway": off it at the next junction, or back the way it came, or onto the nearest pull-off
function opsMove(t) { t.opsHeld = false; t.hold = false; t.opsForce = S.t + 25; t.opsStill = 0; const o = opsInTheWay(t); t.vehKt = 30; if (t.path && t.pi < t.path.length - 1 && opsVacate(t, o)) return true; if (opsTurnBack(t, true)) return true; if (opsPullOff(t, o)) return true; t.path = null; return opsNext(t); }
function opsStep(t, dt) {
  if (t.opsPark) { t.gs = 0; if (S.t < t.opsPark) return; opsLeavePark(t); if (t.opsPark) return; } if (t.hid) t.hid = false;
  let arrived = !t.path || t.pi >= t.path.length - 1;
  if (t.opsAside) {                                            // pulling off, or off and waiting
    if (!arrived) { t.hold = false; taxiStep(t, dt); return; }
    t.gs = 0; const A_ = t.opsAside; if (!A_.until) A_.until = S.t + 8;
    if (S.t < A_.until || !opsClearAt(A_.p) || !opsWayClear([A_.p, ...A_.rest], [null, ...A_.gate])) return;
    opsSet(t, [t.pos.slice(), A_.p.slice(), ...A_.rest], [null, null, ...A_.gate]); t.opsAside = null; t.vehKt = 22; arrived = false;
  }
  if (arrived) {
    if (t.opsGoal === 'park' && t.opsSpot && V.dist(t.pos, t.opsSpot) < 15) { t.opsPark = S.t + 600 + Math.random() * 900; t.hid = true; t.gs = 0; return; }   // parked: a few minutes, never the same twice
    if (S.t >= (t.opsNoSit || 0) && Math.random() < 0.18 && !S.targets.some(o => opsAircraft(o) && V.dist(o.pos, t.pos) < 1800)) { t.opsNoSit = S.t + 600; const b = OPS.bays.filter(x => V.dist(x.p, t.pos) < 320).sort((x, y) => V.dist(x.p, t.pos) - V.dist(y.p, t.pos))[0];
      if (b && t.opsNode !== undefined) { t.opsAside = { p: b.p, q: b.q, rest: [G.nodes[t.opsNode].slice()], gate: [null], until: S.t + 120 + Math.random() * 240 }; opsSet(t, [t.pos.slice(), b.p.slice(), b.q.slice()], [null, null, null]); return; } }
    // sent across a runway to where its patrol does not go: a minute there, then back over to the nearest place it does, asking for the crossing
    if (t.opsFar && !t.opsAside && t.opsGoal === 'patrol') { t.gs = 0; if (t.opsFar === 1) t.opsFar = S.t + 60; if (S.t < t.opsFar) return;
      const from = t.opsNode, L = G.nodes.map((_, n) => n).filter(n => OPS.ok[n] && ROAD_ONLY[n]).sort((a, b) => V.dist(G.nodes[a], t.pos) - V.dist(G.nodes[b], t.pos)).slice(0, 12); for (const d of L) { const st = opsRoute(from, d, null, true); if (!st || !st.length) continue; const r = opsPts(from, st); opsSet(t, r.pts, r.gate.map(() => null)); t.opsNode = d; t.opsFar = 0; t.opsCrossing = t.rwyEntries.length > 0; t.crossCleared = new Set(); return; } }
    if (!opsNext(t)) {   // nowhere to go just now: off the taxiway at the nearest pull-off, and try again in a while
      t.gs = 0; const b = OPS.bays.filter(x => V.dist(x.p, t.pos) < 260).sort((x, y) => V.dist(x.p, t.pos) - V.dist(y.p, t.pos))[0];
      if (b && t.opsNode !== undefined) { t.opsAside = { p: b.p, q: b.q, rest: [G.nodes[t.opsNode].slice()], gate: [null], until: S.t + 90 }; opsSet(t, [t.pos.slice(), b.p.slice(), b.q.slice()], [null, null, null]); }
      return;
    }
  }
  // Aircraft come first, and the vehicle stays on the pavement for them. One whose route comes onto or across the way ahead: stop
  // where it is, well back, so the wing clears the turn. One whose route runs along this taxiway: off that route at the next
  // junction. One being pushed back near the way ahead: wait.
  const soon = (o, d) => o.gs >= 1 || d < 350;
  let threat = null, wait = false;
  for (const o of S.targets) {
    if (!opsAircraft(o) || Math.abs(o.pos[0] - t.pos[0]) > 2600 || Math.abs(o.pos[1] - t.pos[1]) > 2600) continue;
    const onMe = alongRoute(o, t.pos, 2200, 100);
    if (onMe !== null) { if (soon(o, onMe) && (!threat || onMe < threat.d)) threat = { o, d: onMe }; continue; }
    let acc = 0, a = t.pos;
    for (let k = t.pi + 1; k < t.path.length && acc < 700; k++) {
      const b = t.path[k]; acc += V.dist(a, b); a = b; const d = alongRoute(o, b, 1500, halfSpan(o) + 60); if (d === null) continue;   // its wing, and 60 ft more
      if (!soon(o, d)) break;
      if (o.gs < 1 && d > 180 && S.t < (t.opsGo || 0)) break;     // it has waited and that aircraft is standing well back: across in front of it
      t.opsWhy = 'x ' + o.cs + ' ' + Math.round(o.gs) + ' ' + o.phase + ' ' + Math.round(d);
      if (acc > 60 || d / (Math.max(o.gs, 10) * KT) < 12) wait = true; else t.opsDash = S.t + 8;   // already at the crossing with time in hand: on through smartly, not left under the wing
      break;
    }
  }
  // an aircraft standing or crawling on the way ahead (a queue for a runway): another way at a junction before it, or stop well back from it
  let queued = null;
  // cleared across a runway, or on one: it goes straight over, and nothing below stops or turns it
  const onRwy = RWY.some(r => inPoly(t.pos, r.poly)) || (t.opsCrossing && t.crossCleared && t.crossCleared.size > 0);
  for (const o of S.targets) {
    if (onRwy || o.role === 'veh' || !o.cs || o.gs > 6 || !['taxi', 'holding', 'ready', 'lineup', 'clear', 'exit'].includes(o.phase) || Math.abs(o.pos[0] - t.pos[0]) > 1700 || Math.abs(o.pos[1] - t.pos[1]) > 1700) continue;
    const d = alongRoute(t, o.pos, 1600, 70); if (d !== null && (!queued || d < queued.d)) queued = { o, d };
  }
  if (queued) {
    const back = queued.d - halfLen(queued.o);
    if (S.t >= (t.opsQTry || 0)) { t.opsQTry = S.t + 15; if (opsVacate(t, null, queued.o.pos, back - 60)) queued = null; }
    if (queued && back < 330) { wait = true; t.opsWhy = 'queue ' + queued.o.cs; }
  }
  for (const o of S.targets) {
    if (o.phase !== 'push' || V.dist(o.pos, t.pos) > 900) continue;
    let acc = 0, a = t.pos; for (let k = t.pi + 1; k < t.path.length && acc < 600; k++) { acc += V.dist(a, t.path[k]); a = t.path[k]; if (acc < 320 && pushGround(o).some(h => hullGap(h, [a, a, a, a]) < 70)) { wait = true; t.opsWhy = 'push ' + o.cs; break; } }
  }
  // another patrol coming the other way on a two-way taxiway: the higher number goes back to the last junction
  let meet = null;
  if (!threat) for (const o of S.targets) {
    if (o === t || !opsOnPavement(o) || !o.path || (opsOnRoad(t) && opsOnRoad(o)) || (o.cs > t.cs && !(o.opsCantBack > S.t)) || (o.cs < t.cs && t.opsCantBack > S.t && !(o.opsCantBack > S.t)) || V.dist(o.pos, t.pos) > 1200) continue;
    if (alongRoute(t, o.pos, 1000, 50) !== null && alongRoute(o, t.pos, 1000, 50) !== null) { meet = o; break; }
  }
  // the stretch behind a runway's end is entered only while that runway is quiet
  if (!t.opsG[t.pi + 1]) { let acc = 0, a = t.pos; for (let k = t.pi + 1; k < t.path.length && acc < 260; k++) { acc += V.dist(a, t.path[k]); a = t.path[k]; if (t.opsG[k]) { if (!opsQuiet(t.opsG[k])) { wait = true; t.opsWhy = 'rwy ' + t.opsG[k]; } break; } } }
  if (!onRwy && !t.opsHeld && S.t < (t.opsForce || 0) && !S.targets.some(o => o.role !== 'veh' && onGround(o) && V.dist(o.pos, t.pos) < 500 && hullGap(hullAt(o, o.pos, o.hdg), [t.pos, V.add(t.pos, V.mul(dirOf(t.hdg), 90)), t.pos, t.pos]) < 25)) wait = false;      // told to go on: it goes, unless that puts it under a wing
  if (!onRwy && !t.opsHeld && t.gs < 1 && S.t >= (t.opsClr || 0)) { t.opsClr = S.t + 6; if (opsInTheWay(t) && (t.opsStill || 0) > 5) { t.opsClr = S.t + 30; opsMove(t); return; } }
  if (onRwy) wait = false; else if (t.opsHeld) { wait = true; t.opsWhy = 'told to hold'; }
  t.hold = wait;
  if (threat && !onRwy) {
    const headOn = alongRoute(t, threat.o.pos, 2500, 110) !== null;
    if (headOn) {                                                  // it is coming along this taxiway towards the vehicle: round, and back to the last junction
      t.hold = false; t.vehKt = 30;
      if (S.t >= (t.opsTry || 0)) { t.opsTry = S.t + 10; if (!opsTurnBack(t, true) && opsPullOff(t, threat.o, 600)) return; }
    } else if (wait) {                                             // held, with one coming up behind: the one time it leaves the pavement
      if (threat.d < 700 && threat.o.gs >= 1 && S.t >= (t.opsTry || 0)) { t.opsTry = S.t + 10; if (opsPullOff(t, threat.o, 600)) return; }
    } else {
      t.vehKt = 30;                                                // ahead of it, and off its route at the next junction
      if (S.t >= (t.opsTry || 0)) { t.opsTry = S.t + 20; opsVacate(t, threat.o); }
    }
  } else if (!onRwy) { t.vehKt = S.t < (t.opsDash || 0) ? 30 : 22; if (meet && S.t >= (t.opsTry || 0)) { t.opsTry = S.t + 5; if (!opsTurnBack(t)) { t.hold = true; t.opsCantBack = S.t + 40; if (meet.opsCantBack > S.t && V.dist(meet.pos, t.pos) < 500 && t.cs > meet.cs) opsPullOff(t, meet, 400); } } else if (meet) t.hold = true; }
  // whatever else it had in mind, it does not drive into an aircraft that is standing there
  if (!onRwy && t.path && t.path[t.pi + 1] && t.gs > 0) { const go = V.sub(t.path[t.pi + 1], t.pos), L = V.len(go);
    if (L > 1) { const p = V.add(t.pos, V.mul(go, Math.min(1, (30 + t.gs * 3) / L)));
      for (const o of S.targets) { if (o.role === 'veh' || o.gs > 3 || !o.type || !onGround(o) || V.dist(o.pos, t.pos) > 400) continue; const h = hullAt(o, o.pos, o.hdg), now = hullGap(h, [t.pos, t.pos, t.pos, t.pos]); if (now > 8 && hullGap(h, [p, p, p, p]) < 15 && hullGap(h, [t.pos, p, t.pos, p]) < 15) { t.hold = true; t.gs = Math.min(t.gs, 3); t.opsWhy = 'behind ' + o.cs; if (S.t >= (t.opsQTry || 0)) { t.opsQTry = S.t + 15; if (opsVacate(t, null, o.pos, 0) || opsTurnBack(t, true)) t.hold = false; } break; } } } }
  const wasHs = (t.stopReason || '').startsWith('hs:');
  taxiStep(t, dt);
  // holding short of a runway it wants to cross: it has asked the tower; with no answer in a few minutes it gives the crossing up
  if ((t.stopReason || '').startsWith('hs:')) {
    if (!wasHs) t.opsReq = S.t;
    else if (S.t - t.opsReq > (t.inspect ? 900 : 200) || (threat && threat.d < 1200 && S.t - t.opsReq > 4)) { radio(t.cs, `${RN} Tower, ${t.cs}, ${t.inspect ? 'cancel the inspection' : 'cancel the crossing'}, ${S.t - t.opsReq > 200 ? "we'll stay this side" : 'giving way to the ' + airlineSay(threat.o)}.`); t.opsNoCross = S.t + 1200; t.stopReason = ''; t.opsCrossing = false; t.crossCleared = new Set(); if (!opsTurnBack(t, true)) { const n = nearestNode(t.pos, x => OPS.ok[x] && ![0.2, 0.4, 0.6, 0.8, 1].some(f => RWY.some(r => inPoly([t.pos[0] + (G.nodes[x][0] - t.pos[0]) * f, t.pos[1] + (G.nodes[x][1] - t.pos[1]) * f], r.poly))), true); t.opsNode = n; opsSet(t, [t.pos.slice(), G.nodes[n].slice()], [null, null]); } return; }
  }
  { const onR = RWY.find(r => inPoly(t.pos, r.poly)); if (t._onRwy && !onR) { t.crossCleared = new Set([...t.crossCleared].filter(n => { const r = RWY.find(x => x.name === n); return r && !r.ids.includes(t._onRwy) && goesAlong(t, r); })); } t._onRwy = onR ? onR.ids[0] : null; }
  // held up a long time with nothing coming (a queue, a busy runway end): back to the last junction and off another way
  t.opsStill = t.gs < 0.5 && !t.opsAside && !(t.stopReason || '').startsWith('hs:') ? (t.opsStill || 0) + dt : 0;
  if (t.opsStill > 20 && t.hold) t.opsGo = S.t + 15;
  if (t.opsStill > 90 && opsTurnBack(t)) { t.opsStill = 0; t.hold = false; }
}

// ---------------------------------------------------------------- fire trucks and ambulances
// Kennedy's two fire stations are where the Port Authority's own rescue vehicles stand on the ground radar (airport.json, rescue). The trucks move as a group behind
// their lead: it does the talking, and one clearance takes them all across together. They wait short of the landing runway near where the aircraft touches down, follow it
// down the runway when the tower says so, and then: a serious one stops and they surround it and look it over; the others they follow to the gate.
// An ambulance keeps to the service roads and meets a sick passenger at the gate. It is not on the scope unless it has to cross a taxiway.
const RSC = INFO.rescue || { stations: [], link: [] }, FIRE = { G: [], call: [] }, isUnit = t => !!(t.arff || t.medic);
const SERIOUS = new Set(['fire', 'smoke', 'pipe', 'hyd', 'geardn']), NEEDS_TUG = { hyd: 0.6, geardn: 1, fire: 0.35, smoke: 0.2, pipe: 0.2 };
const NODE_RWY = G.nodes.map((_, n) => { for (const ei of G.adj[n]) if (G.edges[ei].rwy) return findRwy(G.edges[ei].rwy.split('/')[0]); return null; });
const RLINK = (() => {      // the perimeter road round the end of a runway that the station uses
  const L = (RSC.link || []); if (L.length < 3) return null; const near = p => { let b = -1, d = 1e9; G.nodes.forEach((q, n) => { const x = V.dist(p, q); if (x < d && G.adj[n].some(ei => G.edges[ei].kind === 'twy' && !G.edges[ei].rwy)) { d = x; b = n; } }); return b; };
  const a = near(L[0]), b = near(L[L.length - 1]), pts = [G.nodes[a], ...L.slice(1, -1), G.nodes[b]].map(p => p.slice()); return a === b ? null : { a, b, pts, len: pts.reduce((s, p, i) => (i ? s + V.dist(p, pts[i - 1]) : 0), 0) };
})();
const okWay = (e, roads) => (roads ? e.kind === 'road' : e.kind === 'twy' || e.kind === 'road' || !!e.rwy);
function onEdge(p, roads, noRwy) {      // the nearest piece of road or taxiway: { e, s, q, d }
  let b = null; for (const e of G.edges) { if (!okWay(e, roads) || (noRwy && e.rwy)) continue; const c = edgeCum(e);
    for (let k = 1; k < e.pts.length; k++) { const a = e.pts[k - 1], z = e.pts[k], L = c[k] - c[k - 1]; if (L < 0.1) continue; const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * (z[0] - a[0]) + (p[1] - a[1]) * (z[1] - a[1])) / (L * L))), q = [a[0] + (z[0] - a[0]) * u, a[1] + (z[1] - a[1]) * u], d = V.dist(p, q); if (!b || d < b.d) b = { e, s: c[k - 1] + u * L, q, d }; } }
  return b;
}
// every way out from a place: how far to each junction, and the points of the way there
function waysFrom(p, o = {}) {
  const at = onEdge(p, o.roads, o.noRwy); if (!at) return null; const D = new Map(), prev = new Map(), done = new Set(), heap = [], put = (d, n, how) => { if (d < (D.has(n) ? D.get(n) : 1e18)) { D.set(n, d); prev.set(n, how); heap.push([d, n]); } };
  const free = r => o.rwy && r === o.rwy, step = (e, n, len) => (e.rwy ? (free(findRwy(e.rwy.split('/')[0])) ? len : len * 6 + 4000) : (e.kind === 'road' ? len * 0.9 : len) * (o.via && o.via.length && !o.via.includes(e.name) ? 4 : 1)) + (!e.rwy && NODE_RWY[n] && !free(NODE_RWY[n]) ? 3000 : 0);
  for (const u of [at.e.a, at.e.b]) { const tail = edgeCut(at.e, at.s, u); put(step(at.e, u, Math.abs(u === at.e.b ? edgeCum(at.e)[at.e.pts.length - 1] - at.s : at.s)), u, { pts: [at.q.slice(), ...tail] }); }
  while (heap.length) { let bi = 0; for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[bi][0]) bi = i; const [d, n] = heap.splice(bi, 1)[0]; if (done.has(n)) continue; done.add(n);
    for (const ei of G.adj[n]) { const e = G.edges[ei]; if (!okWay(e, o.roads)) continue; const m = edgeOther(e, n); if (!done.has(m)) put(d + step(e, m, e.len), m, { from: n, e }); }
    if (RLINK && !o.roads && (n === RLINK.a || n === RLINK.b)) { const m = n === RLINK.a ? RLINK.b : RLINK.a; if (!done.has(m)) put(d + RLINK.len, m, { from: n, link: n === RLINK.a ? RLINK.pts : RLINK.pts.slice().reverse() }); } }
  const to = n => { if (!D.has(n)) return null; const L = []; let c = n; for (;;) { const h = prev.get(c); if (h.pts) { L.unshift(...h.pts); break; } L.unshift(...(h.link || edgePts(h.e, h.from)).slice(1)); c = h.from; } return L.map(q => q.slice()); };
  const toPoint = q => { const z = onEdge(q, o.roads); if (!z) return null; if (z.e === at.e) return [at.q.slice(), ...(z.s >= at.s ? z.e.pts.filter((_, k) => edgeCum(z.e)[k] > at.s && edgeCum(z.e)[k] < z.s) : z.e.pts.filter((_, k) => edgeCum(z.e)[k] < at.s && edgeCum(z.e)[k] > z.s).reverse()).map(x => x.slice()), z.q.slice()];
    const f = z.e.rwy && !free(findRwy(z.e.rwy.split('/')[0])) ? 6 : 1, c = [[z.e.a, z.s], [z.e.b, edgeCum(z.e)[z.e.pts.length - 1] - z.s]].filter(x => D.has(x[0])).sort((x, y) => D.get(x[0]) + x[1] * f - D.get(y[0]) - y[1] * f)[0]; return c ? [...to(c[0]), ...edgeCut(z.e, z.s, c[0]).reverse().slice(1).map(x => x.slice()), z.q.slice()] : null; };
  return { D, to, toPoint };
}
// ---- the group on its way
const unitSay = g => g.lead.cs, trucksSay = n => `${inWords(n)} truck${n > 1 ? 's' : ''}`;
const cumOf = P => { const c = [0]; for (let k = 1; k < P.length; k++) c.push(c[k - 1] + V.dist(P[k - 1], P[k])); return c; };
function atArc(g, s) { const P = g.pts, c = g.cum; if (P.length < 2) return { p: P[0].slice(), h: g.lead.hdg }; s = Math.max(0, Math.min(c[c.length - 1], s)); let lo = 1, hi = P.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] < s) lo = m + 1; else hi = m; } while (lo < P.length - 1 && c[lo] - c[lo - 1] < 0.5) lo++; const a = P[lo - 1], b = P[lo], L = c[lo] - c[lo - 1] || 1, u = Math.max(0, Math.min(1, (s - c[lo - 1]) / L)); return { p: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], h: hdgOf(V.sub(b, a)) }; }
function groupPath(g, pts, keep = 450) {      // a new way on: the ground just covered stays on it, so the ones behind come the same way
  let head = []; if (g.pts && g.cum && g.s > 0) { for (let k = 0; k < g.pts.length; k++) if (g.cum[k] > g.s - keep && g.cum[k] < g.s - 1) head.push(g.pts[k]); head.push(atArc(g, g.s).p); }
  const P = []; for (const p of [...head, ...pts]) if (!P.length || V.dist(P[P.length - 1], p) > 1) P.push(p.slice()); g.pts = P; g.cum = cumOf(P); g.s = head.length ? cumOf(head)[head.length - 1] : 0; groupHolds(g, g.s);
}
function groupHolds(g, from) {      // where it has to stop and ask: short of each runway on the way
  const L = g.lead; g.holds = []; L.crossCleared = L.crossCleared || new Set(); if (g.pts.length < 2) { L.path = null; return; } const keep = L.stopReason; setPath(L, { pts: g.pts, names: g.pts.map(() => ''), end: undefined }); L.stopReason = keep; L.hsShy = 0;
  for (const en of L.rwyEntries) { const s = g.cum[en.k - 1] + V.dist(g.pts[en.k - 1], en.at); if (s < from) continue; g.holds.push({ r: en.rwy, s: s - holdBack(L, en), edge: s }); }
}
function groupAdd(g, p) { const last = g.pts[g.pts.length - 1], d = V.dist(last, p); if (d < 25) return; g.pts.push(p.slice()); g.cum.push(g.cum[g.cum.length - 1] + d); for (const r of RWY) if (!inPoly(last, r.poly)) for (let j = 0; j < 4; j++) if (segInter(last, p, r.poly[j], r.poly[(j + 1) % 4])) { groupHolds(g, g.s); return; } }
const groupOn = (g, r) => g.trucks.some(t => inPoly(t.pos, r.poly));
function newUnit(cs, more, p, h) { const t = { cs, role: 'veh', phase: 'veh', ops: true, tagged: true, pos: p.slice(), hdg: h, gs: 0, alt: 0, vehKt: 45, node: 0, hist: [], tid: nextTrackId++, inhib: false, path: null, pi: 0, type: '', cat: '', heavy: false, sp1: '', sp2: '', crossCleared: new Set(), stopReason: '', opsG: [], ...more }; S.targets.push(t); return t; }
const isGoneAc = t => !t || t.phase === 'gone' || !S.targets.includes(t);
// where it meets the runway: a way on near the touchdown, so the aircraft goes by before they pull out behind it
function stageFor(p, rwy) {
  const e = RWYEND[rwy]; if (!e) return null; const w = waysFrom(p, { noRwy: true }); if (!w) return null; let b = null;      // by the taxiways, not down a runway
  for (let n = 0; n < G.nodes.length; n++) { if (NODE_RWY[n] !== e.rwy || !w.D.has(n)) continue; const q = G.nodes[n], al = (q[0] - e.thr[0]) * e.dir[0] + (q[1] - e.thr[1]) * e.dir[1]; if (al < 700 || al > 4600) continue;
    const pts = w.to(n); if (pts.length < 3) continue; const k = pts.findIndex(x => inPoly(x, e.rwy.poly)); if (k > 0) { let on = 0; for (let j = k + 1; j < pts.length; j++) on += V.dist(pts[j - 1], pts[j]); if (on > 600) continue; }      // straight on at that way in, not along the runway to it
    const c = w.D.get(n) + Math.abs(al - 2200) * 1.5; if (!b || c < b.c) b = { c, n, pts, al }; }
  return b;
}
const twyAt = p => { const z = onEdge(p, false, true); return z && z.d < 60 && z.e.name ? z.e.name : ''; };
// out they go: some from the nearer station, or all there are
function fireSend(t, all) {
  if (LINK.on || MP.client || !t || !RSC.stations.length) return ''; if (['parked', 'atgate'].includes(t.phase)) return 'AT THE GATE'; const have = FIRE.G.filter(g => g.ac === t && g.trucks[0]?.arff && g.st !== undefined && g.phase !== 'home');
  const free = RSC.stations.map((s, i) => ({ s, i, home: geoFt(...s.at) })).filter(x => !FIRE.G.some(g => g.st === x.i)); const back = FIRE.G.filter(g => g.trucks[0]?.arff && g.phase === 'home');
  for (const x of free) { const w = t.rwy && stageFor(x.home, t.rwy); x.w = w; x.c = w ? w.c : V.dist(x.home, t.pos); } free.sort((a, b) => a.c - b.c); if (!free.length && !back.length && !have.length) return 'NO TRUCKS LEFT';
  const need = Math.max(0, (all ? RSC.stations.length : 1) - have.length); let n = 0;
  for (const g of back) { if (n >= need) break; if (free.length && g.trucks.length < 3) continue; g.ac = t; g.phase = 'out'; g.said = {}; g.chief = false; g.escort = false; for (const q of g.trucks) q.crossCleared.clear(); g.stage = null; n++; }
  for (const x of free) { if (n >= need) break; n++; const first = RSC.stations.slice(0, x.i).reduce((a, s) => a + s.trucks, 0) + 1, N = all ? x.s.trucks : Math.min(3, x.s.trucks), side = V.norm(V.sub(onEdge(x.home, false, true).q, x.home)), h = hdgOf(side), trucks = [];
    for (let i = 0; i < N; i++) trucks.push(newUnit('RESCUE' + (first + i), { arff: true }, [x.home[0] + side[1] * 28 * (i - (N - 1) / 2), x.home[1] - side[0] * 28 * (i - (N - 1) / 2)], h));
    FIRE.G.push({ st: x.i, home: x.home, ac: t, trucks, lead: trucks[0], phase: 'out', goAt: S.t + 20 + Math.random() * 15, pts: [x.home.slice()], cum: [0], s: 0, gs: 0, lat: 0, latT: 0, holds: [], said: {}, need: false }); }
  const L = FIRE.G.filter(g => g.ac === t && g.trucks[0]?.arff); if (L.length && !L.some(g => g.chief)) L[0].chief = true;
  if (t.emChk === undefined && t.em && SERIOUS.has(t.em.id)) t.emChk = 'wait'; t.fire = true;
  idsMsg(2, `${t.cs}: ${L.reduce((a, g) => a + g.trucks.length, 0)} FIRE TRUCKS RESPONDING${t.rwy ? ' RWY ' + t.rwy : ''}`); return '';
}
function fireHome(g) {
  g.phase = 'home'; g.hold = false; g.stage = null; g.ask = null; g.spots = null; for (const t of g.trucks) { t._ask = null; t.stopReason = ''; }
  // from a ramp: back out the way it came, as far as a taxiway
  let k = g.pts.length - 1; while (k > 0 && g.cum[k] > g.s) k--; const back = []; let z; for (; k > 0; k--) { z = onEdge(g.pts[k], false); if (z && z.d < 60 && !(z.e.kind === 'road')) break; back.push(g.pts[k]); }
  const from = back.length ? back[back.length - 1] : g.lead.pos, w = waysFrom(from), to = g.home, r = w && w.toPoint(to); g.path0 = true; groupPath(g, [...back, ...(r || []), to]);
}
const chiefOf = g => FIRE.G.find(x => x.ac === g.ac && x.chief && x.trucks[0]?.arff) || g;
function runwayOk(g, r) { return g.lead.crossCleared.has(r.name) || groupOn(g, r); }
function giveRunway(g, r) { for (const x of FIRE.G) if (x === g || (x.ac === g.ac && x.trucks[0]?.arff && g.ac && !isGoneAc(g.ac) && RWYEND[g.ac.rwy] && RWYEND[g.ac.rwy].rwy === r)) { for (const t of x.trucks) t.crossCleared.add(r.name); x.lead._ask = null; x.lead.stopReason = ''; } }
// what is in the way, and what it does about it: round one that is standing, behind one going the same way, and it lets one that is crossing go by
function wayAhead(g, dt) {
  const look = 160 + g.gs * 9, from = g.s, out = { stop: Infinity, max: 99, lat: 0 }; let near = null;
  for (const o of S.targets) {
    if (o.role === 'veh' || !onGround(o) || (o === g.ac && g.phase !== 'home') || Math.abs(o.pos[0] - g.lead.pos[0]) > 1500 || Math.abs(o.pos[1] - g.lead.pos[1]) > 1500) continue; const h = hullAt(o, o.pos, o.hdg);
    for (let a = 0; a <= look; a += 45) { if (from + a > g.cum[g.cum.length - 1] + 30) break; const q = atArc(g, from + a); if (hullGap(h, [q.p, q.p, q.p, q.p]) < 48) { if (!near || a < near.a) near = { o, a, q, h }; break; } }
    if (o.gs > 2 && o.path) for (let a = 60; a <= Math.min(look, 420); a += 60) { const q = atArc(g, from + a), d = alongRoute(o, q.p, 900, halfSpan(o) + 40); if (d === null || o === (near && near.o)) continue; const same = Math.abs(angDiff(q.h, o.hdg)), tO = d / (o.gs * KT), tG = a / (Math.max(g.gs, 12) * KT); if (same > 45 && same < 135 && tO < tG + 8 && d > 5) { out.stop = Math.min(out.stop, from + a - 110); g.why = o.cs; } break; }
  }
  if (near) { const same = Math.abs(angDiff(near.q.h, near.o.hdg)), moving = near.o.gs > 2; g.why = near.o.cs;
    if (moving && same < 45) { out.max = Math.max(5, near.o.gs); if (near.a < 130) out.stop = from; }
    else if (moving && same < 130) out.stop = Math.min(out.stop, from + near.a - 90);
    else {      // over to the side with room, on the shoulder or the grass
      let pick = null; for (const x of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6].map(k => k * 32)) { let ok = true; for (let a = -40; a <= Math.max(near.a + 200, 260) && ok; a += 45) { const q = atArc(g, from + a), f = dirOf(q.h), p = [q.p[0] + f[1] * x, q.p[1] - f[0] * x]; if (RWY.some(r => inPoly(p, r.poly) && !inPoly(q.p, r.poly))) ok = false; for (const o of S.targets) { if (o.role === 'veh' || !onGround(o) || V.dist(o.pos, p) > 330) continue; if (hullGap(hullAt(o, o.pos, o.hdg), [p, p, p, p]) < 42) ok = false; } } if (ok) { pick = x; break; } }
      if (pick === null) out.stop = Math.min(out.stop, from + near.a - 70); else { out.lat = pick; out.max = Math.abs(g.lat - pick) > 20 ? 14 : 22; if (Math.abs(g.lat - pick) > 20 && near.a < 60) out.stop = from; } } }
  return out;
}
function groupMove(g, dt, max, endGap = 0) {      // the lead goes along the way, the others keep their places behind it, two abreast; true once it can go no further
  const end = g.cum[g.cum.length - 1] - endGap, W = g.solo && g.lead.hid ? { stop: Infinity, max: 99, lat: 0 } : wayAhead(g, dt); let stop = Math.min(end, W.stop), v = Math.min(max, W.max); g.latT = W.lat; let hs = null;
  if (g.hold) stop = g.s; for (const h of g.holds) if (h.edge > g.s && !runwayOk(g, h.r) && h.s < stop) { stop = Math.max(g.s, h.s); hs = h; }
  { let bend = 0; const h0 = atArc(g, g.s + 5).h; for (let a = 30; a <= 60 + g.gs * 4; a += 30) bend = Math.max(bend, Math.abs(angDiff(h0, atArc(g, Math.min(end, g.s + a)).h))); if (bend > 100) v = Math.min(v, 9); else if (bend > 60) v = Math.min(v, 14); else if (bend > 25) v = Math.min(v, 24); }
  const d = stop - g.s; v = Math.min(v, Math.sqrt(Math.max(0, 2 * 5 * d)) / KT); g.gs += Math.max(-6 * dt, Math.min((g.gs < 25 ? 3 : 2) * dt, v - g.gs)); if (d < 3 && g.gs < 5) g.gs = 0; g.s = Math.min(Math.max(g.s, stop), g.s + g.gs * KT * dt); g.lat += Math.max(-14 * dt, Math.min(14 * dt, g.latT - g.lat));
  g.at = g.gs < 1 && hs && hs.s - g.s < 12 ? hs : null; g.lead.stopReason = g.at ? 'hs:' + g.at.r.name : ''; if (g.at) g.lead._hsRwy = g.at.r; g.stuck = g.gs < 1 && !g.at && !g.hold && end - g.s > 20 ? (g.stuck || 0) + dt : 0;
  g.trucks.forEach((t, i) => { if (t.spot) return; const row = Math.floor(i / 2), a = g.s - row * (58 + g.gs * 2.2) - (i % 2) * 8, q = atArc(g, a), f = dirOf(q.h), x = g.lat + (g.trucks.length > 1 ? (i % 2 ? -14 : 14) : 0); chase(t, a < -5 && !g.path0 ? t.pos : [q.p[0] + f[1] * x, q.p[1] - f[0] * x], dt, Math.max(Math.min(g.gs * 1.5, g.gs + 12), 14), q.h); });
  { const L = g.lead; if (L.path) { let k = L.pi; while (k < g.cum.length - 2 && g.cum[k + 1] <= g.s) k++; L.pi = Math.min(k, L.path.length - 2); } }
  return end - g.s < 6 && g.gs < 1;
}
function chase(t, p, dt, kt, h) { const d = V.sub(p, t.pos), L = V.len(d), m = kt * KT * dt, go = Math.min(L, m); if (L > 0.5) t.pos = V.add(t.pos, V.mul(d, go / L)); t.gs = t.gs * 0.7 + (go / dt / KT) * 0.3; if (t.gs < 0.3) t.gs = 0; const w = go > 0.4 * dt * KT * 4 && L > 6 ? hdgOf(d) : h; if (w !== undefined && (t.gs > 0.5)) { const a = angDiffTo(t.hdg, w), r = 60 * dt; t.hdg = (t.hdg + Math.max(-r, Math.min(r, a)) + 360) % 360; } return L; }
// ---- round the aircraft: either side first, then behind, ahead and the corners
const ROUND = [-90, 90, 180, 0, -140, 140, -45, 45];
const ringAt = (o, a) => { const r = a * Math.PI / 180, f = dirOf(o.hdg), x = (hsOf(o) + 40) * Math.sin(r), y = (hlOf(o) + 65) * Math.cos(r); return [o.pos[0] + f[0] * y + f[1] * x, o.pos[1] + f[1] * y - f[0] * x]; };
function toSpots(g, dt) {
  const o = g.ac; let all = true; for (const t of g.trucks) {
    if (!t.spot) { const used = new Set(FIRE.G.flatMap(x => x.trucks).filter(x => x.spot && x.spot.o === o).map(x => x.spot.a)), f = dirOf(o.hdg), d = V.sub(t.pos, o.pos), y = (d[0] * f[0] + d[1] * f[1]) / (hlOf(o) + 65), x = (d[0] * f[1] - d[1] * f[0]) / (hsOf(o) + 40), now = Math.atan2(x, y) * 180 / Math.PI, a = ROUND.filter(q => !used.has(q))[0] ?? 180; t.spot = { o, a, now, on: false }; }
    const s = t.spot, want = g.clearing && Math.abs(s.a) < 80 ? (s.a >= 0 ? 125 : -125) : s.a, da = angDiffTo(s.now, want), q = ringAt(o, s.now); const L = chase(t, q, dt, 16, undefined); if (L < 45) { const R = Math.max(60, V.dist(q, o.pos)), m = 12 * KT * dt / R * 180 / Math.PI; s.now += Math.max(-m, Math.min(m, da)); }
    if (Math.abs(da) > 3 || L > 12) all = false; else { t.gs = 0; const w = hdgOf(V.sub(o.pos, t.pos)), a = angDiffTo(t.hdg, w); t.hdg = (t.hdg + Math.max(-30 * dt, Math.min(30 * dt, a)) + 360) % 360; } }
  g.lead.gs = g.lead.gs || 0; return all;
}
function fireStep(g, dt) {
  const t = g.ac, L = g.lead, cs = unitSay(g), gone = isGoneAc(t), rw = !gone && RWYEND[t.rwy] ? RWYEND[t.rwy].rwy : null, chief = chiefOf(g) === g, T = `${RN} Tower, ${cs}, `;
  const tower = s => radio(L.cs, T + s);
  g.pos = null;
  if (g.phase !== 'home' && (gone || ['climb', 'atgate'].includes(t.phase) && !t.em)) { fireHome(g); return; }
  const down = !gone && t.role === 'arr' && ['rollout', 'exit', 'clear', 'taxi', 'parked'].includes(t.phase), al = p => { const e = RWYEND[t.rwy]; return (p[0] - e.thr[0]) * e.dir[0] + (p[1] - e.thr[1]) * e.dir[1]; };
  if (g.phase === 'out' || g.phase === 'stage') {
    if (S.t < (g.goAt || 0)) return;
    if (!down && t.phase !== 'climb' && (!g.stage || g.stage.rwy !== t.rwy) && rw && !groupOn(g, rw)) { const w = stageFor(L.pos, t.rwy); if (w) { g.stage = { rwy: t.rwy, al: w.al }; groupPath(g, w.pts); g.phase = 'out'; g.said = {}; for (const q of g.trucks) q.crossCleared.clear(); } }
    if (t.phase === 'goaround' && g.said.ok) { for (const q of g.trucks) q.crossCleared.delete(rw.name); g.said = { stand: true }; L._ask = null; idsMsg(2, `${cs} HOLDING SHORT RWY ${t.rwy}: ${t.cs} WENT AROUND`); }
    if (down && (t.phase !== 'rollout' || al(t.pos) > (g.stage ? g.stage.al : 0) + 350 || t.gs < 20)) { g.phase = 'go'; const w = waysFrom(L.pos, { rwy: rw, noRwy: !groupOn(g, rw) }), r = w && w.toPoint(t.pos); if (r) groupPath(g, r); }
    else if (g.stage) { const h = g.holds.find(x => x.r === rw), cl = h && runwayOk(g, rw) && !groupOn(g, rw), was = g.hold; if (cl) g.hold = g.hold || h.s - g.s < 40; groupMove(g, dt, 45); g.hold = was;      // cleared before the aircraft is by: it still waits for it
      if (g.at || (cl && h.s - g.s < 60 && g.gs < 1)) { g.phase = 'stage'; const own = !g.at || g.at.r === rw; if (own && !cl) { const far = t.phase !== 'final' || toGo(t) > 3 * NM, at = twyAt(L.pos), w = `holding short runway ${t.rwy}${at ? ' at ' + phon(at) : ''}`;
          if (chief && far && !g.said.stand) { g.said.stand = true; tower(`${trucksSay(FIRE.G.filter(x => x.ac === t && x.trucks[0]?.arff).reduce((a, x) => a + x.trucks.length, 0))}, ${w}, standing by for ${t.cs}.`); }
          if (chief && !far && !g.said.req) { g.said.req = true; const st = g.said.stand; g.said.stand = true; tower(`${st ? '' : w + ', '}request to follow ${t.cs} down runway ${t.rwy}.`); } } }
      crossCall(g, rw, tower); }
    return;
  }
  if (g.phase === 'go') {
    if (gone) return; { const still = t.gs < 1, d = g.cum[g.cum.length - 1] - g.s; if (still && !g.still && d > hlOf(t) + 400) { const w = waysFrom(L.pos, { rwy: rw }), r = w && w.toPoint(t.pos); if (r) groupPath(g, r); } g.still = still; }
    const far = g.cum[g.cum.length - 1] - g.s; groupAdd(g, t.pos); const roll = t.phase === 'rollout' && t.gs > 40, gap = hlOf(t) + (roll ? 450 : 130);
    if (g.at && g.at.r === rw && !runwayOk(g, rw) && chief && !g.said.late) { g.said.late = true; if (L._ask) L._ask = null; tower(`request to proceed on runway ${t.rwy}, ${t.cs}.`); }
    const end = groupMove(g, dt, roll ? 60 : far > 900 ? 45 : Math.max(18, t.gs + 8), gap); crossCall(g, rw, tower);
    if (t.phase === 'parked') { g.sit = g.sit || S.t + 45 + Math.random() * 40; if (S.t > g.sit) { fireHome(g); if (chief) radio(L.cs, `${RN} Ground, ${cs}, ${t.cs} is at the gate, heading back to the station.`); } return; }
    if (t.emChk === 'wait' && end && t.gs < 1 && (t.phase === 'rollout' ? t.emStopped : t.phase !== 'exit')) { g.phase = 'work'; g.doneAt = 0; g.clearing = false; }
    // a second group is not needed once it is off the runway and moving by itself
    else if (!chief && t.emChk !== 'wait' && ['clear', 'taxi'].includes(t.phase) && t.gs < 30) fireHome(g);
    if (g.stuck > 90) { g.stuck = 0; const w = waysFrom(L.pos, { rwy: rw }), r = w && w.toPoint(t.pos); if (r) groupPath(g, r); }
    return;
  }
  if (g.phase === 'work') {
    if (gone || (t.gs > 3 && t.emChk !== 'wait')) { g.phase = 'go'; for (const q of g.trucks) q.spot = null; return; }
    const all = toSpots(g, dt); if (!chief) { if (chiefOf(g).phase !== 'work' && t.emChk !== 'wait') { for (const q of g.trucks) q.spot = null; reForm(g); fireHome(g); } else if (chiefOf(g).clearing) g.clearing = true; return; }
    const on = RWY.find(r => inPoly(t.pos, r.poly)), where = on ? `runway ${on === rw ? t.rwy : on.ids[0]}` : twyAt(t.pos) ? phon(twyAt(t.pos)) : 'the taxiway';
    if (!g.doneAt) { if (all || (g.wt = (g.wt || 0) + dt) > 60) { g.doneAt = S.t + 80 + Math.random() * 90; g.tug = Math.random() < (NEEDS_TUG[(t.em || {}).id] || 0.1); idsMsg(2, `${on ? 'RWY ' + (on === rw ? t.rwy : on.ids[0]) + ' BLOCKED: ' : ''}FIRE CREWS CHECKING ${t.cs}`); } return; }
    if (S.t < g.doneAt) return;
    if (g.tug && !g.tugAt) { g.tugAt = S.t + 300 + Math.random() * 240; g.doneAt = g.tugAt; const m = Math.round((g.tugAt - S.t) / 60); tower(`${t.cs} can't taxi, it needs a tug. ${where[0].toUpperCase() + where.slice(1)} is blocked, about ${inWords(m)} minutes.`); idsMsg(3, `${on ? 'RWY ' + (on === rw ? t.rwy : on.ids[0]) : where.toUpperCase()} BLOCKED ABOUT ${m} MIN: ${t.cs} NEEDS A TUG`); return; }
    if (!g.clearing) { g.clearing = true; g.offAt = S.t + 22; return; } if (S.t < g.offAt) return;
    t.emChk = 'ok'; if (g.tug) t.emTow = true; tower(g.tug ? `the tug has ${t.cs}, it's ready to come off ${where}. We'll follow it in.` : `we've checked ${t.cs}, it's safe to taxi. We'll follow it to the gate.`); idsMsg(1, `${t.cs} ${g.tug ? 'UNDER TOW' : 'SAFE TO TAXI'}, FIRE TRUCKS FOLLOWING`);
    for (const q of g.trucks) q.spot = null; reForm(g); g.phase = 'go'; g.clearing = false; emFree(t); return;
  }
  // home, by the shortest way
  if (g.rwOff === undefined) g.rwOff = RWY.find(r => groupOn(g, r)) || null; if (g.rwOff && !groupOn(g, g.rwOff)) { const r = g.rwOff; g.rwOff = undefined; for (const q of g.trucks) q.crossCleared.delete(r.name); } else if (!g.rwOff) g.rwOff = undefined;
  const end = groupMove(g, dt, 25); crossCall(g, null, tower); if (g.stuck > 60) { g.stuck = 0; const w = waysFrom(L.pos), r = w && w.toPoint(g.home); if (r) groupPath(g, [...r, g.home]); }
  if (end) { for (const q of g.trucks) q.phase = 'gone'; g.over = true; }
}
function reForm(g) {      // together again behind its tail
  const t = g.ac; g.gs = 0; g.lat = 0; g.path0 = true; if (isGoneAc(t)) { g.pts = [g.lead.pos.slice()]; g.cum = [0]; g.s = 0; g.holds = []; return; }
  const f = dirOf(t.hdg), at = d => [t.pos[0] - f[0] * d, t.pos[1] - f[1] * d], b = hlOf(t) + 130; g.pts = [at(b + 420), at(b)]; g.cum = [0, 420]; g.s = 420; g.holds = []; for (const p of [at(b - 60), t.pos]) groupAdd(g, p);
}
// any other runway on the way: the lead asks for them all
function crossCall(g, own, tower) { if (!g.at) { g.askR = null; return; } if (g.at.r === own || g.askR === g.at.r.name) return; g.askR = g.at.r.name; tower(`${g.trucks.length > 1 ? trucksSay(g.trucks.length) + ', ' : ''}holding short runway ${g.at.r.ids[0]}, request to cross.`); }
// checked: off the runway, or on with the taxi it was given while it waited
function emFree(t) {
  if (t.phase === 'rollout') { t.emGo = true; t.roll = null; } else if (t.phase === 'clear') { if (t.pendTaxi) pendGo(t); else radio(t.cs, `${callUp(t, 'Ground')}, the fire crews are done with us, ready to taxi${t.gateDest ? ' to ' + (t.gateDest.cargo ? `the ${termSay(t.gateDest.term)} ramp` : gateSay(t.gateDest.id)) : ''}.`); }
}
// ---- an ambulance
function medSend(t) {
  if (LINK.on || MP.client || !t || FIRE.G.some(g => g.solo && g.ac === t)) return; let n = 1; while (S.targets.some(x => x.cs === 'MEDIC' + n) || FIRE.G.some(g => g.solo && g.cs === 'MEDIC' + n)) n++;
  FIRE.G.push({ solo: true, cs: 'MEDIC' + n, ac: t, trucks: [], lead: null, phase: 'wait', goAt: S.t + 40 + Math.random() * 40, pts: [], cum: [0], s: 0, gs: 0, lat: 0, latT: 0, holds: [], said: {} }); idsMsg(2, `${t.cs}: MEDICS ON THE WAY`);
}
const medGate = t => (t.role === 'arr' ? t.gateDest || t.gate : null), medSpot = g => { const f = dirOf(g.hdg || 0), p = G.nodes[g.node]; return [p[0] + f[0] * 45 - f[1] * 62, p[1] + f[1] * 45 + f[0] * 62]; };
function medWay(g, gate, p) {      // by the roads to the stand, and the last of it over the ramp
  const q = medSpot(gate); if (!p) { const z = onEdge(q, true); if (!z) return null; const w = waysFrom(q, { roads: true }); let c = [...w.D].filter(([, d]) => d > 1200 && d < 3500); if (!c.length) c = [...w.D].sort((a, b) => b[1] - a[1]).slice(0, 3); if (!c.length) return null; let b = null; for (const [n] of c.sort(() => Math.random() - 0.5).slice(0, 8)) { const pts = [...w.to(n).reverse(), q], x = { pts, cum: cumOf(pts) }; medTwys(x); if (!b || x.twys.length < b.k) b = { k: x.twys.length, p: G.nodes[n].slice(), pts }; if (!b.k) break; } return b; }      // the way that crosses least
  const w = waysFrom(p, { roads: true }), r = w && w.toPoint(q); return { p, pts: [...(r || []), q] };
}
function medTwys(g) { g.twys = []; for (let k = 1; k < g.pts.length; k++) for (const e of G.edges) { if (e.kind !== 'twy' || e.rwy || Math.abs(e.pts[0][0] - g.pts[k][0]) > 4000 || Math.abs(e.pts[0][1] - g.pts[k][1]) > 4000) continue; for (let j = 1; j < e.pts.length; j++) { const h = segInter(g.pts[k - 1], g.pts[k], e.pts[j - 1], e.pts[j]); if (h && e.name) g.twys.push({ name: e.name, s: g.cum[k - 1] + V.dist(g.pts[k - 1], h.p) }); } } g.twys.sort((a, b) => a.s - b.s); }
function medStep(g, dt) {
  const t = g.ac, gone = isGoneAc(t), gate = gone ? null : medGate(t); if (!g.lead) { if (gone) { g.over = true; return; } if (S.t < g.goAt || !gate) return; const w = medWay(g, gate); if (!w) { g.over = true; return; } g.lead = newUnit(g.cs, { medic: true, hid: true }, w.p, 0); g.trucks = [g.lead]; g.start = w.p; g.gate = gate; g.pts = [w.p]; groupPath(g, w.pts); g.lead.hdg = atArc(g, 5).h; medTwys(g); g.phase = 'out'; }
  const L = g.lead; if (g.phase === 'out' && gate && gate !== g.gate) { g.gate = gate; const w = medWay(g, gate, L.pos); groupPath(g, w.pts); medTwys(g); if (g.said.at) { g.said.at = false; idsMsg(2, `${t.cs}: GATE CHANGE, MEDICS GOING TO ${gate.name}`); } }
  if (gone && g.phase === 'out') g.phase = 'back0';
  const x = (g.twys || []).find(q => q.s > g.s + 5 && !(q.ok)); let was = g.hold; if (x && x.s - 150 <= g.s + 25) { g.hold = true; if (g.gs < 1 && !x.asked) { x.asked = true; g.wantTwy = x; radio(L.cs, `${RN} Ground, ${g.cs}, request to cross ${phon(x.name)} for ${gone ? 'the station' : termSay((g.gate || {}).term)}.`); } }
  const end = groupMove(g, dt, 25); g.hold = was; L.hid = !(g.twys || []).some(q => Math.abs(q.s - g.s) < 170) && !RWY.some(r => inPoly(L.pos, r.poly));
  if (g.phase === 'out' && end) { if (!g.said.at) { g.said.at = true; idsMsg(1, `${t.cs}: MEDICS AT GATE ${(g.gate || {}).name || ''}`); } if (t.phase === 'parked' && gate === g.gate) { g.leave = g.leave || S.t + 240 + Math.random() * 240; if (S.t > g.leave) { idsMsg(1, `${t.cs}: MEDICS HAVE THE PASSENGER`); g.phase = 'back0'; } } }
  if (g.phase === 'back0') { g.phase = 'back'; const w = waysFrom(L.pos, { roads: true }), r = w && w.toPoint(g.start); groupPath(g, r || [g.start]); medTwys(g); } else if (g.phase === 'back' && end) { L.phase = 'gone'; g.over = true; }
}
function rescueStep(dt) {
  if (!FIRE.G.length) return; for (const g of FIRE.G) try { if (g.trucks.length && !g.trucks.some(t => S.targets.includes(t))) { g.over = true; continue; } if (g.solo) medStep(g, dt); else fireStep(g, dt); } catch (e) { if (!g._err) { g._err = true; (S.errs || (S.errs = [])).push(`${(g.lead || {}).cs} ${g.phase}: ${e.message}`); if (typeof console !== 'undefined') console.error(e); } }
  FIRE.G = FIRE.G.filter(g => !g.over);
  for (const t of S.targets) if (t.emChk === 'wait' && t.touch && !FIRE.G.some(g => g.ac === t && !g.solo && g.phase !== 'home')) { t.emChk = 'ok'; emFree(t); }      // nobody coming for it any more: it goes on
}
// what the tower tells them: the lead answers for the group
function unitDo(t, words) {
  const g = FIRE.G.find(x => x.trucks.includes(t)); if (!g) return 'NO SUCH VEHICLE'; const L = g.lead, cs = L.cs, c = (words[1] || '').toUpperCase(), a = (words[2] || '').toUpperCase(), rb = s => radio(cs, `${s}, ${cs}.`), ac = g.ac, rw = !isGoneAc(ac) && RWYEND[ac.rwy] ? RWYEND[ac.rwy].rwy : null; if (L._ask && !['STBY', 'UP', 'AGAIN', 'POS'].includes(c)) L._ask = null; else if (L._ask) L._ask.next = S.t + 90;
  if (g.solo) { if (['X', 'ON', 'CROSS', 'C', 'CONT', 'CV', 'APPROVED'].includes(c)) { g.hold = false; const x = g.wantTwy; if (x) { x.ok = true; for (const q of g.twys) if (Math.abs(q.s - x.s) < 500) q.ok = true; g.wantTwy = null; rb(`Cross ${phon(x.name)}`); } else rb('Continuing'); return ''; } if (c === 'HP') { g.hold = true; rb('Holding position'); return ''; } if (['STBY', 'ROGER', 'UP'].includes(c)) { rb('Roger'); return ''; } return 'AN AMBULANCE: CROSS, HOLD POSITION OR CONTINUE'; }
  const own = r => r === rw && g.phase !== 'home', id = r => (a && findRwy(a) === r ? a : r === rw ? ac.rwy : r.ids[0]);
  if (['X', 'ON', 'CROSS', 'FOL', 'CV', 'APPROVED'].includes(c)) {
    let r = c === 'CV' ? findRwy((words.slice(2).find(w => w[0] === '@') || '').slice(1)) : c === 'FOL' ? rw : findRwy(a); const next = g.at ? g.at.r : (g.holds.find(h => h.edge > g.s) || {}).r;
    if (c === 'CV' && !r) { const sp = parseTaxiTokens(words.slice(2)); if (sp.err) return sp.err; const via = sp.via.filter(v => v[0] !== '@'), end = g.pts[g.pts.length - 1], w = waysFrom(L.pos, { rwy: rw, via }), p = w && w.toPoint(end); if (!p || g.phase === 'work') { rb('Unable'); return ''; } g.hold = false; groupPath(g, g.phase === 'home' ? [...p, g.home] : p); rb(`Proceed via ${via.map(phon).join(', ')}`); return ''; }
    if (!r) r = next || rw; if (!r) return 'ON <RWY>'; if (r !== next && !own(r) && !g.holds.some(h => h.r === r && h.edge > g.s)) { rb(`We don't need runway ${id(r)}`); return ''; }
    g.hold = false; giveRunway(g, r); g.said.ok = true; g.said.req = true; if (own(r)) { const wait = ['out', 'stage'].includes(g.phase); rb(`Proceed on runway ${id(r)}${wait ? ' behind ' + ac.cs : ''}`); idsMsg(1, `${cs} CLEARED ONTO RWY ${id(r)}`); } else rb(`Cross runway ${id(r)}${g.trucks.length > 1 ? ', all of us' : ''}`); return '';
  }
  if (c === 'HP' || c === 'HS') { const r = c === 'HS' && findRwy(a); if (r) { if (groupOn(g, r)) { rb(`Unable, we're on the runway`); return ''; } for (const x of FIRE.G) if (x.ac === ac) for (const q of x.trucks) q.crossCleared.delete(r.name); g.said.req = g.said.late = false; rb(`Hold short runway ${a}`); } else { g.hold = true; rb('Holding position'); } return ''; }
  if (c === 'C' || c === 'CONT') { g.hold = false; if (g.at) rb(`Verify we can ${own(g.at.r) ? 'proceed on' : 'cross'} runway ${id(g.at.r)}`); else rb('Continuing'); return ''; }
  if (c === 'VAC' || c === 'HOME' || c === 'TURN') { if (g.phase === 'home') { rb('Heading back now'); return ''; } if (g.phase === 'work') { rb(`Unable, we're still working on ${ac.cs}`); return ''; } for (const x of FIRE.G.slice()) if (x.ac === ac && !x.solo) fireHome(x); if (ac && ac.emChk === 'wait' && !ac.touch) ac.emChk = undefined; rb(RWY.some(r => groupOn(g, r)) ? 'Coming off the runway, back to the station' : 'Roger, back to the station'); return ''; }
  if (c === 'ROGER' || c === 'STBY') { rb('Roger'); return ''; } if (c === 'UP') { rb('Go ahead'); return ''; } if (c === 'AGAIN') { rb(L.lastSaid || 'Nothing from us'); return ''; }
  if (c === 'POS') { rb(g.phase === 'home' ? 'Heading back to the station' : g.phase === 'work' ? `With ${ac.cs}` : g.at ? `Holding short runway ${id(g.at.r)}` : `On ${twyAt(L.pos) ? phon(twyAt(L.pos)) : 'the road'}${g.phase === 'go' ? ', behind ' + ac.cs : ''}`); return ''; }
  return 'FIRE TRUCKS: ON <RWY>, X <RWY>, HP, C, HS <RWY>, CV <TWYS>, HOME';
}
// the list on the IDS Emergency page
function rescueRows() {
  const L = S.targets.filter(t => (t.em && t.em.n) || FIRE.G.some(g => g.ac === t)); return L.map(t => { const K = emK(t), E = t.em, F = FIRE.G.filter(g => g.ac === t && !g.solo), M = FIRE.G.find(g => g.ac === t && g.solo), n = F.reduce((a, g) => a + g.trucks.length, 0), c = F.find(g => g.chief) || F[0], gt = medGate(t);
    const st = !c ? '' : c.phase === 'home' ? 'returning to the station' : c.phase === 'work' ? (c.tugAt ? 'waiting for a tug' : 'checking the aircraft') : c.phase === 'go' ? (t.phase === 'taxi' || t.phase === 'parked' ? 'following it to the gate' : 'behind the aircraft') : c.at ? `holding short of ${c.at.r === (RWYEND[t.rwy] || {}).rwy ? t.rwy : c.at.r.ids[0]}${c.lead.crossCleared.size ? '' : ', not cleared on'}` : c.phase === 'stage' ? 'cleared on behind it' : 'on the way';
    return { cs: t.cs, type: t.type || '', what: K ? K.name.replace(/,.*/, '') : 'Checked', dec: !!(E && E.dec), rwy: t.role === 'arr' && t.rwy && !t.onGnd && t.phase !== 'parked' ? t.rwy : '', souls: soulsOn(t), n, st, med: M ? (M.phase === 'back' ? 'leaving' : M.said.at ? `at gate ${(M.gate || {}).name || ''}` : 'on the way') : '', gate: gt ? gt.name || '' : '', can: F.length < RSC.stations.length && !['parked', 'atgate'].includes(t.phase), off: F.some(g => g.phase !== 'home' && g.phase !== 'work') }; });
}

// ---------------------------------------------------------------- movement
// the ground an aircraft has just come over, nearest first, as far back as it was going forwards (not back through a pushback)
function groundBehind(t, len) {
  const r = [], T = t.trail || []; let a = t.pos, acc = 0;
  for (let i = T.length - 1; i >= 0 && acc < len; i--) { const [q, h] = T[i], d = V.sub(a, q), L = V.len(d); if (L < 0.5) continue; if (L > 60) break; const f = dirOf(h); if ((d[0] * f[0] + d[1] * f[1]) / L < 0.5) break; r.push(q); acc += L; a = q; }
  return r;
}
function setPath(t, route) {
  t._pre = groundBehind(t, SMOOTH_FT + 20);
  t.path = route.pts; t.pi = 0; t.pathNames = route.names; t.pathEnd = route.end; t.pathKinds = route.kinds || [];
  t.pathCum = new Array(t.path.length).fill(0); for (let k = t.path.length - 2; k >= 0; k--) t.pathCum[k] = t.pathCum[k + 1] + V.dist(t.path[k], t.path[k + 1]);
  // where the route goes from the taxiways into a ramp (segment k runs from path[k] to path[k + 1])
  t.rampFrom = -1; t._rampBlockAt = 0; t._rampBlock = null; t._rampIn = null; t.pushedOut = !!route.pushedOut || (!!t.pushedOut && t.role === 'dep'); t._exit = null; t._outEnd = null;
  if (route.kinds) for (let k = 0; k < route.kinds.length; k++) if (route.kinds[k] === 'lane' && k > 0 && route.kinds[k - 1] === 'twy') { t.rampFrom = k; break; }
  // the taxiways are Ground's: an aircraft whose ramp or gate is not ready keeps going on its clearance and stops only at the last moment,
  // short of where its route leaves the taxiway for the ramp
  t.rampHoldK = t.rampFrom; t.rampLast = false;
  t.stopReason = ''; t.entry = t.rampFrom > 0 ? entryOf(t) : ''; t._altAt = 0; t.altEntry = null;
  // where the route enters a runway, the aircraft holds short unless cleared
  t.rwyEntries = [];
  for (let k = 1; k < t.path.length; k++) {
    const a = t.path[k - 1], b = t.path[k];
    for (const r of RWY) {
      if (inPoly(a, r.poly)) continue;
      // first point where this leg enters the runway, even if it passes straight across
      let best = null;
      for (let j = 0; j < 4; j++) { const h = segInter(a, b, r.poly[j], r.poly[(j + 1) % 4]); if (h && (!best || h.t < best.t)) best = h; }
      if (best) t.rwyEntries.push({ k, rwy: r, at: best.p });
    }
  }
}
// distance along the aircraft's route to where point p sits on it (within `lat` feet of the line), or null
function alongRoute(t, p, maxLen, lat) {
  let acc = 0, a = t.pos;
  for (let k = t.pi + 1; k < t.path.length && acc < maxLen; k++) {
    const b = t.path[k], ab = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(ab[0], ab[1]);
    if (L > 0.5) {
      const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / (L * L)));
      if (Math.hypot(p[0] - a[0] - ab[0] * u, p[1] - a[1] - ab[1] * u) < lat && acc + u * L > 1 && acc + u * L < maxLen) return acc + u * L;
      acc += L;
    }
    a = b;
  }
  return null;
}
// A stretch of pavement that two routes use in opposite directions works like a single-lane road: whoever is on it
// first has it, and the other waits short of it. Returns how far each is from the stretch (0: already on it), or null.
function segsAhead(x) {
  if (x._segT === S.t) return x._segs;
  const m = new Map(); let acc = 0, a = x.pos;
  for (let k = x.pi; k < x.path.length - 1 && acc < 1800; k++) {
    const p = x.path[k], q = x.path[k + 1];
    if (p[0] !== q[0] || p[1] !== q[1]) { const key = p[0] + ',' + p[1] + '>' + q[0] + ',' + q[1]; if (!m.has(key)) m.set(key, k === x.pi ? 0 : acc); }
    acc += V.dist(a, q); a = q;
  }
  x._segT = S.t; return (x._segs = m);
}
function sharedStretch(t, o) {
  const A = segsAhead(t), B = segsAhead(o); let sT = null, sO = null;
  for (const [key, d] of A) { const i = key.indexOf('>'), rev = key.slice(i + 1) + '>' + key.slice(0, i); if (B.has(rev)) { if (sT === null || d < sT) sT = d; const e = B.get(rev); if (sO === null || e < sO) sO = e; } }
  return sT === null ? null : { sT, sO };
}
// does o's wait lead, through others, back to t?
function chainTo(o, t) {
  let x = o;
  for (let i = 0; i < 8; i++) {
    if (x.gs > 1) return false;
    const y = x._cause === 'ramp' ? (x._rampBlock && x._rampBlock.o) : x._cause === 'rampin' ? x._rampIn : x._cause === 'traffic' ? x._ahead : null;
    if (!y) return false; if (y === t) return i > 0; x = y;
  }
  return false;
}
function routeAhead(t, len) {
  const pts = [t.pos]; let acc = 0;
  for (let k = t.pi + 1; k < t.path.length && acc < len; k++) { acc += V.dist(pts[pts.length - 1], t.path[k]); pts.push(t.path[k]); }
  return pts;
}
// Where an aircraft holds short of a runway: with its nose at the painted holding position marking. Two weeks of public tracks
// (1,596 holds at Kennedy) put the standing position of a narrow body a median 273 ft from the runway edge and of a heavy
// 305 ft, on every runway alike: a nose at a marking about 195 ft from the edge, give or take how close each crew rolls up.
const HOLD_LINE = 195, TIGHT_LINE = 180, SMOOTH_FT = 150;
function holdBack(t, en) {
  if (t.hsShy === undefined) t.hsShy = t.role === 'veh' ? 0 : Math.random() < 0.7 ? Math.random() * 15 : 15 + Math.random() * 35;   // most roll right up to it, some stop a little short
  const key = Math.round(halfLen(t) * 10 + t.hsShy); if (en.backFor === key) return en.back;
  // back along the route from where it meets the runway, to where the aircraft stands that far (square to the runway) from its edge
  const r = en.rwy, e0 = r.ends[0], n = [-r.dir[1], r.dir[0]], hw = r.width / 2, perp = p => Math.abs((p[0] - e0[0]) * n[0] + (p[1] - e0[1]) * n[1]) - hw;
  // a stub too short for it between the marking and the taxiway behind (Kilo Delta, 105 ft): it rolls right up to the marking, as close as that can be to the runway,
  // so that as little as possible of it is left standing out over the taxiway
  let line = HOLD_LINE, shy = t.hsShy;
  if (t.role !== 'veh' && t.pathNames) for (let j = en.k - 1, d = 0; j >= 0 && d < 900; j--) { d += V.dist(t.path[j], t.path[j + 1]); const n_ = NODE_AT.get(t.path[j].join()), p_ = perp(t.path[j]); if (n_ === undefined || p_ < HOLD_LINE + 20) continue;
    if (G.adj[n_].filter(ei => { const e = G.edges[ei]; return e.kind === 'twy' && !e.closed && e.name && e.name !== t.pathNames[j]; }).length) { if (p_ - HOLD_LINE < 2 * halfLen(t) + 75) { line = TIGHT_LINE; shy = Math.min(shy, 4); } break; } }
  const want = line + (t.role === 'veh' ? 12 : halfLen(t)) + shy;
  let acc = 0, b = en.at, back = want;
  for (let j = en.k - 1; j >= 0 && acc < want * 3; j--) {
    const a_ = t.path[j], L = V.dist(a_, b); if (L < 0.5) { b = a_; continue; }
    const pa = perp(a_), pb = perp(b);
    if (pa >= want) { back = acc + L * (pb >= want ? 0 : (want - pb) / (pa - pb)); break; }
    if (Math.abs(pa - pb) < 0.2 * L && L > 15 && pb >= HOLD_LINE + 20) { back = acc; break; }      // the taxiway beside the runway (Charlie): it waits at the turn, not back along it
    acc += L; b = a_; back = Math.max(want, acc);
  }
  en.backFor = key; en.back = Math.min(back, want * 2.2);
  return en.back;
}
function pathRemainingTo(t, k, at) {
  // distance along the route from the aircraft to point `at` on leg (k-1 -> k); `at` defaults to the leg start
  if (!at) at = t.path[k - 1];
  if (t.pi + 1 >= k) { const sd = V.norm(V.sub(t.path[k], t.path[k - 1])); const dd = V.sub(at, t.pos); return dd[0] * sd[0] + dd[1] * sd[1]; }
  let d = V.dist(t.pos, t.path[t.pi + 1]);
  for (let j = t.pi + 2; j <= k - 1; j++) d += V.dist(t.path[j - 1], t.path[j]);
  return d + V.dist(t.path[k - 1], at);
}
function rwyIdsOf(r) { return r.ids.join('/'); }
function clearedFor(t, r) {
  return t.crossCleared.has(r.name) || ((t.luaw || t.cto) && r.ids.includes(t.rwy) && t.role === 'dep');
}

// ---- nothing on the ground touches anything else. Every mover looks along its own route, as far as it needs to stop, with its real
// length and wingspan, at what is there now and at the ground another aircraft is about to sweep that goes before it.
// Wingspan and length by type, in feet (the manufacturers' figures).
const DIMS = { A19N: [117, 111], A20N: [117, 123], A21N: [117, 146], A318: [112, 103], A319: [117, 111], A320: [117, 123], A321: [117, 146], B737: [117, 110], B738: [117, 130], B739: [117, 138], B38M: [118, 130], B39M: [118, 138], BCS1: [115, 115], BCS3: [115, 127],
  B752: [125, 155], B753: [125, 179], B762: [156, 159], B763: [156, 180], B764: [170, 201], A306: [147, 177], A310: [144, 153], A332: [198, 193], A333: [198, 209], A338: [210, 193], A339: [210, 209], A343: [198, 209], A346: [208, 247], A359: [212, 219], A35K: [212, 242], A388: [262, 239],
  B772: [200, 209], B77L: [213, 209], B77W: [213, 242], B788: [197, 186], B789: [197, 206], B78X: [197, 224], B744: [212, 232], B748: [224, 250], MD11: [170, 201], E170: [85, 98], E75L: [94, 104], E75S: [94, 104], E190: [94, 119], E195: [94, 127], CRJ7: [76, 107], CRJ9: [82, 119], CRJ2: [70, 88], E145: [66, 98], E135: [66, 87],
  C510: [43, 41], C525: [47, 43], C25A: [50, 48], C25B: [53, 51], C25C: [51, 53], C560: [53, 49], C56X: [56, 52], C680: [72, 64], C68A: [72, 62], C700: [69, 73], C750: [64, 72], CL30: [64, 69], CL35: [69, 69], CL60: [64, 68], E50P: [40, 42], E55P: [52, 51], E545: [66, 65], E550: [66, 69],
  F2TH: [70, 66], F900: [70, 66], FA7X: [86, 77], FA8X: [86, 80], G280: [63, 67], GLF4: [78, 88], GLF5: [94, 96], GLF6: [100, 100], GA5C: [86, 91], GA6C: [94, 96], GL5T: [94, 97], GLEX: [94, 99], GL7T: [104, 111], H25B: [51, 51], LJ45: [48, 58], LJ60: [44, 59], LJ75: [51, 58], BE40: [44, 48], HDJT: [40, 43], PC24: [56, 55], PC12: [53, 47], BE20: [55, 44], B350: [58, 47], SR20: [38, 26], SR22: [38, 26] };
const hsOf = t => (t.role === 'veh' ? 5 : DIMS[t.type] ? DIMS[t.type][0] / 2 : halfSpan(t)), hlOf = t => (t.role === 'veh' ? 9 : DIMS[t.type] ? DIMS[t.type][1] / 2 : halfLen(t));
const hullAt = (t, p, hdg) => { const f = dirOf(hdg), L = hlOf(t), W = hsOf(t); return [[p[0] - f[0] * L, p[1] - f[1] * L], [p[0] + f[0] * L, p[1] + f[1] * L], [p[0] - f[1] * W, p[1] + f[0] * W], [p[0] + f[1] * W, p[1] - f[0] * W]]; };
function segGap(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) return 0;
  const pd = (p, u, v) => { const x = v[0] - u[0], y = v[1] - u[1], k = Math.max(0, Math.min(1, ((p[0] - u[0]) * x + (p[1] - u[1]) * y) / (x * x + y * y || 1))); return Math.hypot(p[0] - u[0] - x * k, p[1] - u[1] - y * k); };
  return Math.min(pd(a, c, d), pd(b, c, d), pd(c, a, b), pd(d, a, b));
}
const hullGap = (A, B) => Math.min(segGap(A[0], A[1], B[0], B[1]), segGap(A[0], A[1], B[2], B[3]), segGap(A[2], A[3], B[0], B[1]), segGap(A[2], A[3], B[2], B[3]));
const onGround = o => o.phase !== 'gone' && (o.alt || 0) < 40 && !['final', 'climb', 'goaround', 'coast'].includes(o.phase);
// where it will be over the next `len` ft of its route: [distance, hull]
function posesAhead(t, len, stepFt) {
  const out = []; if (!t.path) return out;
  let acc = 0, a = t.pos, next = stepFt;
  for (let k = t.pi + 1; k < t.path.length && next <= len; k++) {
    const b = t.path[k], L = V.dist(a, b); if (L < 0.5) { a = b; continue; } const h = hdgOf(V.sub(b, a));
    while (next <= acc + L && next <= len) { const f = (next - acc) / L; out.push([next, hullAt(t, [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], h)]); next += stepFt; }
    acc += L; a = b;
  }
  return out;
}
function sweepOf(o, t) {       // the ground it is about to use: a taxiing aircraft's next stretch, or the rest of a push
  if (t && o._ahead === t && o.path && !o.hold && !o.rampHeld && ['taxi', 'exit', 'lineup'].includes(o.phase)) return posesAhead(o, 420, 45).map(x => x[1]);     // it is only stopping for us: the way it wants
  if (o.back) return [];
  if (o._swT === S.t) return o._sw; o._swT = S.t; let r = [];
  if (o.phase === 'push' && o.push && !o.push.done) { for (let k = o.push.i + 1; k < o.push.pts.length; k += 3) r.push(hullAt(o, o.push.pts[k], o.hdg)); }
  else if (o.phase === 'rollout' && o.roll && o.roll.e) { const e = o.roll.e, pts = edgePts(e, o.roll.n); let a = pts[0]; for (let k = 1; k < pts.length && r.length < 12; k++) { const L = V.dist(a, pts[k]), h = hdgOf(V.sub(pts[k], a)); for (let d = 45; d <= L; d += 45) r.push(hullAt(o, V.add(a, V.mul(V.sub(pts[k], a), d / L)), h)); a = pts[k]; } }
  else if (['taxi', 'exit', 'lineup'].includes(o.phase) && o.path && !o.hold && !o.rampHeld) { const len = Math.min(420, o._cause && o._cause !== 'near' && o._stopAt < 1e6 ? Math.max(0, o._stopAt) : 420); r = posesAhead(o, len, 45).map(x => x[1]); }
  return (o._sw = r);
}
// does o go before t where their ways meet? A push under way, then taxiway before ramp, then the one that was here first; a vehicle never
const goesBefore = (o, t) => o.back ? false : (o.role === 'veh') !== (t.role === 'veh') ? t.role === 'veh' : t.follow && t.follow.o === o ? true : o.follow && o.follow.o === t ? false : /^(exit|rollout)$/.test(o.phase) !== /^(exit|rollout)$/.test(t.phase) ? /^(exit|rollout)$/.test(o.phase) : (o.phase === 'push') !== (t.phase === 'push') ? o.phase === 'push' : !!o.rampIs !== !!t.rampIs ? !o.rampIs : o.tid < t.tid;
// Who is it waiting for? Two or more each waiting for the next, round in a ring, would stand there for good: the one whose own way is
// clear of where the others now stand goes, the rest wait for it.
const waitsFor = x => x.back ? x.back.who : x._cause === 'ramp' ? (x._rampBlock && x._rampBlock.o) : x._cause === 'rampin' ? x._rampIn : x._cause === 'gw' ? (x.giveWay ? x.giveWay.t : x.follow && x.follow.o) : ['traffic', 'near'].includes(x._cause) ? x._ahead : null;
function untangle(t) {
  const tight = t._stuck > 45 ? 2 : 9;
  const ring = [t]; let x = waitsFor(t);
  for (let i = 0; i < 12 && x && x !== t; i++) { if (x.gs > 0.5 || ring.includes(x) || x.rampHeld || x.hold) return; ring.push(x); x = waitsFor(x); }
  if (x !== t || ring.length < 2) return;
  const H = ring.slice(1).map(o => [hullAt(o, o.pos, o.hdg), o]), now = hullAt(t, t.pos, t.hdg), way = posesAhead(t, 420, 7);
  if (way.length && way.every(([, h]) => H.every(([q, o]) => { const g = hullGap(h, q); return g > (o.role === 'veh' ? 14 : tight) || g > hullGap(now, q); }))) t._free = { who: new Set(ring.slice(1)), until: S.t + 40, pad: tight - 1 };
  else if (t._stuck > 40) pullBack(ring);
}
const freeOf = (t, o) => !!t._free && S.t < t._free.until && t._free.who.has(o);
// Two taxiing aircraft whose ways cross or join: which one goes through first is settled once, well before either gets there, and kept
// until they are clear of each other. The one already in the other's way, or too close to stop, goes; then a runway exit, a taxiway
// before a ramp, then whoever gets there first.
const PAIRS = new Map();
function goesFirst(t, o) {      // true: t, false: o, null: their ways do not meet
  const [a, b] = t.tid < o.tid ? [t, o] : [o, t], key = a.tid + ':' + b.tid; let p = PAIRS.get(key);
  if (!p || S.t >= p.next || S.t < p.at) {
    const was = p && S.t - p.at < 12 && S.t >= p.at ? p.win : null, lim = x => (x.hold || x.rampHeld || x.back ? 0 : x._cause && x._ahead !== a && x._ahead !== b && x._stopAt < 1e6 ? Math.max(0, x._stopAt) + 20 : 800);
    const A = [[0, hullAt(a, a.pos, a.hdg)], ...posesAhead(a, Math.min(800, lim(a)), 40)], B = [[0, hullAt(b, b.pos, b.hdg)], ...posesAhead(b, Math.min(800, lim(b)), 40)]; let da = null, db = null;
    for (const [d, h] of A) { if (da !== null) break; for (const [e, q] of B) if ((d || e) && hullGap(h, q) < 16) { da = d; break; } }
    if (da !== null) for (const [e, q] of B) if (A.some(([d, h]) => (d || e) && hullGap(h, q) < 16)) { db = e; break; }
    let win = null;
    if (da !== null && db !== null) {
      const sa = (a.gs * KT) ** 2 / 3.4 + 45, sb = (b.gs * KT) ** 2 / 3.4 + 45, rank = x => (/^(exit|rollout|lineup)$/.test(x.phase) ? 0 : x.rampIs ? 2 : 1), sh = sharedStretch(a, b);
      if (da === 0 !== (db === 0)) win = da === 0 ? a.tid : b.tid;                       // standing in the other's way: through first
      else if (a.giveWay && a.giveWay.t === b) win = b.tid; else if (b.giveWay && b.giveWay.t === a) win = a.tid;      // told to: before anything the two had settled themselves
      else if (was !== null) win = was;
      else if (a.follow && a.follow.o === b) win = b.tid; else if (b.follow && b.follow.o === a) win = a.tid;
      else if (sh) win = sh.sT === 0 ? (sh.sO > 0 ? a.tid : b.tid) : sh.sO === 0 ? b.tid : sh.sT < sh.sO || (sh.sT === sh.sO && a.tid < b.tid) ? a.tid : b.tid;
      else if (da < sa !== db < sb) win = da < sa ? a.tid : b.tid;
      else if (rank(a) !== rank(b)) win = rank(a) < rank(b) ? a.tid : b.tid;
      else { const ta = da / Math.max(a.gs, 8), tb = db / Math.max(b.gs, 8); win = ta < tb || (ta === tb && a.tid < b.tid) ? a.tid : b.tid; }
    }
    p = { win, next: S.t + 0.9, at: win === null && p ? p.at : S.t }; PAIRS.set(key, p);
    if (PAIRS.size > 3000) for (const [k, v] of PAIRS) if (S.t - v.at > 60) PAIRS.delete(k);
  }
  return p.win === null ? null : p.win === t.tid;
}
const onTaxi = x => !x.back && ['taxi', 'exit', 'lineup'].includes(x.phase) && !!x.path && x.pi < x.path.length - 1 && x.role !== 'veh';
function netAhead(t, stopAt) {
  const v = t.gs * KT, reach = Math.min(560, v * v / 3.0 + 70), veh = t.role === 'veh', mine = posesAhead(t, reach, 18); if (!mine.length) return null;
  const now = hullAt(t, t.pos, t.hdg), fast = t.phase === 'exit' && runwayAt(t.pos), left = t.pathCum ? t.pathCum[Math.min(t.pi, t.pathCum.length - 1)] : 1e9; let best = null;
  for (const o of S.targets) {
    if (o === t || !onGround(o) || (o.ops && (o.opsPark || o.opsAside) && V.dist(o.pos, t.pos) > 200)) continue;
    if (Math.abs(o.pos[0] - t.pos[0]) > reach + (o.phase === 'rollout' ? 3000 : 520) || Math.abs(o.pos[1] - t.pos[1]) > reach + (o.phase === 'rollout' ? 3000 : 520)) continue;
    if (veh && S.t < (t.bailTo || 0) && (o.gs < 0.3 || waitsFor(o) === t)) continue;      // getting out from under the one that has stopped for it
    if (veh && o.role === 'veh') continue;                                 // vehicles sort themselves out below
    const free = freeOf(t, o), H = hullAt(o, o.pos, o.hdg), still = o.phase === 'parked' || o.phase === 'atgate', pad = still ? (t._tight && t._tight.o === o ? t._tight.pad : t.parking && left < 420 ? 3 : 9) : o.role === 'veh' || veh ? 26 : free ? t._free.pad : 16;
    if (hullGap(now, H) < pad) { // already that close (stands side by side, a queue): only not any closer
      const g0 = hullGap(now, H), nx = mine[0] && hullGap(mine[0][1], H); if (nx < g0 - 0.5 && nx < pad - 2) best = { d: 0, o }; continue; }
    for (const [d, h] of mine) if (hullGap(h, H) < pad) { const x = d - 18 - (o.role === 'veh' ? 30 : 12); if (!best || x < best.d) best = { d: x, o }; break; }
    const inMine = !still && o.gs > 0.3 && !!best && best.o === o;            // it is on our way already: let it get off it, and out of the ground it still needs
    const both = onTaxi(t) && onTaxi(o), first = both ? goesFirst(t, o) : null;
    if (still || fast || free || (both ? first !== false : !goesBefore(o, t) && !inMine)) continue;
    if (t._nearT > 75 && o.gs < 0.3) continue;                              // it is not going anywhere: past it, if there is room past where it stands
    const sw = both && !o.hold && !o.rampHeld && o._cause !== 'rwy' && o._cause !== 'twy' ? posesAhead(o, 460, V.dist(o.pos, t.pos) < 520 ? 22 : 45).map(x => x[1]) : sweepOf(o, t); if (!sw.length || sw.some(q => hullGap(now, q) < pad)) continue;      // standing in its way already: out of it, not stopped in it
    let hit = false; for (const [d, h] of mine) { for (const q of sw) if (hullGap(h, q) < pad) { hit = true; break; } if (hit) { const x = d - (both ? 42 : 30); if (!best || x < best.d) best = { d: x, o, sw: true }; break; } }
  }
  // It has to stop for something further on: not across the way of one waiting to come out or go through there, if it can still stop
  // before that. (A queue leaves the junctions and the ramp exits open.)
  if (!veh && !fast && t.phase === 'taxi') {
    const at = Math.min(stopAt === undefined ? Infinity : stopAt, best ? best.d : Infinity); if (at < 480) {
      const upTo = mine.filter(x => x[0] <= Math.max(at, 18) + 20), end = upTo[upTo.length - 1];
      for (const o of S.targets) {
        const edge = o.phase === 'ready' && o.atEdge && o.role === 'dep';      // waiting at the ramp's edge for its taxi: its way out stays open too
        if (o === t || o.role === 'veh' || (!edge && (o.phase !== 'taxi' || !o.path)) || o.hold || o.rampHeld || freeOf(t, o) || Math.abs(o.pos[0] - t.pos[0]) > 1200 || Math.abs(o.pos[1] - t.pos[1]) > 1200) continue;
        if (o.gs > 14 || (!edge && alongRoute(o, t.pos, 1500, 60) !== null) || alongRoute(t, o.pos, 1500, 60) !== null) continue;      // behind us, or in front, on the same way
        const sw = posesAhead(edge ? Object.assign(Object.create(Object.getPrototypeOf(o)), o, { path: exitPathOf(o), pi: 0 }) : o, 420, 45).map(x => x[1]); if (!sw.length || sw.some(q => hullGap(now, q) < 9)) continue;
        if (!end || !sw.some(q => hullGap(end[1], q) < 12)) continue;                        // where it would stop is out of that one's way
        const f = upTo.find(([, h]) => sw.some(q => hullGap(h, q) < 12)); if (f && f[0] - 25 > -5 && (!best || f[0] - 25 < best.d)) best = { d: f[0] - 25, o, sw: true, open: true };
      }
    }
  }
  return best;
}
// an aircraft is held up by a patrol or a ramp vehicle: the vehicle gets out of its way
function vehBail(o, t) {
  if (o.role !== 'veh' || S.t < (o.bailAt || 0)) return; o.bailAt = S.t + 6;
  const through = q => S.targets.some(y => y !== o && y.role !== 'veh' && onGround(y) && V.dist(y.pos, o.pos) < 900 && (() => { const Y = hullAt(y, y.pos, y.hdg), g0 = hullGap(Y, [o.pos, o.pos, o.pos, o.pos]); return hullGap(Y, [o.pos, q, o.pos, q]) < Math.min(14, g0 - 0.5); })());      // the straight way there runs into an aircraft
  if (!o.ops) { const far = o.path && o.path.length > 1 ? o.path[0] : null; if (far && V.dist(far, o.pos) > 30 && (!t.path || alongRoute(t, far, 1500, halfSpan(t) + 40) === null)) { setPath(o, { pts: [o.pos.slice(), ...o.path.slice(0, o.pi + 1).reverse().map(p => p.slice())], names: [], end: undefined }); o.node = nearestNode(far, n => G.adj[n].some(ei => G.edges[ei].kind === 'road'), true); } else o.phase = 'gone'; return; }
  if ((o.opsAside || o.opsPark) && !(t._nearT > 25 && o.gs < 0.3)) return;
  o.opsPark = null;
  const clear = q => !through(q) && (!t.path || alongRoute(t, q, 3000, halfSpan(t) + 50) === null) && V.dist(q, t.pos) > halfSpan(t) + 60;
  const b = OPS.bays.filter(x => V.dist(x.q, o.pos) < 1100 && clear(x.q) && !S.targets.some(y => y !== o && y.ops && y.opsAside && V.dist(y.opsAside.q, x.q) < 60)).sort((x, y) => V.dist(x.q, o.pos) - V.dist(y.q, o.pos))[0];
  if (t._nearT > 25 || !b) {                 // no pull-off in reach, or it is still in the way: straight off to the side, clear of the wing
    const rt = t.path ? [t.pos, ...posesAhead(t, 900, 40).map(([, h]) => [(h[0][0] + h[1][0]) / 2, (h[0][1] + h[1][1]) / 2])] : [t.pos], need = hsOf(t) + 60, blocked = q => rt.some(r => V.dist(r, q) < need) || S.targets.some(y => y !== o && onGround(y) && V.dist(y.pos, q) < (y.role === 'veh' ? 50 : hsOf(y) + 40)) || runwayAt(q);
    let to = null; for (let r = 60; r <= 420 && !to; r += 40) for (let a = 0; a < 360; a += 20) { const q = V.add(o.pos, V.mul(dirOf(a), r)); if (!blocked(q) && !through(q)) { to = q; break; } }
    if (to) { const back = o.pos.slice(), n = nearestNode(back, x => OPS.ok[x]); o.bailTo = S.t + 30; o.opsAside = { p: back, q: to, rest: [G.nodes[n].slice()], gate: [null], until: S.t + 40 }; o.opsNode = n; o.opsGoal = 'patrol'; o.opsSpot = null; o.opsParkAt = null; o.opsHeld = false; o.hold = false; o.vehKt = 25; opsSet(o, [back, to], [null, null]); return; }
    if (!b) { opsTurnBack(o, true); return; }
  }
  const n = nearestNode(b.p, x => OPS.ok[x]); o.opsAside = { p: b.p, q: b.q, rest: [G.nodes[n].slice()], gate: [null], until: S.t + 25 }; o.bailTo = S.t + 20; o.opsNode = n; o.opsGoal = 'patrol'; o.opsSpot = null; o.opsParkAt = null; o.hold = false; o.vehKt = 30; opsSet(o, [o.pos.slice(), b.q.slice()], [null, null]);
}
// Two that have come nose to nose, or too close where their ways join, and neither can get by: a tug pulls one of them back along the
// way it came, only as far as the other needs, whichever is the shorter; it goes on once that one is by.
function wayOn(p, len) {
  if (!p.back) return posesAhead(p, len, 25).map(x => x[1]);
  const B = p.back, r = []; for (let i = B.i; i >= 0; i--) if (i % 2 === 0) r.push(hullAt(p, B.pts[i][0], B.pts[i][1]));
  return r.concat(posesAhead({ ...p, pos: B.pts[0][0] }, 500, 25).map(x => x[1]));
}
function pullBack(ring, only) {
  let best = null;
  ring.forEach((t, k) => {
    const p = ring[(k + ring.length - 1) % ring.length], T = t.trail; if ((only && t !== only) || t.back || t.role === 'veh' || p.role === 'veh' || t.phase !== 'taxi' || !T || T.length < 2) return;
    const way = [hullAt(p, p.pos, p.hdg), ...wayOn(p, 900)], now = hullAt(t, t.pos, t.hdg), lim = t.rampIs || (p._stuck || 0) > 120 ? 2000 : 350, wt = t.tow ? 6 : 1;      // backing a tow is avoided as much as possible (AC 00-65A 11.10)
   
    const by = S.targets.filter(o => o !== t && onGround(o) && V.dist(o.pos, t.pos) < 1500).map(o => { const h = hullAt(o, o.pos, o.hdg); return [h, hullGap(now, h)]; });
    let d = 0, a = t.pos; const pts = [[t.pos.slice(), t.hdg]];
    for (let i = T.length - 1; i >= 0; i--) {
      const [q, h] = T[i]; d += V.dist(a, q); a = q; if (d > lim || (best && d * wt >= best.d)) return; pts.push([q, h]);
      const H = hullAt(t, q, h); if (by.some(([o, g0]) => { const g = hullGap(H, o); return g < 8 && g < g0 - 0.5; })) return;
      if (way.every(w => hullGap(H, w) > 19)) { best = { d: d * wt, t, p, pts }; return; }
    }
  });
  if (best) best.t.back = { who: best.p, pts: best.pts, i: 0, dir: 1, at: S.t };
}
function keepTrail(t) {
  if (t.role === 'veh' || t.back || !['push', 'ready', 'taxi', 'exit', 'clear'].includes(t.phase)) return;
  const T = t.trail = t.trail || [], z = T[T.length - 1]; if (z && V.dist(z[0], t.pos) < 9) return;
  if (z && V.dist(z[0], t.pos) > 200) T.length = 0; T.push([t.pos.slice(), t.hdg]); if (T.length > 270) T.shift();
}
function backStep(t, dt) {
  const B = t.back, o = B.who; t._cause = 'back'; t._ahead = null; t._stopAt = 0; t._stuck = 0; t._nearT = 0; t._net = null; t.stopReason = t.stopReason === 'ramp' ? '' : t.stopReason;
  if (B.dir === 1 && B.i >= B.pts.length - 1) {              // back far enough: it waits there for the other one to go by
    t.gs = 0; B.held = B.held || S.t; if (S.t < (B.next || 0)) return false; B.next = S.t + 2;
    const mine = B.pts.map(([q, h]) => hullAt(t, q, h)).concat(posesAhead({ ...t, pos: B.pts[0][0] }, 300, 30).map(x => x[1]));
    const behind = x => x !== o && Math.abs(angDiff(x.hdg, t.hdg)) < 70 && alongRoute(x, t.pos, 900, 60) !== null;      // following the same way: it waits for this one
    { const w = S.targets.find(x => x !== t && x.role !== 'veh' && x._ahead === t && x.gs < 0.3 && x._stuck > 12 && !behind(x)); if (w) B.who = w;
      if (w && w._stuck > 35 && !(w._free && S.t < w._free.until) && S.t > (B.more || 0)) {      // still not room enough: a little further, or the other one goes back instead
        B.more = S.t + 20; const full = B.full || t.trail || []; t.back = null; t.trail = full.slice(0, Math.max(0, full.length - (B.pts.length - 1))); pullBack([t, w], t); const N = t.back; t.back = B; t.trail = full; B.full = full;
        if (N && N.pts.length > 1) { B.pts = B.pts.concat(N.pts.slice(1)); B.held = 0; return false; }
        if (!w.back) pullBack([w, t], w);
      } }       // the one it is making room for
    const idle = x => S.t - B.held > 60 && x.gs < 0.3 && (x.back || x.rampHeld ? true : [t, o].includes(waitsFor(x)));      // after a minute, one that is itself standing for this one or for the other is not about to come by
    const there = S.targets.some(x => x !== t && !(x.back && x.back.dir === 1) && !idle(x) && x.role !== 'veh' && ['taxi', 'exit', 'lineup', 'push'].includes(x.phase) && x.path && V.dist(x.pos, t.pos) < 1300 && !behind(x) && [hullAt(x, x.pos, x.hdg), ...(x === o ? wayOn(x, 900) : posesAhead(x, 600, 30).map(q => q[1]))].some(q => mine.some(h => hullGap(h, q) < 16)));
    if (there && S.t - B.held < 600) return false; B.dir = -1; B.stop = 0;
  }
  const to = B.i + B.dir; if (to < 0) { t.back = null; return false; }
  const [q, h] = B.pts[to], now = hullAt(t, t.pos, t.hdg), H = hullAt(t, q, h), L = V.dist(t.pos, q);
  let by = null; if (S.targets.some(x => { if (x === t || !onGround(x) || V.dist(x.pos, t.pos) > 500) return false; const X = hullAt(x, x.pos, x.hdg), g = hullGap(H, X); if (g < 8 && g < hullGap(now, X) - 0.2) { by = x; return true; } return false; })) { t.gs = 0; B.stop = (B.stop || 0) + dt; if (B.stop > 40 && B.dir === -1 && by.gs < 0.3 && !by.back) { pullBack([by, t], by); if (by.back) { B.stop = 0; return false; } }
    if (B.stop > 40) { B.dir = -B.dir; B.stop = 0; B.held = 0; B.flips = (B.flips || 0) + 1; }
    // back and forth and neither gets by: the one it is making room for comes past at a walk, with wing walkers
    if (B.flips >= 4) { B.flips = 0; for (const w of S.targets) if (w !== t && w.role !== 'veh' && !w.back && w.gs < 0.3 && w._ahead === t) w._free = { who: new Set([t]), until: S.t + 90, pad: -10 }; }
    return false; }
  B.stop = 0;
  t.gs = Math.min(B.dir === 1 ? 3 : 8, t.gs + 1.5 * dt); const mv = t.gs * KT * dt;
  if (mv >= L) { t.pos = q.slice(); t.hdg = h; B.i = to; } else { t.pos = V.add(t.pos, V.mul(V.sub(q, t.pos), mv / L)); t.hdg = (t.hdg + angDiffTo(t.hdg, h) * mv / L + 360) % 360; }
  return false;
}
const angDiffTo = (a, b) => ((b - a + 540) % 360) - 180;
const spoolSecs = (t, still) => still < 12 ? 2 + Math.random() * 2 : t.tow ? 4 + Math.random() * 3 : t.cat === 'A' ? 10 + Math.random() * 6 : t.heavy ? 8 + Math.random() * 5 : 5 + Math.random() * 4;
// "Give way to the Delta 737": it taxies on as far as where their ways meet, lets that aircraft go through ahead of it, and goes on by itself.
// Where the two ways meet: the first point of its own route that the other one's wings will pass over.
const wayOf = o => (o.path && ['taxi', 'exit', 'lineup'].includes(o.phase) ? { pos: o.pos, path: o.path, pi: o.pi } : justPushed(o) ? { pos: o.pos, path: exitPathOf(o), pi: 0 } : null);
function giveWayMeet(t, o) {
  const w = wayOf(o); if (!w || !t.path) return null; const lat = hsOf(o) + 25; let acc = 0, a = t.pos;
  for (let k = t.pi + 1; k < t.path.length && acc < 6000; k++) { const b = t.path[k], L = V.dist(a, b), n = Math.max(1, Math.ceil(L / 40));
    for (let j = 0; j < n; j++) { const q = V.add(a, V.mul(V.sub(b, a), j / n)); if (acc + (L * j) / n > 1 && alongRoute(w, q, 9000, lat) !== null) return { k, at: q }; } acc += L; a = b; }
  return null;
}
function giveWayStop(t) {      // how far it may still go, or null once it need not give way any more
  const g = t.giveWay, o = g.t; if (!S.targets.includes(o) || ['gone', 'parked', 'climb', 'takeoff', 'lined', 'lineup', 'coast'].includes(o.phase) || S.t - g.since > 900) return null;
  if (g.path !== o.path || g.phase !== o.phase || g.mine !== t.path || (!g.x && S.t >= (g.next || 0))) { g.path = o.path; g.phase = o.phase; g.mine = t.path; g.next = S.t + 1; g.x = giveWayMeet(t, o); if (g.x) g.met = true; else if (g.met && V.dist(o.pos, t.pos) > hlOf(o) + hlOf(t) + 40) return null; }
  g.stuck = o.gs < 0.5 && t.gs < 0.5 && waitsFor(o) === t ? g.stuck || S.t : 0; if (g.stuck && S.t - g.stuck > 15) return null;      // that one is itself waiting for this one: it is in the way, and goes
  if (g.x) {
    const w = wayOf(o); if (w && V.dist(o.pos, g.x.at) > hlOf(o) + 25 && alongRoute(w, g.x.at, 9000, hsOf(o) + 30) === null) return null;      // tail and all, past the place
    return Math.max(0, pathRemainingTo(t, g.x.k, g.x.at) - hlOf(t) - 15);
  }
  // it has a route and the two do not meet: nothing to wait for. None given to it yet: near by and ahead, it is let go first.
  const d = V.sub(o.pos, t.pos), L = V.len(d), f = dirOf(t.hdg); if (wayOf(o)) return S.t - g.since > 5 && !(g.met && L < hlOf(o) + hlOf(t) + 40) ? null : g.met ? 0 : Infinity;
  if (S.t - g.since > 240) return null; return L < 1500 && d[0] * f[0] + d[1] * f[1] > -0.3 * L ? 0 : Infinity;
}
function taxiStep(t, dt) {
  if (t.back) return backStep(t, dt);
  if (!t.path || t.pi >= t.path.length - 1) { t.gs = 0; return true; }
  // target speed from the next turn
  const p0 = t.path[t.pi + 1];
  const seg = V.sub(p0, t.pos);
  const offRwy = t.phase === 'exit' && t.exitKt && runwayAt(t.pos);   // leaving the runway at the speed the real ones do
  let target = t.role === 'veh' ? (t.vehKt || 12) : offRwy ? t.exitKt : (t.phase === 'exit' && runwayAt(t.pos)) ? Math.max(taxiMax(t), 30) : onRamp(t) ? Math.min(taxiMax(t), t.rampKt * (t.expUntil > S.t ? 1.5 : 1)) : t.expUntil > S.t && !t.tow ? Math.max(taxiMax(t) * 1.5, isSuper(t) ? 20 : t.heavy ? 25 : 28) : taxiMax(t);
  // slow for how much the route bends over the next ~250 ft
  {
    let bend = 0, a2 = 0; const hA = t.hdg;
    for (let k = t.pi; k < t.path.length - 1 && a2 < 250; k++) {
      const from = k === t.pi ? t.pos : t.path[k]; const s2 = V.sub(t.path[k + 1], from); const l2 = V.len(s2);
      if (l2 < 1) continue; a2 += l2; bend = Math.max(bend, Math.abs(angDiff(hA, hdgOf(s2))));
    }
    const tk = t.role === 'veh' ? (t.ops ? [16, 12, 9] : [10, 8, 6]) : turnKt(t);
    if (offRwy) { /* the exit's own speed */ } else if (bend > 100) target = Math.min(target, tk[2]); else if (bend > 60) target = Math.min(target, tk[1]); else if (bend > 35) target = Math.min(target, tk[0]);
  }
  // hold short of runways not cleared
  let stopAt = Infinity, cause = '';
  if (t.rwyEntries) for (const en of t.rwyEntries) {
    if (en.k <= t.pi) continue;
    if (clearedFor(t, en.rwy)) {
      // cleared over it, but its hold bars come on before the hold line: it stops there all the same, the clearance is spent, and it calls again
      if (t.phase !== 'taxi' && !t.ops) continue;
      const mine = t.role === 'dep' && (t.luaw || t.cto) && en.rwy.ids.includes(t.rwy) && !t.crossCleared.has(en.rwy.name);
      if (!(mine ? barsAhead(t, en.rwy, en.at) : barsLit(en.rwy, t))) continue;
      const left = pathRemainingTo(t, en.k, en.at) - holdBack(t, en), v = t.gs * KT;
      if (left < -8 || left < v * v / 9 - 12 || left > 700) continue;           // over the line already or too close to stop at it: it goes on across. Far off: they may be out by then
      if (mine) { t.luaw = false; t.cto = false; } else t.crossCleared.delete(en.rwy.name);
      t.barHit = en.rwy.name;
    }
    const raw = pathRemainingTo(t, en.k, en.at);
    if (raw < -20) continue; // already past it
    const d = raw - holdBack(t, en);
    if (d < stopAt) { stopAt = d; t._hsRwy = en.rwy; cause = 'rwy'; }
  }
  if (t.holdShorts && t.holdShorts.length) {
    // the next taxiway we were told to hold short of, where the route first turns onto or crosses it
    const hsName = t.holdShorts[0];
    for (let k = Math.max(0, t.pi); k < t.pathNames.length; k++) {
      const turnsOnto = t.pathNames[k] === hsName && (k === 0 || t.pathNames[k - 1] !== hsName);
      const crosses = k > t.pi && NODE_AT.has(t.path[k].join()) && nodeHasName(NODE_AT.get(t.path[k].join()), hsName);
      if (turnsOnto || crosses) {
        const d = pathRemainingTo(t, k + 1) - 150;
        if (d < -100) { t.holdShorts.shift(); break; }
        if (d < stopAt) { stopAt = d; t._hsTwy = hsName; cause = 'twy'; }
        break;
      }
    }
  }
  if (t.giveWay) { const d = giveWayStop(t); if (d === null) t.giveWay = null; else if (d < stopAt) { stopAt = d; cause = 'gw'; } }      // once that one is by, it goes on without another word
  if (t.follow) {                      // "follow the ...": it lets that aircraft go by, then stays behind it for as long as they go the same way
    const F = t.follow, o = F.o;
    if (['gone', 'parked', 'climb', 'takeoff', 'lined'].includes(o.phase) || S.t - F.since > 900) t.follow = null;
    else if (alongRoute(t, o.pos, 9000, 90) !== null) F.behind = true;
    else if (F.behind) t.follow = null;                              // it has turned off
    else if (o.path || o.phase === 'push' || o.phase === 'ready') {
      let acc = 0, a = t.pos, meet = null; for (let k = t.pi + 1; k < t.path.length && acc < 5000; k++) { acc += V.dist(a, t.path[k]); a = t.path[k]; if (o.path && alongRoute(o, a, 6000, 60) !== null) { meet = acc; break; } }
      if (meet !== null && meet - 330 < stopAt) { stopAt = Math.max(0, meet - 330); cause = 'gw'; }
    }
  }
  // a tow told to stop while on a runway goes on until all of it is past the hold line, and stops there
  if (t.holdClear) { const r = RWY.find(x => x.name === t.holdClear), n = r && [-r.dir[1], r.dir[0]]; if (!r || Math.abs((t.pos[0] - r.ends[0][0]) * n[0] + (t.pos[1] - r.ends[0][1]) * n[1]) - r.width / 2 > HOLD_LINE + hlOf(t)) { t.holdClear = null; t.hold = true; } }
  if (t.hold) { stopAt = 0; cause = 'hold'; }
  // Told by you to hold on its way in: to the ramp it is an arrival waiting to come in, the same as one that stopped by itself. It has its turn before the next push.
  if (t.hold && t.role === 'arr' && t.rampFrom > t.pi && t.gs < 1) { if (t._hold0 === undefined) t._hold0 = S.t;
    if (S.t >= (t._openAt || 0)) { t._openAt = S.t + 5; if (rampBusyFor(t)) { t._rampWas = true; t._openN = 0; } else if (t._rampWas && ++t._openN === 5) { t._rampWas = false; radio(t.cs, `${RN} Ground, ${t.cs}, ${anyOf('ramp can take us now, ready to continue', "ramp's open for us, ready to continue")}.`); } } }
  // ramp control: stay out of a ramp while an aircraft that has pushed back is coming out the same way
  if (t.rampHeld) { stopAt = 0; cause = 'ramp'; }        // told by ramp to wait: it does not move off by itself when the other one starts to
  else if (t.role !== 'veh' && t.rampFrom > t.pi) {
    if (S.t >= t._rampBlockAt) { t._rampBlockAt = S.t + 2; t._rampBlock = rampBlocker(t); if (!t._rampBlock && t.gateWait && !outOfWay(t, t.gateWait.o)) t._rampBlock = { o: t.gateWait.o, k: t.rampHoldK }; }
    if (t._rampBlock) {
      let d = pathRemainingTo(t, t._rampBlock.k + 1) - 220;
      // on to the entrance, and there far enough out for the wings of the one coming to go by
      if (t.gs > 0.5 && d > -200 && d < 1500) { if (S.t >= (t._rampOutAt || 0) || t._rampOutBy !== t._rampBlock.o) { t._rampOutAt = S.t + 2; t._rampOutBy = t._rampBlock.o; const at = t.pathCum[t.pi + 1] + V.dist(t.pos, t.path[t.pi + 1]); t._rampOut = at - wingStop(t, t._rampBlock.o, d); }
        d = Math.min(d, t.pathCum[t.pi + 1] + V.dist(t.pos, t.path[t.pi + 1]) - t._rampOut); }
      t._rampAtRwy = null;      // a runway on the way is the tower's and Ground's business: it holds short of it and asks as always
      // not with its tail still over a runway it has just crossed: on until that is clear
      if (!t._rampAtRwy && d > -200 && d < stopAt) { let acc = 0, a = t.pos, at = t.pos; for (let k = t.pi + 1; k < t.path.length; k++) { const L = V.dist(a, t.path[k]); if (acc + L >= d) { at = V.add(a, V.mul(V.sub(t.path[k], a), Math.max(0, d - acc) / (L || 1))); break; } acc += L; a = at = t.path[k]; }
        for (const r of AP.runways) { const [e0, e1] = r.ends, u = V.norm(V.sub(e1, e0)), w = V.sub(at, e0), al = w[0] * u[0] + w[1] * u[1], pd = p => Math.abs((p[0] - e0[0]) * u[1] - (p[1] - e0[1]) * u[0]), short = r.width / 2 + halfLen(t) + 90 - pd(at);
          if (al > 0 && al < V.dist(e0, e1) && short > 0 && t.pi > 0 && pd(at) < pd(t.path[Math.min(t.path.length - 1, t._rampBlock.k + 1)])) d += short; } }
      if (d <= -200 && t.gs < 1 && t._cause === 'ramp' && t.pi < t.rampFrom) { d = 0; t._rampFace = t._rampBlock.o; } else t._rampFace = null;      // standing already, and the other one's way out turns out to come over here: it stays where it is, not on into it
      if (d > -200 && d < stopAt) { stopAt = d; cause = 'ramp'; }   // too late to hold once we're in among it
    }
  } else if (t.pushedOut && t.rampIs) {
    // coming out after a push: wait for an aircraft already in the ramp on its way to a stand along our way out
    if (S.t >= t._rampBlockAt) { t._rampBlockAt = S.t + 2; t._rampIn = rampInbound(t); }
    if (t._rampIn) { stopAt = Math.min(stopAt, 0); cause = 'rampin'; }
  }
  // don't run into the aircraft ahead: anything sitting on our route within the next 800 ft
  t._ahead = null;
  const moving = x => x.path && !x.back && ['taxi', 'exit', 'lineup'].includes(x.phase) && x.pi < x.path.length - 1;
  for (const o of S.targets) {
    if (o.back && o !== t) continue;                                       // pulled back out of the way: its wings are looked at below, not how near our line it is
    if (o === t || o.phase === 'final' || o.phase === 'climb' || o.phase === 'gone' || o.phase === 'goaround' || o.phase === 'atgate' || o.phase === 'parked') continue;
    if (o.role === 'veh' && (t.role !== 'veh' || (t.ops && (!o.ops || o.opsPark || o.opsAside || (opsOnRoad(t) && opsOnRoad(o)))))) continue; // vehicles give way to aircraft; a patrol never passes another patrol on the pavement
    if (Math.abs(o.pos[0] - t.pos[0]) > 1800 || Math.abs(o.pos[1] - t.pos[1]) > 1800) continue;
    if (t.ops && o.ops && t.cs < o.cs && V.dist(o.pos, t.pos) < 170) continue;
    if (freeOf(t, o) || (t.role === 'veh' && S.t < (t.bailTo || 0) && (o.gs < 0.3 || waitsFor(o) === t))) continue;
    if (t.role !== 'veh' && o.role !== 'veh' && moving(o)) {
      const sh = sharedStretch(t, o);
      if (sh) { // opposite ways over the same pavement
        const mine = sh.sT === 0 ? sh.sO > 0 : sh.sO > 0 && (sh.sT < sh.sO || (sh.sT === sh.sO && t.tid < o.tid));
        if (mine || (sh.sT > 300 && chainTo(o, t))) continue;  // it waits for us (or is itself stuck behind someone who is)
        if (sh.sT > 0) { if (sh.sT - 150 < stopAt) { stopAt = sh.sT - 150; cause = 'traffic'; t._ahead = o; if (stopAt < 60) t._yield = S.t; } continue; } // we wait short of it
      }
    }
    const sAhead = alongRoute(t, o.pos, 800, 80);
    if (sAhead === null || sAhead - (t.ops ? 150 : 260) >= stopAt) continue;
    // each on the other's route where the routes merge or cross: one goes first (taxiway before ramp, then first come)
    if (t.role !== 'veh' && moving(o) && alongRoute(o, t.pos, 800, 80) !== null &&
        (!o._cause || (o._cause === 'traffic' && o._ahead === t)) && !sharedStretch(t, o) && (t.rampIs !== o.rampIs ? !t.rampIs : t.tid < o.tid)) continue;
    if (t.role !== 'veh' && moving(o) && onTaxi(t) && goesFirst(t, o)) { const H = hullAt(o, o.pos, o.hdg); if (posesAhead(t, sAhead + 200, 30).every(([, h]) => hullGap(h, H) > 9)) continue; }
    stopAt = sAhead - (t.ops ? 150 : 260); cause = 'traffic'; t._ahead = o;
  }
  if (S.t >= (t._netAt || 0)) { t._netAt = S.t + 0.3; t._net = netAhead(t, stopAt); } else if (t._net) t._net.d -= t.gs * KT * dt;
  if (t._net && t._net.d < stopAt) { stopAt = t._net.d; cause = 'near'; t._ahead = t._net.o; }
  if (cause === 'near' && t.gs < 0.3) {
    t._nearT = (t._nearT || 0) + dt; const o = t._ahead;
    if (t._nearT > 40 && t.role !== 'veh' && (o.phase === 'parked' || o.phase === 'atgate')) t._tight = { o, pad: t._nearT > 90 ? -10 : 1 };      // past a parked one at a walk with wing walkers, and all the way past
    if (o.role === 'veh' && t.role !== 'veh' && t._nearT > 3) vehBail(o, t);
    else if (o.role !== 'veh' && t.role !== 'veh' && t._nearT > 60 && o.gs < 0.3 && !t._blkSaid && !onRamp(t)) { t._blkSaid = true; radio(t.cs, `${t.cs}, holding position, we don't have wingtip clearance with the ${airlineSay(o)}.`); }
    if (t.role === 'arr' && t.phase === 'taxi' && (o.phase === 'parked' || o.phase === 'atgate') && t._nearT > 70 && !t._newGate) {
      t._newGate = true; const old = t.gateDest, g = fitGates(t.term, t).filter(n => !gateBusy(n) && (!old || GATE_AT[n] !== old) && gateRoom(n, t)).sort((a, b) => V.dist(G.nodes[b], o.pos) - V.dist(G.nodes[a], o.pos))[0];
      if (g !== undefined) { t.gateDest = GATE_AT[g]; const spec = { kind: 'gate', gate: t.gateDest, via: [], holds: [], cross: [] }, r = buildTaxi(t, spec); if (!r.err) { applyTaxi(t, spec, r); return false; } t.gateDest = old; }
    }
  } else { t._nearT = 0; if (t.gs > 5) t._blkSaid = false; }
  t._cause = cause; t._stopAt = stopAt;
  t._stuck = t.gs < 0.3 && waitsFor(t) ? (t._stuck || 0) + dt : 0;
  if (t._stuck > 12 && S.t >= (t._untAt || 0) && !(t._free && S.t < t._free.until)) { t._untAt = S.t + 5; untangle(t); }
  if (cause === 'ramp' && t._stuck > (t._rampFace ? 15 : 60) && t.role === 'arr' && S.t >= (t._altTry || 0)) { t._altTry = S.t + 20; rampLocked(t); }
  if (t.pushedOut && !t.rampIs) t._out = (t._out || 0) + t.gs * KT * dt;
  if (stopAt < Infinity) target = Math.min(target, Math.max(0, Math.sqrt(Math.max(0, 2 * 0.9 * stopAt / KT)) ));
  if (cause === 'rwy' && t.role !== 'veh' && stopAt < 150) target = Math.min(target, 4 + stopAt / 15);   // the last of it at a crawl, up to the marking
  if (t.tow) {      // slowed before the ramp and before its stand, not at them
    const ease = (d, v) => Math.sqrt(v * v + 2 * 0.6 * Math.max(0, d) / KT); if (t.rampFrom > t.pi) target = Math.min(target, ease(pathRemainingTo(t, t.rampFrom + 1) - 40, t.rampKt || 3.5));
    if (t.pathCum && t.pi < t.path.length - 1) target = Math.min(target, ease(V.dist(t.pos, t.path[t.pi + 1]) + t.pathCum[t.pi + 1] - 4, 0.4)); }
  if (stopAt <= 5) target = 0;
  // From a stop it does not roll at once: the crew sets power and the engines take some seconds to come up, longer on a big one.
  if (t.role !== 'veh') {
    if (t.gs >= 0.05) { t._still = undefined; t._spool = 0; } else { if (t._still === undefined) t._still = S.t; if (target > 0.3) { if (!t._spool || S.t - t._spool > 30) t._spool = S.t + spoolSecs(t, S.t - (t._told ?? -99) < 3 ? 99 : S.t - t._still) * (t.expUntil > S.t ? 0.6 : 1); if (S.t < t._spool) { t._cause = cause; t._stopAt = stopAt; return false; } } }      // not held by anything: it is getting going
  }
  const tight = (cause === 'traffic' || cause === 'near' || cause === 'gw') && (cause === 'traffic' ? stopAt + 120 : stopAt) < (t.gs * KT) ** 2 / 6;     // closer than an easy stop: on the brakes
  const acc = target > t.gs ? (t.role === 'veh' ? 1.5 : taxiAcc(t)) : tight ? 5 : t.tow ? 1 : 2;      // a tow starts and stops gently (AC 00-65A 11.17)
  t.gs += Math.max(-acc * dt, Math.min(acc * dt, target - t.gs));
  if (t.stopReason === 'ramp' && cause !== 'ramp' && !t.rampHeld) t.stopReason = '';
  if (t.gs < 0.05 && target === 0) {
    t.gs = 0;
    if (cause === 'rwy' && stopAt < 40 && t.stopReason !== 'hs:' + t._hsRwy.name) {
      t.stopReason = 'hs:' + t._hsRwy.name;
      const red = t.barHit === t._hsRwy.name; t.barHit = null;
      if (t.ops) radio(t.cs, `${RN} Tower, ${t.cs}, holding short runway ${t._hsRwy.ids[0]}${red ? ' for red lights' : ''}, ${goesAlong(t, t._hsRwy) ? (t.inspect ? 'request the runway for an inspection' : 'request to proceed on the runway') : 'request to cross'}.`);
      // said once for each runway it has to cross, and then it waits: it stays marked in Messages. At the runway it departs from it says nothing: the tower calls it, as on the real frequency
      const SH = t._hsSaid || (t._hsSaid = {}), again = !red && t.role !== 'veh' && S.t - (SH[t._hsRwy.name] ?? -1e9) < 1200; SH[t._hsRwy.name] = S.t;
      if (t.role !== 'veh' && !again && !(t.role === 'dep' && t._hsRwy.ids.includes(t.rwy) && !red) && !(t.quiet && !red)) {
        const id = t.role === 'dep' && t._hsRwy.ids.includes(t.rwy) ? t.rwy : t._hsRwy.ids.join('/');
        radio(t.cs, `${t.onTwr && id === t.rwy ? RN + ' Tower, ' : ''}${t.cs}${t.onTwr && id === t.rwy ? wakeSay(t) : ''}, holding short runway ${id}${t.rwyAt && id === t.rwy ? ' at ' + phon(t.rwyAt) : ''}${red ? ` for red lights${t.role === 'dep' && id === t.rwy ? '' : goesAlong(t, t._hsRwy) ? ', request to taxi on the runway' : ', request to cross'}` : ''}.`);
      }
    } else if (cause === 'ramp' && t.stopReason !== 'ramp') {
      t.stopReason = 'ramp'; const o = (t._rampBlock && t._rampBlock.o) || (t.gateWait && t.gateWait.o) || (t.rampHeld && t.rampHeld.o);
      if (o && t.role === 'arr' && t._hold0 === undefined) t._hold0 = S.t;      // giving way at the ramp: nothing said, and in as soon as it can
    } else if (cause === 'twy' && stopAt < 40 && t.stopReason !== 'hst:' + t._hsTwy) {
      t.stopReason = 'hst:' + t._hsTwy; radio(t.cs, `${t.cs}, holding short of ${phon(t._hsTwy)}.`);
    }
    return false;
  }
  if (t._hold0 !== undefined && (t.rampIs || (t.rampHoldK !== undefined && t.pi > t.rampFrom))) t._hold0 = undefined;      // held out once, it keeps its turn until it is in
  let move = t.gs * KT * dt;
  while (move > 0 && t.pi < t.path.length - 1) {
    const nxt = t.path[t.pi + 1], d = V.sub(nxt, t.pos), dl = V.len(d);
    if (dl > 0.01) t.hdg = hdgOf(d);
    if (dl <= move) { t.pos = nxt.slice(); move -= dl; t.pi++; }
    else { t.pos = V.add(t.pos, V.mul(d, move / dl)); move = 0; }
  }
  return t.pi >= t.path.length - 1;
}

function step(dt) {
  closureSync(); trafficLooks();
  S.t += dt; if (S.t >= (S.askAt || 0) || S.askAt > S.t + 5) { S.askAt = S.t + 1; askAgain(); }
  S.nextArr -= dt; S.nextDep -= dt; S.nextVeh -= dt;
  const sched = VD.start && VD.traffic === 'hist' && VD.flights && !LINK.on;   // the day's own schedule in place of the rates
  if (sched) vdTraffic();
  if (VD.start && !LINK.on && S.t >= (VD.wxAt || 0)) { VD.wxAt = S.t + 20; const r = vdAt(vdNow()); if (r && mStrip(r.raw) !== S.wx.raw) wxOwn(); }
  if (!sched && !LINK.on && S.cfg.arrAuto && S.cfg.arrPerHr > 0 && S.nextArr <= 0) { S.nextArr = spawnArrival() ? 3600 / S.cfg.arrPerHr * (0.8 + Math.random() * 0.4) : 20; }
  if (!sched && !LINK.deps && S.cfg.depAuto && S.cfg.depPerHr > 0 && S.nextDep <= 0) {
    const waiting = S.targets.filter(t => t.role === 'dep' && !t.tow && (t.phase === 'ready' || (t.phase === 'atgate' && !t.tagAt))).length;
    S.nextDep = waiting < 3 && spawnDeparture() ? 3600 / S.cfg.depPerHr * (0.8 + Math.random() * 0.4) : 30;
  }
  if (OPT.tows !== false) towStep();
  if (S.nextVeh <= 0 && S.targets.filter(t => t.role === 'veh' && !t.ops).length < 3) { spawnVehicle(); S.nextVeh = 60; }
  S.nextOps = (S.nextOps === undefined ? 4 : S.nextOps) - dt;
  if (!opsOn()) { for (const t of S.targets) if (t.ops && !isUnit(t)) t.phase = 'gone'; }
  else if (S.nextOps <= 0) { if (S.targets.filter(t => t.ops && !isUnit(t) && t.phase !== 'gone').length < OPS.want) spawnOps(); S.nextOps = 6; }

  rescueStep(dt);
  for (const t of S.targets) try {
    keepTrail(t);
    switch (t.phase) {
      case 'final': if (!t.gateDest && S.t >= (t._pgAt || 0)) { t._pgAt = S.t + 5; planGate(t); } stepFinal(t, dt); break;
      case 'rollout': stepRollout(t, dt); break;
      case 'goaround': case 'climb':
        if (t.link) { t.pos = V.add(t.pos, V.mul(dirOf(t.hdg), t.gs * KT * dt)); if (V.len(t.pos) > AIR_NM * NM) t.phase = 'gone'; break; }
        if (t.phase === 'climb') stepClimb(t, dt); else stepGoAround(t, dt);
        break;
      case 'takeoff': stepTakeoff(t, dt); break;
      case 'lined': if (t.rollWait && t.cto && S.t - t.rollWait > 5) startTakeoff(t); break;
      case 'taxi': case 'exit': case 'lineup':
        if (t.role === 'arr' && t.gateDest && t.phase === 'taxi') gateWatch(t);
        if (t.rampSelf && !t.rampSelf.called && t.pathCum && t.pathCum[Math.min(t.pi, t.pathCum.length - 1)] - V.dist(t.path[Math.min(t.pi, t.path.length - 1)], t.pos) <= t.rampSelf.callAt) rampCall(t);
        if (t.rampSelf && !t.rampSelf.called) { if (t.gs > 0.5) t._rsAt = S.t; else if (S.t - (t._rsAt ?? (t._rsAt = S.t)) > 20 && pathRemainingTo(t, t.path.length - 1) < 1800) rampCall(t); }      // stopped behind another on the way out: it calls from there
        if (taxiStep(t, dt)) arrivedEnd(t); else if (t.phase === 'exit') offRunway(t);
        break;
      case 'push': stepPush(t, dt); break;
      case 'parked': if (t.tagged && S.t - t.parkedAt > (t.xpdrOff || (t.xpdrOff = 30 + Math.random() * 60))) { t.tagged = false; t.turnAt = t.parkedAt + turnaroundSec(t); } break;   // transponder off: the target stays, as a diamond
      case 'coast': t.pos = V.add(t.pos, V.mul(dirOf(t.hdg), t.gs * KT * dt)); if (S.t - t.coastAt > 15) t.phase = 'gone'; break;
      case 'atgate':
        if (t.tow && !t.tagged) { if (S.t >= t.tow.at) { t.tagged = true; t.xpdrOff = 0; if (t.gate.pushOntoTwy) t.readyCallAt = S.t + 5; else t.rampPushAt = S.t + 5; } break; }
        if (t.tagAt) { if (S.t < t.tagAt && !t.tagged) break; depTagged(t); }
        if (t.readyCallAt && S.t >= t.readyCallAt) { t.readyCallAt = null; if (!t.pushApproved) radio(t.cs, t.tow ? `${RN} Ground, ${t.cs}, ${gateSay(t.gate.id)}, ${towSay(t)} in tow, ready to push.` :  `${callUp(t, 'Ground')}, ${t.gate.cargo ? termSay(t.gate.term) + ' ramp' : gateSay(t.gate.id)}, ready to push${withAtis()}.`); }
        if (t.rampPushAt && S.t >= t.rampPushAt && !vsHeld(t)) { if (pushClear(t, t.pushDir || '')) { t.rampPushAt = null; startPush(t, t.pushDir || ''); t.rampPush = !t.pushApproved; } else {                       // ramp turns it the other way if the usual push has something standing in it
            t._pTry = (t._pTry || 0) + 1; let alt = null; if (!t.gate.atStartup && t._pTry % 6 === 0) alt = Object.keys(PUSH_DIRS).find(d => Math.abs(angDiff((PUSH_DIRS[d] + 180) % 360, t.gate.pushHdg ?? 0)) < 60 && pushClear(t, d)); if (alt) { t.rampPushAt = null; startPush(t, alt); t.rampPush = !t.pushApproved; } else t.rampPushAt = S.t + 5; } } break;
      case 'veh':
        if (isUnit(t)) break; if (t.ops) { opsStep(t, dt); break; }
        if (t.tug && (!t.path || t.pi >= t.path.length - 1)) { t.phase = 'gone'; break; }      // back where it is wanted next
        if (!t.path || t.pi >= t.path.length - 1) {
          const opts = G.adj[t.node].map(ei => G.edges[ei]).filter(e => e.kind === 'road');
          if (opts.length) { const e = rnd(opts); const pts = edgePts(e, t.node); setPath(t, { pts: [t.pos.slice(), ...pts.slice(1)], names: pts.map(() => ''), end: edgeOther(e, t.node) }); t.node = edgeOther(e, t.node); }
        }
        taxiStep(t, dt);
        break;
    }
  } catch (e) {      // a fault with one never holds up the others behind it in the list; the speech log (Settings) shows it
    if (!t._err) { t._err = true; (S.errs || (S.errs = [])).push(`${t.cs} ${t.phase}: ${e.message}`); sttLog('(fault)', t.cs || '', [], [`${t.phase}: ${e.message} ${String(e.stack || '').split('\n').slice(1, 3).join(' ')}`]); if (typeof console !== 'undefined') console.error(e); }
  }
  S.targets = S.targets.filter(t => t.phase !== 'gone');
  if (S.coasted.length) S.coasted = S.coasted.filter(c => c.until > S.t);
}

// two miles out with no landing clearance: it asks (once an approach), with time left to answer before it has to go around
const ASK_NM = 2.2, askLand = (t, d) => `${RN} Tower, ${t.cs}, ${d < 1.6 * NM ? 'one' : 'two'} mile final, runway ${t.rwy}, ${anyOf('are we cleared to land', 'confirm cleared to land', 'verify cleared to land')}?`;
function stepFinal(t, dt) {
  const end = RWYEND[t.rwy];
  if (t.link) {
    // vice is flying it: carry it along its track between vice's reports, and watch for the landing clearance
    t.pos = V.add(t.pos, V.mul(dirOf(t.hdg), t.gs * KT * dt));
    const d = V.dist(t.pos, end.thr), al = (t.pos[0] - end.thr[0]) * end.dir[0] + (t.pos[1] - end.thr[1]) * end.dir[1];
    if (d > 3 * NM) t.clrAsked = false; else if (t.onTwr && !t.landClr && !t.gaSent && !t.clrAsked && d < ASK_NM * NM && al < 0) { t.clrAsked = true; radio(t.cs, askLand(t, d)); }
    if (!t.landClr && d < 0.6 * NM && al < 0 && !t.gaSent) {
      t.gaSent = true; if (t.onTwr) radio(t.cs, `${t.cs}, going around, no landing clearance.`);   // one never sent to the tower says so to approach, not here
      viceGoAround(t);
    } else if (al > 0.35 * NM && t.alt > 150) t.phase = 'goaround';   // still flying past the threshold: it went around in vice
    return;
  }
  if (t.apr && t.apr.id !== t.rwy) { if (apOn(t.rwy)) { const d = apPath(t.rwy).len - (apPath(t.apr.id).len - t.apr.d); t.apr = { id: t.rwy, d, off: V.sub(t.pos, apAt(apPath(t.rwy), d).pos) }; } else t.apr = null; }      // sent to the other runway
  if (t.fin && t.fin.id !== t.rwy) {      // sent to the parallel: the same way in, moved over
    const was = RWYEND[t.fin.id]; if (Math.abs(angDiff(was.hdg, end.hdg)) > 5) t.fin = null; else { const m = V.sub(end.thr, was.thr), f = { ...t.fin, id: t.rwy, P: t.fin.P.map(p => V.add(p, m)) }; f.off = V.sub(t.pos, apAt(f, f.d).pos); t.fin = f; } }
  const toThr = toGo(t);
  if (!t.onTwr && toThr < (t.callAt || 7 * NM)) { t.onTwr = true; radio(t.cs, `${callUp(t, 'Tower')}, ${t.em && t.em.n ? 'emergency aircraft, ' : ''}${Math.random() < 0.35 && !turningIn(t) ? Math.max(1, Math.round(toThr / NM)) + ' mile final, ' : ''}${apchSay(t, end.id)}.`); }
  if (toThr > 3 * NM) t.clrAsked = false; else if (t.onTwr && !t.landClr && !t.gaSent && !t.clrAsked && toThr < ASK_NM * NM && toThr > 0.9 * NM) { t.clrAsked = true; radio(t.cs, askLand(t, toThr)); }
  let target = spdTarget(t, toThr);
  // the one in front on this final: closing inside the separation (and a quarter mile), it comes back toward its approach speed early
  { let ahead = null, gap = 1e9; for (const o of S.targets) { if (o === t || o.role !== 'arr' || o.phase !== 'final' || (o.rwy !== t.rwy && !(t.apr && o.apr))) continue; const g = t.apr && o.apr ? apAhead(o, t) : toThr - toGo(o); if (g > 0 && g < gap) { gap = g; ahead = o; } }
    if (ahead && gap < (finalSep(ahead, t) + 0.25) * NM) target = Math.max(minKt(t), Math.min(target, ahead.gs - 10)); }
  t.gs += Math.max(-1.5 * dt, Math.min(1.5 * dt, target - t.gs));
  if (t.apr) {      // along the published track: its turns, and a bank and heading that go with them
    t.apr.d -= t.gs * KT * dt; if (t.apr.off) { const L = V.len(t.apr.off), n = L - 110 * dt; t.apr.off = n > 1 ? V.mul(t.apr.off, n / L) : null; }
    const q = apAt(apPath(t.rwy), Math.max(0, t.apr.d)); t.pos = t.apr.off ? V.add(q.pos, t.apr.off) : q.pos; const dh = angDiffTo(t.hdg, q.hdg); t.hdg = (t.hdg + Math.sign(dh) * Math.min(Math.abs(dh), 4 * dt) + 360) % 360;
    if (t.apr.d < 1500 && !t.apr.off) { t.apr = null; t.hdg = end.hdg; }
  } else if (t.fin) {      // the turns in, onto the final
    const f = t.fin; f.d -= t.gs * KT * dt; if (f.off) { const L = V.len(f.off), n = L - 110 * dt; f.off = n > 1 ? V.mul(f.off, n / L) : null; }
    const q = apAt(f, Math.max(0, f.d)); t.pos = f.off ? V.add(q.pos, f.off) : q.pos; const dh = angDiffTo(t.hdg, q.hdg); t.hdg = (t.hdg + Math.sign(dh) * Math.min(Math.abs(dh), 4 * dt) + 360) % 360;
    t.alt = Math.min(t.alt, finAlt(t)); if (f.d < f.done && !f.off) { t.fin = null; t.hdg = end.hdg; }
  } else t.pos = V.add(t.pos, V.mul(end.dir, t.gs * KT * dt));
  if (!t.apr && !t.fin) { const lf = [-end.dir[1], end.dir[0]], x = (t.pos[0] - end.thr[0]) * lf[0] + (t.pos[1] - end.thr[1]) * lf[1]; if (Math.abs(x) > 3) t.pos = V.add(t.pos, V.mul(lf, -Math.sign(x) * Math.min(Math.abs(x), 70 * dt))); }   // onto the centreline after a change of runway
  t.alt = Math.max(0, Math.min(t.alt, toThr * Math.tan(3 * Math.PI / 180) + 50));
  const along = (t.pos[0] - end.thr[0]) * end.dir[0] + (t.pos[1] - end.thr[1]) * end.dir[1];
  if (!t.landClr && toThr < 0.6 * NM && along < 0 && t.em && t.em.dec) { if (!t.em.cl) { t.em.cl = true; radio(t.cs, `${t.cs}, we have to land, emergency aircraft.`); } }
  else if (!t.landClr && toThr < 0.6 * NM && along < 0) {
    radio(t.cs, `${t.cs}, going around, no landing clearance.`);
    return goAround(t);
  }
  if (toThr < 0.3 * NM && along < 0) { const o = onRunwayAhead(t, end, toThr < 0.12 * NM ? 40 : 4); if (o) { radio(t.cs, `${t.cs}, going around, ${o.role === 'veh' ? 'vehicle' : 'traffic'} on the runway.`); return goAround(t); } }
  if (end.rwy.closed && toThr < 0.6 * NM && along < 0 && !t.closedWarned) { t.closedWarned = true; }
  if (along >= 0) { t.phase = 'rollout'; t.alt = 0; t.touch = t.pos.slice(); }
}
// something standing (or slower than kt) on the runway in front of it, where it would roll
function onRunwayAhead(t, end, kt) {
  return S.targets.find(o => { if (o === t || !onGround(o) || o.gs > kt || !inPoly(o.pos, end.rwy.poly)) return false; const al = (o.pos[0] - end.thr[0]) * end.dir[0] + (o.pos[1] - end.thr[1]) * end.dir[1]; return al > -200 && al < (t.heavy ? 7500 : 6500); });
}
function goAround(t) {
  if (t.em && t.em.id === 'fuel' && !t.em.dec) t.em.at = S.t + 12;      // minimum fuel, and sent round again: now it is an emergency
  t.touch = null; t.roll = null; t._brkSaid = false;
  t.phase = 'goaround'; t.landClr = false; t.apr = t.fin = null; t.pendTaxi = null;
  t.alt = Math.max(t.alt, 200);
}
// The landing roll, after 5,122 real Kennedy landings (14 days of ADS-B). Over the threshold at about 132 kt (heavies
// 139), touching down some 1,300 ft in; then 4.4 kt a second of braking above 80 kt, 3.6 down to 40 and about 2.8 below
// (the A380 and 747-8 about 3). They do not brake to a crawl: they roll at 50 to 55 kt to the exit they are going to
// use and slow for it. ROLL_EXITS is which exit they used, by runway, for narrow bodies (n) and heavies (h): the
// taxiway, how often, and how far from the threshold they were clear of the runway. They left by an angled exit at
// about 30 kt (heavies 26) and by a square one at about 17 (heavies 13); threshold to clear took 43 s (heavies 46 to 56).
const ROLL_EXITS = TRAFFIC.rolloutExits || {};
// an aircraft standing just off the runway on that exit: the next one behind it uses another
// the exit's line from the runway, and on along the taxiway it runs into for as long as that goes straight on
function exitLine(e, n, len) {
  const pts = edgePts(e, n).slice(); let L = 0; for (let k = 1; k < pts.length; k++) L += V.dist(pts[k - 1], pts[k]);
  let at = edgeOther(e, n), last = e;
  for (let g = 0; g < 5 && L < len; g++) {
    const h = V.norm(V.sub(pts[pts.length - 1], pts[pts.length - 2])), nx = G.adj[at].map(i => G.edges[i]).filter(x => x !== last && !x.rwy && !x.xr && x.kind === 'twy').map(x => { const q = edgePts(x, at), v = V.norm(V.sub(q[1], q[0])); return [v[0] * h[0] + v[1] * h[1], x]; }).filter(c => c[0] > 0.8).sort((x, y) => y[0] - x[0])[0]?.[1]; if (!nx) break;
    const q = edgePts(nx, at); for (let k = 1; k < q.length; k++) { L += V.dist(q[k - 1], q[k]); pts.push(q[k]); } at = edgeOther(nx, at); last = nx;
  }
  return pts;
}
const exitBusy = (t, c) => { const pts = exitLine(c.e, c.n, 650), a = pts[0]; let acc = 0; const P = [a]; for (let k = 1; k < pts.length && acc < 650; k++) { acc += V.dist(pts[k - 1], pts[k]); P.push(pts[k]); } const u = V.norm(V.sub(P[P.length - 1], a)); return S.targets.some(o => { if (o === t || o.role === 'veh' || !['exit', 'clear', 'taxi', 'holding'].includes(o.phase)) return false; const f = dirOf(o.hdg); return (o.gs < 6 || f[0] * u[0] + f[1] * u[1] < -0.2) && polyNear([o.pos], P, 130); }); };
// which way an exit goes. The line leaves the centreline in line with the runway and bends off: `out` is where it is heading 350 ft on
// (how square or angled the exit is), `start` how it leaves the centreline (the other way along the runway = not for this landing).
function exitWay(e, n, dir) {
  const pts = edgePts(e, n).slice(); let len = 0; for (let k = 1; k < pts.length; k++) len += V.dist(pts[k - 1], pts[k]);
  let at = edgeOther(e, n), last = e; for (let g = 0; g < 3 && len < 360; g++) { const h = V.norm(V.sub(pts[pts.length - 1], pts[pts.length - 2])), nx = G.adj[at].map(i => G.edges[i]).filter(x => x !== last && !x.rwy && !x.xr && x.kind === 'twy' && !x.closed).map(x => { const q = edgePts(x, at), v = V.norm(V.sub(q[1], q[0])); const z = V.norm(V.sub(q[q.length - 1], q[q.length - 2])); return [v[0] * h[0] + v[1] * h[1], x, z[0] * dir[0] + z[1] * dir[1]]; }).filter(c => c[0] > 0.6).sort((x, y) => (y[0] + 0.4 * y[2]) - (x[0] + 0.4 * x[2]))[0]?.[1]; if (!nx) break; const q = edgePts(nx, at); for (let k = 1; k < q.length; k++) { len += V.dist(q[k - 1], q[k]); pts.push(q[k]); } at = edgeOther(nx, at); last = nx; }
  let acc = 0, k = 1; for (; k < pts.length - 1 && acc + V.dist(pts[k - 1], pts[k]) < 350; k++) acc += V.dist(pts[k - 1], pts[k]);
  const o = V.norm(V.sub(pts[k], pts[k - 1])), b = V.norm(V.sub(pts[Math.min(1, pts.length - 1)], pts[0]));
  const st = b[0] * dir[0] + b[1] * dir[1], fw = o[0] * dir[0] + o[1] * dir[1]; return { dv: o, fwd: st < 0.5 ? Math.min(fw, 0.55) : fw, start: st };      // square off the centreline is no high speed exit, wherever it goes after
}
// The side of the runway it comes off on: the one its terminal or its ramp is on, unless the tower gave it a side.
function homeSide(t, end) {
  if (t.vacSide) return t.vacSide; const cg = isCargo(t.term), g = cg && (t.gateDest || (AP.gates || []).find(x => x.term === t.term)), h = g && G.nodes[g.node] ? G.nodes[g.node] : AP.cta;
  return end.dir[0] * (h[1] - end.thr[1]) - end.dir[1] * (h[0] - end.thr[0]) > 0 ? 'L' : 'R';
}
const exitSideOf = (w, dir) => (dir[0] * w.dv[1] - dir[1] * w.dv[0] > 0 ? 'L' : 'R');
// The next exit on its own side that nobody is standing in and that it can still slow down for
function nextExit(t, s) {
  const end = RWYEND[t.rwy], big = t.heavy || isSuper(t), side = homeSide(t, end); let best = null;
  for (const n of runwayNodes(end.id)) { const q = G.nodes[n], al = (q[0] - end.thr[0]) * end.dir[0] + (q[1] - end.thr[1]) * end.dir[1]; if (al < s + 300 || (best && al >= best.al)) continue;
    for (const ei of G.adj[n]) { const e = G.edges[ei]; if (e.rwy || e.kind !== 'twy' || !e.name || e.closed) continue; const w = exitWay(e, n, end.dir); if (w.start < -0.45 || w.fwd < -0.3 || exitSideOf(w, end.dir) !== side) continue;
      const kt = w.fwd > 0.6 ? (big ? 26 : 31) : (big ? 13 : 17); if (al - s - 170 < stopFt(t.gs, kt + 10, isSuper(t)) * 1.05 || exitBusy(t, { n, e })) continue; best = { n, e, al, kt }; } }
  return best;
}
function pickExit(t, s0) {
  const end = RWYEND[t.rwy], tab = ROLL_EXITS[t.rwy], big = t.heavy || isSuper(t), opts = [], side = homeSide(t, end);
  const alongOf = q => (q[0] - end.thr[0]) * end.dir[0] + (q[1] - end.thr[1]) * end.dir[1];
  if (tab) {
    const nodes = runwayNodes(end.id);
    for (const [name, w, at] of tab[big ? 'h' : 'n']) {
      let best = null;
      for (const n of nodes) {
        const q = G.nodes[n], al = alongOf(q); if (al < s0 + 1800) continue;
        for (const ei of G.adj[n]) {
          const e = G.edges[ei]; if (e.rwy || e.name !== name) continue;
          const w_ = exitWay(e, n, end.dir), dv = w_.dv, fwd = w_.fwd; if (w_.start < -0.45) continue;
          if (fwd < -0.45) continue;                                  // not back the way it came (DB off 13L is a turn of 113 degrees, and four in ten take it)
          const toTerm = V.norm(V.sub(AP.cta, q)), d = Math.abs(al - (at - 250));
          if (d > 1200 || exitSideOf(w_, end.dir) !== side) continue;
          const score = d - 500 * (dv[0] * toTerm[0] + dv[1] * toTerm[1]) - 200 * fwd;
          if (!best || score < best.score) best = { n, e, al, fwd, score };
        }
      }
      if (best) opts.push({ name, w, ...best });
    }
  }
  // A freighter leaves the runway towards its ramp: of the exits ahead, the one from which the way to the ramp crosses the
  // fewest runways, and among those the nearest to where aircraft of its size come off.
  if (isCargo(t.term)) {
    const push = new Set(t.gateDest && t.gateDest.push !== undefined ? [t.gateDest.push] : (AP.gates || []).filter(g => g.term === t.term && g.push !== undefined).map(g => g.push));      // its own stand: the cargo ramps lie on both sides of the field
    if (push.size) {
      const list = tab ? tab[big ? 'h' : 'n'] : null, want = list ? list.reduce((x, o) => x + o[1] * o[2], 0) / list.reduce((x, o) => x + o[1], 0) - 250 : s0 + 4500, cand = [];
      for (const n of runwayNodes(end.id)) {
        const q = G.nodes[n], al = alongOf(q); if (al < s0 + 1800) continue;
        for (const ei of G.adj[n]) {
          const e = G.edges[ei]; if (e.rwy || e.kind !== 'twy' || !e.name) continue;
          const w_ = exitWay(e, n, end.dir), dv = w_.dv, fwd = w_.fwd; if (w_.start < -0.45) continue;
          if (fwd < -0.31) continue;
          const way = dijkstra(edgeOther(e, n), m => push.has(m), okEdgeBase, twyCost, true); if (!way) continue;
          const cross = way.reduce((x, st) => x + (G.edges[st.ei].xr ? 1 : 0), 0);
          cand.push({ n, e, al, fwd, cross, score: Math.abs(al - want) - 200 * fwd + (exitBusy(t, { n, e }) ? 20000 : 0) });
        }
      }
      const least = Math.min(...cand.map(c => c.cross)), ok = cand.filter(c => c.cross === least).sort((x, y) => x.score - y.score);
      if (ok.length) { const c = ok[ok.length > 1 && ok[1].score - ok[0].score < 900 && Math.random() < 0.35 ? 1 : 0]; return { n: c.n, e: c.e, al: c.al, kt: c.fwd > 0.6 ? (big ? 26 : 31) : (big ? 13 : 17) }; }
    }
  }
  if (wxPerf().brake < 0.9 || (t.em && t.em.fast)) { const can = opts.filter(o => o.al - Math.max(s0, 1300) - 170 > 0.85 * stopFt(t.gs, (o.fwd > 0.6 ? 31 : 17) + 8, isSuper(t))); if (can.length) { opts.length = 0; opts.push(...can); } }      // slick, or fast: not the ones it could not slow for
  { const open = opts.filter(o => !exitBusy(t, o)); if (!open.length) return nextExit(t, s0) || { none: true }; opts.length = 0; opts.push(...open); }      // all of its usual ones taken: the next one along, on the same side
  let r = Math.random() * opts.reduce((x, o) => x + o.w, 0), c = opts[0];
  for (const o of opts) { r -= o.w; if (r <= 0) { c = o; break; } }
  return { n: c.n, e: c.e, al: c.al, kt: c.fwd > 0.6 ? (big ? 26 : 31) : (big ? 13 : 17) };
}
// A turn drawn as a curve: the corner at pts[k] is cut from r1 ft before it to r2 ft after it (less where the legs are short).
// names[i] is the name of the leg that ends at pts[i + 1]; the points put in take the name of the leg they replace.
function roundTurn(pts, names, k, r1, r2) {
  if (k < 1 || k >= pts.length - 1) return;
  const a = pts[k - 1], v = pts[k], l1 = V.dist(a, v); if (l1 < 5) return;
  let j = k + 1, acc = 0, out = null; r2 = Math.min(r2, 0.9 * (() => { let s = 0; for (let i = k; i + 1 < pts.length; i++) s += V.dist(pts[i], pts[i + 1]); return s; })());
  for (; j < pts.length; j++) { const L = V.dist(pts[j - 1], pts[j]); if (acc + L >= r2) { const f = (r2 - acc) / (L || 1); out = [pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * f, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * f]; break; } acc += L; }
  if (!out) return;
  const t1 = Math.min(r1, 0.9 * l1), u1 = V.norm(V.sub(v, a)), s0 = [v[0] - u1[0] * t1, v[1] - u1[1] * t1], u2 = V.norm(V.sub(out, v));
  if (u1[0] * u2[0] + u1[1] * u2[1] > 0.995) return;                     // no turn to speak of
  const n = 8, arc = []; for (let i = 0; i <= n; i++) { const f = i / n; arc.push([(1 - f) * (1 - f) * s0[0] + 2 * (1 - f) * f * v[0] + f * f * out[0], (1 - f) * (1 - f) * s0[1] + 2 * (1 - f) * f * v[1] + f * f * out[1]]); }
  const nmIn = names[k - 1], nmOut = names[Math.min(j - 1, names.length - 1)];
  pts.splice(k, j - k, ...arc); names.splice(k - 1, j - k, ...arc.map((q, i) => (i <= n / 2 ? nmIn : nmOut)));
}
// where another taxiway joins or crosses (not a service road, and not only the two legs of the same exit)
const twyMeets = (n, own) => G.adj[n].some(i => G.edges[i].kind === 'twy' && !G.edges[i].rwy && !G.edges[i].xr && G.edges[i].name && G.edges[i].name !== own);
// All of it is past the hold line while it still rolls: it says so then, and one that has been told its way already just keeps going
function offRunway(t) {
  if (t.role !== 'arr' || t.phase !== 'exit' || t.tow || !RWYEND[t.rwy] || t.pi >= t.path.length - 1) return; const w = RWYEND[t.rwy].rwy, c0 = w.ends[0], q = V.add(t.pos, V.mul(dirOf(t.hdg), -halfLen(t)));
  const off = p => Math.abs((p[0] - c0[0]) * -w.dir[1] + (p[1] - c0[1]) * w.dir[0]) - w.width / 2; if (off(q) < HOLD_LINE || off(t.pos) < HOLD_LINE + 20 || runwayAt(t.pos)) return;
  if (!t._offSaid) { t._offSaid = true; planGate(t); if (!t.pendTaxi) { if (t.onGnd) groundCheckIn(t); else radio(t.cs, `${t.cs}, clear of ${t.rwy}${t.exitName ? ' at ' + phon(t.exitName) : ''}.`); return; } }
  if (!t.pendTaxi || t.emChk === 'wait' || S.t < (t._pendAt || 0)) return; t._pendAt = S.t + 3; const was = t.exMid; t.phase = 'clear'; t.exMid = true; pendGo(t); if (t.phase !== 'taxi') { t.phase = 'exit'; t.exMid = was; }
}
// Off the runway with its taxi instructions already read back: away on them, and no call. Where the way it came off does not fit them word for word (it was told
// "left Foxtrot" and came off at Foxtrot Bravo), it goes on what does fit: without the exit's name, then from the first taxiway it can join. Only if none of it can be done does it say so, once.
function pendGo(t) {
  const p = t.pendTaxi, a = p.args, H = [], V_ = []; for (let k = 1; k < a.length; k++) { if ((a[k] === 'HS' || a[k] === 'X') && a[k + 1]) H.push(a[k], a[++k]); else V_.push(a[k]); }
  const kin = v => t.exitName && v !== t.exitName && v[0] === t.exitName[0] && G.edges.some(e => e.name === v && !e.rwy) && (t.exitName.startsWith(v) || v.startsWith(t.exitName));
  const tries = [V_, V_.filter(v => v !== t.exitName), V_.filter(v => v !== t.exitName && !kin(v))]; for (let k = 1; k <= V_.length; k++) tries.push(V_.slice(k));
  const seen = new Set(), pos = t.phase;
  for (const v of tries) { const key = v.join(); if (seen.has(key)) continue; seen.add(key); t.saidTurns = p.turns; const m = MUTE; MUTE = true; try { atcDo([t.cs, 'T', a[0], ...v, ...H].join(' ')); } finally { MUTE = m; } if (t.phase === 'taxi') { t.pendTaxi = null; t.onGnd = true; return; } }
  t.pendTaxi = null; t.onGnd = true; t._offSaid = true; t._pendBad = true; radio(t.cs, `${t.cs}, unable that route from ${t.exitName ? phon(t.exitName) : 'here'}, request taxi.`);
}
// The sharpest corner on a way, taken over 80 ft of it (a turn on the spot, not a curve), from this heading if one is given
function cornerOf(pts, hdg, upto) { const S_ = hdg === undefined ? [] : [[0, hdg]]; let acc = 0, w = 0; for (let i = 1; i < pts.length && acc < (upto || 1e9); i++) { const L = V.dist(pts[i - 1], pts[i]); if (L >= 3) { const h = hdgOf(V.sub(pts[i], pts[i - 1])); for (let j = S_.length - 1; j >= 0 && acc - S_[j][0] < 80; j--) w = Math.max(w, Math.abs(angDiff(S_[j][1], h))); S_.push([acc + L * 0.999, h]); } acc += L; } return w; }
// Which way off. An exit often splits (WW: left or right onto Bravo; FB: on, or round onto FA), and once in a curve there is no turning back. So each way the
// exit can go is tried, with the rest of the way in from there to its gate, or along the taxiways it has already been given, and the best of them is taken:
// the shortest, with the flow of the ring, and without a corner or a swing that no aircraft would make.
let XBAN = null, XUSED = null;
// which way a route is going 250 ft after it comes onto that taxiway, or null
function hdgOnto(route, nm) { const k = route.names.findIndex((x, i) => x === nm && (i === 0 || route.names[i - 1] !== nm)); if (k < 0) return null; let a = 0, j = k; while (j + 1 < route.pts.length && a < 250 && (route.names[j] || nm) === nm) { a += V.dist(route.pts[j], route.pts[j + 1]); j++; } return j > k ? hdgOf(V.sub(route.pts[j], route.pts[Math.max(k, j - 1)])) : null; }
function beginExit(t, c) {
  if (t.role !== 'arr' || t.link || !RWYEND[t.rwy]) return exitOne(t, c); planGate(t); if (!t.gateDest) return exitOne(t, c);
  const end = RWYEND[t.rwy], alOf = n => (G.nodes[n][0] - t.pos[0]) * end.dir[0] + (G.nodes[n][1] - t.pos[1]) * end.dir[1], big = t.heavy || isSuper(t), side = exitSideOf(exitWay(c.e, c.n, end.dir), end.dir), starts = [c];
  for (const n of runwayNodes(end.id)) { const d = alOf(n); if (d < 90 || d > alOf(c.n) + 700) continue; for (const ei of G.adj[n]) { const e = G.edges[ei]; if (e.rwy || e.kind !== 'twy' || e.name !== c.e.name || e.closed || e === c.e) continue; const w = exitWay(e, n, end.dir); if (w.start < 0.2 || w.fwd < -0.3 || exitSideOf(w, end.dir) !== side || t.gs > (w.fwd > 0.6 ? (big ? 26 : 31) : (big ? 13 : 17)) + 12) continue; starts.push({ ...c, n, e, al: undefined }); } }
  const Q = starts.map(q => ({ c: q, ban: new Set() })), seen = new Set(), P = t.pendTaxi, copy = () => Object.assign(Object.create(Object.getPrototypeOf(t)), t); let best = null, runs = 0;
  while (Q.length && runs < 16) {
    const { c: q, ban } = Q.shift(), key = q.n + ':' + q.e.i + ':' + [...ban].sort().join(); if (seen.has(key)) continue; seen.add(key); runs++;
    const x = copy(); XBAN = ban; XUSED = []; let used; try { exitOne(x, q); } catch (e) { continue; } finally { used = XUSED || []; XBAN = XUSED = null; }
    for (const [ei, n] of used) if (!ban.has(ei) && G.adj[n].filter(i => i !== ei && G.edges[i].kind === 'twy' && !G.edges[i].rwy && !G.edges[i].closed).length > 1 && ban.size < 3) Q.push({ c: q, ban: new Set([...ban, ei]) });
    const pp = x.path, m = pp.length; if (m < 2) continue; let sc = 0; for (let k = 1; k < m; k++) sc += V.dist(pp[k - 1], pp[k]);
    const y = copy(); Object.assign(y, { pos: pp[m - 1].slice(), hdg: hdgOf(V.sub(pp[m - 1], pp[m - 2])), phase: 'clear', exMid: true, exitName: x.exitName, node: x.node, path: null, pi: 0, saidTurns: P ? P.turns : null, saidAt: S.t, rampIs: false });
    let route = null; try { let sp = { kind: 'gate', gate: t.gateDest, via: [], holds: [], cross: [] }; if (P) { const d = /^(RAMP|GATE)$/.test(P.args[0] || '') ? sp : parseTaxiDest(y, P.args[0] || ''), k = parseTaxiTokens(P.args.slice(1)); if (!d.err && !k.err) sp = { ...d, ...k }; } route = holdOnWay(y, sp, buildTaxi(y, sp)); } catch (e) { route = null; }
    if (!route || route.err || !route.pts) sc += 1e6; else { const R = route.pts, all = [...pp, ...R.filter(q => V.dist(q, pp[m - 1]) > 2)]; for (let k = 1; k < R.length; k++) sc += V.dist(R[k - 1], R[k]);
      const cn = cornerOf(all, t.hdg, 2500), sw = swingOf(all.slice(0, 160)).deg; sc += Math.max(0, cn - 95) * 60 + (cn > 150 ? 15000 : 0) + Math.max(0, sw - 75) * 25 + (P ? 0 : 0.5 * againstRing(route));
      // the side you said, seen from an aircraft coming square off the runway: "right on Bravo" is the right hand curve
      if (P && P.turns) { const sq = (end.hdg + (side === 'L' ? -90 : 90) + 360) % 360; for (const nm of Object.keys(P.turns)) { if (nm === q.e.name) continue; const w = hdgOnto(route, nm); if (w === null) continue; const d = angDiff(sq, w); if (nm === (P.args.slice(1).find(v => v !== q.e.name)) ? Math.abs(d) > 30 && (d > 0) !== (P.turns[nm] === 'R') : !turnTaken(y, route, nm, P.turns[nm])) sc += 60000; } } }
    if (q !== c) sc += 150; if (!best || sc < best.sc - 1) best = { sc, q, ban };
  }
  if (!best) return exitOne(t, c); XBAN = best.ban; try { exitOne(t, best.q); } finally { XBAN = null; }
}
function exitOne(t, c) {   // c: { n, e } the runway node and the taxiway edge it leaves by
  const end = RWYEND[t.rwy];
  // roll to the exit node, then off the runway until clear of all runways
  const pts = [t.pos.slice(), G.nodes[c.n]];
  let node = c.n, e = c.e, names = ['RWY ' + rwyIdsOf(end.rwy)];
  for (let guard = 0; guard < 6; guard++) {
    const ep = edgePts(e, node); if (XUSED && guard) XUSED.push([e.i, node]);
    for (let k = 1; k < ep.length; k++) { pts.push(ep[k]); names.push(e.name); }
    node = edgeOther(e, node);
    if (!runwayAt(G.nodes[node]) && V.dist(G.nodes[node], c.n === node ? pts[0] : G.nodes[c.n]) > 110) break;
    const h_ = V.norm(V.sub(pts[pts.length - 1], pts[pts.length - 2])), nx = G.adj[node].map(i => G.edges[i]).filter(x => x !== e && !x.rwy && !(XBAN && XBAN.has(x.i))).map(x => { const q = edgePts(x, node), v = V.norm(V.sub(q[1], q[0])); return [v[0] * h_[0] + v[1] * h_[1] - (x.xr ? 3 : 0) + (x.name === c.e.name ? 0.3 : 0), x]; }).sort((x, y) => y[0] - x[0]).map(x => x[1]);      // straight on, never back over the runway
    if (!nx.length) break; e = nx[0];
  }
  // the whole aircraft past the hold line before it stops, where the taxiway is long enough: on along it, short of its next junction
  { const c0 = end.rwy.ends[0], sq = [-end.rwy.dir[1], end.rwy.dir[0]], off = p => Math.abs((p[0] - c0[0]) * sq[0] + (p[1] - c0[1]) * sq[1]) - end.rwy.width / 2, need = HOLD_LINE + halfLen(t);
    t.exMid = false; t._offSaid = false;
    // On to just short of the next taxiway, so that the one landing behind has the exit: a service road over it is no junction. Not into the hold line of another runway.
    const other = p => AP.runways.some(R => { if (R.name === end.rwy.name) return false; const [e0, e1] = R.ends, u = V.norm(V.sub(e1, e0)), w = V.sub(p, e0), al = w[0] * u[0] + w[1] * u[1]; return al > -200 && al < V.dist(e0, e1) + 200 && Math.abs(w[0] * u[1] - w[1] * u[0]) - R.width / 2 < HOLD_LINE + halfLen(t) + 15; });
    // the taxiway from here as far as the next one that meets it, and back from there by its own nose and 125 ft for the wings of a heavy going by
    { const X = [pts[pts.length - 1]], N = []; let at = node, le = e, L = 0, stop = false; for (let g = 0; g < 12 && !stop && !twyMeets(at, c.e.name) && L < 5000; g++) {
        const h = V.norm(V.sub(X[X.length - 1], X.length > 1 ? X[X.length - 2] : pts[pts.length - 2])), nx = G.adj[at].map(i => G.edges[i]).filter(x => x !== le && !x.rwy && !x.xr && !(XBAN && XBAN.has(x.i)) && x.kind === 'twy' && x.name === c.e.name && !x.closed && off(G.nodes[edgeOther(x, at)]) > off(G.nodes[at]) + 20).map(x => { const q = edgePts(x, at), v = V.norm(V.sub(q[1], q[0])); return [v[0] * h[0] + v[1] * h[1], x]; }).sort((a, b) => b[0] - a[0])[0]; if (!nx) break;
        if (XUSED) XUSED.push([nx[1].i, at]);
        const q = edgePts(nx[1], at); for (let k = 1; k < q.length; k++) { if (other(q[k])) { stop = true; break; } X.push(q[k]); N.push([nx[1].name, at]); L += V.dist(X[X.length - 2], q[k]); } le = nx[1]; at = edgeOther(nx[1], at); }
      let go = L - (stop ? 30 : halfLen(t) + 125); if (go > 40) { const P = []; let k = 1, last = node; for (; k < X.length && go > 0; k++) { const d = V.dist(X[k - 1], X[k]), f = Math.min(1, go / (d || 1)); P.push([V.add(X[k - 1], V.mul(V.sub(X[k], X[k - 1]), f)), N[k - 1][0]]); last = N[k - 1][1]; go -= d; }
        if (off(P[P.length - 1][0]) >= need) { for (const [q, nm] of P) { pts.push(q); names.push(nm); } node = last; t.exMid = true; } } }
    for (let guard = 0; guard < 3 && !t.exMid && off(pts[pts.length - 1]) < need; guard++) {
      const nx = G.adj[node].map(i => G.edges[i]).filter(x => x !== e && !x.rwy && !(XBAN && XBAN.has(x.i)) && x.name === c.e.name && off(G.nodes[edgeOther(x, node)]) > off(G.nodes[node]) + 20)[0]; if (!nx) break;
      if (XUSED) XUSED.push([nx.i, node]);
      const q = edgePts(nx, node), far = edgeOther(nx, node), last = !G.adj[far].some(i => G.edges[i] !== nx && G.edges[i].name === c.e.name) || twyMeets(far, c.e.name); // its nose clear of a heavy's wing on the taxiway ahead (125 ft from the centreline) if the tail is past the hold line there, closer in if it is not
      let gap = 125; if (last) { let l = Math.max(0, nx.len - halfLen(t) - 125), a = q[0], at = q[0]; for (let k = 1; k < q.length; k++) { const L = V.dist(a, q[k]); if (l <= L) { at = V.add(a, V.mul(V.sub(q[k], a), l / (L || 1))); break; } l -= L; a = at = q[k]; } gap = Math.max(70, 125 - 1.1 * Math.max(0, need - off(at))); }
      let room = nx.len - (last ? halfLen(t) + gap : 0), done = false;
      for (let k = 1; k < q.length && room > 0; k++) {
        const L = V.dist(q[k - 1], q[k]); let u = Math.min(1, room / (L || 1)); const oa = off(q[k - 1]), ob = off(q[k]); if (ob > need && ob > oa) u = Math.min(u, Math.max(0, (need - oa) / (ob - oa)));
        if (u < 1) { if (u * L > 15) { pts.push([q[k - 1][0] + (q[k][0] - q[k - 1][0]) * u, q[k - 1][1] + (q[k][1] - q[k - 1][1]) * u]); names.push(nx.name); t.exMid = true; } done = true; break; }
        pts.push(q[k]); names.push(nx.name); room -= L;
      }
      if (done || (last && room <= 0)) { t.exMid = V.dist(pts[pts.length - 1], G.nodes[node]) > 1; break; }
      node = far; e = nx;
    } }
  // Still over the runway there: a pilot does not stop with the tail out (AIM 4-3-20), it rolls on past the junction, the way it will go
  // to its ramp, until all of it is past the hold line.
  { const c0 = end.rwy.ends[0], sq = [-end.rwy.dir[1], end.rwy.dir[0]], hl = halfLen(t), off = p => Math.abs((p[0] - c0[0]) * sq[0] + (p[1] - c0[1]) * sq[1]) - end.rwy.width / 2;
    const tail = P => { let l = hl, a = P[P.length - 1]; for (let k = P.length - 2; k >= 0; k--) { const L = V.dist(a, P[k]); if (L >= l) return off(V.add(a, V.mul(V.sub(P[k], a), l / (L || 1)))); l -= L; a = P[k]; } return off(a); };
    if (tail(pts) < 120) {
      const push = new Set((AP.gates || []).filter(g => g.term === t.term && !g.hangar).map(g => g.push));
      let at = node; if (t.exMid) { // stopped part way along: first on to the end of that piece
        const here = pts[pts.length - 1], cand = G.adj[node].map(i => G.edges[i]).filter(x => !x.rwy && x.kind === 'twy').map(x => { const q = edgePts(x, node); let b = 1e9, bi = 0; for (let k = 1; k < q.length; k++) { const d = segGap(q[k - 1], q[k], here, here); if (d < b) { b = d; bi = k; } } return [b, x, bi]; }).sort((x, y) => x[0] - y[0])[0];
        if (cand && cand[0] < 3) { const q = edgePts(cand[1], node); for (let k = cand[2]; k < q.length; k++) { pts.push(q[k]); names.push(cand[1].name); } at = edgeOther(cand[1], node); t.exMid = false; } }      // it stands at the junction now, free to turn either way
      const back = pts.length > 1 ? V.norm(V.sub(pts[pts.length - 2], pts[pts.length - 1])) : [0, 0], bl = new Set(G.adj[at].filter(i => { const q = edgePts(G.edges[i], at), v = V.norm(V.sub(q[1], q[0])); return v[0] * back[0] + v[1] * back[1] > 0.5; }));
      const way = push.size && dijkstra(at, n => push.has(n), x => okEdge(x) && !x.xr && !bl.has(x.i) && !(XBAN && XBAN.has(x.i)), twyCost, true); let done = tail(pts) >= HOLD_LINE;
      if (way) for (const l of way) { if (done) break; const x = G.edges[l.ei], q = edgePts(x, l.from); if (x.kind !== 'twy') break; if (XUSED) XUSED.push([x.i, l.from]);
        for (let k = 1; k < q.length && !done; k++) { const a = q[k - 1], L = V.dist(a, q[k]), n = Math.max(1, Math.ceil(L / 15)); for (let j = 1; j <= n; j++) { const p = V.add(a, V.mul(V.sub(q[k], a), j / n)); if (tail([...pts, p]) >= HOLD_LINE) { pts.push(p); names.push(x.name); done = true; t.exMid = !(k === q.length - 1 && j === n); break; } } if (!done) { pts.push(q[k]); names.push(x.name); } }
        if (!done || !t.exMid) at = edgeOther(x, l.from); }
      node = at;
    } }
  roundTurn(pts, names, 1, 170, 150);    // off the centreline on a curve, not a snap at the exit
  t.phase = 'exit'; t.exitName = c.e.name; t.node = node;
  setPath(t, { pts, names, end: node });
  t.rwyEntries = []; // vacating is always allowed
}
// how far it takes to slow from one speed to another on the roll, at the braking stepRollout uses
const stopFt = (v, to, sup) => { let d = 0; for (const [lo, a] of sup ? [[80, 3.0], [40, 3.1], [0, 2.5]] : [[80, 4.4], [40, 3.6], [0, 2.8]]) { const b = Math.max(lo, to); if (v > b) { d += ((v * KT) ** 2 - (b * KT) ** 2) / (2 * a * KT); v = b; } } return d / wxPerf().brake; };
function stepRollout(t, dt) {
  const end = RWYEND[t.rwy], sup = isSuper(t);
  if (t.emChk === 'wait' && t.gs < 90 && t.touch !== undefined && !t.link) {      // a serious one stops where it is, with a way off still ahead of it
    if (!t.gs) return; t.gs = Math.max(0, t.gs - 3.6 * wxPerf().brake * dt); t.alt = 0; t.pos = V.add(t.pos, V.mul(end.dir, t.gs * KT * dt));
    if (!t.gs) { t.emStopped = true; t.roll = null; const g = FIRE.G.some(x => x.ac === t && !x.solo && x.phase !== 'home'); radio(t.cs, `${t.cs}, we're stopping on the runway${g ? ', holding here for the trucks' : ''}.`); idsMsg(3, `${t.cs} STOPPED ON RWY ${t.rwy}`); if (!g) { t.emChk = 'ok'; emFree(t); } } return; }
  if (t.emGo && t.gs < (t.emTow ? 8 : 14)) t.gs = Math.min(t.emTow ? 8 : 14, t.gs + 1.2 * dt);
  const s = (t.pos[0] - end.thr[0]) * end.dir[0] + (t.pos[1] - end.thr[1]) * end.dir[1];
  if (!t.roll) t.roll = pickExit(t, s);
  else if (t.roll.n !== undefined && !t.exitSaid && !t.exitAsked && S.t >= (t._exAt || 0) && t.roll.al - s > 1500) { t._exAt = S.t + 1; if (exitBusy(t, t.roll)) { const r = pickExit(t, s); if (r.n !== undefined && !exitBusy(t, r)) t.roll = r; } }
  else if (t.roll.n !== undefined && S.t >= (t._exAt || 0) && t.roll.al - s > 450) { t._exAt = S.t + 0.5; if (exitBusy(t, t.roll)) t.roll = nextExit(t, s) || { none: true }; }      // someone standing in it: the next one on the same side
  const R = t.roll, wf = wxPerf().brake;
  if (R.kt && !R.wet) { R.wet = 1; R.kt *= Math.sqrt(wxPerf().taxi); }      // and off it more gently when it is slick
  let want = 20;
  if (R.n !== undefined) {
    const d = R.al - s - 150;                                         // it begins its turn off about here
    if (d < -130) t.roll = { none: true };      // past it: the next one, never back along the runway
    else if (d <= 0) {
      if (t.gs <= R.kt + 12) { t.exitKt = R.kt; return beginExit(t, R); }
      t.roll = { none: true };                                        // too fast for that one: the next it can make
    } else want = Math.max(R.kt, Math.min(sup ? 45 : t.heavy ? 50 : 55, Math.sqrt((R.kt * KT) ** 2 + 2 * 3.7 * wf * d) / KT));
  }
  if (s < 1300 && t.gs > 100) { t.gs -= 1.2 * dt; t.alt = Math.max(0, 40 * (1 - s / 1300)); }   // the flare, down to the touchdown
  else {
    t.alt = 0;
    const brake = wf * (sup ? (t.gs > 80 ? 3.0 : t.gs > 40 ? 3.1 : 2.5) : (t.gs > 80 ? 4.4 : t.gs > 40 ? 3.6 : 2.8));
    // an early exit it means to make: on the brakes as hard as that takes, up to about 5.6 kt a second
    let b = brake; if (!sup && R.n !== undefined && t.gs > R.kt + 10) { const v = t.gs * KT, u = (R.kt + 8) * KT, need = (v * v - u * u) / (2 * Math.max(60, R.al - s - 170)) / KT; if (need > b) b = Math.min(5.6 * wf, need); }
    if (t.gs > want) t.gs = Math.max(want, t.gs - b * dt);
  }
  t.pos = V.add(t.pos, V.mul(end.dir, t.gs * KT * dt));
  if (t.roll.none && t.gs <= 45) {
    // no exit of its own (a runway with no landing data, or it could not make the one it meant to): the first one ahead
    const cand = [], cg = isCargo(t.term) && (t.gateDest || (AP.gates || []).find(g => g.term === t.term)), home = cg ? G.nodes[cg.node] : AP.cta;
    for (let n = 0; n < G.nodes.length; n++) {
      if (!nodeOnRunway(n, end.id)) continue;
      const q = G.nodes[n];
      const along = (q[0] - t.pos[0]) * end.dir[0] + (q[1] - t.pos[1]) * end.dir[1];
      if (along < 250 || along > 2500) continue;
      const exits = G.adj[n].map(ei => G.edges[ei]).filter(e => !e.rwy);
      for (const e of exits) {
        const w_ = exitWay(e, n, end.dir), dv = w_.dv, fwd = w_.fwd; if (w_.start < -0.45) continue;
        if (t.vacSide && (end.dir[0] * dv[1] - end.dir[1] * dv[0] > 0 ? 'L' : 'R') !== t.vacSide) continue;
        if (fwd < -0.3) continue; // no sharp reversing turns
        const toTerm = V.norm(V.sub(home, q)); // toward the terminal area, or a freighter's own ramp
        cand.push({ n, e, along, score: (exitBusy(t, { n, e }) ? 25000 : 0) + (exitSideOf(w_, end.dir) !== homeSide(t, end) ? 20000 : 0) + along - (cg ? 1500 : 600) * (dv[0] * toTerm[0] + dv[1] * toTerm[1]) - 300 * fwd });
      }
    }
    // never off on the far side from its terminal while there is still a way off on the near one, even with someone standing in it
    { const hm = homeSide(t, end), on = c => exitSideOf(exitWay(c.e, c.n, end.dir), end.dir) === hm; if (cand.some(on)) cand.splice(0, cand.length, ...cand.filter(on));
      else if (cand.length && runwayNodes(end.id).some(n => (G.nodes[n][0] - t.pos[0]) * end.dir[0] + (G.nodes[n][1] - t.pos[1]) * end.dir[1] > 250 && G.adj[n].some(ei => { const e = G.edges[ei]; if (e.rwy || e.kind !== 'twy' || !e.name || e.closed) return false; const w = exitWay(e, n, end.dir); return w.start >= -0.45 && w.fwd >= -0.3 && exitSideOf(w, end.dir) === hm; }))) cand.length = 0; }
    if (cand.length) { cand.sort((a, b) => a.score - b.score); if (!(cand[0].score > 3000 && s < end.rwy.len - 2500)) { t.exitKt = 0; beginExit(t, cand[0]); } }
    else if (t.gs <= 20) { t.phase = 'exit'; t.path = null; }
  }
}
// ---- flying, off the runway
// steer to a heading at three degrees a second; turn 'L' or 'R' forces the way round until nearly there
function steer(t, hdg, dt, turn) {
  let d = angDiff(t.hdg, hdg); if (turn && Math.abs(d) > 25) { if (turn === 'L' && d > 0) d -= 360; if (turn === 'R' && d < 0) d += 360; }
  t.hdg = (t.hdg + Math.max(-3 * dt, Math.min(3 * dt, d)) + 720) % 360; return Math.abs(d);
}
const hdgTo = (a, b) => (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI + 360) % 360;
// The departure procedure as published and as vice flies it (departures.json). A route is a list of fixes, or a place on a radial:
// [fix, magnetic radial, miles, the station's variation]. Headings in the files are magnetic.
const PFIX = Object.fromEntries(Object.entries(PROC.fixes || {}).map(([k, v]) => [k, geoFt(v[0], v[1])])), trueHdg = h => (h - MAGVAR + 360) % 360, ALT0 = PROC.firstAltitude || 5000, TURN_AT = PROC.turnAt || 400;
const radial = (nav, magDeg, nm, varW) => { const r = (magDeg - varW) * Math.PI / 180; return [PFIX[nav][0] + Math.sin(r) * nm * NM, PFIX[nav][1] + Math.cos(r) * nm * NM]; };
const routePts = r => r.map(f => (Array.isArray(f) ? radial(...f) : PFIX[f]));
// the initial climbs that have a name: flown when the climb is assigned, or by a flight with no SID (noSid)
const CLIMBS = PROC.climbs || {}, CLIMB_LIST = Object.keys(CLIMBS).join(' | '), PNAME = PROC.procedure || '';
function climbPlan(t, c) {
  const k = CLIMBS[c]; if (!k) return null; const o = { at: k.turnAt || TURN_AT, turn: k.turn || '', climb: c };
  if (k.route) Object.assign(o, { fixes: routePts(k.route), k: 0 }); else o.hdg = trueHdg(k.heading); if (k.altitude) o.top = k.altitude;
  if (k.thenHeading !== undefined) Object.assign(o, { then: trueHdg(k.thenHeading), thenTurn: k.thenTurn || '' }); return o;
}
// Where the turn begins: feet above the field, tenth, middle and ninetieth percent of real departures off that runway (departures.json, turns)
const turnFt = t => { const q = (PROC.turns || {})[t.rwy]; if (!q) return TURN_AT; const u = t._tf === undefined ? (t._tf = Math.random()) : t._tf; return u < 0.5 ? q[0] + (q[1] - q[0]) * u * 2 : q[1] + (q[2] - q[1]) * (u - 0.5) * 2; };
const HDG_CMD = /^(?:([HLR])(\d{3})|FRH)$/;
// "turn right heading 100", "fly runway heading", with the takeoff clearance or once it is up: flown in place of the procedure's own turn until departure has it
function headingCmd(t, cmd, rb) {
  const m = HDG_CMD.exec(cmd), up = ['climb', 'goaround'].includes(t.phase); let h = m[2] ? +m[2] : null, d = m[1] === 'H' || !m[1] ? '' : m[1];
  if (!(up || (t.role === 'dep' && ['holding', 'lineup', 'lined', 'takeoff'].includes(t.phase)) || (t.role === 'dep' && t.phase === 'taxi' && !t.tow))) return 'NOT DEPARTING';
  if (h !== null && (h < 1 || h > 360)) return 'HEADING 001 TO 360'; const e = RWYEND[t.rwy]; if (h === null) { if (!e) return 'NO RUNWAY'; h = Math.round((e.hdg + MAGVAR + 360) % 360) || 360; }
  t.twrHdg = { h, turn: d }; t.vec = null; t.onCourse = null; t.dp = null;
  if (t.phase === 'goaround') { const g = t.ga || (t.ga = { leg: 'out', side: 0, t0: 0 }); g.hdg = trueHdg(h); const q = angDiff(e.hdg, g.hdg); g.side = Math.abs(q) > 12 ? (q < 0 ? 1 : -1) : (/L$/.test(t.rwy) ? 1 : -1); g.leg = 'hdg'; g.t0 = S.t; }
  if (t.link && NATIVE) NATIVE.vice.command(t.cs, m[2] ? m[0] : 'H' + String(h).padStart(3, '0')).then(q => { if (!q || !q.ok) { LINK.note = `vice did not take the heading for ${t.cs}: ${q && q.error || 'no answer'}`; showLink(); } });
  rb(`${m[2] ? (d === 'L' ? 'Left heading ' : d === 'R' ? 'Right heading ' : 'Heading ') + m[2] : 'Runway heading'}, ${t.cs}.`); return '';
}
function depPlanFor(t) {
  if (t.twrHdg) return { at: t.phase === 'climb' ? TURN_AT : turnFt(t), hdg: trueHdg(t.twrHdg.h), turn: t.twrHdg.turn };
  const end = RWYEND[t.rwy]; let g = null;
  if (t.climb && CLIMBS[t.climb] && CLIMBS[t.climb].runways.includes(t.rwy)) return climbPlan(t, t.climb);
  for (const [pat, code] of FIX_RULES) { if (code !== t.fix) continue; g = depProc(t.rwy, pat.replace(/#$/, '')); if (g) break; }
  // no SID at all: the named climb for its group of exits, where the runway has them
  { const u = (!g || !g.sid) && (PROC.noSid || []).find(u => u.runways.includes(t.rwy)); if (u) { const ex = (FIX_RULES.find(r => r[1] === t.fix) || [''])[0].replace(/#$/, ''); return climbPlan(t, (u.groups || {})[(DEP.cats || {})[ex]] || u.other); } }
  if (!g) g = (depSet(t.rwy) || [])[0] || null;
  { const sid = (g && g.sid) || '', u = (PROC.sidRoutes || []).find(u => u.runways.includes(t.rwy) && u.sids.some(x => sid.startsWith(x)) && (!u.transition || sid.includes(u.transition))); if (u) return { at: u.turnAt || TURN_AT, fixes: routePts(u.route), turn: u.turn || '', k: 0 }; }
  const m = g && /^([LR])?(\d{3})$/.exec(g.hdg || '');
  return m ? { at: turnFt(t), hdg: trueHdg(+m[2]), turn: m[1] || '' } : { at: TURN_AT, hdg: end ? end.hdg : t.hdg, turn: '' };
}
// The departure controller's part, played once the tower has sent the aircraft over: after the initial climb and clear of other
// traffic, direct the first fix or on course, climbing (onCourse.altitude). Exits held low (onCourse.low) stay there until past a
// place. Until then the procedure's altitude stands. The far fixes lie past the scope, so only their direction matters here.
const EXIT_LL = PROC.exits || {}, ONC = Object.assign({ miles: 4, above: 3000, altitude: { other: 11000 } }, PROC.onCourse), ONC_FROM = PFIX[ONC.from] || [0, 0];
// Exits that departure takes round the field on headings rather than direct (vectors): the legs for the runway, then those for the exit
// or the runway, each begun when its "when" is met. east, north, south: miles from the field [m, spread]; orOut: or this far from it;
// flown: miles on the leg before (3.2 to 4.6, plus this); settled: within this many degrees of its heading.
const VECT = PROC.vectors || { exits: [], start: [], finish: [] };
function legMet(t, p, v, w) {
  const x = t.pos[0] / NM, y = t.pos[1] / NM;
  if (w.above !== undefined && !(t.alt > w.above)) return false;
  if (w.climbTurned !== undefined && !(p.fixes ? p.k >= 1 || (p.turned && y < w.climbTurned) : p.turned)) return false;
  if (w.east && !(x > w.east[0] + v.e * w.east[1] || (w.orOut !== undefined && V.len(t.pos) > w.orOut * NM))) return false;
  if (w.north && !(y > w.north[0] + v.e * w.north[1])) return false; if (w.south && !(y < w.south[0] + v.e * w.south[1])) return false;
  if (w.flown !== undefined && !(V.dist(t.pos, v.at) > (v.d + w.flown) * NM)) return false;
  return w.settled === undefined || Math.abs(angDiff(t.hdg, v.hdg)) < w.settled;
}
function flyVectors(t, p, ex) {
  const v = t.vec || (t.vec = { leg: 0, j: (Math.random() - 0.5) * 8, d: 3.2 + Math.random() * 1.4, e: Math.random() - 0.5 });
  if (!v.legs) { const a = VECT.start.find(q => q.runways.includes(t.rwy)), b = VECT.finish.find(q => (q.exits ? q.exits.includes(ex) : q.runways.includes(t.rwy))); v.legs = [...(a ? a.legs : []), ...(a && b ? b.legs : [])]; }
  const L = v.legs[v.leg]; if (!L || !legMet(t, p, v, L.when)) return; v.leg++;
  if (L.onCourse) { t.onCourse = EXIT_LL[ex] ? geoFt(EXIT_LL[ex][0], EXIT_LL[ex][1]) : null; return; }
  v.hdg = (L.heading + v.j * (L.spread || 0) - MAGVAR + 720) % 360; v.turn = L.turn || ''; v.at = t.pos.slice();
}
function depControl(t, p) {
  if (!t.onDep || t.link) return;
  if (t.depIn === undefined) t.depIn = S.t + 8 + Math.random() * 14;                  // checks in, radar contact
  if (S.t < t.depIn) return;
  const ex = (FIX_RULES.find(r => r[1] === t.fix) || [''])[0].replace(/#$/, ''), gate = (DEP.cats || {})[ex], low = ONC.low && ONC.low.exits.includes(ex) ? ONC.low : null, A = ONC.altitude;
  const past = low && low.runways.includes(t.rwy) ? V.dist(t.pos, PFIX[low.untilMilesFrom[0]]) > low.untilMilesFrom[1] * NM : true;
  t.depTop = past ? ((A.groups || {})[gate] || (t.heavy && A.heavy) || A.other) : low.altitude;
  if (VECT.exits.includes(ex)) { flyVectors(t, p, ex); return; }
  const flown = p.fixes ? p.k >= Math.min(2, p.fixes.length - 1) : p.turned && V.dist(t.pos, ONC_FROM) > ONC.miles * NM;
  if (!t.onCourse && flown && t.alt > ONC.above && EXIT_LL[ex]) t.onCourse = geoFt(EXIT_LL[ex][0], EXIT_LL[ex][1]);
}
function stepClimb(t, dt) {
  const p = t.dp || (t.dp = depPlanFor(t)); depControl(t, p);
  // levelled under or over other departures within three miles until there is a thousand feet or the three miles
  const top = t.em && t.em.top ? Math.max(t.em.top, t.alt) : Math.max(p.top || ALT0, t.depTop || 0), shut = t.alt > 4500 && S.targets.some(o => o !== t && o.phase === 'climb' && V.dist(o.pos, t.pos) < 3 * NM && o.alt >= t.alt && o.alt - t.alt < 1200);
  if (!shut) t.alt = Math.min(t.alt + (t.heavy ? 30 : 36) * dt, top);
  t.gs = Math.min(t.gs + 3 * dt, p.fixes && p.k === 0 ? 210 : 250);                 // 210 kt to SKORR, 250 below 10,000
  if (t.onCourse) steer(t, hdgTo(t.pos, t.onCourse), dt);
  else if (t.vec && t.vec.leg > 0) { if (steer(t, t.vec.hdg, dt, t.vec.turn) < 20) t.vec.turn = ''; }
  else if (t.alt > p.at) {
    if (p.fixes) { if (p.k < p.fixes.length) { steer(t, hdgTo(t.pos, p.fixes[p.k]), dt, p.k === 0 && !p.turned ? p.turn : ''); if (Math.abs(angDiff(t.hdg, hdgTo(t.pos, p.fixes[p.k]))) < 20) p.turned = true; if (V.dist(t.pos, p.fixes[p.k]) < 0.5 * NM) p.k++; } else if (p.then !== undefined) steer(t, p.then, dt, p.thenDone ? '' : p.thenTurn) < 20 && (p.thenDone = true); }
    else if (steer(t, p.hdg, dt, p.turned ? '' : p.turn) < 20) p.turned = true;
  }
  t.pos = V.add(t.pos, V.mul(dirOf(t.hdg), t.gs * KT * dt));
  if (V.len(t.pos) > AIR_NM * NM) t.phase = 'gone';
}
// A go-around, as vice flies it: over the far end of the runway, then the runway's go-around heading, climbing to 3,000. Vice
// leaves the rest to the approach controller; with no one on approach here, that controller's part is played: a downwind five
// miles off the final on the side the heading turns to, a base turn where there is room in the sequence, and back onto the final
// about twelve miles out, where the aircraft is an arrival again. Headings and altitude: departures.json, goAround.
const GA_HDG = (PROC.goAround || {}).headings || {}, GA_ALT = (PROC.goAround || {}).altitude || 3000;
function stepGoAround(t, dt) {
  const end = RWYEND[t.rwy], dir = end.dir, far = end.far || V.add(end.thr, V.mul(dir, end.len || 10000));
  const g = t.ga || (t.ga = { leg: 'out', side: 0, t0: 0 });
  const along = p => (p[0] - end.thr[0]) * dir[0] + (p[1] - end.thr[1]) * dir[1], left = [-dir[1], dir[0]], cross = p => (p[0] - end.thr[0]) * left[0] + (p[1] - end.thr[1]) * left[1];
  // off a charted route: its own missed approach (13L: to 600 ft, then a climbing left turn to 4,000 toward Deer Park), and back in by the same route
  const I = iRoute(t.rwy), miss = g.miss !== undefined ? g.miss : (g.miss = (I && I.missed) || 0), high = g.leg === 'toap' && I ? (g.near ? I.heights[I.heights.length - 1][1] : miss ? miss.altitude : GA_ALT) : miss ? miss.altitude : GA_ALT;
  t.alt = t.alt > high ? Math.max(high, t.alt - 25 * dt) : Math.min(t.alt + 25 * dt, high); const E = t.em, busy = E && E.until > S.t, quick = E && E.dec;      // busy: still working on it, not ready to come in
  const want = g.leg === 'base' ? 190 : g.leg === 'dw' ? 210 : 220; t.gs += Math.max(-1.5 * dt, Math.min(3 * dt, want - t.gs));
  if (g.leg === 'out') {                       // over the runway to its far end
    steer(t, end.hdg, dt);
    if (miss && t.alt >= miss.climb && along(t.pos) > 0) { g.hdg = hdgTo(t.pos, geoFt(miss.at[1], miss.at[0])); g.side = angDiff(end.hdg, g.hdg) < 0 ? 1 : -1; g.leg = 'hdg'; g.t0 = S.t; t.onTwr = false; t.onDep = true; }
    else if (along(t.pos) > along(far) - 600) {
      g.hdg = ((GA_HDG[t.rwy] !== undefined ? GA_HDG[t.rwy] : end.hdg + MAGVAR) - MAGVAR + 360) % 360; const d = angDiff(end.hdg, g.hdg);
      g.side = Math.abs(d) > 12 ? (d < 0 ? 1 : -1) : (/L$/.test(t.rwy) ? 1 : -1);      // the side it turns to; straight ahead: away from the parallel
      g.leg = 'hdg'; g.t0 = S.t; t.onTwr = false; t.onDep = true;                         // and over to departure, as in vice
    }
  } else if (g.leg === 'hdg') {                // the go-around heading, until the controller starts the vectors
    steer(t, g.hdg, dt);
    if (S.t - g.t0 > 50 && t.alt > 1500) g.leg = (apOn(t.rwy) || I) && !E ? 'toap' : 'dw';
  } else if (g.leg === 'toap' && !apOn(t.rwy)) {      // the same, to the charted route; none there any more (another runway): vectors
    const d = (AIR_NM + 1.5) * NM, f = I && routeFin(t.rwy, d); if (!f) { g.leg = 'dw'; return; }
    // wide of it first, on the airport's side, so that the turn onto it is a turn
    const J = apAt(f, d), W = V.add(J.pos, V.add(V.mul(dirOf(J.hdg + 90), 2.2 * NM), V.mul(dirOf(J.hdg), -2 * NM))); if (!g.wide && V.dist(t.pos, W) < NM) g.wide = true;
    steer(t, hdgTo(t.pos, g.wide ? J.pos : W), dt); const L = V.dist(t.pos, J.pos); g.near = L < 6 * NM;
    if (g.wide && L < 1.6 * NM && Math.abs(angDiff(t.hdg, J.hdg)) < 50 && !S.targets.some(o => o !== t && o.phase === 'final' && o.rwy === t.rwy && Math.abs(toGo(o) - d) < Math.max(3.5, finalSep(o, t) + 0.5, finalSep(t, o) + 0.5) * NM)) {
      f.off = V.sub(t.pos, J.pos); t.phase = 'final'; t.fin = f; t.ga = null; t.apch = null; t.landClr = false; t.onTwr = false; t.onDep = false; t.callAt = (6.5 + Math.random() * 1.5) * NM; t.gaSent = false; return; }
  } else if (g.leg === 'toap') {               // back out to the first fix of the approach, and in again from there where there is room
    const A = apPath(t.rwy), d = A.len + 1.5 * NM, J = apAt(A, d); steer(t, hdgTo(t.pos, J.pos), dt); const L = V.dist(t.pos, J.pos); g.near = L < 6 * NM;
    if (L < 1.2 * NM && !S.targets.some(o => o !== t && o.phase === 'final' && o.apr && Math.abs(apPath(o.rwy).len - o.apr.d + 1.5 * NM) < Math.max(3.5, finalSep(o, t) + 0.5, finalSep(t, o) + 0.5) * NM)) {
      t.phase = 'final'; t.apr = { id: t.rwy, d, off: V.sub(t.pos, J.pos) }; t.ga = null; t.landClr = false; t.onTwr = false; t.onDep = false; t.callAt = (6.5 + Math.random() * 1.5) * NM; t.gaSent = false; return; }
  } else if (g.leg === 'dw') {                 // downwind, five miles off the final
    const a = -along(t.pos), off = cross(t.pos) * g.side, err = 5 * NM - off;      // err > 0: still inside the downwind line
    const dwHdg = (end.hdg + 180) % 360, cut = Math.max(-40, Math.min(40, err / NM * 25));
    steer(t, (dwHdg + g.side * cut + 360) % 360, dt);
    // room in the sequence: nobody on this final who would be within three and a half miles when this one gets there
    const join = a - 1.5, room = !S.targets.some(o => o !== t && o.rwy === t.rwy && ((o.phase === 'final' && Math.abs((toGo(o) / NM - 5.2) - join / NM) < Math.max(3.5, finalSep(o, t) + 1, finalSep(t, o) + 1)) || (o.phase === 'goaround' && o.ga && o.ga.leg === 'base')));
    if (busy) { if (a > 5 * NM && err < 1.2 * NM) { g.leg = 'hold'; g.k = 0; g.h0 = 0; } }
    else if (a > (quick ? 7 : 13.5) * NM && (room || a > (quick ? 9 : 21) * NM)) g.leg = 'base';
  } else if (g.leg === 'hold') {               // a racetrack beside the final, a minute a side, until the crew is ready
    const out = (end.hdg + 180) % 360; if (!busy) g.leg = 'dw';
    else if (steer(t, g.k ? out : end.hdg, dt, g.h0 ? '' : g.side > 0 ? 'R' : 'L') < 8) { if (!g.h0) g.h0 = S.t; else if (S.t - g.h0 > 60) { g.k = 1 - g.k; g.h0 = 0; } }
  } else {                                     // base, and onto the final
    const a = -along(t.pos), x = cross(t.pos); if (g.joinA === undefined) g.joinA = a - 0.6 * NM;
    // straight across to the final, then round onto it
    const aim = V.add(end.thr, V.mul(dir, -(Math.abs(x) > 1.7 * NM ? g.joinA : Math.max(a, 3 * NM) - 1.6 * NM)));
    steer(t, hdgTo(t.pos, aim), dt);
    if (Math.abs(x) < 700 && Math.abs(angDiff(t.hdg, end.hdg)) < 20) {
      t.pos = V.add(end.thr, V.mul(dir, -a)); t.hdg = end.hdg; t.phase = 'final'; t.ga = null; t.landClr = false; t.onTwr = false; t.onDep = false; t.callAt = (6.5 + Math.random() * 1.5) * NM; t.gaSent = false; return;
    }
  }
  t.pos = V.add(t.pos, V.mul(dirOf(t.hdg), t.gs * KT * dt));
}
// The takeoff roll. ROLLS (measured at Kennedy): feet along the runway to lift off, and the speed there, for each type: the shortest tenth, the
// middle and the longest tenth of 14 days of departures (public tracks). Where a flight falls between them is its weight: how far it is
// going, against how far the type can go (RANGE, nautical miles).
const ROLLS = {"A21N":[5870,6520,7550,162,171,178],"CRJ9":[4590,5520,6240,140,153,161],"A321":[6550,7340,8070,166,173,180],"A320":[5600,6850,7690,156,168,175],"BCS3":[4290,5350,6050,135,151,160],"B763":[4930,6200,7190,155,166,176],"B38M":[6440,7290,8210,163,172,179],"B739":[6610,7450,8270,165,176,183],"B738":[6460,7370,8310,163,173,179],"A339":[6710,7510,8570,160,170,179],"A333":[6800,7750,8870,162,170,176],"B764":[7140,7620,8320,174,182,188],"A359":[6720,7550,8430,161,172,181],"B789":[7360,8280,9280,172,180,188],"A20N":[5930,6830,7300,159,165,170],"BCS1":[4660,5340,5900,134,150,157],"B77W":[6440,7830,8800,174,190,198],"B39M":[6620,7460,7970,169,174,184],"B772":[5880,7030,8050,161,171,178],"A35K":[7450,7920,9430,175,183,193],"A388":[7440,8240,9250,157,166,173],"B788":[6110,7240,8330,159,172,180],"B744":[4580,5970,7710,148,158,168],"B748":[6460,8260,10040,160,173,189],"A332":[6270,7230,9100,156,167,176],"A319":[4800,5460,6680,146,153,166],"B752":[4660,6260,6830,144,169,173],"B77L":[5270,6510,7140,161,172,178],"A306":[3540,4990,6600,145,161,169],"B78X":[7290,7780,9610,170,172,183],"MD11":[4610,5460,6010,166,171,174],"E75L":[4600,5600,6400,140,152,162],"CRJ7":[4300,5100,5900,136,148,157]};
const RANGE = { A388: 7600, B748: 7400, B744: 7000, B77W: 7300, B77L: 7500, B772: 7000, B788: 7000, B789: 7300, B78X: 6200, A332: 6700, A333: 6000, A339: 6900, A359: 8000, A35K: 8300, B763: 5700, B764: 5400, B752: 3700, MD11: 6300, A306: 3400,
  A319: 3300, A320: 3000, A321: 2900, A20N: 3300, A21N: 3700, B738: 2900, B739: 2900, B38M: 3300, B39M: 3200, BCS1: 3100, BCS3: 3200, E75L: 1600, E170: 1600, CRJ9: 1300, CRJ7: 1200 };
const DIST = {}; for (const g of (TRAFFIC.distances || '').split(';').filter(Boolean)) { const [d, l] = g.split(':'); for (const k of l.split(',')) DIST[k] = 50 * d; }
// where the airlines from abroad go home to, for flights with no destination of their own
const HOME_AP = { AFR: 'LFPG', BAW: 'EGLL', VIR: 'EGLL', DLH: 'EDDF', UAE: 'OMDB', KAL: 'RKSI', EIN: 'EIDW', ANA: 'RJTT', CPA: 'VHHH', CFG: 'EDDF', ETH: 'HAAB', ICE: 'BIKF', JAL: 'RJTT', EVA: 'RCTP', THY: 'LTFM', RAM: 'GMMN', VIV: 'MMMX', AVA: 'SKBO', TAI: 'MSLP', LRC: 'MROC', GLG: 'SEQM', CMP: 'MPTO', BWA: 'TTPP', AMX: 'MMMX', LPE: 'SPJC', LAN: 'SCEL', TAM: 'SBGR', ELY: 'LLBG', AIZ: 'LLBG', ISR: 'LLBG', SWR: 'LSZH', SIA: 'WSSS', ETD: 'OMAA', KLM: 'EHAM', IBE: 'LEMD', AEA: 'LEMD', LVL: 'LEBL', ITY: 'LIRF', AIC: 'VIDP', QTR: 'OTHH', CAL: 'RCTP', FIN: 'EFHK', MSR: 'HECA', LOT: 'EPWA', TAP: 'LPPT', WJA: 'CYYC', SAS: 'EKCH', KQA: 'HKJK', SVA: 'OEJN', PAL: 'RPLL', CCA: 'ZBAA', CES: 'ZSPD', CSN: 'ZGGG', CXA: 'ZSAM', QFA: 'NZAA', ANZ: 'NZAA', UZB: 'UTTT', RJA: 'OJAI', AUA: 'LOWW', ASL: 'LYBE', BEL: 'EBBR', GFA: 'OBBI', SCX: 'KMSP', ASA: 'KSEA' };
function weightOf(t) {      // 0 light (a short hop), 1 full for the longest it flies
  if (t.wt !== undefined) return t.wt;
  const code = c => (c && (DIST[c] !== undefined ? DIST[c] : DIST['K' + c])), cargo = t.gate && t.gate.cargo; let nm = code(t.dest);
  if (nm === undefined && !cargo) nm = code(HOME_AP[t.al]);
  if (nm === undefined) { const R_ = RANGE[t.type] || 3000, u = Math.random(); nm = cargo ? 600 + u * R_ * 0.7 : t.heavy ? 2100 + u * 2000 : 250 + u * u * Math.min(2300, R_ * 0.75); }
  return (t.wt = Math.max(0, Math.min(1.05, nm / (RANGE[t.type] || (t.heavy ? 6500 : 3000)) + (Math.random() - 0.5) * 0.12)));
}
function rollOf(t) {      // { ft, kt } to lift off
  if (t.roll_) return t.roll_; const R_ = ROLLS[t.type] || (isSuper(t) ? ROLLS.A388 : t.heavy ? [6500, 7600, 8700, 162, 173, 183] : /^(CRJ|E1[3-9]|E75|E17|E45|AT7|DH8)/.test(t.type || '') ? ROLLS.CRJ9 : [5900, 6900, 7900, 160, 170, 178]), w = weightOf(t), wk = windKt(t.rwy);
  const mix = (a, b, c) => (w < 0.5 ? a + (b - a) * w * 2 : b + (c - b) * (w - 0.5) * 2); const v0 = mix(R_[3], R_[4], R_[5]); return (t.roll_ = { ft: Math.min(mix(R_[0], R_[1], R_[2]) * wxPerf().roll * ((v0 + wk) / v0) ** 2, t.rwy && t.phase === 'takeoff' ? 0.86 * (V.dist(RWYEND[t.rwy].start, RWYEND[t.rwy].far) - ((t.pos[0] - RWYEND[t.rwy].start[0]) * RWYEND[t.rwy].dir[0] + (t.pos[1] - RWYEND[t.rwy].start[1]) * RWYEND[t.rwy].dir[1])) || 1e9 : 1e9), kt: v0 + wk });      // never more than there is: more thrust on a short one
}
function stepTakeoff(t, dt) {
  const end = RWYEND[t.rwy];
  if (t.abort) { t.gs = Math.max(0, t.gs - 6 * wxPerf().brake * dt); t.pos = V.add(t.pos, V.mul(end.dir, t.gs * KT * dt)); if (t.gs <= 0) { t.abort = false; t.phase = 'lined'; radio(t.cs, `${t.cs}, stopped on the runway.`); } return; }
  if (S.t < (t.rollAt || 0) && t.gs < 1) return;      // cleared, engines coming up against the brakes
  if (t.viceDep && !t.viceDep.sent) viceLaunch(t);      // it rolls in vice as it rolls here, so a clearance cancelled before that never reaches vice
  const TR = rollOf(t); t.gs = Math.min(t.gs + (TR.kt * TR.kt * KT) / (2 * TR.ft) * dt, TR.kt + 12);
  t.hdg = end.hdg;
  t.pos = V.add(t.pos, V.mul(end.dir, t.gs * KT * dt));
  if (t.gs >= TR.kt) t.alt += 25 * dt;
  if (t.alt > 400) { t.phase = 'climb'; radio(t.cs, ''); }
}
// What keeps an arrival out of its gate just now: an aircraft still on that gate, or one pushing back out of the same alley.
// The crew tells the controller, who can hold them somewhere or taxi them round until it is free; they call again when it is.
function gateHeldBy(t) {
  const g = t.gateDest; if (!g) return null;
  for (const o of S.targets) {
    if (o === t || o.role === 'veh' || !o.gate) continue;
    if (o.gate === g && (o.phase === 'atgate' || o.phase === 'push')) return o;
    if (o.phase === 'push' && o.gate.term === g.term && V.dist(G.nodes[o.gate.node], G.nodes[g.node]) < 320) return o;
  }
  return null;
}
// How the crew says it: ramp control or the company told them, and they seldom say more than that. True to what is going on (an
// aircraft still parked on the gate, or one pushing or coming out in the alley); each crew has one way of putting it.
function gateWhy(t, o) {
  const al = airlineSay(o), n = t._gwN === undefined ? (t._gwN = Math.random()) : t._gwN, of = l => l[Math.floor(n * l.length)];
  if (o.gate === t.gateDest && o.phase === 'atgate') return of(["our gate's still occupied", 'ramp says our gate is occupied', "company says our gate's not open yet", "there's still an aircraft on our gate", "we're waiting on a gate", "ramp wants us to hold out for a few minutes, gate's not open", `the ${al} is still on our gate`]);
  if (o.phase === 'push') return of(['ramp control needs us to hold for a pushback', "ramp's got one pushing back, they want us to hold", "there's a push in our alley, ramp wants us to wait", 'ramp needs us to hold short for a pushback', `ramp has us waiting on the ${al} pushing back`, "we'll need to hold for a push off the gates"]);
  return of(['ramp needs us to wait for one coming out', "ramp's got one coming out, they want us to hold short", "ramp says the alley's blocked for now", 'ramp control wants us to hold out here for outbound traffic', `ramp has us waiting for the ${al} to come out`]);
}
// an aircraft that was in the way is out of it: off the ramp altogether (or shut down on some other stand), and clear of our way in
const behindUs = (t, o) => o.phase === 'taxi' && o.path && Math.abs(angDiff(o.hdg, t.hdg)) < 70 && alongRoute(o, t.pos, 1500, 60) !== null;
// it cannot come until we have gone (it is in the queue behind us, or behind one that is), and it does not stand where we go in
const waitsOnUs = (t, o) => { if (o.phase !== 'taxi' || o.gs > 0.5 || !t.path) return false; let x = o; for (let k = 0; k < 8; k++) { x = waitsFor(x); if (!x || x === o || x.gs > 0.5) return false; if (x === t) { if (V.dist(o.pos, t.pos) > 1600) return !polyNear([o.pos], [t.pos, ...t.path.slice(t.pi + 1)], halfSpan(o) + halfSpan(t) + 15); const h = hullAt(o, o.pos, o.hdg); return !posesAhead(t, 1400, 40).some(([, q]) => hullGap(h, q) < 15); } } return false; };
function outOfWay(t, o) {
  if (['gone', 'takeoff', 'climb', 'lined', 'coast'].includes(o.phase) || (o.phase === 'parked')) return true;
  if (['atgate', 'push', 'ready'].includes(o.phase)) return o.phase !== 'atgate' && roomFor(t, o);
  if (V.dist(o.pos, t.pos) > 2500 && !onRamp(o)) return true;
  if (behindUs(t, o) || waitsOnUs(t, o) || roomFor(t, o)) return true;      // it has come round behind: it waits for us now
  const mine = t.path ? [t.pos, ...t.path.slice(t.pi + 1)] : [t.pos];
  if (onRamp(o) && (o.phase !== 'taxi' || !o.path || polyOppose(mine, exitPathOf(o), 60))) return false;      // still in there, but by us already and leaving another way: no longer in our way
  return !polyNear([o.pos], mine, 260);
}
const rampBusyFor = t => { if (t.rampHeld && !outOfWay(t, t.rampHeld.o)) return t.rampHeld.o; if (t.gateWait && !outOfWay(t, t.gateWait.o)) return t.gateWait.o; const g = gateHeldBy(t); if (g) return g; const b = t.rampFrom > t.pi ? rampBlocker(t) : null; return b ? b.o : null; };
// Held out for an aircraft that is still sitting on its gate and not about to move: after a few minutes ramp sends it to another one that is open.
function otherGate(t, o) {
  if (t._newGate > 3 || !['atgate', 'parked'].includes(o.phase) || t.phase !== 'taxi' || !t.path) return false;
  const old = t.gateDest, g = fitGates(t.term, t).filter(n => !gateBusy(n) && GATE_AT[n] !== old && !GATE_AT[n].remote && laneRoom(n, t) >= roomWanted(t) && gateRoom(n, t)); if (!g.length) return false;
  const go = t.hold, inAt = t.rampFrom > 0 ? t.path[t.rampFrom] : null; if (!inAt) return false; let spec = null, r = null;
  for (const n of g.sort(() => Math.random() - 0.5).slice(0, 8)) {        // by the same way in only: it has no clearance to go round on the taxiways
    t.gateDest = GATE_AT[n]; spec = { kind: 'gate', gate: t.gateDest, via: ENTRY_EDGES[t.entry] ? [t.entry] : [], holds: [], cross: [] }; try { r = buildTaxi(t, spec); } catch (e) { r = null; }
    const k = r && !r.err && r.kinds ? r.kinds.findIndex(x => x === 'lane') : -1; if (k >= 0 && V.dist(r.pts[k], inAt) < 90) break; r = null;
  }
  if (!r) { t.gateDest = old; return false; }
  applyTaxi(t, spec, r); t.hold = go; t._newGate = (+t._newGate || 0) + 1; t.rampHeld = null; t.gateWait = null; t.gateTold = false; return true;
}
// Held at its entrance for one that cannot come out either (the queue behind it stands across that one's way, or it has not moved for minutes): ramp takes it
// at another entrance that is open, if there is one along its way, and the crew asks you for it. "Approved", "continue" or a taxi clearance by that entrance does it.
function rampAltFor(t) {
  const usual = usualFor(t.gateDest); if (!usual || !t.path) return null; const here = t.pathNames[t.pi] || '', tries = [];
  for (const nm of usual) { if (nm === t.entry || !ENTRY_EDGES[nm]) continue; for (const via of [[here, nm], [nm]]) { if (!via[0]) continue; const spec = { kind: 'gate', gate: t.gateDest, via, holds: [], cross: [] }, stop = t.stopReason; let q; try { q = buildTaxi(t, spec); } catch (e) { q = null; }
    t.stopReason = stop; if (!q || q.err || !q.ahead || againstRing(q) > 350) continue; const c = Object.assign(Object.create(Object.getPrototypeOf(t)), t); setPath(c, q); if (rampBlocker(c)) continue; tries.push({ nm, via, L: c.pathCum ? c.pathCum[0] : 0 }); break; } }
  return tries.sort((a, b) => a.L - b.L)[0] || null;
}
function rampLocked(t) {
  const o = t._rampBlock && t._rampBlock.o; if (!o || o.gs > 0.5) return; let x = o, ring = false; for (let k = 0; k < 14 && x; k++) { x = waitsFor(x); if (x === t) { ring = true; break; } if (!x || x === o || x.gs > 0.5) break; }
  if (!ring && t._stuck < 60) return; const a = rampAltFor(t); t.altEntry = a ? a.nm : null; if (!a || (t._altSaid && S.t - t._altSaid < 180)) return; t._altSaid = S.t;
  radio(t.cs, `${RN} Ground, ${t.cs}, ramp's blocked${t.entry ? ' at ' + phon(t.entry) : ''}, they can take us at ${phon(a.nm)} if that works.`);
}
// Ramp control sorts the gate out by itself, and nobody says anything about it on Ground: where the one planned is still taken, an arrival is
// given another that is open before it gets there (the flight strip shows it), and it keeps rolling.
function gateWatch(t) {
  if (t.role !== 'arr' || t.phase !== 'taxi' || t.link === 'x' || !(t.rampFrom > t.pi) || S.t < (t._altAt || 0)) return; t._altAt = S.t + 5;
  const g = t.gateDest && onGate(t, t.gateDest); if (g) otherGate(t, g);
}
function groundCheckIn(t) {
  planGate(t); if (t.quiet) return;      // told to monitor: ground calls it
  radio(t.cs, `${callUp(t, 'Ground')}, clear of ${t.rwy}${t.exitName ? ' at ' + phon(t.exitName) : ''}, ${t.gateDest ? 'for ' + (t.gateDest.cargo ? `the ${termSay(t.gateDest.term)} ramp` : gateSay(t.gateDest.id)) : 'request taxi to ' + termSay(t.term)}.`);
}
// ---- ramp control (the sim plays the ramp controller)
// two routes that run against each other somewhere (within r feet, opposite directions)
function polyOppose(A, B, r, why) {
  // sampled every 40 ft along A: within r feet of B and running against it (within about 35 degrees of head-on)
  for (let i = 0; i + 1 < A.length; i++) {
    const da = V.sub(A[i + 1], A[i]), la = V.len(da); if (la < 5) continue;
    const n = Math.max(1, Math.ceil(la / 40));
    for (let j = 0; j <= n; j++) {
      const p = [A[i][0] + da[0] * j / n, A[i][1] + da[1] * j / n];
      for (let k = 0; k + 1 < B.length; k++) {
        const a = B[k], b = B[k + 1], ab = [b[0] - a[0], b[1] - a[1]], L2 = ab[0] * ab[0] + ab[1] * ab[1]; if (L2 < 25) continue;
        const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / L2));
        if (Math.hypot(p[0] - a[0] - ab[0] * u, p[1] - a[1] - ab[1] * u) < r && (da[0] * ab[0] + da[1] * ab[1]) / (la * Math.sqrt(L2)) < -0.8) { if (why) why.at = [p, a, b]; return true; }
      }
    }
  }
  return false;
}
function polyNear(A, B, r) {
  for (const p of A) for (let k = 0; k + 1 < B.length; k++) {
    const a = B[k], b = B[k + 1], ab = [b[0] - a[0], b[1] - a[1]], L2 = ab[0] * ab[0] + ab[1] * ab[1] || 1;
    const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / L2));
    if (Math.hypot(p[0] - a[0] - ab[0] * u, p[1] - a[1] - ab[1] * u) < r) return true;
  }
  return false;
}
// the rest of a taxiing aircraft's route that lies in the ramp, starting where it is now (or where it enters)
function rampPathOf(o) {
  const pts = []; if (!o.path) return pts;
  for (let k = Math.max(o.pi, o.rampFrom > o.pi ? o.rampFrom : 0); k < o.path.length - 1; k++) {
    const kind = o.pathKinds[k]; if (kind !== undefined && kind !== 'lane' && kind !== 'stand') { if (pts.length) break; else continue; }
    if (!pts.length) pts.push(k === o.pi ? o.pos : o.path[k]); pts.push(o.path[k + 1]);
  }
  return pts;
}
// where an aircraft that has pushed back will go: its route if it has one (ramp part and the next 1,200 ft),
// else straight ahead to the nearest way out and on to the first junction where it can turn away
function outRoute(t, pose) {
  const c = Object.assign(Object.create(Object.getPrototypeOf(t)), t, { pos: pose.pos.slice(), hdg: pose.hdg, phase: 'ready', pushed: true, pushedOut: true, path: null, node: undefined, rampSelf: null, _exit: null, suNose: pose.nose ? { nose: pose.nose, at: pose.pos.slice() } : pose === t ? t.suNose : null, crossCleared: new Set(t.crossCleared || []) });
  const spec = parseTaxiDest(c, t.rwy); if (!spec || spec.err) return null;
  const r = buildTaxi(c, spec); if (!r || r.err || !r.kinds || r.pts.length < 2) return null;
  const pts = [pose.pos]; let out = 0; for (let k = 0; k + 1 < r.pts.length && out < 1500; k++) { const kd = r.kinds[k]; if (kd && kd.startsWith('rwy')) break; if (kd === 'twy') out += V.dist(r.pts[k], r.pts[k + 1]); pts.push(r.pts[k + 1]); }
  return pts;
}
function exitPathOf(o) {
  if (o.phase === 'taxi' && o.path) {
    // a fixed stretch of its route: through the ramp and the first 1,500 ft of taxiway after it
    if (o._outEnd === undefined || o._outEnd === null) { let out = 0, k = 0; for (; k < o.path.length - 1 && out < 1500; k++) { const kind = o.pathKinds[k]; if (kind && kind.startsWith('rwy')) break; if (kind === 'twy') out += V.dist(o.path[k], o.path[k + 1]); } o._outEnd = k; }
    const pts = [o.pos]; for (let k = o.pi; k < o._outEnd; k++) pts.push(o.path[k + 1]);
    return pts;
  }
  if (o._exit) return o._exit;
  const pose = o.phase === 'push' ? { pos: o.push.pts[o.push.pts.length - 1], hdg: o.push.hdg, nose: o.push.nose } : o;
  // the way it will really be sent, to its own runway, from where the push leaves it; without one the nearest way out ahead of it
  const T_ = o.of || o; if (T_.rwy && T_.role === 'dep') { const real = outRoute(T_, pose); if (real) return (o._exit = real); }
  const fs = forwardStart(pose); const pts = [pose.pos];
  if (fs.from >= 0) {
    BLOCK = fs.block; const p = dijkstra(fs.from, n => G.adj[n].some(ei => G.edges[ei].kind === 'twy'), okEdge, twyCost); BLOCK = null;
    pts.push(G.nodes[fs.from]); let cur = fs.from, last = -1;
    if (p) for (const l of p) { const e = G.edges[l.ei], ep = edgePts(e, l.from); for (let k = 1; k < ep.length; k++) pts.push(ep[k]); cur = edgeOther(e, l.from); last = l.ei; }
    for (let len = 0; len < 1500;) { // along the taxiway to the first real junction
      const opts = G.adj[cur].filter(ei => ei !== last && G.edges[ei].kind === 'twy');
      if (opts.length !== 1) break;
      const e = G.edges[opts[0]], ep = edgePts(e, cur); for (let k = 1; k < ep.length; k++) pts.push(ep[k]); len += e.len; cur = edgeOther(e, cur); last = opts[0];
    }
  }
  return (o._exit = pts);
}
// an aircraft that has pushed back (or is coming out) whose spot or way out lies on our way in, and the route
// point to hold short of: on the ring before we leave it, or sooner if its way out comes further along our route
const sameRamp = (a, b) => !a || !b || a.term === b.term;      // another terminal's push only counts where the two would meet: its way out can pass near ours on the taxiway
// How far on it can go, no further than d, and still leave the other one's way out clear by 25 ft wing to wing or wing to nose. Where that way comes back over
// its own all along, standing further out is no help and it stops at the usual place.
function wingStop(t, o, d) {
  const ex = exitPathOf(o); if (!ex || ex.length < 2 || !['push', 'ready', 'taxi'].includes(o.phase)) return d;
  const g = Object.assign(Object.create(Object.getPrototypeOf(o)), o, { pos: ex[0], path: ex, pi: 0 }), sw = posesAhead(g, 1600, 50).map(x => x[1]); if (o.phase === 'push') for (let k = o.push.i; k < o.push.pts.length; k += 3) sw.push(hullAt(o, o.push.pts[k], o.push.hdg));
  const mine = [[0, hullAt(t, t.pos, t.hdg)], ...posesAhead(t, Math.max(0, d), 30)].filter(x => x[0] <= d + 1); for (let k = mine.length - 1; k >= 0; k--) { if (d - mine[k][0] > 700) break; if (sw.every(h => hullGap(mine[k][1], h) > 25)) return Math.min(d, mine[k][0] + (k === mine.length - 1 ? 30 : 0)); }
  return d;
}
// Room and time to be let in: is this one (t) past each place, or on its stand, before the other (o) could get there? The other's way is what is left of its
// push, then, two minutes or so later with its engines going, its taxi out. One still being pushed or starting up, whose spot is clear of our way, is held there
// by ramp until we are by (rampInbound), so its taxi out does not count against us.
function along60(P) { const r = [[0, P[0]]]; let a = 0; for (let i = 1; i < P.length; i++) { const d = V.sub(P[i], P[i - 1]), L = V.len(d), n = Math.max(1, Math.ceil(L / 60)); if (L < 0.5) continue; for (let j = 1; j <= n; j++) r.push([a + L * j / n, V.add(P[i - 1], V.mul(d, j / n))]); a += L; } return r; }
function wayIn(t) {      // [ft to run from here, point] along its way through this ramp to the stand
  const from = Math.max(t.rampHoldK, t.pi + 1); let end = t.path.length;
  for (let k = Math.max(t.rampFrom, from); k < t.pathKinds.length; k++) if (t.pathKinds[k] !== 'lane' && t.pathKinds[k] !== 'stand') { end = k + 1; break; }
  return t.path.slice(from, end);
}
function roomFor(t, o) {
  if (!t.path || !(t.rampFrom > t.pi) || !['push', 'ready', 'taxi'].includes(o.phase) || (o.phase === 'taxi' && !o.path)) return false;
  const W = wayIn(t); if (W.length < 2) return false; const mine = along60(W), d0 = pathRemainingTo(t, Math.max(t.rampHoldK, t.pi + 1)), v = (t.rampKt || 4) * KT * 0.85, r = halfSpan(t) + 25, body = halfLen(t) + 40, start = t.gs < 1 ? 12 : 0, hs = halfSpan(o), hl = halfLen(o);
  const hits = (q, at) => { for (let k = mine.length - 1; k >= 0; k--) if (V.dist(mine[k][1], q) < r) return start + Math.max(0, d0) / (12 * KT) + (mine[k][0] + body) / v + 20 > at; return false; };      // still short of it, or beside it, when the other gets there
  const there = (q, hdg, at) => { const f = dirOf(hdg), w = [f[1], -f[0]]; return [[0, 0], [hl, 0], [-hl, 0], [0, hs], [0, -hs]].some(([x, y]) => hits(V.add(q, V.add(V.mul(f, x), V.mul(w, y))), at)); };      // its nose, tail and wingtips, standing at q
  const goes = (P, ft, hdg) => { const A = along60(P); return A.some(([a, q], i) => there(q, i ? hdgOf(V.sub(q, A[i - 1][1])) : hdg, Math.max(0, a - 60) / ft)); };
  if (there(o.pos, o.hdg, 0)) return false;
  if (o.phase === 'push' && o.push && !o.push.done) { const P = o.push; if (goes([o.pos, ...P.pts.slice(P.i + 1)], ((P.kt || 2) + 1.5) * KT, o.hdg) || there(P.pts[P.pts.length - 1], P.hdg, 0)) return false; }
  if (o.phase !== 'taxi') return true;
  const X = o.parking ? o.path.slice(o.pi + 1) : exitPathOf(o).slice(1);
  return X.length > 0 && !goes([o.pos, ...X], Math.max(o.gs, o.rampKt || 6) * KT, o.hdg);
}
const canGoIn = (t, r) => { if (!r.pts || !t.gateDest) return false; const c = Object.assign(Object.create(Object.getPrototypeOf(t)), t, { hold: false }); setPath(c, r); return c.rampFrom > 0 && !rampBlocker(c); };      // the usual way in, and it would be let in there: no need to go round by another entrance
function rampBlocker(t) {
  const from = Math.max(t.rampHoldK, t.pi + 1); let end = t.path.length;
  for (let k = Math.max(t.rampFrom, from); k < t.pathKinds.length; k++) if (t.pathKinds[k] !== 'lane' && t.pathKinds[k] !== 'stand') { end = k + 1; break; }   // this ramp only
  const mine = t.path.slice(from, end); if (mine.length < 2) return null;
  let best = null;
  for (const o of S.targets) {
    if (o === t || o.role === 'veh') continue;
    if (o.phase === 'atgate' && o.gate && o.gate === t.gateDest) { if (!best || t.rampHoldK < best.k) best = { o, k: t.rampHoldK }; continue; }   // still on our gate
    // one already in the ramp on its way to a stand, coming the other way along our lane: it gets there first
    if (o.phase === 'taxi' && o.parking && o.rampIs && o.path && !behindUs(t, o) && !waitsOnUs(t, o) && V.dist(o.pos, mine[0]) < 2500 && polyOppose(mine, o.path.slice(o.pi), 50)) { if (roomFor(t, o)) continue; if (!best || t.rampHoldK < best.k) best = { o, k: t.rampHoldK }; continue; }
    if (!(justPushed(o) || comingOut(o)) || behindUs(t, o) || waitsOnUs(t, o)) continue;
    if (o.back && o.back.who === t) continue;      // the tug has taken it back for us: waiting for it here would leave both standing
    // one that is itself standing clear, waiting for traffic already on its way in, is no reason to hold outside
    if (o._yield !== undefined && S.t - o._yield < 3 && o.gs < 1 && !polyNear([o.pos], mine, 150)) continue;
    if (roomFor(t, o)) continue;
    const ex = exitPathOf(o);
    // being pushed the long way: nobody comes in along what is left of it
    if (o.push && o.push.long && !o.push.done && polyNear(o.push.pts.slice(o.push.i), mine, 170)) { if (!best || t.rampHoldK < best.k) best = { o, k: t.rampHoldK }; continue; }
    // a stationary one on our way in, or one whose way out runs against our way in
    if (!((justPushed(o) && polyNear([o.pos], mine, 150)) || (ex.length > 1 && (polyOppose(mine, ex, 60) || (justPushed(o) && sameRamp(o.gate, t.gateDest) && polyNear(mine, ex, 150)))))) continue;
    let k = t.rampHoldK;
    if (ex.length > 1 && o.phase === 'taxi' && !t.rampLast) for (let q = t.pi + 1; q < k; q++) if (t.pathCum[q] - t.pathCum[k] < 500) if (polyNear([t.path[q]], ex, 150)) { k = q; break; }
    if (!best || k < best.k) best = { o, k };
  }
  return best;
}
// an aircraft already in the ramp heading for a stand, whose way in runs along our way out
function rampInbound(t) {
  const mine = rampPathOf(t); if (mine.length < 2) return null;
  for (const o of S.targets) {
    if (o === t || o.role === 'veh' || o.phase !== 'taxi' || !o.parking || o.back || (o.rampHeld && o.rampHeld.o === t) || (o._cause === 'ramp' && o.gs < 0.3 && o._rampBlock && o._rampBlock.o === t)) continue;      // one that is holding for us is not in our way
    if (!(o.rampIs || (o.rampFrom >= 0 && o.pi >= o.rampFrom))) continue;
    const theirs = rampPathOf(o); if (theirs.length > 1 && polyOppose(mine, theirs, 60)) return o;
  }
  return null;
}
function arrivedEnd(t) {
  if (t.phase === 'exit' && t.role === 'dep') {      // a departure that left the runway again: it wants to go back to the end
    t.phase = 'ready'; t.gs = 0; t.pushed = false; t.depStart = null; t.stopReason = ''; radio(t.cs, `${t.onTwr ? RN + ' Tower, ' : ''}${t.cs}, clear of ${t.rwy}${t.exitName ? ' at ' + phon(t.exitName) : ''}, request taxi back.`); return;
  }
  if (t.phase === 'exit') {
    t.phase = 'clear'; t.gs = 0;
    planGate(t);
    if (t.emChk === 'wait') { if (!t._offSaid) radio(t.cs, `${t.cs}, clear of ${t.rwy}${t.exitName ? ' at ' + phon(t.exitName) : ''}, holding here for the trucks.`); t._offSaid = true; return; }
    if (t.pendTaxi) { pendGo(t); t.pendTaxi = null; if (t.phase === 'taxi') return; }
    if (t._offSaid) return;      // said while it rolled out
    // still on the tower frequency until told to change
    if (t.onGnd) groundCheckIn(t); else radio(t.cs, `${t.cs}, clear of ${t.rwy}${t.exitName ? ' at ' + phon(t.exitName) : ''}.`);
  } else if (t.phase === 'taxi') {
    if (t.role === 'arr' || t.parking) {
      if (t.parking) { t.hdg = t.parking.hdg; t.parking = null; }
      t.phase = 'parked'; t.gs = 0; t.parkedAt = S.t; if (t.tow) towDone(t);
    }
    else if (t.partial) { t.phase = 'ready'; t.gs = 0; t.pushed = false; t.node = undefined; t.atEdge = true; t.stopReason = 'hst:' + t.partial; if (!t.quiet) radio(t.cs, `${t.cs}, holding short of ${phon(t.partial)}.`); }      // as far as it was told
    else if (t.rampSelf) { t.phase = 'ready'; t.gs = 0; t.pushed = false; t.node = nearestNode(t.pos, n => !G.adj[n].every(ei => G.edges[ei].kind === 'stand')); rampCall(t); t.rampSelf = null; t.atEdge = true; }   // at the edge of the movement area, not cleared yet
    else { t.phase = 'holding'; t.gs = 0; }      // at its runway: the tower calls it
  } else if (t.phase === 'lineup') {
    t.phase = 'lined'; t.gs = 0; t.hdg = RWYEND[t.rwy].hdg;
    if (t.cto) startTakeoff(t);
  }
}
// something on the runway in front of a departure: it does not roll
function rollBlocked(t) {
  const f = RWYEND[t.rwy].dir; const poly = RWYEND[t.rwy].rwy.poly;
  return S.targets.find(o => { if (o === t || !onGround(o) || o.phase === 'takeoff' || (!inPoly(o.pos, poly) && !crossingNow(o, RWYEND[t.rwy].rwy))) return false; const al = (o.pos[0] - t.pos[0]) * f[0] + (o.pos[1] - t.pos[1]) * f[1]; return al > 100 && al < 7500 && (o.gs < 5 || al < 3500); });
}
function startTakeoff(t) {
  { const o = !t.link && rollBlocked(t); if (o) { t.phase = 'lined'; t.gs = 0; if (!t.rollWait) { t.rollWait = S.t; radio(t.cs, `${t.cs}, holding in position, there's ${o.role === 'veh' ? 'a vehicle' : 'traffic'} on the runway.`); } return; } t.rollWait = null; }
  t.rollAt = S.t + (t.gs > 3 ? 0 : spoolSecs(t, 99) + 1);
  t.phase = 'takeoff';
}
function viceLaunch(t) {
  // a flight from vice's schedule: vice starts it rolling at the same moment, so approach sees it come off the runway
  if (t.viceDep && !t.viceDep.sent && NATIVE && NATIVE.vice) {
    t.viceDep.sent = true;
    NATIVE.vice.launch({ callsign: t.cs, day: t.viceDep.day, minute: t.viceDep.minute, runway: t.rwy }).then(r => {
      if (!r || !r.ok) { LINK.note = `vice did not launch ${t.cs}: ${r && r.error || 'no answer'}`; showLink(); }
      else if (r.runway && r.asked && r.runway !== r.asked) { LINK.note = `${t.cs} left ${r.asked} here but vice flew it from ${r.runway}, the runway its scenario departs.`; showLink(); }
    });
  }
}
const PUSH_DIRS = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
const PUSH_SAY = { N: 'north', NE: 'northeast', E: 'east', SE: 'southeast', S: 'south', SW: 'southwest', W: 'west', NW: 'northwest' };
// Pushback. Real JFK pushes (ADS-B tracks, about 2 kt) run back along the stand line and swing onto the taxilane,
// some 300 ft from the stand, nose toward the way out; each stand pushes to the same spot nearly every time.
// g.pushTo / g.pushHdg hold that spot where it was observed (or carried over from the stands next door).
// A charted start-up point (Terminals 5, 4 and 1). The aircraft always ends on the point with its nose the way it will go next: along
// its own way out of the ramp. Where a push alone leaves it facing that way, it is pushed there. Where it does not (the point is ahead
// of the stand, past the last one, or the way out leads on away from the stand), the tug pushes it back onto the lane behind the
// stand and then pulls it forward to the point.
const inBld = (() => { const B = (AP.buildings || []).map(r => { let x0 = 1e18, x1 = -1e18, y0 = 1e18, y1 = -1e18; for (const q of r) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } return { r, x0, x1, y0, y1 }; });
  return p => { for (const b of B) { if (p[0] < b.x0 || p[0] > b.x1 || p[1] < b.y0 || p[1] > b.y1) continue; let c = false; const r = b.r; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; if (c) return true; } return false; }; })();
const SU_HDG = new Map();
// the point this aircraft uses: the stand's own, or the heavy one beside it (HVY1, on the heavy lane) for a heavy
const startupOf = (t, g) => (g.startupHeavy && t.cs && (t.heavy || t.cat === 'A')) ? { pos: g.startupHeavy.pos, hdg: g.startupHeavy.hdg, id: g.startupHeavy.id } : { pos: g.pushTo, hdg: g.pushHdg, id: g.atStartup };
// The nose stops the way out of the ramp, the same whatever the runway: g.pushHdg (apc/facing.py: the way real aircraft face there, or else
// the shorter way to a taxiway), unless the stand editor says otherwise.
function startupHdg(t, g) { return g.hdgSet ? g.pushHdg : startupOf(t, g).hdg; }
function startupPlan(t, g, p0, back) {
  const SP = startupOf(t, g), out = startupHdg(t, g), H = out === null ? SP.hdg : out;
  // the nose stops on the point: the aircraft stands half its length back from it along the lane (not through a building)
  let E = SP.pos; if (t.cs) { const e2 = V.sub(SP.pos, V.mul(dirOf(H), halfLen(t))); if (!inBld(e2)) E = e2; }
  const bz = (a, c1, c2, b) => { const o = []; for (let i = 0; i <= 24; i++) { const u = i / 24, w = 1 - u; o.push([w * w * w * a[0] + 3 * w * w * u * c1[0] + 3 * w * u * u * c2[0] + u * u * u * b[0], w * w * w * a[1] + 3 * w * w * u * c1[1] + 3 * w * u * u * c2[1] + u * u * u * b[1]]); } return o; };
  const clear = pts => !pts.some((q, i) => i > 2 && inBld(q)), plen = pts => { let l = 0; for (let k = 0; k + 1 < pts.length; k++) l += V.dist(pts[k], pts[k + 1]); return l; };
  const dE = V.dist(p0, E), k = (g.pushK || 0.45) * dE, direct = bz(p0, V.add(p0, V.mul(back, k)), V.add(E, V.mul(dirOf(H), k)), E);
  // pushed tail first, it arrives with the nose back toward where it came from, give or take the swing a tug can put on it
  const isBehind = (E[0] - p0[0]) * back[0] + (E[1] - p0[1]) * back[1] > 0.25 * dE;
  if (isBehind && Math.abs(angDiff(H, hdgOf(V.sub(p0, E)))) <= 110 && clear(direct) && plen(direct) < 1.6 * dE) return { pts: direct, hdg: H, node: undefined, nose: SP.pos };
  // back onto the lane behind the stand with the nose swung toward the point, then pulled forward to it
  const M = g.pushVia || G.nodes[g.push], toE = hdgOf(V.sub(E, M)), dM = V.dist(M, E), k1 = 0.45 * V.dist(p0, M), k2 = 0.4 * dM; let bestP = null;
  const fe = dirOf(Math.abs(angDiff(H, toE)) <= 100 ? H : toE);   // arriving nose first; if the way out lies behind that, it is turned on the point
  const d0 = angDiff(t.hdg, toE), sides = Math.abs(d0) <= 110 ? [toE] : [(t.hdg + 110 * Math.sign(d0) + 360) % 360, (t.hdg - 110 * Math.sign(d0) + 360) % 360];
  if (dM > 60) for (const HM of sides) {
    const fm = dirOf(HM), push = bz(p0, V.add(p0, V.mul(back, k1)), V.add(M, V.mul(fm, k1)), M), pull = bz(M, V.add(M, V.mul(fm, k2)), V.sub(E, V.mul(fe, k2)), E);
    if (!clear(push) || !clear(pull)) continue; const l = plen(pull);
    if (!bestP || l < bestP.l) bestP = { l, pts: push.concat(pull.slice(1)), fwdFrom: push.length - 1 };
  }
  if (bestP && bestP.l < 2.2 * dM) return { pts: bestP.pts, hdg: H, node: undefined, nose: SP.pos, fwdFrom: bestP.fwdFrom };
  return { pts: direct, hdg: H, node: undefined, nose: SP.pos };   // nothing better: pushed to the point and turned there
}
function pushPlan(t, dir) {
  const g = t.gate, p0 = t.pos.slice(), back = dirOf((t.hdg + 180) % 360);
  // a push that follows the way the real ones go there (map.json, pushReal), for wide bodies (not the A380) or for all; not where the stand editor has moved it
  if (!dir && g.pushReal && !(STAND.fix[g.id] && ['pushTo', 'pushHdg', 'startup', 'hdg'].some(k => STAND.fix[g.id][k] !== undefined))) { const w = g.pushReal.find(x => x.for === 'all' || (x.for === 'wide' && t.heavy && t.cat !== 'A')); if (w) return { pts: [p0, ...w.path.map(q => q.slice())], hdg: w.hdg, node: undefined, long: true }; }
  // turned the other way: the same curve onto the lane, mirrored about the stand's lead line, as long as the lane goes on that way
  if (dir && g.pushOther && g.pushTo && Math.abs(angDiff((PUSH_DIRS[dir] + 180) % 360, g.pushOther.hdg)) <= 60) return pushPlan(Object.assign(Object.create(Object.getPrototypeOf(t)), t, { gate: { ...g, pushTo: g.pushOther.to, pushHdg: g.pushOther.hdg } }), '');
  if (dir && g.pushTo && !g.atStartup) {
    const f = dirOf(g.pushHdg), want = (PUSH_DIRS[dir] + 180) % 360, D = back[0] * f[1] - back[1] * f[0];
    if (Math.abs(angDiff(want, g.pushHdg)) <= 60) return pushPlan(t, '');
    if (Math.abs(angDiff(want, (g.pushHdg + 180) % 360)) <= 60 && Math.abs(D) > 0.3) {
      const w = V.sub(g.pushTo, p0), s1 = (w[0] * f[1] - w[1] * f[0]) / D, X = V.add(p0, V.mul(back, s1)), E2 = V.add(X, V.sub(X, g.pushTo));
      if (s1 > 60 && G.edges.some(e => (e.kind === 'lane' || (e.kind === 'twy' && (g.pushOntoTwy || g.rampPush))) && e.pts.some((q, i) => i && segGap(e.pts[i - 1], q, E2, E2) < 25))) return pushPlan(Object.assign(Object.create(Object.getPrototypeOf(t)), t, { gate: { ...g, pushTo: E2, pushHdg: (g.pushHdg + 180) % 360 } }), '');
    }
  }
  if (g.pushTo && g.atStartup && !dir) return startupPlan(t, g, p0, back);
  if (g.pushTo && !dir) {
    const E = g.pushTo, H = g.pushHdg, k = (g.pushK || 0.45) * V.dist(p0, E), f = dirOf(H);
    const c1 = V.add(p0, V.mul(back, k)), c2 = V.add(E, V.mul(f, k)), pts = [];
    for (let i = 0; i <= 24; i++) { const u = i / 24, w = 1 - u; pts.push([w * w * w * p0[0] + 3 * w * w * u * c1[0] + 3 * w * u * u * c2[0] + u * u * u * E[0], w * w * w * p0[1] + 3 * w * w * u * c1[1] + 3 * w * u * u * c2[1] + u * u * u * E[1]]); }
    return { pts, hdg: H, node: undefined };
  }
  const pn = g.push, to = G.nodes[pn];
  const lane = G.adj[pn].map(ei => G.edges[ei]).find(e => e.kind === 'lane');
  const hdg = dir ? (PUSH_DIRS[dir] + 180) % 360 : lane ? hdgOf(V.sub(G.nodes[edgeOther(lane, pn)], to)) : (t.hdg + 180) % 360;
  return { pts: [p0, to.slice()], hdg, node: pn };
}
const justPushed = o => o.phase === 'push' || (o.phase === 'ready' && (o.pushed || (o.pushedOut && o.role === 'dep')));
// on its way out after a push: still in the ramp, or within 900 ft of leaving it
const comingOut = o => o.role === 'dep' && o.phase === 'taxi' && o.pushedOut && (o.rampIs || (o._out || 0) < 900);
const RAMP_NEAR = 1800;      // ft along its route to the ramp: an arrival further out than this does not keep anyone on the gate
// ramp control holds a push while another aircraft is working through that part of the ramp
// an arrival that has not been told its way yet, turning off, rolling out or still on final: ramp knows its gate all the same, and the usual way there. lead is
// how far it has to come before that way begins, with the time a landing takes counted as the distance taxied in it
function comingIn(o) {
  if (o.role !== 'arr' || !o.gateDest || o.hold || !['clear', 'exit', 'rollout', 'final'].includes(o.phase)) return o;
  const far = o.phase === 'final' || o.phase === 'rollout', end = far && RWYEND[o.rwy]; if (far && !end) return o; const key = o.gateDest.id + (far ? 'F' + o.rwy : o.phase); let c = o._view;
  if (!c || c.for_ !== key) {
    c = Object.assign(Object.create(Object.getPrototypeOf(o)), o, { of_: o, for_: key }); const stop = o.stopReason; let q = null, out = 0;
    try {
      if (far) { const x = Object.assign(Object.create(Object.getPrototypeOf(o)), o, { pos: end.thr.slice(), hdg: end.hdg, gs: 40 }), e = pickExit(x, 0); if (e) { exitOne(x, e); Object.assign(c, { path: x.path, node: x.node, exitName: x.exitName }); } else c.path = null; }
      if (o.phase !== 'clear') { const pp = c.path, m = pp ? pp.length : 0; if (m < 2) throw 0; if (far) for (let k = 2; k < m; k++) out += V.dist(pp[k - 1], pp[k]);
        Object.assign(c, { pos: pp[m - 1].slice(), hdg: hdgOf(V.sub(pp[m - 1], pp[m - 2])), phase: 'clear', exMid: true, path: null, pi: 0, rampIs: false }); }
      q = buildTaxi(c, { kind: 'gate', gate: o.gateDest, via: [], holds: [], cross: [] });
    } catch (e) { q = null; }
    o.stopReason = stop; o._view = c; if (!q || q.err || !q.kinds) c.path = null; else { setPath(c, q); c.phase = 'taxi'; c.out_ = out; }
  }
  if (c.path) c.lead = far ? c.out_ + 33 * (o.phase === 'final' ? toGo(o) / Math.max(100, o.gs * KT) + 50 : 25) : o.phase === 'exit' ? pathRemainingTo(o, o.path.length - 1) : 0;
  return c;
}
function pushClear(t, dir) {
  const plan = pushPlan(t, dir), near = (p, r) => plan.pts.some(q => V.dist(p, q) < r);
  // the wings and tail clear the aircraft standing on the stands beside it, all the way back
  { const h0 = hullAt(t, t.pos, t.hdg), by = S.targets.filter(o => o !== t && (o.phase === 'parked' || o.phase === 'atgate') && plan.pts.some(q => V.dist(o.pos, q) < 340)).map(o => hullAt(o, o.pos, o.hdg));
    if (by.length) { let h = t.hdg; for (let k = 1; k < plan.pts.length; k++) { const d = V.sub(plan.pts[k - 1], plan.pts[k]); if (V.len(d) > 0.5) { const w = plan.fwdFrom !== undefined && k > plan.fwdFrom ? hdgOf(V.mul(d, -1)) : hdgOf(d); h = w; } const H = hullAt(t, plan.pts[k], h); if (by.some(B => { const g = hullGap(H, B); return g < 5 && g < hullGap(h0, B) - 1; })) return false; } } }
  // nothing taxiing is about to go through where it is pushed to
  { const P = plan.pts.filter((q, k) => k % 3 === 0 || k === plan.pts.length - 1).map((q, k, a) => hullAt(t, q, k === a.length - 1 ? plan.hdg : t.hdg)).slice(1);
    if (S.targets.some(o => o !== t && o.role !== 'veh' && ['taxi', 'exit'].includes(o.phase) && o.path && V.dist(o.pos, plan.pts[plan.pts.length - 1]) < 1100 && ((!o.rampHeld && !o.hold && waitsFor(o) !== t && posesAhead(o, 700, 60).some(([, h]) => P.some(q => hullGap(h, q) < 18))) || P.some(q => hullGap(hullAt(o, o.pos, o.hdg), q) < 18)))) return false; }
  let mx = null; const myExit = () => mx || (mx = exitPathOf({ phase: 'ready', pos: plan.pts[plan.pts.length - 1], hdg: plan.hdg, nose: plan.nose, of: t }));
  // Ramp looks as far ahead as a push takes: back, engines started and out is five minutes or so, and an arrival comes about 10,000 ft in that time, one still landing as well. One that would
  // meet it goes in first. A push that has waited six minutes goes in front of one still a good way off; one that is waiting outside, or as good as there, is let in
  // whatever the push has waited. After fifteen minutes only one that has been standing there does so.
  const firstIn = o_ => { const o = comingIn(o_);
    const held = o.rampHeld || o._hold0 !== undefined, soon = !t._pw0 || S.t - t._pw0 < 360, late = t._pw0 && S.t - t._pw0 > 900, since = Math.min(o.rampHeld ? o.rampHeld.since : 1e12, o._hold0 ?? 1e12), way = soon ? 10000 : o.hold && held ? 9000 : 4000;
    if (o.role === 'arr' && o.phase === 'taxi' && o.path && o.rampFrom > o.pi && pathRemainingTo(o, o.rampFrom) + (o.lead || 0) < way && (!late || (held && S.t - since > 45)) && o.gateDest !== t.gate && !(o.gateDest && t.gate && (t.gate.blocks || []).includes(o.gateDest.id))) {
      const no = () => { if (!t._pw0) t._pw0 = S.t; return true; };
      if (o.gateDest && t.gate && o.gateDest.term === t.gate.term && V.dist(G.nodes[o.gateDest.node], G.nodes[t.gate.node]) < 320) return no();    // a push right beside its stand holds it out as well
      const theirs = o.path.slice(Math.max(o.rampHoldK, o.pi + 1)); let end = theirs.length; for (let k = Math.max(o.rampFrom, 0); k < (o.pathKinds || []).length; k++) if (!['lane', 'stand'].includes(o.pathKinds[k])) { end = k + 1 - Math.max(o.rampHoldK, o.pi + 1); break; }
      const w = theirs.slice(0, Math.max(0, end)); if (w.length > 1 && (polyNear(plan.pts, w, 150) || polyOppose(myExit(), w, 60) || (sameRamp(t.gate, o.gateDest) && polyNear(w, myExit(), 150)))) return no();    // the same test that would hold it out
    } return false; };
  for (const o of S.targets) {
    if (o !== t && (o.phase === 'final' || o.phase === 'rollout')) { if (firstIn(o)) return false; continue; }
    if (o === t || o.role === 'veh' || ['gone', 'final', 'climb', 'goaround', 'atgate', 'parked', 'takeoff', 'rollout'].includes(o.phase)) continue;
    if (justPushed(o) || comingOut(o)) { // another one coming out: not onto its spot, not nose to nose with it
      if (near(o.pos, 260) || (o.push && near(o.push.pts[o.push.pts.length - 1], 260))) return false;
      if (polyOppose(myExit(), exitPathOf(o), 60)) return false;
      // one of the long pushes, this or that one: the whole of its way back is kept clear, not only where it ends
      if (o.push && !o.push.done && (plan.long || o.push.long) && polyNear(o.push.pts.slice(o.push.i), plan.pts, 190)) return false;
      if (plan.long && (polyNear(exitPathOf(o), plan.pts, 170))) return false; if (o.push && o.push.long && polyNear(myExit(), o.push.pts.slice(o.push.i), 170)) return false;
      if (justPushed(o)) continue;
    }
    if (near(o.pos, 330)) return false;
    if (o.path) { let d = 0; for (let k = o.pi + 1; k < o.path.length && d < 3000; k++) { d += V.dist(o.path[k - 1], o.path[k]); if (near(o.path[k], 150)) return false; } }
    if (firstIn(o)) return false;
    // heading for a stand along our way out and already too close to be held outside
    if (o.path && o.parking && o.rampFrom >= 0 && (o.pi >= o.rampHoldK || pathRemainingTo(o, o.rampHoldK + 1) - 220 < 450)) {
      const theirs = o.path.slice(Math.max(o.rampHoldK, o.pi + 1));
      if (theirs.length > 1 && (polyNear(theirs, myExit(), 150) || polyNear(plan.pts, theirs, 150))) return false;
    }
  }
  return true;
}
function startPush(t, dir) {
  const plan = pushPlan(t, dir);
  t.push = { pts: plan.pts, i: 0, hdg: plan.hdg, node: plan.node, done: false, kt: plan.long ? 3.2 + Math.random() * 0.8 : 1.9 + Math.random() * 1.2, fwdFrom: plan.fwdFrom, nose: plan.nose, long: plan.long };
  t.phase = 'push'; t.gs = 0; t.trail = [];
}
function stepPush(t, dt) {
  const P = t.push;
  if (!P.done) {            // the tug stops for anything in the way, moving or not
    if (S.t >= (P.lookAt || 0)) { P.lookAt = S.t + 0.5; const k = Math.min(P.i + 1, P.pts.length - 1), d = V.sub(P.pts[k], t.pos), L = V.len(d) || 1, q = V.add(t.pos, V.mul(d, 14 / L)), h0 = hullAt(t, t.pos, t.hdg), h1 = hullAt(t, q, t.hdg);
      P.stop = S.targets.some(o => { if (o === t || !onGround(o) || V.dist(o.pos, t.pos) > 420) return false; const H = hullAt(o, o.pos, o.hdg), a = hullGap(h0, H), b = hullGap(h1, H), pad = o.phase === 'parked' || o.phase === 'atgate' ? (P.tight && P.tight.o === o ? P.tight.pad : 5) : 18; if (o.role === 'veh' && a < 12) vehBail(o, t); if (b < pad && b < a - 0.3) { if (o.role === 'veh') vehBail(o, t); P.by = o; return true; } return false; }); }
    if (P.stop) {
      t.gs = 0; P.held = (P.held || 0) + dt; const wall = P.by && (P.by.phase === 'parked' || P.by.phase === 'atgate');
      if (wall) { P.wall = P.wallBy === P.by ? (P.wall || 0) + dt : 0; P.wallBy = P.by; if (P.wall > 45) P.tight = { o: P.by, pad: P.wall > 90 ? -15 : 0 }; }      // tight past a parked one: on at a walk with wing walkers
      if (P.held > 20 && !P.back && !wall) { const w = S.targets.find(o => o.role !== 'veh' && o.gs < 0.3 && waitsFor(o) === t); if (w) { P.back = true; P.backs = (P.backs || 0) + 1; P.backFor = w; P.backAt = S.t; } }      // that one is waiting for this: the tug takes it back in a little
      if (!P.back) return;
    } else if (!P.back) P.held = 0;
    if (P.back) {
      const F = P.backs > 1 && P.backFor, firm = F && S.t - P.backAt < 300 && onGround(F) && F.phase === 'taxi' && V.dist(F.pos, t.pos) < 650 && P.pts.some(q => alongRoute(F, q, 900, 120) !== null);      // a second time: right back, and it stays there until that one is past
      const goBy = firm || S.targets.some(o => o.role !== 'veh' && V.dist(o.pos, t.pos) < 420 && (o.gs > 0.5 || waitsFor(o) === t));
      if (!goBy) { P.back = false; P.held = 0; return; }
      const wait = (!firm && S.targets.some(o => o.role !== 'veh' && o.gs > 0.5 && V.dist(o.pos, t.pos) < 420)) || (P.fwdFrom !== undefined && P.i > P.fwdFrom);
      if (wait) { t.gs = 0; return; }
      const q = P.pts[P.i], d = V.sub(q, t.pos), L = V.len(d), mv = 2 * KT * dt; t.gs = 2;
      if (L <= mv) { t.pos = q.slice(); if (P.i > 0) P.i--; else { t.gs = 0; return; } } else t.pos = V.add(t.pos, V.mul(d, mv / L));
      if (P.i > 1) { const w = hdgOf(V.sub(P.pts[P.i - 1], P.pts[P.i + 1] || P.pts[P.i])), da = angDiff(t.hdg, w); t.hdg = (t.hdg + Math.sign(da) * Math.min(Math.abs(da), 4 * dt) + 360) % 360; }
      return;
    }
  }
  if (!P.done) {
    const pulling = P.fwdFrom !== undefined && P.i >= P.fwdFrom;
    if (pulling && !P.turned) {   // the push is over: stopped, nose brought round toward the point, a short wait, then the tug pulls
      t.gs = 0; const da0 = angDiff(t.hdg, hdgOf(V.sub(P.pts[Math.min(P.i + 2, P.pts.length - 1)], P.pts[P.i])));
      if (Math.abs(da0) > 1) { t.hdg = (t.hdg + Math.sign(da0) * Math.min(Math.abs(da0), 4 * dt) + 360) % 360; return; }
      if (!P.pullAt) P.pullAt = S.t + 15 + Math.random() * 20;
      if (S.t < P.pullAt) return; P.turned = true;
    }
    t.gs = Math.min(pulling ? P.kt + 1.5 : P.kt, t.gs + 0.5 * dt);   // tugs push at 2 to 3 kt, and pull a little quicker
    let mv = t.gs * KT * dt;
    while (mv > 0 && P.i < P.pts.length - 1) {
      if (P.fwdFrom !== undefined && P.i === P.fwdFrom && !P.turned) break;
      const d = V.sub(P.pts[P.i + 1], t.pos), dl = V.len(d);
      if (dl <= mv) { t.pos = P.pts[P.i + 1].slice(); P.i++; mv -= dl; } else { t.pos = V.add(t.pos, V.mul(d, mv / dl)); mv = 0; }
    }
    if (P.pts.length > 2 && P.i < P.pts.length - 1) { // tail first: the nose points back along the path
      const fw = P.fwdFrom !== undefined && P.i >= P.fwdFrom, i2 = fw ? Math.min(P.i + 2, P.pts.length - 1) : Math.min(P.i + 2, P.fwdFrom === undefined ? P.pts.length - 1 : P.fwdFrom);
      const want = fw ? hdgOf(V.sub(P.pts[i2], P.pts[P.i])) : hdgOf(V.sub(P.pts[Math.max(P.i, 0)], P.pts[i2])), da = angDiff(t.hdg, want);
      t.hdg = (t.hdg + Math.sign(da) * Math.min(Math.abs(da), 4 * dt) + 360) % 360;
    }
    if (P.i >= P.pts.length - 1) { P.done = true; t.gs = 0; }
    return;
  }
  const da = angDiff(t.hdg, P.hdg);
  if (Math.abs(da) > 1) { t.hdg = (t.hdg + Math.sign(da) * Math.min(Math.abs(da), 6 * dt) + 360) % 360; return; }
  t.hdg = P.hdg;
  // tug off and engines started: about two to five minutes between the end of the push and moving under own power
  if (!P.readyAt) P.readyAt = S.t + (t.tow ? 3 + Math.random() * 4 : 110 + Math.random() * 180);
  if (S.t < P.readyAt) return;
  t.phase = 'ready'; t.node = P.node; t.pushed = P.node === undefined; t.push = null; t.atGate = false; t.suNose = P.nose ? { nose: P.nose, at: t.pos.slice() } : null;
  if (t.tow) { if (!towInRamp(t) && !rampOut(t)) towCall(t); }
  else if (t.rampPush) { if (!rampOut(t)) radio(t.cs, `${callUp(t, 'Ground')}, ${termSay(t.term)} ramp, ready to taxi${withAtis()}.`); }
  else radio(t.cs, `${t.cs}, push complete, ready to taxi${withAtis()}.`);
}
// Ground's control starts where the ramp meets the taxiways (the dashed line on the airport diagram). An aircraft that pushed
// with ramp control taxis to that line by itself and calls Ground as it comes up to it: some call early, some as they stop.
// Cleared before it gets there, it keeps rolling; otherwise it holds short of the taxiway.
const halfSpan = t => (t.cat === 'A' ? 131 : t.heavy ? 106 : /^(CRJ|E1[3-9]|E75|E17|E45|AT7|DH8)/.test(t.type || '') ? 45 : 59);
const halfLen = t => (t.cat === 'A' ? 119 : t.heavy ? 105 : /^(CRJ|E1[3-9]|E75|E17|E45|AT7|DH8)/.test(t.type || '') ? 52 : (GENAV.types || []).includes(t.type) ? (DIMS[t.type] ? DIMS[t.type][1] : 66) / 2 : 64);
// A tow that never leaves the ramp (a gate to the hard stands behind it): ramp control has it all the way, and Ground hears nothing.
function towInRamp(t) {
  const spec = parseTaxiDest(t, ''), r = spec && !spec.err ? buildTaxi(t, spec) : null; if (!r || r.err || !r.kinds || r.kinds.includes('twy')) return false;
  applyTaxi(t, spec, r); t.pushedOut = false; return true;
}
function rampOut(t) {
  const spec = parseTaxiDest(t, t.rwy || ''); if (!spec || spec.err) return false;
  const r = buildTaxi(t, spec); if (!r || r.err || !r.kinds) return false;
  const kb = r.kinds.findIndex(k => k === 'twy'); if (kb < 1) return false;
  // Short of the taxiways, the nose 150 ft from the centreline and the wings clear of whatever is passing there. That is measured square to the
  // taxiway, not along the way out: some ramp lines run beside the taxiway for a while before they join it.
  const near = G.edges.filter(e => e.kind === 'twy' && e.name && !e.rwy && e.pts.some(p => V.dist(p, r.pts[kb]) < 1500)), hl = hlOf(t), hs = hsOf(t);
  const to = q => near.map(e => { let m = 1e9; for (let k = 0; k + 1 < e.pts.length; k++) m = Math.min(m, segGap(e.pts[k], e.pts[k + 1], q, q)); return m; });
  const gaps = (q, f) => { const N = to(V.add(q, V.mul(f, hl))), A_ = to([q[0] - f[1] * hs, q[1] + f[0] * hs]), B_ = to([q[0] + f[1] * hs, q[1] - f[0] * hs]); return near.map((e, i) => Math.min(N[i] - 150, Math.min(A_[i], B_[i]) - 130)); };
  const g0 = gaps(t.pos, dirOf(t.hdg)); let n = 0, end = null;
  for (let k = 0; k < kb && !end; k++) { const L = V.dist(r.pts[k], r.pts[k + 1]); if (L < 1) { n = k + 1; continue; } const f = V.mul(V.sub(r.pts[k + 1], r.pts[k]), 1 / L);
    for (let d = 0; d <= L; d += 12) { const g = gaps(V.add(r.pts[k], V.mul(f, d)), f); if (g.some((x, i) => x < 0 && x < g0[i] - 5)) { end = V.add(r.pts[k], V.mul(f, Math.max(0, d - 12))); n = k + 1; break; } } }
  if (!end) { n = kb; end = r.pts[kb].slice(); }
  const pts = [...r.pts.slice(0, n), end]; let len = 0; for (let k = 0; k + 1 < pts.length; k++) len += V.dist(pts[k], pts[k + 1]);
  if (pts.length < 2 || len < 120) return false;                    // it pushed back to the line as it is: it calls from where it stands
  const exit = r.names.slice(kb).find(Boolean) || '';
  setPath(t, { pts, names: r.names.slice(0, pts.length), kinds: r.kinds.slice(0, pts.length), pushedOut: r.pushedOut });
  t.phase = 'taxi'; t.stopReason = ''; t.hold = false; t.rampSelf = { exit, callAt: Math.random() < 0.25 ? 0 : 80 + Math.random() * Math.min(520, len - 60), called: false };
  return true;
}
function rampCall(t) { const o = t.rampSelf; if (!o || o.called) return; o.called = true; if (t.tow) { towCall(t, o.exit); return; } 
  // where it is and the ATIS it has: "Alpha 12, short of Alpha, with Victor"
  const e = o.exit || '', on = e.replace(/\d+$/, ''), spot = e && on !== e && TWY_NAMES.has(on) ? `${t.gs > 1 && Math.random() < 0.5 ? 'coming up on ' : ''}${phon(e)}, short of ${phon(on)}` : `${termSay(t.term)} ramp${e ? ', short of ' + phon(e) : ''}`, w = withAtis();
  radio(t.cs, `${callUp(t, 'Ground')}, ${spot}, ${w ? anyOf('ready to taxi', 'taxi', '') + w : ' ready to taxi'}.`.replace(/, +/g, ', ')); }
// After a real push the aircraft sits on the taxilane, nose toward the way out. It leaves forward: the route starts at
// the first point ahead of the nose and may not double back past the tail.
const PUSH_NODES = new Set((AP.gates || []).map(g => g.push));
function forwardStart(t) { // t: anything with pos and hdg
  const f = dirOf(t.hdg); let best = -1, bs = 1e18;
  G.nodes.forEach((q, n) => {
    // not the spur behind someone else's stand (a push node that a lane runs through is a junction like any other)
    if (spur(n) || (PUSH_NODES.has(n) && G.adj[n].filter(ei => okEdgeBase(G.edges[ei])).length < 2) || !G.adj[n].some(ei => okEdgeBase(G.edges[ei]))) return;
    const d = V.sub(q, t.pos), dl = V.len(d); if (dl > 500) return;
    const al = d[0] * f[0] + d[1] * f[1], side = Math.abs(d[0] * f[1] - d[1] * f[0]);
    const sc = dl + 3 * side + (al < 15 ? 2000 : 0); if (sc < bs) { bs = sc; best = n; }
  });
  // Standing on a line and facing along it (nose on a start-up point of a charted lane): it goes on along that line to its end,
  // however far that junction is, and the way there follows the line's own bends.
  let lead = null;
  { let bd = 8, be = null, bj = 0, bq = null;
    for (const own of [false, true]) for (const e of be ? [] : G.edges) { if ((spur(e.a) || spur(e.b)) !== own) continue; if (!okEdgeBase(e) || (e.kind !== 'lane' && e.kind !== 'twy')) continue;
      for (let j = 0; j + 1 < e.pts.length; j++) { const a = e.pts[j], b = e.pts[j + 1], ab = [b[0] - a[0], b[1] - a[1]], L = ab[0] * ab[0] + ab[1] * ab[1]; if (L < 1) continue;
        const u = Math.max(0, Math.min(1, ((t.pos[0] - a[0]) * ab[0] + (t.pos[1] - a[1]) * ab[1]) / L)), q = [a[0] + ab[0] * u, a[1] + ab[1] * u], d = V.dist(q, t.pos);
        if (d < bd && Math.abs(ab[0] * f[0] + ab[1] * f[1]) / Math.sqrt(L) > 0.6) { bd = d; be = e; bj = j; bq = q; } } }
    if (be) { const a = be.pts[bj], b = be.pts[bj + 1], fwd = (b[0] - a[0]) * f[0] + (b[1] - a[1]) * f[1] > 0;
      const rest = fwd ? be.pts.slice(bj + 1, be.pts.length - 1) : be.pts.slice(1, bj + 1).reverse(), end = fwd ? be.b : be.a;
      if (V.dist(G.nodes[end], t.pos) > 20 && !spur(end)) { best = end; lead = rest.filter(q => V.dist(q, t.pos) > 6).map(q => q.slice()); } } }
  const block = new Set();
  for (const e of G.edges) {
    if (!okEdgeBase(e)) continue;
    const a = G.nodes[e.a], b = G.nodes[e.b]; if (V.dist(a, t.pos) > 450 && V.dist(b, t.pos) > 450) continue;
    const m = [(a[0] + b[0]) / 2 - t.pos[0], (a[1] + b[1]) / 2 - t.pos[1]];
    // a taxiway that only passes beside the ramp is not a way back: coming out facing west, it may turn right and go east on it
    if (m[0] * f[0] + m[1] * f[1] < -25 && e.a !== best && e.b !== best && !(e.kind === 'twy' && !polyNear([t.pos], e.pts, 60))) block.add(e.i);
  }
  // nor straight back from that junction along the line it came up (it would turn round on the spot there)
  if (best >= 0 && V.dist(G.nodes[best], t.pos) > 40) { const w = V.norm(V.sub(t.pos, G.nodes[best]));
    for (const ei of G.adj[best]) { const e = G.edges[ei]; if (!okEdgeBase(e)) continue; const pe = edgePts(e, best), v = V.norm(V.sub(pe[Math.min(pe.length - 1, 1)], pe[0])); if (v[0] * w[0] + v[1] * w[1] > 0.85) block.add(ei); } }
  // the least of it, for a ramp whose way out goes round a loop and passes behind it again: only the line under its own tail
  const tight = new Set([...block].filter(i => { const e = G.edges[i]; if (e.a === best || e.b === best) return true; const p = V.sub(t.pos, V.mul(f, 60)), q = V.sub(t.pos, V.mul(f, 200)); return polyNear([p, q], e.pts, 35); }));
  return { from: best, block, lead, tight };
}

// ---------------------------------------------------------------- safety logic
// hold bars: an aircraft landing or departing on the runway (CRC ASDE-X). A crossing or a line up doesn't count.
// The docs give no distance for a landing; short final inside half a mile is used here.
const HOLD_BAR_NM = 1.0;   // an arrival this close to its threshold lights the runway's hold bars (the safety logic's own mile)
function rwyInUse(t, r) {
  if (t.role === 'veh' || !t.rwy || !r.ids.includes(t.rwy)) return false;
  if (t.phase === 'takeoff' || t.phase === 'rollout') return inPoly(t.pos, r.poly);
  return t.phase === 'final' && V.dist(t.pos, RWYEND[t.rwy].thr) < HOLD_BAR_NM * NM;
}
// the hold bars of that runway, as the display shows them: what a crew at the hold line sees as red lights on the runway ahead
const barsLit = (r, not) => S.slOn && S.targets.some(o => o !== not && rwyInUse(o, r));
// For lining up: only traffic that still has to come past the place where it would go on counts (the one just gone by has cleared the lights there)
function barsAhead(t, r, at) {
  if (!S.slOn) return false;
  return S.targets.some(o => { if (o === t || !rwyInUse(o, r)) return false; const d = RWYEND[o.rwy].dir; return (at[0] - o.pos[0]) * d[0] + (at[1] - o.pos[1]) * d[1] > -50; });
}
// past the hold line on its way over a runway: committed, it does not stop any more
const crossingNow = (o, r) => (o.phase === 'taxi' || o.phase === 'veh') && !!o.rwyEntries && !!o.path && o.gs > 1 && o.rwyEntries.some(en => en.rwy === r && en.k > o.pi && clearedFor(o, r) && pathRemainingTo(o, en.k, en.at) - holdBack(o, en) < -8 && pathRemainingTo(o, en.k, en.at) > -60);
function onRunway(t, r) { return t.phase !== 'final' && t.phase !== 'climb' && t.phase !== 'goaround' && t.alt < 50 && inPoly(t.pos, r.poly); }
// where runways cross
const RWY_X = [];
for (let i = 0; i < RWY.length; i++) for (let j = i + 1; j < RWY.length; j++) {
  const [a, b] = RWY[i].ends, [c, d] = RWY[j].ends, den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]); if (!den) continue;
  const u = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den, w = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
  if (u > 0 && u < 1 && w > 0 && w < 1) RWY_X.push({ a: RWY[i], b: RWY[j], p: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u] });
}
function safetyLogic() {
  if (!S.slOn) { S.alerts = []; return; }
  const found = [];
  const eligible = S.targets.filter(t => !t.inhib && t.phase !== 'gone');
  for (const t of eligible) {
    if (t.phase === 'final') {
      const end = RWYEND[t.rwy];
      const d = V.dist(t.pos, end.thr);
      if (d > 1.0 * NM) continue;
      if (end.rwy.closed) found.push({ rwy: end.id, ids: [t], msg: 'CLOSED RWY, GO AROUND', key: 'c' + t.cs, arr: true });
      const occ = eligible.filter(o => o !== t && onRunway(o, end.rwy));
      // a departure already well down the runway is not a conflict
      const conf = occ.filter(o => !(o.phase === 'takeoff' && o.gs > 80));
      if (conf.length) found.push({ rwy: end.id, ids: [t, ...conf], msg: 'RWY OCCUPIED, GO AROUND', key: 'o' + t.cs, arr: true });
    } else if (t.phase === 'takeoff' && t.gs > 30) {
      const end = RWYEND[t.rwy];
      if (end.rwy.closed) found.push({ rwy: end.id, ids: [t], msg: 'CLOSED RWY', key: 'd' + t.cs });
      const ahead = eligible.filter(o => o !== t && onRunway(o, end.rwy) &&
        ((o.pos[0] - t.pos[0]) * end.dir[0] + (o.pos[1] - t.pos[1]) * end.dir[1]) > 0);
      if (ahead.length) found.push({ rwy: end.id, ids: [t, ...ahead], msg: 'RWY OCCUPIED', key: 'D' + t.cs });
    } else if ((t.phase === 'taxi' || t.phase === 'lineup') && t.alt < 50) {
      const r = runwayAt(t.pos); if (!r) continue;
      const fast = eligible.filter(o => o !== t && onRunway(o, r) && o.gs > 40 && !(['takeoff', 'rollout'].includes(o.phase) && o.rwy && !r.ids.includes(o.rwy)));      // one rolling through where another runway crosses is not using this one
      if (fast.length) found.push({ rwy: r.ids.join('/'), ids: [t, ...fast], msg: 'TAXI ONTO OCCUPIED RWY', key: 'T' + t.cs });
    }
  }
  // converging runways: an arrival inside a mile and another arrival or a departure on a crossing runway, both due at the crossing within 20 seconds
  const toX = (t, p) => { const e = RWYEND[t.rwy], ahead = (p[0] - t.pos[0]) * e.dir[0] + (p[1] - t.pos[1]) * e.dir[1]; return ahead > 0 && t.gs > 40 ? V.dist(t.pos, p) / (t.gs * KT) : null; };
  const moving = eligible.filter(t => t.rwy && RWYEND[t.rwy] && ((t.phase === 'final' && V.dist(t.pos, RWYEND[t.rwy].thr) < 1.0 * NM) || (t.phase === 'takeoff' && t.gs > 30)));
  for (const x of RWY_X) for (const A of moving) for (const B of moving) {
    const ra = RWYEND[A.rwy].rwy, rb = RWYEND[B.rwy].rwy;
    if (A === B || A.phase !== 'final' || !((ra === x.a && rb === x.b) || (ra === x.b && rb === x.a))) continue;
    if (B.phase === 'final' && A.cs > B.cs) continue;   // two arrivals make one alert
    const ta = toX(A, x.p), tb = toX(B, x.p);
    if (ta !== null && tb !== null && Math.abs(ta - tb) < 20) found.push({ rwy: `${A.rwy} ${B.rwy}`, ids: [A, B], msg: 'CONVERGING RWYS, GO AROUND', key: 'x' + A.cs + B.cs, arr: true });
  }
  const before = new Set(S.alerts.map(a => a.key));
  S.alerts = found.slice(0, 5).map(a => { const old = S.alerts.find(o => o.key === a.key); a.silenced = old ? old.silenced : false; return a; });
  if (S.alerts.some(a => !before.has(a.key))) beep.start();
  if (!S.alerts.some(a => !a.silenced)) beep.stop();
}

// ---------------------------------------------------------------- audio
const beep = (() => {
  let ctx = null, timer = null;
  const tone = (f, at, d) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.06 * S.vol / 99, at + 0.01);
    g.gain.setValueAtTime(0.06 * S.vol / 99, at + d - 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + d);
    o.start(at); o.stop(at + d + 0.02);
  };
  const play = () => { if (!ctx) return; const n = ctx.currentTime; tone(880, n, 0.18); tone(660, n + 0.22, 0.18); tone(880, n + 0.44, 0.18); };
  return {
    once() { this.unlock(); if (ctx) { const n = ctx.currentTime; tone(620, n, 0.14); tone(620, n + 0.2, 0.14); } },
    unlock() { if (!ctx) try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } },
    start() { this.unlock(); if (timer) return; play(); timer = setInterval(play, 1500); },
    stop() { clearInterval(timer); timer = null; },
    test() { this.unlock(); play(); },
  };
})();

// ---------------------------------------------------------------- display state
const PREF = () => ({
  range: 58, rot: 31, center: [AP.view.center[0], AP.view.center[1]], night: false,
  brite: { hold: 95, mvmt: 95, bkg: 95, track: 95, db: 95, lists: 95, tma: 95, tmt: 95, dcb: 95 },
  chr: { db: 2, dcb: 2, coast: 2, temp: 2, prev: 2 },
  vector: false, vlen: 5, ldr: 2, ldrDir: 9, dbOn: true, full: true,
  fields: { alt: false, type: true, sensors: false, cat: false, fix: true, vel: false, sp: true },
  hist: false, hlen: 7, coast: true, prevPos: null, coastPos: null, alertPos: null,
  dcbPos: 'top', wins: [], act: null, dbAreas: [], twr: Object.fromEntries(TWR_POS.map(p => [p.id, true])),
});
let P = PREF();
// toolbar options: the map aids and window settings, kept between runs
const OPT = { ops: true, tows: true, twyNames: false, gateNames: false, aid: '', cat2: false, showDcb: true, msgs: true, noMouse: false, msgPos: null, rdrFaa: true, liveWx: true, crew: true, slips: true, flow: true };
try { Object.assign(OPT, JSON.parse(localStorage.getItem(KEEP('asdex.opt')) || '{}')); } catch (e) { }
if (OPT.win && OPT.win.stand) OPT.win.stand.open = false;   // the stand editor never opens by itself
const saveOpt = () => { try { localStorage.setItem(KEEP('asdex.opt'), JSON.stringify(OPT)); } catch (e) { } };
S.temp = [];   // temporary map data: closed and restricted areas, text
const undoStack = [];
const saveUndo = () => { undoStack.push(JSON.stringify(P)); if (undoStack.length > 30) undoStack.shift(); };
S.slOn = true; S.vol = 99;

// sampled from the CRC ASDE-X documentation screenshots
const COLORS = {
  day: { bkg: [38, 90, 112], twy: [45, 45, 45], apron: [70, 70, 70], bldg: [96, 96, 96], rwy: [0, 0, 0] },
  night: { bkg: [57, 57, 57], twy: [21, 36, 73], apron: [27, 51, 90], bldg: [39, 59, 95], rwy: [0, 0, 0] },
};
const DB_GREEN = [78, 222, 78];
const rgb = (c, b) => { const f = b === undefined ? 1 : Math.max(0.05, b / 95); return `rgb(${Math.min(255, c[0] * f) | 0},${Math.min(255, c[1] * f) | 0},${Math.min(255, c[2] * f) | 0})`; };

// ---------------------------------------------------------------- canvas
const cv = document.getElementById('scope');
let ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
const DCB_T = () => (P.chr.dcb === 1 ? 50 : P.chr.dcb === 2 ? 60 : 70);     // thickness along the top or bottom
const DCB_SIDE = () => (P.chr.dcb === 1 ? 108 : P.chr.dcb === 2 ? 122 : 136); // width down the left or right
function resize() {
  DPR = (cv.ownerDocument.defaultView || window).devicePixelRatio || 1;
  W = cv.clientWidth; H = cv.clientHeight;
  cv.width = W * DPR; cv.height = H * DPR;
}
window.addEventListener('resize', resize);
function dcbRect() {
  if (!OPT.showDcb) return [0, 0, 0, 0];
  const p = P.dcbPos, t = DCB_T(), w = DCB_SIDE();
  return p === 'bottom' ? [0, H - t, W, t] : p === 'left' ? [0, 0, w, H] : p === 'right' ? [W - w, 0, w, H] : [0, 0, W, t];
}
function mapRect() {
  const d = dcbRect(), p = P.dcbPos; if (!OPT.showDcb) return [0, 0, W, H];
  return p === 'bottom' ? [0, 0, W, H - d[3]] : p === 'left' ? [d[2], 0, W - d[2], H] : p === 'right' ? [0, 0, W - d[2], H] : [0, d[3], W, H - d[3]];
}
const DCB_H = () => mapRect()[1];
// A view is the main map or one of up to four secondary windows inset over it, each with its own centre, range and rotation.
let VW = null;
function mainVW() { const m = mapRect(); return { x: m[0], y: m[1], w: m[2], h: m[3], v: P, main: true }; }
function winVW(i) { const m = mapRect(), w = P.wins[i]; return { x: m[0] + w.x, y: m[1] + w.y, w: w.w, h: w.h, v: w, i }; }
const cur = () => VW || mainVW();
const AV = () => (P.act !== null && P.wins[P.act]) ? P.wins[P.act] : P;   // the active window's view, for RANGE, ROTATE and MAP RPOS
function winFits(i) { const m = mapRect(), w = P.wins[i]; return w.x >= 0 && w.y >= 0 && w.x + w.w <= m[2] && w.y + w.h <= m[3]; }
function viewAt(x, y) {
  for (let i = P.wins.length - 1; i >= 0; i--) { if (!winFits(i)) continue; const v = winVW(i); if (x >= v.x && x < v.x + v.w && y >= v.y && y < v.y + v.h) return v; }
  return mainVW();
}
function scale() { const c = cur(); return Math.min(c.w, c.h) / (c.v.range / 18 * NM); } // px per ft
function toScr(p) {
  const c = cur(), s = scale(), a = -c.v.rot * Math.PI / 180;
  const dx = p[0] - c.v.center[0], dy = p[1] - c.v.center[1];
  const rx = dx * Math.cos(a) - dy * Math.sin(a), ry = dx * Math.sin(a) + dy * Math.cos(a);
  return [c.x + c.w / 2 + rx * s, c.y + c.h / 2 - ry * s];
}
function toWorld(x, y) {
  const c = cur(), s = scale(), a = c.v.rot * Math.PI / 180;
  const rx = (x - c.x - c.w / 2) / s, ry = -(y - c.y - c.h / 2) / s;
  return [c.v.center[0] + rx * Math.cos(a) - ry * Math.sin(a), c.v.center[1] + rx * Math.sin(a) + ry * Math.cos(a)];
}
function polyPath(pts) { ctx.beginPath(); pts.forEach((p, i) => { const q = toScr(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); }

const FONT = 'ASDEFont, "DejaVu Sans Mono", Menlo, Consolas, monospace';
function draw() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const C = P.night ? COLORS.night : COLORS.day;
  ctx.fillStyle = rgb(C.bkg, P.brite.bkg); ctx.fillRect(0, 0, W, H);
  VW = null; drawMap(mainVW(), C);
  P.wins.forEach((w, i) => {
    if (!winFits(i)) return;   // a window the display no longer has room for is hidden
    const vw = winVW(i); VW = vw; drawMap(vw, C); VW = null;
    ctx.strokeStyle = P.act === i ? 'rgb(60,220,60)' : 'rgb(150,150,150)'; ctx.lineWidth = 2; ctx.strokeRect(vw.x + 1, vw.y + 1, vw.w - 2, vw.h - 2);
  });
  if (pending && pending.need === 'corner' && pending.p1 && mouse) { ctx.strokeStyle = 'rgb(60,220,60)'; ctx.lineWidth = 1; ctx.strokeRect(pending.p1[0], pending.p1[1], mouse[0] - pending.p1[0], mouse[1] - pending.p1[1]); }
  drawLists();
  drawDCB();
}
function drawMap(vw, C) {
  const s = scale();
  ctx.save();
  ctx.beginPath(); ctx.rect(vw.x, vw.y, vw.w, vw.h); ctx.clip();
  if (!vw.main) { ctx.fillStyle = rgb(C.bkg, P.brite.bkg); ctx.fillRect(vw.x, vw.y, vw.w, vw.h); }
  // pavement from the FAA diagram
  ctx.fillStyle = rgb(C.twy, P.brite.mvmt);
  for (const a of AP.pavement || []) {
    if (Array.isArray(a[0][0])) { // a polygon with holes: outline first, then the grass islands
      ctx.beginPath();
      for (const r of a) { r.forEach((p, i) => { const q = toScr(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath(); }
      ctx.fill('evenodd');
    } else { polyPath(a); ctx.fill(); }
  }
  // pads past the runway ends aren't part of the scope's map
  ctx.fillStyle = rgb(C.bkg, P.brite.bkg);
  for (const a of AP.pads || []) { polyPath(a); ctx.closePath(); ctx.fill(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.5; ctx.stroke(); }
  // ramps and buildings (non-movement)
  ctx.fillStyle = rgb(C.apron, P.brite.bkg);
  for (const rings of AP.aprons) { // outline first, then any holes
    ctx.beginPath();
    for (const r of rings) { r.forEach((p, i) => { const q = toScr(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath(); }
    ctx.fill('evenodd');
  }
  ctx.fillStyle = rgb(C.bldg, P.brite.bkg);
  for (const b of AP.buildings) { polyPath(b); ctx.fill(); }
  // taxiways (movement area)
  ctx.strokeStyle = rgb(C.twy, P.brite.mvmt); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const tw of AP.taxiways) { ctx.lineWidth = Math.max(1.5, tw.width * s); polyPath(tw.pts); ctx.stroke(); }
  for (const a of AP.mvmtPolys || []) { ctx.fillStyle = rgb(C.twy, P.brite.mvmt); polyPath(a); ctx.fill(); }
  // training aid from Settings, Display: one aircraft's taxi chart laid over the taxiways, in the chart's own colours
  const aid = (AP.aids || {})[OPT.aid];
  if (aid) {
    const lay = (list, col) => {
      ctx.strokeStyle = col; ctx.lineWidth = Math.max(3, 75 * s); ctx.lineCap = 'butt'; ctx.beginPath();
      for (const l of list) for (let k = 0; k < l.length; k += 2) { const q = toScr([l[k], l[k + 1]]); k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }
      ctx.stroke(); ctx.lineCap = 'round';
    };
    lay(aid.ok, 'rgba(70,200,80,0.40)'); lay(aid.cond, 'rgba(255,170,50,0.62)');
    lay(aid.cat, OPT.cat2 ? 'rgba(200,65,40,0.75)' : 'rgba(255,170,50,0.62)'); lay(aid.no, 'rgba(200,65,40,0.75)');
  }
  // runways
  ctx.fillStyle = rgb(C.rwy);
  for (const r of RWY) { polyPath(r.poly); ctx.fill(); }
  if (aid && aid.turns) { ctx.strokeStyle = 'rgb(225,60,150)'; ctx.lineWidth = 1.5; for (const t of aid.turns) { const q = toScr(t); ctx.beginPath(); ctx.arc(q[0], q[1], 5, 0, 7); ctx.stroke(); } }
  if (OPT.twyNames) drawTwyNames();
  if (OPT.gateNames) drawGateNames();
  drawTemp();
  if (STAND.open) drawStands();
  // closed runway X's at both ends
  ctx.strokeStyle = rgb([235, 235, 235], P.brite.tma); ctx.lineWidth = 1.2;
  for (const r of RWY) if (r.closed) {
    const L = r.width * 2.2;
    for (const [e, sgn] of [[r.ends[0], 1], [r.ends[1], -1]]) {
      const d = V.mul(r.dir, sgn * L), n = V.mul([-r.dir[1], r.dir[0]], r.width / 2);
      const a1 = V.add(e, n), a2 = V.sub(e, n), b1 = V.add(V.add(e, d), n), b2 = V.sub(V.add(e, d), n);
      ctx.beginPath(); let q = toScr(a1); ctx.moveTo(q[0], q[1]); q = toScr(b2); ctx.lineTo(q[0], q[1]);
      q = toScr(a2); ctx.moveTo(q[0], q[1]); q = toScr(b1); ctx.lineTo(q[0], q[1]); ctx.stroke();
    }
  }
  // hold bars on occupied runways
  ctx.strokeStyle = rgb(DB_GREEN, P.brite.hold); ctx.lineWidth = 2;
  for (const r of RWY) {
    if (!S.targets.some(t => rwyInUse(t, r))) continue;
    for (const hb of r.holdBars) { polyPath(hb); ctx.stroke(); }
  }
  drawAreas();
  drawTargets();
  ctx.restore();
}

// stand numbers, at the nose end of each stand; close ones are left out until there is room to print them
function drawGateNames() {
  if (scale() < 0.035) return; ctx.font = `10px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = rgb([150, 200, 215], P.brite.tmt);
  const used = [], c = cur();
  for (const g of AP.gates) { if (isShut(g.term)) continue; const q = toScr(V.add(G.nodes[g.node], V.mul(dirOf(g.hdg), 70))); if (q[0] < c.x || q[0] > c.x + c.w || q[1] < c.y || q[1] > c.y + c.h) continue;
    const w = ctx.measureText(g.name).width / 2 + 2; if (used.some(u => Math.abs(u[0] - q[0]) < u[2] + w && Math.abs(u[1] - q[1]) < 10)) continue; used.push([q[0], q[1], w]); ctx.fillText(zero(g.name), q[0], q[1]); }
}
function drawTwyNames() {
  ctx.font = `11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = rgb([205, 205, 160], P.brite.tmt);
  const used = [];
  for (const [x, y, name] of AP.twyLabels || []) {
    const q = toScr([x, y]), c = cur(); if (q[0] < c.x || q[0] > c.x + c.w || q[1] < c.y || q[1] > c.y + c.h) continue;
    const w = ctx.measureText(name).width / 2 + 5;
    if (used.some(u => Math.abs(u[0] - q[0]) < u[2] + w && Math.abs(u[1] - q[1]) < 13)) continue;   // too close to one already printed
    used.push([q[0], q[1], w]); ctx.fillText(zero(name), q[0], q[1]);
  }
}
// temporary data: closed areas red, restricted areas yellow, both filled with parallel lines; text hangs off a star
function tempPath(pts) { ctx.beginPath(); pts.forEach((p, i) => { const q = toScr(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath(); }
function drawTemp() {
  const picked = pending && pending.sel;
  for (const it of S.temp) {
    if (it.hidden) continue;
    const on = picked && picked.has(it);
    if (it.kind === 'text') {
      const q = toScr(it.pos), col = on ? 'rgb(110,236,240)' : rgb([240, 240, 240], P.brite.tmt);
      ctx.fillStyle = col; ctx.beginPath();
      for (let k = 0; k < 10; k++) { const r = k % 2 ? 2.6 : 6.5, an = -Math.PI / 2 + k * Math.PI / 5; ctx.lineTo(q[0] + r * Math.cos(an), q[1] + r * Math.sin(an)); }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(q[0] + 5, q[1] - 5); ctx.lineTo(q[0] + 16, q[1] - 16); ctx.stroke();
      const fs = [0, 10, 12, 14, 16, 18, 21][P.chr.temp]; ctx.font = `${fs}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      it.lines.forEach((l, i) => ctx.fillText(zero(l), q[0] + 18, q[1] - 16 - (it.lines.length - 1 - i) * (fs + 2)));
      continue;
    }
    const col = on ? 'rgb(110,236,240)' : rgb(it.kind === 'closed' ? [230, 40, 40] : [235, 215, 50], P.brite.tma);
    ctx.save(); tempPath(it.pts); ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke(); ctx.clip();
    const qs = it.pts.map(toScr), x0 = Math.min(...qs.map(q => q[0])), x1 = Math.max(...qs.map(q => q[0])), y0 = Math.min(...qs.map(q => q[1])), y1 = Math.max(...qs.map(q => q[1]));
    ctx.lineWidth = 1; ctx.beginPath();
    for (let x = x0 - (y1 - y0); x < x1; x += 7) { ctx.moveTo(x, y1); ctx.lineTo(x + (y1 - y0), y0); }
    ctx.stroke(); ctx.restore();
  }
  if (pending && pending.need === 'poly' && pending.pts.length) {   // the area being drawn
    ctx.strokeStyle = pending.k === 'tclosed' || pending.k === 'daoff' ? 'rgb(230,40,40)' : pending.k === 'datrait' ? 'rgb(60,220,60)' : 'rgb(235,215,50)'; ctx.lineWidth = 1.5; ctx.beginPath();
    pending.pts.forEach((p, i) => { const q = toScr(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
    const mv = mouse && viewAt(mouse[0], mouse[1]); if (mv && (mv.main ? !!cur().main : mv.i === cur().i)) ctx.lineTo(mouse[0], mouse[1]);
    ctx.stroke();
  }
}
function tempAt(x, y) {
  for (let i = S.temp.length - 1; i >= 0; i--) {
    const it = S.temp[i]; if (it.hidden) continue;
    if (it.kind === 'text') { const q = toScr(it.pos); if (Math.hypot(q[0] - x, q[1] - y) < 14) return it; continue; }
    tempPath(it.pts); if (ctx.isPointInPath(x * DPR, y * DPR)) return it;
  }
  return null;
}
let mouse = null;
// target icons in a 20 unit box, nose up
const ICON_AC = [[0, -10], [1.6, -8.5], [1.8, -3.2], [9, 1.2], [9, 2.8], [1.8, 1.2], [1.3, 6.5], [4, 8.6], [4, 10], [0, 9], [-4, 10], [-4, 8.6], [-1.3, 6.5], [-1.8, 1.2], [-9, 2.8], [-9, 1.2], [-1.8, -3.2], [-1.6, -8.5]];
const ICON_UNK = [[0, -10], [4, 1], [0, 8], [-4, 1]];
const ICON_OPS = [[0, -9], [6, -3], [5, 7], [-5, 7], [-6, -3]];   // an operations vehicle: the five sided symbol, point first
function drawIcon(x, y, hdg, pts, size, fill) {
  ctx.save(); ctx.translate(x, y); ctx.rotate((hdg + cur().v.rot) * Math.PI / 180);
  ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0] * size / 20, p[1] * size / 20) : ctx.moveTo(p[0] * size / 20, p[1] * size / 20));
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
}
const LDR_DIRS = { 1: [-1, 1], 2: [0, 1], 3: [1, 1], 4: [-1, 0], 6: [1, 0], 7: [-1, -1], 8: [0, -1], 9: [1, -1] };
function dbFont() { return `${[0, 10, 12, 14, 16, 18, 21][P.chr.db]}px ${FONT}`; }
function drawTargets() {
  const flash = Math.floor(performance.now() / 500) % 2 === 0;
  const alerted = new Set(shownAlerts().flatMap(a => a.ids)), vw = cur();
  for (const t of S.targets) {
    if (!t.disp || t.hid) continue;
    // only targets on or near the airport, airborne ones within 2 nm of a threshold or on final
    const [x, y] = toScr(t.disp);
    if (x < vw.x - 50 || y < vw.y - 50 || x > vw.x + vw.w + 50 || y > vw.y + vw.h + 50) continue;
    const isAlert = alerted.has(t);
    const area = areaAt(t.disp), T = area && area.kind === 'trait' ? area.traits : null;
    const tv = T ? T.vector : P.vector, tfull = T ? T.full : P.full, tsize = T ? T.size : P.chr.db, tbrite = T ? T.brite : P.brite.db;
    const tldr = T ? T.ldr : P.ldr, tdir = T ? T.ldrDir : (t.ldr || P.ldrDir);
    if (P.hist) {
      ctx.fillStyle = rgb([150, 150, 150], P.brite.track);
      for (const h of t.hist.slice(-P.hlen)) { const q = toScr(h); ctx.fillRect(q[0] - 1.5, q[1] - 1.5, 3, 3); }
    }
    if (tv && t.dispGs > 1) {
      const q = toScr(V.add(t.disp, V.mul(dirOf(t.dispHdg), t.dispGs * KT * 6 * P.vlen)));
      ctx.strokeStyle = rgb([220, 220, 220], P.brite.track); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(q[0], q[1]); ctx.stroke();
    }
    let col, icon = ICON_AC, size = 18;
    if (t.arff) { col = [240, 90, 70]; icon = ICON_OPS; size = 18; }
    else if ((t.ops && !t.medic) || isTug(t)) { col = [86, 176, 184]; icon = ICON_OPS; size = 17; }
    else if (!t.tagged || t.role === 'veh') { col = [110, 236, 240]; icon = ICON_UNK; size = 16; }   // a vehicle keeps the small symbol, with its name if it sends one
    else if (t.heavy) { col = [224, 127, 44]; size = 26; }
    else col = [240, 240, 240];
    if (isAlert && flash) col = [230, 30, 30];
    if (t.susp) {
      ctx.fillStyle = 'rgb(128,128,128)'; ctx.fillRect(x - 8, y - 9, 16, 18);
      ctx.strokeStyle = 'rgb(110,236,240)'; ctx.lineWidth = 1.5; ctx.strokeRect(x - 8, y - 9, 16, 18);
      ctx.fillStyle = '#000'; ctx.font = `bold 13px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t.susp, x, y + 1);
    } else drawIcon(x, y, t.dispHdg, icon, size, rgb(col, P.brite.track));
    if (isAlert) { // red octagon
      ctx.strokeStyle = 'rgb(230,30,30)'; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4, r = 15; const px = x + r * Math.cos(a), py = y + r * Math.sin(a); k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
      ctx.closePath(); ctx.stroke();
    }
    if (t.inhib) { ctx.strokeStyle = 'rgb(240,240,240)'; ctx.lineWidth = 1.5; ctx.strokeRect(x - 15, y - 15, 30, 30); }
    if (!t.tagged || t.medic || !(isAlert || (t.dbShow === undefined ? (P.dbOn && !(area && area.kind === 'off')) : t.dbShow))) continue;
    // data block
    const full = tfull || isAlert;
    const lines = dbLines(t, full, T ? T.fields : P.fields);
    const dir = LDR_DIRS[tdir] || LDR_DIRS[9];
    const L = 6 + 9 * tldr;
    const dl = Math.hypot(dir[0], dir[1]);
    const ex = x + dir[0] / dl * L, ey = y + dir[1] / dl * L;
    ctx.strokeStyle = rgb(DB_GREEN, tbrite); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + dir[0] / dl * 7, y + dir[1] / dl * 7); ctx.lineTo(ex, ey); ctx.stroke();
    const lh = [0, 10, 12, 14, 16, 18, 21][tsize];
    ctx.font = `${lh}px ${FONT}`; ctx.fillStyle = rgb(DB_GREEN, tbrite); ctx.textBaseline = 'alphabetic';
    const wmax = Math.max(...lines.map(l => ctx.measureText(l).width));
    let tx = dir[0] >= 0 ? ex + 2 : ex - 2 - wmax;
    let ty = dir[1] < 0 ? ey + lh * 0.35 : dir[1] > 0 ? ey + lh * 0.9 : ey + lh * 0.35;
    if (dir[1] < 0) ty -= lh * (lines.length - 1) * 0.5;
    ctx.textAlign = 'left';
    lines.forEach((l, i) => ctx.fillText(l, tx, ty + i * lh));
  }
}
const isTug = t => !!(t.tow || t.tug) || /^TUG\d/.test(t.cs || '');
function dbLines(t, full, F) {
  const l1 = [t.cs];
  if (!full || t.role === 'veh' || isTug(t)) return [zero(t.cs).replace(/^RESCUE/, 'RESCUE ')];
  if (F.alt) l1.push(t.dispAlt === null ? 'XXX' : String(Math.max(0, Math.round((t.dispAlt + 13) / 100))).padStart(3, '0'));
  if (F.sensors) l1.push(t.phase === 'coast' ? 'CST' : 'FUS');
  const l2 = [];
  const showSp = F.sp && (t.sp1 || t.sp2) && Math.floor(performance.now() / 2000) % 2 === 1;
  if (showSp) { if (t.sp1) l2.push(t.sp1); if (t.sp2) l2.push(t.sp2); }
  else {
    if (F.type && t.type) l2.push(t.type);
    if (F.cat && t.cat) l2.push(t.cat);
    if (F.fix && t.fix) l2.push(t.fix);
    if (F.vel) l2.push(String(Math.round((t.dispGs || 0) / 10)).padStart(2, '0'));
  }
  const out = [zero(l1.join(' '))];
  if (l2.length) out.push(zero(l2.join(' ')));
  return out;
}


// ---------------------------------------------------------------- lists and preview area
let preview = ''; // typed text
let pending = null; // action waiting for a click
let feedback = ['', ''];
let sysResponse = '';
function prevFont(sz) { return `${[0, 12, 14, 16, 18, 20, 23][sz]}px ${FONT}`; }
// the clock on the scope is vice's while signed on to it
function simNow() {
  if (MP.client) return new Date(MP.now + (S.paused ? 0 : (performance.now() - MP.nowAt) * S.rate));
  if (LINK.on && LINK.simTime) return new Date(LINK.simTime + (S.paused ? 0 : (performance.now() - LINK.simAt) * S.rate));
  if (VD.start) return new Date(vdNow());   // a start time picked from vice's data
  return new Date();
}
let coastBox = null;
let coastPage = 0, coastOpen = false, coastHits = [];
function drawLists() {
  const m = mapRect(), top = m[1], left = m[0], right = m[0] + m[2], bot = m[1] + m[3];
  const g = rgb(DB_GREEN, P.brite.lists);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  // preview area: runway configuration, tower configuration, system response, two safety logic lines, two feedback lines
  ctx.font = prevFont(P.chr.prev); const lh = [0, 14, 16, 18, 20, 23, 26][P.chr.prev];
  const px = P.prevPos ? Math.min(Math.max(P.prevPos[0], left + 4), right - 60) : left + 40, py = P.prevPos ? Math.min(Math.max(P.prevPos[1], top + 14), bot - 20) : top + 34;
  const blink = Math.floor(performance.now() / 500) % 2 ? '_' : ' ';
  const inhibPos = TWR_POS.filter(p => arrInhibited(p.id)).map(p => p.id);
  const lines = [
    `RWY CFG: ${S.cfg.name}`,
    `TWR CFG:${TWR_POS.filter(p => P.twr[p.id]).map(p => p.id).join(' ') || 'NONE'}`,
    sysResponse,
    !S.slOn ? 'SAFETY LOGIC OFF' : inhibPos.length ? 'ARR ALERTS OFF: ' + inhibPos.join(' ') : '',
    S.targets.some(t => t.inhib) ? 'TRK ALERT INHIB' : '',
    edit ? `${edit.t.cs} ${EDIT_FIELDS.map((f, i) => (i === edit.i ? '>' : '') + f[1] + ':' + (i === edit.i ? '' : edit.vals[i])).join(' ')}` : feedback[0],
    flow ? `${flow.steps[flow.i].label}: ${flow.steps[flow.i].mask ? preview.replace(/./g, '*') : preview}${blink}` : edit ? `${EDIT_FIELDS[edit.i][1]}: ${preview}${blink}`
      : pending ? pendingPrompt() : active ? `${activeLabel()}: ${preview}_` : preview + blink,
  ];
  ctx.fillStyle = g;
  lines.forEach((l, i) => ctx.fillText(zero(l), px, py + i * lh));
  // coast/suspend list
  coastHits = [];
  if (P.coast) {
    ctx.font = prevFont(P.chr.coast); const lh2 = [0, 14, 16, 18, 20, 23, 26][P.chr.coast];
    const d = simNow(); const p2 = n => String(n).padStart(2, '0');
    const rx = P.coastPos ? Math.min(Math.max(P.coastPos[0], left + 90), right - 4) : right - 40, ry = P.coastPos ? Math.min(Math.max(P.coastPos[1], top + 14), bot - 20) : top + 34; ctx.textAlign = 'right';
    // header: Zulu date and time; then coasted, suspended and dropped tracks, five to a page
    const rows = [`${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${p2(d.getUTCFullYear() % 100)}`, `${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}/${p2(d.getUTCSeconds())}`];
    const ents = [];
    for (const c of S.coasted || []) if (c.kind === 'C') ents.push(`C ${c.tid} ${c.cs}`);
    for (const t of S.targets) if (t.susp) ents.push(`S ${t.susp} ${t.cs}`);
    for (const c of S.coasted || []) if (c.kind !== 'C') ents.push(`${c.kind} ${c.tid} ${c.cs}`);
    const per = coastOpen ? Math.max(5, Math.floor((bot - ry) / lh2) - 3) : 5, pages = Math.max(1, Math.ceil(ents.length / per));
    coastPage = Math.min(coastPage, pages - 1);
    const page = ents.slice(coastPage * per, coastPage * per + per);
    page.forEach((r, i) => rows.push((i === 0 && coastPage > 0 ? '\u2191 ' : i === page.length - 1 && coastPage < pages - 1 ? '\u2193 ' : '') + r));
    rows.forEach((r, i) => ctx.fillText(zero(r), rx, ry + i * lh2));
    coastBox = [rx - 90, ry - lh2, 90, lh2 * 2];
    coastHits.push({ k: 'head', box: coastBox });
    if (coastPage > 0) coastHits.push({ k: 'up', box: [rx - 150, ry + lh2, 150, lh2] });
    if (coastPage < pages - 1) coastHits.push({ k: 'down', box: [rx - 150, ry + (page.length) * lh2, 150, lh2] });
  }
  // alert message box
  const shown = shownAlerts();
  if (shown.length) {
    ctx.font = prevFont(P.chr.prev); ctx.textAlign = 'left';
    let y = P.alertPos ? Math.min(Math.max(P.alertPos[1], top + 14), bot - 60) : top + 30;
    const ax = P.alertPos ? P.alertPos[0] : left + m[2] / 2;
    for (const a of shown.slice(0, 5)) {
      const rows = [`RWY ${a.rwy}`, a.ids.map(t => t.cs || t.beacon || 'UNKN').join(', '), a.msg];
      const w = Math.max(...rows.map(r => ctx.measureText(r).width)) + 10;
      const x = Math.max(left + 4, Math.min(right - w - 4, ax - w / 2));
      ctx.strokeStyle = 'rgb(230,30,30)'; ctx.lineWidth = 1.5; ctx.strokeRect(x, y - lh + 3, w, lh * 3 + 6);
      ctx.fillStyle = g; rows.forEach((r, i) => ctx.fillText(zero(r), x + 5, y + i * lh));
      y += lh * 3 + 14;
    }
  }
}
function listClick(x, y) {
  const h = coastHits.find(c => x >= c.box[0] && x <= c.box[0] + c.box[2] && y >= c.box[1] && y <= c.box[1] + c.box[3]); if (!h) return false;
  if (h.k === 'head') coastOpen = !coastOpen; else coastPage += h.k === 'down' ? 1 : -1;
  return true;
}

// ---------------------------------------------------------------- DCB
const btns = []; // hit boxes
let menu = 'main';
let active = null; // button key waiting for wheel input
function onOff(on) { return [['ON', on], ['/', false], ['OFF', !on]]; }
function menuDef() {
  const yes = v => v;
  switch (menu) {
    case 'main': return [
      { k: 'range', big: true, t: ['RANGE', String(AV().range)] },
      [{ k: 'rpos', t: ['MAP', 'RPOS'] }, { k: 'rotate', t: ['ROTATE'] }],
      [{ k: 'undo', t: ['UNDO'] }, { k: 'default', t: ['DEFAULT'] }],
      [{ k: 'm:pref', t: ['PREF'] }, { k: 'daynite', t: [[['DAY', !P.night], ['/', false], ['NITE', P.night]]] }],
      [{ k: 'm:brite', t: ['BRITE'] }, { k: 'm:chr', t: ['CHAR', 'SIZE'] }],
      { k: 'm:sl', big: true, t: ['SAFETY', 'LOGIC', S.cfg.name] },
      { k: 'm:tools', big: true, t: ['TOOLS'] },
      [{ k: 'vector', t: ['VECTOR', onOff(P.vector)] }, { k: 'vlen', t: ['VECTOR', String(P.vlen)] }],
      [{ k: 'm:temp', t: ['TEMP', 'DATA'] }, { k: 'ldr', t: ['LDR LNG', String(P.ldr)] }],
      [{ k: 'local1', t: ['LOCAL', '101-188'], dim: true }, { k: 'local2', t: ['LOCAL', '189-276'], dim: true }],
      [{ k: 'm:dbarea', t: ['DB', 'AREA'] }, { k: 'm:dbedit', t: ['DB EDIT'] }],
      [{ k: 'dbon', t: ['DB', onOff(P.dbOn)] }, { k: 'init', t: ['INIT', 'CNTL'] }],
      [{ k: 'susp', t: ['TRK', 'SUSP'] }, { k: 'term', t: ['TERM', 'CNTL'] }],
      [{ k: 'dcbon', t: ['DCB', onOff(true)] }, { k: 'oper', t: ['OPER', 'MODE'], dim: true }],
    ];
    case 'brite': return [null, null,
      ...[['hold', 'HOLD BARS'], ['mvmt', 'MVMENT', 'AREA'], ['bkg', 'BAKGND'], ['track', 'TRACK'], ['db', 'DATA', 'BLOCKS'], ['lists', 'LISTS'], ['tma', 'TEMP MAP', 'AREAS'], ['tmt', 'TEMP MAP', 'TEXT'], ['dcb', 'DCB']]
        .map(([k, ...t]) => ({ k: 'b:' + k, big: true, t: [...t, String(P.brite[k])] })),
      { k: 'done', big: true, t: ['DONE'] }];
    case 'chr': return [null, null, null, null,
      ...[['db', 'DATA', 'BLOCK'], ['dcb', 'DCB'], ['coast', 'COAST', 'SUSPEND'], ['temp', 'TEMP DATA'], ['prev', 'PREVIEW', 'AREA']]
        .map(([k, ...t]) => ({ k: 'c:' + k, big: true, t: [...t, String(P.chr[k])] })),
      { k: 'done', big: true, t: ['DONE'] }];
    case 'sl': return [null, null,
      { k: 'm:closed', big: true, t: ['CLOSED', 'RWY'], hl: true },
      { k: 'm:rwycfg', big: true, t: ['RWY', 'CONFIG'], hl: true },
      { k: 'm:twrcfg', big: true, t: ['TOWER', 'CONFIG'], hl: true },
      { k: 'm:arralerts', big: true, t: ['ARR', 'ALERTS'], hl: true },
      { k: 'inhib', big: true, t: ['TRACK', 'ALERT', 'INHIB'] },
      { k: 'allen', big: true, t: ['ALL', 'TRACKS', 'ENABLE'] },
      { k: 'alertrpos', big: true, t: ['ALERT', 'RPOS'] },
      { k: 'vol', big: true, t: ['VOL', String(S.vol)] },
      { k: 'voltest', big: true, t: ['VOL', 'TEST'] },
      { k: 'done', big: true, t: ['DONE'] }];
    case 'rwycfg': return [
      ...RWY_CONFIGS.map((c, i) => { const on = c[0].join() === S.cfg.arr.join() && c[1].join() === S.cfg.dep.join(); return { k: 'rc:' + (i + 1), big: true, t: [String(i + 1), [['L' + c[0].join(' '), on]], [['D' + c[1].join(' '), on]]] }; }),
      { k: 'done', big: true, t: ['DONE'] }];
    case 'temp': return [null,
      { k: 'm:closed', big: true, t: ['CLOSED', 'RWY'], hl: true },
      { k: 'm:tpreset', big: true, t: ['STORED', 'GLOBAL', 'TEMP DATA'] },
      { k: 'tclosed', big: true, t: ['DEFINE', 'CLOSED', 'AREA'] },
      { k: 'trestr', big: true, t: ['DEFINE', 'RESTR', 'AREA'] },
      { k: 'ttext', big: true, t: ['DEFINE', 'TEXT'] },
      { k: 'tshow', big: true, t: ['SHOW', 'HIDDEN', 'DATA'] },
      { k: 'thide', big: true, t: ['HIDE', 'DATA'] },
      { k: 'tdel', big: true, t: ['DELETE', 'GLOBAL'] },
      { k: 'done', big: true, t: ['DONE'] }];
    case 'twrcfg': return [null, null,
      ...TWR_POS.map(p => ({ k: 'tw:' + p.id, big: true, t: [p.id, p.rwys[0], p.rwys[1], onOff(P.twr[p.id])] })),
      { k: 'done', big: true, t: ['DONE'] }];
    case 'arralerts': return [null, null,
      ...TWR_POS.map(p => ({ k: 'aa:' + p.id, big: true, t: [p.id, 'ARR ALERTS', [['ON', !arrInhibited(p.id)], ['/', false], ['INHIB', arrInhibited(p.id)]]] })),
      { k: 'done', big: true, t: ['DONE'] }];
    case 'pref': { // 32 sets in two pages, then the set functions
      const mine = prefStore().sets, ids = Array.from({ length: 16 }, (_, i) => prefId(prefPage * 16 + i + 1));
      return [...pairs(ids.map(id => mine[id] ? { k: 'ps:' + id, t: [[[id, S.prefSet === id]], (mine[id].title || '').slice(0, 9)] } : null)),
        [{ k: 'default', t: ['DEFAULT'] }, { k: 'undo', t: ['UNDO'] }],
        [{ k: 'opinits', t: ['OP INITS', S.oper || '--'] }, { k: 'psave', t: ['SAVE AS'] }],
        [{ k: 'pmod', t: ['MODIFY'] }, { k: 'ppin', t: ['CHG PIN'] }],
        [{ k: 'pdel', t: ['DELETE'] }, { k: 'ppage', t: [prefPage ? '17-32' : '1-16'] }],
        { k: 'done', big: true, t: ['DONE'] }];
    }
    case 'tpreset': { // 88 presets, 22 to a page
      const st = presetStore(), ns = Array.from({ length: 22 }, (_, i) => presetPage * 22 + i + 1);
      return [...pairs(ns.map(n => st[n] ? { k: 'tp:' + n, t: [[[String(n), presetActive(n)]], (st[n].name || '').slice(0, 9)] } : null)),
        [{ k: 'tpsave', t: ['SAVE'] }, { k: 'tpdel', t: ['DELETE', 'PRESET'] }],
        [{ k: 'tppage', t: [`${presetPage * 22 + 1}-${presetPage * 22 + 22}`] }, null],
        { k: 'done', big: true, t: ['DONE'] }];
    }
    case 'dbarea': return [null, null, null,
      { k: 'datrait', big: true, t: ['DEFINE', 'TRAIT', 'AREA'] },
      { k: 'daoff', big: true, t: ['DEFINE', 'OFF', 'AREA'] },
      { k: 'damod', big: true, t: ['MODIFY', 'TRAIT', 'AREA'] },
      { k: 'dadelall', big: true, t: ['DELETE', 'ALL', 'AREAS'] },
      { k: 'dadel', big: true, t: ['DELETE', 'ONE', 'AREA'] },
      { k: 'done', big: true, t: ['DONE'] }];
    case 'trait': { const T = editArea.traits; return [
      { k: 'tr:full', big: true, t: [[['FULL', T.full], ['/', false], ['PART', !T.full]]] },
      [{ k: 'tf:alt', t: ['ALTITUDE', onOff(T.fields.alt)] }, { k: 'tf:type', t: ['TYPE', onOff(T.fields.type)] }],
      [{ k: 'tf:sensors', t: ['SENSORS', onOff(T.fields.sensors)] }, { k: 'tf:cat', t: ['CAT', onOff(T.fields.cat)] }],
      [{ k: 'tf:fix', t: ['FIX', onOff(T.fields.fix)] }, { k: 'tf:vel', t: ['VELOCITY', onOff(T.fields.vel)] }],
      { k: 'tf:sp', big: true, t: ['SCRATCH', 'PAD', onOff(T.fields.sp)] },
      [{ k: 't:size', t: ['DB SIZE', String(T.size)] }, { k: 't:brite', t: ['DB BRIGHT', String(T.brite)] }],
      [{ k: 'tr:vector', t: ['VECTOR', onOff(T.vector)] }, { k: 't:ldr', t: ['LDR LNG', String(T.ldr)] }],
      { k: 't:ldrDir', big: true, t: ['LDR DIR', String(T.ldrDir)] },
      { k: 'done', big: true, t: ['DONE'] }]; }
    case 'closed': return [
      ...pairs(RWY.map(r => ({ k: 'cl:' + r.name, t: [r.name, [['OPN', !r.closed], ['/', false], ['CLSD', r.closed]]] }))),
      { k: 'done', big: true, t: ['DONE'] }];
    case 'tools': return [null,
      { k: 'range', big: true, t: ['RANGE', String(AV().range)] },
      [{ k: 'rpos', t: ['MAP', 'RPOS'] }, { k: 'rotate', t: ['ROTATE'] }],
      [{ k: 'nw', t: ['NEW', 'WINDOW'] }, { k: 'rw', t: ['RESIZE', 'WINDOW'] }],
      [{ k: 'dw', t: ['DELETE', 'WINDOW'] }, { k: 'wr', t: ['WINDOW', 'RPOS'] }],
      [{ k: 'hist', t: ['HISTORY', onOff(P.hist)] }, { k: 'hlen', t: ['HISTORY', String(P.hlen)] }],
      [{ k: 'coast', t: ['COAST', onOff(P.coast)] }, { k: 'crpos', t: ['COAST', 'RPOS'] }],
      [{ k: 'prpos', t: ['PREVIEW', 'RPOS'] }, { k: 'csr', t: ['CSR SPD', '1'], dim: true }],
      { k: 'csrh', big: true, t: ['CSR', 'HOME', onOff(false)], dim: true },
      [{ k: 'dcb:top', t: ['DCB', 'TOP'] }, { k: 'dcb:left', t: ['DCB', 'LEFT'] }],
      [{ k: 'dcb:right', t: ['DCB', 'RIGHT'] }, { k: 'dcb:bottom', t: ['DCB', 'BOTTOM'] }],
      [{ k: 'pwd', t: ['CHG', 'PWD'], dim: true, hl: true }, { k: 'play', t: ['PLAY', 'BACK'], dim: true, hl: true }],
      { k: 'done', big: true, t: ['DONE'] }];
    case 'dbedit': return [null, null, null, null,
      { k: 'full', big: true, t: [[['FULL', P.full], ['/', false], ['PART', !P.full]]] },
      [{ k: 'f:alt', t: ['ALTITUDE', onOff(P.fields.alt)] }, { k: 'f:type', t: ['TYPE', onOff(P.fields.type)] }],
      [{ k: 'f:sensors', t: ['SENSORS', onOff(P.fields.sensors)] }, { k: 'f:cat', t: ['CAT', onOff(P.fields.cat)] }],
      [{ k: 'f:fix', t: ['FIX', onOff(P.fields.fix)] }, { k: 'f:vel', t: ['VELOCITY', onOff(P.fields.vel)] }],
      { k: 'f:sp', big: true, t: ['SCRATCH', 'PAD', onOff(P.fields.sp)] },
      { k: 'done', big: true, t: ['DONE'] }];
  }
  return [];
}
function pairs(list) { const out = []; for (let i = 0; i < list.length; i += 2) out.push(list[i + 1] ? [list[i], list[i + 1]] : [list[i], null]); return out; }
function drawDCB() {
  btns.length = 0;
  if (!OPT.showDcb) return;
  const [DX, DY, DW, DH] = dcbRect(), side = P.dcbPos === 'left' || P.dcbPos === 'right', cols = 15;
  const w = side ? DW : DW / cols, h = side ? Math.min(DH / cols, 64) : DH;
  ctx.fillStyle = rgb([128, 128, 128], P.brite.dcb); ctx.fillRect(DX, DY, DW, DH);
  const def = menuDef();
  const fs = Math.min([0, 10, 11.5, 13][P.chr.dcb], side ? h / 3.5 : 99, w / 8.2);   // the characters shrink when the bar is squeezed
  const drawBtn = (b, x, y, bw, bh) => {
    const on = active === b.k || (pending && pending.k === b.k);
    ctx.fillStyle = on ? rgb([60, 120, 60], P.brite.dcb) : b.hl ? rgb([76, 76, 76], P.brite.dcb) : rgb([52, 52, 52], P.brite.dcb);
    ctx.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
    ctx.font = `${fs}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const rows = b.t; const lh = fs + 1;
    const y0 = y + bh / 2 - (rows.length - 1) * lh / 2;
    rows.forEach((r, i) => {
      if (Array.isArray(r)) { // ON/OFF style with yellow for the current state
        const full = r.map(p => p[0]).join('');
        let cx = x + bw / 2 - ctx.measureText(full).width / 2;
        ctx.textAlign = 'left';
        for (const [txt, hiOn] of r) { ctx.fillStyle = hiOn ? rgb([240, 210, 60], P.brite.dcb) : rgb([235, 235, 235], P.brite.dcb); ctx.fillText(zero(txt), cx, y0 + i * lh); cx += ctx.measureText(txt).width; }
        ctx.textAlign = 'center';
      } else { ctx.fillStyle = b.dim ? rgb([170, 170, 170], P.brite.dcb) : rgb([235, 235, 235], P.brite.dcb); ctx.fillText(zero(r), x + bw / 2, y0 + i * lh); }
    });
    btns.push({ x, y, w: bw, h: bh, b });
  };
  const blank = (x, y, bw, bh) => { ctx.fillStyle = rgb([52, 52, 52], P.brite.dcb); ctx.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3); };
  for (let i = 0; i < cols; i++) {
    const cell = def[i], x = side ? DX : DX + i * w, y = side ? DY + i * h : DY;
    if (!cell) { blank(x, y, w, h); continue; }
    if (!Array.isArray(cell)) { drawBtn(cell, x, y, w, h); continue; }
    cell.forEach((b, j) => {   // two half buttons: stacked along the top or bottom, side by side down the left or right
      const hx = side ? x + j * w / 2 : x, hy = side ? y : y + j * h / 2, hw = side ? w / 2 : w, hh = side ? h : h / 2;
      if (b) drawBtn(b, hx, hy, hw, hh); else blank(hx, hy, hw, hh);
    });
  }
}
let closedFrom = 'sl';
function notSim() { feedback[0] = 'NOT SIMULATED'; }
// VOL TEST and F7 VT: the system says "test message". Spoken plainly in the desktop app; the alarm tone elsewhere.
function testMessage() {
  if (!NATIVE || !VOICE.ok) { beep.test(); return; }
  NATIVE.tts('Test message.', 3, 1.0).then(a => {
    if (!a || !a.samples) { beep.test(); return; }
    const C = VOICE.ctx || (VOICE.ctx = new AudioContext()); if (C.state === 'suspended') C.resume();
    const pcm = new Float32Array(a.samples), buf = C.createBuffer(1, pcm.length, a.sampleRate); buf.copyToChannel(pcm, 0);
    const src = C.createBufferSource(), out = C.createGain(); src.buffer = buf; out.gain.value = S.vol / 99; src.connect(out); out.connect(C.destination); src.start();
  }).catch(() => beep.test());
}
// Runway configurations for RWY CONFIG and F2 (airport.json): landing runways, departure runways.
const RWY_CONFIGS = INFO.runways.configs || [[INFO.runways.start.land, INFO.runways.start.depart]];
function setRwyConfig(id) {
  const c = RWY_CONFIGS[id - 1];
  if (!c) { feedback[0] = 'ILL RWY CFG'; return; }
  if (LINK.on) { feedback[0] = 'RWY CFG SET BY VICE'; return; }
  setRunways(c[0], c[1]); feedback[0] = '';
}
// TOWER CONFIG switches a position's alerts on this display; ARR ALERTS inhibits its arrival alerts for three minutes.
// sets saved while the positions were called LC1 (then the 123.9 runways) and LC2 (then the 119.1 runways)
function twrFix(p) { const t = p.twr || {}; if (ICAO === 'KJFK') if ('LC1' in t || 'LC2' in t) p.twr = { '2W': t.LC2 !== false, '29': t.LC1 !== false }; return p; }
S.arrInhib = {};
const posOfRwy = id => TWR_POS.find(p => p.rwys.some(r => r.split('/').includes(String(id).split('/')[0])));
function arrInhibited(id) { const a = S.arrInhib[id]; if (!a) return false; if (S.t > a.until || a.cfg !== S.cfg.name) { delete S.arrInhib[id]; return false; } return true; }
function shownAlerts() { return S.alerts.filter(a => { const p = posOfRwy(a.rwy); return !p || (P.twr[p.id] && !(a.arr && arrInhibited(p.id))); }); }

// A short run of questions asked in the preview area, one Enter each.
let flow = null;
function ask(steps, done) { flow = { steps, i: 0, vals: [], done }; pending = null; active = null; preview = steps[0].pre || ''; }
function flowEnter() {
  const st = flow.steps[flow.i], v = preview.trim(), err = st.ok ? st.ok(v, flow.vals) : '';
  if (err) { feedback[0] = err; flow = null; preview = ''; return; }
  flow.vals.push(v); flow.i++;
  if (flow.i < flow.steps.length) { const n = flow.steps[flow.i]; preview = typeof n.pre === 'function' ? n.pre(flow.vals) : n.pre || ''; return; }
  const f = flow; flow = null; preview = ''; feedback[0] = ''; f.done(f.vals);
}

// Pref sets: up to 32 named display settings for each operator, behind a four digit PIN (1234 until changed).
let prefPage = 0;
function prefStore() { let st = {}; try { st = JSON.parse(localStorage.getItem(KEEP('asdex.prefs')) || '{}'); } catch (e) { } st.sets = st.sets || {}; st.pins = st.pins || {}; return st; }
function prefPut(st) { try { localStorage.setItem(KEEP('asdex.prefs'), JSON.stringify(st)); } catch (e) { feedback[0] = 'CANNOT STORE'; } }
const prefId = n => (S.oper || '--') + String(n).padStart(2, '0');
const pinOf = (st, op) => st.pins[op] || '1234';
const pinStep = () => ({ label: 'PIN', mask: true, ok: v => v === pinOf(prefStore(), S.oper) ? '' : 'ILL PIN' });
function needOper() { if (S.oper) return true; feedback[0] = 'ENTER OP INITS'; return false; }
function prefSave(modify) {
  if (!needOper()) return;
  const st = prefStore(), free = Array.from({ length: 32 }, (_, i) => prefId(i + 1)).find(id => !st.sets[id]);
  ask([{ label: modify ? 'MODIFY SET ID' : 'SET ID', pre: modify ? (S.prefSet || '') : (free || ''), ok: v => !/^([A-Z]{2}|\d{3})\d{2}$/.test(v) || !v.startsWith(S.oper) || +v.slice(-2) < 1 || +v.slice(-2) > 32 ? 'ILL SET ID' : modify && !st.sets[v] ? 'NO SUCH SET' : '' },
    { label: 'TITLE', pre: vals => (st.sets[vals[0]] || {}).title || '' }, pinStep()],
    vals => { const s2 = prefStore(); s2.sets[vals[0]] = { title: vals[1].slice(0, 12), P: JSON.stringify(P) }; prefPut(s2); S.prefSet = vals[0]; });
}
function prefLoad(id) { const st = prefStore(); if (!st.sets[id]) { feedback[0] = 'NO SUCH SET'; return; } saveUndo(); P = twrFix(Object.assign(PREF(), JSON.parse(st.sets[id].P))); S.prefSet = id; feedback[0] = ''; }
function prefDelete() {
  if (!needOper()) return;
  ask([{ label: 'DELETE SET ID', pre: S.prefSet || '', ok: v => prefStore().sets[v] && v.startsWith(S.oper) ? '' : 'NO SUCH SET' }, pinStep()],
    vals => { const st = prefStore(); delete st.sets[vals[0]]; prefPut(st); if (S.prefSet === vals[0]) S.prefSet = null; });
}
function prefPin() {
  ask([{ label: 'OP INITS', pre: S.oper || '', ok: v => /^([A-Z]{2}|\d{3})$/.test(v) ? '' : 'ILL OPERATOR' },
    { label: 'OLD PIN', mask: true, ok: (v, vals) => v === pinOf(prefStore(), vals[0]) ? '' : 'ILL PIN' },
    { label: 'NEW PIN', mask: true, ok: v => /^\d{4}$/.test(v) ? '' : 'PIN IS 4 DIGITS' },
    { label: 'CONFIRM PIN', mask: true, ok: (v, vals) => v === vals[2] ? '' : 'PIN MISMATCH' }],
    vals => { const st = prefStore(); st.pins[vals[0]] = vals[2]; prefPut(st); feedback[0] = 'PIN CHANGED'; });
}

// Stored temp data: 88 named presets of one object each. A preset's button shows, hides or brings back its object.
let presetPage = 0;
function presetStore() { try { return JSON.parse(localStorage.getItem(KEEP('asdex.tpresets')) || '{}'); } catch (e) { return {}; } }
function presetPut(st) { try { localStorage.setItem(KEEP('asdex.tpresets'), JSON.stringify(st)); } catch (e) { feedback[0] = 'CANNOT STORE'; } }
const presetItem = n => S.temp.find(it => it.preset === n);
const presetActive = n => !!presetItem(n);
function presetToggle(n) {
  const it = presetItem(n), st = presetStore();
  if (!it) { if (st[n]) S.temp.push(Object.assign(JSON.parse(JSON.stringify(st[n].item)), { preset: n, hidden: false })); }
  else if (it.hidden) it.hidden = false;
  else S.temp = S.temp.filter(x => x !== it);
}
function presetSave(item) {
  const st = presetStore(), free = Array.from({ length: 88 }, (_, i) => i + 1).find(n => !st[n]);
  ask([{ label: 'PRESET NUMBER', pre: String(free || ''), ok: v => /^\d{1,2}$/.test(v) && +v >= 1 && +v <= 88 ? '' : 'ILL PRESET' }, { label: 'NAME' }],
    vals => { const s2 = presetStore(), copy = JSON.parse(JSON.stringify(item)); delete copy.hidden; delete copy.preset; s2[+vals[0]] = { name: vals[1].slice(0, 12), item: copy }; presetPut(s2); item.preset = +vals[0]; });
}
function presetDelete() {
  ask([{ label: 'DELETE PRESET', ok: v => presetStore()[+v] ? '' : 'NO SUCH PRESET' }, { label: '2 TO CONFIRM', ok: v => v === '2' ? '' : 'CANCELLED' }],
    vals => { const st = presetStore(); delete st[+vals[0]]; presetPut(st); S.temp.forEach(it => { if (it.preset === +vals[0]) delete it.preset; }); });
  flow.pick = true;   // a click on the preset's button fills in its number
}

// Data block areas: inside an off area a data block is hidden; inside a trait area it takes the area's traits.
let editArea = null;
function ptIn(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
function areaAt(p) { if (!p) return null; for (const ar of P.dbAreas) if (ptIn(p, ar.pts)) return ar; return null; }
function newArea(kind, pts) {
  if (pts.length < 3) { feedback[0] = 'AREA NEEDS 3 POINTS'; return; }
  if (P.dbAreas.some(o => o.pts.some(q => ptIn(q, pts)) || pts.some(q => ptIn(q, o.pts)))) { feedback[0] = 'AREAS MAY NOT OVERLAP'; return; }
  saveUndo();
  const ar = { kind, pts };
  if (kind === 'trait') { ar.traits = { full: P.full, fields: Object.assign({}, P.fields), size: P.chr.db, brite: P.brite.db, vector: P.vector, ldr: P.ldr, ldrDir: P.ldrDir }; editArea = ar; menu = 'trait'; }
  P.dbAreas.push(ar);
}
function drawAreas() {   // outlines show only while the DB AREA menus are open: red for off, green for trait
  if (menu !== 'dbarea' && menu !== 'trait') return;
  for (const ar of P.dbAreas) { tempPath(ar.pts); ctx.strokeStyle = ar.kind === 'off' ? 'rgb(230,40,40)' : 'rgb(60,220,60)'; ctx.lineWidth = ar === editArea ? 2.5 : 1.5; ctx.stroke(); }
}

// Right click on a target: step through its data block fields in the preview area. The scratchpad 2 Enter saves.
const EDIT_FIELDS = [['type', 'TYP', 4], ['cat', 'CAT', 1], ['fix', 'FIX', 3], ['sp1', 'SP1', 7], ['sp2', 'SP2', 7]];
let edit = null;
function editStart(t) { edit = { t, i: 0, vals: EDIT_FIELDS.map(f => t[f[0]] || '') }; pending = null; active = null; flow = null; preview = edit.vals[0]; }
function editMove(d) {
  edit.vals[edit.i] = preview.trim().slice(0, EDIT_FIELDS[edit.i][2]);
  if (d > 0 && edit.i === EDIT_FIELDS.length - 1) { EDIT_FIELDS.forEach((f, i) => (edit.t[f[0]] = edit.vals[i])); edit = null; preview = ''; return; }
  edit.i = Math.max(0, Math.min(EDIT_FIELDS.length - 1, edit.i + d)); preview = edit.vals[edit.i];
}

// Secondary windows
function winRectOk(r, skip) {
  const m = mapRect();
  if (r.w < 80 || r.h < 80 || r.x < 0 || r.y < 0 || r.x + r.w > m[2] || r.y + r.h > m[3]) return false;
  return !P.wins.some((o, i) => i !== skip && r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h);
}
function winPlace(i, r) { if (!winRectOk(r, i)) { feedback[0] = 'ILL WINDOW'; return false; } saveUndo(); Object.assign(P.wins[i], r); return true; }

// DCB buttons that hold a number: wheel to it, or type it and press Enter
const NUM = { range: [3, 608], rotate: [0, 359], vlen: [1, 20], ldr: [0, 15], hlen: [1, 7], vol: [1, 99] };
const TOWER = geoFt(...(INFO.tower || INFO.reference));
const NUM_LABEL = { range: 'RANGE', rotate: 'ROTATE', vlen: 'VECTOR', ldr: 'LDR LNG', hlen: 'HISTORY', vol: 'VOL' };
const TRAIT_NUM = { size: ['DB SIZE', 1, 6], brite: ['DB BRIGHT', 1, 99], ldr: ['LDR LNG', 0, 15], ldrDir: ['LDR DIR', 1, 9] };
function activeLabel() { return NUM_LABEL[active] || (active.startsWith('t:') ? TRAIT_NUM[active.slice(2)][0] : active.startsWith('b:') ? 'BRITE' : 'CHAR SIZE'); }
function numLimits(k) { return NUM[k] || (k.startsWith('t:') ? TRAIT_NUM[k.slice(2)].slice(1) : k.startsWith('b:') ? [1, 99] : [1, k === 'c:dcb' ? 3 : 6]); }
function numSet(k, v) {
  const [lo, hi] = numLimits(k); v = Math.max(lo, Math.min(hi, Math.round(v)));
  if (k.startsWith('t:')) { if (editArea && !(k === 't:ldrDir' && v === 5)) editArea.traits[k.slice(2)] = v; return; }
  if (k === 'range') AV().range = v; else if (k === 'rotate') AV().rot = v; else if (k === 'vlen') P.vlen = v; else if (k === 'ldr') P.ldr = v;
  else if (k === 'hlen') P.hlen = v; else if (k === 'vol') S.vol = v;
  else if (k.startsWith('b:')) P.brite[k.slice(2)] = v; else if (k.startsWith('c:')) P.chr[k.slice(2)] = v;
}
function dcbClick(b) {
  const k = b.k;
  if (b.dim) return notSim();
  if (k.startsWith('m:')) { if (k === 'm:closed') closedFrom = menu; menu = k.slice(2); active = null; preview = ''; return; }
  if (k === 'done') { if (menu === 'trait') editArea = null; menu = menu === 'closed' ? closedFrom : ['rwycfg', 'twrcfg', 'arralerts'].includes(menu) ? 'sl' : menu === 'tpreset' ? 'temp' : menu === 'trait' ? 'dbarea' : 'main'; flow = null; active = null; if (pending && (pending.need === 'poly' || pending.sel)) pending = null; return; }
  if (k.startsWith('rc:')) { setRwyConfig(+k.slice(3)); return; }
  if (['range', 'rotate', 'vlen', 'ldr', 'hlen', 'vol'].includes(k) || k.startsWith('b:') || k.startsWith('c:') || k.startsWith('t:')) { saveUndo(); active = active === k ? null : k; preview = ''; pending = null; return; }
  switch (k) {
    case 'rpos': saveUndo(); pending = { k, prompt: 'MAP RPOS', need: 'point' }; return;
    case 'undo': if (undoStack.length) P = JSON.parse(undoStack.pop()); return;
    case 'default': saveUndo(); P = PREF(); S.prefSet = null; return;
    case 'daynite': saveUndo(); P.night = !P.night; return;
    case 'vector': P.vector = !P.vector; return;
    case 'dbon': P.dbOn = !P.dbOn; S.targets.forEach(t => delete t.dbShow); return;
    case 'full': P.full = !P.full; return;
    case 'hist': P.hist = !P.hist; return;
    case 'coast': P.coast = !P.coast; return;
    case 'init': pending = { k, prompt: 'INIT CNTL', need: 'target' }; return;
    case 'term': pending = { k, prompt: 'TERM CNTL', need: 'target' }; return;
    case 'susp': pending = { k, prompt: 'TRK SUSP', need: 'target' }; return;
    case 'inhib': pending = { k, prompt: 'TRK ALERT INHIB', need: 'target' }; return;
    case 'allen': S.targets.forEach(t => (t.inhib = false)); feedback[0] = 'ALL TRACKS ENABLED'; return;
    case 'voltest': testMessage(); return;
    case 'dcbon': OPT.showDcb = false; saveOpt(); applyOpt(); feedback[0] = 'DCB OFF. SETTINGS OR CTRL D SHOWS IT'; return;
    case 'nw': if (P.wins.length >= 4) { feedback[0] = 'WINDOW LIMIT'; return; } pending = { k, prompt: 'NEW WINDOW', need: 'corner', p1: null }; return;
    case 'dw': pending = { k, prompt: 'DELETE WINDOW', need: 'win' }; return;
    case 'wr': if (P.act === null) { feedback[0] = 'NO ACTIVE WINDOW'; return; } pending = { k, prompt: 'WINDOW RPOS', need: 'winpos', i: P.act }; return;
    case 'rw': if (P.act === null) { feedback[0] = 'NO ACTIVE WINDOW'; return; } pending = { k, prompt: 'RESIZE WINDOW', need: 'wingrab', i: P.act }; return;
    case 'opinits': fkey(1); return;
    case 'ppage': prefPage = prefPage ? 0 : 1; return;
    case 'psave': prefSave(false); return;
    case 'pmod': prefSave(true); return;
    case 'pdel': prefDelete(); return;
    case 'ppin': prefPin(); return;
    case 'tppage': presetPage = (presetPage + 1) % 4; return;
    case 'tpsave': pending = { k, prompt: 'SAVE: CLICK ONE ITEM', need: 'temp1' }; return;
    case 'tpdel': presetDelete(); return;
    case 'datrait': case 'daoff': if (P.dbAreas.length >= 25) { feedback[0] = 'AREA LIMIT'; return; } pending = { k, prompt: k === 'daoff' ? 'OFF AREA' : 'TRAIT AREA', need: 'poly', pts: [] }; preview = ''; return;
    case 'damod': pending = { k, prompt: 'MODIFY TRAIT AREA', need: 'area' }; return;
    case 'dadel': pending = { k, prompt: 'DELETE ONE AREA', need: 'area' }; return;
    case 'dadelall': ask([{ label: 'DELETE ALL AREAS: 2 TO CONFIRM', ok: v => v === '2' ? '' : 'CANCELLED' }], () => { saveUndo(); P.dbAreas = []; }); return;
    case 'tr:full': editArea.traits.full = !editArea.traits.full; return;
    case 'tr:vector': editArea.traits.vector = !editArea.traits.vector; return;
    case 'prpos': pending = { k, prompt: 'PREVIEW RPOS', need: 'point' }; return;
    case 'crpos': pending = { k, prompt: 'COAST RPOS', need: 'point' }; return;
    case 'alertrpos': pending = { k, prompt: 'ALERT RPOS', need: 'point' }; return;
    case 'tclosed': pending = { k, prompt: 'CLOSED AREA', need: 'poly', pts: [] }; preview = ''; return;
    case 'trestr': pending = { k, prompt: 'RESTR AREA', need: 'poly', pts: [] }; preview = ''; return;
    case 'ttext': pending = { k, prompt: 'TEXT LINE 1', need: 'text', lines: [] }; preview = ''; return;
    case 'tshow': S.temp.forEach(it => (it.hidden = false)); return;
    case 'thide': pending = { k, prompt: 'HIDE DATA', need: 'temp', sel: new Set() }; return;
    case 'tdel': pending = { k, prompt: 'DELETE GLOBAL', need: 'temp', sel: new Set() }; return;
  }
  if (k.startsWith('f:')) { const f = k.slice(2); P.fields[f] = !P.fields[f]; return; }
  if (k.startsWith('tf:')) { const f = k.slice(3); editArea.traits.fields[f] = !editArea.traits.fields[f]; return; }
  if (k.startsWith('dcb:')) { saveUndo(); P.dcbPos = k.slice(4); return; }
  if (k.startsWith('tw:')) { P.twr[k.slice(3)] = !P.twr[k.slice(3)]; return; }
  if (k.startsWith('aa:')) { const id = k.slice(3); if (arrInhibited(id)) delete S.arrInhib[id]; else S.arrInhib[id] = { until: S.t + 180, cfg: S.cfg.name }; return; }
  if (k.startsWith('ps:')) { prefLoad(k.slice(3)); return; }
  if (k.startsWith('tp:')) { if (flow && flow.pick) { preview = k.slice(3); return; } presetToggle(+k.slice(3)); return; }
  if (k.startsWith('cl:') && MP.client) { feedback[0] = 'SET BY THE HOST'; return; }
  if (k.startsWith('cl:')) { const r = RWY.find(x => 'cl:' + x.name === k); r.closed = !r.closed; return; }
}
function numGet(k) {
  if (k.startsWith('t:')) return editArea ? editArea.traits[k.slice(2)] : 0;
  return k === 'range' ? AV().range : k === 'rotate' ? AV().rot : k === 'vlen' ? P.vlen : k === 'ldr' ? P.ldr : k === 'hlen' ? P.hlen : k === 'vol' ? S.vol : k.startsWith('b:') ? P.brite[k.slice(2)] : P.chr[k.slice(2)];
}
function wheelActive(dy) {
  if (!active) return false;
  const sgn = dy < 0 ? 1 : -1, v = numGet(active);
  const step = active === 'range' ? Math.max(1, Math.round(v / 15)) : active === 'rotate' ? 2 : active === 'vol' || active.startsWith('b:') ? 3 : 1;
  if (active === 'rotate') AV().rot = (v + sgn * step + 360) % 360; else numSet(active, v + sgn * step);
  return true;
}
// finish what a middle click finishes: an area being drawn, or the items picked to hide or delete
function finishPending() {
  if (!pending) return false;
  if (pending.need === 'poly') {
    const k = pending.k, pts = pending.pts; pending = null;
    if (k === 'datrait' || k === 'daoff') newArea(k === 'daoff' ? 'off' : 'trait', pts);
    else if (pts.length >= 3) S.temp.push({ kind: k === 'tclosed' ? 'closed' : 'restr', pts });
    else feedback[0] = 'AREA NEEDS 3 POINTS';
    return true;
  }
  if (pending.need === 'temp') {
    if (pending.k === 'thide') pending.sel.forEach(it => (it.hidden = true)); else S.temp = S.temp.filter(it => !pending.sel.has(it));
    pending = null; return true;
  }
  return false;
}

// ---------------------------------------------------------------- input
let selected = null;
function pendingPrompt() {
  if (pending.need === 'text') return `${pending.prompt}: ${preview}_`;
  return `${pending.prompt}${preview ? ' ' + preview : ''}`;
}
function targetAt(x, y) {
  let best = null, bd = 18; const was = VW; if (!VW) VW = viewAt(x, y);
  for (const t of S.targets) { if (!t.disp) continue; const q = toScr(t.disp); const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = t; } }
  VW = was; return best;
}
let drag = null;
cv.addEventListener('mousedown', ev => {
  beep.unlock();
  const x = ev.offsetX, y = ev.offsetY, d = dcbRect();
  if (x >= d[0] && x < d[0] + d[2] && y >= d[1] && y < d[1] + d[3]) {
    const hit = btns.find(b => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h); if (hit && ev.button === 0) dcbClick(hit.b);
    return;
  }
  const vw = viewAt(x, y); VW = vw;
  try { mapDown(ev, x, y, vw); } finally { VW = null; }
});
function mapDown(ev, x, y, vw) {
  if (STAND.open && ev.button === 0) { if (!STAND.pick && standNear(x, y, 16)) { const e = standEnd(), w = toWorld(x, y); STAND.drag = { off: V.sub(e.at, w), x, y, moved: false }; setCursor(); return; } standClick(toWorld(x, y)); return; }
  if (ev.button === 1) {   // middle click: finish an area or a pick; on the list header, move the list; in a window, move or resize it
    ev.preventDefault();
    if (finishPending()) return;
    if (pending) return;
    if (P.coast && coastBox && x >= coastBox[0] && x <= coastBox[0] + coastBox[2] && y >= coastBox[1] && y <= coastBox[1] + coastBox[3]) pending = { k: 'crpos', prompt: 'COAST RPOS', need: 'point' };
    else if (!vw.main) { P.act = vw.i; pending = ev.shiftKey ? { k: 'rw', prompt: 'RESIZE WINDOW', need: 'wingrab', i: vw.i } : { k: 'wr', prompt: 'WINDOW RPOS', need: 'winpos', i: vw.i }; }
    return;
  }
  if (ev.button === 2) { drag = { x, y, main: !!vw.main, i: vw.i, moved: false, right: true }; return; }   // right drag moves the map; a right click edits a data block
  if (active) { active = null; preview = ''; return; }   // a click accepts the value scrolled to
  if (!pending && !edit && !flow && listClick(x, y)) return;
  const t = targetAt(x, y), m = mapRect();
  if (pending) {
    const pk = pending;
    if (pk.need === 'point') {
      if (pk.k === 'rpos') vw.v.center = toWorld(x, y);
      else if (pk.k === 'prpos') P.prevPos = [x, y];
      else if (pk.k === 'crpos') P.coastPos = [x, y];
      else if (pk.k === 'alertrpos') P.alertPos = [x, y];
      else if (pk.k === 'ttext') S.temp.push({ kind: 'text', pos: toWorld(x, y), lines: pk.lines });
      pending = null; return;
    }
    if (pk.need === 'corner') {   // a new window: one corner, then the opposite one
      if (!pk.p1) { pk.p1 = [x, y]; return; }
      const r = { x: Math.min(x, pk.p1[0]) - m[0], y: Math.min(y, pk.p1[1]) - m[1], w: Math.abs(x - pk.p1[0]), h: Math.abs(y - pk.p1[1]) };
      pending = null;
      if (!winRectOk(r, -1)) { feedback[0] = 'ILL WINDOW'; return; }
      VW = null; const c = toWorld(m[0] + r.x + r.w / 2, m[1] + r.y + r.h / 2);
      saveUndo(); P.wins.push(Object.assign(r, { center: c, range: Math.max(3, Math.round(P.range * Math.min(r.w, r.h) / Math.min(m[2], m[3]))), rot: P.rot })); P.act = P.wins.length - 1;
      return;
    }
    if (pk.need === 'win') { pending = null; if (!vw.main) { saveUndo(); P.wins.splice(vw.i, 1); P.act = null; } return; }
    if (pk.need === 'winpos') { pending = null; const w = P.wins[pk.i]; if (w) winPlace(pk.i, { x: x - m[0] - w.w / 2, y: y - m[1] - w.h / 2, w: w.w, h: w.h }); return; }
    if (pk.need === 'wingrab') {   // which side or corner of the window was taken hold of
      const w = P.wins[pk.i]; if (!w) { pending = null; return; }
      const near = (v, edge) => Math.abs(v - edge) < 16, L = near(x, m[0] + w.x), R = near(x, m[0] + w.x + w.w), T = near(y, m[1] + w.y), B = near(y, m[1] + w.y + w.h);
      if (!(L || R || T || B)) { feedback[0] = 'CLICK A SIDE OR CORNER'; pending = null; return; }
      pending = { k: 'rw', prompt: 'RESIZE: NEW POSITION', need: 'windrop', i: pk.i, L, R, T, B }; return;
    }
    if (pk.need === 'windrop') {
      const w = P.wins[pk.i]; pending = null; if (!w) return;
      let x0 = w.x, y0 = w.y, x1 = w.x + w.w, y1 = w.y + w.h;
      if (pk.L) x0 = x - m[0]; if (pk.R) x1 = x - m[0]; if (pk.T) y0 = y - m[1]; if (pk.B) y1 = y - m[1];
      winPlace(pk.i, { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }); return;
    }
    if (pk.need === 'temp1') { const it = tempAt(x, y); pending = null; if (it) presetSave(it); return; }
    if (pk.need === 'area') {
      const ar = areaAt(toWorld(x, y)); pending = null; if (!ar) return;
      if (pk.k === 'dadel') { saveUndo(); P.dbAreas = P.dbAreas.filter(o => o !== ar); }
      else if (ar.kind === 'trait') { saveUndo(); editArea = ar; menu = 'trait'; }
      return;
    }
    if (pk.need === 'poly') { pk.pts.push(toWorld(x, y)); if (pk.pts.length >= 20) finishPending(); return; }
    if (pk.need === 'temp') { const it = tempAt(x, y); if (it) pk.sel.has(it) ? pk.sel.delete(it) : pk.sel.add(it); return; }
    if (pk.need === 'target' && t) { applyTargetAction(pk, t); return; }
    return;
  }
  P.act = vw.main ? null : vw.i;   // a click in a window makes it the active one
  if (edit || flow) return;
  if (t) {
    const txt = preview.trim(), w0 = txt.split(/\s+/)[0];
    if (t.susp) { t.susp = null; return; }                                   // clicking a suspended track brings it back
    if (/^[1-9]$/.test(txt)) { if (txt !== '5') t.ldr = +txt; preview = ''; return; }
    if (!t.tagged) { if (txt && /^[A-Z0-9]{2,8}$/.test(txt)) { t.tagged = true; t.cs = txt; preview = ''; } return; }
    if (/\s(GW|FOL)\s*$/.test(preview) && t.cs) { preview = preview.replace(/\s*$/, ' ') + t.cs; return; }
    if (txt) {   // a command typed first goes to the aircraft clicked, as in vice
      if (!S.targets.some(o => o.cs === w0) && !/^\d+$/.test(w0)) { feedback[0] = atc(t.cs + ' ' + txt) || ''; preview = ''; }
      return;
    }
    const ar = areaAt(t.disp);
    t.dbShow = !(t.dbShow === undefined ? (P.dbOn && !(ar && ar.kind === 'off')) : t.dbShow);   // a plain click switches that data block
    return;
  }
  drag = { x, y, main: !!vw.main, i: vw.i, moved: false };
}
const CUR = (() => {
  const mk = (body, hx, hy, fb) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32' fill='none' stroke-linecap='square'>${body}</svg>`)}") ${hx} ${hy}, ${fb}`;
  const two = d => `<path d='${d}' stroke='#000' stroke-width='3.4'/><path d='${d}' stroke='#fff' stroke-width='1.4'/>`;
  return {
    def: mk(two('M16 5v7M16 20v7M5 16h7M20 16h7'), 16, 16, 'crosshair'),                                  // over the map: an open cross
    dcb: mk(two('M6 5l0 17 5 -5 7 0z'), 6, 5, 'default'),                                                  // over the DCB: a pointer
    cap: mk(two('M9 9h14v14h-14zM16 3v6M16 23v6M3 16h6M23 16h6'), 16, 16, 'crosshair'),                    // a DCB value has the wheel
    sel: mk(two('M11 11h10v10h-10z'), 16, 16, 'cell'),                                                     // waiting for a pick
    move: mk(two('M16 4v24M4 16h24M16 4l-3 3M16 4l3 3M16 28l-3 -3M16 28l3 -3M4 16l3 -3M4 16l3 3M28 16l-3 -3M28 16l-3 3'), 16, 16, 'move'),
    lr: mk(two('M4 16h24M4 16l4 -4M4 16l4 4M28 16l-4 -4M28 16l-4 4'), 16, 16, 'ew-resize'),
    ud: mk(two('M16 4v24M16 4l-4 4M16 4l4 4M16 28l-4 -4M16 28l4 -4'), 16, 16, 'ns-resize'),
  };
})();
let curNow = '';
function setCursor() {
  const d = dcbRect(), [x, y] = mouse || [-1, -1], need = pending && pending.need;
  const k = STAND.drag ? 'move' : STAND.open ? 'sel' : need === 'winpos' || need === 'windrop' ? 'move' : need === 'wingrab' ? (Math.abs(x - W / 2) > Math.abs(y - H / 2) ? 'lr' : 'ud')
    : active ? 'cap' : pending || flow ? 'sel' : (x >= d[0] && x < d[0] + d[2] && y >= d[1] && y < d[1] + d[3]) ? 'dcb' : 'def';
  if (k !== curNow) { curNow = k; cv.style.cursor = CUR[k]; }
}
setInterval(setCursor, 200);
cv.addEventListener('mousemove', ev => {
  mouse = [ev.offsetX, ev.offsetY]; setCursor();
  if (STAND.drag) { const D = STAND.drag; if (Math.hypot(ev.offsetX - D.x, ev.offsetY - D.y) > 3) D.moved = true; if (D.moved) { VW = viewAt(ev.offsetX, ev.offsetY); D.at = V.add(toWorld(ev.offsetX, ev.offsetY), D.off); standMove(D.at, false); VW = null; } return; }
  if (!drag) return;
  if (Math.hypot(ev.offsetX - drag.x, ev.offsetY - drag.y) > 3) drag.moved = true;
  if (OPT.noMouse || (!drag.main && !P.wins[drag.i])) return;
  VW = drag.main ? mainVW() : winVW(drag.i);
  const a = toWorld(drag.x, drag.y), b = toWorld(ev.offsetX, ev.offsetY);
  VW.v.center = V.sub(VW.v.center, V.sub(b, a)); VW = null;
  drag.x = ev.offsetX; drag.y = ev.offsetY;
});
cv.addEventListener('mouseup', ev => {
  if (drag && drag.right && !drag.moved && !pending && !flow) { VW = viewAt(ev.offsetX, ev.offsetY); const t = targetAt(ev.offsetX, ev.offsetY); VW = null; if (t && t.tagged) editStart(t); }
});
window.addEventListener('mouseup', () => { drag = null; if (STAND.drag) { const D = STAND.drag; STAND.drag = null; if (D.moved && D.at) standMove(D.at, true); setCursor(); } });
cv.addEventListener('auxclick', e => e.preventDefault());
cv.addEventListener('wheel', ev => {
  ev.preventDefault();
  if (edit) { editMove(ev.deltaY > 0 ? 1 : -1); return; }
  if (wheelActive(ev.deltaY)) return;
  if (STAND.open && STAND.sel) { VW = viewAt(ev.offsetX, ev.offsetY); const on = STAND.drag || standNear(ev.offsetX, ev.offsetY, 45); VW = null; if (on) { const d = ev.deltaY || ev.deltaX; if (d) standTurn((d < 0 ? 1 : -1) * (ev.shiftKey ? 1 : 5)); return; } }
  if (OPT.noMouse) return;
  const vw = viewAt(ev.offsetX, ev.offsetY), v = vw.v; VW = vw;
  if (ev.shiftKey) v.rot = (v.rot + ((ev.deltaY || ev.deltaX) < 0 ? 2 : -2) + 360) % 360;
  else {   // the wheel zooms about the middle of the window; with Alt, about the cursor
    const before = toWorld(ev.offsetX, ev.offsetY);
    v.range = Math.max(3, Math.min(608, Math.round(v.range * (ev.deltaY < 0 ? 0.9 : 1.1)) || 3));
    if (ev.altKey) { const after = toWorld(ev.offsetX, ev.offsetY); v.center = V.add(v.center, V.sub(before, after)); }
  }
  VW = null;
}, { passive: false });
cv.addEventListener('contextmenu', e => e.preventDefault());

function applyTargetAction(pa, t) {
  switch (pa.k) {
    case 'init': if (!t.tagged) {   // a coasted or dropped track comes back by its three digit ID; otherwise the typed callsign tags it
      const txt = preview.trim(), c = /^\d{3}$/.test(txt) && S.coasted.find(o => o.tid === txt);
      if (c) { t.cs = c.cs; t.type = t.type || c.type; t.fix = t.fix || c.fix; S.coasted = S.coasted.filter(o => o !== c); } else if (txt) t.cs = txt;
      t.tagged = !!t.cs;
    } break;
    case 'term': if (t.tagged && t.cs) coastAdd('D', t); t.tagged = false; break;
    case 'susp': t.susp = t.susp ? null : suspendLetters[(S.suspIdx = ((S.suspIdx || 0) + 1) % suspendLetters.length)]; break;
    case 'inhib': t.inhib = !t.inhib; break;
    case 'sp1': case 'sp2': pending = { k: pa.k, prompt: pa.k.toUpperCase(), need: 'text', t }; preview = ''; return;
    case 'bcn': feedback[0] = `${t.cs} BCN ${t.beacon}`; break;
  }
  pending = null; preview = '';
}

window.addEventListener('keydown', ev => {
  beep.unlock();
  const k = ev.key;
  if (document.activeElement && (document.activeElement.tagName === 'SELECT' || (document.activeElement.tagName === 'INPUT' && document.activeElement.type === 'text'))) return;
  if (ev.ctrlKey || ev.metaKey) {
    const c = k.toLowerCase();
    if (c === 'd') { ev.preventDefault(); showWin('setg', true); }
    else if (k === 'Home') { ev.preventDefault(); saveUndo(); P = PREF(); }
    else if (c === 'c' && ev.shiftKey) { ev.preventDefault(); if (mouse) { VW = viewAt(mouse[0], mouse[1]); const w = toWorld(mouse[0], mouse[1]); VW = null; feedback[0] = `CSR X ${Math.round(w[0] - TOWER[0])} Y ${Math.round(w[1] - TOWER[1])} FT`; } }
    return;
  }
  if (/^F([1-9]|1[0-2])$/.test(k)) { ev.preventDefault(); fkey(+k.slice(1)); return; }
  if (k === 'Escape') { if (flow || edit) { flow = null; edit = null; preview = ''; return; } pending = null; preview = ''; active = null; editArea = null; if (menu !== 'main') menu = 'main'; return; }
  if (edit && (k === 'ArrowUp' || k === 'ArrowDown')) { ev.preventDefault(); editMove(k === 'ArrowUp' ? -1 : 1); return; }
  if (k === 'Backspace') { ev.preventDefault(); if (edit) { preview = ''; return; } if (!preview && !flow && menu !== 'main') { menu = 'main'; editArea = null; return; } preview = preview.slice(0, -1); return; }
  if (k === 'Enter') { ev.preventDefault(); if (flow) { flowEnter(); return; } if (edit) { editMove(1); return; } if (active) { if (/^\d+$/.test(preview.trim())) numSet(active, +preview.trim()); active = null; preview = ''; return; } if (finishPending()) return; enter(); return; }
  if (k.length === 1 && !ev.metaKey && !ev.ctrlKey) {
    ev.preventDefault();
    if (pending && pending.k === 'mult' && !preview) {
      const c = k.toUpperCase();
      if (c === 'Y') { pending = { k: 'sp1', prompt: 'SP1', need: 'target' }; return; }
      if (c === 'H') { pending = { k: 'sp2', prompt: 'SP2', need: 'target' }; return; }
      if (c === 'B') { pending = { k: 'bcn', prompt: 'BCN', need: 'target' }; return; }
      if (c === 'P') { pending = { k: 'prpos', prompt: 'PREVIEW RPOS', need: 'point' }; return; }
      if (c === 'C') { pending = { k: 'crpos', prompt: 'COAST RPOS', need: 'point' }; return; }
    }
    preview += k.toUpperCase();
  }
});
function fkey(n) {
  switch (n) {
    case 1: pending = { k: 'oper', prompt: 'OP INITS OR SET ID', need: 'text' }; preview = ''; break;
    case 11: dcbClick({ k: 'nw' }); break;
    case 2: pending = { k: 'rwycfgid', prompt: 'RWY CFG', need: 'text' }; preview = ''; break;
    case 3: pending = { k: 'init', prompt: 'INIT CNTL', need: 'target' }; break;
    case 4: pending = { k: 'susp', prompt: 'TRK SUSP', need: 'target' }; break;
    case 5: pending = { k: 'term', prompt: 'TERM CNTL', need: 'target' }; break;
    case 6: P.dbOn = !P.dbOn; S.targets.forEach(t => delete t.dbShow); break;
    case 7: pending = { k: 'mult', prompt: 'MULT', need: 'none' }; preview = ''; break;
    case 8: pending = { k: 'rpos', prompt: 'MAP RPOS', need: 'point' }; break;
    case 9: if (undoStack.length) P = JSON.parse(undoStack.pop()); break;
    case 10: P.night = !P.night; break;
    case 12:
      if (S.alerts.some(a => !a.silenced)) { S.alerts.forEach(a => (a.silenced = true)); beep.stop(); feedback[0] = 'ALERT SILENCED'; }
      else pending = { k: 'inhib', prompt: 'TRK ALERT INHIB', need: 'target' };
      break;
    default: notSim();
  }
}
function enter() {
  const txt = preview.trim();
  if (pending && pending.need === 'text') {
    const t = pending.t;
    if (pending.k === 'sp1') t.sp1 = txt.slice(0, 7);
    else if (pending.k === 'sp2') t.sp2 = txt.slice(0, 7);
    else if (pending.k === 'oper') { if (/^([A-Z]{2}|\d{3})$/.test(txt)) { S.oper = txt; S.prefSet = null; feedback[0] = 'OPERATOR ' + txt; } else if (/^([A-Z]{2}|\d{3})\d{2}$/.test(txt)) { S.oper = txt.slice(0, -2); prefLoad(txt); } else feedback[0] = 'ILL OPERATOR'; }
    else if (pending.k === 'rwycfgid') setRwyConfig(+txt);
    else if (pending.k === 'ttext') {   // one or two lines of up to 16 characters, then a click for the place
      if (txt) pending.lines.push(txt.slice(0, 16));
      if (txt && pending.lines.length < 2) { pending.prompt = 'TEXT LINE 2'; preview = ''; return; }
      if (!pending.lines.length) { pending = null; preview = ''; return; }
      pending = { k: 'ttext', prompt: 'TEXT: CLICK A PLACE', need: 'point', lines: pending.lines }; preview = ''; return;
    }
    pending = null; preview = ''; return;
  }
  if (pending && pending.k === 'init' && /^[A-Z]$/.test(txt)) {   // F3 and a suspended track's letter brings it back
    const t = S.targets.find(o => o.susp === txt); if (t) t.susp = null; else feedback[0] = 'NO SUCH TRACK';
    pending = null; preview = ''; return;
  }
  if (pending && pending.k === 'mult') {
    if (txt.startsWith('V') && /^V\d+$/.test(txt)) S.vol = Math.max(1, Math.min(99, +txt.slice(1)));
    else if (txt === 'VT') testMessage();
    else if (txt === 'TC') feedback[0] = TWR_POS.filter(p => P.twr[p.id]).map(p => p.id + ': ' + p.rwys.join(' ')).join('  ') || 'TWR CFG: NONE';
    else feedback[0] = 'ILL FNCT';
    pending = null; preview = ''; return;
  }
  preview = '';
  if (!txt) return;
  if (/^[1-9]$/.test(txt)) { saveUndo(); P.ldrDir = +txt; S.targets.forEach(t => (t.ldr = null)); return; }
  if (/^\/\d{1,2}$/.test(txt)) { saveUndo(); P.ldr = Math.max(0, Math.min(15, +txt.slice(1))); return; }
  const r = atc(txt);
  feedback[0] = r || '';
}

// ---------------------------------------------------------------- controller instructions
function findTarget(word) {
  const w = word.toUpperCase();
  return S.targets.find(t => t.cs === w) || S.targets.filter(t => t.cs && t.cs.endsWith(w)).sort((a, b) => a.cs.length - b.cs.length)[0] || null;
}
// ---------------------------------------------------------------- traffic advisories and wake turbulence
// Done the way vice does it (sim/sighting.go, sim/visibility.go, wx/metar.go): the same commands, the same rules for which
// aircraft a call means and whether the pilot sees it, and the same answers.
//   TRAFFIC/oclock/miles/alt   a traffic call; alt in hundreds of feet, +10 or -5 for above or below the aircraft, or UNK
//   TRAFFIC                    "do you have the traffic?"        TRAFFIC/NOMORE   "traffic no factor"
//   TRAFFIC/INSIGHT            "... has you in sight and will maintain visual separation"
//   VISSEP                     "maintain visual separation"       APPROVED         approves the pilot's offer to do so
//   CWT                        "caution wake turbulence"
const anyOf = (...v) => v[Math.floor(Math.random() * v.length)];
function wxSeeing() {   // visibility (statute miles), ceiling (ft) and obscuration from the METAR in use
  const raw = ((S.wx && S.wx.raw) || '').split(' RMK')[0]; let vis = null, ceil = null, m;
  if ((m = /(?:^|\s)(M)?(?:(\d{1,2}) )?(\d{1,2})\/(\d{1,2})SM\b/.exec(raw))) vis = (+m[2] || 0) + +m[3] / +m[4];
  else if ((m = /(?:^|\s)(\d{1,2})SM\b/.exec(raw))) vis = +m[1];
  else if ((m = /\s(\d{4})(?:NDV)?\s/.exec(raw)) && !/^\d{4}$/.test((/\s(\d{4})KT/.exec(raw) || [])[1] || '')) vis = +m[1] >= 9999 ? 10 : +m[1] / 1609.34;
  else if (/\bCAVOK\b/.test(raw)) vis = 10;
  for (const c of raw.matchAll(/\b(BKN|OVC|VV)(\d{3})/g)) { const f = +c[2] * 100; if (ceil === null || f < ceil) ceil = f; }
  return { vis, ceil, obsc: /\s(HZ|BR|FG|MIFG|BCFG|PRFG|FZFG|FU|VA|DU|SA|PY)\b/.test(raw), vmc: !(vis !== null && vis < 3) && (ceil === null || ceil >= 1000) };
}
function visualRangeNm(obsAgl, tgtAgl) {   // METAR.EffectiveVisualRange: surface visibility stretched by the thinner haze aloft
  const w = wxSeeing(); if (w.vis === null) return 25;
  let nm = (w.vis >= 10 ? 20 : w.vis) * 0.868976; if (w.obsc) nm *= 0.85;
  const H = 2500, o = Math.max(obsAgl, 0), g = Math.max(tgtAgl, 0), d = g - o;
  const avg = Math.abs(d) <= 1 ? Math.exp(-o / H) : H / d * (Math.exp(-o / H) - Math.exp(-g / H));
  if (avg > 0) nm /= avg;
  return Math.min(nm, 25);
}
const brgTo = (a, b) => (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI + 360) % 360, hdgOff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const isTraffic = o => o.role !== 'veh' && !['gone', 'atgate', 'parked', 'coast'].includes(o.phase);
function trafficVisible(t, o) {   // trafficIsVisible
  if (!wxSeeing().vmc) return false;
  const dist = V.dist(t.pos, o.pos) / NM, dAlt = (o.alt || 0) - (t.alt || 0);
  if (Math.abs(dAlt) > dist * NM * 1.73) return false;                       // nearly overhead or underneath: not out of a cockpit
  const eff = visualRangeNm(t.alt || 0, o.alt || 0); let p = 0;
  if (eff > 0 && dist <= eff) { const u = dist / eff; if (u < 0.5) p = 0.98; else { const v = (2 * (u - 0.5)) ** 2; p = Math.max(0, 0.98 + v * (0.3 - 0.98)); } }
  if (p > 0) {
    let f = 1;                                                               // against the sky above, against the ground below
    if (dAlt > 500) f = 1.3; else if (dAlt < 0) { const tan = -dAlt / (dist * NM || 1e-6), k = Math.max(0, Math.min(1, (tan - 0.18) / (0.58 - 0.18))); f = 1 + k * (0.7 - 1); }
    p = Math.max(0.2, Math.min(1, p * f));
  }
  return Math.random() < p;
}
function trafficMatch(t, oclock, miles, callAlt, unk) {   // matchTrafficCall: which aircraft the call most likely means
  const cb = (t.hdg + (oclock % 12) * 30) % 360, r = cb * Math.PI / 180, cp = [t.pos[0] + Math.sin(r) * miles * NM, t.pos[1] + Math.cos(r) * miles * NM];
  const maxX = Math.max(2.0, 0.4 * miles); let best = null;
  for (const o of S.targets) {
    if (o === t || !isTraffic(o)) continue;
    if (!unk && Math.abs((o.alt || 0) - callAlt) > 1000) continue;
    const rng = V.dist(t.pos, o.pos) / NM, off = hdgOff(cb, brgTo(t.pos, o.pos)) * Math.PI / 180, along = rng * Math.cos(off);
    if (along <= 0 || rng * Math.sin(off) > maxX || Math.abs(along - miles) > 3.0) continue;
    if (!best || V.dist(cp, o.pos) < V.dist(cp, best.pos)) best = o;
  }
  return best;
}
const sightOf = t => t.sight || (t.sight = { seen: [], look: null });
function sightRecord(t, o) { const sg = sightOf(t); let e = sg.seen.find(x => x.o === o); if (e) sg.seen = sg.seen.filter(x => x !== e); else e = { o }; e.at = S.t; sg.seen.push(e); return e; }
function sightRecent(t) { const sg = sightOf(t); sg.seen = sg.seen.filter(e => isTraffic(e.o) && S.targets.includes(e.o) && S.t - e.at < 600); return sg.seen[sg.seen.length - 1] || null; }
const SEEN = () => anyOf('We have the traffic', 'Traffic in sight', 'We see the traffic', 'Got the traffic'), LOOKING = () => anyOf('Looking', "We're looking", 'Looking for traffic', "We'll keep an eye out");
const IMC = () => anyOf("We're in IMC", "We're IMC", 'In the clouds', 'IMC');
function trafficCall(t, oclock, miles, alt) {   // TrafficAdvisory / handleTrafficAdvisory
  const sg = sightOf(t); sg.look = null; sg.seen.forEach(e => (e.offered = false));
  if (!wxSeeing().vmc) return IMC();
  const o = trafficMatch(t, oclock, miles, alt.unk ? 0 : alt.rel ? (t.alt || 0) + alt.ft : alt.ft, !!alt.unk);
  if (!o) return LOOKING();                                                  // nothing there: looking, and nothing to report later
  if (trafficVisible(t, o)) {
    const e = sightRecord(t, o); e.offered = Math.random() < 0.3;
    return e.offered ? anyOf('We have the traffic, will maintain visual separation', "Traffic in sight, we'll maintain visual", 'We see the traffic, will maintain visual separation') : SEEN();
  }
  if (Math.random() >= 0.12) sg.look = { o, at: S.t + 10 + Math.random() * 10 };   // most pilots who are looking speak up when they find it
  return LOOKING();
}
function trafficInquiry(t) {   // the bare TRAFFIC: "do you have the traffic?"
  const sg = sightOf(t);
  if (sg.look) { const o = sg.look.o; if (!S.targets.includes(o) || !isTraffic(o)) sg.look = null; else if (trafficVisible(t, o)) { sightRecord(t, o); sg.look = null; return SEEN(); } else return LOOKING(); }
  if (!wxSeeing().vmc) return IMC();
  const r = sightRecent(t); if (r && Math.abs((r.o.alt || 0) - (t.alt || 0)) <= V.dist(t.pos, r.o.pos) * 1.73) { r.at = S.t; return SEEN(); }
  const c = S.targets.filter(o => o !== t && isTraffic(o) && Math.abs((o.alt || 0) - (t.alt || 0)) < 1000 && V.dist(t.pos, o.pos) < 3 * NM && hdgOff(t.hdg, brgTo(t.pos, o.pos)) < 60);
  const WHERE = () => anyOf('Where was that traffic', 'Where was the traffic', 'Where was that traffic again', 'Say again on the traffic');
  if (!c.length) return WHERE();
  const near = c.reduce((a, b) => (V.dist(t.pos, a.pos) < V.dist(t.pos, b.pos) ? a : b)), nb = brgTo(t.pos, near.pos);
  if (c.some(o => hdgOff(nb, brgTo(t.pos, o.pos)) > 30)) return WHERE();     // more than one place it could be
  sightRecord(t, near); return SEEN();
}
function trafficLooks() {   // pilots who said "looking" find the traffic a little later and say so
  for (const t of S.targets) {
    const sg = t.sight; if (!sg || !sg.look || S.t < sg.look.at) continue;
    const o = sg.look.o;
    if (t.phase === 'gone' || !S.targets.includes(o) || !isTraffic(o) || (t.role === 'arr' && t.phase === 'final' && !t.onTwr)) { sg.look = null; continue; }
    if (trafficVisible(t, o)) { sightRecord(t, o).offered = false; sg.look = null; radio(t.cs, `${t.cs}, ${anyOf("we've got the traffic", 'we have the traffic in sight', 'traffic in sight now')}.`); }
    else sg.look.at = S.t + 7 + Math.random() * 8;
  }
}
const groupTyped = txt => { const w = txt.trim().split(/[\s,]+/); return w.length > 2 && w[0] !== w[1] && [w[0], w[1]].every(c => S.targets.some(t => t.cs === c && t.phase !== 'gone')); };
function atc(txt) {
  if (MP.client) { MP.tell({ k: 'cmd', text: txt }); return ''; }
  if (MP.on && !groupTyped(txt)) { const w = txt.split(/\s+/), t = findTarget(w[0]), p = posOf(t); if (t && !/^SP[12]$/i.test(w[1] || '') && !covers(MP.ctl || 'host', p)) return 'ON ' + posShort(p) + ' FREQUENCY'; if (RB_JOIN && !RB_JOIN.pos) RB_JOIN.pos = p; MP.rnext = p; }
  { const w = txt.trim().split(/[\s,]+/), G = []; while (w.length > 1 && S.targets.some(t => t.cs === w[0] && t.phase !== 'gone') && !G.includes(w[0])) G.push(w.shift()); if (G.length > 1) return G.map(cs => atc(cs + ' ' + w.join(' '))).filter(Boolean).join(' / '); }      // "DAL1 AAL2 X 22R"
  return atcOwn(txt);
}
const posShort = id => { const p = POS.find(x => x.id === id); return p ? p.name.toUpperCase() : 'ANOTHER'; };
function atcOwn(txt) {   // an instruction: whatever the pilot says back is a reply, and others wait for it
  if (!MUTE) answered();
  closureSync(); const own = !RB_JOIN; if (own) RB_JOIN = { cs: null, parts: [], after: [], pos: MP.on ? MP.rnext : null };
  REPLYING++; try { return atcDo(txt); } finally { REPLYING--; if (!MP.ctl || MP.ctl === 'host') VOICE.clearAt = performance.now() + 1500; if (own) { const j = RB_JOIN; RB_JOIN = null; rbLater(j); } }
}
function atcDo(txt) {
  const words = txt.replace(/\bATIS\/([A-Za-z])\b/, 'ATIS $1').split(/\s+/);
  const t = findTarget(words[0]);
  if (!t) return 'NO SUCH AIRCRAFT';
  if (isUnit(t)) return unitDo(t, words);
  if (t.onDep && t.role !== 'veh' && ['climb', 'goaround', 'takeoff'].includes(t.phase)) return 'NOT ON YOUR FREQUENCY';      // with departure now: it hears nothing from here
  if (t._ask) { if (['STBY', 'RDY', 'UP', 'PARKING', 'SAC', 'CALLSIGN', 'AGAIN', 'POS', 'INTENT'].includes(words[1])) t._ask.next = S.t + (words[1] === 'STBY' ? 180 : 90); else t._ask = null; }      // answered
  if (t.role === 'veh' && !(t.ops && ['X', 'ON', 'CROSS', 'HP', 'C', 'CONT', 'HS', 'ROGER', 'STBY', 'UP', 'VAC', 'TURN', 'CV', 'AGAIN', 'POS', 'EXP', 'X2'].includes((words[1] || '').toUpperCase()))) return t.ops ? 'A VEHICLE: CV <TWYS>, CROSS, HOLD POSITION, CONTINUE, VACATE AND TURN AROUND ONLY' : 'A VEHICLE: IT GIVES WAY BY ITSELF';
  if (t.ops && (words[1] || '').toUpperCase() === 'CV') { const sp = parseTaxiTokens(words.slice(2)); if (sp.err) return sp.err; const w = sp.via.map(phon).join(', '), ok = opsVia(t, sp);
    radio(t.cs, ok ? `Proceed ${sp.via[0][0] === '@' ? 'on' : 'via'} ${w}${sp.cross.map(c => ', cross runway ' + c).join('')}${sp.holds.map(h => findRwy(h) ? ', hold short runway ' + h : ', hold short of ' + phon(h)).join('')}, ${t.cs}.` : `Unable ${w} from here, ${t.cs}.`); return ''; }
  if (t.ops) { const c0 = (words[1] || '').toUpperCase(); if (c0 === 'HP') t.opsHeld = true; else if (['C', 'CONT', 'X', 'ON', 'CROSS'].includes(c0)) { t.opsHeld = false; if (c0[0] === 'C' && c0 !== 'CROSS') t.opsForce = S.t + 45; }
    if (c0 === 'VAC' || c0 === 'TURN') { const ok = c0 === 'TURN' ? (t.opsHeld = false, t.hold = false, t.opsForce = S.t + 25, opsTurnBack(t, true) || opsMove(t)) : opsMove(t); radio(t.cs, ok ? `${c0 === 'TURN' ? 'Turning around' : 'Vacating the taxiway'}, ${t.cs}.` : `Unable, ${t.cs}.`); return ''; } }
  let cmd = words[1] || '', args = words.slice(2);
  if (t.tow) { if (['C', 'CONT', 'APPROVED'].includes(cmd) && (t.phase === 'ready' || (t.rampSelf && t.rampSelf.called))) { cmd = 'T'; args = ['HANGAR']; } else if (cmd === 'CV' && !t.taxiSpec) { cmd = 'T'; args = ['HANGAR', ...args]; }
    if (!['T', 'TAXI', 'CV', 'HS', 'X', 'CROSS', 'HP', 'C', 'CONT', 'GW', 'FOL', 'PUSH', 'PB', 'ROGER', 'STBY', 'UP', 'EXP', 'APPROVED', 'RDY', 'PARKING', 'CALLSIGN', 'SAC', 'RBH', 'AGAIN', 'POS', 'INTENT', 'TURN', 'X2'].includes(cmd)) return 'AN AIRCRAFT IN TOW'; }
  // "approved" to the other way into the ramp the crew offered
  if ((cmd === 'APPROVED' || cmd === 'AFFIRM' || ((cmd === 'C' || cmd === 'CONT') && !t.hold)) && t.altEntry && t.role === 'arr' && t.phase === 'taxi') { cmd = 'T'; args = ['RAMP', t.altEntry]; }
  if ((cmd === 'APPROVED' || cmd === 'AFFIRM' || cmd === 'ROGER') && t._dq && t._dq.n && !t.onDep && ['climb', 'goaround'].includes(t.phase)) cmd = 'FC';      // yes, over to departure
  t._told = S.t; if (t.quiet && t.quietAt !== S.t) t.quiet = false;      // spoken to: no longer only listening
  if ((cmd === 'T' || cmd === 'TAXI') && args[0] === 'GATE') t.saidDest = 'the gate'; else if (!RB_JOIN) t.saidDest = null;
  const cs = t.cs;
  const rb = s => radio(cs, s);
  if (t.emChk === 'wait' && ['T', 'TAXI', 'CV', 'C', 'CONT', 'X', 'TURN', 'EX', 'EXIT', 'VAC', 'VACATE', 'ROLL'].includes(cmd) && (t.phase === 'clear' || t.emStopped)) { rb(`Unable, we're holding for the fire trucks, ${cs}.`); return ''; }
  // an arrival flown by vice is on approach's frequency until approach sends it to the tower: it hears nothing said here
  if (t.role === 'arr' && t.phase === 'final' && !t.onTwr) return 'NOT ON YOUR FREQUENCY';
  if (t.onDep && ['climb', 'goaround'].includes(t.phase)) return 'WITH DEPARTURE';
  // what this instruction settles, the pilot no longer asks for: a call of its own still waiting for the frequency is dropped
  if (['T', 'TAXI', 'CV', 'X', 'CROSS', 'LUAW', 'CTO', 'CL', 'CTL', 'PUSH', 'PB', 'FC', 'TO', 'C', 'CONT', 'GW', 'FOL', 'HS', 'GA', 'EX', 'EXIT', 'VAC', 'VACATE', 'ROLL', 'TURN'].includes(cmd)) dropCalls(cs);
  if (SPD_CMD.test(cmd)) {
    if (t.role !== 'arr' || t.phase !== 'final') return cmd === 'S' ? 'ILL CMD' : 'NOT ON FINAL';
    return speedCmd(t, cmd, rb);
  }
  if (HDG_CMD.test(cmd)) return headingCmd(t, cmd, rb);
  // "your EDCT is 1805", "clock time I show is 1713": the crew will not go before its window; EDCT alone asks whether it knows its own
  if (cmd === 'EDCT') {
    if (t.role !== 'dep' || t.tow) return 'NOT A DEPARTURE'; const z = args[0] || '';
    if (!z) { rb(`${t.wait && t.wait.z ? `${anyOf('Affirmative', 'Yes')}, we have ${t.wait.z}` : "Negative, we don't have one"}, ${cs}.`); return ''; }
    if (z === 'OFF') { if (t.wait && t.wait.z) t.wait = null; if (!flwRow(cs)) idsDo({ do: 'reldel', cs }); rb(`Copy, released, ${cs}.`); return ''; }
    if (!/^([01]\d|2[0-3])[0-5]\d$/.test(z)) return 'EDCT <HHMM>'; const n = new Date(+simNow()), at = new Date(+n); at.setUTCHours(+z.slice(0, 2), +z.slice(2), 0, 0); if (at - n < -6 * 36e5) at.setUTCDate(at.getUTCDate() + 1); else if (at - n > 18 * 36e5) at.setUTCDate(at.getUTCDate() - 1);
    t.wait = { until: Infinity, z, at: +at }; idsDo({ do: 'rel', cs, t: { kind: 'at', at: +at }, edct: true, dest: t.dest || '' }); const m = Math.round((at - n) / 60e3);
    rb(`${z} for wheels up${m > 25 ? anyOf(", we'll hold wherever you need us", '') : ''}, ${cs}.`); return '';
  }
  if (cmd === 'REL') {      // "released for departure at 0145" (4-3-4): from two minutes before it to one after; "released" by itself: any time
    if (t.role !== 'dep' || t.tow) return 'NOT A DEPARTURE'; const z = args[0] || '';
    if (!z) { if (t.wait && (t.wait.z || t.wait.rel)) t.wait = null; if (!flwRow(cs)) idsDo({ do: 'reldel', cs }); rb(`Released${gateFree(t) && t.phase === 'atgate' ? (t.gate && t.gate.pushOntoTwy ? ', ready to push' : ", we'll push with ramp") : ''}, ${cs}.`); return ''; }
    if (!/^([01]\d|2[0-3])[0-5]\d$/.test(z)) return 'REL <HHMM>'; const n = new Date(+simNow()), at = new Date(+n); at.setUTCHours(+z.slice(0, 2), +z.slice(2), 0, 0); if (at - n < -6 * 36e5) at.setUTCDate(at.getUTCDate() + 1); else if (at - n > 18 * 36e5) at.setUTCDate(at.getUTCDate() - 1);
    t.wait = { until: Infinity, z, at: +at, rel: true }; if (!(flwRow(cs) && flwRow(cs).t)) idsDo({ do: 'rel', cs, t: { kind: 'at', at: +at }, edct: false, dest: t.dest || '' }); rb(`Released at ${z}, ${cs}.`); return '';
  }
  if (cmd === 'SOULS') { rb(`${soulsSay(t)[0].toUpperCase() + soulsSay(t).slice(1)}, ${cs}.`); return ''; }
  if (cmd === 'EMQ') { const E = t.em, K = emK(t); rb(E && E.dec ? `Affirmative, declaring an emergency, ${K.name.toLowerCase().replace(/,.*/, '')}, ${cs}.` : E && E.n ? `Negative, not at this time, ${cs}.` : `Negative, ${cs}.`); return ''; }
  if (cmd === 'NATURE') { const K = t.em && t.em.n ? emK(t) : null; rb(K ? `${K.name.replace(/,.*/, '')}, ${cs}.` : `Negative, no emergency here, ${cs}.`); return ''; }
  if (cmd === 'BRAKE') {
    if (t.role === 'arr' && t.touch && ['rollout', 'exit', 'clear', 'taxi', 'holding'].includes(t.phase)) { t._brkSaid = true; if (wxPerf().rank) brakeNote(t); rb(`Braking action ${brakeWord(t)}, ${cs}.`); return ''; }
    if (t.role === 'arr' && t.phase === 'final') { t._brkAsk = true; rb(`${anyOf("Wilco, we'll let you know", 'Will do on the rollout')}, ${cs}.`); return ''; } rb(`Unable, we haven't been on the runway, ${cs}.`); return '';
  }
  if (cmd === 'BIRDS') { rb(`${anyOf("Roger, we'll keep an eye out", 'Copy the birds', 'Roger, looking')}, ${cs}.`); return ''; }
  if (cmd === 'TRAFFIC' || cmd.startsWith('TRAFFIC/')) {
    const a = cmd.split('/').slice(1);
    if (!a.length) { rb(`${trafficInquiry(t)}, ${cs}.`); return ''; }
    if (a.length === 1 && a[0] === 'NOMORE') { sightOf(t).look = null; rb(`Roger, ${cs}.`); return ''; }
    if (a.length === 1 && a[0] === 'INSIGHT') { const sg = sightOf(t); sg.look = null; sg.seen.forEach(e => (e.offered = false)); rb(`${anyOf('Roger', 'Copy the traffic', 'Copy traffic')}.`); return ''; }   // nothing to look for: no callsign
    const oc = +a[0], mi = +a[1], m = /^(?:(UNK)|([+-])?(\d{1,3}))$/.exec(a[2] || '');
    if (a.length !== 3 || !(oc >= 1 && oc <= 12) || !(mi >= 1) || !m) return 'TRAFFIC/OCLOCK/MILES/ALT (ALT IN HUNDREDS, +10, -5 OR UNK)';
    rb(`${trafficCall(t, oc, mi, m[1] ? { unk: true } : { ft: (m[2] === '-' ? -1 : 1) * 100 * +m[3], rel: !!m[2] })}, ${cs}.`); return '';
  }
  switch (cmd) {
    case 'CL': case 'CTL': // cleared to land
      if (t.phase !== 'final') return 'NOT ON FINAL';
      t.landClr = true; rb(`${rwSay(t.rwy)[0].toUpperCase() + rwSay(t.rwy).slice(1)}, cleared to land, ${cs}.`); return '';
    case 'GA':
      if (t.phase === 'final' || t.phase === 'rollout') { if (t.link) { t.gaSent = true; viceGoAround(t); } else goAround(t); rb(`Going around, ${cs}.`); return ''; }
      return 'NOT ON FINAL';
    case 'PUSH': case 'PB': { // only for stands that push onto a taxiway; the rest belong to ramp
      if (t.phase === 'push') return 'ALREADY PUSHING';
      if (t.phase !== 'atgate' || !t.gate) return 'NOT AT A GATE';
      const held = gateFree(t); if (!t.gate.pushOntoTwy && held) { rb(`Copy, we'll push with ramp, ${cs}.`); return ''; }
      if (!t.gate.pushOntoTwy) { rb(`Ramp's handling our push, ${cs}.`); return ''; }
      const dir = (args[0] || '').replace(/^TAIL|^T(?=[NSEW])/, '');
      if (dir && PUSH_DIRS[dir] === undefined) return 'PUSH [N|NE|E|SE|S|SW|W|NW]';
      rb(`Push approved${dir ? ', tail ' + PUSH_SAY[dir] : ''}, ${cs}.`);
      t.pushDir = dir; t.pushApproved = true; t.rampPushAt = S.t + 8 + Math.random() * 12;      // the crew passes it to the tug, brakes off, and then it moves
      return '';
    }
    case 'T': case 'TAXI': case 'CV': { // T <dest> <twys...> [X <rwy>] [HS <twy|rwy>]   CV <twys...> keeps the destination
      if (t.phase === 'atgate') { rb(t.gate && t.gate.pushOntoTwy ? `We'll need a push first, ${cs}.` : `We're still at the gate with ramp, ${cs}.`); return ''; }
      if (t.phase === 'push') return 'STILL PUSHING';
      if (t.role === 'arr' && ((!t.link && ['rollout', 'exit'].includes(t.phase)) || (t.phase === 'final' && t.onTwr)) && cmd !== 'CV') {   // on final, or before it is clear of the runway: read back now, taxied when it is off
        const sp = /^(RAMP|GATE)$/.test(args[0] || '') ? { kind: 'gate', gate: { term: t.term } } : parseTaxiDest(t, args[0] || ''); if (sp.err) return sp.err;
        Object.assign(sp, parseTaxiTokens(args.slice(1))); if (sp.err) return sp.err;
        // "exit at Whiskey Whiskey, right on Bravo to the ramp": the first taxiway is the way off, where it is one
        if (['final', 'rollout'].includes(t.phase) && !t.exitAsked && args[1] && runwayNodes(t.rwy).some(n => G.adj[n].some(i => G.edges[i].name === args[1] && !G.edges[i].rwy))) { const tn = t.saidTurns, m = MUTE; MUTE = true; try { atcDo(cs + ' EX ' + args[1]); } finally { MUTE = m; } t.saidTurns = tn; }
        t.pendTaxi = { args: args.slice(), turns: t.saidTurns }; if (t.phase !== 'final') t.onGnd = true; rb(taxiReadback(t, sp, false, null)); return '';
      }
      if (!['ready', 'clear', 'holding', 'taxi'].includes(t.phase)) return 'UNABLE';
      if (t.goBack && cmd !== 'CV') { if (RWYEND[(args[0] || '').split('@')[0]]) { rb(`Unable, we need to go back to the gate, ${cs}.`); return ''; } t.goBack = false; t.role = 'arr'; t.onGnd = true; t.onTwr = false; t.gateDest = null; t.gate = null; planGate(t); }      // from here it is an aircraft going in
      let spec;
      if (cmd === 'CV') { if (!t.taxiSpec) return 'NO CLEARANCE TO AMEND'; spec = { ...t.taxiSpec, ...parseTaxiTokens(args) }; }
      else { spec = parseTaxiDest(t, args[0] || ''); if (spec.shut) { rb(`Unable, ${termSay(spec.shut)} is closed, ${cs}.`); return ''; } if (spec.no) { rb(`Unable, ${spec.no}, ${cs}.`); return ''; } if (spec.err) return spec.err; Object.assign(spec, parseTaxiTokens(args.slice(1))); }
      if (spec.err) return spec.err;
      let res = holdOnWay(t, spec, buildTaxi(t, spec));
      if (res.err && t.progAt === S.t && spec.via.length) {      // "left on Bravo" and no more: along it as far as it can go toward its runway, and there it waits to be told
        PROGRESSIVE = true; let r2; try { r2 = buildTaxi(t, spec); } finally { PROGRESSIVE = false; }
        if (r2 && !r2.err) { const nm = spec.via[spec.via.length - 1], k = r2.names.lastIndexOf(nm), nx = k >= 0 ? r2.names.slice(k + 1).find(x => x && x !== nm && !/^RWY/.test(x)) : null; if (k >= 0) { applyTaxi(t, spec, r2); if (nx) t.holdShorts = [nx, ...(spec.holds || [])]; const T_ = saidTurnsNow(t); rb(`${spec.via.map((n, i) => { const d = T_ && turnTaken(t, r2, n, T_[n]) ? (T_[n] === 'L' ? 'left ' : 'right ') : ''; return i || !d ? d + phon(n) : d[0].toUpperCase() + d.slice(1) + 'on ' + phon(n); }).join(', ')}, ${cs}.`); return ''; } }
      }
      if (res.err) { rb(`Unable, ${res.say || res.err.toLowerCase()}, ${cs}${/can you confirm$/.test(res.say || '') ? '?' : '.'}`); return ''; }
      // an intersection with less runway ahead of it than the type needs
      if (spec.kind === 'rwy' && spec.at && res.startPos) { const e = RWYEND[spec.rwy], left = V.dist(e.start, e.far) - ((res.startPos[0] - e.start[0]) * e.dir[0] + (res.startPos[1] - e.start[1]) * e.dir[1]), R_ = ROLLS[t.type] || (t.heavy || isSuper(t) ? [6500] : [4600]); if (left < R_[0] * 1.08) { rb(`Unable ${rwSay(spec.rwy)} at ${phon(spec.at)}, not enough runway, ${cs}.`); return ''; } }
      if (t.role === 'arr' && t.phase === 'clear' && !t.link && (spec.via || []).length && (cornerOf(res.pts, t.hdg, 260) > 150 || (() => { const T_ = saidTurnsNow(t), nm = spec.via.find(v => v !== t.exitName), d = T_ && nm && T_[nm], w = d ? hdgOnto(res, nm) : null; if (w === null) return false; const k1 = res.names.findIndex(x => x === nm); let k2 = k1; while (k2 + 1 < res.pts.length && res.names[k2] === nm && V.dist(res.pts[k1], res.pts[k2]) < 60) k2++; const w1 = angDiff(t.hdg, hdgOf(V.sub(res.pts[k2], res.pts[k1]))); if ((d === 'R' ? w1 : -w1) > 30 && Math.abs(w1) < 150) return false;      // it does turn that way onto it, and soon off it again
        const go = angDiff(t.hdg, w), opp = angDiff(t.hdg, (w + 180) % 360); return !((d === 'R' ? go : -go) > 30) && (d === 'R' ? opp : -opp) > 125; })())) { const w8 = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(((t.hdg + MAGVAR + 360) % 360) / 45) % 8]; const T_ = saidTurnsNow(t), nm = T_ && spec.via.find(v => T_[v] && v !== t.exitName); let q = null; if (nm) { t.saidTurns = null; try { q = holdOnWay(t, spec, buildTaxi(t, spec)); } catch (e) { q = null; } t.saidTurns = T_; }
        const w = q && !q.err ? hdgOnto(q, nm) : null, other = w !== null && cornerOf(q.pts, t.hdg, 260) <= 150 && Math.abs(angDiff(t.hdg, w)) > 30 && (angDiff(t.hdg, w) > 0) !== (T_[nm] === 'R');
        rb(other ? `Unable ${T_[nm] === 'L' ? 'left' : 'right'} on ${phon(nm)}, that's a ${T_[nm] === 'L' ? 'right' : 'left'} for us from here, ${cs}.` : `Unable, we're facing ${w8}, we can't make that turn, ${cs}.`); return ''; }
      applyTaxi(t, spec, res);
      rb(taxiReadback(t, spec, cmd === 'CV', res));
      // vice can only fly a departure from a runway its scenario departs
      if (t.viceDep && spec.kind === 'rwy' && LINK.info && (LINK.info.depRunways || []).length && !LINK.info.depRunways.includes(spec.rwy)) return `VICE DEPARTS ${LINK.info.depRunways.join(' ')} ONLY`;
      return '';
    }
    case 'HS': { // hold short of a taxiway or runway
      const x = args[0]; if (!x) return 'HS <TWY|RWY>';
      const r = findRwy(x);
      // 3-7-2 "hold short of runway (number) approach", 3-7-5 "... ILS critical area": the area is read back; the marking it stops at is the runway's
      if (r) { t.crossCleared.delete(r.name); rb(`Hold short runway ${x}${{ ILS: ' ILS critical area', APP: ' approach', DEP: ' departure' }[args[1]] || ''}, ${cs}.`); return ''; }
      if (!G.edges.some(e => e.name === x)) return `NO TAXIWAY ${x}`;
      if (partWay(t, 'HS', x)) { rb(`Hold short of ${phon(x)}, ${cs}.`); return ''; }
      t.holdShorts = [x, ...(t.holdShorts || []).filter(h => h !== x)];
      rb(`Hold short of ${phon(x)}, ${cs}.`); return '';
    }
    case 'X': case 'CROSS': { // cross a runway
      const x = args[0]; const r = (x && findRwy(x)) || (t._hsRwy && !x ? t._hsRwy : null);
      if (!r) return 'X <RWY>';
      if (goesAlong(t, r) && !clearedFor(t, r)) { rb(`${anyOf('Confirm', 'Verify')} we can taxi on runway ${x || r.ids[0]}, ${cs}.`); return ''; }      // its route goes along that runway, not over it
      if (barsLit(r, t) && t.gs < 1 && (t.stopReason || '').startsWith('hs:' + r.name)) { rb(`Unable, ${anyOf("we've got red lights", 'the lights are still red', 'red lights on the runway')}, holding short runway ${x || r.ids[0]}, ${cs}.`); return ''; }
      if (partWay(t, 'X', x || r.ids[0])) { rb(`Cross ${rwSay(x || r.ids[0])}, ${cs}.`); return ''; }
      t.crossCleared.add(r.name); t.stopReason = '';
      rb(`Cross ${rwSay(x || r.ids[0])}, ${cs}.`); return '';
    }
    // onto a runway its route goes along, where it was told to hold short of it or stopped for red lights: ON 13L
    case 'ON': {
      const x = args[0], r = x && findRwy(x); if (!r) return 'ON <RWY>';
      if (!goesAlong(t, r)) { rb(`${anyOf('Say the taxiway to leave', 'Where do you want us off')} runway ${x}${''}, ${cs}.`.replace('us off runway', 'us to leave runway')); return ''; }
      if (barsLit(r, t) && t.gs < 1 && (t.stopReason || '').startsWith('hs:' + r.name)) { rb(`Unable, ${anyOf("we've got red lights", 'the lights are still red', 'red lights on the runway')}, holding short runway ${x}, ${cs}.`); return ''; }
      t.crossCleared.add(r.name); t.stopReason = ''; rb(`${t.ops ? 'Proceed' : 'Taxi'} on runway ${x}, ${cs}.`); return '';
    }
    // 3-7-2: one crossing at a time, and the first runway is behind it before the next is given
    case 'X2': rb(`${anyOf("we'll hold short", "we'll be holding short")} of runway ${args[0]} for that one, ${cs}.`); return '';
    // progressive taxi, "turn right next taxiway", "make the next left", "straight ahead": TURN R | TURN L | TURN S
    case 'TURN': {
      const d = (args[0] || '')[0]; if (!/^[LRS]$/.test(d || '')) return 'TURN L | R | S';
      if (!['ready', 'clear', 'holding', 'taxi'].includes(t.phase) || t.rampSelf) return 'UNABLE';
      const q = nextTurn(t, d); if (!q) { rb(`${anyOf('Say the taxiway again', 'Which taxiway')}, ${cs}.`); return ''; }
      const spec = t.taxiSpec ? { ...t.taxiSpec } : parseTaxiDest(t, t.role === 'arr' ? 'RAMP' : t.rwy || ''); if (spec.err) return spec.err; Object.assign(spec, { via: d === 'S' ? [q.on] : q.on ? [q.on, q.name] : [q.name], holds: [], cross: [] });
      t.saidTurns = null; let res = buildTaxi(t, spec), part = false; if (res.err) { PROGRESSIVE = part = true; try { res = buildTaxi(t, spec); } finally { PROGRESSIVE = false; } } if (res.err) { rb(`Unable, ${res.say || res.err.toLowerCase()}, ${cs}.`); return ''; }
      applyTaxi(t, spec, res);
      if (part) { const nm = d === 'S' ? q.on : q.name, k = res.names.lastIndexOf(nm), nx = k >= 0 ? res.names.slice(k + 1).find(x => x && x !== nm && !/^RWY/.test(x)) : null; if (nx) t.holdShorts = [nx]; }      // along that taxiway as far as the next one it would need, and it waits there to be told
      rb(d === 'S' ? `Straight ahead on ${phon(q.on)}, ${cs}.` : `${d === 'L' ? 'Left' : 'Right'} on ${phon(q.name)}, ${cs}.`); return '';
    }
    case 'GW': case 'FOL': { // give way to / follow another aircraft
      const o = findTarget(args[0] || '');
      if (!o || o === t) return 'GW <CALLSIGN>';
      if (cmd === 'FOL') {
        if (!['ready', 'clear', 'holding', 'taxi'].includes(t.phase)) return 'UNABLE';
        const who = typeShort(o);
        // the same taxiways it is using from here, to our own runway or ramp
        const names = []; if (o.path && o.pathNames) for (let k = o.pi; k < o.pathNames.length; k++) { const n = o.pathNames[k]; if (n && !/^RWY/.test(n) && names[names.length - 1] !== n) names.push(n); }
        const dest = t.role === 'arr' ? 'RAMP' : t.rwy || o.rwy || '', keep = { holds: t.holdShorts || [], cross: [...t.crossCleared].map(x => x.split(' - ')[0]).filter(x => findRwy(x)) };
        let done = false; const len = r => r.pts.reduce((x, q, k) => k ? x + V.dist(q, r.pts[k - 1]) : 0, 0);
        for (let to = names.length; to >= 0 && !done; to--) {        // join its route wherever that is shortest from here, and keep the rest of it
          let best = null;
          for (let from = 0; from <= to; from++) { const sp = parseTaxiDest(t, dest); if (sp.err) break; Object.assign(sp, { via: names.slice(from, to), ...keep }); const r = buildTaxi(t, sp); if (r.err) continue; const L = len(r) + (from === to && to ? 1500 : 0); if (!best || L < best.L) best = { sp, r, L }; }
          if (best) { applyTaxi(t, best.sp, best.r); done = true; }
        }
        if (!done && !t.path) { rb(`Unable to follow ${who}, we need a route, ${cs}.`); return ''; }
        t.follow = { o, since: S.t, behind: false }; t.hold = false; t.giveWay = null;
        rb(`Follow ${who}, ${cs}.`); return '';
      }
      t.giveWay = { t: o, since: S.t }; t.follow = null; t.hold = false; t.holdClear = null;      // it goes on by itself after that one, so nothing else holds it
      const who = typeShort(o);
      rb(`${anyOf('Give way to', 'Give way to', 'Giving way to', "We'll give way to")} ${who}, ${cs}.`); return '';
    }
    case 'HP': if (t.role === 'dep' && t.phase === 'takeoff') { if (t.gs < 1) return atcDo(cs + ' CTC'); rb(`We're already rolling, ${cs}.`); return ''; }      // only "stop", "abort" or "cancel takeoff clearance" stops one on the roll (3-9-11)
      if (t.phase === 'lined' || t.phase === 'lineup') { t.cto = false; rb(`Continue holding, ${cs}.`); return ''; }      // 3-9-4 "continue holding"
      if (t.tow) { const r = RWY.find(x => hullAt(t, t.pos, t.hdg).some(p => inPoly(p, x.poly)) || inPoly(t.pos, x.poly)); if (r) { t.holdClear = r.name; rb(`We'll stop clear of runway ${r.ids[0]}, ${cs}.`); return ''; } }
      if (t.phase === 'atgate' && t.role === 'dep') { gateHold(t); rb(`Holding at the gate, ${cs}.`); return ''; }
      if (t.phase === 'push' && args[0] === 'PUSH') { rb(`We're already pushing, ${cs}.`); return ''; }
      t.hold = true; rb(`${args[0] === 'WAKE' ? 'Holding for wake turbulence' : 'Holding position'}, ${cs}.`); return '';
    // 3-9-11 "cancel takeoff clearance": before the roll the aircraft stays where it is; early in the roll it stops on the runway
    case 'CTC': {
      if (t.role !== 'dep') return 'NOT A DEPARTURE';
      if (t.phase === 'takeoff') { if (t.gs > 100 || t.alt > 0) { rb(`Unable, we're past a hundred knots, continuing, ${cs}.`); return ''; }
        if (t.gs < 1) { t.phase = 'lined'; t.gs = 0; t.cto = false; t.rollAt = 0; t.rollWait = null; rb(`Cancel takeoff clearance, holding in position, ${cs}.`); return ''; }      // it had not begun to roll
        if (t.viceDep && t.viceDep.sent) sysNote(`${t.cs} is already rolling in vice, which cannot take it back: delete it there.`);
        t.abort = true; t.cto = false; rb(`Stopping, ${cs}.`); return ''; }
      if (!t.cto) return 'NOT CLEARED FOR TAKEOFF';
      t.cto = false; rb(`Cancel takeoff clearance, ${t.phase === 'lined' || t.phase === 'lineup' ? 'holding in position' : 'holding short'}, ${cs}.`); return '';
    }
    // 3-10-9 "turn left at (taxiway)", "if able, turn right (taxiway)": the exit to take off the landing runway
    case 'EX': case 'EXIT': {
      const nm = (args[0] || '').toUpperCase(); if (!nm) return 'EX <TAXIWAY>';
      if (t.role === 'dep' && t.phase === 'lined') return atcDo(cs + ' VAC ' + nm);
      if (t.role !== 'arr' || !['final', 'rollout'].includes(t.phase) || t.link) return 'NOT LANDING';
      const end = RWYEND[t.rwy], sNow = (t.pos[0] - end.thr[0]) * end.dir[0] + (t.pos[1] - end.thr[1]) * end.dir[1], big = t.heavy || isSuper(t), T_ = saidTurnsNow(t), want = (T_ && T_[nm]) || homeSide(t, end); let best = null;
      for (const n of runwayNodes(end.id)) {
        const q = G.nodes[n], al = (q[0] - end.thr[0]) * end.dir[0] + (q[1] - end.thr[1]) * end.dir[1];
        for (const ei of G.adj[n]) {
          const e = G.edges[ei]; if (e.rwy || e.name !== nm) continue;
          const pts = edgePts(e, n), dv = V.norm(V.sub(pts[Math.min(2, pts.length - 1)], q)), fwd = dv[0] * end.dir[0] + dv[1] * end.dir[1]; if (fwd < -0.3) continue;
          const kt = fwd > 0.6 ? (big ? 26 : 31) : (big ? 13 : 17), v0 = (t.phase === 'final' ? minKt(t) : t.gs) * KT;
          const need = Math.max(sNow, 1300) + Math.max(0, (v0 * v0 - (kt * KT + 14) ** 2) / (2 * 8.0)) + 250;      // room to get down to the speed for that turn
          const ok = exitSideOf(exitWay(e, n, end.dir), end.dir) === want;      // the same letter often leaves on both sides: the side you said, or else the one its terminal is on
          if (al >= need && (!best || (ok && !best.ok) || (ok === best.ok && al < best.al))) best = { n, e, al, kt, ok };
        }
      }
      if (!G.edges.some(e => e.name === nm && !e.rwy)) return `NO TAXIWAY ${nm}`;
      if (!best || (T_ && T_[nm] && !best.ok)) { rb(`Unable ${best ? (T_[nm] === 'L' ? 'left' : 'right') + ' at ' : ''}${phon(nm)}, ${cs}.`); return ''; }
      t.roll = best; t.exitAsked = nm; { const T = saidTurnsNow(t), d = T && T[nm]; rb(`${d ? (d === 'L' ? 'Left' : 'Right') + ' at ' : ''}${phon(nm)}, ${cs}.`); }; return '';
    }
    // "vacate left when able", "vacate right at Kilo Three", "roll to the end": VAC L | VAC R | VAC L K3 | VAC END, once it is on the runway
    case 'VAC': case 'VACATE': case 'ROLL': {
      const stopped = t.role === 'dep' && t.phase === 'lined';      // lined up, or stopped after its takeoff was cancelled
      if (!stopped && (t.role !== 'arr' || t.link || !['final', 'rollout', 'exit'].includes(t.phase))) return 'NOT ON THE LANDING ROLL';
      const a0 = (args[0] || '').toUpperCase(), toEnd = a0 === 'END' || cmd === 'ROLL', side = /^(L|LEFT)$/.test(a0) ? 'L' : /^(R|RIGHT)$/.test(a0) ? 'R' : '', any = a0 === 'ANY', fast = a0 === 'HS', nm = toEnd || any || fast ? '' : (side ? args[1] || '' : a0).toUpperCase();
      if (!toEnd && !side && !nm && !any && !fast) return 'VAC L | R [TAXIWAY], VAC HS, OR VAC END';
      if (t.phase === 'exit') { rb(`We're already turning off${t.exitName ? ' at ' + phon(t.exitName) : ''}, ${cs}.`); return ''; }
      if (nm && !G.edges.some(e => e.name === nm && !e.rwy)) return `NO TAXIWAY ${nm}`;
      const end = RWYEND[t.rwy], sNow = (t.pos[0] - end.thr[0]) * end.dir[0] + (t.pos[1] - end.thr[1]) * end.dir[1], big = t.heavy || isSuper(t), v0 = (t.phase === 'final' ? minKt(t) : t.gs) * KT, c = [];
      for (const n of runwayNodes(end.id)) { const q = G.nodes[n], al = (q[0] - end.thr[0]) * end.dir[0] + (q[1] - end.thr[1]) * end.dir[1];
        for (const ei of G.adj[n]) { const e = G.edges[ei]; if (e.rwy || e.kind !== 'twy' || !e.name || e.closed || (nm && e.name !== nm)) continue;
          const w = exitWay(e, n, end.dir); if (w.start < -0.45 || w.fwd < -0.45) continue; const sd = end.dir[0] * w.dv[1] - end.dir[1] * w.dv[0] > 0 ? 'L' : 'R'; if (side && sd !== side) continue; if (fast && w.fwd <= 0.6) continue;
          const kt = w.fwd > 0.6 ? (big ? 26 : 31) : (big ? 13 : 17), need = stopped ? sNow + 150 : Math.max(sNow, 1300) + stopFt(v0 / KT, kt + 6, isSuper(t)) + 250; if (al < need) continue;
          c.push({ n, e, al, kt, sd, busy: exitBusy(t, { n, e }), home: (w.dv[0] * (AP.cta[0] - q[0]) + w.dv[1] * (AP.cta[1] - q[1])) > 0 }); } }
      if (toEnd) { const far = Math.max(...c.map(x => x.al)), L = c.filter(x => x.al > far - 350).sort((x, y) => (y.home - x.home) || (y.al - x.al)); if (!L.length) { rb(`Unable, ${cs}.`); return ''; } t.roll = L[0]; t.exitAsked = 'END'; t.vacSide = ''; rb(`${anyOf('Roll to the end', "We'll roll to the end", 'Rolling to the end')}, ${cs}.`); return ''; }
      const hm = homeSide(t, end); if (!side && c.some(x => x.sd === hm)) c.splice(0, c.length, ...c.filter(x => x.sd === hm));
      const L = c.sort((x, y) => (x.busy - y.busy) || (x.al - y.al)); const sayS = side ? (side === 'L' ? 'left' : 'right') : '';
      if (!L.length) { rb(nm ? `Unable ${phon(nm)}, ${cs}.` : `Unable${fast ? ' the high speed' : sayS ? ' ' + sayS : ''}, ${cs}.`); return ''; }
      if (stopped) { t.cto = t.luaw = false; t.rollWait = null; t.exitKt = 12; t.crossCleared = new Set(); rb(`Exit ${sayS ? sayS + ' ' : ''}at ${phon(L[0].e.name)}, ${cs}.`); t.gs = Math.max(t.gs, 1); beginExit(t, L[0]); return ''; }
      t.roll = L[0]; t.exitAsked = L[0].e.name; t.vacSide = side; if (fast) { rb(`High speed at ${phon(L[0].e.name)}, ${cs}.`); return ''; } rb(`Vacate ${sayS ? sayS + ' ' : ''}${nm ? 'at ' + phon(nm) : 'when able'}, ${cs}.`.replace('  ', ' ')); return '';
    }
    // the initial climbs with a name: CLIMB <name>, and CLIMB SID to go back to the filed procedure
    case 'CLIMB': {
      const c = (args[0] || '').toUpperCase();
      if (t.role !== 'dep') return 'NOT A DEPARTURE';
      if (c === 'SID') { t.climb = null; t.dp = null; const pr = depPlanFor(t); rb(`${pr.climb ? CLIMBS[pr.climb].say + ' climb' : 'Back on the SID'}, ${cs}.`); return ''; }
      if (!CLIMBS[c]) return CLIMB_LIST ? `CLIMB ${CLIMB_LIST} | SID` : 'NO NAMED CLIMBS HERE';
      if (!CLIMBS[c].runways.includes(t.rwy)) { rb(`Unable, the ${CLIMBS[c].say} climb is not off runway ${t.rwy}, ${cs}.`); return ''; }
      if (t.phase === 'climb' && t.alt > 1500) { rb(`Unable, we're already in the turn, ${cs}.`); return ''; }
      t.climb = c; t.dp = null; rb(`${CLIMBS[c].say} climb, ${cs}.`); return '';
    }
    // 3-7-2 "taxi without delay", "cross runway ... without delay\"
    case 'EXP': t.expUntil = S.t + 240; rb(`Without delay, ${cs}.`); return '';
    // 3-10-5 "change to runway (number)": a sidestep to the parallel, while there is room for it
    case 'RWY': {
      const id = (args[0] || '').toUpperCase(), e2 = RWYEND[id]; if (!e2) return 'RWY <RUNWAY>';
      if (t.role !== 'arr' || t.phase !== 'final' || t.link) return 'NOT ON FINAL';
      if (id === t.rwy) { rb(`Runway ${id}, ${cs}.`); return ''; }
      if (parseInt(id, 10) !== parseInt(t.rwy, 10) || V.dist(t.pos, e2.thr) < 3 * NM) { rb(`Unable runway ${id}, ${cs}.`); return ''; }
      t.rwy = id; t.landClr = false; t.clrAsked = false; t.roll = null; rb(`Change to runway ${id}, ${cs}.`); return '';
    }
    // "can you accept runway ...?": it answers, and nothing changes until it is told
    case 'ACCEPT': {
      const id = (args[0] || '').toUpperCase(), e2 = RWYEND[id]; if (!e2) return 'ACCEPT <RUNWAY>';
      const ok = t.role === 'dep' ? !['lineup', 'lined', 'takeoff', 'climb'].includes(t.phase) : t.phase === 'final' && !t.link && (id === t.rwy || (parseInt(id, 10) === parseInt(t.rwy, 10) && V.dist(t.pos, e2.thr) >= 3 * NM));
      rb(ok ? `${anyOf('Affirmative', 'Affirm')}, we can take runway ${id}, ${cs}.` : `Unable runway ${id}, ${cs}.`); return '';
    }
    // 3-10-5 "verify you are aligned with runway (number)"
    case 'ALIGN': {
      if (t.role !== 'arr' || t.phase !== 'final') return 'NOT ON FINAL';
      rb(!args[0] || args[0] === t.rwy ? `${anyOf('Affirmative', 'Affirm')}, runway ${t.rwy}, ${cs}.` : `Negative, we're lined up with runway ${t.rwy}, ${cs}.`); return '';
    }
    case 'AGAIN': { const x = (t.lastSaid || '').trim(); rb(x || `Go ahead, ${cs}.`); return ''; }                 // "say again"
    case 'POS': rb(`${whereSay(t)}, ${cs}.`); return '';                                   // "say position"
    case 'INTENT': {                                                                   // "say intentions"
      const g = t.role === 'arr' ? `${t.gateDest && !t.gateDest.cargo ? gateSay(t.gateDest.id) : 'the ramp'}` : '';
      rb(`${t.tow ? `We'd like to tow to ${towAim(t)}` : t.role === 'arr' ? (t.phase === 'final' ? `Landing runway ${t.rwy}` : t.phase === 'goaround' ? `We'd like to come back around for runway ${t.rwy}` : `Taxi to ${g}`) : ['holding', 'lineup', 'lined'].includes(t.phase) ? `Departing runway ${t.rwy}` : t.phase === 'atgate' ? "We're waiting on our push" : `Taxi to runway ${t.rwy} for departure`}, ${cs}.`); return ''; }
    // 3-7-2 "read back hold instructions"
    case 'RBH': {
      const r = t._hsRwy && t.rwyEntries && t.rwyEntries.some(en => en.k > t.pi && !clearedFor(t, en.rwy)) ? t.rwyEntries.find(en => en.k > t.pi && !clearedFor(t, en.rwy)).rwy : null, h = (t.holdShorts || [])[0];
      if (t.phase === 'holding' || (t.stopReason || '').startsWith('hs:')) rb(`Holding short runway ${t.stopReason.startsWith('hs:') && !t.stopReason.includes(t.rwy) ? t.stopReason.slice(3).split(' - ')[0] : t.rwy}, ${cs}.`);
      else if (h) rb(`Holding short of ${phon(h)}, ${cs}.`); else if (r) rb(`Holding short runway ${r.ids.includes(t.rwy) ? t.rwy : r.ids[0]}, ${cs}.`); else rb(`We have no hold short instructions, ${cs}.`);
      return '';
    }
    // Things said that ask nothing of the pilot, with vice's names for them and vice's answers.
    case 'CWT': rb(`${anyOf('Roger', 'Copy the wake')}, ${cs}.`); return '';             // "caution wake turbulence"
    case 'VISSEP': { const e = sightRecent(t); if (!e) { rb(`Unable, we don't have the traffic, ${cs}.`); return ''; }
      sightOf(t).seen.forEach(x => (x.offered = false)); e.vissep = true; rb(`${anyOf('Will maintain visual separation', "We'll maintain visual separation", 'Maintaining visual separation', 'Visual separation')}, ${cs}.`); return ''; }
    case 'APPROVED': { const sg = sightOf(t), e = sg.seen.slice().reverse().find(x => x.offered); if (e) { sg.seen.forEach(x => (x.offered = false)); e.vissep = true; } return ''; }   // no readback
    case 'DLY': {      // DLY <GS|GDP|GATE|REL|PUSH|-> <minutes> <HHMM> [HOLD]: told of a delay
      if (t.role !== 'dep' || t.tow) return 'NOT A DEPARTURE'; const [k, m, z] = args.map(x => (x === '-' ? '' : x)), top = +String(m || '').split('-').pop(), len = m ? (!m.includes('-') && top % 60 === 0 ? `${top / 60} hour` : `${m.replace('-', ' to ')} minute`) : '';
      const L = [], still = args[3] === 'HOLD' || (k === 'GATE' && t.phase === 'atgate'); if (still) { if (t.phase === 'atgate') gateHold(t); else if (t.phase !== 'push') t.hold = true; }
      if (k === 'GS') L.push('Copy the ground stop'); else if (k === 'GATE') L.push('Copy the gate hold'); else if (k === 'GDP') L.push('Copy the ground delay'); else if (k === 'REL') L.push('Holding for release'); else if (k === 'PUSH') L.push(`Expecting our push in ${m.replace('-', ' to ')} minutes`);
      if (len && k !== 'PUSH') L.push(k ? `expecting ${/^(8|11|18)/.test(len) ? 'an' : 'a'} ${len} delay` : `Copy the ${len} delay`); if (z) L.push(`${L.length ? '' : 'Copy, '}we'll expect an update at ${z}`);
      if (still && t.phase !== 'push') L.push(t.phase === 'atgate' ? 'holding at the gate' : 'holding position'); else if (k === 'GDP' && !len && !z) L.push('standing by for our time'); if (!L.length) L.push('Copy the delay'); rb(`${L.join(', ')}, ${cs}.`); return ''; }
    case 'ROGER': rb(`Roger, ${cs}.`); return '';                                   // information: the pilot acknowledges
    case 'STBY': rb(`Standing by, ${cs}.`); return '';
    // "are you ready?", "ready to taxi?", "how much longer?": where it has got to
    case 'RDY': {
      const mins = s => (s < 45 ? 'just a few more seconds' : s < 90 ? 'about another minute' : `about ${anyOf('another ', '')}${['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'][Math.min(8, Math.round(s / 60))]} minutes`), yes = anyOf('Affirmative', 'Affirm', 'Yes sir'), no = anyOf('Negative', 'Not yet');
      const say = x => { rb(`${x}, ${cs}.`); return ''; };
      if (t.role === 'arr') {
        if (['clear'].includes(t.phase)) return say(`${yes}, ready to taxi`);
        if (t.rampHeld || t._cause === 'ramp') { const o = rampBusyFor(t); return say(o ? `${no}, ${gateWhy(t, o)}` : `${yes}, ${anyOf('ramp says we can come in', 'our gate is open', "we're good to come in")}`); }
        return say(t.phase === 'taxi' ? `${yes}, we're taxiing to ${t.gateDest && !t.gateDest.cargo ? gateSay(t.gateDest.id) : 'the ramp'}` : yes);
      }
      if (t.phase === 'atgate') return say(t.pushApproved || t.rampPushAt && t.rampPushAt - S.t < 30 && !vsHeld(t) ? `${no}, ${anyOf("we're about to push", 'just waiting on the tug, about to push', 'pushing in a moment')}` : `${no}, ${anyOf("we're still at the gate", 'still at the gate, waiting on our push', "we're not off the gate yet")}`);
      if (t.phase === 'push') { const P = t.push; if (P && !P.done) return say(`${no}, ${anyOf("we're still in the push", "we're still pushing back", 'push is still in progress')}`);
        const left = P && P.readyAt ? P.readyAt - S.t : 200; return say(t.tow ? `${no}, ${anyOf('still getting set', 'just another moment')}` : `${no}, ${anyOf("we're still starting engines", 'still starting engines', "still spinning the second engine", "we're finishing our engine start")}, ${mins(left)}`); }
      if (t.phase === 'ready') return say(`${yes}, ${anyOf('ready to taxi', "we're ready to taxi", 'ready to go')}`);
      if (['holding', 'lineup', 'lined'].includes(t.phase)) return say(`${yes}, ${anyOf('ready for departure', 'ready to go', "we're ready")}`);
      if (t.phase === 'taxi') return say(t.rampSelf ? `${yes}, ${anyOf('ready to taxi', "we're coming up on the edge of the ramp, ready to taxi")}` : `${yes}, ${anyOf("we'll be ready at the end", "we'll be ready when we get there")}`);
      return say(yes);
    }
    case 'UP': rb(`${cs}, go ahead.`); return '';                                   // "are you with me?"
    case 'CALLSIGN': rb(`That was ${cs}.`); return '';                              // "say callsign"
    case 'SAC': { const n = acTypeSay(t.type); rb(`We're ${/^[aeio]|^A |^MD|^E /i.test(n) ? 'an' : 'a'} ${n}, ${cs}.`); return ''; }   // "say aircraft type"
    case 'PARKING': {                                                               // "say parking"
      const g = t.role === 'arr' ? t.gateDest : t.gate, at = g ? (g.cargo ? `the ${termSay(g.term)} ramp` : `${termSay(g.term)}, ${gateSay(g.id)}`) : t.term ? termSay(t.term) : '';
      if (!at) { rb(`No parking assigned yet, ${cs}.`); return ''; }
      if (t.role === 'arr') rb(t.phase === 'parked' ? `We're parked at ${at}, ${cs}.` : `${at}, ${cs}.`);   // the gate once the company has given one, else the terminal
      else rb(t.phase === 'atgate' || t.phase === 'push' ? `We're at ${at}, ${cs}.` : `We came out of ${termSay(g ? g.term : t.term)}, ${cs}.`);
      return '';
    }
    case 'ATIS': { const l = (args[0] || '').toUpperCase(); if (!/^[A-Z]$/.test(l)) return 'ATIS <LETTER>'; if (t.atisTold === l) return ''; t.atisTold = l; rb(`We'll pick up ${PHON[l] ? PHON[l][0] + PHON[l].slice(1).toLowerCase() : l}, ${cs}.`); return ''; }
    case 'C': case 'CONT': {
      if (t.partial && t.role === 'dep') { rb(`Where would you like us after ${phon(t.partial)}, ${cs}?`); return ''; }
      if (t.role === 'arr' && t.phase === 'final') { rb(`${anyOf('Continuing', 'Continue approach', 'Continuing approach')}, ${cs}.`); return ''; }   // "continue" to an arrival: keep coming, the clearance follows
      // "proceed" is not a crossing clearance (3-7-1): stopped at a runway that is not its own, it asks
      { const hs = (t.stopReason || '').startsWith('hs:') ? t.stopReason.slice(3).split(' - ') : null; if (hs && t.gs < 1 && !(t.role === 'dep' && hs.includes(t.rwy))) { const r = findRwy(hs[0]) || t._hsRwy; if (r && !clearedFor(t, r)) { if (t.ops) { t.opsForce = 0; t.opsReq = S.t; } rb(`${anyOf('Confirm', 'Verify')} we${goesAlong(t, r) ? ' can taxi on' : "'re cleared to cross"} runway ${r.ids[0]}, ${cs}.`); return ''; } } }
      if (t.rampHeld) { const o = rampBusyFor(t); if (o && pathRemainingTo(t, t.rampHoldK + 1) - 220 > 60) { t.rampHeld = null; t._rampBlock = null; t._rampBlockAt = 0; t.rampLast = true; t.stopReason = ''; rb(`${anyOf('Continue taxi', 'Continuing')}, we'll hold short of the ramp if it's not open, ${cs}.`); return ''; }
        if (o) { rb(`Unable, ${gateWhy(t, o)}, ${cs}.`); Object.assign(t.rampHeld, { o, called: false, freeAt: null }); return ''; } t.rampHeld = null; t.gateWait = null; t._rampBlock = null; }
      t.hold = false; t.holdClear = null; t.giveWay = null; t.follow = null;
      if (t.stopReason.startsWith('hst:') && t.holdShorts) t.holdShorts = t.holdShorts.filter(h => 'hst:' + h !== t.stopReason);
      t.stopReason = ''; rb(`Continue taxi, ${cs}.`); return '';
    }
    case 'LUAW': {
      if (t.role !== 'dep' || !['holding', 'taxi'].includes(t.phase)) return 'UNABLE'; if (notYet(t, rb)) return '';
      if (redForLineUp(t)) { rb(`Unable, we've got red lights, holding short runway ${t.rwy}, ${cs}.`); return ''; }
      lineUp(t); rb(`Line up and wait runway ${t.rwy}${t.rwyAt ? ' at ' + phon(t.rwyAt) : ''}, ${cs}.`); return '';
    }
    // told to line up and then not to: it stays where it is if it has not gone past the hold line
    case 'CLUAW': {
      if (t.role !== 'dep' || !['lineup', 'lined'].includes(t.phase)) { if (t.role === 'dep' && ['holding', 'taxi'].includes(t.phase) && t.rwy) { rb(`${t.phase === 'holding' ? 'Holding' : "We'll hold"} short ${rwSay(t.rwy)}, ${cs}.`); return ''; } return 'NOT TOLD TO LINE UP'; }
      const U = t._lu, w = RWYEND[t.rwy].rwy, c0 = w.ends[0], n = V.add(t.pos, V.mul(dirOf(t.hdg), halfLen(t))), off = Math.abs((n[0] - c0[0]) * -w.dir[1] + (n[1] - c0[1]) * w.dir[0]) - w.width / 2, moved = U ? V.dist(t.pos, U.pos) : 1e9, stood = U && (U.phase === 'holding' || (U.o.stopReason || '').startsWith('hs:'));
      let ok = false;
      if (t.phase === 'lineup' && stood && moved < 40) { for (const k of Object.keys(U.o)) if (!/^_(ask|told|lu|hi|crew)$|^(onTwr|onGnd|quiet|quietAt)$/.test(k)) t[k] = U.o[k]; t.gs = 0; ok = true; }
      else if (t.phase === 'lineup' && !stood && off > HOLD_LINE && U && U.o.taxiSpec) { const sp = { ...U.o.taxiSpec, via: [], holds: U.o.holdShorts || [], cross: [...(U.o.crossCleared || [])].map(x => x.split(' - ')[0]) }; t.phase = 'taxi'; t.saidTurns = null; let q = null; try { q = buildTaxi(t, sp); } catch (e) { q = null; } if (q && !q.err) { const at = t.rwyAt; applyTaxi(t, sp, q); t.rwyAt = at; ok = true; } else t.phase = 'lineup'; }
      t.cto = false; if (ok) { t.luaw = false; rb(`Cancel line up and wait, hold short ${rwSay(t.rwy)}, ${cs}.`); }
      else rb(`${t.phase === 'lined' ? "We're already lined up" : "We're already past the hold line"}, holding in position, ${cs}.`);
      return '';
    }
    // "contact ramp and find out if your gate is open": it asks, and tells you
    case 'RAMPQ': rb(`${anyOf("We'll check with ramp", "We'll give ramp a call", "We'll call ramp")}, ${cs}.`); if (t.role === 'arr' && t.phase !== 'parked') t.rampQ = S.t + 20 + Math.random() * 25; return '';
    case 'NOTFC': rb(`Unable, we don't see that traffic, can you confirm, ${cs}?`); return '';
    case 'CTO': {
      if (t.role !== 'dep' || !['holding', 'taxi', 'lined', 'lineup'].includes(t.phase)) return 'UNABLE'; if (notYet(t, rb)) return '';
      if (t.phase === 'lined' && OPT.crew !== false && CREW.birds && S.t >= CREW.birds && !t._crew) { CREW.birds = S.t + 7200 + Math.random() * 7200; t._crew = true; t.cto = false; t.birds = S.t + 20 + Math.random() * 12; rb(`${anyOf('We have a flock of birds crossing the runway', "There's some birds on the runway")}, we need about ${anyOf('20', '30')} seconds, ${cs}.`); return ''; }
      if (['holding', 'taxi'].includes(t.phase) && redForLineUp(t)) { rb(`Unable, we've got red lights, holding short runway ${t.rwy}, ${cs}.`); return ''; }
      t.cto = true;
      rb(`Runway ${t.rwy}${t.rwyAt && ['holding', 'taxi'].includes(t.phase) ? ' at ' + phon(t.rwyAt) : ''}, cleared for takeoff, ${cs}.`);
      if (t.phase === 'lined') startTakeoff(t); else if (t.phase !== 'lineup') lineUp(t);
      return '';
    }
    case 'TO': { // contact tower: the frequency goes with the departure runway
      if (t.role !== 'dep' || !['ready', 'holding', 'taxi'].includes(t.phase) || !t.rwy) return 'UNABLE';
      let was; { const mon = args[0] === 'MON', f = freqSay(args[mon ? 1 : 0] || FREQ.twr(t.rwy)); was = t.onTwr; t.onTwr = true; rb(`${mon ? f[0].toUpperCase() + f.slice(1) : anyOf('Tower ' + f, f)}${signOff()}, ${cs}.`);
        if (mon) { t.quiet = true; t.quietAt = S.t; return ''; } }      // it changes over and listens: the tower calls it
      if (!was) radio(cs, `${RN} Tower, ${cs}${wakeSay(t)}, runway ${t.rwy}${t.rwyAt ? ' at ' + phon(t.rwyAt) : ''}.`);      // told to contact, not to monitor: it checks in, once
      return '';
    }
    case 'FC': { // frequency change: landed traffic to ground, airborne traffic to departure
      if (t.role === 'arr' && (['rollout', 'exit', 'clear'].includes(t.phase) || (['taxi', 'holding'].includes(t.phase) && RB_JOIN && RB_JOIN.parts.length))) {
        const mon = args[0] === 'MON', same = RB_JOIN && RB_JOIN.parts.length;
        if (t.onGnd && !same) return 'ALREADY ON GROUND FREQ'; if (mon) { t.quiet = true; t.quietAt = S.t; }
        { const f = freqSay(FREQ.gnd); t.onGnd = true; rb(`${mon ? f[0].toUpperCase() + f.slice(1) : anyOf('Ground ' + f, f[0].toUpperCase() + f.slice(1))}${signOff()}, ${cs}.`); }
        if (t.phase === 'clear') groundCheckIn(t);
        return '';
      }
      if (t.phase === 'climb' || t.phase === 'goaround' || (t.phase === 'takeoff' && t.alt > 0)) {
        if (t.onDep) return 'ALREADY ON DEPARTURE FREQ';
        t.onDep = true; rb(`${anyOf('Over to departure', 'Going to departure', 'Departure')}${signOff()}, ${cs}.`); return '';
      }
      return 'UNABLE';
    }
    case 'SP1': t.sp1 = (args[0] || '').slice(0, 7); return '';
    case 'SP2': t.sp2 = (args[0] || '').slice(0, 7); return '';
    default: return 'ILL CMD';
  }
}
const LINEUP_RUN = 110;
// at the hold line of its own runway (or stopped there) with the lights on: an arrival or a departure still has to come past
const redForLineUp = t => { const r = RWYEND[t.rwy] && RWYEND[t.rwy].rwy; return !!r && !t.link && (t.phase === 'holding' || (t.stopReason || '').startsWith('hs:')) && barsAhead(t, r, t.depStart || RWYEND[t.rwy].start); };
const onPavement = p => RWY.some(r => inPoly(p, r.poly)) || (AP.pavement || []).some(a => (Array.isArray(a[0][0]) ? a.reduce((n, r) => n + (inPoly(p, r) ? 1 : 0), 0) % 2 === 1 : inPoly(p, a)));
function lineUp(t) {
  t._lu = null; t._lu = undoSnap(t); t.luaw = true; t.hold = false;
  const end = RWYEND[t.rwy];
  // onto the centreline where its taxiway meets the runway, then forward to where the roll begins: no turning back
  // toward the end of the runway
  let entry = t.depStart; if (!entry) { const n = nearestNode(t.pos, n => nodeOnRunway(n, end.id)); entry = n >= 0 ? G.nodes[n] : end.start; }
  const along = Math.max(0, (entry[0] - end.start[0]) * end.dir[0] + (entry[1] - end.start[1]) * end.dir[1]);
  const on = V.add(end.start, V.mul(end.dir, along));
  // From the hold line it goes straight out onto the centreline and turns down the runway, whichever taxiway it is on, where that is all pavement.
  // The painted lines often bend back toward the runway's end on their last stretch (JA, JB, KE for 31L); a departure does not follow one round and turn about.
  const mine = (t.pos[0] - end.start[0]) * end.dir[0] + (t.pos[1] - end.start[1]) * end.dir[1];
  {
    const sq = [-end.dir[1], end.dir[0]], offOf = q => (q[0] - end.start[0]) * sq[0] + (q[1] - end.start[1]) * sq[1], alOf = q => (q[0] - end.start[0]) * end.dir[0] + (q[1] - end.start[1]) * end.dir[1], side = Math.sign(offOf(t.pos)) || 1, out = hdgOf(V.mul(sq, -side));
    const bends = P => { let h = t.hdg, n = 0, L = 0; for (let k = 0; k + 1 < P.length; k++) { const d = V.dist(P[k], P[k + 1]); if (d < 1) continue; const g = hdgOf(V.sub(P[k + 1], P[k])); n += Math.abs(angDiff(h, g)); h = g; L += d; } return n + Math.abs(angDiff(h, end.hdg)) + L / 40; };
    // how far it would go the wrong way once it is on the runway itself
    const back = P => { let m = -1e9, w = 0; for (let k = 1; k < P.length; k++) for (let j = 1; j <= 6; j++) { const q = V.add(P[k - 1], V.mul(V.sub(P[k], P[k - 1]), j / 6)); if (m < -1e8 && !inPoly(q, end.rwy.poly)) continue; m = Math.max(m, alOf(q)); w = Math.max(w, m - alOf(q)); } return w; };
    const line = []; if (!(t.phase === 'holding' || !t.path)) { let a = t.pos; for (const q of t.path.slice(t.pi + 1)) { const d = V.dist(a, q), n = Math.max(1, Math.round(d / 25)); for (let j = 1; j <= n; j++) line.push(V.add(a, V.mul(V.sub(q, a), j / n))); a = q; } }
    const lead = [t.pos.slice()], C = [];
    for (let k = 0; k <= line.length; k++) {      // along the taxiway as far as here, then out to the centreline, square to it or slanting the way it will roll
      const p = lead[lead.length - 1], off = offOf(p); if (Math.abs(off) < 40 || off * side < 0) break;
      const h0 = lead.length > 1 ? hdgOf(V.sub(p, lead[lead.length - 2])) : t.hdg;
      for (const hd of [h0, out, out + side * 15, out - side * 15, out + side * 30, out - side * 30, out + side * 45, out - side * 45]) {
        const f = dirOf(hd), c = f[0] * sq[0] + f[1] * sq[1], fw = f[0] * end.dir[0] + f[1] * end.dir[1]; if (Math.abs(c) < 0.6 || c * off >= 0 || fw < -0.03) continue;
        const X = V.add(end.start, V.mul(end.dir, Math.max(0, alOf(p) - off / c * fw))), P = [...lead.map(q => q.slice()), X, V.add(X, V.mul(end.dir, Math.max(LINEUP_RUN + 60, 300 - alOf(X))))]; C.push({ P, n: lead.length, off: Math.abs(off), b: bends(P) + 4 * back(P) }); }
      if (k < line.length) lead.push(line[k].slice());
    }
    const own_ = line.length ? [t.pos, ...line, V.add(on, V.mul(end.dir, 60))] : null, own = own_ ? bends(own_) + 4 * back(own_) : Infinity;
    if (Math.max(mine, along) > 120 || (own_ && back(own_) > 3))
    for (const c of C.sort((x, y) => x.b - y.b).slice(0, 160)) {
      if (c.b > own - 8) break;
      const pts = c.P, names = pts.slice(1).map(() => ''); roundTurn(pts, names, c.n, Math.min(190, 0.6 * c.off), 170); if (c.n > 1) roundTurn(pts, names, c.n - 1, 40, 60);
      if (pts.every((q, k) => { if (!k || k < c.n - 1) return true; for (let j = 0; j <= 4; j++) { const z = V.add(pts[k - 1], V.mul(V.sub(q, pts[k - 1]), j / 4)); if (![[0, 0], [18, 0], [-18, 0], [0, 18], [0, -18]].every(o => onPavement([z[0] + o[0], z[1] + o[1]]))) return false; } return true; })) { setPath(t, { pts, names, end: null }); t.phase = 'lineup'; return; }
    } }
  // The roll starts a little way along from where it joins the centreline, and never from the very end. The real
  // ones: 31L from Z rolling from 329 ft, 22R from E 326, 4L from K1 272, 13R from PF 297; 31L at KE, in at 3,619 ft
  // and rolling from 3,811.
  const go = V.add(end.start, V.mul(end.dir, Math.max(along + LINEUP_RUN, 300)));
  if (t.phase === 'holding' || !t.path || t.pi >= t.path.length - 1) {
    const pts = [t.pos.slice(), on.slice(), go], names = ['', ''];
    roundTurn(pts, names, 1, 130, 130);    // onto the centreline on a curve
    setPath(t, { pts, names, end: null });
  } else {
    const pts = t.path.slice(t.pi + 1); pts.unshift(t.pos.slice()); if (V.dist(pts[pts.length - 1], on) > 20) pts.push(on.slice()); pts.push(go);
    const names = pts.slice(1).map(() => '');
    roundTurn(pts, names, pts.length - 2, 130, 130);
    setPath(t, { pts, names, end: null });
  }
  t.phase = 'lineup';
}


// ---------------------------------------------------------------- taxi clearances
const isRwyTok = x => /^\d{1,2}[LRC]?$/.test(x) || /^\d{1,2}[LRC]?\/\d{1,2}[LRC]?$/.test(x);
function findRwy(x) { return RWY.find(r => r.ids.includes(x) || r.ids.join('/') === x) || null; }
// Radio names of the airlines: the table in the vice repository, then this sim's own airlines.
const CALLSIGN_SAY = {};
for (const kv of '2:Two|3A:Three Alpha|3B:Three Bravo|3C:Three Charlie|3D:Three Delta|3X:Three Xray|4K:Four Kilo|4L:Four Lima|4O:Four Oscar|4R:Four Romeo|4U:Four Uniform|4W:Four Whiskey|4X:Four Xray|5A:Five Alpha|5B:Five Bravo|5H:Five Hotel|5N:Five November|5R:Five Romeo|5T:Five Tango|5U:Five Uniform|5V:Five Victor|5W:Five Whiskey|5X:Five Xray|5Y:Five Yankee|6O:Six Oscar|6V:Six Victor|6Y:Six Yankee|7O:Seven Oscar|7P:Seven Papa|7Q:Seven Quebec|7T:Seven Tango|8P:Eight Papa|8Q:Eight Quebec|8R:Eight Romeo|9A:Niner Alpha|9G:Niner Golf|9H:Niner Hotel|9J:Niner Juliett|9K:Niner Kilo|9L:Niner Lima|9M:Niner Mike|9N:Niner November|9S:Niner Sierra|9U:Niner Uniform|9V:Niner Victor|9XR:Niner Xray Romeo|9Y:Niner Yankee|A:A|A2:Alpha Two|A3:Alpha Three|A4O:Alpha Four Oscar|A5:Alpha Five|A6:Alpha Six|A7:Alpha Seven|A8:Alpha Eight|A9C:Alpha Niner Charlie|AAH:Aloha|AAL:American|AAR:Asiana|AAW:Afriqiyah|AAY:Allegiant|ABD:Iceland|ABL:Air Busan|ABQ:Air Blue|ABR:Contract|ABW:AirBridgeCargo|ABX:Abex|ACA:Air Canada|ACI:Aircalin|ADN:Aerodienst|ADO:Air Do|AEA:Europa|AEE:Aegean|AER:Ace Air|AFG:Ariana|AFL:Aeroflot|AFR:Air France|AHO:Air Hamburg|AHY:Azal|AIC:Air India|AIH:Air Incheon|AIJ:InterJet|AIP:Alpine Air|AIZ:Arkia|AJT:AmeriJet|ALK:Srilankan|AMC:Air Malta|AMF:Amflight|AMT:Amtran|AMU:Air Macau|AMX:AeroMexico|ANA:All Nippon|ANS:Andes|ANZ:New Zealand|AP:Alpha Papa|APF:Amapola|APJ:Air Peach|APZ:Air Premia|ARA:Arik Air|ARE:Lan Colombia|ARG:Argentina|ART:Smart Lynx|ARU:Aruba|ASA:Alaska|ASH:Air Shuttle|ASI:Aerosun|ASL:Air Serbia|ASP:AirSprint|ASQ:Acey|ASV:Air Seoul|ATN:Air Transport|AUA:Austrian|AUB:Aubie|AUI:Ukraine International|AUR:Ayline|AUT:Austral|AUZ:Uruguaya|AVA:Avianca|AVL:Sky Ventures|AWE:Cactus|AWI:Wisconsin|AWQ:Wagon Air|AXB:Express India|AXM:Red Cap|AXO:Axio|AZA:Alitalia|AZP:Guaraní|AZQ:Silk Line|AZU:Azul|B:Bravo|BALL:BALL|BAW:Speedbird|BAZOO:BAZOO|BBC:Bangladesh|BBD:Blue Cargo|BBQ:Eastern Express|BBR:Santa Barbara|BCS:Eurotrans|BCY:City-Ireland|BDR:Badr Air|BEL:Beeline|BHS:Bahamas|BLX:Bluescan|BMA:Gosling|BMJ:Bemidji|BMS:Blue Messenger|BOS:Mistral|BOV:Boliviana|BOX:German Cargo|BPX:Blue Phoenix|BRG:Bering Air|BRQ:Buraqair|BRU:Belarus Avia|BRW:Boundary|BTA:Jet Link|BTI:Air Baltic|BTK:Batik|BTQ:Boutique|BVN:Show Me|BWA:Caribbean Airlines|BXR:Boxer|BYA:Berry|BYF:Bay Flight|C:Charlie|C2:Charlie Two|C3:Charlie Three|C5:Charlie Five|C6:Charlie Six|C9:Charlie Niner|CAI:Corendon|CAL:Dynasty|CANON:CANON|CAO:Air China Freight|CAP:CAP|CAY:Cayman|CBC:Sky Share|CC:Charlie Charlie|CCA:Air China|CEB:Cebu Air|CES:China Eastern|CEY:Century Flight|CF:Charlie|CFE:Flyer|CFG:Condor|CFS:Empire|CG:Charlie|CHAOS:Chaos|CHH:Hainan|CJT:CargoJet|CKK:Cargo King|CKS:Connie|CLX:Cargolux|CMD:Calstar Med|CMP:Copa|CN:Charlie November|CND:Dutch Corendon|CNF:Canary|CNS:Chronos|CNV:Convoy|COA:Continental|COBRA:COBRA|COL:Colony|COM:Comair|CP:Charlie Papa|CPA:Cathay|CPN:Caspian|CPT:Air Spur|CPZ:Compass|CQH:Air Spring|CR:Charlie Romeo|CRE:Cream City|CRK:Bauhinia|CS:Charlie Sierra|CSA:CSA|CSB:Cargo South|CSC:Sichuan|CSG:Southern Cargo|CSH:Shanghai Air|CSI:Sandia|CSJ:Castle|CSN:China Southern|CSQ:Chasqui|CSS:Shun Feng|CST:Shoreline|CSZ:Shenzhen Air|CTF:Cutter Flight|CTL:Central Commuter|CTN:Croatia|CTV:Supergreen|CU:Charlie Uniform|CUB:Cubana|CWC:Challenge Cargo|CWG:Clear Wing|CX:Charlie Xray|CXA:Xiamen Air|CXK:Career Track|CYC: Circadian|CYO:Coyote|CYT:Crystal Air|D:Delta|D2:Delta Two|D4:Delta Four|D6:Delta Six|DAE:Yellow|DAH:Air Algerie|DAL:Delta|DAP:DAP|DASH:Dash|DCM:Dot Com|DECOY:DECOY|DEVIL:RED DEVIL|DHK:World Express|DJT:Dreamjet|DKH:Air Juneyao|DLA:Dolomiti|DLH:Lufthansa|DOW:Downtown|DPJ:Jet Card|DQ:Delta Quebec|DSM:Lanar|DTR:Danish|DWI:Dominican|DYA:Dynamic Air|DZR:Dozer|E:E|E3:Echo Three|E4:Echo Four|E5:Echo Five|E7:Echo Seven|EAL:Eastern|EC:Echo Charlie|ECJ:Eastcoast Jet|EDG:Jet Edge|EDR:Birdview|EDV:Endeavor|EDW:Edelweiss|EGF:Eagle Flight|EI:Echo India|EIN:Shamrock|EJA:ExecJet|EJM:Jet Speed|EJU:Alpine|EK:Echo Kilo|ELY:El Al|ELZ:Elite Air|EMB:Embraer|EMD:EagleMed|ENRGY:ENRGY|ENT:EnterAir|ENY:Envoy|EP:Echo Papa|EPI:Epic Red|ER:Echo Romeo|ERT:Eritrean|ERU:Riddle|ERY:Erie Shore|ES:Echo Sierra|ESF:Estafeta|ESR:Eastarjet|EST:Reval|ET:Echo Tanga|ETD:Etihad|ETH:Ethiopian|ETR:Estelar|EVA:EVA|EW:Echo Whiskey|EWG:Eurowings|EX:Echo Xray|EXS:Channex|EY:Echo Yankee|EZ:Echo Zulu|EZE:Eastflight|EZS:Topswiss|EZY:Easy|F:Foxtrot|FAB:FAB|FAMUS:FAMUS|FBU:French Bee|FBZ:Bondi|FCB:Apollo|FCE:Flight Choice|FDA:Fuji Dream|FDB:Sky Dubai|FDK:Damavia|FDX:Fedex|FDY:Friendly|FFL:ForeFlight|FFM:Firefly|FFT:Frontier Flight|FIA:Foxtrot India Alpha|FIN:Finnair|FIT:Fit|FJI:Fiji|FJM:Greenheart|FLC:Flight Check|FLE:Flair|FLG:Flagship|FOO:Austrojet|FORGE:FORGE|FPO:French Post|FPY:Player|FRG:Freight Runners|FSR:Flightstar|FTD:Fortitude|FTH:Foot Hills|FTO:Wagner|FTT:Fast Air|FWI:French West|FWK:Flightworks|FXC:Flex Copter|G:Golf|GAJ:Gamma Jet|GEC:Lufthansa Cargo|GFA:Gulf Air|GIA:Indonesia|GJS:Lindbergh|GLG:Galapagos|GLO:Gol|GLT:Gaslight|GMH:Hughes|GMI:Germania|GOOFY:GOOFY|GOW:Go Air|GPD:Goodspeed|GRZLY:GRIZZLY|GSW:Eiger|GTI:Giant|GTW:Gateway|GTX:Big-Dee|GUY:Green Bird|GWI:German Wings|GXA:Gemini|H4:Hotel Four|HA:Hotel Alpha|HAL:Hawaiian|HB:Hotel Bravo|HC:Hotel Charlie|HDA:Dragon|HER:Hera|HH:Eight Romeo|HI:Hotel India|HK:Hotel Kilo|HKE:Hong Kong Shuttle|HL:Hotel Lima|HOP:Air Hop|HORSE:HORSE|HP:Hotel Papa|HPJ:Hopa-Jet|HPN:Harpoon|HR:Hotel Romeo|HRT:Chartright|HS:Hotel Sierra|HVN:Viet Nam Airlines|HZ:Hotel Zulu|I:India|IAD:Red Knight|IAW:Iraqi|IBB:Binter|IBE:Iberia|IBK:Nortrans|IBS:Iberexpress|IBX:Ibex|ICE:Ice Air|ICL:Cal|IFA:Red Angel|IGLOO:IGLOO|IGO:Ifly|IJA:I-Jet|ILU:Ill-eye-nye|INC:Inselair|IRA:Iran Air|IRC:Aseman|IRM:Mahan Air|IRO:Iron Air|ISS:Meridiana|ITY:Itarrow|IWY:Islandways|J2:Juliett Two|J3:Juliett Three|J5:Juliett Five|J6:Juliett Six|J7:Juliett Seven|J8:Juliett Eight|JA:Juliett Alpha|JAF:JetAirFly|JAI:Jet Airways|JAL:Japan Air|JANET:Janet|JAS:Jet Setter|JAT:Rocksmart|JBU:JetBlue|JCM:Secure Air|JES:Smartbird|JIA:Blue Streak|JJ:JJ|JJA:Jeju Air|JJP:Orange Liner|JKR:Joker|JLG:Logistics|JNA:Jin Air|JNX:Nexa|JNY:Rock Band|JOKER:JOKER|JRE:JetShare|JRT:JetRight|JSA:Jetstar Asia|JSL:SelectJet|JST:Jetstar|JSX:Bigstripe|JTA:Jay Ocean|JTG:Jettime|JTL:JetLinx|JTZ:Steel Jet|JU:Juliett Uniform|JUMBO:Jumbo|JUS:Jet USA|JY:Juliett Yankee|JZA:Jazz|JZR:Jazeera|KAC:Kuwaiti|KAL:Korean Air|KAP:Cair|KFB:Mission|KFS:Kalitta|KII:Dragster|KING:KING|KIS:Kish Air|KKK:Atlas Jet|KLM:KLM|KMF:Kamgar|KMK:Kamaka|KNE:Nas Express|KNITE:KNIGHT|KOR:Air Koryo|KOW:Rodeo|KPO:Nxt Jet|KQA:Kenya|KYE:Sky Cube|KZR:Astanaline|LAA:Libyan|LAE:Lanco|LAK:Redlake|LAN:Lan Chile|LAP:Paraguaya|LBQ:Labquest|LBT:Nouvelair|LCO:Lan Cargo|LDE:LADE|LDM:Lauda Motion|LET:Mexale|LFA:Bucky|LGL:Luxair|LIA:LIAT|LIFE:Life Flight|LIFELN:Lifeline|LIFTR:LIFTR|LJY:Eljay|LKF:Lakefront|LLR:Allied|LN:Lima November|LNE:Lan Ecuador|LNI:Lion Inter|LOF:Waterski|LOG:Logan|LOT:Lot|LPA:Leap|LPE:LAN Peru|LRC:Lacsa|LTA:Lift|LV:Lima Victor|LVL:Dali|LWA:Libyan Wings|LX:Lima Xray|LXJ:Flexjet|LY:Lima Yankee|LYM:Key Lime|LZ:Lima Zulu|LZB:Flying Bulgaria|M:Mike|MAC:Air Arabia Maroc|MAD:Malone|MAS:Malaysian|MDS:Midsouth|MEA:Cedar Jet|MEP:Midex|MES:Mesaba|MGL:Mongol Air|MGX:Montenegro|MLD:Air Moldova|MNB:Black Sea|MOV:VIM Avia|MPH:Martinair|MRA:Martex|MSC:Air Cairo|MSR:Egyptair|MTN:Mountain|MTU:Blue Raider|MVJ:Mira Vista|MVK:Minn State|MVP:Allstar|MXD:Malindo|MXY:Moxy|MYX:Tallinn Cat|N:November|NAA:Noruega|NAC:Yukon|NASA:NASA|NAX:Nor Shuttle|NBT:Longship|NCA:Nippon Cargo|NCJ:North Central|NCR:National Cargo|NDU:Sioux|NEW:Northeastern|NGF:Angel Flight|NIT:Nighttrain|NITRO:Nitro|NJE:Fraction|NJM:Northern Jet|NKS:Spirit Wings|NLA:Peninsula|NLE:NLE|NMB:Namibia|NOJ:Novajet|NRS:Rednose|NSH:North Shore|NTW:Northwoods|NUS:Enjet|NVD:Nordvind|NVR:Navigator|NWA:Northwest|NXC:Nexcon|OAE:Omni-Express|OAW:Helvetic|OB:Oscar Bravo|OCN:Ocean|OD:Oscar Delta|OE:Oscar Echo|OH:Oscar Hotel|OHY:Onur Air|OILER:Oiler|OK:Oscar Kilo|OKC:Thunder Wings|OKIE:OKIE|OM:Oscar Mike|OMA:Oman Air|OMS:Mahan Air|ONE:Avianca|OO:Oscar Oscar|OPN:Open Air|OSAGE:OSAGE|OXF:Oxford|OY:Oscar Yankee|P:Papa|P2:Papa Two|P4:Papa Four|PAC:Polar|PAL:Philippine|PAT:Pat|PBD:Pobeda|PCM:Pac Valley|PDT:Piedmont|PEV:Peoples|PFA:Paris Air|PFT:Paragon Flight|PGA:Portugalia|PGT:Sun Turk|PH:Papa Hotel|PIA:Pakistan|PJ:Papa Juliett|PJC:Pittsburgh Jet|PK:Papa Kilo|POD:Airpod|POE:Porter Air|POKER:POKER|POLO:POLO|PP:Papa Papa|PRE:Precision|PS:Papa Sierra|PTI:PrivatAir|PTR:Dash Port|PVL:Provincial|PVO:Private Orange|PWA:Priester|PWD:Pawa|PWR:Powergrid|PXG:Phoenix Global|PXT:Pac Coast|PZ:Papa Zulu|QFA:Qantas|QSM:Queshm Air|QTR:Qatari|QXE:Horizon Air|R:Army|RA:Romeo Alpha|RAIDR:RAIDR|RAM:Royal Air Maroc|RAX:Air Royal|RBA:Brunei|RCH:Reach|REH:Reachmed|RFF:Russian Air Force|RGY:Regency|RIVET:RIVET|RJA:Jordanian|RKJ:Arca Jet|RLI:Reliant|RLU:Rusline|RNA:Royal Nepal|ROPER:ROPER|ROT:Tarom|ROU:Rouge|RP:Romeo Papa|RPA:Brickyard|RQJ:Rescue Jet|RSI:Air Sunshine|RTY:Aims College|RVJ:Rivers Jet|RWD:Rwandair|RYR:Ryanair|RZO:Air Azores|S2:Sierra Two|S5:Sierra Five|S7:Sierra Seven|S9:Sierra Niner|SAA:Springbok|SAI:Shaheen Air|SAM:SAM|SAS:Scandinavian|SAW:Shamwing|SBE:Starbase|SBI:Siberian Airlines|SCA:Aviator|SCJ:Spring City|SCM:Screamer|SCU:Skelly|SCW:Charter West|SCX:Sun Country|SDM:Rossiya|SDR:Sundair|SE:Sierra Echo|SEJ:Spicejet|SEY:Seychelles|SFJ:Starflyer|SFY:Sky Flite|SGQ:Saudi Gold|SGX:Slate Global|SHOOT:SHOOT|SHT:Shuttle|SHU:Aurora|SIA:Singapore|SIL:Silver Wings|SIS:Silverspeed|SIY:Serenity|SJJ:Spirit Jet|SJO:Jey Spring|SJX:Starwalker|SJY:Sriwijaya|SKQ:Skylab|SKU:Aerosky|SKV:Maple|SKW:SkyWest|SKX:Sky Peru|SKY:Skymark|SLH:Silverhawk|SLI:Costera|SLK:Silkair|SLM:Surinam|SMR:Somon Air|SNAKE:Snake|SNC:Night Cargo|SNJ:New Sky|SNOOP:SNOOP|SOO:Southern Air|SOONR:SOONR|SP:Sierra Papa|SPAR:Spar|SRR:White Star|SRY:Stingray|ST:Sierra Tango|STK:Stobart|STT:Sawtooth|STY:Altair|SU:Sierra Uniform|SUB:Sub Air|SVA:Saudia|SVL:Sun Devil|SVR:Sverdlovsk Air|SWA:Southwest|SWG:Sunwing|SWN:Air Sweden|SWQ:Swift Flight|SWR:Swiss|SXD:Sunrise|SXS:Sunexpress|SYB:Skybiz|SYR:Syrianair|SYX:Skyvan|T2:Tango Two|T3:Tango Three|T7:Tango Seven|T9:Tango Niner|TAI:TACA|TAM:Tam|TAP:Air Portugal|TAR:Tunair|TAY:Quality|TBN:Taban|TBZ:Atalar|TC:Tango Charlie|TCF:Tech Flight|TCN:Transcon|TEK:Atech|TF:Tango Foxtrot|TFF:Talon|TFL:Orange|TG:Tango Golf|TGW:Scooter|THA:Thai|THT:Tahiti Airlines|THY:Turkish|TI:Tango India|TIV:Thrive|TJ:Tango Juliett|TKR:Tanker|TL:Tango Lima|TMB:Tombo|TN:Tango November|TNO:AeroUnion|TOG:Tioga|TOM:Tomjet|TOR:Homerun|TOXIC:TOXIC|TPA:Tampa|TPU:Avianca Perú|TR:Tango Romeo|TRA:Transavia|TRF:Thrust|TRIBE:Tribe|TRS:Citrus|TS:Tango Sierra|TSC:Air Transat|TSU:Transauto|TT:Tango Tango|TTW:Smart Cat|TU:Tango Uniform|TUA:Turkmenistan|TUI:Tui Jet|TVF:France Soleil|TVS:Skytravel|TWB:Teeway|TWI:Tailwind|TWY:Twilight|TY:Tango Yankee|TYA:Taimyr|TYSON:Tyson|TZ:Tango Zulu|TZP:Zippy|UAE:Emirates|UAL:United|UBT:Longboat|UCA:Commute Air|UJC:Ultimate Jet|UJX:Atlas Ukraine|UK:Uniform Kilo|UKL:Ukraine Alliance|UP:Uniform Papa|UPS:UPS|UR:Uniform Romeo|USA:US Air|USC:Starcheck|UWD:Upward|UZB:Uzbekistan|V2:Victor Two|V3:Victor Three|V4:Victor Four|V5:Victor Five|V6:Victor Six|V7:Victor Seven|V8:Victor Eight|VANDY:VANDY|VAR:Varney|VENUS:VENUS|VET:Poinsett Air|VFR:VFR|VH:Victor Hotel|VIR:Virgin|VIV:Aeroenlaces|VJA:Iconic|VJT:Vista Jet|VKG:Viking|VLG:Vueling|VM:Marine|VN:Victor November|VNL:Vanilla|VNT:Ventura|VOC:Costa Rican|VOE:Volotea|VOI:Volaris|VOS:Jetsal|VOZ:Velocity|VP:Victor Papa|VQ:Victor Quebec|VSV:Vlasta|VT:Victor Tango|VTE:Volunteer|VTI:Vistara|VTM:Aeronaves TSM|VTS:Everts|VV:Navy|VVBL:VVBL|VXP:Avelo|WAJ:Wing Asia|WCC:West Coast|WEN:Encore|WIA:Windward|WIF:Wideroe|WING:Wing|WIS:Wiscair|WJA:WestJet|WMN:Waterman|WOW:Wow Air|WSN:Wingspan|WST:Western Air|WUP:Up Jet|WWI:Worldwide|WWW:Janet|WZZ:Wizzair|XA:X-Ray Alpha|XAA:Rockfish|XAX:Xanadu|XB:Xray Bravo|XEN:Zen Jet|XFL:Ex-Flight|XLF:Starway|XLJ:Xcel Jet|XOJ:X-O-jet|XSN:Santana|XSR:Airshare|XT:Xray Tango|XU:Xray Uniform|XY:Xray Yankee|YA:Yankee Alpha|YANKE:YANKEE|YEL:Yellowstone|YI:Yankee India|YJ:Yankee Juliett|YK:Yankee Kilo|YL:Yankee Lima|YN:Yankee November|YR:Yankee Romeo|YS:Yankee Sierra|YU:Yankee Uniform|YV:Yankee Victor|YZR:Yangtze River|Z:Zulu|Z3:Zulu Three|Z6:Zulu Six|Z8:Zulu Eight|ZA:Zulu Alpha|ZIPPY:ZIPPY|ZJ:Zulu Juliett|ZK:Zulu Kilo|ZP:Zulu Papa|ZS:Zulu Sierra|ZT:Zulu Tango'.split('|')) { const k = kv.indexOf(':'); CALLSIGN_SAY[kv.slice(0, k)] = kv.slice(k + 1); }
Object.assign(CALLSIGN_SAY, { DAL: 'Delta', JBU: 'JetBlue', AAL: 'American', EDV: 'Endeavor', RPA: 'Brickyard', BAW: 'Speedbird', VIR: 'Virgin', AFR: 'Air France', DLH: 'Lufthansa', UAE: 'Emirates', KAL: 'Korean Air', ASA: 'Alaska', EIN: 'Shamrock', ANA: 'All Nippon', CPA: 'Cathay', CFG: 'Condor', ETH: 'Ethiopian', ICE: 'Iceair' });
// every airline's radio callsign, from vice's airline table, so both programs say the same names
for (const kv of (AP.telephony || '').split('|')) { const i = kv.indexOf(':'); if (i > 0) CALLSIGN_SAY[kv.slice(0, i)] = kv.slice(i + 1); }
// not in that table, or changed since: FAA Order JO 7340.2, chapter 3
Object.assign(CALLSIGN_SAY, { ISR: 'Israir', ADB: 'Antonov Bureau', AZG: 'Silk West', CHG: 'Challenge', CLU: 'Firebird', CVK: 'Cargo Line', HYM: 'Sky Moldova', MSX: 'Egyptair Cargo', NOS: 'Moonflower', PGN: 'Peregrine', WAL: 'Doral', WGN: 'Western Global',
  UZB: 'Uzbek', BCS: 'Postman', LNE: 'Aerolane', GLO: 'Gol Transporte' });
CALLSIGN_SAY.TUG = 'Tug';
const airlineSay = o => CALLSIGN_SAY[o.al] || o.al || 'traffic';
// the route words after the destination: taxiways, X <rwy> crossings, HS <twy|rwy> hold shorts
function parseTaxiTokens(tokens) {
  const via = [], holds = [], cross = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'VIA' || tok === ',') continue;
    if (tok === 'HS' && tokens[i + 1]) { holds.push(tokens[++i]); continue; }
    if (/^HS./.test(tok)) { holds.push(tok.slice(2)); continue; }
    if (tok === 'X' && tokens[i + 1] && isRwyTok(tokens[i + 1])) { cross.push(tokens[++i]); continue; }
    if (/^X\d/.test(tok) && isRwyTok(tok.slice(1))) { cross.push(tok.slice(1)); continue; }
    via.push(isRwyTok(tok) && findRwy(tok) ? '@' + tok : tok);      // a runway among the taxiways: along it
  }
  for (const v of via) if (isRwyTok(v)) return { err: `NO RUNWAY ${v}` };
  for (const c of cross) if (!findRwy(c)) return { err: `NO RUNWAY ${c}` };
  for (const h of holds) if (!findRwy(h) && !G.edges.some(e => e.name === h)) return { err: `NO TAXIWAY ${h}` };
  return { via, holds, cross };
}
// the taxiway something is on: its name, the piece of it and the way it is pointing along it
function onTwy(t) {
  const f = dirOf(t.hdg); let b = null;
  for (const e of G.edges) { if (!e.name || e.rwy || e.kind !== 'twy') continue;
    for (let k = 0; k + 1 < e.pts.length; k++) { const p = e.pts[k], q = e.pts[k + 1]; if (Math.min(Math.abs(p[0] - t.pos[0]), Math.abs(q[0] - t.pos[0])) > 1500) continue;
      const v = V.sub(q, p), L = V.len(v) || 1, u = Math.max(0, Math.min(1, ((t.pos[0] - p[0]) * v[0] + (t.pos[1] - p[1]) * v[1]) / (L * L))), d = Math.hypot(t.pos[0] - p[0] - v[0] * u, t.pos[1] - p[1] - v[1] * u), al = (v[0] * f[0] + v[1] * f[1]) / L, sc = d + (1 - Math.abs(al)) * 60;
      if (d < 70 && (!b || sc < b.sc)) b = { sc, e, fwd: al >= 0 ? e.b : e.a }; } }
  return b;
}
// progressive taxi: the taxiway it is on, and the next one that turns off it to that side, far enough ahead to make the turn
function nextTurn(t, side) {
  const o = onTwy(t); if (!o) return null; if (side === 'S') return { on: o.e.name };
  let n = o.fwd, e = o.e, f = dirOf(t.hdg), gone = Math.max(0, (G.nodes[n][0] - t.pos[0]) * f[0] + (G.nodes[n][1] - t.pos[1]) * f[1]); const seen = new Set();
  for (let k = 0; k < 40 && !seen.has(n); k++) { seen.add(n);
    const pe = edgePts(e, edgeOther(e, n)), end = pe[pe.length - 1], bk = pe[Math.max(0, pe.length - 3)], h = hdgOf(V.sub(end, bk));
    if (gone > 70) { let best = null;
      for (const ei of G.adj[n]) { const x = G.edges[ei]; if (x === e || x.rwy || x.kind !== 'twy' || !x.name || x.closed || CLOSED_TWY.has(x.name) || x.name === o.e.name) continue; const w = edgePts(x, n); let q = w[w.length - 1], L = 0; for (let j = 1; j < w.length; j++) { L += V.dist(w[j - 1], w[j]); if (L > 260) { q = w[j]; break; } }
        const da = angDiff(h, hdgOf(V.sub(q, G.nodes[n]))); if (Math.abs(da) < 25 || Math.abs(da) > 150 || (da > 0) !== (side === 'R')) continue; if (!best || Math.abs(Math.abs(da) - 80) < best.s) best = { s: Math.abs(Math.abs(da) - 80), name: x.name }; }
      if (best) return { on: o.e.name, name: best.name }; }
    let nx = null; for (const ei of G.adj[n]) { const x = G.edges[ei]; if (x === e || x.name !== o.e.name || x.rwy) continue; const w = edgePts(x, n), da = Math.abs(angDiff(h, hdgOf(V.sub(w[Math.min(2, w.length - 1)], w[0])))); if (da < 70 && (!nx || da < nx.da)) nx = { x, da }; }
    if (!nx) return null; e = nx.x; n = edgeOther(e, n); gone += e.len; }
  return null;
}
// "say position"
function whereSay(t) {
  if (t.phase === 'final' && turningIn(t)) return `${t.fin.d - t.fin.on > 3 * NM ? `On a ${t.fin.side < 0 ? 'left' : 'right'} base` : 'Turning final'}, runway ${t.rwy}`;
  if (t.phase === 'final') { const mi = Math.max(1, Math.round(toGo(t) / NM)); return `${['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][mi] || mi} mile final, runway ${t.rwy}`; }
  if (['goaround', 'climb'].includes(t.phase)) return `Climbing through ${Math.max(100, Math.round(t.alt / 100) * 100)} feet`;
  if (['atgate', 'parked'].includes(t.phase) && t.role !== 'veh') { const g = t.gate || t.gateDest; return g ? (g.hangar ? `At the ${termSay(g.term)}` : `At ${termSay(g.term)}, ${gateSay(g.id)}`) : 'At the gate'; }
  const r = RWY.find(x => inPoly(t.pos, x.poly)); if (r) return `On runway ${r.ids.includes(t.rwy) ? t.rwy : r.ids[0]}`;
  const hs = (t.stopReason || '').startsWith('hs:') || t.phase === 'holding' ? (t.phase === 'holding' ? t.rwy : t.stopReason.slice(3).split(' - ')[0]) : '', o = onTwy(t), on = o ? `${t.gs > 1 ? 'On' : 'Holding on'} ${phon(o.e.name)}` : '';
  if (hs) return `Holding short runway ${r ? '' : hs}${o ? ' on ' + phon(o.e.name) : ''}`;
  if (o) { let x = null; for (const n of [o.fwd, edgeOther(o.e, o.fwd)]) { const nm = G.adj[n].map(i => G.edges[i]).filter(q => q.name && q.name !== o.e.name && q.kind === 'twy' && !q.rwy).map(q => q.name)[0], d = V.dist(G.nodes[n], t.pos); if (nm && d < 600 && (!x || d < x.d)) x = { nm, d }; } return x ? `${on} at ${phon(x.nm)}` : on; }
  return t.role === 'veh' ? 'On the service road' : `On the ${t.term && TERMS[t.term] ? termSay(t.term) + ' ' : ''}ramp`;
}
function parseTaxiDest(t, d) {
  let m;
  // a tow sent to another hard stand than the one it asked for
  if (t.tow && (m = /^STAND\/(\w+)$/.exec(d))) { const g = (AP.gates || []).filter(x => isHard(x) && x.name.toUpperCase() === m[1]).sort((a, b) => (b.term === t.tow.to.term) - (a.term === t.tow.to.term) || (b.term === t.term) - (a.term === t.term))[0];
    if (!g) return { err: `NO HARDSTAND ${m[1]}`, no: `we don't have a hardstand ${phon(m[1])}` };
    if (g !== t.tow.to && (!gateFits(g, t) || gateBusy(g.node) || !gateRoom(g.node, t))) return { err: 'STAND NOT OPEN', no: gateBusy(g.node) ? `${hardSay(g)} is occupied` : `we don't fit on ${hardSay(g)}` };
    return { kind: 'gate', gate: g }; }
  if (t.tow) return { kind: 'gate', gate: t.tow.to };
  if (RWYEND[d]) return { kind: 'rwy', rwy: d };
  if ((m = d.match(/^(\d{1,2}[LRC]?)@([A-Z]{1,2}\d{0,2})$/)) && RWYEND[m[1]]) return { kind: 'rwy', rwy: m[1], at: m[2] };
  { const own = Object.keys(TERMS).find(k => (TERMS[k].names || []).includes(d)); if (own || /^(CARGO|CGO|FEDEX|FDX|UPS)$/.test(d)) { const k = own || (isCargo(t.term) && TERMS[t.term].ramp !== 'own' ? t.term : INFO.cargoRamp); if (!GATES[k]) return { err: 'NO CARGO RAMP' }; const n = freeGate(k, t) ?? nextGate(k, t); return GATE_AT[n] ? { kind: 'gate', gate: GATE_AT[n] } : { err: 'NO STAND FITS IT', no: `there's no stand there that takes us` }; } }
  if (/^T\d$/.test(d) || (isPax(d) && GATES[d])) { if (!GATES[d]) return { err: `NO TERMINAL ${d}` }; if (isShut(d)) return { err: `${termSay(d).toUpperCase()} CLOSED`, shut: d }; const n = freeGate(d, t) ?? nextGate(d, t); return GATE_AT[n] ? { kind: 'gate', gate: GATE_AT[n] } : { err: 'NO GATE FITS IT', no: `there's no gate at ${termSay(d)} that takes us` }; }
  if (d === 'RAMP' || d === 'GATE') {
    if (t.gateDest) return { kind: 'gate', gate: t.gateDest };
    const n = freeGate(t.term, t) ?? nextGate(t.term, t); return GATE_AT[n] ? { kind: 'gate', gate: GATE_AT[n] } : { err: 'NO GATE FITS IT', no: `there's no gate at ${termSay(t.term)} that takes us` };
  }
  return { err: 'T <RWY|RWY@TWY|GATE|T4|RAMP> <TWYS>' };
}
function runwayNodes(id) { const out = []; G.nodes.forEach((q, n) => { if (G.adj[n].length && nodeOnRunway(n, id)) out.push(n); }); return out; }
// work out the route a clearance describes, without changing the aircraft
function buildTaxi(t, spec) {
  for (const v of spec.via || []) { const r = v[0] === '@' && findRwy(v.slice(1)); if (!r) continue;
    if (r.closed) return { err: `RWY ${v.slice(1)} CLOSED`, say: `runway ${v.slice(1)} is closed` };
    if (spec.kind === 'rwy' && r.ids.includes(spec.rwy)) return { err: 'THAT IS THE DEPARTURE RUNWAY', say: `runway ${v.slice(1)} is our departure runway, we need taxiways to the end` }; }
  const was = ONRWY, al = ALONG, on = ['clear', 'taxi', 'holding'].includes(t.phase) && !t.rampIs ? onTwy(t) : null; ONRWY = taxiingOn(t); ALONG = on ? on.e.name : null; try { return buildTaxi0(t, spec); } finally { ONRWY = was; ALONG = al; }
}
// the runway it is taxiing along ("13L/31R"), and whether the way ahead goes along this one
const taxiingOn = t => { if (t.phase !== 'taxi' || !t.pathNames || !/^RWY/.test(t.pathNames[t.pi] || '')) return null; const r = RWY.find(x => inPoly(t.pos, x.poly) && t.pathNames[t.pi] === 'RWY ' + rwyIdsOf(x)); return r ? rwyIdsOf(r) : null; };
const goesAlong = (t, r) => ['taxi', 'veh'].includes(t.phase) && !!t.pathNames && t.pathNames.some((n, k) => k >= t.pi && n === 'RWY ' + rwyIdsOf(r));
// feet along other named taxiways before it is on the one it was told to turn onto
const roundTo = (r, nm) => { let a = 0; for (const l of r.legs || []) { const e = G.edges[l.ei]; if (e.name === nm) return a; if (e.name && e.kind === 'twy' && !e.rwy) a += e.len; } return 1e9; };
function buildTaxi0(t, spec) {
  let r = buildTaxi1(t, spec); if (r.err || BLOCK2 || ONEDIR) return r;
  // "Right on Alpha" is the turn where it comes out, not one onto Alpha further on after going round by Bravo; and told Alpha with no turn, it
  // goes the way round that stays on Alpha
  const turns = t.saidTurns || {}, via = spec.via || [], n1 = via[0], off = z => (z.legs || []).reduce((a, l) => { const e = G.edges[l.ei]; return a + (e.name && e.kind === 'twy' && !e.rwy && !via.includes(e.name) && !ENTRY_NAME.test(e.name) ? e.len : 0); }, 0);
  if ((n1 === RING.cw || n1 === RING.ccw) && ['ready', 'taxi'].includes(t.phase)) {
    const on0 = onTwy(t), onIt = !!on0 && on0.e.name === n1;      // on it already, and the next turn off it can be right ahead: nothing to go round to
    const ok = z => !turns[n1] || turnTaken(t, z, n1, turns[n1]), bad = z => off(z) + (onIt && !turns[n1] ? 0 : Math.min(1e5, roundTo(z, n1))); let best = ok(r) ? r : null;
    if (!best || bad(r) > 700) for (const cw of n1 === RING.cw ? [true, false] : [false, true]) { ONEDIR = { name: n1, cw }; let q; try { q = buildTaxi1(t, spec); } finally { ONEDIR = null; } if (q && !q.err && ok(q) && (!best || bad(q) < bad(best) - 300)) best = q; }
    if (best) r = best; }
  // (going straight over it is not a turn onto it, either way)
  const bent = (z, nm) => { if (t.phase !== 'clear') return true; const w = hdgOnto(z, nm), d = w === null ? 0 : angDiff(t.hdg, w); return (turns[nm] === 'R' ? d : -d) > 20; };
  for (const nm of Object.keys(turns)) {
    const k = r.names.findIndex((x, i) => x === nm && i > 0 && r.names[i - 1] !== nm); if (k < 1) continue;
    const here = z => z.names.includes(nm) && bent(z, nm) && roundTo(z, nm) < roundTo(r, nm) + 400;      // the turn where it meets it, not one onto it somewhere further round
    const pts = r.pts, back = (() => { let a = 0, i = k; while (i > 0 && a < 160) { a += V.dist(pts[i], pts[i - 1]); i--; } return pts[i]; })(), on = (() => { let a = 0, i = k; while (i < pts.length - 1 && a < 260) { a += V.dist(pts[i], pts[i + 1]); i++; } return pts[i]; })();
    const da = angDiff(hdgOf(V.sub(pts[k], back)), hdgOf(V.sub(on, pts[k]))); if (Math.abs(da) < 20 || (da > 0) === (turns[nm] === 'R')) continue;
    // Alpha and Bravo go round the terminals: the other way along it, all the way, straight out onto it. Not a detour that ends up on it from somewhere else
    const l0 = (r.legs || []).find(l => G.edges[l.ei].name === nm && G.edges[l.ei].cw !== undefined);
    if (l0) { const e = G.edges[l0.ei]; ONEDIR = { name: nm, cw: (e.cw === (l0.from === e.a)) ? false : true }; let r2;
      for (const w of [false, true]) { KEEPWAY = w; try { r2 = buildTaxi1(t, spec); } finally { KEEPWAY = false; if (w) ONEDIR = null; } if (r2 && !r2.err && here(r2) && turnTaken(t, r2, nm, turns[nm])) { ONEDIR = null; return r2; } } }
    const blk = new Set(); for (const e of G.edges) if (e.name === nm && e.kind === 'twy') { const m = e.pts[Math.floor(e.pts.length / 2)], d = V.dist(m, pts[k]); if (d < 900 && polyNear([m], pts.slice(k, k + 40), 12)) blk.add(e.i); }
    if (!blk.size) continue; BLOCK2 = blk; let r2; try { r2 = buildTaxi1(t, spec); } finally { BLOCK2 = null; }
    if (r2 && !r2.err && here(r2) && turnTaken(t, r2, nm, turns[nm])) return r2;
  }
  // the turn is there and nothing above took it (the gate is the other way): it is still the controller's to give
  const first = via.find(v => turns[v] || (v !== t.exitName && v !== ALONG));
  if (first && turns[first] && (!turnTaken(t, r, first, turns[first]) || !bent(r, first))) { TURNTO = { name: first, dir: turns[first], hdg: t.hdg }; let q; try { q = buildTaxi1(t, spec); } finally { TURNTO = null; } if (q && !q.err && q.names.includes(first) && turnTaken(t, q, first, turns[first]) && (bent(q, first) || !turnTaken(t, r, first, turns[first]))) return q; }
  return r;
}
let ANYWAY = false;
// To an intersection: where a taxiway crosses the runway it meets it at several points. The one nearest the runway's start can be on the far side, and one that would go
// over the runway by another taxiway to reach that (Kilo, round by Kilo Echo and Kilo 4) goes to the near one instead.
let NEARSIDE = null, NOWAIT = false;
function buildTaxi1(t, spec) {
  let r = buildTaxi12(t, spec);
  // Told only where to go, it keeps to the flow, A clockwise and B counterclockwise: not the other way along one of them to stay clear of somebody
  if (!r.err && !(spec.via || []).length && againstRing(r) > 250) { NOWAIT = true; let q; try { q = buildTaxi12(t, spec); } finally { NOWAIT = false; } if (!q.err && againstRing(q) < againstRing(r) - 150) r = q; }
  if (r.err || spec.kind !== 'rwy' || !r.legs) return r; const at = spec.at || (spec.via || []).slice(-1)[0]; if (!at) return r;      // "at Kilo", or Kilo the last of the way it was given
  // the taxiways it leaves the runway by again, other than that one and any it was told to take
  const back = z => { const on = z.legs ? z.legs.findIndex((l, i) => i && nodeOnRunway(l.from, spec.rwy)) : -1; return on < 0 ? 0 : z.legs.slice(on).filter(l => { const e = G.edges[l.ei]; return e.name && e.name !== at && !e.rwy && (spec.at || !spec.via.includes(e.name)); }).length; };
  const far = new Set(); for (let k = 0; k < 4 && back(r); k++) { far.add(r.end); NEARSIDE = far; let q; try { q = buildTaxi12(t, spec); } finally { NEARSIDE = null; } if (q.err || far.has(q.end)) break; r = q; }
  return r;
}
function buildTaxi12(t, spec) {      // one that ended up where its usual way out cannot be reached leaves by whichever way there is
  if (spec.kind === 'gate' && t.role === 'arr' && !t.rampIs) {
    const nm = entrySaid(spec.via), usual = usualFor(spec.gate), go = keep => { ENTRYSHUT = keep && shutOthers(keep); try { return buildTaxi11(t, spec); } finally { ENTRYSHUT = null; } };
    if (nm) { const r = go([nm]); if (!r.err || !usual) return r.err ? go(null) : r; const ok = usual.find(n => n !== nm && !go([n]).err); return { ...r, say: `we can't get to our gate from ${phon(nm)}${ok ? `, we'd need ${phon(ok)}` : ''}` }; }
    const byUsual = usual => { const open_ = usual.filter(n => !entryBusy(n, t)); if (open_.length < usual.length) { const q = go(usual); if (!q.err && canGoIn(t, q)) return q; } let r = open_.length && open_.length < usual.length ? go(open_) : null; if (!r || r.err || againstRing(r) > 350) { const r0 = go(usual); if (!r || r.err || r0.err || againstRing(r0) < againstRing(r) - 100) r = r0; } return r; };
    if (usual) { const far = ENTRY_USUAL[spec.gate.term], ft = z => z.pts.reduce((L, p, k) => k ? L + V.dist(z.pts[k - 1], p) : 0, 0); let r = far.length < usual.length ? go(usual) : byUsual(usual);      // one pushing by A8 now will be gone by the time it is there: if not, it waits or asks for another way in
      if (far.length < usual.length && (r.err || !far.includes(entryOf(r)))) { const q = byUsual(far); if (!q.err && (r.err || againstRing(r) > 250 || ft(q) < ft(r))) r = q; }      // by A8 already: it does not turn back for it
      if (!r.err) return r; }
  }
  const r = buildTaxi11(t, spec); if (!r || !r.err || ANYWAY || t.role !== 'dep' || !t.gate || !t.gate.exitVia) return r;
  ANYWAY = true; try { const q = buildTaxi11(t, spec); return q && !q.err ? q : r; } finally { ANYWAY = false; }
}
// does this way turn it back on itself within 700 ft of where it is (more than 125 degrees inside any 350 ft)?
function hairpin(t, lead, pts) {
  const P = [t.pos, ...lead, ...pts], S_ = []; let acc = 0; for (let i = 0; i + 1 < P.length && acc < 900; i++) { const L = V.dist(P[i], P[i + 1]); if (L < 3) continue; S_.push([acc, hdgOf(V.sub(P[i + 1], P[i]))]); acc += L; }
  for (let i = 0; i < S_.length; i++) for (let j = i + 1; j < S_.length && S_[j][0] - S_[i][0] < 350; j++) if (Math.abs(angDiff(S_[i][1], S_[j][1])) > 125) return true; return false;
}
// heading at the junction it starts from, by the way there from where it stands
const cameTo = (t, fs) => { const L = fs.lead || [], q = G.nodes[fs.from], p = [t.pos, ...L].reverse().find(x => V.dist(x, q) > 6); return p ? hdgOf(V.sub(q, p)) : t.hdg; };
function buildTaxi11(t, spec) {
  let isT, startPos = null, atShut = null;
  if (spec.kind === 'rwy') {
    const end = RWYEND[spec.rwy];
    if (spec.at) {
      const cand = runwayNodes(spec.rwy).filter(n => nodeHasName(n, spec.at));
      if (!cand.length) return { err: `${spec.at} NOT AT ${spec.rwy}`, say: `${phon(spec.at)} doesn't meet runway ${spec.rwy}` };
      const n = cand.sort((a, b) => V.dist(G.nodes[a], end.start) - V.dist(G.nodes[b], end.start))[0];
      const near = NEARSIDE && new Set(cand.filter(x => !NEARSIDE.has(x) && V.dist(G.nodes[x], G.nodes[n]) < 900)); isT = near && near.size ? x => near.has(x) : x => x === n; startPos = G.nodes[n];
      atShut = new Set(G.adj[n].filter(ei => { const e = G.edges[ei]; return !e.rwy && !edgeIs(e, spec.at); }));      // on by that taxiway, not by the one that meets the runway across from it (C3 and U3)
    } else {
      // Where it meets the runway is where it lines up. If the last taxiway of the clearance meets this runway, that
      // is the place; otherwise it goes to the entry at the runway's end. (14 days of real Kennedy departures: every
      // one began its roll about 220 ft past the taxiway it entered from, and none taxied back along the runway.)
      const last = spec.via && spec.via.length ? spec.via[spec.via.length - 1] : '';
      const cand = last ? runwayNodes(spec.rwy).filter(n => nodeHasName(n, last)) : [];
      const sn = cand.length ? cand.sort((a, b) => V.dist(G.nodes[a], end.start) - V.dist(G.nodes[b], end.start))[0] : nearestNode(end.start, n => nodeOnRunway(n, end.id) && G.adj[n].some(ei => okEdgeBase(G.edges[ei])));
      const near = NEARSIDE && cand.filter(x => !NEARSIDE.has(x) && V.dist(G.nodes[x], G.nodes[sn]) < 900); isT = near && near.length ? x => near.includes(x) : x => x === sn; startPos = G.nodes[sn];
    }
  } else {
    const pn = spec.gate.push; isT = spec.towardNode !== undefined ? x => x === spec.towardNode : spec.toward ? x => nodeHasName(x, spec.toward[0]) && nodeHasName(x, spec.toward[1]) : x => x === pn;
  }
  let from = (t.phase === 'ready' && t.node !== undefined && V.dist(G.nodes[t.node], t.pos) < 30) ? t.node : nearestNode(t.pos, n => !G.adj[n].every(ei => G.edges[ei].kind === 'stand'));
  let route;
  AGAINST = NOWAIT || (spec.via || []).length ? null : againstFor(t); NOHVY = !(t.heavy || t.cat === 'A'); EXITSHUT = (!ANYWAY && t.role === 'dep' && t.gate && EXIT_SHUT[t.gate.exitVia]) || null;
  if (atShut) ENTRYSHUT = atShut;
  try {
  if (t.phase === 'ready' && t.atEdge) {      // stopped at the ramp's edge on its own way out: ahead of its nose onto the taxiway, never round on the spot and back through the ramp
    const fs = forwardStart({ pos: V.add(t.pos, V.mul(dirOf(t.hdg), halfLen(t))), hdg: t.hdg });
    if (fs.from >= 0) { CAME = cameTo(t, fs); BLOCK = fs.block; const r = planRoute(fs.from, spec.via || [], isT); BLOCK = null; if (!r.err) { const ld = fs.lead || []; r.pts.unshift(t.pos.slice(), ...ld); r.names.unshift('', ...ld.map(() => '')); r.kinds.unshift('lane', ...ld.map(() => 'lane')); r.pushedOut = true; route = r; } }
    // or by the ramp line its nose is standing at, where that is the shorter way onto the taxiway it was given (Terminal 8 by S, turning right on Alpha)
    if ((spec.via || []).length) {
      const nose = V.add(t.pos, V.mul(dirOf(t.hdg), halfLen(t))), at = nearestNode(nose, n => !spur(n) && G.adj[n].some(ei => okEdgeBase(G.edges[ei])));
      if (at >= 0 && at !== fs.from && V.dist(G.nodes[at], nose) < 60) {
        CAME = t.hdg; BLOCK = new Set(G.adj[at].filter(ei => Math.abs(angDiff(t.hdg, edgeDirs(G.edges[ei], at)[0])) > 100)); for (const i of fs.block) if (G.edges[i].kind === 'lane') BLOCK.add(i); const q = planRoute(at, spec.via, isT); BLOCK = null;
        const len = z => z.pts.reduce((a, p, i) => a + (i ? V.dist(p, z.pts[i - 1]) : 0), 0), way = z => len(z) + 3 * Math.min(1e5, roundTo(z, spec.via[0]));
        if (!q.err && (!route || way(q) < way(route) - 200)) { q.pts.unshift(t.pos.slice()); q.names.unshift(''); q.kinds.unshift('lane'); q.pushedOut = true; route = q; } } }
  }
  if (!route && t.phase === 'ready' && (t.pushed || t.rampSelf)) {   // pushed back, or stopped at the ramp's edge on its own way out: on from the junction ahead of the nose
    // (standing with its nose on a start-up point, that is the junction ahead of the point, not one the nose is already past)
    const fs = forwardStart(t.suNose && V.dist(t.pos, t.suNose.at) < 10 ? { pos: t.suNose.nose, hdg: t.hdg } : t);
    // not out past an aircraft that is holding on the taxiway for us to leave
    const waiting = S.targets.filter(o => o._rampBlock && o._rampBlock.o === t && o._cause === 'ramp'), blockW = new Set(fs.block);
    if (waiting.length) for (const e of G.edges) if (e.kind === 'twy' && waiting.some(o => polyNear([o.pos], e.pts, 150))) blockW.add(e.i);
    if (fs.from >= 0 && waiting.length) { CAME = cameTo(t, fs); BLOCK = blockW; route = planRoute(fs.from, spec.via || [], isT); BLOCK = null; if (route.err) route = null; else { { const ld = fs.lead || []; route.pts.unshift(t.pos.slice(), ...ld); route.names.unshift('', ...ld.map(() => '')); route.kinds.unshift('lane', ...ld.map(() => 'lane')); } route.pushedOut = true; } }
    for (const bk of [fs.block, fs.tight]) if (!route && fs.from >= 0) { CAME = cameTo(t, fs); BLOCK = bk; route = planRoute(fs.from, spec.via || [], isT); BLOCK = null; if (route.err) route = null; else { { const ld = fs.lead || []; route.pts.unshift(t.pos.slice(), ...ld); route.names.unshift('', ...ld.map(() => '')); route.kinds.unshift('lane', ...ld.map(() => 'lane')); } route.pushedOut = true; } }
  }
  // An aircraft already on its way keeps going forward: the new route starts at the next junction ahead of it, and
  // does not come straight back down the stretch it is on. (Starting from the nearest junction, which can be the
  // one behind, is what had aircraft turning round on a taxiway.) Only if there is no other way does it turn back.
  if (!route && t.phase === 'taxi' && t.path && t.pi < t.path.length - 1) {
    let k = t.pi + 1, node; for (; k < t.path.length; k++) { node = NODE_AT.get(t.path[k].join()); if (node !== undefined && G.adj[node].some(ei => okEdgeBase(G.edges[ei]))) break; }
    if (k < t.path.length) {
      const q = G.nodes[node], back = V.norm(V.sub(t.path[k - 1], q)), blk = new Set();
      for (const ei of G.adj[node]) { const pe = edgePts(G.edges[ei], node), dv = V.norm(V.sub(pe[1], q)); if (dv[0] * back[0] + dv[1] * back[1] > 0.8) blk.add(ei); }
      CAME = hdgOf(V.sub(q, t.path[k - 1])); BLOCK = blk; let r = planRoute(node, spec.via || [], isT);
      // nor round a hairpin there (in by one leg of a junction's curves and back out by the other): the next way that is not one, if there is
      for (let g = 0; g < 4 && !r.err && hairpin(t, t.path.slice(t.pi + 1, k), r.pts); g++) { const n0 = blk.size; for (const ei of G.adj[node]) { const pe = edgePts(G.edges[ei], node); if (r.pts.length > 1 && V.dist(pe[1], r.pts[1]) < 3) blk.add(ei); } if (blk.size === n0) { const m = r.pts.slice(1, 30).map(q => NODE_AT.get(q.join())).find(x => x !== undefined && x !== node); if (m === undefined) break; const e2 = G.adj[m].find(ei => { const pe = edgePts(G.edges[ei], m); const at = r.pts.findIndex(q => V.dist(q, G.nodes[m]) < 1); return at >= 0 && r.pts[at + 1] && V.dist(pe[1], r.pts[at + 1]) < 3; }); if (e2 === undefined || blk.has(e2)) break; blk.add(e2); }
        const q = planRoute(node, spec.via || [], isT); if (q.err) break; r = q; }
      BLOCK = null;
      if (r.err) r = planRoute(node, spec.via || [], isT);
      if (!r.err) {
        const lead = t.path.slice(t.pi + 1, k);   // the rest of the way to that junction
        r.pts.unshift(t.pos.slice(), ...lead);
        r.names.unshift(...Array.from({ length: lead.length + 1 }, (x, i) => t.pathNames[t.pi + i] || ''));
        r.kinds.unshift(...Array.from({ length: lead.length + 1 }, (x, i) => (t.pathKinds && t.pathKinds[t.pi + i]) || 'twy'));
        r.pushedOut = false; r.ahead = true; route = r;
      }
    }
  }
  // On its own way out of the ramp, short of the first junction (its path so far ends short of the taxiway): the new route goes on
  // from the junction ahead of the nose, not from the nearest one, which can be behind it.
  if (!route && t.phase === 'taxi' && t.rampSelf) {
    const fs = forwardStart({ pos: V.add(t.pos, V.mul(dirOf(t.hdg), halfLen(t))), hdg: t.hdg });   // ahead of the nose, not of the middle of the aircraft
    if (fs.from >= 0) { CAME = cameTo(t, fs); BLOCK = fs.block; const r = planRoute(fs.from, spec.via || [], isT); BLOCK = null; if (!r.err) { { const ld = fs.lead || []; r.pts.unshift(t.pos.slice(), ...ld); r.names.unshift('', ...ld.map(() => '')); r.kinds.unshift('lane', ...ld.map(() => 'lane')); } r.pushedOut = true; route = r; } }
  }
  // off the runway and stopped part way along the exit taxiway: on from the junction ahead
  if (!route && t.phase === 'clear' && t.exMid) {
    const fs = forwardStart(t); for (const bk of [fs.block, fs.tight]) if (!route && fs.from >= 0) { CAME = cameTo(t, fs); BLOCK = bk; const r = planRoute(fs.from, spec.via || [], isT); BLOCK = null;      // (the line in to its own gate can be one of those behind it)
      if (!r.err) { const ld = fs.lead || []; r.pts.unshift(t.pos.slice(), ...ld); r.names.unshift(t.exitName || '', ...ld.map(() => t.exitName || '')); r.kinds.unshift('twy', ...ld.map(() => 'twy')); r.ahead = true; route = r; } }
  }
  CAME = null; if (!route) route = planRoute(from, spec.via || [], isT);
  } finally { CAME = null; AGAINST = null; NOHVY = null; EXITSHUT = null; if (atShut) ENTRYSHUT = null; }
  if (route.err) return route;
  if (!route.pushedOut && !route.ahead) route.pts[0] = t.pos.slice();
  if (spec.kind === 'gate' && !spec.toward) { route.pts.push(G.nodes[spec.gate.node].slice()); route.names.push(''); }
  route.startPos = startPos;
  return route;
}
// Where it will be holding short, for "at Papa Echo": the taxiway its route meets the runway on, which need not be the last one it was given. Said for an intersection
// (another way on lies well behind it) or where that taxiway was in the clearance; at the runway's end by itself nobody says it.
function entrySay(t, spec, route, al) {
  if (!(al > 90)) return ''; const e = RWYEND[spec.rwy], nm = (route.names || []).filter(n => n && !/^(RWY|\d)/.test(n)).pop() || ''; if (!nm) return ''; if ((spec.via || []).slice(-1)[0] === nm) return nm;
  const first = Math.min(...runwayNodes(spec.rwy).filter(n => G.adj[n].some(i => G.edges[i].kind === 'twy' && !G.edges[i].rwy && G.edges[i].name && !G.edges[i].closed)).map(n => (G.nodes[n][0] - e.start[0]) * e.dir[0] + (G.nodes[n][1] - e.start[1]) * e.dir[1]).filter(x => x > -300)); return al - first > 250 ? nm : '';
}
function applyTaxi(t, spec, route) {
  t.rampSelf = null; t.atEdge = false; t.rampHeld = null; t.follow = null; t._net = null; t.back = null; t.twrHdg = null; t.dp = null;
  t.taxiSpec = { kind: spec.kind, rwy: spec.rwy, at: spec.at, gate: spec.gate };
  t.hold = false; t.holdClear = null; t.giveWay = null;
  t.partial = route.partial || null; t.holdShorts = (spec.holds || []).filter(h => !findRwy(h) && h !== t.partial);
  t.crossCleared = new Set([...(spec.cross || []), ...(spec.via || []).filter(v => v[0] === '@').map(v => v.slice(1))].map(c => findRwy(c).name));      // told to taxi along a runway, it may go onto it
  for (const h of spec.holds || []) { const r = findRwy(h); if (r) t.crossCleared.delete(r.name); }
  if (spec.kind === 'rwy') {
    t.rwy = spec.rwy; t.role = 'dep'; t.luaw = false; t.cto = false; t.depStart = route.startPos ? route.startPos.slice() : null; t.parking = null;
    { const e = RWYEND[spec.rwy], al = t.depStart ? (t.depStart[0] - e.start[0]) * e.dir[0] + (t.depStart[1] - e.start[1]) * e.dir[1] : 0; t.rwyAt = spec.at || entrySay(t, spec, route, al); }      // an intersection departure, and from where
  } else {
    t.parking = spec.gate; t.gateDest = spec.gate; if (t.tow) t.tow.to = spec.gate;
  }
  setPath(t, route); t.phase = 'taxi'; t.stopReason = '';
}
// The way you said to turn is read back with the taxiway ("left on Bravo"), as long as that is the way the route goes.
const saidTurnsNow = t => (t.saidTurns && t.saidAt === S.t ? t.saidTurns : null);
function turnTaken(t, route, nm, dir) {
  if (!dir) return false; if (!route || !route.pts || nm[0] === '@') return true;
  const P = route.pts, k = route.names.findIndex((x, i) => x === nm && (i === 0 || route.names[i - 1] !== nm)); if (k < 0) return true;
  let a = 0, i = k; while (i > 0 && a < 160) { a += V.dist(P[i], P[i - 1]); i--; } let b = 0, j = k; while (j < P.length - 1 && b < 260 && (b < 60 || route.names[j])) { b += V.dist(P[j], P[j + 1]); j++; }      // not on into the ramp: that is not the turn
  const da = angDiff(a < 30 ? t.hdg : hdgOf(V.sub(P[k], P[i])), hdgOf(V.sub(P[j], P[k]))); return Math.abs(da) < 20 || (da > 0) === (dir === 'R');
}
// "Hold short of Bravo", "cross two two right" to an arrival that is only just off and has no route yet: it is told how far to go, not the whole way in.
function partWay(t, k, x) {
  if (t.role !== 'arr' || t.link || !['rollout', 'exit', 'clear', ...(t.pendTaxi ? ['final'] : [])].includes(t.phase)) return false;
  if (t.phase !== 'clear' || t.pendTaxi) { t.pendTaxi = t.pendTaxi || { args: ['RAMP'], turns: null }; t.pendTaxi.args.push(k, x); if (t.phase !== 'final') t.onGnd = true; return true; }
  t.pendTaxi = { args: ['RAMP', k, x], turns: null }; pendGo(t); t.pendTaxi = null; return t.phase === 'taxi';
}
// "Four left, right Alpha, short of Juliet": as far as that and no farther, the rest of the way to come. Where the two taxiways do not meet (Juliet
// ends on Bravo, beside Alpha) it stops on its own one where the other comes abeam.
function partRoute(t, spec, on, h) {
  const H = [], N = []; G.nodes.forEach((q, n) => { if (!G.adj[n].length) return; if (nodeHasName(n, h)) H.push(n); if (nodeHasName(n, on)) N.push(n); });
  const both = N.filter(n => H.includes(n)); let best = null;
  const near = both.length ? both.map(n => ({ n, h: n })) : N.flatMap(n => { const x = H.reduce((a, b) => (V.dist(G.nodes[a], G.nodes[n]) < V.dist(G.nodes[b], G.nodes[n]) ? a : b), H[0]), d = x === undefined ? 1e9 : V.dist(G.nodes[x], G.nodes[n]); return d < 2500 ? [{ n, h: x, d }] : []; }).sort((a, b) => a.d - b.d).slice(0, 10);
  for (const c of near) { let a; try { a = buildTaxi(t, { kind: 'gate', gate: { push: -1 }, via: spec.via, holds: [], cross: spec.cross || [], toward: ['', ''], towardNode: c.n }); } catch (e) { continue; } if (!a || a.err || a.pts.length < 2) continue;
    const P = a.pts, q = G.nodes[c.h]; let m = 1e9, L = 0, at = 0;      // where along it the other one is closest
    for (let k = 1; k < P.length; k++) { const l = V.dist(P[k - 1], P[k]), s = Math.max(1, Math.ceil(l / 20)); for (let j = 1; j <= s; j++) { const d = V.dist(V.add(P[k - 1], V.mul(V.sub(P[k], P[k - 1]), j / s)), q); if ((a.names[k - 1] || '') === on && d < m - 0.5) { m = d; at = L + l * j / s; } } L += l; }
    if (m > 600) continue; if (!best || m < best.m - 30 || (m < best.m + 30 && at < best.at - 5)) best = { a, at, m }; }
  if (!best) return null; const stop = best.at - halfLen(t) - 130; if (stop < 60) return null;
  const { a } = best, pts = [a.pts[0]], names = [], kinds = []; let L = 0;
  for (let k = 1; k < a.pts.length; k++) { const l = V.dist(a.pts[k - 1], a.pts[k]), end = L + l >= stop; pts.push(end ? V.add(a.pts[k - 1], V.mul(V.sub(a.pts[k], a.pts[k - 1]), l ? (stop - L) / l : 0)) : a.pts[k]); names.push(a.names[k - 1]); kinds.push((a.kinds || [])[k - 1]); L += l; if (end) break; }
  return { ...a, pts, names, kinds, end: null, startPos: null, partial: h };
}
// A hold short that its usual way in never comes to: along the taxiway it was given as far as that one
function holdOnWay(t, spec, res) {
  // "Left Charlie, left Victor, hold short 31 right": it need not hear the rest to go that far. On along the last taxiway to the runway, and over it and in once it is cleared across.
  const hr = (spec.holds || []).find(x => findRwy(x)), lst = (spec.via || []).slice(-1)[0];
  if (hr && res.err && lst && lst[0] !== '@') { let best = null; const id = findRwy(hr).ids[0];
    for (const n of runwayNodes(id)) { if (!nodeHasName(n, lst)) continue; try { const a = buildTaxi(t, { kind: 'gate', gate: { push: -1 }, via: spec.via, holds: [], cross: spec.cross || [], toward: ['', ''], towardNode: n }); if (!a || a.err || a.pts.length < 2 || a.pts.slice(0, -4).some((q, k) => k > 3 && inPoly(q, findRwy(hr).poly) && V.dist(q, a.pts[a.pts.length - 1]) > 400)) continue; const P = a.pts, m = P.length, L = P.reduce((x, q, k) => (k ? x + V.dist(q, P[k - 1]) : 0), 0); if (best && L >= best.L) continue;
        const c = Object.assign(Object.create(Object.getPrototypeOf(t)), t, { pos: P[m - 1].slice(), hdg: hdgOf(V.sub(P[m - 1], P[m - 2])), phase: 'clear', exMid: true, path: null, node: undefined, saidTurns: null }), b = buildTaxi(c, { ...spec, via: [], holds: [], cross: [] }); if (b && !b.err) best = { L, a, b }; } catch (e) { } }
    if (best) { const { a, b } = best; return { ...a, pts: a.pts.concat(b.pts.slice(1)), names: a.names.slice(0, a.pts.length - 1).concat(b.names), kinds: (a.kinds || []).slice(0, a.pts.length - 1).concat(b.kinds || []), end: b.end, startPos: b.startPos }; } }
  const h = (spec.holds || []).find(x => !findRwy(x)); if (!h || (spec.kind !== 'rwy' && (res.err || !res.names))) return res;
  const meets = r => r.names.some((x, i) => x === h && i > 0) || r.pts.some((q, i) => { const n = i ? NODE_AT.get(q.join()) : undefined; return n !== undefined && nodeHasName(n, h); }); if (!res.err && meets(res)) return res;
  const last = (spec.via || []).slice(-1)[0]; if (!last || last === h || last[0] === '@') return res;
  if (spec.kind === 'rwy') return partRoute(t, spec, last, h) || res;
  // to where the two meet, and from there the way on to its ramp for when it is let go
  let a, b; try { a = buildTaxi(t, { ...spec, toward: [last, h] }); if (!a || a.err || a.pts.length < 2) return res; const P = a.pts, n = P.length;
    const c = Object.assign(Object.create(Object.getPrototypeOf(t)), t, { pos: P[n - 1].slice(), hdg: hdgOf(V.sub(P[n - 1], P[n - 2])), phase: 'clear', exMid: true, path: null, node: undefined, saidTurns: null }); b = buildTaxi(c, { ...spec, via: [], holds: [], cross: [] }); } catch (e) { return res; }
  if (!b || b.err) return res; return { ...a, pts: a.pts.concat(b.pts.slice(1)), names: a.names.slice(0, a.pts.length - 1).concat(b.names), kinds: (a.kinds || []).slice(0, a.pts.length - 1).concat(b.kinds || []), end: b.end };
}
function taxiReadback(t, spec, amend, route) {
  const say = x => phon(x);
  const parts = [];
  const names = (spec.via && spec.via.length) ? spec.via : (route && route.viaNames) || [], T = saidTurnsNow(t), turn = names.map(n => (T && turnTaken(t, route, n, T[n]) ? (T[n] === 'L' ? 'left' : 'right') + ' ' : ''));
  const via = names.map((n, k) => turn[k] + say(n)).join(', '), cap = x => x[0].toUpperCase() + x.slice(1);
  if (amend) parts.push(via ? `Continue ${via}` : 'Continue');
  else if (spec.kind === 'rwy') {      // "31L at Kilo via Bravo": the intersection is said once, not again at the end of the route
    const L = names.map((n, k) => [n, turn[k]]); if (spec.at && L.length && L[L.length - 1][0] === spec.at) L.pop(); const v = L.map(([n, d]) => d + say(n)).join(', ');
    parts.push(`${cap(rwSay(spec.rwy))}${spec.at ? ' at ' + say(spec.at) : ''}${v ? (L[0][1] ? ', ' : ' via ') + v : ''}`); }
  else { const to = t.tow ? (t.tow.to.hangar ? 'the hangar' : isHard(t.tow.to) ? hardSay(t.tow.to) : 'the gate') : t.noDestAt === S.t && via ? '' : t.saidDest || 'the ramp';      // only as much as it was told, and not which terminal: ground knows where it sent them
    parts.push(cap(`${via}${to ? (via ? ' ' : '') + 'to ' + to : ''}`)); }
  for (const c of spec.cross || []) parts.push(`cross ${rwSay(c)}`);
  for (const h of spec.holds || []) parts.push(findRwy(h) ? `hold short ${rwSay(h)}` : `short of ${say(h)}`);
  return `${parts.join(', ')}, ${t.cs}.`;
}

// ---------------------------------------------------------------- speaking to pilots (desktop app only)
// Hold the push to talk key and speak the instruction. The recording is turned into text on this computer (Parakeet, through
// sherpa-onnx), the text is matched to an aircraft on the scope and read as the same commands the keyboard takes.
const RN_WORDS = RN.toLowerCase().split(' '), DEP_WORDS = ((INFO.departure || {}).radio || 'departure').toLowerCase().split(' ');      // the tower's and the departure facility's names as spoken
const HEARD_LETTER = { alpha: 'A', alfa: 'A', bravo: 'B', charlie: 'C', delta: 'D', echo: 'E', foxtrot: 'F', fox: 'F', golf: 'G', hotel: 'H', india: 'I', juliet: 'J', kilo: 'K', lima: 'L', mike: 'M', november: 'N', oscar: 'O', papa: 'P', quebec: 'Q', romeo: 'R', sierra: 'S', tango: 'T', uniform: 'U', victor: 'V', whiskey: 'W', xray: 'X', yankee: 'Y', zulu: 'Z' };
const NUMW = { zero: '0', oh: '0', one: '1', two: '2', three: '3', tree: '3', four: '4', fower: '4', five: '5', fife: '5', six: '6', seven: '7', eight: '8', nine: '9', niner: '9',
  ten: '10', eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16', seventeen: '17', eighteen: '18', nineteen: '19' };
const HEARD_TENS = { twenty: 2, thirty: 3, forty: 4, fourty: 4, fifty: 5, sixty: 6, seventy: 7, eighty: 8, ninety: 9 };
const WORD_FIX = { vaya: 'via', vire: 'via', viya: 'via', fia: 'via', bya: 'via', vie: 'via', veer: 'via', holds: 'hold', holding: 'hold', crossed: 'cross', across: 'cross', crossing: 'cross',
  clear: 'cleared', clearer: 'cleared', cleard: 'cleared', clearance: 'cleared', clears: 'cleared', runaway: 'runway', runways: 'runway', runway: 'runway', rumway: 'runway', lined: 'line', lining: 'line', lines: 'line', round: 'around', shorts: 'short', shore: 'short', departing: 'departure', depart: 'departure', departures: 'departure', takeoffs: 'takeoff', approve: 'approved', proceed: 'continue', waits: 'wait', waiting: 'wait', taxing: 'taxi', taxiing: 'taxi', taxied: 'taxi', taxis: 'taxi', taxie: 'taxi', juliette: 'juliet', juliett: 'juliet',
  whisky: 'whiskey', lineup: 'line', pushback: 'push', tale: 'tail', weight: 'wait', weigh: 'wait', lend: 'land', reducing: 'reduce', reduced: 'reduce', slowed: 'slow', monitoring: 'monitor', landing: 'land', contacts: 'contact', centre: 'center', kebec: 'quebec', keelo: 'kilo', kelo: 'kilo', poppa: 'papa', seara: 'sierra' };
const SIDE = { left: 'L', right: 'R', center: 'C', l: 'L', r: 'R', c: 'C' };
// words of the phraseology that must never be taken for a spoken letter
const NOT_A_LETTER = new Set(['roger', 'wilco', 'copy', 'altimeter', 'information', 'atis', 'current', 'radar', 'standby', 'callsign', 'type', 'advise', 'expect', 'factor', 'calm', 'gusting', 'hold', 'short', 'cross', 'taxi', 'runway', 'cleared', 'takeoff', 'land', 'line', 'wait', 'contact', 'monitor', 'continue', 'tower', 'ground', 'departure', 'ramp', 'gate', 'terminal', 'position', 'around', 'follow', 'give', 'behind', 'left', 'right', 'center', 'heavy', 'super', 'approved', 'push', 'tail', 'then', 'turn', 'onto', 'point', 'wind', 'number', 'traffic', 'caution', 'wake', 'turbulence', 'please', 'thanks', 'thank', 'morning', 'evening', 'afternoon', 'good', 'roger', 'kennedy', 'expect', 'stop', 'start', 'hello', 'final', 'parking', 'full', 'length', 'intersection', 'without', 'delay', 'immediate', 'fly', 'heading', 'climb', 'maintain']);
// numbers recognition writes as other words, read as numbers only next to a runway or another number
const NUM_SOUNDALIKE = { for: 'four', fore: 'four', to: 'two', too: 'two', tu: 'two', won: 'one', wan: 'one', ate: 'eight', free: 'three', tree: 'three', sex: 'six', nein: 'nine', oh: 'zero' };
const DIRW = { north: 'N', northeast: 'NE', east: 'E', southeast: 'SE', south: 'S', southwest: 'SW', west: 'W', northwest: 'NW' };
const TWY_NAMES = new Set(G.edges.map(e => e.name).filter(Boolean));
function lev(a, b) { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; }
// How a word sounds, roughly: letters that sound alike become one, vowels after the first go, doubles collapse.
// Speech recognition gets the sound right far more often than the spelling ("julia" for Juliet, "keelo" for Kilo),
// so words are compared by this as well as by their letters, the way vice compares by phonemes.
function soundKey(w) {
  let k = w.toLowerCase().replace(/[^a-z]/g, '').replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/qu/g, 'kw').replace(/x/g, 'ks').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/q/g, 'k')
    .replace(/z/g, 's').replace(/v/g, 'f').replace(/d/g, 't').replace(/b/g, 'p').replace(/g(?=[eiy])/g, 'j').replace(/g/g, 'k').replace(/gh/g, '').replace(/wh/g, 'w').replace(/y$/g, 'i').replace(/ie$/g, 'i').replace(/ey$/g, 'i');
  k = k[0] + k.slice(1).replace(/[aeiouyhw]/g, '');
  return k.replace(/(.)\1+/g, '$1');
}
function soundsLike(a, b) {   // 0 to 1
  if (!a || !b) return 0; const x = soundKey(a), y = soundKey(b); if (!x || !y) return 0;
  const first = a[0] === b[0] || x[0] === y[0] ? 1 : 0.8;
  return first * (1 - lev(x, y) / Math.max(x.length, y.length)) * (Math.min(a.length, b.length) / Math.max(a.length, b.length) > 0.5 ? 1 : 0.7);
}
const LETTER_SLIPS = { julia: 'J', julie: 'J', julian: 'J', juliette: 'J', joliet: 'J', jules: 'J', brava: 'B', bravos: 'B', alpha: 'A', alfa: 'A', alfie: 'A', charley: 'C', charly: 'C', eko: 'E', ecco: 'E', gulf: 'G', golfe: 'G', hotels: 'H',
  indy: 'I', keelo: 'K', kilow: 'K', kilos: 'K', leema: 'L', lema: 'L', mic: 'M', mikes: 'M', novembre: 'N', oskar: 'O', poppa: 'P', papas: 'P', kebec: 'Q', cubec: 'Q', quebeck: 'Q', romio: 'R', siera: 'S', ciara: 'S', sierras: 'S',
  tangle: 'T', uniforms: 'U', vector: 'V', viktor: 'V', whisky: 'W', whiskeys: 'W', xray: 'X', yankees: 'Y', yanky: 'Y', zooloo: 'Z', zulus: 'Z' };
// a spoken letter, allowing for the slips recognition makes: by its letters or by its sound
function heardLetter(w) {
  if (HEARD_LETTER[w]) return HEARD_LETTER[w];
  if (LETTER_SLIPS[w]) return LETTER_SLIPS[w];
  if (w.length === 1 && /[a-z]/.test(w)) return w.toUpperCase();
  if (w.length < 4 || NOT_A_LETTER.has(w)) return null;
  let best = null, bs = 0, second = 0;
  for (const k in HEARD_LETTER) { if (k.length < 4) continue; const sc = Math.max(1 - lev(w, k) / Math.max(w.length, k.length), soundsLike(w, k)); if (sc > bs) { second = bs; bs = sc; best = k; } else if (sc > second) second = sc; }
  return bs >= 0.66 && bs - second >= 0.08 ? HEARD_LETTER[best] : null;
}
// words to tokens: numbers gathered into digit strings, runway numbers joined to their side
const NUM_W = 'one|two|three|four|five|six|seven|eight|nine|niner|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen', TEN_W = 'twenty|thirty|forty|fourty|fifty|sixty|seventy|eighty|ninety';
const OVERTAKE = new RegExp(`(?:with )?(?:an? )?(?:\\b\\d{1,2}|\\b(?:${TEN_W})(?: (?:one|two|three|four|five|six|seven|eight|nine|niner))?|\\b(?:${NUM_W})) ?-?knots? (?:of )?(overtake|overtaking|closure|compression|faster)\\b`, 'gi');
const EDCT_SAID = /\b(?:e\.? ?d\.? ?c\.? ?t\b\.?|edict\b|(?:expected? )?departure clearance time|clock time|clock (?=i show|is\b)|wheels[- ]?up(?: time)?|release time)/gi, HDG_RUN = new RegExp(`\\b(heading,? (?:\\d{3}|\\d[ -]\\d[ -]\\d|(?:(?:zero|oh|${NUM_W})[ -]){2}(?:zero|oh|${NUM_W})))\\b[ ,.]+(?=\\d|(?:${NUM_W})\\b)`, 'gi');
// Turns of phrase from Kennedy's own frequencies, put the way the rest of this reads them: "monitor on the other side 119.1", "you have a 2301 release time",
// "it's going to be a moment for your sequence", "hold short, you're waiting for a wake restriction"
const D1 = `(?:zero|oh|${NUM_W}|\\d)`, KENNEDY_SAYS = [[/\bcan(?:air|er|ar|are|or)s(?:i|y|ie|ee|ey|ea)\b/gi, 'Canarsie'], [/(\btaxi via )(?:bra|bar)\b/gi, '$1Bravo'], [/\bken+(?:ed|eddie|edie|edi|ady|ity)\b(?= (?:tower|ground|departure))/gi, 'Kennedy'], [/(\d)er\b/g, '$1'], [/\b(?:wave|weight|weak|way|waked|wait) turbulence\b/gi, 'wake turbulence'], [/\bsay (?:gay|gates?|gait)\b/gi, 'say gate'], [/\bdouble (?:whistle|whisky|whisper)\b/gi, 'double whiskey'], [/\btax(?:i|ied|y|iing|on|ing) (?:by|buy|bye|buyer)(?: a)?(?= [a-z])/gi, 'taxi via'], [/\bcancel+(?:ed|ing|s)? (?:your )?(?:take ?-?off|departure|landing)(?: clear(?:ance|ed)?)?/gi, m => (/land/i.test(m) ? 'cancel landing clearance' : 'cancel takeoff clearance')], [/\b(switch|change|expect|maintain|continue|contact|monitor|cancel|say)(?:e?d|s|ing)\b(?! (?:in|instructions?)\b)/gi, (m, w) => (/^chang$/i.test(w) ? 'change' : w)], [/\bchanging\b/gi, 'change'], [/\b(say|save) ?gate\b|\bsaygate\b/gi, 'say gate'], [/\b(monitor|contact)((?: tower| ground)?)(?: them| him)? on the other side(?: of the runway)?,?/gi, '$1$2'], [new RegExp(`\\b(\\d{4}|${D1}(?:[ -]${D1}){3}) ?(?:z|zulu)? (?:release|wheels[- ]?up)(?: time)?\\b(?!,? ?(?:(?:time|is|at|of|now) )*(?:\\d|${D1}\\b))`, 'gi'), 'edct $1 '],
  [/\b(?:(?:it'?s|it is|that'?s|it'?ll|it will|there'?ll|gonna|going to|going|to) )*be (?:just )?(?:a|another|a few|a couple(?: of)?) (?:more )?(?:moment|minute|second|while|bit|little (?:bit|while))s?\b[^,.]*/gi, ' expect a delay '], [/\bhold short,? (?:(?:you'?re|you are|we'?re|it'?s) )?(?:waiting )?(?:on |for )(?:a |the |your )?wake(?: turbulence)?(?: restriction| separation)?/gi, 'hold for wake turbulence'],
  [/(\d{3,4}[A-Za-z]{0,2}),\s*(?=(?:0?[1-9]|[12]\d|3[0-6]) ?(?:left|right|center|[LRC])\b)/gi, '$1 then ']];      // "Delta 123, 4 left": the comma ends the flight number
// "BAW11J", "Speedbird 11J" or just "11J" for an aircraft that is here: the letters after a flight number are said, never read as a taxiway
const SUF = /^([A-Z]{3})(\d+)([A-Z]{1,2})$/;
function sufWords(text) {
  for (const t of S.targets) { const m = t.phase !== 'gone' && SUF.exec(t.cs || ''); if (!m) continue; const say = m[3].split('').map(c => PHON[c].toLowerCase()).join(' '), tail = '0* ?' + String(+m[2]).split('').join(' ?') + ' ?' + m[3] + '\\b';
    text = text.replace(new RegExp('\\b' + m[1] + ' ?' + tail, 'gi'), `${m[1]} ${m[2]} ${say}`); if (!RWYEND[m[2] + m[3]]) text = text.replace(new RegExp('^(\\s*(?:(?!runway|gate)[a-z]+[ ,]+){0,3})' + tail, 'i'), `$1${m[2]} ${say}`); }
  return text;
}
// how many of the words from k on are the letters its callsign ends in
function sufTaken(t, toks, k) { const m = SUF.exec(t.cs || ''); if (!m) return 0; for (let i = 0; i < m[3].length; i++) { const x = toks[k + i]; if (!x || x.w === undefined || heardLetter(x.w) !== m[3][i]) return 0; } return m[3].length; }
function spokenTokens(text) { text = sufWords(text); for (const [a, b] of KENNEDY_SAYS) text = text.replace(a, b); text = unTug(text).replace(EDCT_SAID, ' edct ').replace(HDG_RUN, '$1 then ').replace(OVERTAKE, ' overtake').replace(/\b(giveaway|give away|give weigh|yield)( to)?\b/gi, 'give way to');
  // a taxiway written with its number, "A4", "A 4" or "a4": the letter is a letter there, never the word "a"
  text = text.replace(/\b([A-Za-z])([- ]?)(\d{1,2})\b(?!\s*(?:-|mile|o'?clock))/g, (all, l, gap, n) => (TWY_NAMES.has(l.toUpperCase() + +n) && (l < 'a' || !gap) ? ' ' + Object.keys(HEARD_LETTER).find(k => HEARD_LETTER[k] === l.toUpperCase()) + ' ' + n : all));
  // "alpha for," and "alpha fore": alpha four
  text = text.replace(/\b([A-Za-z]+) (?:fore\b|for(?=,))/g, (all, l) => (TWY_NAMES.has(HEARD_LETTER[l.toLowerCase()] + '4') ? l + ' 4' : all));
  const raw = text.toLowerCase().replace(/(\d)[-,.](?=\d)/g, '$1').replace(/x[- ]ray/g, 'xray').replace(/take[- ]off/g, 'takeoff').replace(/push[- ]back/g, 'push').replace(/line[- ]up/g, 'line').replace(/back[- ]?tax(i|ying|iing|y)\b/g, 'back taxi').replace(/fox[- ]trot/g, 'foxtrot')
    .replace(/jet blue/g, 'jetblue').replace(/[^a-z0-9 ]+/g, ' ').replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z]{2,})/g, '$1 $2').split(/\s+/).filter(Boolean).map(w => WORD_FIX[w] || w);
  { const isNum = w => w !== undefined && (/^\d+$/.test(w) || NUMW[w] !== undefined || HEARD_TENS[w] !== undefined);
    for (let i = 0; i < raw.length; i++) { const to = NUM_SOUNDALIKE[raw[i]]; if (!to || NUMW[raw[i]]) continue;
      const prevRwy = raw[i - 1] === 'runway' || (raw[i - 2] === 'runway' && (isNum(raw[i - 1]) || NUM_SOUNDALIKE[raw[i - 1]])), nextSide = SIDE[raw[i + 1]] !== undefined && raw[i + 1].length > 1;
      if ((prevRwy && (nextSide || isNum(raw[i + 1]) || NUM_SOUNDALIKE[raw[i + 1]])) || (isNum(raw[i - 1]) && nextSide && raw[i - 2] !== 'taxi')) raw[i] = to;
      else if (i >= 3 && raw[i] !== 'to' && HEARD_LETTER[raw[i - 1]] && TWY_NAMES.has(HEARD_LETTER[raw[i - 1]] + NUMW[to]) && !['the', 'a', 'your', 'runway', 'ramp', 'gate', 'terminal', 'parking', 'traffic', 'departure', 'spacing', 'now', 'an', 'sequence', 'separation'].includes(raw[i + 1])) raw[i] = to; } }      // "alpha for, bravo": alpha four
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const w = raw[i]; let m;
    if ((m = /^(\d{1,2})([lrc])$/.exec(w)) && RWYEND[m[1] + m[2].toUpperCase()]) { out.push({ r: m[1] + m[2].toUpperCase() }); continue; }
    let d = null;
    if (/^\d+$/.test(w)) d = w; else if (NUMW[w]) d = NUMW[w];
    else if (HEARD_TENS[w]) { const nx = raw[i + 1], u = nx && NUMW[nx] && NUMW[nx].length === 1 && nx !== 'zero' && nx !== 'oh' ? NUMW[nx] : null; d = HEARD_TENS[w] + (u || '0'); if (u) i++; }
    else if (w === 'hundred' && out.length && out[out.length - 1].n) d = '00';
    else if (w === 'thousand' && out.length && out[out.length - 1].n) d = '000';
    if (d !== null) {
      const last = out[out.length - 1];
      if (last && last.n !== undefined && !last.done) { last.n = w === 'thousand' ? last.n + '000' : (last.n.endsWith('000') && d.length <= 3 && w !== 'hundred' ? last.n.slice(0, -d.length) + d : last.n + d); }
      else out.push({ n: d });
      continue;
    }
    if (w === 'point' || w === 'decimal') { const last = out[out.length - 1]; if (last && last.n !== undefined) last.done = true; out.push({ w: 'point' }); continue; }
    const last = out[out.length - 1];
    // "alpha four, right on bravo" is taxiway A4 and a right turn, not runway 4R
    const stub = out.length > 1 && last.n !== undefined && out[out.length - 2].w && TWY_NAMES.has(heardLetter(out[out.length - 2].w) + String(+last.n)) && raw[i + 1] && (['on', 'onto', 'at', 'turn'].includes(raw[i + 1]) || HEARD_LETTER[raw[i + 1]]);
    if (!stub && SIDE[w] && last && last.n !== undefined && RWYEND[String(+last.n) + SIDE[w]]) { out[out.length - 1] = { r: String(+last.n) + SIDE[w] }; continue; }
    out.push({ w });
  }
  out.text = text;
  return out;
}
// ---- by sound. Where the words as written are not enough, they are compared with what could have been said by how the two sound, the idea vice's reader is built on.
// A word becomes a string of rough speech sounds: capitals are consonants, i and o the vowels made at the front and at the back.
const SOUND_RULES = [[/^kn/, 'N'], [/^wr/, 'R'], [/^x/, 'S'], [/tion|sion|cian/, 'SoN'], [/tch|ch/, 'C'], [/sh/, 'X'], [/th/, 'H'], [/ph/, 'F'], [/igh|eigh/, 'i'], [/gh/, ''], [/ck|cc|q(?!u)/, 'K'], [/qu/, 'KW'], [/x/, 'KS'], [/wh/, 'W'], [/dge?(?=[iey])|j/, 'J'], [/g(?=[iey])/, 'J'], [/c(?=[iey])/, 'S'], [/c|k/, 'K'],
  [/ow|ou|oo|au|aw|oa|u|o|a/, 'o'], [/ee|ea|ai|ay|ey|ei|ie|i|y(?!$)|y$/, 'i'], [/e$/, ''], [/e/, 'i'], [/ng/, 'N'], [/([bdfglmnprstvwz])\1?/, m => m[0].toUpperCase()], [/h/, 'h'], [/./, '']], SOUND_MEMO = new Map();
function soundsOf(text) {
  let o = SOUND_MEMO.get(text); if (o !== undefined) return o; o = '';
  for (const w of text.toLowerCase().replace(/[^a-z ]/g, '').split(' ')) for (let i = 0; i < w.length;) { let hit = null; for (const [re, to] of SOUND_RULES) { if (re.source[0] === '^' && i) continue; const m = new RegExp('^(?:' + re.source.replace(/^\^/, '') + ')').exec(w.slice(i)); if (m) { hit = [m[0].length, typeof to === 'function' ? to(m[0]) : to]; break; } } o += hit[1]; i += hit[0]; }
  o = o.replace(/(.)\1+/g, '$1'); if (SOUND_MEMO.size > 6000) SOUND_MEMO.clear(); SOUND_MEMO.set(text, o); return o;
}
const SOUND_W = c => (c === 'i' || c === 'o' ? 0.45 : c === 'h' ? 0.35 : 1), SOUND_NEAR = {};      // pairs that are heard for each other, and what it costs to take one for the other
for (const [k, v] of [['BP', 0.3], ['DT', 0.3], ['GK', 0.3], ['VF', 0.3], ['ZS', 0.15], ['JC', 0.3], ['CX', 0.35], ['JX', 0.5], ['SX', 0.45], ['SH', 0.45], ['FH', 0.4], ['TH', 0.5], ['DH', 0.4], ['MN', 0.35], ['LR', 0.5], ['WR', 0.55], ['VB', 0.45], ['WV', 0.45], ['WL', 0.55], ['TC', 0.45], ['TK', 0.6], ['PT', 0.6], ['PK', 0.6], ['ZJ', 0.55], ['io', 0.2]]) SOUND_NEAR[k] = SOUND_NEAR[k[1] + k[0]] = v;
function soundAlike(a, b) {      // 0 to 1
  const x = soundsOf(a), y = soundsOf(b); if (!x || !y) return 0; if (x === y) return 1; const sum = z => [...z].reduce((n, c) => n + SOUND_W(c), 0), wx = sum(x), wy = sum(y); if (Math.min(wx, wy) < 0.4 * Math.max(wx, wy)) return 0;
  let p = [0]; for (const c of y) p.push(p[p.length - 1] + SOUND_W(c));
  for (const c of x) { const q = [p[0] + SOUND_W(c)]; for (let j = 1; j <= y.length; j++) { const e = y[j - 1]; q.push(Math.min(p[j] + SOUND_W(c), q[j - 1] + SOUND_W(e), p[j - 1] + (c === e ? 0 : SOUND_NEAR[c + e] || Math.max(SOUND_W(c), SOUND_W(e)) * 1.2))); } p = q; }
  return Math.max(0, 1 - p[y.length] / Math.max(wx, wy));
}
// How well a flight number as heard fits an aircraft's: 1 the same; less when only its end was said, when a digit was lost, doubled, changed or out of place, or when a
// "fifteen" may have been a fifty. `only`: no other aircraft here has that airline's name, so a resemblance will do
const commonRun = (a, b) => { let p = Array(b.length + 1).fill(0); for (const c of a) { const q = [0]; for (let j = 1; j <= b.length; j++) q.push(c === b[j - 1] ? p[j - 1] + 1 : Math.max(p[j], q[j - 1])); p = q; } return p[b.length]; };
function numberFits(D, num, only) {
  if (D === num) return 1; if (num.endsWith(D)) return D.length < 2 ? 0.55 : 0.85; if (D.endsWith(num) && 2 * num.length >= D.length) return 0.9 * num.length / D.length;
  const long = Math.max(D.length, num.length), near = 1 - lev(D, num) / (long + 1), q = only ? Math.max(near, commonRun(D, num) / long) : near;
  const teen = [D.replace(/1([3-9])/, '$10'), D.replace(/([3-9])0/, '1$1')].some(x => x !== D && x === num) ? 0.8 : 0; return Math.max(teen, q >= 0.6 ? q * 0.95 : 0);
}
const NUM_SOUNDS = [...Object.keys(NUMW), ...Object.keys(HEARD_TENS)].filter(w => w.length > 2 && !['tree', 'fife', 'fower', 'fourty'].includes(w));
function callsignBySound(text) {      // { t, k, toks } or null
  const words = text.trim().split(/\s+/); for (let i = 0; i < Math.min(7, words.length); i++) { const w = words[i].toLowerCase().replace(/[^a-z]/g, ''); if (w.length < 2 || NUMW[w] || HEARD_TENS[w] || NOT_A_LETTER.has(w)) continue;      // "fity", "releven", "si"
    const near = [i - 1, i + 1].some(j => { const v = (words[j] || '').toLowerCase().replace(/[^a-z0-9]/g, ''); return /^\d+$/.test(v) || NUMW[v] || HEARD_TENS[v]; }); if (!near || i === 0) continue;
    if (['ah', 'uh', 'um', 'er'].includes(w)) { words[i] = ''; continue; } if (HEARD_LETTER[w] || WORD_FIX[w] || /^(the|you|your|and|for|to|turn|miles?|at|on|of|via|is|in|a)$/.test(w)) continue;
    let b = 0, bw = ''; for (const n of NUM_SOUNDS) { const q = n.startsWith(w) && w.length < 4 ? 0.8 : soundAlike(w, n); if (q > b) { b = q; bw = n; } } if (b >= 0.76) words[i] = bw; }
  const toks = spokenTokens(words.filter(Boolean).join(' ')), A = S.targets.filter(t => t.cs && t.tagged && t.phase !== 'gone').map(t => { const m = /^([A-Z]{2,3})(\d+)[A-Z]{0,2}$/.exec(t.cs); return { t, num: m ? m[2] : t.cs.replace(/\D/g, ''), name: ((m && CALLSIGN_SAY[m[1]]) || (m ? m[1] : isUnit(t) ? t.cs.replace(/\d+/, '') : t.cs)).toLowerCase() }; }), R = [];
  const plain = i => toks[i] && toks[i].w !== undefined, isKey = w => NOT_A_LETTER.has(w) && !['kennedy', 'ground', 'tower', 'heavy', 'super'].includes(w);
  for (const a of A) {
    const only = !A.some(o => o !== a && o.name === a.name), first = a.name.split(' ')[0];
    for (let s = 0; s <= 3 && s < toks.length; s++) {
      if (s && (toks[s - 1].n !== undefined || toks[s - 1].r)) break; const odd = s && isKey(toks[s - 1].w); if (odd && !(toks[s].n === a.num && a.num.length >= 2 && s <= 2 && ['radar', 'cleared', 'wind', 'number'].includes(toks[s - 1].w) && toks[s + 1])) break;      // "Breck Radar 4359", "clear 74": the airline's name, badly heard
      if (toks[s].n !== undefined) { const D = toks[s].n, lead = toks.slice(0, s).map(x => x.w).join(' '); if (s && A.some(o => o.name !== a.name && soundAlike(lead, o.name) >= 0.8)) break;      // another airline was named
        let q = D.length < 2 ? 0 : D === a.num ? 1 : a.num.endsWith(D) && !A.some(o => o !== a && o.num.endsWith(D)) ? 0.7 : D.length >= 3 && a.num.length >= 3 ? numberFits(D, a.num, false) : 0; if (q < 0.7) q = 0;      // the number alone
        if (q) R.push({ t: a.t, k: s + 1, score: 2 * q - 0.2 * s, ns: q, nm: 0.3 }); continue; }
      for (let n = 1; n <= 3 && plain(s + n - 1); n++) {
        if (isKey(toks[s + n - 1].w)) break; const said = toks.slice(s, s + n).map(x => x.w).join(' '); let nm = Math.max(soundAlike(said, a.name), first !== a.name && first.length > 3 ? 0.9 * soundAlike(said, first) : 0); if (!s && n === 1 && said.length > 3 && a.name.replace(/ /g, '').endsWith(said)) nm = Math.max(nm, 0.75);      // the start of it cut off: "blue" for JetBlue
        if (nm < 0.55) continue; let j = s + n, gap = 0; if (plain(j) && !isKey(toks[j].w) && toks[j + 1] && toks[j + 1].n !== undefined) { j++; gap = 1; }
        if (toks[j] && toks[j].n !== undefined) { const q = numberFits(toks[j].n, a.num, only && nm > 0.7); if (q >= 0.55) R.push({ t: a.t, k: j + 1, score: 2 * q + nm - 0.2 * s - 0.25 * gap, ns: q, nm }); }
        else if (nm >= 0.8 && only && !(toks[j] && toks[j].r)) R.push({ t: a.t, k: s + n, score: 1.1 + nm - 0.2 * s, ns: 0, nm });
      }
    }
  }
  R.sort((x, y) => y.score - x.score); const b = R[0], c = b && R.find(r => r.t !== b.t); if (!b || b.score < 1.35 || (c && b.score - c.score < 0.12)) return null;
  let k = b.k; while (plain(k) && ['heavy', 'super', 'kennedy'].includes(toks[k].w)) k++; return { t: b.t, k, ns: b.ns, fit: b.nm, toks };
}
// The instruction, where it came to nothing as written: the turns of phrase it could have been, put in place of the words that sound like them. The ones that put
// an aircraft on a runway have to sound closer. Whatever comes of it is read back, as always.
const PHRASES = [...'cleared for takeoff|line up and wait|cleared to land|cross runway|cancel takeoff clearance'.split('|').map(x => [x, 0.76]), ...('push back approved|contact ground|contact tower|contact departure|monitor tower|monitor ground|switch to departure|change to runway|taxi to runway|taxi via|taxi to the ramp|hold short of runway|hold short of|hold position|continue holding|continue taxi|go around|' +
  'say parking|say gate|where are you parked|where are you parking|say aircraft type|maintain visual separation|read back hold instructions|caution wake turbulence|hold for wake turbulence|traffic no factor|traffic no longer a factor|without delay|give way to|expect runway|over to tower|are you with me|read back|radio check|say again|stand by|runway').split('|').map(x => [x, 0.72])];
const PHRASE_WORDS = new Set(PHRASES.flatMap(p => p[0].split(' ')));
function phrasesBySound(words) {
  const W = words.map(w => w.toLowerCase().replace(/[^a-z0-9]/g, '')), num = w => /\d/.test(w) || NUMW[w] || HEARD_TENS[w], hits = [];
  for (const [ph, need] of PHRASES) { const n = ph.split(' ').length; for (let i = 0; i < W.length; i++) for (let k = Math.max(1, n - 1); k <= n + 1 && i + k <= W.length; k++) { const part = W.slice(i, i + k); if (part.some(num) || part.join(' ') === ph) continue;
    const odd = part.some(w => !PHRASE_WORDS.has(w) && !NOT_A_LETTER.has(w)), q = soundAlike(part.join(' '), ph); if (n === 1 && (!odd || part[0].length < 4 || HEARD_LETTER[part[0]])) continue; if (q >= (odd ? need : Math.max(need, 0.86))) hits.push({ i, k, ph, v: q * soundsOf(ph).length, q }); } }
  if (!hits.length) return null; hits.sort((a, b) => b.v - a.v); const used = new Set(), take = []; for (const h of hits) { let free = true; for (let j = h.i; j < h.i + h.k; j++) if (used.has(j)) free = false; if (!free) continue; for (let j = h.i; j < h.i + h.k; j++) used.add(j); take.push(h); }
  const out = []; for (let i = 0; i < words.length;) { const h = take.find(x => x.i === i); if (h) { out.push(h.ph); i += h.k; } else out.push(words[i++]); } return out.join(' ');
}
// which aircraft on the scope a spoken callsign means: the flight number first, the airline name to settle it
function spokenCallsign(toks) {
  const KEYW = new Set(['taxi', 'via', 'runway', 'cleared', 'hold', 'cross', 'contact', 'monitor', 'continue', 'push', 'go', 'line', 'follow', 'give', 'stop', 'roger', 'wilco', 'altimeter', 'wind', 'information', 'atis', 'expect', 'traffic', 'standby', 'say', 'radar', 'thanks', 'thank', 'good', 'have', 'caution', 'number', 'advise', 'are', 'welcome']);
  const kw = toks.findIndex(x => x.r || (x.w !== undefined && KEYW.has(x.w)));
  // a tail number: "november one two three alpha bravo", or its last three as pilots shorten it
  { const lead = toks.slice(0, kw < 0 ? toks.length : kw); let str = '', used = 0;
    for (const x of lead) { const l = x.n !== undefined ? x.n : x.w !== undefined ? heardLetter(x.w) : null; if (l === null || (x.w !== undefined && ['heavy', 'super', 'kennedy', 'ground', 'tower'].includes(x.w))) break; str += l; used++; }
    if (str.length >= 3 && /[A-Z]/.test(str) && /\d/.test(str)) {
      const hits = S.targets.filter(t => t.cs && t.tagged && t.phase !== 'gone' && /^N\d/.test(t.cs) && (t.cs === str || t.cs === 'N' + str || (str.length >= 3 && t.cs.endsWith(str.replace(/^N/, '')))));
      if (hits.length === 1) return { t: hits[0], k: used };
    } }
  let ni = toks.findIndex(x => x.n !== undefined); if (ni > 5 || (kw >= 0 && ni > kw)) ni = -1;
  const name = toks.slice(0, ni < 0 ? Math.min(2, kw < 0 ? toks.length : kw) : ni).filter(x => x.w && !['kennedy', 'ground', 'tower', 'and'].includes(x.w)).map(x => x.w).join('');
  const D = ni < 0 ? '' : toks[ni].n, scored = [];
  for (const t of S.targets) {
    if (!t.cs || !t.tagged || t.phase === 'gone') continue;
    const m = /^([A-Z]{2,3})(\d+)[A-Z]{0,2}$/.exec(t.cs), num = m ? m[2] : t.cs.replace(/\D/g, ''), tele = ((m && CALLSIGN_SAY[m[1]]) || (m ? m[1] : t.cs)).toLowerCase().replace(/[^a-z]/g, '');
    // vice's model writes numbers in words, so the flight number can run straight into the next one ("twenty three ninety nine three
    // thousand"): the number heard begins with this aircraft's
    const runOn = !!D && num.length >= 2 && D.length > num.length && D.startsWith(num);
    const ns = !D ? 0 : num === D || (+num === +D && +D > 0) ? 1 : runOn ? 0.8 : (D.length >= 2 && (num.endsWith(D) || (D.endsWith(num) && 2 * num.length >= D.length))) ? 0.6 : (num.length >= 3 && lev(num, D) <= 1) ? 0.5 : 0;
    const nm = name ? Math.max(1 - lev(name, tele) / Math.max(name.length, tele.length), soundsLike(name, tele)) : 0.3;
    if (ns > 0 || nm > 0.8) scored.push({ t, score: ns * 2 + nm + (ns > 0 && sufTaken(t, toks, ni + 1) ? 0.3 : 0) - (MP.on && !covers(MP.ctl || 'host', posOf(t)) ? 0.4 : 0), ns, nm, rest: runOn && ns === 0.8 ? D.slice(num.length) : '' });
  }
  const named = scored.filter(x => name && x.nm > 0.8); if (named.length) for (let i = scored.length - 1; i >= 0; i--) if (scored[i].nm < 0.5 && scored[i].ns < 1) scored.splice(i, 1);      // "American 349" with American 394 here is not JetBlue 49
  scored.sort((x, y) => y.score - x.score);
  const b = scored[0], c = scored[1];
  if (!b || b.score < 1.3 && !(b.nm > 0.8 && (!c || c.nm < 0.8)) || (c && b.score - c.score < 0.2)) return null;
  const freqNext = j => toks[j] && (toks[j].w === 'point' || (toks[j].n !== undefined && toks[j + 1] && toks[j + 1].w === 'point'));   // "ground point niner" is an instruction, not who is speaking
  if (b.rest && b.nm > 0.5) { const sd = toks[ni + 1] && SIDE[toks[ni + 1].w], r = sd && String(+b.rest) + sd; if (r && RWYEND[r]) toks.splice(ni, 2, { r }); else toks[ni] = { n: b.rest }; return { t: b.t, k: ni }; }   // the rest of that number belongs to the instruction
  let k = ni < 0 ? 1 : ni + 1; if (ni >= 0) k += sufTaken(b.t, toks, k); while (toks[k] && toks[k].w && ['heavy', 'super', 'kennedy', 'ground', 'tower'].includes(toks[k].w) && !(['ground', 'tower'].includes(toks[k].w) && freqNext(k + 1))) k++;
  return { t: b.t, k, ns: b.ns, fit: b.nm };
}
// Where no reading makes a route the first one stands, with two-letter names kept whole: "Kilo Echo" is KE. Only where its taxiways do not meet and those of another
// reading all do is it that one: "Juliet, Bravo, Alpha 4" is not JB and A4
const twyLikely = reads => { const at = (n, a) => G.adj[n].some(i => G.edges[i].name === a), meet = (a, b) => G.nodes.some((q, n) => at(n, a) && at(n, b));
  // (a numbered stub, A10, is on the way where its own taxiway is met)
  const joins = (r, far) => r.every(x => TWY_NAMES.has(x)) && r.every((x, i) => !i || meet(r[i - 1], x) || (far && /\d$/.test(x) && meet(r[i - 1], x.replace(/\d+$/, '')))); return reads.length < 2 || joins(reads[0]) ? reads[0] : reads.slice(1).find(r => joins(r, true)) || reads[0]; };
// every way a run of spoken letters and digits can be read as taxiway names, longest names first
function twyReadings(L) {
  const out = [];
  const go = (i, acc) => { if (out.length >= 8) return; if (i >= L.length) { out.push(acc); return; }
    if (i + 1 < L.length && TWY_NAMES.has(L[i] + L[i + 1])) go(i + 2, acc.concat(L[i] + L[i + 1]));
    go(i + 1, acc.concat(L[i])); };
  go(0, []); return out;
}
// A spoken traffic call, read the way vice reads one (speech/stt/traffic.go): "traffic, ten o'clock, five miles, southeastbound,
// heavy Boeing triple seven, four thousand". The clock position and the distance come first; the rest describes the traffic and
// somewhere in it is the altitude. The number of an aircraft type is not an altitude. Returns the command, or null.
const TFN = { zero: '0', oh: '0', one: '1', two: '2', three: '3', tree: '3', four: '4', five: '5', fife: '5', six: '6', seven: '7', eight: '8', nine: '9', niner: '9', ten: '10', eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16', seventeen: '17', eighteen: '18', nineteen: '19' };
const TFT = { twenty: 2, thirty: 3, forty: 4, fourty: 4, fifty: 5, sixty: 6, seventy: 7, eighty: 8, ninety: 9 };
const TF_TYPES = new Set('737 738 739 757 747 767 777 787 319 320 321 330 340 350 380 788 789 748 359 200 400 500 700 900 145 170 175 190 195 152 172 182 206 208 210 310 414 421'.split(' '));
const TF_FOLLOW = new Set(['feet', 'foot', 'above', 'below', 'thousand', 'hundred']);
function tfNum(ws, p) {   // a number said as a figure or in words; { d: its digits, end }
  if (/^\d+$/.test(ws[p] || '')) return { d: ws[p], end: p + 1 };
  let d = '', i = p;
  while (i < ws.length && d.length < 5) {
    const w = ws[i];
    if (w === 'triple' && TFN[ws[i + 1]] && TFN[ws[i + 1]].length === 1) { d += TFN[ws[i + 1]].repeat(3); i += 2; continue; }
    if (TFN[w] !== undefined) { d += TFN[w]; i++; continue; }
    if (TFT[w] !== undefined) { const u = TFN[ws[i + 1]]; if (u && u.length === 1 && u !== '0') { d += TFT[w] + u; i += 2; } else { d += TFT[w] + '0'; i++; } continue; }
    break;
  }
  return d ? { d, end: i } : null;
}
function spokenTraffic(text) {
  const ws = text.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').replace(/o['’ ]?clock/g, ' oclock ').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
  const t0 = ws.indexOf('traffic'); if (t0 < 0) return null;
  // vice's model writes every number in words, so a type and the altitude after it run together ("boeing seven three seven one
  // thousand five hundred"). After a word that announces a type, three digit words that make one are taken as the type.
  { const one = w => (/^\d$/.test(w || '') ? w : (NUMW[w] && NUMW[w].length === 1 ? NUMW[w] : null)), cue = new Set(['boeing', 'airbus', 'a', 'an', 'heavy', 'super', 'embraer', 'e', 'b', 'md', 'crj', 'regional', 'cessna', 'type']);
    for (let i = t0 + 1; i + 2 < ws.length; i++) { if (!cue.has(ws[i - 1])) continue; const a3 = one(ws[i]), b3 = one(ws[i + 1]), c3 = one(ws[i + 2]); if (a3 && b3 && c3 && TF_TYPES.has(a3 + b3 + c3) && a3 !== '0') ws.splice(i, 3, a3 + b3 + c3); } }
  for (let p = t0 + 1; p < ws.length && p <= t0 + 5; p++) {
    const c = tfNum(ws, p); if (!c) continue;
    let oc = +c.d, q = c.end; const said = ws[q] === 'oclock'; if (said) q++;
    if (oc < 1 || oc > 12) { if (!said) { p = c.end - 1; continue; } oc = oc % 100 >= 1 && oc % 100 <= 12 ? oc % 100 : oc % 10; if (oc < 1) continue; }   // "eight eleven o'clock": a word ran into the number
    for (let r = q; r < ws.length && r <= q + 4; r++) {
      if (ws[r] === 'and') continue;
      let miles = 0, e = r, j = r;
      if (ws[j] === 'less' && ws[j + 1] === 'than') j += 2; else if (ws[j] === 'half') j++;
      if (ws[j] === 'a' && ws[j + 1] === 'mile') { miles = 1; e = j + 2; }
      else { const m = tfNum(ws, r); if (!m || +m.d < 1 || +m.d > 50) { if (m) break; continue; } miles = +m.d; e = m.end; if (ws[e] === 'and' && ws[e + 1] === 'a' && ws[e + 2] === 'half') e += 3; if (ws[e] === 'miles' || ws[e] === 'mile') e++; }
      // the description, and the altitude in it
      const head = `TRAFFIC/${oc}/${miles}/`;
      for (let d = e; d < ws.length && d < e + 14; d++) {
        if ((ws[d] === 'altitude' && ws[d + 1] === 'unknown') || (ws[d] === 'unknown' && ws[d + 1] === 'altitude')) return head + 'UNK';
        if ((ws[d] === 'has' || ws[d] === 'have') && ws[d + 1] === 'you' && ws[d + 2] === 'in' && ws[d + 3] === 'sight') return 'TRAFFIC/INSIGHT';
        const n = tfNum(ws, d); if (!n) continue;
        if (TF_TYPES.has(n.d) && !TF_FOLLOW.has(ws[n.end]) && ws[d - 1] !== 'at') { d = n.end - 1; continue; }
        let alt = null, f = n.end; const v = +n.d;
        if (ws[f] === 'thousand') { alt = v * 10; f++; const h = tfNum(ws, f); if (h && ws[h.end] === 'hundred' && +h.d < 10) { alt += +h.d; f = h.end + 1; } }
        else if (n.d.length >= 3 && v >= 500 && v <= 60000 && v % 100 === 0 && n.d[0] !== '0') alt = v / 100;
        else if (n.d.length <= 2 && v >= 5 && ws[f] === 'hundred') { alt = v; f++; }
        if (alt === null || alt > 600) { d = n.end - 1; continue; }
        if (ws[f] === 'feet' || ws[f] === 'foot') f++;
        return head + (ws[f] === 'above' ? '+' : ws[f] === 'below' ? '-' : '') + alt;
      }
      return head + 'UNK';
    }
  }
  return null;
}
// words that begin another instruction: a description of traffic stops in front of them
const TF_STOP = new Set(['cleared', 'caution', 'wind', 'winds', 'contact', 'monitor', 'taxi', 'hold', 'cross', 'line', 'go', 'going', 'continue', 'number', 'altimeter', 'expect', 'push', 'give', 'follow', 'switch', 'standby', 'stand', 'say', 'state', 'information', 'atis', 'roger', 'thanks', 'thank', 'good', 'maintain', 'approved']);
// "follow the JetBlue Airbus on your left", "give way to company", "follow the traffic ahead": which aircraft is meant
// a type named in it ("triple seven", "seven thirty seven", "A three twenty one", "Embraer"): only aircraft of that type will do
const SAID_TYPES = [[/\b(777|triple (7|seven)|seven seven seven)\b/, /^B77/], [/\b(7 ?37|seven three seven|seven thirty seven)\b/, /^B73|^B3[789]M/], [/\b(7 ?57|seven five seven|seven fifty seven)\b/, /^B75/], [/\b(7 ?67|seven six seven|seven sixty seven)\b/, /^B76/], [/\b(7 ?87|seven eight seven|seven eighty seven|dreamliner)\b/, /^B78/], [/\b(7 ?47|seven four seven|seven forty seven|jumbo)\b/, /^B74/],
  [/\b(3 ?19|three nineteen|three one nine)\b/, /^A319|^A19N/], [/\b(3 ?20|three twenty|three two zero)\b(?! (one|1)\b)/, /^A320|^A20N/], [/\b(3 ?21|three twenty (one|1)|three two one)\b/, /^A321|^A21N/], [/\b(2 ?20|two twenty)\b/, /^BCS/], [/\b(3 ?30|three thirty)\b/, /^A33/], [/\b(3 ?40|three forty)\b/, /^A34/], [/\b(3 ?50|three fifty)\b/, /^A35/], [/\b(3 ?80|three eighty|super)\b/, /^A38/], [/\b(crj|canadair)\b/, /^CRJ/], [/\b(embraer|e ?jet|erj|1[79][05]|one (seventy|ninety)( five)?|one seven five|one nine zero)\b/, /^E\d/], [/\b(regional jet|rj)\b/, /^CRJ|^E\d/], [/\bmd ?(11|eleven)\b/, /^MD11/], [/\bboeing\b/, /^B[37]/], [/\bairbus\b/, /^A[123]|^BCS/]];
const typeSaid = text => { const w = text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/([a-z])(\d)/g, '$1 $2').replace(/\s+/g, ' '), h = SAID_TYPES.find(x => x[0].test(w)); return h ? h[1] : null; };
function describedTraffic(t, text, meets) {
  const only = typeSaid(text);
  const w = ' ' + text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' ', has = x => w.includes(' ' + x + ' '), f = dirOf(t.hdg); let best = null;
  for (const o of S.targets) {
    if (o === t || o.role === 'veh' || !onGround(o) || ['parked', 'atgate', 'lined', 'takeoff'].includes(o.phase) || V.dist(o.pos, t.pos) > 7000 || (only && !only.test(o.type))) continue;
    const tele = airlineSay(o).toLowerCase(), ty = acTypeSay(o.type).toLowerCase(), d = V.sub(o.pos, t.pos), al = d[0] * f[0] + d[1] * f[1], rt = d[0] * f[1] - d[1] * f[0]; let sc = 0, named = false;
    if (tele.length > 2 && tele.split(' ').every(x => has(x))) { sc += 4; named = true; } else { const lv = liveryOf(o).toLowerCase(); if (lv.length > 2 && lv.split(' ').every(x => has(x))) { sc += 4; named = true; } } if (has('company') && o.al === t.al) { sc += 4; named = true; }
    const tw = ty.split(/[ -]/).filter(x => x.length > 1); if (tw.length && tw.some(has)) sc += 1.5 * tw.filter(has).length / tw.length + 0.5; if (only) sc += 1.5;
    if (/^B7/.test(o.type) && has('boeing')) sc += 1.5; if (/^A[23]/.test(o.type) && has('airbus')) sc += 1.5; if (has('regional') && /^(CRJ|E)/.test(o.type)) sc += 1.5; if (has('heavy') && o.heavy) sc += 1;
    const num = o.type.replace(/\D/g, ''); if (num.length >= 2 && (has(num) || has('7' + num[1] + '7') && /^B7/.test(o.type) && num.length === 3)) sc += 1.5;
    if ((has('ahead') || has('front')) && al > 0) sc += 1.5; if (has('left') && rt < 0) sc += 1.5; if (has('right') && rt > 0) sc += 1.5; if (has('behind') && al < 0) sc += 1;
    if ((has('traffic') || has('aircraft') || has('plane') || has('guy') || has('jet') || has('one')) && !named) sc += 0.6;
    if (sc < 0.6) continue; sc -= V.len(d) / 6000; if (meets && giveWayMeet(t, o)) sc += 1.4; if (!best || sc > best.sc) best = { o, sc };
  }
  return best && best.o;
}
// "cross runway 22" with no side said: the one of the pair it is waiting at, or that its route comes to, or its own
function sideMeant(t, toks) {
  for (let i = 1; i < toks.length; i++) { const x = toks[i]; if (x.n === undefined || x.n.length > 2 || toks[i - 1].w !== 'runway' || RWYEND[String(+x.n)]) continue;
    const ids = Object.keys(RWYEND).filter(r => parseInt(r, 10) === +x.n), from = [t._hsRwy, ...(t.rwyEntries || []).filter(e => e.k > t.pi).map(e => e.rwy)].filter(Boolean).map(r => ids.find(d => r.ids.includes(d))).filter(Boolean), id = from[0] || ids.find(d => d === t.rwy); if (id) toks[i] = { r: id }; }
}
// a frequency said in full or in short ("one nineteen point one", "19 1", "point niner"): which one of ours it is
function freqHeard(toks, i) {
  let d = '', pt = false; const i0 = i; while (toks[i] && (toks[i].n !== undefined || toks[i].w === 'point')) { if (toks[i].w === 'point') pt = true; else d += toks[i].n; i++; } if (!d || i === i0) return null;
  const is = f => { const q = f.replace('.', ''); return d.length >= 2 ? q.endsWith(d) || (d.length >= 3 && d.endsWith('0') && q.endsWith(d.replace(/0+$/, ''))) : pt && f === FREQ.gnd && q.endsWith(d); };
  if (is(FREQ.gnd)) return { k: 'FC', f: FREQ.gnd, i }; for (const p of TWR_POS) if (is(mhz(p.freq))) return { k: 'TO', f: mhz(p.freq), i }; return is(FREQ.dep) ? { k: 'FC', f: FREQ.dep, i } : null;
}
// said to the fire trucks' lead or an ambulance
function unitHeard(t, toks) {
  const has = (...w) => toks.some(q => q.w !== undefined && w.includes(q.w)), at = toks.findIndex(q => q.r), r = at >= 0 ? toks[at].r : '';
  if ((has('return', 'back', 'head', 'go') && has('station', 'quarters', 'base', 'firehouse')) || (has('stand') && has('down')) || (has('no', 'not') && has('needed', 'required'))) return ['HOME'];
  if (has('short', 'hold', 'stop', 'say', 'via', 'standby') || (has('stand') && has('by'))) return null;
  if (has('follow', 'behind')) return [r ? 'ON ' + r : 'FOL']; if (r && has('cross', 'proceed', 'enter', 'cleared', 'on', 'onto', 'approved', 'down', 'go')) return [(has('cross') ? 'X ' : 'ON ') + r];
  return has('cross', 'approved', 'cleared', 'requested') ? ['CROSS'] : has('proceed') ? ['C'] : null;
}
function spokenCommands(t, toks, k) {
  sideMeant(t, toks); if (isUnit(t)) { const u = unitHeard(t, toks.slice(k)); if (u) return u; }
  if (t._dq && t._dq.n && !t.onDep && ['climb', 'goaround'].includes(t.phase) && toks.slice(k).some(x => ['affirm', 'affirmative', 'approved', 'yes', 'yep', 'yeah', 'sure', 'switch', 'departure', 'ahead'].includes(x.w))) return ['FC'];
  let after = null; const late = [];
  let noFol = false, cmds = []; const FILL = new Set(['then', 'and', 'on', 'onto', 'turn', 'the', 'taxiway', 'left', 'right', 'make', 'join', 'straight', 'ahead', 'to', 'via', 'at']);
  const W = (i, ...ws) => toks[i] && toks[i].w !== undefined && ws.includes(toks[i].w);
  const letters = i => { const L = []; while (i < toks.length) { const x = toks[i]; if (x.w === 'a' && W(i + 1, 'left', 'right', 'turn')) { i++; continue; } if (x.w !== undefined && FILL.has(x.w) && !(x.w === 'a' && L.length === 0 && false)) { i++; continue; }
    if (x.w === 'double' && toks[i + 1] && toks[i + 1].w !== undefined && heardLetter(toks[i + 1].w)) { const l2 = heardLetter(toks[i + 1].w); L.push(l2, l2); i += 2; continue; }
    // letters run together ("BJ" for Bravo Juliet) when they are not a word of their own
    if (x.w !== undefined && x.w.length >= 2 && x.w.length <= 3 && !HEARD_LETTER[x.w] && !NOT_A_LETTER.has(x.w) && !['of', 'is', 'in', 'up', 'by', 'for', 'you', 'are', 'can', 'now', 'out', 'off', 'go', 'no', 'ok', 'so', 'sir', 'and', 'the', 'hey', 'uh', 'um', 'er'].includes(x.w) && [...x.w].every(c => TWY_NAMES.has(c.toUpperCase())) && (L.length || (toks[i - 1] && toks[i - 1].w === 'via'))) { for (const c of x.w) L.push(c.toUpperCase()); i++; continue; }
    const l = x.w !== undefined ? heardLetter(x.w) : null; if (l) { L.push(l); i++; } else if (x.n !== undefined && L.length && x.n.length <= 2) { L.push(String(+x.n)); i++; } else break; } return { L, i }; };
  const within = (i, n, ...ws) => { for (let j = i + 1; j <= i + n; j++) if (W(j, ...ws)) return j; return -1; };
  const skip = (i, ...ws) => { while (W(i, ...ws)) i++; return i; };
  let rwy = null, at = null, taxi = null, heardCleared = false, ack = false, rog = false, approved = false;
  // "... to the ramp", "... to your gate", "... to terminal 4" said after the route
  const destAfter = j => { const j2 = skip(j, 'to', 'the', 'your', 'into', 'for'); if (!taxi || taxi.dest || taxi.cv || !W(j2, 'ramp', 'gate', 'parking', 'terminal', 'hardstand', 'hardstands', 'hangar')) return j;
    taxi.dest = 'RAMP'; let j3 = j2 + 1; if (W(j2, 'terminal') && toks[j3] && toks[j3].w && isPax(HEARD_LETTER[toks[j3].w])) { taxi.dest = HEARD_LETTER[toks[j3].w]; j3++; } else if (W(j2, 'terminal') && toks[j3] && toks[j3].n !== undefined) { if (GATES['T' + +toks[j3].n]) taxi.dest = 'T' + +toks[j3].n; j3++; } return j3; };
  // "at Kilo Echo", up to the word after it
  const atName = i => { let nm = '', j = i; for (; j < i + 3; j++) { const x = toks[j]; if (!x) break; const l = x.w !== undefined ? (x.w === 'a' ? null : heardLetter(x.w)) : nm && x.n && x.n.length <= 2 ? String(+x.n) : null; if (!l || !([...TWY_NAMES].some(n => n.startsWith(nm + l)))) break; nm += l; } return TWY_NAMES.has(nm) ? { nm, i: j } : null; };
  // where on the runway it leaves from, the ways that is said: "intersection departure at Kilo Echo", "Kilo Echo intersection", "runway 31 left from Kilo Echo"
  if (t.role === 'dep' && ['atgate', 'push', 'ready', 'taxi'].includes(t.phase) && !toks.some(x => x.w === 'expect') && toks.slice(k).some(x => x.r)) for (let i = k; i < toks.length; i++) {
    let from = i, r = null, to = 0; const over = q => { let b = q - 1; while (W(b, 'runway', 'the', 'of', 'at')) b--; return W(b, 'cross', 'short', 'hold'); };      // "cross 31 left at Kilo" is where it crosses, not where it leaves from
    if (W(i, 'intersection')) { r = atName(skip(i + 1, 'departure', 'takeoff', 'at', 'of', 'from', 'the')); if (r) to = r.i; }
    else if (W(i, 'from', 'at') && i > k && toks[i - 1].r && !over(i - 1)) { r = atName(skip(i + 1, 'the', 'taxiway')); if (r) to = skip(r.i, 'intersection', 'departure'); }
    else if (!W(i - 1, 'via', 'at', 'from') && toks[i - 1] && ((toks[i - 1].r && !over(i - 1)) || W(i - 1, 'the', 'to'))) { r = atName(i); if (r && W(r.i, 'intersection')) to = skip(r.i + 1, 'departure'); else r = null; }
    if (r && to) { at = r.nm; while (W(from - 1, 'at', 'the', 'an') || (W(from - 1, 'for') && from - 1 > k)) from--; const tx = toks.text; toks = [...toks.slice(0, from), ...toks.slice(to)]; toks.text = tx; break; }
  }
  const turnSaid = i => t.role === 'arr' && ['final', 'rollout'].includes(t.phase) && W(i, 'left', 'right', 'turn', 'exit') && (j => toks[j] && toks[j].w !== undefined && !!heardLetter(toks[j].w))(skip(i, 'turn', 'left', 'right', 'exit', 'at', 'on', 'onto', 'the', 'a'));
  // how long a delay was said to be, in minutes, or "30-45"; nothing where no length was said
  const dly = { k: '', m: '', z: '' }, delaySaid = (a, b) => { let m = 0, from = 0, unit = false; for (let j = a; j < b && j < toks.length; j++) { const n = num(j) ? +toks[j].n : 0;
      if (n && n < 600) { if (W(j + 1, 'hour', 'hours')) { m += n * 60; unit = true; } else if (W(j + 1, 'to') && num(j + 2)) from = n; else m += n; }
      else if (W(j, 'hour', 'minute', 'minutes')) { if (W(j, 'hour') && !num(j - 1)) m += W(j - 1, 'half') || (W(j - 1, 'an', 'a') && W(j - 2, 'half')) ? 30 : 60; unit = true; } else if (W(j, 'half') && W(j - 1, 'a') && W(j - 2, 'and')) m += 30; }
    return unit && m && m <= 600 ? (from && from < m ? from + '-' : '') + m : ''; };
  const pastDesc = i => { let n = 0; while (i < toks.length && n < 16 && !turnSaid(i) && !W(i, 'edct') && !(toks[i].w !== undefined && TF_STOP.has(toks[i].w)) && !(toks[i].r && [1, 2, 3, 4].some(d => W(i + d, 'cleared', 'line', 'taxi', 'cross', 'hold', 'continue')))) { i++; n++; } return i; };
  const num = i => toks[i] && toks[i].n !== undefined, numsFrom = i => { while (num(i) || W(i, 'point', 'at', 'gust', 'gusts', 'gusting', 'knots', 'degrees', 'and')) i++; return i; };
  // "taxi via Bravo, runway one three left, Echo", "back-taxi runway one three left, exit at Echo", "proceed on runway one three left":
  // a runway to taxi along, and the taxiway to leave it by where that follows
  const early = t.role === 'arr' && t.phase === 'final' && toks.some((q, n) => ['ramp', 'gate', 'parking'].includes(q.w) || (q.w === 'taxi' && !(toks[n + 1] && toks[n + 1].w === 'speed'))), canTaxi = early || !!t.ops || ['ready', 'clear', 'holding', 'taxi', 'exit', 'rollout'].includes(t.phase), strip = r => (r && findRwy(r) ? findRwy(r).name : '');
  const along = (j, r) => { taxi = taxi || { cv: !!t.ops, L: [], extra: [], dest: null }; taxi.L.push('@' + r); const q = letters(skip(j, 'exit', 'leave', 'turn', 'off', 'then', 'and', 'to', 'at', 'on', 'onto', 'left', 'right', 'the', 'runway', 'taxiway', 'via')); if (q.L.length) { taxi.L = taxi.L.concat(q.L); j = q.i; } return destAfter(j); };
  for (let i = k; i < toks.length;) {
    const x = toks[i];
    // "turn right heading one zero zero", "right turn, heading 100", "fly runway heading": from the tower to a departure, or one going around
    if ((['climb', 'goaround', 'holding', 'lineup', 'lined', 'takeoff'].includes(t.phase) || (t.role === 'dep' && t.phase === 'taxi') || cmds.includes('GA')) && W(i, 'turn', 'fly', 'left', 'right', 'make', 'heading', 'runway', 'climb')) {
      const j = skip(i, 'turn', 'fly', 'left', 'right', 'make', 'a', 'to', 'the', 'your', 'runway', 'climb', 'on'), said = toks.slice(i, j).map(y => y.w);
      if (W(j, 'heading')) { const q = skip(j + 1, 'of', 'to', 'now', 'is'), n = toks[q] && toks[q].n;
        if (said.includes('runway') && !(n && n.length === 3)) { cmds.push('FRH'); i = j + 1; continue; }
        if (n && n.length <= 3 && +n >= 1 && +n <= 360) { cmds.push((said.includes('left') ? 'L' : said.includes('right') ? 'R' : 'H') + n.padStart(3, '0')); i = q + 1; continue; } } }
    if (W(i, 'edct')) { let j = i + 1; while (W(j, 'time', 'is', 'i', 'show', 'showing', 'of', 'for', 'you', 'your', 'now', 'at', 'have', 'got', 'a', 'new', 'edct', 'm', 'we')) j++; const n = toks[j] && toks[j].n, z = n && (n.length === 3 ? '0' + n : n);
      if (z && /^([01]\d|2[0-3])[0-5]\d$/.test(z)) { if (!cmds.some(c => c.startsWith('EDCT'))) cmds.push('EDCT ' + z); i = skip(j + 1, 'zulu', 'for', 'you'); continue; }
      if (within(i, 6, 'cancelled', 'canceled', 'cancel', 'disregard') > 0) { cmds.push('EDCT OFF'); i = toks.length; continue; }
      if (!cmds.some(c => c.startsWith('EDCT'))) cmds.push('EDCT'); i = j; continue; }
    // "released for departure at 0145", "release time 0145", "released"; "flow time", "wheels up time 0145"
    if (t.role === 'dep' && W(i, 'released', 'release', 'flow', 'wheels') && !W(i - 1, 'for', 'your') || (t.role === 'dep' && W(i, 'release', 'flow', 'wheels') && W(i - 1, 'your') && within(i, 3, 'time') > 0)) {
      const rel = W(i, 'released', 'release'); let j = skip(i + 1, 'for', 'departure', 'time', 'up', 'is', 'of', 'at', 'now', 'your'), n = toks[j] && toks[j].n, z = n && (n.length === 3 ? '0' + n : n);
      if (z && /^([01]\d|2[0-3])[0-5]\d$/.test(z)) { cmds.push((rel ? 'REL ' : 'EDCT ') + z); i = skip(j + 1, 'zulu'); if (W(i, 'clearance') && W(i + 1, 'void')) i = toks.length; continue; }
      if (W(i, 'released')) { cmds.push('REL'); i = j; continue; } }
    // no push yet: "hold your push", "do not push", "stand by for pushback", "expect push in one five minutes"
    if (W(i, 'hold', 'do', 'don', 'dont', 'not', 'negative', 'unable', 'delay', 'stop', 'cancel', 'standby', 'stand', 'expect') && !(W(i, 'delay') && W(i - 1, 'no', 'without'))) {
      const j = skip(i + 1, 'by', 'not', 't', 'off', 'on', 'the', 'your', 'for', 'with', 'to', 'that', 'start', 'any', 'a', 'have');
      if (W(j, 'push') && !W(j + 1, 'approved')) { const e = skip(j + 1, 'back', 'request', 'clearance', 'yet', 'at', 'this', 'time', 'for', 'now', 'please', 'in', 'about');
        if (W(i, 'expect')) { const m = delaySaid(e, e + 5); if (m) { dly.k = 'PUSH'; dly.m = m; i = pastDesc(e); while (num(i) || W(i, 'minutes', 'minute', 'hour', 'hours')) i++; } else { cmds.push('STBY'); i = e; } continue; }
        cmds.push(W(i, 'standby', 'stand') ? 'STBY' : 'HP PUSH'); i = e; continue; } }
    // delays (4-3-4, 3-9-2): "ground stop in effect", "ground delay program", "gate hold", "hold for release", "expect three zero minute departure delay"
    if (t.role === 'dep' && !t.tow && !['takeoff', 'climb', 'goaround'].includes(t.phase)) {
      const g = W(i, 'ground') ? i + 1 : W(i - 1, 'ground') ? i : -1, kind = g > 0 && W(g, 'stop') ? 'GS' : g > 0 && W(g, 'delay', 'delays', 'program') ? 'GDP' : W(i, 'gate') && W(i + 1, 'hold') ? 'GATE' : W(i, 'hold') && W(i + 1, 'for') && W(i + 2, 'release') ? 'REL' : '';
      if (kind) { if (kind !== 'REL' && within(i, 8, 'lifted', 'cancelled', 'canceled', 'over', 'expired', 'ended') > 0) { cmds.push('REL'); i = within(i, 8, 'lifted', 'cancelled', 'canceled', 'over', 'expired', 'ended') + 1; if (W(i, 'released')) i = skip(i + 1, 'for', 'departure'); continue; }
        if (!dly.k || kind === 'GS') dly.k = kind; i = pastDesc(kind === 'REL' ? i + 3 : kind === 'GATE' ? i + 2 : g + 1); continue; }
      if (W(i, 'expect') && W(i + 1, 'further')) { let j = skip(i + 2, 'information', 'clearance', 'update', 'at', 'time', 'by'); const z = toks[j] && toks[j].n; if (z && /^([01]\d|2[0-3])[0-5]\d$/.test(z)) { dly.z = z; i = skip(j + 1, 'zulu'); continue; } }
      if (W(i, 'expect', 'delay', 'delays') || num(i)) { const d = within(i - 1, 10, 'delay', 'delays'), back = W(i, 'delay', 'delays'), m = d < 0 ? '' : back ? delaySaid(i + 1, i + 7) : delaySaid(i, d);
        if (m) { dly.m = m; i = back ? i + 1 : d + 1; if (back) while (num(i) || W(i, 'is', 'of', 'about', 'approximately', 'to', 'minutes', 'minute', 'hour', 'hours')) i++; else i = pastDesc(i); continue; } } }
    if (W(i, 'hold') && W(i + 1, 'for') && W(i + 2, 'release')) { rog = true; i = pastDesc(i + 3); continue; }      // 4-3-4
    if (W(i, 'souls', 'soles', 'fuel', 'persons') && (W(i - 1, 'say', 'state', 'and', 'of', 'your') || within(i, 4, 'board', 'remaining') > 0)) { if (!cmds.includes('SOULS')) cmds.push('SOULS'); i = toks.length; continue; }
    if (W(i, 'say', 'state', 'what', "what's", 'whats', 'how') && (within(i, 6, 'souls', 'soles', 'fuel', 'people', 'persons') > 0)) { cmds.push('SOULS'); i = toks.length; continue; }
    if (W(i, 'say', 'state', 'what', "what's", 'whats') && within(i, 5, 'nature', 'problem', 'issue') > 0) { cmds.push('NATURE'); i = toks.length; continue; }
    if (W(i, 'are', 'do', 'would', 'confirm', 'verify') && within(i, 6, 'declare', 'declaring') > 0) { cmds.push('EMQ'); i = toks.length; continue; }
    if (W(i, 'trucks', 'truck', 'equipment', 'arff', 'paramedics', 'medics', 'ambulance', 'ems') || (W(i, 'emergency', 'fire', 'medical') && within(i, 3, 'equipment', 'trucks', 'vehicles', 'services', 'crews', 'assistance', 'help') > 0)) { rog = true; i = pastDesc(i + 1); continue; }
    // braking action (3-3-4, 3-3-5): asked of the crew, or passed on to it
    if (W(i, 'say', 'report', 'how', "how's", 'hows', 'what', "what's", 'whats', 'state') && within(i, 5, 'braking', 'breaking') > 0) { cmds.push('BRAKE'); i = toks.length; continue; }
    if (W(i, 'braking', 'breaking') || (W(i, 'no') && W(i + 1, 'braking', 'breaking'))) { rog = true; i = pastDesc(skip(i, 'no', 'braking', 'breaking', 'action', 'good', 'to', 'medium', 'poor', 'fair', 'nil', 'reports', 'advisories', 'reported', 'by', 'a', 'an', 'heavy')); continue; }
    if (W(i, 'birds', 'bird', 'geese', 'flock') && !cmds.includes('BIRDS')) { cmds.push('BIRDS'); i = pastDesc(i + 1); continue; } if (W(i, 'birds', 'bird')) { i++; continue; }
    if (W(i, 'confirm', 'verify', 'confirming') && within(i, 4, 'land') > 0 && within(i, 6, 'cleared') < 0) { const n = i + toks.slice(i, i + 8).findIndex(q => q.r); if (n >= i) { cmds.push('ALIGN ' + toks[n].r); i = n + 1; continue; } }
    if (W(i, 'are') && W(i + 1, 'you') && (W(i + 2, 'on', 'still', 'this', 'back') || W(i + 2, 'here')) && (within(i, 5, 'frequency') > 0 || W(i + 2, 'here') || within(i, 4, 'here') > 0)) { cmds.push('UP'); i = toks.length; continue; }
    if (canTaxi && W(i, 'taxi', 'continue', 'back', 'turn', 'join', 'enter', 'left', 'right', 'via')) {
      const j = skip(i, 'taxi', 'continue', 'back', 'turn', 'join', 'enter', 'left', 'right', 'straight', 'ahead', 'then'), p = skip(j, 'on', 'onto', 'down', 'along', 'via', 'up'), q = skip(p, 'the', 'runway'), said = toks.slice(i, p).map(y => y.w);
      if (toks[q] && toks[q].r && (p > j || (said.includes('back') && said.includes('taxi')) || said.includes('join') || said.includes('enter')) && !(W(p - 1, 'via') && !rwy && strip(toks[q].r) === strip(t.rwy))) { i = along(q + 1, toks[q].r); continue; }
    }
    if (canTaxi && x.r && taxi && (taxi.L.length || W(i - 1, 'via') || (W(i - 1, 'runway') && W(i - 2, 'via'))) && strip(x.r) !== strip(rwy || (t.role === 'dep' ? t.rwy : ''))) {
      let b = i - 1; while (W(b, 'runway', 'the')) b--; const nx = skip(i + 1, 'then', 'and', 'exit', 'turn', 'left', 'right', 'at', 'on', 'onto', 'the', 'taxiway');
      if (!W(b, 'to', 'at', 'for') && (rwy || taxi.dest || t.role === 'arr' || t.ops || letters(nx).L.length)) { i = along(i + 1, x.r); continue; }
    }
    // Said for the pilot's information or out of courtesy: nothing is asked. As in vice, a greeting, an acknowledgment
    // or a sign off gets no answer; information (the altimeter and the wind aside, which also get none) gets "roger";
    // and with an instruction in the same transmission, the readback of the instruction is the acknowledgment.
    // speed on final: "reduce speed to one five zero", "maintain one seven zero until five mile final", "slow to final approach speed", "say airspeed"
    if (t.role === 'arr' && t.phase === 'final') {
      const SP = ['reduce', 'slow', 'slowing', 'speed', 'maintain', 'increase', 'keep', 'hold', 'make', 'minimum', 'slowest', 'maximum', 'best', 'resume', 'do', 'your', 'us', 'it', 'the', 'to', 'at', 'down', 'back', 'up', 'not', 'exceed', 'or', 'approach', 'final', 'practical', 'forward', 'present', 'normal', 'possible', 'airspeed', 'and', 'two', 'too', 'please', 'by', 'of', 'a', 'an'];
      if (W(i, 'say', 'what', "what's", 'whats', 'state') && within(i, 4, 'speed', 'airspeed') > 0) { cmds.push('SS'); i = within(i, 4, 'speed', 'airspeed') + 1; continue; }
      if (W(i, 'reduce', 'slow', 'slowing', 'maintain', 'increase', 'speed', 'keep', 'minimum', 'slowest', 'maximum', 'best', 'resume', 'do') && !W(i + 1, 'visual')) {
        const j = skip(i, ...SP), said = toks.slice(i, j).map(y => y.w), has = (...w) => w.some(y => said.includes(y)), num = toks[j] && toks[j].n !== undefined ? toks[j].n : null;
        const kt = num && num.length >= 3 && (num.length === 3 || num[0] === '2') ? +num.slice(-3) : 0, by = num && num.length === 2 && W(j + 1, 'knots', 'knot') && has('reduce', 'slow', 'increase') ? +num : 0;
        if ((kt >= 80 && kt <= 300) || by) {
          let e = skip(j + 1, 'knots', 'knot', 'or', 'less', 'greater', 'better', 'and', 'then'), u = ''; if (W(e, 'until', 'till', 'til', 'to')) { const q = skip(e + 1, 'a', 'the', 'your'); if (toks[q] && toks[q].n !== undefined && +toks[q].n >= 1 && +toks[q].n <= 15) { u = '/U' + +toks[q].n; e = skip(q + 1, 'mile', 'miles', 'mi', 'final', 'from', 'the', 'runway', 'threshold'); } }
          cmds.push('S' + (by ? Math.round((t.gs + (has('increase') ? by : -by)) / 5) * 5 : kt) + u); i = e; continue; }
        if (has('resume') && has('speed')) { cmds.push('S'); i = j; continue; }
        if (has('present') && has('speed')) { cmds.push('SPRES'); i = j; continue; }
        if ((has('maximum', 'best') && has('forward', 'speed'))) { cmds.push('SMAX'); i = j; continue; }
        if (has('slowest', 'minimum') || (has('reduce', 'slow', 'slowing') && (has('final', 'approach', 'down', 'possible') || (said.length <= 3 && !num)))) { cmds.push('SMIN'); i = j; continue; }
      }
    }
    if (W(i, 'roger', 'wilco', 'copy', 'affirm', 'affirmative', 'thanks', 'hello', 'hey', 'hi', 'howdy', 'seeya', 'bye', 'goodbye', 'cheers', 'negative', 'correct')) { ack = true; i++; continue; }
    if (W(i, 'thank') && W(i + 1, 'you')) { ack = true; i += 2; continue; }
    if (W(i, 'good') && W(i + 1, 'morning', 'afternoon', 'evening', 'day', 'night')) { ack = true; i += 2; continue; }
    if (W(i, 'have') && within(i, 3, 'day', 'night', 'evening', 'one', 'flight') > 0) { ack = true; i = within(i, 3, 'day', 'night', 'evening', 'one', 'flight') + 1; continue; }
    if ((W(i, 'see') && W(i + 1, 'ya', 'you')) || (W(i, 'so') && W(i + 1, 'long'))) { ack = true; i += 2; continue; }
    if (W(i, 'welcome')) { ack = true; i = skip(i + 1, 'back', 'aboard', 'to'); continue; }
    if (W(i, 'radar') && W(i + 1, 'contact')) { ack = true; i += 2; continue; }
    if (W(i, 'altimeter')) { ack = true; i = numsFrom(i + 1); continue; }
    if (W(i, 'wind', 'winds')) { ack = true; i = W(i + 1, 'calm') ? i + 2 : numsFrom(skip(i + 1, 'is', 'are', 'now')); continue; }
    if (W(i, 'in') && W(i + 1, 'the') && W(i + 2, 'event')) { rog = true; i = skip(i + 3, 'of', 'a', 'missed', 'approach', 'go', 'around'); continue; }      // 3-7-6
    if (W(i, 'taxi') && W(i + 1, 'aircraft', 'vehicle', 'vehicles', 'traffic')) { rog = true; i = pastDesc(i + 2); continue; }      // "taxiing aircraft left of runway"
    if (W(i, 'microburst', 'windshear', 'sheer') || (W(i, 'wind') && W(i + 1, 'shear', 'sheer')) || W(i, 'appears', 'appear')) { rog = true; i = pastDesc(i + 1); continue; }      // 3-1-8, 3-1-10
    if (W(i, 'unable')) { rog = true; i = pastDesc(i + 1); continue; }
    if (W(i, 'gate') && W(i + 1, 'hold')) { rog = true; i = pastDesc(i + 2); continue; }                      // 3-9-2 "gate hold procedures are in effect"
    if (W(i, 'intersection') && W(i + 1, 'departure')) { rog = true; i += 2; while (num(i) || W(i, 'feet', 'foot', 'available', 'remaining', 'from', 'thousand', 'hundred')) i++; continue; }      // 3-7-1
    if (num(i) && W(i + 1, 'feet', 'foot') && W(i + 2, 'available', 'remaining')) { rog = true; i += 3; continue; }
    if (W(i, 'information', 'atis') || (W(i, 'advise') && within(i, 3, 'information') > 0)) {
      let j = W(i, 'advise') ? within(i, 3, 'information') + 1 : i + 1; if (W(j, 'information')) j++;
      const l = toks[j] && toks[j].w !== undefined ? heardLetter(toks[j].w) : null;
      if (l) { cmds.push('ATIS ' + l); i = skip(j + 1, 'is', 'current', 'now'); continue; }
      rog = true; i = j; continue;
    }
    if (W(i, 'standby') || (W(i, 'stand') && W(i + 1, 'by'))) { cmds.push('STBY'); i += W(i, 'standby') ? 1 : 2; continue; }
    // "are you ready?", "ready to taxi?", "are you ready to go?", "still starting?", "how much longer?", "say your status"
    if (!toks.slice(i).some(x => x.r || (x.w === 'when')) && !cmds.length && !taxi && ((W(i, 'are', 'you', 'is') && within(i, 4, 'ready') > 0) || (W(i, 'ready') && !W(i - 1, 'advise', 'when', 'report', 'call')) || (t.phase !== 'final' && W(i, 'are', 'you', 'still', 'have', 'did') && within(i, 5, 'starting', 'start', 'started', 'engines', 'engine', 'pushing', 'pushback') > 0) || (W(i, 'how') && W(i + 1, 'much', 'long') && toks.length - i < 9) || (W(i, 'say', 'state', "what's", 'whats', 'what') && within(i, 3, 'status') > 0))) { cmds.push('RDY'); i = toks.length; continue; }
    if ((W(i, 'are') && W(i + 1, 'you') && W(i + 2, 'with', 'there', 'up')) || (W(i, 'you') && W(i + 1, 'up')) || (W(i, 'how') && W(i + 1, 'do') && W(i + 2, 'you') && W(i + 3, 'hear'))) { cmds.push('UP'); i = toks.length; continue; }
    if (W(i, 'say', 'state', 'what') && within(i, 4, 'type') > 0) { cmds.push('SAC'); i = toks.length; continue; }
    if (W(i, 'say', 'state', 'what', "what's", 'whats', 'where', "where's", 'wheres', 'which', 'confirm', 'verify') && (within(i, 5, 'parking') > 0 || within(i, 5, 'parked') > 0 || within(i, 5, 'park') > 0 || within(i, 5, 'gate') > 0 || within(i, 5, 'terminal') > 0)) { cmds.push('PARKING'); i = toks.length; continue; }
    if (W(i, 'say', 'state') && (within(i, 3, 'callsign') > 0 || (within(i, 3, 'call') > 0 && within(i, 4, 'sign') > 0))) { cmds.push('CALLSIGN'); i = toks.length; continue; }
    if (t.ops || t.role === 'veh') { if (W(i, 'vacate', 'vacating', 'clear') || (W(i, 'pull') && W(i + 1, 'off', 'over')) || (W(i, 'get', 'move') && within(i, 3, 'off', 'way', 'out') > 0) || W(i, 'move', 'exit')) { cmds.push('VAC'); i = toks.length; continue; } if (W(i, 'turn') && W(i + 1, 'around')) { cmds.push('TURN'); i = toks.length; continue; } if (W(i, 'cleared') && !toks.some(x => x.r)) { cmds.push('VAC'); i = toks.length; continue; } }
    // the way into the ramp by itself: "enter at Alpha Ten", "use Alpha Eleven instead"
    if (t.role === 'arr' && ['clear', 'taxi', 'holding', 'exit', 'rollout'].includes(t.phase) && W(i, 'enter', 'entering', 'use', 'entrance', 'entry')) { const r = letters(skip(i + 1, 'the', 'ramp', 'at', 'via', 'in', 'your', 'is', 'taxiway', 'spot')); if (r.L.length) { taxi = taxi || { L: [], extra: [], dest: null }; taxi.L = taxi.L.concat(r.L); taxi.dest = 'RAMP'; i = r.i; continue; } }
    if (t.altEntry && t.role === 'arr' && ((W(i, 'that') && W(i + 1, 'works', 'is', 's')) || W(i, 'approved', 'affirmative', 'affirm', 'thats', 'fine'))) { cmds.push('APPROVED'); i = toks.length; continue; }
    if (W(i, 'say', 'state', 'repeat') && (W(i, 'repeat') || within(i, 2, 'again', 'readback') > 0)) { cmds.push('AGAIN'); i = toks.length; continue; }
    if ((W(i, 'say', 'state', 'report') && within(i, 3, 'position', 'location') > 0 && !W(i + 1, 'traffic')) || (W(i, 'where') && W(i + 1, 'are') && W(i + 2, 'you'))) { cmds.push('POS'); i = toks.length; continue; }
    if (W(i, 'say', 'state', 'what') && within(i, 4, 'intentions', 'intention', 'intentionally') > 0) { cmds.push('INTENT'); i = toks.length; continue; }
    if (W(i, 'can', 'could', 'are') && within(i, 4, 'accept', 'take') > 0 && toks.slice(i, i + 9).some(q => q.r)) { const n = i + toks.slice(i).findIndex(q => q.r); cmds.push('ACCEPT ' + toks[n].r); i = toks.length; continue; }
    if (within(i - 1, 1, 'verify', 'confirm', 'appear', 'are') > 0 && within(i, 4, 'aligned', 'lined', 'line', 'established') > 0 && toks.slice(i, i + 9).some(q => q.r) && !toks.slice(i).some(q => q.w === 'wait')) { const n = i + toks.slice(i).findIndex(q => q.r); cmds.push('ALIGN ' + toks[n].r); i = n + 1; continue; }
    if (W(i, 'overtake')) { rog = true; i = pastDesc(i + 1); continue; }
    if (W(i, 'expect')) { rog = true; i++; continue; }
    if (W(i, 'number') && num(i + 1) && toks[i + 1].n.length === 1) { rog = true; i += 2; continue; }
    // the climbs by name, however the recognizer spells them (climbs.heard)
    { const j = within(i - 1, 4, 'climb', 'climbs', 'clime'); if (j > 0 && j >= i && !cmds.some(c => c.startsWith('CLIMB'))) {
        const said = toks.slice(i, j).map(x => x.w || '').join('');
        const c = Object.keys(CLIMBS).find(k => new RegExp(CLIMBS[k].heard || CLIMBS[k].say.toLowerCase().replace(/ /g, '')).test(said));
        if (c && j - i <= 3) { cmds.push('CLIMB ' + c); i = j + 1; continue; } } }
    // FAA JO 7110.65 chapter 3 phraseology
    if (W(i, 'abort', 'aborted', 'reject') || (W(i, 'stop') && t.role === 'dep' && t.phase === 'takeoff' && (i === k || W(i + 1, 'stop', 'immediately', 'now', 'the', 'your') || i === toks.length - 1))) { if (!cmds.includes('CTC')) cmds.push('CTC'); i = skip(i + 1, 'the', 'your', 'takeoff', 'stop', 'immediately', 'now'); continue; }
    if (W(i, 'progressive')) { rog = true; i = skip(i + 1, 'taxi', 'instructions', 'instruction', 'follows', 'follow'); continue; }
    if (W(i, 'caution') && within(i, 3, 'turbulence') < 0) { rog = true; i = pastDesc(i + 1); continue; }      // 3-7-3 "caution jet blast", "use caution for ..."
    if (W(i, 'ils', 'critical') && within(i - 1, 3, 'area') > 0) { rog = true; i = pastDesc(within(i - 1, 3, 'area') + 1); continue; }      // 3-7-5 "ILS critical area not protected"
    if (W(i, 'resume') || (W(i, 'keep') && W(i + 1, 'taxi', 'going') )) { cmds.push('C'); i = skip(i + 1, 'taxi', 'going', 'your'); continue; }
    if ((W(i, 'keep') && (within(i, 3, 'moving') > 0 || within(i, 3, 'rolling') > 0 || within(i, 3, 'speed') > 0)) || (W(i, 'pick') && within(i, 3, 'up') > 0)) { cmds.push('EXP'); i = Math.max(within(i, 3, 'moving'), within(i, 3, 'rolling'), within(i, 3, 'speed'), within(i, 3, 'up')) + 1; i = skip(i, 'up', 'please'); continue; }
    // off the runway at the next way out: "taxi off the runway", "exit the runway at the next taxiway", "clear the runway"
    if (((t.role === 'dep' && t.phase === 'lined') || (t.role === 'arr' && ['final', 'rollout'].includes(t.phase))) && ((W(i, 'taxi', 'get') && W(i + 1, 'off')) || (W(i, 'cleared', 'exit', 'leave') && W(skip(i + 1, 'off', 'of'), 'the') && W(skip(i + 1, 'off', 'of') + 1, 'runway', 'active')))) {
      const n = Math.max(within(i, 4, 'runway'), within(i, 4, 'active')); if (n > 0) { let j = skip(n + 1, 'at', 'via', 'on', 'onto', 'the', 'next', 'taxiway', 'when', 'able', 'first', 'available'); const r = letters(j), sd = W(j, 'left') ? 'L' : W(j, 'right') ? 'R' : '';
        if (W(j, 'without', 'no') && !r.L.length) { i = j; continue; } if (r.L.length) { cmds.push('VAC ' + (sd ? sd + ' ' : '') + twyReadings(r.L)[0].join('')); j = r.i; } else { cmds.push('VAC ' + (sd || 'ANY')); if (sd) j++; } i = j; continue; } }
    if (t.role === 'arr' && ['final', 'rollout'].includes(t.phase) && W(i, 'high') && W(i + 1, 'speed')) { cmds.push('VAC HS'); i += 2; continue; }
    // progressive taxi: "turn right next taxiway", "make the next left", "straight ahead on Alpha"
    if (['ready', 'clear', 'holding', 'taxi'].includes(t.phase) && !t.ops && !taxi) {
      const a = skip(i, 'turn', 'make', 'take', 'the', 'a', 'your', 'next', 'first', 'at', 'left', 'right', 'taxiway', 'intersection', 'turn'), sp_ = toks.slice(i, a).map(q => q.w), sd = sp_.includes('left') ? 'L' : sp_.includes('right') ? 'R' : '';
      if (sd && (sp_.includes('next') || sp_.includes('first')) && W(i, 'turn', 'make', 'take', 'next', 'left', 'right', 'first', 'the', 'at')) { cmds.push('TURN ' + sd); i = a; continue; }
      if (W(i, 'straight')) { const r = letters(i); if (r.L.length && !t.taxiSpec) { taxi = { L: r.L, extra: [], dest: null }; i = destAfter(r.i); continue; } if (!r.L.length || r.L.length <= 2) { cmds.push(r.L.length && t.taxiSpec ? 'CV ' + twyReadings(r.L)[0].join(' ') : 'TURN S'); i = Math.max(r.i, i + 1); continue; } }
    }
    if (!t.ops && t.phase === 'taxi' && t.taxiSpec && !taxi && W(i, 'exit', 'leave') && RWY.some(r => goesAlong(t, r))) { const r = letters(skip(i + 1, 'the', 'runway', 'at', 'on', 'onto', 'via', 'left', 'right', 'taxiway')); if (r.L.length) { taxi = { cv: true, L: taxiingOn(t) ? r.L : ['@' + RWY.find(x => goesAlong(t, x)).ids[0], ...r.L], extra: [], dest: null }; i = destAfter(r.i); continue; } }
    if (W(i, 'cancel') && within(i, 3, 'line') > 0) { cmds.push('CLUAW'); const e = Math.max(within(i, 6, 'wait'), within(i, 3, 'line')); i = skip(e + 1, 'cleared', 'instruction'); continue; }
    if (W(i, 'cancel') && within(i, 2, 'takeoff') > 0) { cmds.push('CTC'); i = Math.max(within(i, 2, 'takeoff'), within(i, 3, 'clearance', 'cleared', 'clearing')) + 1; continue; }
    if (W(i, 'read') && W(i + 1, 'back') && within(i, 4, 'hold', 'instructions') > 0) { cmds.push('RBH'); i = toks.length; continue; }
    if ((W(i, 'without') && W(i + 1, 'delay')) || (W(i, 'no') && W(i + 1, 'delay')) || W(i, 'expedite')) { cmds.push('EXP'); i += W(i, 'expedite') ? 1 : 2; continue; }
    if (W(i, 'hold') && W(i + 1, 'for')) { cmds.push(within(i, 4, 'wake') > 0 ? 'HP WAKE' : 'HP'); i += 2; { const p = within(i - 1, 5, 'push'); if (p > 0 && !W(p + 1, 'approved')) i = p + 1; } i = pastDesc(i); continue; }      // "hold for the pushback" approves nothing
    if (W(i, 'continue') && W(i + 1, 'holding', 'hold') && !W(i + 2, 'short', 'position')) { cmds.push('HP'); i += 2; continue; }
    if (W(i, 'change') && W(i + 1, 'to') && toks[skip(i + 2, 'runway')] && toks[skip(i + 2, 'runway')].r) { cmds.push('RWY ' + toks[skip(i + 2, 'runway')].r); i = skip(i + 2, 'runway') + 1; continue; }
    if (W(i, 'advise') && within(i, 3, 'ready') > 0) { rog = true; i = toks.length; continue; }
    if ((t.role === 'arr' && ['final', 'rollout', 'exit'].includes(t.phase)) || (t.role === 'dep' && t.phase === 'lined')) {
      if (W(i, 'roll', 'role', 'rollout', 'rolling', 'continue', 'vacate', 'exit', 'use') && within(i, 5, 'end') > 0 && !toks.some((q, n) => n > i && W(n, 'ramp', 'gate'))) { cmds.push('VAC END'); i = within(i, 5, 'end') + 1; continue; }
      if (W(i, 'roll') && within(i, 3, 'length') > 0) { cmds.push('VAC END'); i = within(i, 3, 'length') + 1; continue; }
      const v0 = skip(i, 'when', 'able', 'if', 'as', 'soon', 'you', 'can'), vq = skip(v0, 'vacate', 'vacating', 'exit', 'turn', 'off', 'the', 'runway', 'to');
      if (vq > v0 && toks.slice(v0, vq).some((q, n) => W(v0 + n, 'vacate', 'vacating', 'exit', 'turn')) && W(vq, 'left', 'right')) {
        const r = letters(skip(vq + 1, 'at', 'on', 'onto', 'the', 'taxiway', 'side', 'via')), sd = W(vq, 'left') ? 'L' : 'R', vac = toks.slice(v0, vq).some((q, n) => W(v0 + n, 'vacate', 'vacating'));
        if (!r.L.length) { cmds.push('VAC ' + sd); i = skip(vq + 1, 'side', 'when', 'able', 'if', 'as', 'soon', 'you', 'can', 'the', 'next', 'available', 'taxiway', 'as', 'practical'); continue; }
        if (vac) { cmds.push('VAC ' + sd + ' ' + twyReadings(r.L)[0].join('')); i = r.i; continue; }
      } else if (W(v0, 'vacate', 'vacating')) { const r = letters(skip(vq, 'at', 'on', 'onto', 'via', 'the', 'taxiway')); if (r.L.length) { cmds.push('VAC ' + twyReadings(r.L)[0].join('')); i = r.i; continue; } if (t.role === 'arr') { cmds.push('VAC ANY'); i = skip(vq, 'when', 'able', 'if', 'as', 'soon', 'you', 'can', 'the', 'next', 'available', 'taxiway'); continue; } }
    }
    if (((t.role === 'arr' && ['final', 'rollout'].includes(t.phase)) || (t.role === 'dep' && t.phase === 'lined')) && !toks.some((q, n) => n >= k && W(n, 'ramp', 'gate', 'parking')) && (W(i, 'exit') || (W(i, 'turn') && W(i + 1, 'left', 'right')) || (W(i, 'left', 'right') && !taxi && W(i + 1, 'turn', 'at', 'on', 'onto')) || (W(i, 'able') && W(i + 1, 'turn', 'left', 'right', 'exit')))) {
      const r = letters(skip(i + 1, 'turn', 'left', 'right', 'at', 'on', 'onto', 'the', 'exit', 'taxiway', 'able', 'if', 'runway')); if (r.L.length) { cmds.push('EX ' + twyReadings(r.L)[0].join('')); i = r.i; continue; } }
    // traffic advisories and wake turbulence, as vice has them
    if ((W(i, 'no') && (W(i + 1, 'factor') || (W(i + 1, 'longer') && (W(i + 2, 'observed', 'a') || W(i + 2, 'factor'))))) || (W(i, 'traffic') && within(i, 4, 'no') > 0 && (within(i, 5, 'factor') > 0 || within(i, 6, 'observed') > 0))) {
      cmds.push('TRAFFIC/NOMORE'); i = Math.max(within(i, 6, 'factor'), within(i, 6, 'observed'), i + 1) + 1; continue; }
    if ((W(i, 'have') && (within(i, 2, 'traffic') > 0 || (W(i + 1, 'it', 'him', 'them', 'that', 'her') && within(i, 3, 'sight') > 0))) || (W(i, 'report') && within(i, 2, 'traffic') > 0 && within(i, 4, 'sight') > 0)) {
      cmds.push('TRAFFIC'); i = Math.max(within(i, 4, 'sight'), within(i, 2, 'traffic'), i) + 1; continue; }
    if (W(i, 'traffic')) {
      const c = spokenTraffic(toks.text || '') || (/\b(has|have) you in sight\b/i.test(toks.text || '') ? 'TRAFFIC/INSIGHT' : null);
      if (c && !cmds.some(x => x.startsWith('TRAFFIC'))) cmds.push(c); else rog = true;
      i = pastDesc(i + 1); if (W(i, 'hold') && W(skip(i + 1, 'in', 'their'), 'position')) i = pastDesc(i + 1);      // that traffic is holding in position, not this one
      if (c === 'TRAFFIC/INSIGHT' && W(i, 'maintain') && W(i + 1, 'visual')) i = skip(i + 2, 'separation'); continue;
    }
    if (W(i, 'maintain') && W(i + 1, 'visual')) { cmds.push('VISSEP'); i = skip(i + 2, 'separation', 'from', 'with', 'the', 'that', 'traffic'); continue; }
    if (W(i, 'caution') && within(i, 2, 'turbulence') > 0) { cmds.push('CWT'); i = within(i, 2, 'turbulence') + 1; if (W(i, 'following', 'behind', 'from', 'departing', 'landing', 'heavy', 'super', 'a', 'the')) i = pastDesc(i); continue; }
    if (W(i, 'approved') && !W(i - 1, 'change', 'frequency')) { approved = true; i++; continue; }
    if (W(i, 'land') && toks[i + 1] && toks[i + 1].w !== undefined && DIRW[toks[i + 1].w] && !W(i - 1, 'to') && !heardCleared) { rog = true; i += 2; continue; }   // "landing south"
    if (W(i, 'time') && (W(i + 1, 'now') || num(i + 1))) { rog = true; i = numsFrom(skip(i + 1, 'now', 'is')); if (W(i, 'zulu')) i++; continue; }
    // "ground point niner", "tower one two three point niner": the frequency change without the word contact
    { const f = skip(i + 1, 'frequency', 'on');
      if (W(i, 'ground', 'departure', 'tower') && !W(i - 1, 'contact', 'monitor') && (W(f, 'point') || (num(f) && (W(f + 1, 'point') || toks[f].n.length >= 3 || (num(f + 1) && num(f + 2)))))) { cmds.push(W(i, 'tower') ? 'TO' : 'FC'); i = numsFrom(f); continue; } }
    if (x.r) { rwy = x.r; i++; if (W(i, 'shortened')) { rog = true; i++; } if (W(i, 'at')) { const r = atName(i + 1); if (r) { at = r.nm; i = r.i; } } continue; }
    if ((W(i, 'go') || W(i, 'going')) && W(i + 1, 'around')) { cmds.push('GA'); i += 2; continue; }
    if (W(i, 'cleared')) {
      // "cleared to land", "cleared for takeoff" and the ways they come out: the word that matters within the next few
      const land = within(i, 4, 'land'), tko = within(i, 4, 'takeoff', 'departure', 'roll');
      if (land > 0 && (tko < 0 || land < tko)) { cmds.push('CL'); i = land + 1; continue; }
      if (tko > 0) { cmds.push('CTO'); i = tko + 1; continue; }
      if (within(i, 3, 'cross', 'taxi', 'push') < 0) { heardCleared = true; }
      i++; continue;
    }
    if (W(i, 'line') && within(i, 3, 'wait') > 0) { cmds.push('LUAW'); i = within(i, 3, 'wait') + 1; continue; }
    if (W(i, 'position') && W(i + 1, 'and') && W(i + 2, 'hold')) { cmds.push('LUAW'); i += 3; continue; }
    if (t.role === 'dep' && t.phase === 'takeoff' && W(i, 'traffic') && within(i, 4, 'hold') > 0) { rog = true; i = pastDesc(within(i, 4, 'hold') + 1); continue; }
    if ((W(i, 'hold') && W(skip(i + 1, 'your', 'in'), 'position')) || W(i, 'stop')) { cmds.push('HP'); i = W(i, 'stop') ? i + 1 : skip(i + 1, 'your', 'in') + 1; continue; }
    if ((W(i, 'hold') && W(i + 1, 'short')) || (W(i, 'short') && W(i + 1, 'of') && !W(i - 1, 'hold'))) {
      let j = skip(i + (W(i, 'hold') ? 2 : 1), 'of', 'runway', 'taxiway', 'the', 'at'); let what = null;
      if (toks[j] && toks[j].r) { what = toks[j].r; j++; if (W(j, 'at', 'on')) { const q = atName(skip(j + 1, 'the', 'taxiway')); if (q) { if (taxi && twyReadings(taxi.L)[0].slice(-1)[0] !== q.nm) taxi.L.push(...q.nm); j = q.i; } } } else { const r = letters(j); if (r.L.length) { what = twyReadings(r.L)[0][0]; j = r.i; } }
      let area = ''; if (W(j, 'ils', 'critical') || (W(j, 'i') && W(j + 1, 'l'))) { const n = within(j, 4, 'area'); if (n > 0) { area = 'ILS'; j = n + 1; if (!what && (t.rwy || t._hsRwy)) what = t._hsRwy ? t._hsRwy.ids[0] : t.rwy; } } else if (what && RWYEND[what] && W(j, 'approach', 'departure') && !num(j + 1)) { area = W(j, 'approach') ? 'APP' : 'DEP'; j = skip(j + 1, 'area'); }
      if (what) { if (taxi && !area) taxi.extra.push('HS', what); else { if (taxi) late.push(`HS ${what} ${area}`); else cmds.push('HS ' + what + (area ? ' ' + area : '')); } }
      i = j; continue;
    }
    // "hold", "hold there", and "hold" with a runway or taxiway after it when "short of" was lost
    if (W(i, 'hold')) { const j = skip(i + 1, 'of', 'runway', 'taxiway', 'the', 'at'), r = toks[j] && toks[j].r ? { w: toks[j].r, j: j + 1 } : (() => { const q = j > i + 1 || (toks[j] && toks[j].w && toks[j].w.length > 2) ? letters(j) : { L: [] }; return q.L.length ? { w: twyReadings(q.L)[0][0], j: q.i } : null; })();
      if (r) { if (taxi) taxi.extra.push('HS', r.w); else cmds.push('HS ' + r.w); i = r.j; } else { cmds.push('HP'); i = skip(i + 1, 'there', 'here', 'up', 'please'); } continue; }
    if (W(i, 'cross')) { const j = skip(i + 1, 'runway', 'the', 'at', 'of'); if (toks[j] && toks[j].r) { let n = j; for (;;) { if (taxi) taxi.extra.push('X', toks[n].r); else cmds.push('X ' + toks[n].r); n++; if (W(n, 'at')) { const a = atName(n + 1); if (a) n = a.i; } const m = skip(n, 'and', 'then', 'runway'); if (m > n && W(n, 'and') && toks[m] && toks[m].r && !W(m + 1, 'cleared', 'line', 'hold')) { n = m; continue; } break; } i = n; continue; } i++; continue; }
    if (W(i, 'continue') && W(i + 1, 'to') && W(skip(i + 2, 'the', 'your'), 'ramp', 'gate', 'parking', 'terminal', 'hardstand', 'hardstands') && (early || ['ready', 'clear', 'taxi', 'holding', 'exit', 'rollout'].includes(t.phase))) { i++; continue; }      // "proceed to the gate via ..."
    if (W(i, 'continue')) { const cj = skip(i + 1, 'taxi', 'straight', 'ahead', 'down', 'on', 'onto', 'via', 'along', 'taxiway'); if (cj > i + 1 && (t.ops || t.phase !== 'final')) { const r = letters(cj); if (r.L.length) { taxi = { cv: !!t.ops || !!t.taxiSpec || !['ready', 'clear', 'holding'].includes(t.phase), L: r.L, extra: [], dest: null }; i = destAfter(r.i); continue; } } cmds.push('C'); i = skip(i + 1, 'taxi'); continue; }
    if (W(i, 'push')) { let j = skip(i + 1, 'back', 'approved', 'is'), dir = ''; if (W(j, 'tail', 'facing', 'face')) { j++; if (toks[j] && toks[j].w && DIRW[toks[j].w]) { dir = DIRW[toks[j].w]; j++; } } if (W(j, 'not', 'denied') || (W(j, 'on') && W(j + 1, 'hold'))) { cmds.push('HP PUSH'); i = skip(j, 'not', 'denied', 'on', 'hold', 'approved', 'available', 'yet', 'at', 'this', 'time'); continue; } cmds.push('PUSH' + (dir ? ' ' + dir : '')); i = j; continue; }
    // the frequency by itself: "monitor 19 1", "contact 123.9", "over to point niner"
    if (W(i, 'contact', 'monitor') || (W(i, 'switch', 'over', 'go', 'change') && W(i + 1, 'to'))) {
      const mon = W(i, 'monitor'), j = skip(W(i, 'contact', 'monitor') ? i + 1 : i + 2, 'frequency', 'on', 'now', 'him', 'them'), fq = num(j) || W(j, 'point') ? freqHeard(toks, j) : null;
      if (fq) { cmds.push(fq.k + (mon ? ' MON' : '') + (fq.k === 'TO' ? ' ' + fq.f : '')); i = fq.i; continue; }
    }
    // "contact departure", "contact New York departure one three five point niner", "over to Kennedy tower": the facility's name and the frequency are optional
    if (W(i, 'contact', 'monitor', 'call') || (W(i, 'switch', 'over', 'go', 'change') && W(i + 1, 'to'))) {
      const said = W(i, 'contact', 'monitor'); let j = said || W(i, 'call') ? i + 1 : i + 2, ny = false;
      while (W(j, ...DEP_WORDS, ...RN_WORDS, 'the', 'to', 'over', 'now', 'with', 'on')) { if (W(j, DEP_WORDS[DEP_WORDS.length - 1])) ny = true; j++; }
      const k = W(j, 'tower') ? 'TO' : W(j, 'ground', 'departure', 'approach', 'ramp') ? 'FC' : ny ? 'FC' : '';     // "contact New York" is departure
      if (k && W(j, 'ramp')) { cmds.push('RAMPQ'); i = j + 1; while (i < toks.length && !W(i, 'then', 'taxi', 'hold', 'cross', 'monitor', 'contact', 'continue')) i++; continue; }
      if (k) { const q = freqHeard(toks, skip(j + 1, 'frequency', 'on')); cmds.push(k + (W(i, 'monitor') && k !== '' && !W(j, 'departure', 'approach') && !ny ? ' MON' : '') + (k === 'TO' && q && q.k === 'TO' ? ' ' + q.f : '')); i = numsFrom(skip(W(j, 'tower', 'ground', 'departure', 'approach', 'ramp') ? j + 1 : j, 'frequency', 'on', 'control')); continue; }
      if (said) { i += 2; continue; }
    }
    if (t.role === 'arr' && t.phase === 'final' && W(i, 'follow', 'behind')) { rog = true; i = pastDesc(i + 1); continue; }      // 3-10-6: a sequence, not a taxi instruction
    if ((W(i, 'give') && W(i + 1, 'way')) || W(i, 'follow') || (W(i, 'behind') && !W(i - 1, 'from'))) {
      const fol = W(i, 'follow'), j = skip(i + (fol || W(i, 'behind') ? 1 : 2), 'to', 'the', 'that', 'a', 'an', 'your', 'first', 'company', 'heavy'), o = spokenCallsign(toks.slice(j));
      const said = (toks.text || toks.slice(i).map(x => x.w || x.n || '').join(' ')), at = said.toLowerCase().search(/follow|give way|behind/), desc = (at >= 0 ? said.slice(at).replace(/^(follow|give way( to)?|behind)/i, '') : said).replace(/\b(then|and)? ?(taxi|via|hold short|cross|caution|contact|monitor)\b.*$/i, ''), sure = o && o.t !== t && (o.ns === 1 || !typeSaid(desc)), who = (sure && o.t) || describedTraffic(t, desc, true);
      if (!who && fol && toks.slice(i).some((y, q) => W(i + q, 'monitor', 'contact', 'cross', 'taxi', 'via', 'hold'))) { noFol = true; let n = i + 1; while (n < toks.length && !W(n, 'taxi', 'via', 'hold', 'cross', 'contact', 'monitor')) n++; i = n; continue; }      // it does the rest, and says that it does not see that one
      if (!who) { cmds.length = 0; taxi = null; after = null; cmds.push('NOTFC'); break; }          // no such aircraft: the pilot asks again, and does not go on the rest of it
      if (fol) cmds.push('FOL ' + who.cs); else after = 'GW ' + who.cs;
      // a route or a hold short said after it is still heard
      let n = i + 1; while (n < toks.length && !W(n, 'taxi', 'via', 'hold', 'cross', 'then', 'contact', 'monitor')) n++; i = n; continue;
    }
    if (W(i, 'taxi', 'via') || (W(i, 'to') && W(skip(i + 1, 'the', 'your'), 'ramp', 'gate', 'parking', 'terminal', 'hardstand', 'hardstands') && (early || ['ready', 'clear', 'taxi', 'holding', 'exit', 'rollout'].includes(t.phase)))) {
      taxi = taxi || { L: [], extra: [], dest: null };
      let j = W(i, 'to') ? i : i + 1;
      if (W(i, 'taxi', 'to') && W(j, 'to')) {
        j = skip(j + 1, 'the', 'your', 'runway');
        if (W(j, 'ramp', 'gate', 'parking', 'terminal', 'hardstand', 'hardstands')) { taxi.dest = 'RAMP'; j++; if (W(j - 1, 'terminal') && toks[j] && toks[j].w && isPax(HEARD_LETTER[toks[j].w])) { taxi.dest = HEARD_LETTER[toks[j].w]; j++; } else if (W(j - 1, 'terminal') && toks[j] && toks[j].n !== undefined) { if (GATES['T' + +toks[j].n]) taxi.dest = 'T' + +toks[j].n; j++; } }
        else if (toks[j] && toks[j].r) { rwy = toks[j].r; j++; if (W(j, 'shortened')) j++; if (W(j, 'at')) { const r = atName(j + 1); if (r) { at = r.nm; j = r.i; } } }
      }
      if (W(j, 'via')) j++;
      if (W(i, 'via') || j > i + 1 || true) { const r = letters(j); if (r.L.length) { taxi.L = taxi.L.concat(r.L); j = r.i; } }
      i = destAfter(j); continue;
    }
    // A route given without "taxi" or "via", the way ground mostly says it: "Bravo, Kilo Echo to the ramp", "left on Bravo, right
    // Kilo Delta", "join Alpha, then November Alpha", and the same in front of "taxi to the ramp". Only for an aircraft on the
    // ground that can be given a route, and only when it is plainly a route: a turn word, a destination or a hold short with it,
    // two taxiways or more, or a taxi instruction already begun.
    if ((early || ['ready', 'clear', 'taxi', 'holding', 'exit', 'rollout'].includes(t.phase)) && !(taxi && taxi.cv)) {
      const turnW = W(i, 'turn', 'left', 'right', 'join'), r = (turnW || (x.w !== undefined && heardLetter(x.w))) ? letters(skip(i, 'turn', 'left', 'right', 'on', 'onto', 'join', 'make', 'a', 'the', 'taxiway', 'then', 'and')) : null;
      if (r && r.L.length) {
        const names = twyReadings(r.L)[0], j2 = skip(r.i, 'to', 'the', 'your', 'into');
        if (names.every(n => TWY_NAMES.has(n)) && (turnW || taxi || names.length >= 2 || W(j2, 'ramp', 'gate', 'parking', 'terminal') || (W(r.i, 'hold') && W(r.i + 1, 'short')) || W(r.i, 'short') || (t.role === 'arr' && toks[skip(r.i, 'runway')] && toks[skip(r.i, 'runway')].r))) {
          taxi = taxi || { L: [], extra: [], dest: null }; taxi.L = taxi.L.concat(r.L); i = destAfter(r.i); continue;
        }
      }
    }
    i++;
  }
  // which way to turn onto each taxiway, where it was said: "right on Bravo", "left Kilo Echo", "right turn on Alpha"
  { const T = {}; let dir = null, L = []; const flush = () => { if (dir && L.length) { const nm = twyReadings(L)[0][0]; if (nm && !T[nm]) T[nm] = dir; } L = []; };
    for (let i = k; i < toks.length; i++) { const w = toks[i].w; if (w === 'left' || w === 'right') { flush(); dir = w === 'left' ? 'L' : 'R'; continue; } if (!dir) continue; if (w === 'a' && !L.length && W(i + 1, 'left', 'right', 'turn')) continue; if (!L.length && w !== undefined && ['turn', 'on', 'onto', 'at', 'the', 'taxiway', 'to'].includes(w)) continue;
      const l = w !== undefined ? heardLetter(w) : toks[i].n !== undefined && L.length ? String(+toks[i].n) : null; if (l && L.length < 2) L.push(l); else { flush(); if (toks[i].r && !L.length) T['@' + toks[i].r] = dir; dir = null; } }
    flush(); t.saidAt = S.t; t.saidTurns = Object.keys(T).length ? T : null; }
  if (after) cmds.push(after);
  if (heardCleared && !taxi && !cmds.some(c => c === 'CL' || c === 'CTO' || /^(X|VAC|EX|GA|HP|HS|CTC|LUAW)\b/.test(c))) {
    // "cleared" and a runway but the rest lost: for an arrival on final it can only be the landing clearance, and for
    // a departure at its runway only the takeoff
    if (t.role === 'arr' && t.phase === 'final' && (!rwy || rwy === t.rwy)) cmds.push('CL');
    else if (t.role === 'dep' && (!rwy || rwy === t.rwy) && (t.phase === 'lined' || t.phase === 'lineup' || t.phase === 'holding' || (t.stopReason && t.stopReason.startsWith('hs:') && t.stopReason.includes(t.rwy)))) cmds.push('CTO');
  }
  // one answer for a delay and the hold said with it; a ground stop by itself is a hold, one mentioned with a taxi route or the like is not
  if (dly.k || dly.m || dly.z) { const at = cmds.findIndex(c => /^HP\b/.test(c)), other = taxi || cmds.some(c => !/^(HP|STBY|NOOP)\b/.test(c)), own = dly.k === 'GS' || dly.k === 'GATE';
    if (!cmds.some(c => c.startsWith('EDCT')) || dly.k === 'GATE') { if (own && at >= 0) cmds = cmds.filter(c => !/^HP\b/.test(c)); cmds.push(['DLY', dly.k || '-', dly.m || '-', dly.z || '-', ...(own && (at >= 0 || !other) ? ['HOLD'] : [])].join(' ')); } }
  { const h = cmds.filter(c => /^HP( PUSH)?$/.test(c)); if (h.length > 1) { const keep = h.includes('HP PUSH') ? 'HP PUSH' : 'HP', n = cmds.findIndex(c => /^HP( PUSH)?$/.test(c)); cmds = cmds.filter((c, i) => i === n || !/^HP( PUSH)?$/.test(c)); cmds[n] = keep; } }
  if (!cmds.length && !taxi && !heardCleared) { if (approved) cmds.push('APPROVED'); else if (rog) cmds.push('ROGER'); else if (ack) cmds.push('NOOP'); }
  if (taxi && t.phase === 'taxi' && t.taxiSpec && !taxi.cv && !taxi.L.length && !taxi.dest && !rwy) {      // "taxi without delay", "taxi behind the ...": it has its route, and keeps it
    for (let n = 0; n < taxi.extra.length; n += 2) cmds.unshift(taxi.extra[n] + ' ' + taxi.extra[n + 1]); if (!cmds.some(c => /^(GW|FOL|HP|C)\b/.test(c))) cmds.unshift('C'); taxi = null; }
  if (taxi) {
    const reads = twyReadings(taxi.L).map(r => r.map(n => n.replace('@', '')));
    { const r1 = reads[0].length === 1 && !taxi.dest && !rwy && findRwy(reads[0][0]); if (r1 && goesAlong(t, r1) && !clearedFor(t, r1)) { cmds.unshift('ON ' + reads[0][0]); for (let n = 0; n < taxi.extra.length; n += 2) cmds.push(taxi.extra[n] + ' ' + taxi.extra[n + 1]); cmds.push(...late); return cmds; } }
    if (taxi.cv && t.tow && SAID_STAND) cmds.unshift(['T', 'STAND/' + SAID_STAND, ...reads[0], ...taxi.extra].join(' '));
    else if (taxi.cv) cmds.unshift(['CV', ...reads[0], ...taxi.extra].join(' '));
    else {
      const dest = t.tow ? (SAID_STAND ? 'STAND/' + SAID_STAND : 'HANGAR') : taxi.dest || (rwy ? rwy + (at ? '@' + at : '') : t.role === 'arr' || t.goBack ? 'RAMP' : t.rwy || '');
      t.noDestAt = !taxi.dest && !rwy && t.role === 'arr' && !t.tow ? S.t : -1;
      let pick = twyLikely(reads);
      if (reads.length > 1 && ['ready', 'clear', 'holding', 'taxi', 'exit', 'rollout'].includes(t.phase)) for (const names of reads) {   // the reading that makes a route that joins up
        try { const spec = parseTaxiDest(t, dest); if (spec.err) break; Object.assign(spec, parseTaxiTokens([...names, ...taxi.extra])); if (!spec.err && !buildTaxi(t, spec).err) { pick = names; break; } } catch (e) { break; }
      }
      pick = pick.filter((n, i) => n !== pick[i - 1]); t.progAt = !taxi.dest && !rwy && t.role === 'dep' && !t.tow ? S.t : -1;
      if (dest) cmds.unshift(['T', dest, ...pick, ...taxi.extra].join(' '));
    }
  }
  if (t.phase === 'rollout' && cmds.length > 1) { const n = cmds.indexOf('C'); if (n >= 0) cmds.splice(n, 1); }
  cmds.push(...late); if (noFol) cmds.push('NOTFC'); if (cmds.includes('CLUAW')) for (let n = cmds.length - 1; n >= 0; n--) if (/^(HP|LUAW|HS)\b/.test(cmds[n])) cmds.splice(n, 1);
  // one crossing at a time (3-7-2): the crew takes the first and says it will hold short for the next
  { let n = 0; for (let j = 0; j < cmds.length; j++) { if (/^X \d/.test(cmds[j])) { if (n++) cmds[j] = cmds[j].replace('X ', 'X2 '); continue; }
      if (!/^(T|CV) /.test(cmds[j])) continue; const w = cmds[j].split(' '), o = [w[0]], more = []; for (let q = 1; q < w.length; q++) { if (w[q] === 'X' && w[q + 1] && isRwyTok(w[q + 1])) { if (n++) more.push('X2 ' + w[q + 1]); else o.push('X', w[q + 1]); q++; } else o.push(w[q]); } cmds[j] = o.join(' '); cmds.push(...more); if (more.length) break; } }
  return cmds;
}
// A transmission that takes something back, by vice's rules:
//   "..., disregard" on its own at the end: nothing is carried out and nobody answers; "... disregard, <instruction>": only what follows counts
//   "correction ..." or "negative ..." at the start: amends the last instruction, to the same aircraft or the one named; named to another
//     one, what the first was told is taken back
//   "... correction ..." in the middle: what follows replaces that part
//   "that was not for you", "negative, that was for ...": the last transmission is taken back, silently
const SAID_LAST = { t: null, cmds: [], undo: null, at: -999 };
const FILLER = /^(uh|um|er|and|that|this|the|my|last|please|sorry|it|instruction|transmission|clearance|okay|ok|now|there|sir|all|of|no|oh|just|previous|thanks|ground|tower|kennedy)$/;
const saidWords = text => text.replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/\b(this|dis|the) ?regard(ed|s|ing)?\b/gi, 'disregard').replace(/\bdisregard(ed|s|ing)\b/gi, 'disregard').replace(/\bcorrections\b/gi, 'correction').replace(/[^A-Za-z0-9' .\-]+/g, ' ').split(/\s+/).filter(Boolean);
const isBare = w => !w.some(x => !FILLER.test(x.toLowerCase().replace(/[^a-z0-9]/g, '')));
const lead_ = w => { let i = 0; while (i < w.length && /^(uh|um|er|and|oh|okay|ok|sorry)$/i.test(w[i].replace(/[^A-Za-z]/g, ''))) i++; return w.slice(i); };
const wordIs = (x, ...ws) => ws.includes((x || '').toLowerCase().replace(/[^a-z]/g, ''));
// the parts of a taxi command: destination, taxiways, and what is said about runways and holding short
function taxiParts(c) { const w = c.split(' '), o = { head: w[0], dest: w[0] === 'CV' ? null : w[1], via: [], extra: [] }; let k = w[0] === 'CV' ? 1 : 2; for (; k < w.length; k++) { if ((w[k] === 'HS' || w[k] === 'X') && w[k + 1]) { o.extra.push([w[k], w[++k]]); } else o.via.push(w[k]); } return o; }
const taxiJoin = o => [o.head, ...(o.dest === null ? [] : [o.dest]), ...o.via, ...o.extra.flat()].join(' ');
// what was said after "correction", put into what was said before it
function mendCommands(t, before, words) {
  const raw = words.join(' '), tk = spokenTokens(raw), low = raw.toLowerCase(), hasVia = /\b(via|taxi|to the|to your)\b/.test(low), ti = before.findIndex(c => /^(T|CV) /.test(c)), old = ti >= 0 ? taxiParts(before[ti]) : null, first = tk.find(x => !(x.w && /^(to|the|runway|make|that|via|on|at|its|it's)$/.test(x.w)));
  let after = spokenCommands(t, tk, 0).filter(c => c !== 'NOOP');
  // only a runway: it replaces the runway in the last instruction that had one
  if (first && first.r && !/\b(taxi|via|cross|hold|cleared|line)\b/.test(low)) {
    for (let k = before.length - 1; k >= 0; k--) { const c = before[k];
      if (/^(X|HS|RWY) \d/.test(c)) { before[k] = c.split(' ')[0] + ' ' + first.r; return { all: before, now: [before[k]] }; }
      if (/^(T|CV) /.test(c)) { const o = taxiParts(c), nm = x => parseInt(x, 10), rx = o.extra.filter(e => /^\d/.test(e[1])), own = rx.find(e => nm(e[1]) === nm(first.r)), dst = /^\d/.test(o.dest || '') && nm(o.dest) === nm(first.r);      // the runway of that number, where one was said
        if (own) own[1] = first.r; else if (dst) o.dest = first.r + (o.dest.includes('@') ? '@' + o.dest.split('@')[1] : ''); else if (rx.length) rx[rx.length - 1][1] = first.r; else if (/^\d/.test(o.dest || '')) o.dest = first.r + (o.dest.includes('@') ? '@' + o.dest.split('@')[1] : ''); else continue; before[k] = taxiJoin(o); return { all: before, now: [before[k]] }; } }
  }
  if (!after.some(c => /^(T|CV) /.test(c)) && old && !after.length) { const t2 = spokenTokens('via ' + raw); after = spokenCommands(t, t2, 0).filter(c => /^(T|CV) /.test(c)); }
  if (!after.length) return null;
  const all = before.slice(), now = [];
  for (const c of after) {
    if (/^(T|CV) /.test(c) && old) { const n = taxiParts(c), saidDest = /\b(runway|ramp|gate|parking|terminal|hangar)\b/.test(low) || tk.some(x => x.r && !/\b(cross|short)\b/.test(low)); let m;
      if (!hasVia && !saidDest && n.via.length === 1 && old.via.length > 1) m = { ...old, via: [...old.via.slice(0, -1), n.via[0]] };      // one taxiway: it stands in for the last one said
      else m = { head: old.head === 'CV' && !saidDest ? 'CV' : 'T', dest: old.head === 'CV' && !saidDest ? null : saidDest ? n.dest : old.dest, via: n.via.length ? n.via : old.via, extra: n.extra.length ? n.extra : old.extra };
      if (m.head === 'T' && m.dest === null) m.dest = n.dest; all[ti] = taxiJoin(m); now.push(all[ti]); continue; }
    const k0 = c.split(' ')[0];
    if ((k0 === 'HS' || k0 === 'X') && old && old.extra.some(e => e[0] === k0)) { const o = taxiParts(all[ti]), e = o.extra.filter(z => z[0] === k0).pop(); e[1] = c.split(' ')[1]; all[ti] = taxiJoin(o); now.push(all[ti]); continue; }
    const j = all.findIndex(z => z.split(' ')[0] === k0); if (j >= 0) all[j] = c; else { if (all.length) all.pop(); all.push(c); } now.push(c);
  }
  return { all, now: [...new Set(now)] };
}
// what a transmission comes to: { cs, t, cmds, silent, undo } (undo: take back the last transmission first)
let SAID_STAND = null;      // the hard stand named to a tow
const standSaid = text => { const m = /\bhard ?stands?,? ?((?:[a-z]+|\d+[a-z]?|[a-z]\d+[a-z]?)(?:[ -](?:\d+[a-z]?|[a-z]+))?(?:[ -][a-z]+)?)/i.exec(text.replace(/[.,]/g, ' ').replace(/\s+/g, ' ')); if (!m) return null; let nm = '';
  for (const w of m[1].toLowerCase().split(/[ -]/)) { const l = /^[a-z]?\d+[a-z]?$/.test(w) ? w.toUpperCase() : HEARD_LETTER[w] || (/^[a-z]$/.test(w) ? w.toUpperCase() : NUMW[w] || (HEARD_TENS[w] ? HEARD_TENS[w] + '0' : '')); if (!l) break; nm = HEARD_TENS[w] === undefined && /\d0$/.test(nm) && /^\d$/.test(l) ? nm.slice(0, -1) + l : nm + l; } return nm || null; };
// The words as written first. Where they name nobody, or ask nothing, the same words by their sound
const saidNothing = m => !m.silent && (!m.t || !m.cmds.length);
function saidMeans(text) {
  const m = saidAsWritten(text); if (!saidNothing(m)) return m;
  let t = m.t, toks = null, k = 0, rest = null; const flat = unTug(text);
  if (!t) { const b = callsignBySound(flat); if (!b) return m; t = b.t; toks = b.toks; k = b.k; const c = spokenCommands(t, Object.assign(toks.map(x => ({ ...x })), { text: flat }), k); if (c.length) return { ...m, cs: t.cs, t, cmds: c }; }
  const ws = flat.trim().split(/\s+/); for (let i = Math.min(ws.length - 1, 9); i > 0; i--) if (/\d/.test(ws[i - 1]) || NUMW[ws[i - 1].toLowerCase().replace(/[^a-z]/g, '')] || HEARD_TENS[ws[i - 1].toLowerCase().replace(/[^a-z]/g, '')]) { const j = ws.slice(0, i).findIndex((w, q) => q && /\d|^[a-z]+$/i.test(w) && !(/\d/.test(w) || NUMW[w.toLowerCase().replace(/[^a-z]/g, '')] || HEARD_TENS[w.toLowerCase().replace(/[^a-z]/g, '')]) && ws.slice(0, q).some(v => /\d/.test(v) || NUMW[v.toLowerCase()])); rest = ws.slice(j > 0 ? j : i); break; }
  const said = phrasesBySound(rest || ws.slice(1)); if (said) { const tk = spokenTokens(said), c = spokenCommands(t, tk, 0).filter(x => (x !== 'GA' || t.role !== 'dep' || ['climb', 'goaround'].includes(t.phase)) && (!/^X /.test(x) || /\b(left|right)\b|\d\s?[LR]\b/i.test(text)))      /* never a crossing whose side was not heard */; if (c.length) return { ...m, cs: t.cs, t, cmds: c }; }
  return { ...m, cs: t.cs, t };
}
function saidAsWritten(text) { SAID_STAND = standSaid(text); text = unTug(text);
  let w = lead_(saidWords(text)), fix = false, undo = false; const last = SAID_LAST.t && S.targets.includes(SAID_LAST.t) && SAID_LAST.t.phase !== 'gone' ? SAID_LAST.t : null, none = { cs: null, t: null, cmds: [], silent: true, undo: false };
  // "Delta 123, negative, runway four left": the correction with the callsign in front of it
  { const i = w.findIndex(x => wordIs(x, 'negative')); if (i >= 1 && i <= 6 && w.length > i + 1 && !wordIs(w[i + 1], 'contact', 'radar', 'traffic', 'push', 'pushback')) { const pre = spokenTokens(w.slice(0, i).join(' ')), c = spokenCallsign(pre); if (c && c.k >= pre.length) w = ['negative', ...w.slice(0, i), ...w.slice(i + 1)]; } }
  if (wordIs(w[0], 'correction')) { fix = true; w = lead_(w.slice(1)); }
  { const i = w.findIndex((x, k) => wordIs(x, 'not') && wordIs(w[k + 1], 'for') && wordIs(w[k + 2], 'you')); if (i >= 0) { const rest = lead_(w.slice(i + 3)); if (isBare(rest)) return { ...none, undo: true }; undo = fix = true; w = rest; } }
  if (wordIs(w[0], 'negative', 'no') && w.length > 1 && !wordIs(w[1], 'delay', 'factor', 'longer', 'push', 'pushback')) {
    let r = lead_(w.slice(1)); let k = 0; while (wordIs(r[k], 'that', 'thats')) k++;
    if (wordIs(r[k], 'was') && wordIs(r[k + 1], 'for')) { undo = true; r = r.slice(k + 2); const who = spokenCallsign(spokenTokens(r.join(' '))); if (!who) return { ...none, undo: true }; const tk = spokenTokens(r.join(' ')), c = spokenCommands(who.t, tk, spokenCallsign(tk).k).filter(x => x !== 'NOOP'); return { cs: who.t.cs, t: who.t, cmds: c, silent: !c.length, undo: true }; }
    fix = true; w = wordIs(r[0], 'correction') ? lead_(r.slice(1)) : r;
  }
  if (!w.length || (fix && isBare(w))) return { ...none, undo };
  let mark = -1; for (let k = 0; k < w.length; k++) if (wordIs(w[k], 'disregard', 'correction')) mark = k;
  if (mark >= 0) {      // taken back part way through; the last such word settles it
    const word = wordIs(w[mark], 'disregard') ? 'disregard' : 'correction', pre = w.slice(0, mark), post = lead_(w.slice(mark + 1)), preT = spokenTokens(pre.join(' ')), who = spokenCallsign(preT);
    if (word === 'disregard' && isBare(post)) { const said = who ? spokenCommands(who.t, preT, who.k).filter(c => c !== 'NOOP') : []; return { ...none, cs: who ? who.t.cs : null, t: who ? who.t : null, undo: !said.length && (!who || who.t === last) && S.t - SAID_LAST.at < 45 && (who ? preT.length <= who.k + 1 : isBare(pre)) }; }
    const postT = spokenTokens(post.join(' ')), who2 = post.length ? spokenCallsign(postT) : null;
    if (who2 && who2.k > 0 && (!who || who2.t !== who.t || postT.length > who2.k)) { const near = postT.slice(0, who2.k).every(x => x.n !== undefined || x.w !== undefined); if (near) { const c = spokenCommands(who2.t, postT, who2.k).filter(x => x !== 'NOOP'); return { cs: who2.t.cs, t: who2.t, cmds: c, silent: false, undo }; } }
    const t = who ? who.t : last; if (!t) return { ...none, undo };
    const before = who ? spokenCommands(t, preT, who.k).filter(c => c !== 'NOOP') : spokenCommands(t, preT, 0).filter(c => c !== 'NOOP');
    if (word === 'disregard') { before.pop(); const c = spokenCommands(t, postT, 0).filter(x => x !== 'NOOP'); return { cs: t.cs, t, cmds: [...before, ...c], silent: false, undo }; }
    if (isBare(post)) return { cs: t.cs, t, cmds: before, silent: false, undo };
    const m = mendCommands(t, before, post); return { cs: t.cs, t, cmds: m ? m.all : before, silent: false, undo };
  }
  const toks = spokenTokens(fix || undo ? w.join(' ') : text), who = spokenCallsign(toks);
  if (fix && (!who || (who.nm !== undefined && who.nm < 0.2))) {      // nobody named: the one spoken to last
    if (!last) return none; const m = mendCommands(last, SAID_LAST.cmds.slice(), w); return { cs: last.cs, t: last, cmds: m ? m.now : [], silent: false, undo };
  }
  if (!who) return { cs: null, t: null, cmds: [], silent: false, undo };
  if (fix) { const rest = w.join(' '), c0 = spokenCommands(who.t, toks, who.k).filter(c => c !== 'NOOP');
    if (who.t === last && !undo) { const tail = toks.slice(who.k).map(x => x.w || x.r || x.n || '').join(' ').replace(/\b(\d{1,2})([LRC])\b/g, (m, a, b) => `${a} ${b === 'L' ? 'left' : b === 'R' ? 'right' : 'center'}`), m = mendCommands(last, SAID_LAST.cmds.slice(), tail.split(' ').filter(Boolean)); return { cs: last.cs, t: last, cmds: m ? m.now : c0, silent: false, undo }; }
    return { cs: who.t.cs, t: who.t, cmds: c0, silent: false, undo: undo || (!!last && who.t !== last && c0.length > 0) }; }
  return { cs: who.t.cs, t: who.t, cmds: spokenCommands(who.t, toks, who.k), silent: false, undo };
}
// Taking back what the last transmission did. The aircraft stays where it is; what it was told goes back to how it was. One that has
// already moved off keeps to the pavement it is on and stops there.
const UNDO_KEEP = new Set(['lastSaid', 'pos', 'hdg', 'gs', 'alt', 'hist', 'trail', 'tid', 'cs', 'type', 'al', 'cat', 'vstrip', '_h', '_sw', '_swT']);
function undoSnap(t) { const o = {}; for (const k of Object.keys(t)) if (!UNDO_KEEP.has(k)) { const v = t[k]; o[k] = Array.isArray(v) ? v.slice() : v instanceof Set ? new Set(v) : v; } return { t, o, pos: t.pos.slice(), phase: t.phase }; }
function undoLast() {
  const U = SAID_LAST.undo; SAID_LAST.undo = null; if (!U || !S.targets.includes(U.t) || U.t.phase === 'gone') return false; const t = U.t; dropCalls(t.cs); SAID_LAST.cmds = [];
  const settled = t.phase !== U.after && t.phase !== U.phase;      // it has gone on to something else since
  if (settled || ['takeoff', 'climb'].includes(t.phase)) return false;
  if (V.dist(t.pos, U.pos) > 120 && ['taxi', 'push'].includes(t.phase) && !['final', 'rollout'].includes(U.phase)) {
    if (U.phase === 'taxi' && U.o.taxiSpec) { const sp = { ...U.o.taxiSpec, via: [], holds: U.o.holdShorts || [], cross: [...(U.o.crossCleared || [])] }; let r = null; try { r = buildTaxi(t, sp); } catch (e) { r = null; } if (r && !r.err) { applyTaxi(t, sp, r); return true; } }
    if (t.phase === 'taxi') t.hold = true; return true; }
  for (const k of Object.keys(t)) if (!UNDO_KEEP.has(k) && !(k in U.o)) delete t[k];
  for (const k of Object.keys(U.o)) t[k] = U.o[k]; t._net = null; return true;
}
// understanding only, for tests: who was called and what the commands would be
function hearDry(text) { const m = saidMeans(text); return { cs: m.cs, cmds: m.cmds, silent: m.silent, undo: m.undo }; }
// the whole thing: text in, commands carried out
// What was heard and what was made of it, for the last 300 transmissions: "Copy the speech log" in Settings puts it on the clipboard.
function sttLog(text, cs, cmds, fb) { const L = STT.log || (STT.log = []); L.push({ t: Math.round(S.t), heard: text, also: STT.also || '', by: STT.engine || '', cs, cmds, fb: fb || [], on: S.targets.filter(x => x.cs && x.tagged && x.phase !== 'gone' && x.role !== 'veh').map(x => x.cs + ':' + x.phase).join(' ') }); if (L.length > 300) L.shift(); }
// "Delta 12, American 34, JetBlue 56, cross runway 22 right": the aircraft named one after another before the instruction, and what each is told
function groupSaid(text) {
  let toks = spokenTokens(unTug(text)); const G = [];
  while (toks.length && G.length < 8) { while (toks[0] && toks[0].w && ['and', 'also', 'then', 'uh', 'um'].includes(toks[0].w)) toks = toks.slice(1);
    const n = toks.findIndex(x => x.n !== undefined); if (n < 1 || n > 4) break; const who = spokenCallsign(toks); if (!who || G.includes(who.t) || !(who.ns >= 0.6 && who.fit > (G.length ? 0.7 : 0.45))) break; G.push(who.t); toks = toks.slice(who.k); }
  if (G.length < 2 || !toks.length) return null; toks.text = text;
  return G.map(t => ({ cs: t.cs, t, cmds: spokenCommands(t, Object.assign(toks.map(x => ({ ...x })), { text }), 0), silent: false, undo: false }));
}
function hear(text, one) {
  answered();
  if (MP.client) { STT.last = text; STT.lastCmd = ''; showStt(); S.radio.push({ t: S.t, from: 'YOU', text, you: true, ctl: MP.id }); renderRadio(); MP.tell({ k: 'say', text }); return { cs: null, cmds: [] }; }
  if (!one && !/\b(disregard|correction|not for you)\b/i.test(text)) { const G = groupSaid(text); if (G) {
    S.radio.push({ t: S.t, from: 'YOU', text, you: true, ctl: MP.ctl || 'host' }); if (S.radio.length > 150) S.radio.shift(); renderRadio();
    const fb = [], did = [], out = G.map(g => { const r = hear(text, g); if (feedback[0]) fb.push(feedback[0]); did.push(STT.lastCmd); return r; }); feedback[0] = fb.join(' / '); STT.lastCmd = did.join(' ; '); showStt(); return { cs: out[0].cs, cmds: out[0].cmds, group: out }; } }
  const said = one || saidMeans(text); let who = said.t ? { t: said.t, k: 0 } : null;
  // "last aircraft, say callsign again", "aircraft calling, state your callsign": the one that transmitted last answers
  if (!who && (/\b(say|state)\b.*\bcall ?sign\b/i.test(text) || /\bsay\b.*\bagain\b/i.test(text)) && S.lastTx) { const t = S.targets.find(x => x.cs === S.lastTx && x.phase !== 'gone'); if (t) who = { t, k: 0 }; }
  STT.last = text; STT.lastCmd = '';
  if (!one) { S.radio.push({ t: S.t, from: 'YOU', text, you: true, ctl: MP.ctl || 'host' }); if (S.radio.length > 150) S.radio.shift(); renderRadio(); }
  if (said.undo) undoLast();
  if (said.silent) { feedback[0] = ''; STT.lastCmd = said.undo ? 'taken back' : 'disregarded'; showStt(); sttLog(text, said.cs, [], [STT.lastCmd.toUpperCase()]); return { cs: said.cs, cmds: [], silent: true }; }
  if (!who) { feedback[0] = 'CALLSIGN NOT UNDERSTOOD'; showStt(); sttLog(text, null, [], ['CALLSIGN NOT UNDERSTOOD']); return { cs: null, cmds: [] }; }
  let cmds = said.t ? said.cmds : spokenCommands(who.t, spokenTokens(text), 0); const cs = who.t.cs;
  if (cmds.length === 1 && cmds[0] === 'NOOP') { feedback[0] = ''; STT.lastCmd = cs + ' (nothing asked)'; showStt(); return { cs, cmds: [] }; }
  cmds = cmds.filter(c => c !== 'NOOP');
  if (!cmds.length && !onFreq(cs)) { feedback[0] = 'NOT ON YOUR FREQUENCY'; STT.lastCmd = cs + ' (not on your frequency)'; showStt(); sttLog(text, cs, [], ['NOT ON YOUR FREQUENCY']); return { cs, cmds, off: true }; }      // it did not hear that at all
  if (!cmds.length) { REPLYING++; try { radio(cs, `Say again, ${cs}.`); } finally { REPLYING--; VOICE.clearAt = performance.now() + 1500; } STT.lastCmd = cs + ' ?'; showStt(); sttLog(text, cs, [], ['SAY AGAIN']); return { cs, cmds }; }
  const slip = !one && slipDue(who.t, cmds);
  if (slip && Math.random() < 0.4 && !(who.t.phase === 'final' && toGo(who.t) < 2 * NM)) { SLIP.next = S.t + 2400 + Math.random() * 3000; SAID_LAST.t = null; SAID_LAST.cmds = []; SAID_LAST.undo = null; feedback[0] = ''; STT.lastCmd = cs + ' (no answer)'; showStt(); sttLog(text, cs, [], ['NOT HEARD']); return { cs, cmds: [], missed: true }; }      // it did not hear: say it again
  { const U = undoSnap(who.t); SAID_LAST.t = who.t; SAID_LAST.cmds = cmds.slice(); SAID_LAST.at = S.t; SAID_LAST.undo = U; }
  // several instructions in one transmission get one readback, with the callsign once at the end
  const fb = []; RB_JOIN = { cs: null, parts: [], after: [], slip };
  { const m = /\b(your |the )?(gate|parking|stand|spot)\b/i.exec(text), T_ = /\bterminal (one|two|three|four|five|six|seven|eight|[1-8])\b/i.exec(text), D_ = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
    who.t.saidDest = /\bramp\b/i.test(text) ? 'the ramp' : T_ ? 'Terminal ' + (D_[T_[1].toLowerCase()] || T_[1]) : m ? (m[2].toLowerCase() === 'parking' ? 'parking' : 'the ' + m[2].toLowerCase()) : null; }
  try { for (const c of cmds) { const r = atc(cs + ' ' + c); if (r) fb.push(r); } }
  finally { who.t.saidDest = null; const j = RB_JOIN; RB_JOIN = null; rbLater(j); }
  if (SAID_LAST.undo) SAID_LAST.undo.after = who.t.phase;
  feedback[0] = fb.join(' / '); STT.lastCmd = cmds.map(c => cs + ' ' + c).join(' ; '); showStt();
  // the pilot heard it but cannot do it, and has said nothing: an answer, so the instruction is not repeated into silence
  if (fb.length === cmds.length && fb.some(f => /^(UNABLE|NOT (ON FINAL|AT A GATE|A DEPARTURE|LANDING|CLEARED)|ALREADY)/.test(f)) && (one || (S.radio[S.radio.length - 1] && S.radio[S.radio.length - 1].you))) { REPLYING++; try { radio(cs, `Unable, ${cs}.`); } finally { REPLYING--; } }
  sttLog(text, cs, cmds, fb);
  return { cs, cmds, fb };
}
const ON_MAC = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || navigator.userAgent || '');
// push to talk: Right Option on a Mac; Right Control elsewhere, because Alt on Windows opens the menu bar
const STT = { ok: false, installed: false, why: '', key: ON_MAC ? 'AltRight' : 'ControlRight', down: false, chunks: [], last: '', lastCmd: '', busy: false, capture: false };
try { const sv = JSON.parse(localStorage.getItem('asdex.stt') || '{}'); if (sv.key) STT.key = sv.key; if (sv.mic) STT.mic = sv.mic; } catch (e) { }
const KEY_NAME = { AltRight: ON_MAC ? 'Right Option' : 'Right Alt', AltLeft: ON_MAC ? 'Left Option' : 'Left Alt', ControlRight: 'Right Control', ControlLeft: 'Left Control', ShiftRight: 'Right Shift', ShiftLeft: 'Left Shift', MetaRight: ON_MAC ? 'Right Command' : 'Right Windows key', Backquote: '`', Space: 'Space', CapsLock: 'Caps Lock' };
pttBusy = () => STT.down || STT.busy;
function showStt() {
  const f = id => document.getElementById(id); if (!f('sttnote')) return;
  f('sttnote').textContent = !NATIVE || !NATIVE.stt ? 'Speaking to pilots is in the desktop app.' : STT.progress ? STT.progress : STT.ok ? 'Ready' + (STT.engine === 'vice' ? ', with vice\'s recognition model (Parakeet)' : (STT.engine === 'parakeet' ? ', with the standard Parakeet model' : ', with the small Whisper model, which mishears more') + (STT.viceWhy ? ' (vice\'s own is not in use: ' + STT.viceWhy + ')' : '')) + '. Hold the key, say the callsign and the instruction, let go.' + (STT.times ? ` Last time: understood in ${(STT.times[0] / 1000).toFixed(1)} s, answered in ${(STT.times[1] / 1000).toFixed(1)} s.` : '') : STT.installed ? (STT.why || 'Loading the recognition model...') : 'The recognition model is not on this computer yet (482 MB, from the sherpa-onnx releases on GitHub).';
  f('sttget').style.display = NATIVE && NATIVE.stt && (!STT.installed || STT.engine === 'whisper') && !STT.progress ? '' : 'none'; f('sttget').textContent = STT.engine === 'whisper' ? 'Download a better recognition model (482 MB)' : 'Download the recognition model';
  f('sttkey').textContent = STT.capture ? 'press a key...' : KEY_NAME[STT.key] || STT.key;
  f('sttlast').textContent = STT.last || '-'; f('sttcmd').textContent = STT.lastCmd || '-';
  const m = f('tmic'); if (m) { m.style.display = STT.down || STT.busy ? '' : 'none'; m.style.color = STT.down ? '#ff4d4d' : '#ffd84d'; }
}
const sttKeep = () => { try { localStorage.setItem('asdex.stt', JSON.stringify({ key: STT.key, mic: STT.mic || '' })); } catch (e) { } };
// The recording is made away from the thread that draws the display, so a busy moment there cannot cut pieces out of what you say, and with none
// of the system's noise or level processing, which makes a voice sound robotic to the recognizer. The model takes 16 kHz: the audio system converts it.
const MIC_WORK = 'registerProcessor("wigwag-mic",class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(512);this.n=0}process(i){const c=i[0]&&i[0][0];if(c)for(let k=0;k<c.length;k++){this.b[this.n++]=c[k];if(this.n===512){this.port.postMessage(this.b.slice());this.n=0}}return true}})';
function micClose() { const st = STT.stream; STT.stream = null; if (st) for (const t of st.getTracks()) t.stop(); if (STT.ctx) STT.ctx.close().catch(() => { }); STT.ctx = null; STT.pre = []; }
async function micOpen() {
  if (NATIVE.stt.mic && !(await NATIVE.stt.mic())) throw new Error('microphone access was refused');
  const want = id => ({ audio: { ...(id ? { deviceId: { exact: id } } : {}), channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  let st; try { st = await navigator.mediaDevices.getUserMedia(want(STT.mic)); } catch (e) { if (!STT.mic) throw e; st = await navigator.mediaDevices.getUserMedia(want('')); }      // the one picked is not plugged in: the system's own choice
  const C = new AudioContext({ sampleRate: 16000 }), src = C.createMediaStreamSource(st), mute = C.createGain(), keep = Math.round(0.35 * C.sampleRate); mute.gain.value = 0; mute.connect(C.destination); STT.pre = [];
  const got = c => { if (STT.down) STT.chunks.push(c); else { STT.pre.push(c); let n = STT.pre.reduce((a, x) => a + x.length, 0); while (n - STT.pre[0].length >= keep) n -= STT.pre.shift().length; } };
  try { const u = URL.createObjectURL(new Blob([MIC_WORK], { type: 'text/javascript' })); await C.audioWorklet.addModule(u); URL.revokeObjectURL(u); const w = new AudioWorkletNode(C, 'wigwag-mic'); w.port.onmessage = e => got(e.data); src.connect(w); w.connect(mute); STT.how = 'worklet'; }
  catch (e) { const w = C.createScriptProcessor(4096, 1, 1); w.onaudioprocess = e => got(new Float32Array(e.inputBuffer.getChannelData(0))); src.connect(w); w.connect(mute); STT.how = 'script'; }
  const tr = st.getAudioTracks()[0]; tr.onended = () => { if (STT.stream === st) micClose(); };      // unplugged: opened afresh the next time
  Object.assign(STT, { stream: st, ctx: C, micName: tr.label, micRate: (tr.getSettings && tr.getSettings().sampleRate) || 0 }); micList();
}
async function micList() {
  const el = document.getElementById('sttmic'); if (!el || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  const L = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'audioinput' && d.deviceId && !['default', 'communications'].includes(d.deviceId));
  el.textContent = ''; for (const [id, name] of [['', 'The system microphone'], ...L.map((d, i) => [d.deviceId, d.label || 'Microphone ' + (i + 1)])]) { const o = el.ownerDocument.createElement('option'); o.value = id; o.textContent = name; o.selected = id === (STT.mic || ''); el.appendChild(o); }
  micNote();
}
function micNote() {
  const n = document.getElementById('micnote'); if (!n) return; const say = [];
  if (STT.micName) say.push('Using ' + STT.micName + '.');
  if (/hands[- ]?free|\bHFP\b|\bAG Audio\b/i.test(STT.micName || '') || (STT.micRate && STT.micRate <= 16000)) say.push('This is a headset in phone quality. While its microphone is open, everything you hear through it sounds robotic. Pick another microphone here, such as the one in the computer, and keep the headset for listening.');
  if (STT.peak !== undefined) say.push(STT.peak < 0.02 ? 'The last transmission was very quiet: turn the microphone up or move closer.' : STT.peak > 0.99 ? 'The last transmission was too loud and distorted: turn the microphone down.' : 'The level of the last transmission was good.');
  n.textContent = say.join(' ');
}
function micPlay() {      // what was recorded, as the recognizer got it
  if (!STT.take || !STT.take.length) return; const C = VOICE.ctx || (VOICE.ctx = new AudioContext()); if (C.state === 'suspended') C.resume();
  const b = C.createBuffer(1, STT.take.length, 16000); b.copyToChannel(STT.take, 0); const x = C.createBufferSource(); x.buffer = b; x.connect(C.destination); x.start();
}
// Whether the last 0.16 s is quiet, measured against this transmission's own voice and background
function endsQuiet(chunks, rate) {
  const F = Math.round(rate * 0.016), L = []; let e = 0, n = 0; for (const c of chunks) for (const v of c) { e += v * v; if (++n === F) { L.push(Math.sqrt(e / F)); e = n = 0; } } if (L.length < 12) return false;
  const o = L.slice().sort((a, b) => a - b), at = q => o[Math.min(o.length - 1, Math.floor(q * o.length))], voice = at(0.9), back = at(0.1), quiet = Math.max(voice / 18, Math.min(voice / 4, 2.5 * back)); return L.slice(-10).every(v => v <= quiet);
}
// Turned into words and acted on. A recognizer can stumble on a recording in a way it does not on the same one changed a little, so what is not understood is listened to a
// second time with 0.3 s of silence at both ends, as vice does. Words understood as written come first, then those understood by their sound.
async function hearSamples(out) {
  const listen = x => NATIVE.stt.hear(x, 16000), clear = x => { if (!x) return false; if (MP.client || groupSaid(x)) return true; const m = saidAsWritten(x); return m.silent || !!(m.t && m.cmds.length); };
  const r = await listen(out); STT.also = ''; if (r && r.error) return r; const one = (r && r.text) || ''; if (clear(one)) return { text: one };
  const pad = new Float32Array(out.length + 9600); pad.set(out, 4800); const q = await listen(pad).catch(() => null), two = (q && q.text) || ''; if (!two || two === one) return { text: one }; if (!one || clear(two)) { STT.also = one; return { text: two }; }
  const a = saidMeans(one), b = saidMeans(two), v = m => (m.t ? 1 : 0) + (m.cmds.length ? 2 : 0), use = v(b) > v(a); STT.also = use ? one : two; return { text: use ? two : one };
}
async function micStart() {
  if (STT.down && STT.ending) { STT.ending = 0; return; }      // pressed again before the end of the last word was in: one transmission
  if (STT.down || !STT.ok) { if (!STT.ok) { feedback[0] = STT.installed ? 'SPEECH NOT READY' : 'NO SPEECH MODEL: SEE SETTINGS'; } return; }
  STT.down = true; STT.chunks = (STT.pre || []).slice(); showStt();   // with the third of a second before the key went down, so the first word is whole
  try {
    if (VOICE.out) VOICE.out.gain.value = 0;      // one radio: while you transmit you do not hear the others, and the microphone does not either
    if (!STT.stream) await micOpen();
    if (STT.ctx.state === 'suspended') await STT.ctx.resume();
  } catch (e) { STT.down = false; if (VOICE.out) VOICE.out.gain.value = VOICE.vol; STT.why = 'Microphone: ' + (e.message || e); feedback[0] = 'NO MICROPHONE'; showStt(); }
}
async function micStop() {
  if (!STT.down || STT.ending) return; const me = STT.ending = performance.now();      // people let go of the key before the last word is out: it listens on until they have stopped, for 0.6 s at most
  do { await pause(30); if (STT.ending !== me) return; } while (performance.now() - me < 600 && (performance.now() - me < 60 || !endsQuiet(STT.chunks, STT.ctx ? STT.ctx.sampleRate : 16000)));
  STT.ending = 0; if (!STT.down) return; STT.down = false; STT.pre = []; if (VOICE.out) VOICE.out.gain.value = VOICE.vol;
  const n = STT.chunks.reduce((a, c) => a + c.length, 0), rate = STT.ctx ? STT.ctx.sampleRate : 48000;
  if (n < rate * 0.35) { showStt(); return; }   // a tap, not a transmission
  const all = new Float32Array(n); let o = 0; for (const c of STT.chunks) { all.set(c, o); o += c.length; } STT.chunks = [];
  const step = rate / 16000, out = new Float32Array(Math.floor(n / step));   // down to 16 kHz, averaging the samples in between
  for (let i = 0; i < out.length; i++) { const a = Math.floor(i * step), b = Math.min(n, Math.floor((i + 1) * step)); let v = 0; for (let j = a; j < b; j++) v += all[j]; out[i] = v / Math.max(1, b - a); }
  // up to a good level for the recognizer, without turning a silent room into noise
  { let pk = 0; for (const v of out) pk = Math.max(pk, Math.abs(v)); STT.peak = pk; const g = pk > 0.004 ? Math.min(12, 0.7 / pk) : 1; if (g > 1) for (let i = 0; i < out.length; i++) out[i] *= g; STT.take = out.slice(); micNote(); }
  STT.busy = true; STT.upAt = performance.now(); showStt();
  try { const r = await hearSamples(out); STT.heardMs = Math.round(performance.now() - STT.upAt); if (r && r.text) hear(r.text); else feedback[0] = r && r.error ? 'SPEECH: ' + String(r.error).slice(0, 40).toUpperCase() : 'NOTHING HEARD'; }
  catch (e) { feedback[0] = 'SPEECH FAILED'; }
  STT.busy = false; VOICE.clearAt = performance.now() + 1500; showStt();
}
if (NATIVE && NATIVE.stt) {
  for (const id of ['microw', 'micplay']) { const x = document.getElementById(id); if (x) x.style.display = ''; }
  micList(); if (navigator.mediaDevices) navigator.mediaDevices.addEventListener('devicechange', micList);
  document.addEventListener('change', e => { if (e.target.id !== 'sttmic') return; STT.mic = e.target.value; sttKeep(); STT.peak = undefined; STT.micName = ''; micClose(); e.target.blur(); micOpen().catch(x => { STT.why = 'Microphone: ' + (x.message || x); showStt(); }); });
  const poll = () => NATIVE.stt.status().then(st => { STT.ok = !!st.ready; STT.installed = !!st.installed; STT.why = st.error || ''; STT.engine = st.engine || ''; if (STT.ok && !STT.stream && !STT.opened) { STT.opened = true; micOpen().catch(() => { }); /* listening from the start, so the first word of the first call is whole */ } STT.viceWhy = st.viceWhy || ''; STT.progress = st.installing ? `Downloading the recognition model: ${st.progress || 0}%` : ''; showStt(); if (!st.ready || (st.engine !== 'vice' && /loading/.test(st.viceWhy || ''))) setTimeout(poll, st.installing || st.installed ? 800 : 2500); }).catch(() => { });
  poll();
  document.addEventListener('click', e => {
    if (e.target.id === 'sttlog') { const txt = (STT.log || []).map(x => `${x.t}s | ${x.ms ? `understood in ${x.ms[0]} ms, answered in ${x.ms[1]} ms | ` : ''}heard${x.by ? ' (' + x.by + ')' : ''}: ${x.heard}${x.also ? ' (or: ' + x.also + ')' : ''} | aircraft: ${x.cs || '?'} | understood: ${x.cmds.join(' ; ') || '-'} | ${x.fb.join(' / ')} | on the scope: ${x.on}`).join('\n') || 'Nothing has been said yet.'; (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => { e.target.textContent = 'Copied'; }, () => { e.target.textContent = 'Could not copy'; }); setTimeout(() => { e.target.textContent = 'Copy the speech log'; }, 2500); }
    if (e.target.id === 'sttget') { STT.progress = 'Starting the download...'; showStt(); NATIVE.stt.install().then(r => { if (r && r.error) { STT.why = r.error; STT.progress = ''; showStt(); } poll(); }); setTimeout(poll, 500); }
    if (e.target.id === 'micplay') { if (STT.take) micPlay(); else { e.target.textContent = 'Nothing recorded yet'; setTimeout(() => { e.target.textContent = 'Play back what it heard'; }, 2000); } }
    if (e.target.id === 'sttchg') { STT.capture = true; showStt(); e.target.blur(); }
  });
  window.addEventListener('keydown', ev => {
    if (STT.capture) { ev.preventDefault(); ev.stopImmediatePropagation(); if (ev.code !== 'Escape') { STT.key = ev.code; try { sttKeep(); } catch (e) { } } STT.capture = false; showStt(); return; }
    if (ev.code === STT.key) { ev.preventDefault(); ev.stopImmediatePropagation(); if (!ev.repeat) micStart(); }
  }, true);
  window.addEventListener('keyup', ev => { if (ev.code === STT.key) { ev.preventDefault(); micStop(); } }, true);
  // The talk key is still held when a strip is dragged or another of the program's windows is clicked: the transmission goes on, and that window hears the key come up.
  // Only when none of them has the keyboard any more can that not be heard, and it ends there.
  window.addEventListener('blur', () => { if (STT.down) setTimeout(() => { if (STT.down && ![window, ...[...POP.values()].map(p => p.win), CAB.win].some(w => { try { return w && !w.closed && w.document.hasFocus(); } catch (e) { return false; } })) micStop(); }, 150); });
}

// ---------------------------------------------------------------- messages window (sim only)
const radioEl = document.getElementById('radio');
// Who is calling, for the colours in Messages: an arrival with the tower, a departure with the tower, anyone taxiing with ground, or a vehicle or tug.
const radioKind = t => (!t ? 'g' : t.role === 'veh' || t.tow ? 'v' : t.phase === 'goaround' || (t.role === 'arr' && (['final', 'rollout'].includes(t.phase) || (['exit', 'clear'].includes(t.phase) && !t.onGnd))) ? 'a' : t.role === 'dep' && (['holding', 'lineup', 'lined', 'takeoff', 'climb'].includes(t.phase) || t.onTwr) ? 'd' : 'g');
// A call that wants something from you, and what. It stays marked until you have answered it, or it has been overtaken by events.
function radioNote(r, reply) {
  const t = r.from ? S.targets.find(x => x.cs === r.from && x.phase !== 'gone') : null; r.k = radioKind(t); if (!t) return r; const x = r.text;
  if (reply) { r.reply = true; if (!saysNo(x)) for (const o of S.radio) if (o.from === r.from && o.want && o.want !== 'LAND') o.done = true; return r; }
  r.want = /(to|on) departure\?$/.test(x) ? 'DEP' : /mile final/.test(x) || (t.phase === 'final' && CALLUP.test(x)) ? 'LAND' : /request.*(push|taxi)|ready to (push|taxi)|\bwith [A-Z][a-z-]+\.$/.test(x) ? (/push/.test(x) ? 'PUSH' : 'TAXI') : /to cross/.test(x) ? 'CROSS' : /holding short runway|ready for (departure|takeoff)|ready to go/.test(x) ? (t.role === 'dep' && t.rwy && (t.phase === 'holding' || x.includes(t.rwy)) ? 'TAKEOFF' : 'CROSS') : /if that works|gate('s| is) open|good to come in|ready to continue/.test(x) ? ((t.stopReason || '').startsWith('hs:') ? '' : 'RAMP') : /clear of \d/.test(x) ? (t.onGnd ? 'TAXI' : 'GROUND') : /holding short of|request|we'll need about/.test(x) && !/ramp control|ramp's|ramp needs|ramp has|ramp wants|the ramp,/.test(x) ? 'REPLY' : '';
  if (r.want) { for (const o of S.radio) if (o.from === r.from && o.want === r.want) o.done = true; r.ph = t.phase; r.still = t.gs < 3; }
  return r;
}
const sameWait = (was, t) => t.phase === was || (was === 'taxi' && t.phase === 'ready' && t.role === 'dep');      // called coming up to the edge of the ramp, and standing there now
const mineOf = r => r.sys || (r.you ? (r.ctl || 'host') === MP.id : works(r.pos));
const radioWaits = r => { if (!works(r.pos)) return false; if (!r.want || r.done) return false; const t = S.targets.find(x => x.cs === r.from && x.phase !== 'gone'); if (!t) return false;
  if (r.want === 'LAND') return t.phase === 'final' && !t.landClr; if (r.want === 'RAMP' && (t.stopReason || '').startsWith('hs:')) return false; return sameWait(r.ph, t) && !(r.want === 'TAXI' && t.role === 'dep' && t.phase === 'taxi' && !t.rampSelf) && !(r.still && t.gs > 4 && r.want !== 'GROUND') && !(r.want === 'GROUND' && t.onGnd && t.gs > 4); };
let radioWas = '';
setInterval(() => { if (S.radio.filter(radioWaits).map(r => r.from + r.want).join() !== radioWas) renderRadio(); }, 700);
function renderRadio() {
  const low = radioEl.scrollHeight - radioEl.scrollTop - radioEl.clientHeight < 24;      // scrolled back to read something: it stays there
  const wait = S.radio.filter(radioWaits), W = new Set(wait), t_ = x => x.replace(/[<&]/g, '');
  radioEl.innerHTML = S.radio.filter(r => r.text && mineOf(r)).slice(-100).map(r => r.sys ? `<div class="sys">${t_(r.text)}</div>` : r.you ? `<div class="you"><b>YOU</b> ${t_(r.text)}</div>` : `<div class="k${r.k || 'g'}${W.has(r) ? ' wait' : r.reply ? ' rb' : ''}"><b data-cs="${r.from}" title="Click to talk to ${r.from}">${r.from}</b> ${t_(r.text)}</div>`).join('');
  document.getElementById('radiowait').innerHTML = '<span>Waiting for you</span>' + (wait.map(r => `<button type="button" class="k${r.k}" data-cs="${r.from}" title="${t_(r.text).replace(/"/g, '')}">${r.from} <i>${r.want}</i></button>`).join('') || '<em>nobody</em>'); radioWas = wait.map(r => r.from + r.want).join();
  if (low) radioEl.scrollTop = radioEl.scrollHeight;
}
// A callsign clicked in Messages goes on the command line, ready for the instruction. Only there: a click on the scope does what it always did.
document.getElementById('msgs').addEventListener('mousedown', ev => {
  const b = ev.target.closest('[data-cs]'); if (!b || ev.button !== 0) return; ev.preventDefault(); const cs = b.dataset.cs;
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  if (!S.targets.some(t => t.cs === cs && t.phase !== 'gone')) { feedback[0] = cs + ' HAS GONE'; return; }
  flow = edit = pending = active = null; feedback[0] = '';
  if (/\s(GW|FOL)\s*$/.test(preview)) { preview = preview.replace(/\s*$/, ' ') + cs; return; }      // "DAL123 GW" and then who to
  const w = preview.trim().split(/\s+/), rest = w[0] === cs || S.targets.some(t => t.cs === w[0]) || /^([A-Z]{3}\d+[A-Z]{0,2}|TUG\d|OPS\d|RESCUE\d|MEDIC\d)$/.test(w[0]) ? '' : w.join(' ');      // an instruction typed first is kept, for this one
  preview = cs + ' ' + rest;
});

// ---------------------------------------------------------------- toolbar and windows, laid out after vice
const $ = id => document.getElementById(id);
const RWY_IDS = Object.keys(RWYEND).sort((x, y) => parseInt(x) - parseInt(y) || x.localeCompare(y));
for (const side of ['arr', 'dep']) $(side + 'set').innerHTML = RWY_IDS.map(id => `<label><input type="checkbox" data-rw="${side}" value="${id}">${id}</label>`).join('');
// the airport: another one is loaded by starting the page again on it
function showPositions() {      // who works what
  const by = {}; for (const w of MP.on ? MP.who : []) for (const p of w.pos) by[p] = w;
  $('scenpos').innerHTML = INFO.positions.map(p => `<tr><td>${esc(p.id)}</td><td>${esc(p.name)}</td><td>${esc(p.callsign)}</td><td>${esc(p.radio)}</td><td>${esc(p.freq)}</td><td>${!p.staffed ? '' : by[p.id] ? (by[p.id].id === MP.id ? 'you' : esc(by[p.id].name)) : MP.on && MP.client ? '' : 'you'}</td><td>${esc(p.covering || (p.runways ? 'Runways ' + p.runways.join(' and ') : p.staffed ? '' : 'not staffed'))}</td></tr>`).join('');
}
showPositions();
$('twflow').innerHTML = [...new Set(RWY.flatMap(r => r.ids.map(x => x.replace(/[LRC]/, ''))))].sort((a, b) => a - b).map(x => `<span data-f="${x}">${x}</span>`).join('');
$('newap').innerHTML = AIRPORTS.list.filter(a => baseOf(a.id) === a.id).map(a => `<option value="${esc(a.id)}"${a.id === baseOf(APT) ? ' selected' : ''}>${esc(a.id)} ${esc(a.name)}</option>`).join('');
$('newap').disabled = $('newap').options.length < 2; $('msfsver').checked = APT !== baseOf(APT);
const newId = () => ($('msfsver').checked && msfsOf($('newap').value)) || $('newap').value;      // what the button opens
$('newapnote').innerHTML = [AIRPORTS.error, ...AIRPORTS.notes].filter(Boolean).map(x => `<span class="apbad">${esc(x)}</span>`).join('') + (AIRPORTS.mine.length ? `<span>Your changes to ${esc(ICAO)} in use: ${AIRPORTS.mine.map(x => x + '.json').join(', ')}</span>` : '') + (AIRPORTS.where ? `<span>Your own airports and changes go in: ${esc(AIRPORTS.where)}</span>` : '');
{ const n = AIRPORTS.notes.length + (AIRPORTS.error ? 1 : 0); if (n) setTimeout(() => { if (AIRPORTS.error) sysNote(AIRPORTS.error); for (const x of AIRPORTS.notes.slice(0, 5)) sysNote(x); if (n > 5) sysNote('The rest are listed under Simulation, Session.'); }, 1500); }
if (AIRPORTS.open) { $('apfolder').style.display = ''; $('apfolder').onclick = () => AIRPORTS.open(); }
const newApt = () => { const other = newId() !== APT, v = $('newap').value; $('msfsverrow').style.display = msfsOf(v) ? '' : 'none'; $('newgo').textContent = !other ? 'Start fresh' : v !== baseOf(APT) ? 'Open ' + v : $('msfsver').checked ? 'Open the MSFS version' : 'Open the regular version'; $('vicebox').style.opacity = other ? 0.4 : ''; };
$('newap').onchange = $('msfsver').onchange = newApt; newApt();
function openAirport(id) { if (LINK.on) return; try { localStorage.setItem('wigwag.airport', baseOf(id)); localStorage.setItem('wigwag.msfsVersion', id !== baseOf(id) ? '1' : ''); if (CHOICES && msfsOf(baseOf(id))) CHOICES.save({ iniBuilds: id !== baseOf(id) }); } catch (e) { } location.reload(); }
$('cfgsel').innerHTML = '<option value="" hidden>Your own choice</option>' + RWY_CONFIGS.map((c, i) => `<option value="${i + 1}">${i + 1}: land ${c[0].join(', ')}; depart ${c[1].join(', ')}</option>`).join('');
function setRunways(arr, dep) {
  if (MP.client && !MP.applying) { feedback[0] = 'SET BY THE HOST'; showScenario(); return; }
  const was = String([S.cfg.arr, S.cfg.dep]); S.cfg.arr = RWY_IDS.filter(r => arr.includes(r)); S.cfg.dep = RWY_IDS.filter(r => dep.includes(r)); cfgName();
  // departures not yet cleared to taxi expect one of the new runways
  for (const t of S.targets) if (t.role === 'dep' && !t.tow && ['atgate', 'push', 'ready'].includes(t.phase) && !S.cfg.dep.includes(t.rwy)) t.rwy = depRwyFor(t);
  if (was !== String([S.cfg.arr, S.cfg.dep]) && VD.auto && VD.start && S.fresh && !LINK.on && !MP.client && S.cfg.arr.length + S.cfg.dep.length) vdRefresh();      // nothing has started yet: the date picked for the old runways makes way for one that suits the new ones
  showScenario();
}
// windows: opened from the bar, moved by the title bar, remembered between runs
OPT.win = OPT.win || { msgs: { open: true } };
{ const w = OPT.win, was = ['launch', 'scen'].map(k => w[k]).find(x => x && x.open); if (was && !w.sim) w.sim = { open: true, x: was.x, y: was.y }; for (const k of ['launch', 'scen', 'vdpop']) delete w[k]; }      // Launch Control and Scenario are one window now, Simulation
// the tabs of the two windows; the one looked at last is there again next time
function winTab(w, k) {
  const el = $(w), B = [...el.querySelectorAll('[role=tab]')], ids = B.map(b => b.id.split('-')[2]); if (!ids.includes(k)) k = ids[0]; OPT.tab = { ...OPT.tab, [w]: k };
  B.forEach((b, i) => { const on = ids[i] === k; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; $(`p-${w}-${ids[i]}`).hidden = !on; }); el.querySelector('.body').scrollTop = 0; return k;
}
for (const w of ['sim', 'setg']) winTab(w, (OPT.tab || {})[w]);
// Discord Rich Presence: the airport, your positions, the runways in use. The desktop app passes it to the Discord app on this computer.
const discordCard = () => {
  const mine = [...new Set(POS.filter(p => works(p.id)).map(p => p.name.replace(/ \(.*/, '')))], rw = [S.cfg.arr.length ? 'landing ' + S.cfg.arr.join(', ') : '', S.cfg.dep.length ? 'departing ' + S.cfg.dep.join(', ') : ''].filter(Boolean).join(', ');
  return { details: `${mine.length ? RN + ' ' + mine.join(' and ') : 'Watching ' + RN} (${ICAO})`, state: (S.paused ? 'Paused' : rw ? rw[0].toUpperCase() + rw.slice(1) : 'No runways in use'), party: MP.on ? [Math.max(1, MP.who.length), Math.max(POS.length, MP.who.length)] : null };
};
const DISCORD_ID = '1587989981597794456';      // Wigwag's own application there: public, it only names the program
{ const D = NATIVE && NATIVE.discord, on = $('dcon'), note = $('dcnote'); let O = {}; try { O = JSON.parse(localStorage.getItem('wigwag.discord')) || {}; } catch (e) { }
  on.checked = !!O.on; on.disabled = !D;
  const say = s => { note.textContent = !D ? 'Discord is in the desktop app.' : !on.checked ? 'Off.' : !s ? '' : s.state === 'on' ? `Showing on Discord${s.who ? ' as ' + s.who : ''}.` : s.state === 'waiting' ? 'Waiting for the Discord app on this computer.' : s.why || ''; };
  const go = () => { O = { on: on.checked }; try { localStorage.setItem('wigwag.discord', JSON.stringify(O)); } catch (e) { } if (!D) return say(); D.set(O.on ? DISCORD_ID : '').then(say); D.show(discordCard()); };
  on.onchange = go; go();
  if (D) setInterval(() => { if (!on.checked) return; D.show(discordCard()); D.status().then(say); }, 3000);
}
document.addEventListener('keydown', e => {      // the arrow keys go along the tabs
  const b = e.target.closest && e.target.closest('[role=tab]'), d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!b || !d) return; e.preventDefault(); e.stopPropagation();
  const B = [...b.parentNode.children], n = B[(B.indexOf(b) + d + B.length) % B.length], [, w, k] = n.id.split('-'); winTab(w, k); saveOpt(); n.focus(); if (w === 'sim') showScenario();
});
const WIN_AT = { msgs: [12, -190], setg: [60, 100], sim: [90, 130], help: [150, 60], about: [180, 150], strips: [-1260, 60], stand: [40, 120], rdr: [-700, 110], tdw: [70, 100] };
function showWin(id, open) {
  const w = $(id), st = OPT.win[id] || (OPT.win[id] = {});
  st.open = open === undefined ? !st.open : open; saveOpt(); if (!st.open && POP.has(id)) popIn(id); placeWins(); if (st.open && st.pop) popOut(id);
  if (st.open) { raise(w); if (id === 'sim') showScenario(); if (id === 'strips') { vsScan(); renderStrips(true); } if (id === 'stand') standShow(); if (id === 'rdr') rdrOpen(); if (id === 'tdw') tdwShow(); if (id === 'msgs') radioEl.scrollTop = radioEl.scrollHeight; }
  if (id === 'stand') { STAND.open = !!st.open; STAND.pick = false; STAND.drag = null; }
}
// out of the main window, and back into it
const CAN_POP = !!NATIVE || !!window.__popTest;
function popOut(id) {
  if (!CAN_POP) return; const had = POP.get(id); if (had) { had.win.focus(); return; }
  const el = $(id), st = OPT.win[id] || (OPT.win[id] = {}), r = el.getBoundingClientRect(), z = st.popAt || [window.screenX + r.left + 40, window.screenY + r.top + 60, Math.max(320, r.width), Math.max(200, r.height)].map(Math.round);
  let win = null, d = null; try { win = window.open('about:blank', 'wigwag-' + id, `popup,left=${z[0]},top=${z[1]},width=${z[2]},height=${z[3]}`); d = win && win.document; if (!d || !d.body) throw 0; } catch (e) { if (win) try { win.close(); } catch (x) { } st.pop = false; saveOpt(); return; }
  d.title = el.getAttribute('aria-label'); d.documentElement.lang = 'en'; for (const x of document.querySelectorAll('style')) d.head.appendChild(d.importNode(x, true));
  d.body.appendChild(d.adoptNode(el)); el.classList.add('popped', 'show'); const P_ = { win, el }; POP.set(id, P_); st.pop = st.open = true; saveOpt();
  { const b = el.querySelector('[data-pop]'); b.title = 'Put back in the main window'; b.setAttribute('aria-label', b.title); }
  for (const [w, type, fn, o] of HUB) (w ? win : d).addEventListener(type, fn, o);
  win.addEventListener('resize', () => { if (id === 'rdr') rdrDraw(); });
  const keep = () => { const n = [win.screenX, win.screenY, win.innerWidth, win.innerHeight]; if (n[2] && String(n) !== String(st.popAt)) { st.popAt = n; saveOpt(); } };
  const gone = () => { if (POP.get(id) !== P_) return; st.open = false; popIn(id); saveOpt(); };      // its own close button: the window is closed, and opens there again next time
  win.addEventListener('pagehide', gone); P_.timer = setInterval(() => { if (win.closed) gone(); else keep(); }, 700);
  if (id === 'rdr') setTimeout(rdrDraw, 60); if (id === 'msgs') radioEl.scrollTop = radioEl.scrollHeight; placeWins();
}
function popIn(id) {
  const p = POP.get(id); if (!p) return; POP.delete(id); clearInterval(p.timer); document.body.appendChild(document.adoptNode(p.el)); p.el.classList.remove('popped');
  { const b = p.el.querySelector('[data-pop]'); b.title = 'Move to a window of its own'; b.setAttribute('aria-label', b.title); } try { if (!p.win.closed) p.win.close(); } catch (e) { } placeWins(); if (id === 'rdr') setTimeout(rdrDraw, 60);
}
if (CAN_POP) {
  for (const w of document.querySelectorAll('.win')) { const x = w.querySelector('header [data-x]'), b = document.createElement('button'); b.type = 'button'; b.dataset.pop = w.id; b.title = 'Move to a window of its own'; b.setAttribute('aria-label', b.title); b.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M9.5 2.5h4v4M13.5 2.5L8 8M12 9v4.5H2.5V4H7"/></svg>'; x.before(b); }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-pop]'); if (!b) return; const id = b.dataset.pop; if (POP.has(id)) { OPT.win[id].pop = false; popIn(id); saveOpt(); } else popOut(id); });
  window.addEventListener('beforeunload', () => { for (const [id, p] of [...POP]) { POP.delete(id); clearInterval(p.timer); try { p.win.close(); } catch (e) { } } });
  setTimeout(() => { for (const id in OPT.win) if (OPT.win[id].open && OPT.win[id].pop && $(id)) popOut(id); }, 400);      // as they were left
}
let zTop = 4;
function raise(w) { w.style.zIndex = ++zTop; }
function placeWins() {
  for (const id in WIN_AT) {
    const w = $(id), st = OPT.win[id] || {}; w.classList.toggle('show', !!st.open); if (!st.open) continue;
    const d = WIN_AT[id], x = st.x === undefined ? (d[0] < 0 ? window.innerWidth + d[0] : d[0]) : st.x, y = st.y === undefined ? (d[1] < 0 ? window.innerHeight + d[1] : d[1]) : st.y;
    w.style.left = Math.max(0, Math.min(window.innerWidth - (id === 'strips' ? w.offsetWidth + 4 : 80), x)) + 'px'; w.style.top = Math.max(24, Math.min(window.innerHeight - (id === 'msgs' || id === 'strips' ? w.offsetHeight + 4 : 30), y)) + 'px';      // Messages stays whole on the screen: its newest line is at the bottom
  }
  for (const b of document.querySelectorAll('#top [data-a^="w:"]')) b.classList.toggle('on', !!(OPT.win[b.dataset.a.slice(2)] || {}).open);
  if ($('rdr').classList.contains('show') && !rdrTimer) rdrOpen();      // also when it was left open and the page has started again on another airport or scenario: its updates have to be started, or it shows no aircraft
}
window.addEventListener('resize', placeWins);
// Messages keeps the size it is dragged to
if (OPT.msgSize) { radioEl.style.width = OPT.msgSize[0]; radioEl.style.height = OPT.msgSize[1]; }
window.addEventListener('mouseup', () => { const z = [radioEl.style.width, radioEl.style.height]; if (z[0] && String(OPT.msgSize) !== String(z)) { OPT.msgSize = z; saveOpt(); placeWins(); } });
{ let d = null;
  document.addEventListener('mousedown', e => {
    const w = e.target.closest && e.target.closest('.win'); if (!w || w.classList.contains('popped')) return; raise(w);
    if (e.target.closest('header') && e.target.tagName !== 'BUTTON') { const r = w.getBoundingClientRect(); d = [w.id, e.clientX - r.left, e.clientY - r.top]; e.preventDefault(); }
  });
  window.addEventListener('mousemove', e => { if (d) { Object.assign(OPT.win[d[0]], { x: e.clientX - d[1], y: e.clientY - d[2] }); placeWins(); } });
  window.addEventListener('mouseup', () => { if (d) { d = null; saveOpt(); } });
}
function applyOpt() {
  document.querySelectorAll('[data-o]').forEach(c => (c.checked = !!OPT[c.dataset.o]));
  $('aidsel').value = OPT.aid || ''; $('aidmore').hidden = !OPT.aid;
  placeWins();
}
function syncBar() {   // the pause button and the speed slider follow the simulation
  const b = $('tpause'); b.innerHTML = $(S.paused ? 'ico-play' : 'ico-pause').innerHTML; b.title = S.paused ? 'Resume simulation' : 'Pause simulation'; b.setAttribute('aria-label', b.title); b.classList.toggle('on', S.paused);
  $('simrate').value = S.rate; $('simratev').textContent = (Math.round(S.rate * 10) / 10).toFixed(1);
  for (const el of [b, $('tff'), $('simrate')]) el.disabled = LINK.on || MP.client; $('tff').disabled = LINK.on || MP.client || S.paused;
}
const DEP_STATE = { atgate: 'at the gate', push: 'pushing', ready: 'ready to taxi', taxi: 'taxiing', holding: 'holding short', lineup: 'lined up', takeoff: 'rolling' };
function showScenario() {
  vdShow();
  const i = LINK.on ? LINK.info : null, rows = [];
  $('sim').querySelector('header span').textContent = `Simulation: ${ICAO}, landing ${S.cfg.arr.join(', ') || 'none'}, departing ${S.cfg.dep.join(', ') || 'none'}`;
  rows.push(['Airport', `${INFO.name} (${ICAO})`]);
  if (i) {
    rows.push(['vice session', `${i.session} (${i.scenario})`], ['Signed on as', `${i.tcw}${i.privileged ? ', with instructor privileges' : ''}`]);
    rows.push(['Arrivals', 'from vice, on the runways its scenario lands'], ['Departures', i.departures === 'vice' ? "vice's scheduled flights, launched in vice at takeoff clearance" : `this scope's own (${i.departuresWhy || 'not linked'})`]);
  } else rows.push(['Traffic', "this scope's own arrivals and departures"]);
  { const shut = Object.values(TERMS).filter(x => x.closed); if (shut.length) rows.push(['Closed', shut.map(x => `${x.say}, since ${x.closed}`).join('; ')]); }
  rows.push(['On the scope', `${S.targets.filter(t => t.phase !== 'gone' && t.role !== 'veh').length} aircraft`], ['Map', (INFO.text || {}).mapSource || '']);
  $('sceninfo').innerHTML = rows.map(r => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join('');
  { const w = wxNow(); $('scenwx').innerHTML = `<tr><th>ATIS</th><th>METAR</th></tr><tr><td>${w.atis || '-'}</td><td style="white-space:normal">${w.metar || '-'}${S.wx.own ? ' <span class="note">(made up to suit the runways' + (NATIVE && NATIVE.wx && OPT.liveWx !== false ? ': ' + (LIVEWX.error || 'waiting for the live report') : '') + ')</span>' : S.wx.live ? ' <span class="note">(live report, received ' + new Date(LIVEWX.at).toISOString().slice(11, 16).replace(':', '') + 'Z; ' + (S.wx.atisLive ? 'the ATIS code is the real one' : 'the ATIS code is this simulator\'s own' + (LIVEWX.atisWhy ? ': ' + LIVEWX.atisWhy : '')) + ')</span>' : ''}</td></tr><tr><td></td><td class="note" style="white-space:normal">Weather radar: ${!LINK.on ? 'needs a vice session' : RDR_WX.paths ? (RDR_WX.have.some(Boolean) ? 'levels ' + RDR_WX.have.map((v, i) => (v ? i + 1 : '')).filter(Boolean).join(' ') : 'received, no weather in range') : RDR_WX.note ? 'none (' + RDR_WX.note + ')' : 'waiting for vice'}</td></tr>`; }
  // Traffic
  { const sel = $('cfgsel'), same = (a, b) => a.length === b.length && a.every(x => b.includes(x)), n = RWY_CONFIGS.findIndex(c => same(c[0], S.cfg.arr) && same(c[1], S.cfg.dep)); if (document.activeElement !== sel) sel.value = n < 0 ? '' : String(n + 1); sel.disabled = !!i || MP.client; }
  document.querySelectorAll('[name=pushmode]').forEach(c => { c.checked = (c.value === 'strip') === !!OPT.stripPush; c.disabled = MP.client; });
  document.querySelectorAll('[data-rw]').forEach(c => { c.checked = S.cfg[c.dataset.rw].includes(c.value); c.disabled = !!i; });
  document.querySelectorAll('[name=depmode]').forEach(c => { c.checked = (c.value === 'auto') === S.cfg.depAuto; c.disabled = LINK.deps; });
  document.querySelectorAll('[name=arrmode]').forEach(c => { c.checked = (c.value === 'auto') === S.cfg.arrAuto; c.disabled = !!i; });
  { const day = !!VD.start && VD.traffic === 'hist' && !!VD.flights; $('arrnow').disabled = !!i; $('emgnow').disabled = $('emgrate').disabled = !!i; $('depnow').disabled = LINK.deps; $('arr').disabled = !!i || day || !S.cfg.arrAuto; $('dep').disabled = LINK.deps || day || !S.cfg.depAuto; }
  $('arr').value = S.cfg.arrPerHr; $('dep').value = S.cfg.depPerHr; $('arrv').textContent = S.cfg.arrPerHr; $('depv').textContent = S.cfg.depPerHr;
  $('trafnote').textContent = i ? (LINK.deps ? 'Signed on to vice: arrivals, departures and runways come from its scenario. Departures show here about 20 minutes ahead and launch in vice when cleared for takeoff.' : 'Signed on to vice: arrivals and runways come from its scenario.') : '';
  const due = S.targets.filter(t => t.viceDep && t.phase !== 'gone' && t.phase !== 'climb').sort((x, y) => x.viceDep.off - y.viceDep.off).slice(0, 14);
  const hm = ms => { const d = new Date(ms), p2 = n => String(n).padStart(2, '0'); return ms ? p2(d.getUTCHours()) + p2(d.getUTCMinutes()) : ''; };
  $('deplist').innerHTML = due.length ? '<table><tr><th>Time</th><th>Callsign</th><th>Type</th><th>Gate</th><th>Exit</th><th></th></tr>' + due.map(t => `<tr><td>${hm(t.viceDep.off)}</td><td>${t.cs}</td><td>${t.type}</td><td>${t.gate ? gateSay(t.gate.id) : ''}</td><td>${t.fix || ''}</td><td>${DEP_STATE[t.phase] || t.phase}</td></tr>`).join('') + '</table>' : '';
  syncBar();
}
setInterval(() => { if ($('sim').classList.contains('show')) showScenario(); if ($('strips').classList.contains('show')) renderStrips(); }, 1500);
setInterval(() => { if ($('tdw').classList.contains('show')) tdwShow(); else idsTick(false); }, 1000);

// The stand editor (not part of ASDE-X): fix a stand's number, the way the nose points when parked, where its push ends and
// which way the nose points after the push. Corrections are kept on this computer and can be saved to a file for someone else.
function drawStands() {
  ctx.save(); ctx.font = '10px ' + (ctx.font.split(' ').slice(1).join(' ') || 'monospace'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const show = scale() > 0.07;
  for (const s of standPoints()) {      // the charted start up points: a triangle with its nose on the point, facing the way the aircraft faces
    const f = dirOf(s.hdg), r = [f[1], -f[0]], P = [s.pos, V.add(V.add(s.pos, V.mul(f, -55)), V.mul(r, 24)), V.add(V.add(s.pos, V.mul(f, -55)), V.mul(r, -24))].map(toScr);
    ctx.fillStyle = ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.beginPath(); P.forEach((z, k) => (k ? ctx.lineTo(z[0], z[1]) : ctx.moveTo(z[0], z[1]))); ctx.closePath(); ctx.fill();
    if (show) { const z = toScr(V.add(s.pos, V.mul(f, 32))); ctx.fillText(s.id, z[0], z[1]); }
  }
  for (const g of AP.gates) {
    const p = toScr(G.nodes[g.node]), sel = STAND.sel === g.id, ch = !!STAND.fix[g.id];
    ctx.strokeStyle = ctx.fillStyle = sel ? '#ffff00' : ch ? '#ff9a2e' : '#00e5ff'; ctx.lineWidth = sel ? 2 : 1;
    ctx.beginPath(); ctx.arc(p[0], p[1], sel ? 6 : 3.5, 0, 7); ctx.stroke();
    const n = toScr(V.add(G.nodes[g.node], V.mul(dirOf(g.hdg), sel ? 160 : 70))); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(n[0], n[1]); ctx.stroke();
    if (show || sel) ctx.fillText(g.name, p[0], p[1] - 12);
    if (!sel) continue;
    const plan = pushPlan({ gate: g, pos: G.nodes[g.node], hdg: g.hdg }); ctx.setLineDash([5, 4]); ctx.beginPath();
    plan.pts.forEach((q, k) => { const z = toScr(q); k ? ctx.lineTo(z[0], z[1]) : ctx.moveTo(z[0], z[1]); }); ctx.stroke(); ctx.setLineDash([]);
    const e = standEnd().at, z = toScr(e), h = toScr(V.add(e, V.mul(dirOf(plan.hdg), 150)));
    ctx.beginPath(); ctx.arc(z[0], z[1], STAND.drag ? 8 : 6, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(z[0], z[1]); ctx.lineTo(h[0], h[1]); ctx.stroke();
  }
  ctx.restore();
}
function standSave() { localStorage.setItem((APT === ICAO ? KEEP('asdex.stands') : 'asdex.stands.' + APT), JSON.stringify(STAND.fix)); }
function standSet(id, k, v) {
  const g = GATE[id]; if (!g) return; const f = STAND.fix[id] || (STAND.fix[id] = {}); f[k] = v;
  for (const key of STAND_KEYS) { const b = STAND.base[id][key]; if (f[key] === undefined || f[key] === null || JSON.stringify(f[key]) === JSON.stringify(b)) delete f[key]; }
  if (!Object.keys(f).length) delete STAND.fix[id];
  standApply(g); standOnTwy(g); standSave(); SU_HDG.clear();
  for (const t of S.targets) if (t.gate === g && t.phase === 'atgate') t.hdg = g.hdg;   // whoever is parked there turns with it
  standShow();
}
// the end of the push: dragged with the mouse, turned with the wheel; let go near a charted start up point of that terminal it takes the point
const standEnd = () => { const g = GATE[STAND.sel]; if (!g) return null; const p = pushPlan({ gate: g, pos: G.nodes[g.node], hdg: g.hdg }); return { g, at: g.atStartup ? startupOf({}, g).pos : p.pts[p.pts.length - 1], hdg: p.hdg }; };
const standNear = (x, y, r) => { const e = standEnd(); if (!e) return null; const z = toScr(e.at); return Math.hypot(z[0] - x, z[1] - y) < r ? e : null; };
const standPoints = () => { const g = GATE[STAND.sel]; return (AP.startups || []).filter(s => !g || s.term === g.term); };
function standMove(w, drop) {
  const g = GATE[STAND.sel]; if (!g) return; const f = STAND.fix[g.id] || (STAND.fix[g.id] = {}), keep = Math.round(standEnd().hdg * 10) / 10;
  const s = drop && standPoints().filter(q => q.term === g.term).sort((a, b) => V.dist(a.pos, w) - V.dist(b.pos, w))[0], b = STAND.base[g.id];
  if (s && V.dist(s.pos, w) < Math.max(40, 12 / scale())) {
    delete f.pushTo; delete f.pushHdg; if (b.startup === s.id) delete f.startup; else f.startup = s.id;
    if (Math.abs(angDiff(keep, s.hdg)) > 3 && STAND.turned) f.pushHdg = keep;
  } else { delete f.startup; f.pushTo = [Math.round(w[0] * 10) / 10, Math.round(w[1] * 10) / 10]; f.pushHdg = keep; }
  if (!Object.keys(f).length) delete STAND.fix[g.id];
  standApply(g); standOnTwy(g); SU_HDG.clear(); if (drop) standSave(); standShow();
}
function standTurn(d) {
  const e = standEnd(); if (!e) return; const f = STAND.fix[e.g.id] || (STAND.fix[e.g.id] = {}); STAND.turned = true;
  if (!e.g.atStartup && !f.pushTo) f.pushTo = e.at.map(v => Math.round(v * 10) / 10);
  f.pushHdg = ((Math.round(e.hdg) + d) % 360 + 360) % 360; standApply(e.g); standOnTwy(e.g); SU_HDG.clear(); standSave(); standShow();
}
function standSelect(id) { STAND.turned = false; STAND.sel = id; STAND.pick = false; standShow(); }
function standClick(w) {
  if (STAND.pick && STAND.sel) { STAND.pick = false; standMove(w, true); return; }
  let best = null, bd = 260; for (const g of AP.gates) { const d = V.dist(G.nodes[g.node], w); if (d < bd) { bd = d; best = g; } }
  if (best) standSelect(best.id);
}
function standShow() {
  const g = GATE[STAND.sel], n = Object.keys(STAND.fix).length, box = $('standform');
  $('standnote').textContent = STAND.pick ? 'Click the map where the push ends.' : g ? '' : 'Click a stand on the map.';
  $('standcount').textContent = n ? `${n} stand${n > 1 ? 's' : ''} changed on this computer.` : 'No changes yet.';
  box.style.display = g ? '' : 'none'; if (!g) return;
  $('standid').textContent = `${termSay(g.term)}, stand ${STAND.base[g.id].name}` + (g.remote ? ' (remote)' : '');
  const set = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = v; };
  set('standname', g.name); set('standhdg', Math.round(g.hdg)); set('standphdg', g.pushTo ? Math.round(g.pushHdg) : '');
  $('standphdg').disabled = !g.pushTo; 
  $('standpush').textContent = g.pushTo ? `Push ends ${Math.round(V.dist(G.nodes[g.node], g.pushTo))} ft from the stand` + (g.atStartup ? ', nose on charted start up point ' + g.atStartup + (g.startupHeavy ? ' (heavies: ' + g.startupHeavy.id + ')' : '') : g.pushOntoTwy ? ', on a taxiway (needs your approval)' : ', in the ramp') : 'Straight back to the lane';
  $('standreset').disabled = !STAND.fix[g.id];
}
{ const num = (el, f) => el.addEventListener('change', () => { const v = +el.value; if (STAND.sel && el.value !== '' && isFinite(v)) f(((Math.round(v) % 360) + 360) % 360); });
  num($('standhdg'), v => standSet(STAND.sel, 'hdg', v)); num($('standphdg'), v => standSet(STAND.sel, 'pushHdg', v));
  $('standname').addEventListener('change', () => { const v = $('standname').value.trim().toUpperCase().slice(0, 5); if (STAND.sel && v) standSet(STAND.sel, 'name', v); });
  for (const id of ['standname', 'standhdg', 'standphdg']) $(id).addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') ev.target.blur(); });
  $('stand').addEventListener('click', ev => {
    const b = ev.target.closest('button[data-s]'); if (!b) return; const k = b.dataset.s, g = GATE[STAND.sel];
    if (k === 'pick' && g) { STAND.pick = true; standShow(); }
    else if (k === 'reset' && g) { delete STAND.fix[g.id]; standApply(g); standOnTwy(g); standSave(); standShow(); }
    else if (k === 'save') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ airport: APT, stands: STAND.fix }, null, 1)], { type: 'application/json' })); a.download = ICAO + ' stands.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
    else if (k === 'load') $('standfile').click();
  });
  $('standfile').addEventListener('change', async ev => {
    const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
    try {
      const d = JSON.parse(await f.text()), st = d && d.stands; if (!st || d.airport !== APT) throw new Error(`not a ${APT} stands file`);
      let n = 0; for (const [id, v] of Object.entries(st)) { const g = GATE[id]; if (!g || !v || typeof v !== 'object') continue; const f2 = {};
        if (typeof v.name === 'string') f2.name = v.name.slice(0, 5); if (isFinite(v.hdg)) f2.hdg = +v.hdg; if (isFinite(v.pushHdg)) f2.pushHdg = +v.pushHdg;
        if (Array.isArray(v.pushTo) && v.pushTo.length === 2 && v.pushTo.every(isFinite)) f2.pushTo = [+v.pushTo[0], +v.pushTo[1]]; if (typeof v.startup === 'string' && (AP.startups || []).some(s => s.term === g.term && s.id === v.startup)) f2.startup = v.startup;
        if (Object.keys(f2).length) { STAND.fix[id] = f2; standApply(g); standOnTwy(g); n++; } }
      standSave(); standShow(); $('standnote').textContent = `Loaded ${n} stand${n === 1 ? '' : 's'} from the file.`;
    } catch (e) { $('standnote').textContent = 'That file could not be read: ' + e.message; }
  });
}

// The radar window: a STARS display, the same one the TRACON uses, here for watching
// traffic on approach and final. The maps are the airport's own (radar.json). Colours, the
// status lines, data block contents and the one second update with a history dot every 4.5 seconds follow vice's STARS.
// Joined to vice it shows every track in the session; standalone it shows this sim's own airborne aircraft.
const RDR = Object.assign({ range: 20, cx: 0, cy: 0, rr: 5, ldr: 1, ldrDir: 0, char: 2, maps: Object.fromEntries(((INFO.radar || {}).maps || []).map(m => [m, true])), wx: [true, true, true, true, true, true] }, OPT.rdr || {});
RDR.maps = Object.assign({}, RDR.maps); RDR.wx = RDR.wx.slice(0, 6);
const rdrSave = () => { OPT.rdr = { range: RDR.range, cx: RDR.cx, cy: RDR.cy, rr: RDR.rr, ldr: RDR.ldr, ldrDir: RDR.ldrDir, char: RDR.char, maps: RDR.maps, wx: RDR.wx, w: RDR.w, h: RDR.h }; saveOpt(); };
const RDR_MAPS = ((AP.stars || {}).maps || []).map(m => ({ id: m.id, label: m.label, name: m.name,
  lines: m.lines.map(f => { const u = AP.stars.unit, o = new Float32Array(f.length); let x = 0, y = 0; for (let k = 0; k < f.length; k += 2) { x += f[k]; y += f[k + 1]; o[k] = x * u; o[k + 1] = y * u; } return o; }) }));
const RDR_DIRS = [['N', 0, -1], ['NE', 1, -1], ['E', 1, 0], ['SE', 1, 1], ['S', 0, 1], ['SW', -1, 1], ['W', -1, 0], ['NW', -1, -1]];
const RDR_SPIN = {   // the spinners: click one, turn the wheel, click it again
  range: { label: 'RANGE', get: () => RDR.range, step: d => { RDR.range = Math.max(6, Math.min(256, RDR.range + d)); } },
  rr: { label: 'RR', get: () => RDR.rr, step: d => { const o = [2, 5, 10, 20], i = o.indexOf(RDR.rr); RDR.rr = o[Math.max(0, Math.min(3, (i < 0 ? 1 : i) + d))]; } },
  ldrDir: { label: 'LDR DIR', get: () => RDR_DIRS[RDR.ldrDir][0], step: d => { RDR.ldrDir = (RDR.ldrDir + d + 8) % 8; } },
  ldr: { label: 'LDR', get: () => RDR.ldr, step: d => { RDR.ldr = Math.max(0, Math.min(7, RDR.ldr + d)); } },
  char: { label: 'CHAR SIZE', get: () => RDR.char, step: d => { RDR.char = Math.max(1, Math.min(5, RDR.char + d)); } },
};
const RDR_UI = { active: null, place: false, tracks: new Map(), last: -1e9, back: null, drag: null };
const RDR_MAG = MAGVAR * Math.PI / 180, RDR_C = Math.cos(RDR_MAG), RDR_S = Math.sin(RDR_MAG);   // magnetic north is up, as on the real display
// Weather on the radar display: six levels, as STARS shows them, from the radar picture of the vice session.
// Two colour sets. The FAA standard palette (HF-STD-010A, report DOT/FAA/AM-20/08): Wx-Green for levels 1 and 2,
// Wx-Yellow for 3 and 4, Wx-Red for 5 and 6, with black stippling on 2, 4 and 6. The older one, as vice's legacy STARS
// colours have it: green for 1 to 3 and yellow for 4 to 6, each plain, lightly stippled and densely stippled in white.
const RDR_PAL = {
  faa: { wx: ['#173928', '#173928', '#5A4A14', '#5A4A14', '#5D2E59', '#5D2E59'], stip: [0, 2, 0, 2, 0, 2], stipCol: '#000', db: '#23E162', own: '#FFFFFF', trk: '#5E8DF6', list: '#23E162' },
  legacy: { wx: ['rgb(38,77,77)', 'rgb(38,77,77)', 'rgb(38,77,77)', 'rgb(100,100,51)', 'rgb(100,100,51)', 'rgb(100,100,51)'], stip: [0, 1, 2, 0, 1, 2], stipCol: 'rgb(200,200,200)', db: 'rgb(0,255,0)', own: '#fff', trk: 'rgb(30,120,255)', list: 'rgb(0,255,0)' },
};
const rdrPal = () => RDR_PAL[OPT.rdrFaa ? 'faa' : 'legacy'];
const RDR_WX = { paths: null, have: [false, false, false, false, false, false], note: '', pat: {} };
function linkPrecip(p) {   // a new radar picture from vice (or none): one outline for each level, in the airport's own frame
  RDR_WX.paths = null; RDR_WX.have = [false, false, false, false, false, false]; RDR_WX.note = (p && p.none) || '';
  if (p && p.lev && p.nx) {
    const a = lonLatFt(p.b[0], p.b[1]), b = lonLatFt(p.b[2], p.b[3]), cw = (b[0] - a[0]) / p.nx, ch = (b[1] - a[1]) / p.ny, paths = [0, 1, 2, 3, 4, 5].map(() => new Path2D());
    for (let y = 0; y < p.ny; y++) for (let x = 0; x < p.nx;) {
      const L = p.lev[x + y * p.nx]; if (!L) { x++; continue; }
      const x0 = x; while (x < p.nx && p.lev[x + y * p.nx] === L) x++;
      paths[L - 1].rect(a[0] + x0 * cw, a[1] + (p.ny - 1 - y) * ch, (x - x0) * cw, ch); RDR_WX.have[L - 1] = true;   // row 0 is the north edge
    }
    RDR_WX.paths = paths;
  }
  if ($('rdr').classList.contains('show')) { rdrDcb(); rdrDraw(); }
}
function rdrStipple(c, kind, col) {   // screen dots: 1 light, 2 dense
  const key = kind + col; if (RDR_WX.pat[key]) return RDR_WX.pat[key];
  const n = kind === 1 ? 8 : 4, t = document.createElement('canvas'); t.width = t.height = n; const g = t.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 1.4, 1.4); g.fillRect(n / 2, n / 2, 1.4, 1.4);
  return (RDR_WX.pat[key] = c.createPattern(t, 'repeat'));
}
function rdrDcb() {
  const b = [];
  const spin = k => `<button type="button" class="sb${RDR_UI.active === k ? ' act' : ''}" data-t="s:${k}">${RDR_SPIN[k].label}<br>${RDR_SPIN[k].get()}</button>`;
  b.push(spin('range'), `<button type="button" class="sb${RDR_UI.place ? ' act' : ''}" data-t="place">PLACE<br>CNTR</button>`,
    `<button type="button" class="sb${RDR.cx || RDR.cy ? ' on' : ''}" data-t="off">OFF<br>CNTR</button>`, spin('rr'));
  for (const m of RDR_MAPS) b.push(`<button type="button" class="sb map${RDR.maps[m.id] ? ' on' : ''}" data-t="m:${m.id}" title="${m.name}">${m.id}<br>${m.label}</button>`);
  for (let i = 0; i < 6; i++) b.push(`<button type="button" class="sb wx${RDR.wx[i] ? ' on' : ''}" data-t="w:${i}">WX${i + 1}${RDR_WX.have[i] ? '<br>AVL' : ''}</button>`);
  b.push(spin('ldrDir'), spin('ldr'), spin('char'));
  $('rdrdcb').innerHTML = b.join('');
}
function rdrScan() {   // one radar update: where everything is now
  const seen = new Set(), M = RDR_UI.tracks, now = performance.now() / 1000;
  const put = (cs, x, y, alt, gs, type, cwt, sym, sp, kind, sq) => {
    if (seen.has(cs)) return; seen.add(cs);
    let k = M.get(cs); if (!k) M.set(cs, (k = { hist: [], lastHist: now }));
    if (k.x !== undefined && now - k.lastHist >= 4.5) { k.hist.unshift([k.x, k.y]); k.hist.length = Math.min(k.hist.length, 5); k.lastHist = now; }
    Object.assign(k, { cs, x, y, alt, gs, type, cwt, sym, sp, kind, sq });
  };
  if (LINK.on && LINK.radar) for (const r of LINK.radar) { const p = lonLatFt(r.lon, r.lat); put(r.cs, p[0], p[1], r.alt, r.gs, r.type, r.cwt, r.fp ? (r.tcp.slice(-1) || '*') : '*', r.sp, r.fp ? (r.here ? 'F' : 'P') : 'L', r.sq); }
  for (const t of S.targets) {
    if (t.role === 'veh' || !t.cs || (t.alt || 0) < 100 || !['final', 'goaround', 'takeoff', 'climb', 'coast'].includes(t.phase)) continue;
    // standalone, arrivals carry the final controller's symbol and departures the departure controller's (airport.json, radar)
    put(t.cs, t.pos[0], t.pos[1], t.alt + FIELD_ELEV, t.gs, t.type, t.cat, t.role === 'arr' ? (INFO.radar || {}).arrivalSymbol || 'A' : (INFO.radar || {}).departureSymbol || 'D', '', 'F', t.beacon);
  }
  for (const cs of [...M.keys()]) if (!seen.has(cs)) M.delete(cs);
}
function rdrDraw(on) {      // on: a canvas of the tower cab's to draw it on, in place of its own window
  const cvs = on || $('rdrcv'), box = $('rdrbox'), dpr = on ? 1 : (box.ownerDocument.defaultView || window).devicePixelRatio || 1, w = on ? on.width : box.clientWidth, h = on ? on.height : box.clientHeight;
  if (!w || !h) return;
  if (cvs.width !== Math.round(w * dpr) || cvs.height !== Math.round(h * dpr)) { cvs.width = Math.round(w * dpr); cvs.height = Math.round(h * dpr); }
  const c = cvs.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
  const k = (Math.min(w, h) / 2) / (RDR.range * NM);
  const toS = (x, y) => { const dx = x - RDR.cx, dy = y - RDR.cy; return [w / 2 + (dx * RDR_C - dy * RDR_S) * k, h / 2 - (dx * RDR_S + dy * RDR_C) * k]; };
  RDR_UI.back = (px, py) => { const a = (px - w / 2) / k, b = (h / 2 - py) / k; return [RDR.cx + a * RDR_C + b * RDR_S, RDR.cy - a * RDR_S + b * RDR_C]; };
  const PAL = rdrPal();
  if (RDR_WX.paths) {   // weather, under everything else
    const T = [k * RDR_C, -k * RDR_S, -k * RDR_S, -k * RDR_C, w / 2 - k * RDR_C * RDR.cx + k * RDR_S * RDR.cy, h / 2 + k * RDR_S * RDR.cx + k * RDR_C * RDR.cy];
    for (let i = 0; i < 6; i++) {
      if (!RDR.wx[i] || !RDR_WX.have[i]) continue;
      c.save(); c.transform(...T); c.fillStyle = PAL.wx[i]; c.fill(RDR_WX.paths[i]);
      if (PAL.stip[i]) { c.clip(RDR_WX.paths[i]); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = rdrStipple(c, PAL.stip[i], PAL.stipCol); c.fillRect(0, 0, w, h); }
      c.restore();
    }
  }
  // range rings about the airport
  c.lineWidth = 1; c.strokeStyle = 'rgb(70,70,70)'; const o = toS(0, 0), far = Math.hypot(w, h) + Math.hypot(o[0] - w / 2, o[1] - h / 2);
  for (let r = RDR.rr; r * NM * k < far && r < 400; r += RDR.rr) { c.beginPath(); c.arc(o[0], o[1], r * NM * k, 0, 7); c.stroke(); }
  // video maps
  c.strokeStyle = 'rgb(205,190,40)'; c.lineCap = 'round'; c.beginPath();   // the video map in FAA yellow; round ends, so a map's smallest marks show as dots
  for (const m of RDR_MAPS) { if (!RDR.maps[m.id]) continue; for (const l of m.lines) for (let i = 0; i < l.length; i += 2) { const q = toS(l[i], l[i + 1]); i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); } }
  c.stroke(); c.lineCap = 'butt';
  // compass around the edge: a tick every 5 degrees, a number every 10
  c.strokeStyle = c.fillStyle = 'rgb(205,190,40)'; c.font = '10px ui-monospace, Menlo, Consolas, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.beginPath();
  for (let b = 0; b < 360; b += 5) {
    const r = b * Math.PI / 180, dx = Math.sin(r), dy = -Math.cos(r), t = Math.min(dx ? (w / 2) / Math.abs(dx) : 1e9, dy ? (h / 2) / Math.abs(dy) : 1e9), L = b % 10 ? 6 : 10;
    c.moveTo(w / 2 + dx * t, h / 2 + dy * t); c.lineTo(w / 2 + dx * (t - L), h / 2 + dy * (t - L));
    if (b % 10 === 0) c.fillText(String(b || 360).padStart(3, '0'), w / 2 + dx * (t - 22), h / 2 + dy * (t - 20));
  }
  c.stroke();
  // tracks
  const fs = [9, 11, 12, 14, 16][RDR.char - 1], lh = fs + 2, phase = Math.floor(Date.now() / 1500) % 2, HIST = ['rgb(30,80,200)', 'rgb(70,70,170)', 'rgb(50,50,130)', 'rgb(40,40,110)', 'rgb(30,30,90)'];
  const dir = RDR_DIRS[RDR.ldrDir], dn = Math.hypot(dir[1], dir[2]), ux = dir[1] / dn, uy = dir[2] / dn;
  for (const t of RDR_UI.tracks.values()) {
    t.hist.forEach((p, i) => { const q = toS(p[0], p[1]); c.fillStyle = HIST[i]; c.beginPath(); c.arc(q[0], q[1], 2.6, 0, 7); c.fill(); });
    const q = toS(t.x, t.y); if (q[0] < -40 || q[1] < -40 || q[0] > w + 40 || q[1] > h + 40) continue;
    c.fillStyle = PAL.trk; c.beginPath(); c.arc(q[0], q[1], 5, 0, 7); c.fill();
    const col = PAL.db; c.fillStyle = c.strokeStyle = col; c.font = `bold ${fs}px ui-monospace, Menlo, Consolas, monospace`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t.sym, q[0], q[1] + 0.5);
    const alt = String(Math.max(0, Math.round(t.alt / 100))).padStart(3, '0'), gs = String(Math.round(t.gs / 10)).padStart(2, '0');
    const lines = t.kind === 'F' ? [t.cs, phase || (!t.sp && !t.type) ? `${alt} ${gs}${t.cwt ? ' ' + t.cwt : ''}` : `${t.sp || alt} ${t.type}`]
      : t.kind === 'P' ? [`${alt} ${gs}${t.cwt ? ' ' + t.cwt : ''}`] : [t.sq || '', alt];
    const L = RDR.ldr ? 8 + RDR.ldr * 10 : 0, ex = q[0] + ux * (7 + L), ey = q[1] + uy * (7 + L);
    if (L) { c.beginPath(); c.moveTo(q[0] + ux * 7, q[1] + uy * 7); c.lineTo(ex, ey); c.stroke(); }
    c.font = `${fs}px ui-monospace, Menlo, Consolas, monospace`; c.textAlign = dir[1] < 0 ? 'right' : 'left'; c.textBaseline = 'middle';
    const tx = ex + (dir[1] < 0 ? -3 : 3), ty = dir[2] < 0 ? ey - (lines.length - 1) * lh - (dir[1] ? 0 : lh / 2) : dir[2] > 0 ? ey + (dir[1] ? 0 : lh / 2) : ey - (lines.length - 1) * lh / 2;
    lines.forEach((s2, i) => c.fillText(s2, tx, ty + i * lh));
  }
  // system status area
  const d = simNow(), p2 = n => String(n).padStart(2, '0'), wx = wxNow();
  c.fillStyle = PAL.list; c.font = `${fs}px ui-monospace, Menlo, Consolas, monospace`; c.textAlign = 'left'; c.textBaseline = 'top';
  const wxl = RDR_WX.have.some(Boolean) ? RDR_WX.have.map((hv, i) => (hv ? (RDR.wx[i] ? `(${i + 1})` : ` ${i + 1} `) : '   ')).join('').trimEnd() : '';   // weather levels there are; in brackets, the ones shown
  [...(wxl ? [wxl] : []), `${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}/${p2(d.getUTCSeconds())} ${wx.alt}`, `${RDR.range}NM`, 'QL: ALL', wx.alt ? `${IATA} ${wx.alt}A` : ''].forEach((s2, i) => c.fillText(s2, 34, 34 + i * lh));
}
let rdrTimer = null;
function rdrOpen() {
  rdrDcb(); rdrScan(); rdrDraw();
  if (!rdrTimer) rdrTimer = setInterval(() => {
    if (!$('rdr').classList.contains('show')) { clearInterval(rdrTimer); rdrTimer = null; return; }
    const now = LINK.on ? performance.now() / 1000 : S.t; if (Math.abs(now - RDR_UI.last) >= 1) { RDR_UI.last = now; rdrScan(); }
    rdrDraw();
  }, 200);
}
{ const dcb = $('rdrdcb'), box = $('rdrbox');
  dcb.addEventListener('click', ev => {
    const b = ev.target.closest('[data-t]'); if (!b) return; const t = b.dataset.t;
    if (t.startsWith('s:')) { RDR_UI.active = RDR_UI.active === t.slice(2) ? null : t.slice(2); RDR_UI.place = false; }
    else if (t === 'place') { RDR_UI.place = !RDR_UI.place; RDR_UI.active = null; }
    else if (t === 'off') { if (RDR.cx || RDR.cy) { RDR_UI.off = [RDR.cx, RDR.cy]; RDR.cx = RDR.cy = 0; } else if (RDR_UI.off) [RDR.cx, RDR.cy] = RDR_UI.off; }
    else if (t.startsWith('m:')) { const id = t.slice(2); RDR.maps[id] = !RDR.maps[id]; }
    else if (t.startsWith('w:')) { const i = +t.slice(2); RDR.wx[i] = !RDR.wx[i]; }
    rdrSave(); rdrDcb(); rdrDraw();
  });
  $('rdr').addEventListener('wheel', ev => {
    ev.preventDefault(); const d = ev.deltaY > 0 ? 1 : -1;
    if (RDR_UI.active) RDR_SPIN[RDR_UI.active].step(RDR_UI.active === 'range' ? d : -d); else RDR_SPIN.range.step(d * (RDR.range > 40 ? 4 : 1));
    rdrSave(); rdrDcb(); rdrDraw();
  }, { passive: false });
  box.addEventListener('mousedown', ev => {
    ev.preventDefault(); const r = box.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    if (RDR_UI.place && RDR_UI.back) { [RDR.cx, RDR.cy] = RDR_UI.back(x, y); RDR_UI.place = false; rdrSave(); rdrDcb(); rdrDraw(); return; }
    if (RDR_UI.active) { RDR_UI.active = null; rdrDcb(); return; }
    if (RDR_UI.back) RDR_UI.drag = { at: RDR_UI.back(x, y) };
  });
  window.addEventListener('mousemove', ev => {
    if (!RDR_UI.drag || !RDR_UI.back) return; const r = box.getBoundingClientRect(), now = RDR_UI.back(ev.clientX - r.left, ev.clientY - r.top);
    RDR.cx += RDR_UI.drag.at[0] - now[0]; RDR.cy += RDR_UI.drag.at[1] - now[1]; rdrDraw();
  });
  window.addEventListener('mouseup', () => { if (RDR_UI.drag) { RDR_UI.drag = null; rdrSave(); rdrDcb(); } });
  if (window.ResizeObserver) new ResizeObserver(() => { if ($('rdr').classList.contains('show')) rdrDraw(); }).observe(box);
  // drag the corner grip to resize; the size is kept
  const size = (w, h) => { box.style.width = Math.max(380, Math.min(window.innerWidth - 20, w)) + 'px'; box.style.height = Math.max(300, Math.min(window.innerHeight - 110, h)) + 'px'; };
  if (RDR.w && RDR.h) size(RDR.w, RDR.h);
  let rs = null;
  $('rdrgrip').addEventListener('mousedown', ev => { ev.preventDefault(); ev.stopPropagation(); rs = { x: ev.clientX, y: ev.clientY, w: box.clientWidth, h: box.clientHeight }; });
  window.addEventListener('mousemove', ev => { if (!rs) return; size(rs.w + ev.clientX - rs.x, rs.h + ev.clientY - rs.y); rdrDraw(); });
  window.addEventListener('mouseup', () => { if (!rs) return; rs = null; RDR.w = box.clientWidth; RDR.h = box.clientHeight; rdrSave(); rdrDraw(); });
}

// The tower display: the information panel the tower works from, laid out after photographs of the one in a real tower.
// Weather, the ATIS code, runways in use and closed runways fill in from the sim (from the vice session when joined);
// the text boxes are yours to write in with a double click. Sunrise and sunset are worked out for the airport for the day.
const TDW_BOXES = [['gs', 'Ground Stops / APREQs / GDPs', 'y'], ['field', IATA + ' Field Conditions', 'y'], ['dephdg', 'Departure Headings', 'y'], ['twy', 'Taxiway Closure', 'r'], ['free', 'Free Form Text', 'y'], ['flow', 'Flow Control', 'y'], ['ots', IATA + ' Equipment OTS', 'r']];
function sunTimes(d, lat, lon) {   // sunrise and sunset, minutes after 0000Z (NOAA's short method)
  const n = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5), g = 2 * Math.PI / 365 * (n - 1), R = Math.PI / 180;
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = Math.acos(Math.cos(90.833 * R) / (Math.cos(lat * R) * Math.cos(dec)) - Math.tan(lat * R) * Math.tan(dec)) / R;
  return [720 - 4 * (lon + ha) - eq, 720 - 4 * (lon - ha) - eq].map(m => ((Math.round(m) % 1440) + 1440) % 1440);
}
const wxOf = raw => {   // what the panel shows from one METAR
  const w = /\b(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT\b/.exec(raw || ''), a = /\bA(\d{4})\b/.exec(raw || ''), t = /\b\d{2}(\d{4})Z\b/.exec(raw || '');
  return { wind: w ? `${w[1]}/${w[2]}${w[3] ? 'G' + w[3] : ''}` : '', alt: a ? a[1].slice(0, 2) + '.' + a[1].slice(2) : '', time: t ? t[1] : '' };
};
function tdwRvr(raw, id) {   // a runway's RVR: its own group in the METAR if there is one; with a mile or more of visibility the sensors read their top value
  const g = new RegExp('\\bR' + id.padStart(id.length < 3 && /\d$/.test(id) ? 2 : 0, '0') + '/[PM]?(\\d{4})(?:V[PM]?\\d{4})?FT').exec(raw || ''); if (g) return String(Math.min(6500, +g[1]));
  const v = /\b(?:(\d+) )?(\d+)(?:\/(\d+))?SM\b/.exec(raw || ''); if (!v) return '';
  const sm = (+v[1] || 0) + (v[3] ? +v[2] / +v[3] : +v[2]); return sm >= 1 ? '6500' : '';
}
// Departure procedures (departures.json): for a runway and an exit fix, the SID, the heading and the altitude.
const DEP = { rwys: PROC.runways || {}, cats: PROC.exitGroups || {} };
const depSet = rwy => { const u = (PROC.sets || []).find(u => u.runway === rwy && !S.cfg.dep.includes(u.unlessDeparting) && DEP.rwys[u.use]); return DEP.rwys[u ? u.use : rwy]; };   // another set while its partner is not departing
// how a pilot names the aircraft type when asked ("say aircraft type")
function acTypeSay(type) {
  const T = String(type || '').toUpperCase(), F = [
    [/^B73|^B3[789]M$/, 'Boeing seven three seven'], [/^B75/, 'Boeing seven five seven'], [/^B76/, 'Boeing seven six seven'], [/^B77/, 'Boeing triple seven'], [/^B78/, 'Boeing seven eight seven'], [/^B74/, 'Boeing seven four seven'],
    [/^A318$/, 'Airbus A three eighteen'], [/^A319$|^A19N$/, 'Airbus A three nineteen'], [/^A320$|^A20N$/, 'Airbus A three twenty'], [/^A321$|^A21N$/, 'Airbus A three twenty one'], [/^A33/, 'Airbus A three thirty'], [/^A34/, 'Airbus A three forty'],
    [/^A35/, 'Airbus A three fifty'], [/^A38/, 'Airbus A three eighty'], [/^BCS/, 'Airbus A two twenty'], [/^A30|^A310$/, 'Airbus A three hundred'], [/^E17|^E75/, 'Embraer one seventy five'], [/^E19|^E29/, 'Embraer one ninety'], [/^E13|^E14/, 'Embraer one forty five'],
    [/^CRJ2$/, 'CRJ two hundred'], [/^CRJ7$/, 'CRJ seven hundred'], [/^CRJ9$/, 'CRJ nine hundred'], [/^MD11$/, 'MD eleven'], [/^MD8/, 'MD eighty'], [/^DH8/, 'Dash eight'], [/^AT7|^AT4/, 'ATR'], [/^C17$/, 'C seventeen'], [/^IL96$/, 'Ilyushin ninety six']];
  for (const [re, name] of F) if (re.test(T)) return name;
  return T ? T.split('').map(c => /\d/.test(c) ? DIGIT[+c] : (PHON[c] || c).toLowerCase()).join(' ') : 'unknown type';
}
// the type alone, the way a crew says it back ("give way to the Embraer", "the 737"), never whose it is
const COMPANY = Object.assign({ BAW: 'British Airways', JAL: 'Japan Airlines', CAL: 'China Airlines', ANA: 'All Nippon', TAP: 'TAP', LOT: 'LOT', ITY: 'ITA', KLM: 'KLM', FDX: 'FedEx', UPS: 'UPS', DHK: 'DHL', GTI: 'Atlas', CKS: 'Kalitta', VIR: 'Virgin', EVA: 'EVA', LVL: 'Level', AEA: 'Air Europa', ABX: 'ABX', CSN: 'China Southern', CES: 'China Eastern', CXA: 'Xiamen', RJA: 'Royal Jordanian', CPA: 'Cathay', SAS: 'SAS', CLX: 'Cargolux' });
// the name on its side: a regional flies in its partner's colours (traffic.json, fliesFor), and which partner can go by the terminal
function liveryOf(o) {
  const f = (TRAFFIC.fliesFor || {})[o.al]; if (typeof f === 'string') return f; if (f) return f[o.term] || f[(o.gate || o.gateDest || {}).term] || f.any || '';
  if (COMPANY[o.al]) return COMPANY[o.al]; const n = CO_NAME[o.al]; if (n) return n.replace(/^(LATAM|Avianca)\b.*/, '$1').replace(/ (Airlines?|Airways|Air Lines)( Brasil| Peru)?$/, ''); return CALLSIGN_SAY[o.al] || '';
}
// How a crew says back which aircraft it was told about: the company and the type, or the type alone, in one of the usual ways. Never its callsign.
const TYPE_WAYS = [[/^E[1279]/, ['Embraer', 'ERJ', 'E-Jet']], [/^CRJ/, ['CRJ', 'regional jet']], [/^B77/, ['triple seven', 'Boeing triple seven']], [/^B7(\d)|^B(3)[789]M$/, m => ['7' + (m[1] || m[2]) + '7', '7' + (m[1] || m[2]) + '7', 'Boeing 7' + (m[1] || m[2]) + '7']], [/^A3|^A[12]\dN$|^BCS/, (m, n) => ['Airbus', n.replace('Airbus ', ''), n]]];
function typeShort(o) {
  if (o.role === 'veh' && !o.type) return o.tug ? 'the tug' : 'the vehicle';
  const n = acTypeSay(o.type), w = TYPE_WAYS.find(x => x[0].test(o.type || '')), L = !w ? [n === 'unknown type' ? 'traffic' : n] : typeof w[1] === 'function' ? w[1](w[0].exec(o.type), n) : w[1], c = Math.random() < 0.75 ? liveryOf(o) : '';
  return `the ${c ? c + ' ' : ''}${anyOf(...L)}`;
}
function depHeadingFor(t) {   // true heading: the procedure's heading for this aircraft's exit, else straight ahead
  const end = RWYEND[t.rwy]; if (!end) return t.hdg;
  for (const [pat, code] of FIX_RULES) { if (code !== t.fix) continue; const g = depProc(t.rwy, pat.replace(/#$/, '')); if (g && +g.hdg) return trueHdg(+g.hdg); }
  return end.hdg;
}
function depProc(rwy, exit) { const g = (depSet(rwy) || []).find(x => x.exits.includes(exit)); return g || null; }
function tdwDepAuto() {   // one column for each departure runway in use, one row for each group of exits
  const R = S.cfg.dep.slice(0, 3); if (!R.length) return '';
  const label = PROC.groupNames || Object.fromEntries(Object.values(DEP.cats).map(x => [x, x.toUpperCase().slice(0, 6)])), groups = Object.keys(label), col = t => String(t).padEnd(7);
  const cell = (rw, exits) => {
    if (!depSet(rw)) return 'NO DATA';
    const v = [...new Set(exits.map(e => depProc(rw, e)).filter(Boolean).map(g => g.hdg || (g.sid.split('.')[1] || g.sid)))];
    return v.length ? v.join('/') : '-';
  };
  const lines = ['<R>' + col('') + R.map(col).join('').trimEnd() + '<Y>'];
  lines.push(col('SID') + R.map(rw => col(depSet(rw) ? depSet(rw)[0].sid.split('.')[0] : '-')).join('').trimEnd());
  for (const g of groups) lines.push(col(label[g]) + R.map(rw => col(cell(rw, Object.keys(DEP.cats).filter(e => DEP.cats[e] === g && e !== 'DEEZZ')))).join('').trimEnd());
  lines.push(col('DEEZZ') + R.map(rw => { const p = depProc(rw, 'DEEZZ'); return col(p ? (p.hdg || p.sid) : depSet(rw) ? '-' : 'NO DATA'); }).join('').trimEnd());
  const alt = [...new Set(R.map(rw => depSet(rw) && depSet(rw)[0].alt).filter(Boolean))];
  if (alt.length) lines.push('CLIMB ' + alt.join('/'));
  return lines.join('<NL>');
}
const TDW_AUTO = { dephdg: tdwDepAuto };
function tdwShow() {
  const d = simNow(), p2 = n => String(n).padStart(2, '0'), raw = S.wx.raw || '', w = wxOf(raw), esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  $('twclock').textContent = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
  $('twmetar').textContent = raw ? (raw.startsWith('METAR') ? raw : 'METAR ' + raw) : '';
  $('twclosed').textContent = RWY.filter(r => r.closed).map(r => r.name).join('  ');
  $('twarr').textContent = S.cfg.arr.join(' ') || 'NONE'; $('twdep').textContent = S.cfg.dep.join(' ') || 'NONE';
  const dirs = new Set([...S.cfg.arr, ...S.cfg.dep].map(r => r.replace(/[LRC]/, ''))); document.querySelectorAll('#twflow span').forEach(el => el.classList.toggle('on', dirs.has(el.dataset.f)));   // every direction in use
  const act = [...new Set([...S.cfg.arr, ...S.cfg.dep])];
  $('twrvr').innerHTML = '<tr><th>RWY</th><th>TD</th><th>MP</th><th>RO</th></tr>' + act.map(id => { const v = tdwRvr(raw, id); return `<tr><td>${id}</td><td>${v}</td><td></td><td>${v}</td></tr>`; }).join('');
  $('twwind').textContent = w.wind || ''; $('twdate').textContent = `${p2(d.getUTCMonth() + 1)}/${p2(d.getUTCDate())}/${d.getUTCFullYear()}`;
  $('twalt').textContent = w.alt || ''; const sun = sunTimes(d, LL0[1], LL0[0]), hm = m => p2(Math.floor(m / 60)) + p2(m % 60); $('twrise').textContent = hm(sun[0]); $('twset').textContent = hm(sun[1]);
  // the airports: this one first, then up to three neighbours there is weather for
  const all = (!S.wx.own && S.wx.all) || {}, others = ((INFO.weather || {}).shown || []).filter(ap => all[ap]).slice(0, 3).map(ap => [ap, all[ap]]);
  $('twaps').innerHTML = `<div class="twap"><b>${IATA}</b><span><small>Arrival ATIS</small><i class="c0">${esc(S.wx.atis || '')}</i></span><span><small>ATIS Time</small><em class="c0">${w.time}</em></span></div>` +
    others.map(([ap, o], i) => { const x = wxOf(o.raw), n = ap.replace(/^K/, ''); return `<div class="twap"><b>${n}</b><span><small>${n} ATIS</small><i class="c${i + 1}">${esc(o.atis || '')}</i></span><span><small>${n} Altimeter</small><em>${x.alt}</em></span></div>`; }).join('');
  idsTick(true);
  for (const [k, , c] of TDW_BOXES) { const el = $('tw_' + k); if (!el.querySelector('textarea')) el.innerHTML = idsHtml((k === 'gs' && FLW.list.length ? FLW.list.map(f => (f.kind === 'gs' ? '<R>' : '<Y>') + idsEsc(flwSay(f))).join('<NL>') + '<Y><NL>' : '') + (idsText()[k] || '') || (TDW_AUTO[k] ? TDW_AUTO[k]() : ''), c === 'r' ? IDS_COL.R : IDS_COL.Y); }
}
for (const [k] of TDW_BOXES) $('tw_' + k).addEventListener('dblclick', () => {
  const el = $('tw_' + k); if (el.querySelector('textarea')) return;
  const auto = TDW_AUTO[k] ? TDW_AUTO[k]() : '', ta = document.createElement('textarea'); ta.value = idsText()[k] || auto.replace(/<NL>/g, '\n'); el.textContent = ''; el.appendChild(ta); ta.focus();
  ta.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Escape') ta.blur(); });
  // what you write replaces the automatic text; clear the box to get the automatic text back
  ta.addEventListener('blur', () => { const v = ta.value.trim().toUpperCase(); idsDo({ do: 'text', box: k, v: v === auto.replace(/<NL>/g, '\n').toUpperCase() ? '' : v }); el.removeChild(ta); tdwShow(); });
});

// ---------------------------------------------------------------- the pages beside the panel: messages, releases, separation, callsigns, emergency, relief
// Figures are from FAA JO 7110.65BB with Change 3: 3-9-6 and 3-9-7 (runway and wake intervals), 5-5-4 (radar), 4-3-4 (release windows), 10-2-1 (emergencies).
const IDS = { tab: 'panel', msgs: [], rel: [], was: null, n: 0, note: '' };
// Signed on together, everyone has the same IDS: the boxes and notes, the releases, the messages and who has acknowledged them, the emergency page. The host keeps it.
// A change made on any copy is a small instruction: done here at once, sent to the host, and what the host then has goes to all. The relief briefing's marks stay one's own.
const idsText = () => (MP.client ? IDS.text || {} : OPT.tdwText || {});
const idsCap = (v, n) => String(v === undefined || v === null ? '' : v).slice(0, n);
function idsApply(o, z) {
  if (o.do === 'text' && TDW_BOXES.some(b => b[0] === o.box)) { const T = { ...idsText(), [o.box]: idsCap(o.v, 1500) }; if (MP.client) IDS.text = T; else { OPT.tdwText = T; saveOpt(); } }
  else if (o.do === 'ack') { for (const m of IDS.msgs) if ((o.id === 'all' || m.id === +o.id) && !m.ack) { m.ack = Date.now(); } }
  else if (o.do === 'reldel') { const t = S.targets.find(x => x.cs === o.cs && x.role === 'dep'); if (t && !MP.client) for (const f of FLW.list) if (flwHits(f, t)) FLW.skip.add(f.id + '/' + t.cs); IDS.rel = IDS.rel.filter(r => r.cs !== o.cs); }
  else if (o.do === 'flow') { const p = flwParse(idsCap(o.for, 80)), end = +o.end; if (MP.client || FLW.list.length > 11 || !(end > +simNow()) || end - simNow() > 24 * 36e5 || !(p.dests.length + p.fixes.length)) return; const c = p.dests.map(a => CENTER_OF[a]).find(Boolean) || (FLW_VIA.find(v => v[1].split(' ').some(x => p.fixes.some(y => fixCode(y) === fixCode(x)))) || [])[0] || CENTER_OF[ICAO] || 'CTR'; flwAdd({ kind: o.kind, ctr: c, dests: p.dests, fixes: p.fixes, why: idsCap(o.why, 40).toUpperCase(), end }); }
  else if (o.do === 'flowend') { const f = FLW.list.find(x => x.id === +o.id); if (f && !MP.client) flwEnd(f); }
  else if (o.do === 'relask') { const r = IDS.rel.find(x => x.cs === o.cs && !x.done); if (r && r.ctr && !r.gs && !r.ask) { r.t = null; r.ask = S.t + 12 + Math.random() * 25; } }
  else if (o.do === 'rel') { const cs = idsCap(o.cs, 8).toUpperCase().replace(/[^A-Z0-9]/g, ''), t = o.t && ['at', 'before', 'after', 'any'].includes(o.t.kind) && (o.t.kind === 'any' || isFinite(o.t.at)) ? { kind: o.t.kind, at: +o.t.at || undefined } : null; if (!cs) return; let r = IDS.rel.find(x => x.cs === cs && !x.done); if (!r) { if (IDS.rel.length > 60) return; IDS.rel.push(r = { cs, dest: '' }); } r.t = t; r.edct = !!o.edct; r.fid = 0; r.was = undefined; if (o.dest) r.dest = idsCap(o.dest, 6).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  else if (o.do === 'em') { const E = emKeep(), i = +o.i; if (!(i >= 0 && i < 40)) return; E.on = o.on ? [...new Set([...E.on, i])] : E.on.filter(x => x !== i); idsEmKept(); }
  else if (o.do === 'fire' || o.do === 'fireoff') { const t = !MP.client && S.targets.find(x => x.cs === o.cs && x.role !== 'veh'); if (t && o.do === 'fire') fireSend(t, FIRE.G.some(g => g.ac === t && !g.solo)); else if (t) { const g = FIRE.G.find(x => x.ac === t && !x.solo && x.phase !== 'home'); if (g) atcOwn(chiefOf(g).lead.cs + ' HOME'); } }
  else if (o.do === 'emnote') { emKeep().note = idsCap(o.v, 3000); idsEmKept(); }
  else if (o.do === 'emclr') { const E = emKeep(); E.on = []; E.note = ''; idsEmKept(); }
  IDS.dirty = true;
}
const idsEmKept = () => { if (!MP.client) saveOpt(); };
function idsDo(o) { idsApply(o); if (MP.client) { IDS.wait = performance.now(); MP.tell({ k: 'ids', ids: JSON.stringify(o) }); } }
const idsPack = () => ({ k: 'ids', resc: rescueRows(), text: idsText(), em: emKeep(), n: IDS.n, msgs: IDS.msgs.map(m => ({ id: m.id, level: m.level, text: m.text, z: m.z, age: Date.now() - m.at, ack: m.ack ? Date.now() - m.ack + 1 : 0 })), rel: IDS.rel.map(r => ({ cs: r.cs, dest: r.dest, t: r.t && { kind: r.t.kind, at: r.t.at }, edct: !!r.edct, done: r.done || 0, late: !!r.late, status: r.status || '', gs: r.gs || 0, ctr: r.ctr || '', ask: r.ask ? 1 : 0 })), flow: FLW.list.map(f => ({ id: f.id, kind: f.kind, ctr: f.ctr, dests: f.dests, fixes: f.fixes, why: f.why, end: f.end })) });
let idsSent = '';
function idsShare(id) {      // the host, once a second and when something changes: to all, only if it is not what they have
  if (!MP.on || MP.client || !NATIVE) return; const p = idsPack(), key = JSON.stringify([p.text, p.em, p.msgs.map(m => [m.id, !!m.ack]), p.rel, p.flow, p.resc]); if (!id && key === idsSent) return; if (!id) idsSent = key; NATIVE.mp.send(id || '', p);
}
function idsTake(m) {      // a guest, what the host has
  if (IDS.wait && performance.now() - IDS.wait < 700) { setTimeout(() => { if (MP.client) MP.tell({ k: 'ids', ids: '{"do":"get"}' }); }, 800); IDS.wait = 0; return; }      // something was changed here a moment ago and is still on its way there
  const now = Date.now(), T = {}; for (const [k] of TDW_BOXES) if (m.text && typeof m.text[k] === 'string') T[k] = idsCap(m.text[k], 1500); IDS.text = T;
  const e = m.em || {}, E = IDS.em = { on: (Array.isArray(e.on) ? e.on : []).filter(x => Number.isInteger(x) && x >= 0 && x < 40), note: idsCap(e.note, 3000) }, had = new Set(IDS.msgs.map(x => x.id));
  IDS.msgs = (Array.isArray(m.msgs) ? m.msgs : []).slice(0, 40).map(x => ({ id: +x.id || 0, level: Math.min(3, Math.max(1, +x.level || 1)), text: idsCap(x.text, 300), z: idsCap(x.z, 6).replace(/\D/g, ''), at: now - (+x.age || 0), ack: x.ack ? now - (+x.ack || 1) : 0 }));
  if (IDS.msgs.some(x => x.level === 3 && !x.ack && !had.has(x.id)) && $('tdw').classList.contains('show')) beep.once();
  IDS.rel = (Array.isArray(m.rel) ? m.rel : []).slice(0, 80).map(x => ({ cs: idsCap(x.cs, 8), dest: idsCap(x.dest, 6), t: x.t && ['at', 'before', 'after', 'any'].includes(x.t.kind) ? { kind: x.t.kind, at: +x.t.at || 0 } : null, edct: !!x.edct, done: +x.done || 0, late: !!x.late, status: idsCap(x.status, 14), gs: +x.gs || 0, ctr: idsCap(x.ctr, 3).replace(/[^A-Z]/g, ''), ask: x.ask ? 1 : 0 }));
  { const w = a => (Array.isArray(a) ? a : []).slice(0, 12).map(x => idsCap(x, 6).replace(/[^A-Z0-9]/g, '')); FLW.list = (Array.isArray(m.flow) ? m.flow : []).slice(0, 12).map(f => ({ id: +f.id || 0, kind: flwKind(f.kind), ctr: idsCap(f.ctr, 3).replace(/[^A-Z]/g, ''), dests: w(f.dests), fixes: w(f.fixes), why: idsCap(f.why, 40), end: +f.end || 0 })); }
  IDS.resc = (Array.isArray(m.resc) ? m.resc : []).slice(0, 12).map(x => { const o = {}; for (const k of ['cs', 'type', 'what', 'rwy', 'st', 'med', 'gate']) o[k] = idsCap(x[k], 60); for (const k of ['souls', 'n']) o[k] = +x[k] || 0; for (const k of ['dec', 'can', 'off']) o[k] = !!x[k]; return o; });
  const nt = $('emnote'); if (IDS.tab === 'emrg') { if (nt && document.activeElement === nt) document.querySelectorAll('[data-em]').forEach(c => { c.checked = E.on.includes(+c.dataset.em); }); else emShow(); }
  if ($('tdw').classList.contains('show')) tdwShow();
}
const idsEsc = t => String(t === undefined || t === null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const idsHm = ms => { const d = new Date(ms); return String(d.getUTCHours()).padStart(2, '0') + String(d.getUTCMinutes()).padStart(2, '0'); };
// flight category and what stands out in a METAR
function wxCat(raw) {
  const body = String(raw || '').split(' RMK')[0]; if (!body) return null; let sm = null, cig = null; const flags = [];
  const v = /\b(M)?(?:(\d+) )?(\d+)(?:\/(\d+))?SM\b/.exec(body); if (v) sm = (+v[2] || 0) + (v[4] ? +v[3] / +v[4] : +v[3]);
  for (const m of body.matchAll(/\b(?:BKN|OVC|VV)(\d{3})/g)) { const h = +m[1] * 100; if (cig === null || h < cig) cig = h; }
  const cat = (sm !== null && sm < 1) || (cig !== null && cig < 500) ? 'LIFR' : (sm !== null && sm < 3) || (cig !== null && cig < 1000) ? 'IFR' : (sm !== null && sm <= 5) || (cig !== null && cig <= 3000) ? 'MVFR' : 'VFR';
  if (cig !== null && cig < 1000) flags.push('CIG ' + cig); if (sm !== null && sm < 3 && v) flags.push('VIS ' + v[0].replace('SM', '') + 'SM');
  const w = /\b(?:\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT\b/.exec(body); if (w && w[2] && +w[2] >= 25) flags.push(`GUST ${+w[2]}KT`); else if (w && +w[1] >= 25) flags.push(`WIND ${+w[1]}KT`);
  if (/\s[+-]?(?:VC)?TS[A-Z]*\b/.test(body)) flags.push('TS'); if (/\s[+-]?FZ(?:RA|DZ|RADZ|DZRA)\b/.test(body)) flags.push('FREEZING PRECIP'); if (/\bWS\d{3}/.test(body)) flags.push('WIND SHEAR'); if (raw === S.wx.raw && wxPerf().rank) flags.push('BRAKING ACTION ADVISORIES');
  const t = /\b(\d{2})(\d{2})(\d{2})Z\b/.exec(body); if (t) { const n = simNow(), o = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), +t[1], +t[2], +t[3])); if (o - n > 864e5) o.setUTCMonth(o.getUTCMonth() - 1); const min = (n - o) / 60e3; if (min > 75 && min < 40000) flags.push('METAR ' + (min < 180 ? Math.round(min) + ' MIN OLD' : 'OLD')); }
  return { cat, flags };
}
const CAT_COL = { VFR: '#35e04a', MVFR: '#00c8e8', IFR: '#ff4040', LIFR: '#ff5cf4' };
// level 3 is red, sounds and flashes until it is acknowledged; 2 is amber and flashes for 15 seconds; 1 is blue
function idsMsg(level, text) { IDS.msgs = IDS.msgs.filter(m => !(m.text === text && !m.ack)); IDS.msgs.unshift({ id: ++IDS.n, level, text, z: idsHm(+simNow()), at: Date.now(), ack: 0 }); if (IDS.msgs.length > 40) IDS.msgs.length = 40; if (level === 3 && $('tdw').classList.contains('show')) beep.once(); }
// ---------------------------------------------------------------- departure flow: ground stops, ground delay programs, metering and call for release
// A ground stop comes from the Command Center: nobody goes to that airport until it ends (4-3-5). Call for release comes from a center: it fits each departure
// into its stream, so the tower calls it for a time (4-3-4). A ground delay program and metering
// give each flight its EDCT without being asked: late ones in a program, closer ones under metering. Two or so an hour come by themselves (Simulation, Realism), and anyone can put one in on the IDS.
const FLW = { list: [], n: 0, next: 0, t: 0, on: null, said: new Set(), skip: new Set(), slot: {} };
const FLW_STOP = 'KBOS KORD KATL KCLT KDFW KDEN KSFO KLAX KMIA KFLL KMCO KTPA KDCA KIAD KRDU KDTW KMSP KSEA KLAS KPHX KAUS KIAH KBNA KBUF KSAN'.split(' ');
const FLW_SNOW = /^K(BOS|ORD|DTW|MSP|DEN|BUF|DCA|IAD)$/, FLW_LOW = /^K(BOS|SFO|SEA|LAX|SAN|DCA|IAD|IAH|CLT|ATL)$/, FLW_RAIN = /^K(MCO|TPA|MIA|FLL|ATL|CLT|DFW|IAH|AUS|BNA|DCA|IAD|RDU|ORD|DEN|BOS)$/;
const FLW_VIA = ICAO === 'KJFK' ? [['ZDC', 'WHITE DIXIE'], ['ZDC', 'RBV ARD'], ['ZDC', 'SHIPP WAVEY']] : [];
const flwName = a => String(a).replace(/^K(?=...$)/, ''), flwFor = f => [...f.dests.map(flwName), ...f.fixes].join('/');
const FLW_KINDS = ['gs', 'gdp', 'met', 'cfr'], flwKind = k => (FLW_KINDS.includes(k) ? k : 'cfr'), flwWhat = f => `${{ gs: 'GROUND STOP', gdp: 'GROUND DELAY PROGRAM', met: `${f.ctr} METERING`, cfr: `${f.ctr} CALL FOR RELEASE` }[f.kind]} ${flwFor(f)}`;
const flwSay = f => `${flwWhat(f)} UNTIL ${idsHm(f.end)}Z${f.why ? ', ' + f.why : ''}`;
const flwHits = (f, t) => f.dests.includes(t.dest) || (!!t.fix && f.fixes.some(x => fixCode(x) === t.fix));
const flwDeps = () => S.targets.filter(t => t.role === 'dep' && !t.tow && t.cs && ['atgate', 'push', 'ready', 'taxi', 'holding', 'lineup', 'lined'].includes(t.phase));
const flwAt = (t, kind) => FLW.list.find(f => (!kind || f.kind === kind) && flwHits(f, t) && !FLW.skip.has(f.id + '/' + t.cs));
const flwRow = cs => IDS.rel.find(r => r.cs === cs && !r.done && r.flow);
const flwLocal = () => { const p = new Intl.DateTimeFormat('en-US', { timeZone: INFO.timeZone, hourCycle: 'h23', hour: 'numeric', month: 'numeric' }).formatToParts(simNow()), g = k => +p.find(x => x.type === k).value; return { h: g('hour'), m: g('month') }; };
function flwWhy(a) {      // a reason that goes with the place, the month and the hour
  const { h, m } = flwLocal(), c = ['VOLUME', 'VOLUME', 'RUNWAY CLOSED', 'EQUIPMENT'];
  if (m >= 4 && m <= 9 && h >= 12 && FLW_RAIN.test(a)) c.push('THUNDERSTORMS', 'THUNDERSTORMS', 'THUNDERSTORMS', 'THUNDERSTORMS'); if ((m >= 11 || m <= 3) && FLW_SNOW.test(a)) c.push('SNOW', 'SNOW', 'SNOW'); if (h < 13 && FLW_LOW.test(a)) c.push('LOW CEILINGS', 'LOW CEILINGS'); if (m <= 4 || m >= 10) c.push('WIND'); return rnd(c);
}
function flwAdd(f) {
  const now = Math.floor(+simNow() / 60e3) * 60e3, o = { id: ++FLW.n, kind: flwKind(f.kind), ctr: idsCap(f.ctr, 3), dests: f.dests || [], fixes: f.fixes || [], why: idsCap(f.why, 40), end: f.end || now + f.min * 60e3, auto: !!f.auto, avg: 15 + Math.floor(Math.random() * 26) };
  FLW.list.push(o); const L = flwDeps().filter(t => flwHits(o, t)).map(t => t.cs); idsMsg(o.kind === 'gs' ? 3 : 2, `${flwSay(o)}${L.length ? `: ${L.slice(0, 6).join(', ')}${L.length > 6 ? ' ...' : ''}` : ''}`); flwRows(true); return o;
}
function flwEnd(f, quiet) {
  FLW.list = FLW.list.filter(x => x !== f); if (!quiet) idsMsg(2, `${flwWhat(f)} IS OVER`); flwRows();
}
const flwReset = () => { FLW.list = []; FLW.skip.clear(); FLW.slot = {}; FLW.next = 0; FLW.on = null; IDS.rel = IDS.rel.filter(r => !r.flow); };
// one by itself: a place your own departures are going to more often than not, so that it is something to work with
function flwAuto() {
  const { h } = flwLocal(); if (h < 6 || h >= 23) return false;      // nobody is short of room at night
  const D = flwDeps(), n = f => D.filter(t => flwHits(f, t)).length, pool = new Set((PROC.exitsFor || []).flatMap(x => x[1].split(' '))), taken = new Set(FLW.list.flatMap(f => [...f.dests, ...f.fixes])), busy = (h >= 6 && h < 11) || (h >= 14 && h < 22);
  const pick = L => { const w = L.map(f => 1 + 6 * Math.min(3, n(f))); let u = Math.random() * w.reduce((a, b) => a + b, 0); return L.find((f, i) => (u -= w[i]) <= 0) || L[0]; };
  if (!FLW.list.some(f => f.kind === 'gs') && (!busy || Math.random() < 0.3)) { const L = FLW_STOP.filter(a => pool.has(a) && a !== ICAO && !taken.has(a)).map(a => ({ dests: [a], fixes: [] })); if (!L.length) return false; const f = pick(L), why = flwWhy(f.dests[0]), gdp = !FLW.list.some(x => x.kind === 'gdp') && Math.random() < 0.4; flwAdd({ ...f, kind: gdp ? 'gdp' : 'gs', why, min: gdp ? 90 + 30 * Math.floor(Math.random() * 4) : 25 + 5 * Math.floor(Math.random() * 6), auto: true }); return true; }
  if (!busy || FLW.list.filter(f => f.kind === 'cfr' || f.kind === 'met').length > 1) return false; const by = {};
  for (const a of pool) if (/^K/.test(a) && CENTER_OF[a] && CENTER_OF[a] !== CENTER_OF[ICAO] && FLW_STOP.includes(a) && !taken.has(a)) (by[CENTER_OF[a]] = by[CENTER_OF[a]] || []).push(a);
  const L = [...Object.entries(by).map(([ctr, dests]) => ({ ctr, dests, fixes: [] })), ...FLW_VIA.map(([ctr, x]) => ({ ctr, dests: [], fixes: x.split(' ') })).filter(f => !f.fixes.some(x => taken.has(x)))]; if (!L.length) return false;
  if (Math.random() < 0.4) {      // metering is for one airport
    const M = L.flatMap(f => f.dests.map(a => ({ ctr: f.ctr, dests: [a], fixes: [] }))); if (M.length) { flwAdd({ ...pick(M), kind: 'met', why: 'VOLUME', min: 60 + 15 * Math.floor(Math.random() * 5), auto: true }); return true; }
  }
  flwAdd({ ...pick(L), kind: 'cfr', why: rnd(['VOLUME', 'VOLUME', 'COMPACTED DEMAND']), min: 45 + 15 * Math.floor(Math.random() * 4), auto: true }); return true;
}
// the release list has a line for each of your departures it touches; a line you made yourself with a time on it stays as it is
function flwRows(quiet) {
  const D = flwDeps(), took = r => { r.t = null; r.edct = false; r.fid = 0; r.was = undefined; };      // fid: the program whose EDCT it has; 0 once you have given it one or told the crew
  for (const t of D) {
    const gs = flwAt(t, 'gs'), c = flwAt(t, 'cfr'), e = flwAt(t, 'gdp') || flwAt(t, 'met'), f = gs || e || c; let r = IDS.rel.find(x => x.cs === t.cs && !x.done); if (r && r.fid && (!e || e.id !== r.fid || (gs && r.t && r.t.at < gs.end))) took(r); if (!f) continue;
    if (!r) { if (IDS.rel.length > 60) continue; IDS.rel.push(r = { cs: t.cs, dest: t.dest || '', t: null, edct: false, flow: f.id }); } else if (!r.flow && !r.t) r.flow = f.id;
    r.gs = gs ? gs.end : 0; if (r.flow) { r.flow = f.id; r.ctr = c ? c.ctr : ''; if (gs) r.ask = 0; }
    if (e && !gs && r.flow && !r.ask) { const again = !!r.t && r.edct && !['lineup', 'lined'].includes(t.phase) && relState(r) === 'missed'; if (!r.t || again) { r.t = { kind: 'at', at: flwEdct(e, t, again) }; r.edct = true; r.fid = e.id; r.was = undefined; if (again || !quiet) idsMsg(again ? 2 : 1, `${r.cs} ${again ? 'MISSED ITS EDCT, NEW ONE' : 'EDCT'} ${idsHm(r.t.at)}Z`); } }
  }
  for (const r of IDS.rel) if ((r.flow || r.gs) && !r.done) { const t = D.find(x => x.cs === r.cs); if (t) { if (!flwAt(t, 'gs')) r.gs = 0; if (r.flow && !flwAt(t) && !r.t) r.off = true; else if (r.flow && !flwAt(t, 'cfr')) r.ctr = ''; } else if (!S.targets.some(x => x.cs === r.cs && x.phase !== 'gone')) r.off = !!r.flow; }
  IDS.rel = IDS.rel.filter(r => !r.off);
}
// the EDCT a program gives: when it could be off by itself, and the delay on top of that, clear of the others' (4 minutes apart in a program, 6 under metering). One already taxiing, or that missed its time, waits less.
function flwEdct(f, t, again) {
  const now = Math.ceil(+simNow() / 60e3) * 60e3, p = t.phase, base = p === 'atgate' ? 25 : p === 'push' || p === 'ready' ? 18 : p === 'taxi' ? 12 : 8, more = f.kind === 'met' || again ? Math.random() * 10 : f.avg * (0.5 + Math.random()) * (p === 'atgate' ? 1 : 0.4), gap = f.kind === 'met' ? 6 : 4, k = 'E' + f.id;
  let at = now + Math.round(base + more) * 60e3; const T = (FLW.slot[k] = (FLW.slot[k] || []).filter(x => x > now)); while (T.some(x => Math.abs(x - at) < gap * 60e3)) at += 60e3; T.push(at); return at;
}
// the center's answer: a time this aircraft can make from where it is, and not on top of the last one it gave
function flwAnswer(r) {
  const t = S.targets.find(x => x.cs === r.cs && x.role === 'dep' && x.phase !== 'gone'); r.ask = 0; if (!t || !r.ctr || r.gs) return; const now = +simNow(), p = t.phase, [a, b] = p === 'atgate' ? [22, 30] : p === 'push' || p === 'ready' ? [16, 24] : p === 'taxi' ? [7, 14] : [3, 8];
  let at = Math.ceil(now / 60e3) * 60e3 + (a + Math.floor(Math.random() * (b - a + 1))) * 60e3; const T = (FLW.slot[r.ctr] = (FLW.slot[r.ctr] || []).filter(x => x > now)); while (T.some(x => Math.abs(x - at) < 2 * 60e3)) at += 60e3; T.push(at);
  r.t = { kind: 'at', at }; r.edct = false; r.was = undefined; idsMsg(2, `${r.ctr}: ${r.cs} RELEASED AT ${idsHm(at)}Z`);
}
function flwStep() {
  if (MP.client) return; if (S.t < FLW.t - 5) { FLW.next = 0; for (const r of IDS.rel) if (r.ask) r.ask = S.t + 20; } else if (S.t < FLW.t + 1) return; FLW.t = S.t; const on = OPT.flow !== false && !LINK.on, now = +simNow();
  if (on !== FLW.on) { FLW.on = on; FLW.next = 0; if (!on) for (const f of FLW.list.filter(x => x.auto)) flwEnd(f, true); }      // vice's own controllers see to the flow when joined to it
  if (on && !FLW.next) FLW.next = S.t + 480 + Math.random() * 720; if (on && S.t >= FLW.next) FLW.next = S.t + (flwAuto() ? 1200 + Math.random() * 1200 : 600);
  for (const f of [...FLW.list]) if (now >= f.end) { if (f.auto && f.kind === 'gs' && !f.more && Math.random() < 0.3) { f.more = true; f.end += 15 * 60e3; idsMsg(3, `GROUND STOP ${flwFor(f)} EXTENDED UNTIL ${idsHm(f.end)}Z`); } else flwEnd(f); }
  flwRows(); for (const r of IDS.rel) if (r.ask && S.t >= r.ask) flwAnswer(r);
}
// what is typed on the IDS: airports and exits, BOS or KBOS, WHITE
function flwParse(s) {
  const dests = [], fixes = [], bad = []; for (const w of String(s || '').toUpperCase().split(/[\s,/]+/).filter(Boolean).slice(0, 12)) { const a = w.length === 3 && CENTER_OF['K' + w] ? 'K' + w : w; if (fixCode(w)) fixes.push(w); else if (/^[A-Z]{4}$/.test(a) && (CENTER_OF[a] || (PROC.exitsFor || []).some(x => x[1].split(' ').includes(a)))) dests.push(a); else bad.push(w.slice(0, 8)); }
  return { dests: [...new Set(dests)], fixes: [...new Set(fixes)], bad };
}
function flwForm() {
  const p = flwParse($('flwfor').value), u = $('flwuntil').value.trim(), t = u ? relParse(u) : { kind: 'at', at: Math.floor(+simNow() / 60e3) * 60e3 + 60 * 60e3 }, out = x => { $('flwnote').textContent = x; };
  if (p.bad.length) return out(`${p.bad.join(', ')} is not an airport or a departure fix here.`); if (!p.dests.length && !p.fixes.length) return out('Type an airport or a departure fix, such as BOS or WHITE.'); if (!t || t.kind !== 'at' || t.at <= +simNow()) return out('Until: a time to come, 0215 or +45.');
  idsDo({ do: 'flow', kind: $('flwkind').value, for: [...p.dests, ...p.fixes].join(' '), end: t.at, why: $('flwwhy').value.trim() }); $('flwfor').value = $('flwuntil').value = $('flwwhy').value = ''; out(''); idsShow();
}
// a release time as it is given: 2300, +5, NOW, ANY, B2300 or B+10 (before), A2300 or A+10 (after)
function relParse(x) {
  const m = /^(A|B)?(?:(\d{4})Z?|\+(\d{1,3}))$|^(NOW|ANY)$/i.exec(String(x || '').trim()); if (!m) return null; const now = +simNow();
  if (m[4]) return /ANY/i.test(m[4]) ? { kind: 'any' } : { kind: 'at', at: Math.floor(now / 60e3) * 60e3 };
  let at; if (m[3] !== undefined) at = Math.floor(now / 60e3) * 60e3 + +m[3] * 60e3;
  else { const h = +m[2].slice(0, 2), mi = +m[2].slice(2); if (h > 23 || mi > 59) return null; const d = new Date(now); at = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, mi); if (at - now > 12 * 36e5) at -= 864e5; else if (now - at > 12 * 36e5) at += 864e5; }
  return { kind: m[1] ? (m[1].toUpperCase() === 'A' ? 'after' : 'before') : 'at', at };
}
const relWin = r => (!r.t ? null : r.t.kind === 'any' ? [-Infinity, Infinity] : r.t.kind === 'after' ? [r.t.at, Infinity] : r.t.kind === 'before' ? [-Infinity, r.t.at + 60e3 - 1] : r.edct ? [r.t.at - 5 * 60e3, r.t.at + 6 * 60e3 - 1] : [r.t.at - 2 * 60e3, r.t.at + 2 * 60e3 - 1]);      // 4-3-4: airborne from 2 minutes before to 1 minute after; an EDCT, 5 either side
const relSay = r => (!r.t ? 'NO TIME YET' : r.t.kind === 'any' ? 'ANY TIME' : r.t.kind === 'after' ? `AFTER ${idsHm(r.t.at)}Z` : r.t.kind === 'before' ? `BEFORE ${idsHm(r.t.at)}Z` : `${idsHm(relWin(r)[0])}-${idsHm(relWin(r)[1])}Z`);
const relStatus = t => (!t ? 'NOT ON SCOPE' : ['climb'].includes(t.phase) || (t.phase === 'takeoff' && t.alt > 0) ? 'AIRBORNE' : t.phase === 'atgate' ? 'RAMP' : t.phase === 'push' ? 'PUSH' : ['holding', 'lineup', 'lined', 'takeoff'].includes(t.phase) ? 'READY' : t.hold ? 'HOLD' : t.phase === 'ready' ? 'RAMP' : 'TAXI');
const relState = r => { const w = relWin(r), n = +simNow(); return r.done ? 'done' : r.gs ? 'stop' : !w ? 'none' : n < w[0] ? 'early' : n > w[1] ? 'missed' : 'go'; };
// once a second: what has changed, and the release list against the clock
function idsTick(open) {
  if (MP.client) { IDS.was = null; if (open) idsShow(); return; }      // the host's list and the host's messages
  const gs = (idsText().gs || '').replace(/<[^>]+>/g, ' ').trim(), cl = RWY.filter(r => r.closed).map(r => r.name).join(' '), now = { atis: S.wx.atis || '', arr: S.cfg.arr.join(' '), dep: S.cfg.dep.join(' '), gs, cl, cat: (wxCat(S.wx.raw) || {}).cat || '' }, w = IDS.was; IDS.was = now;
  if (w) {
    if (now.atis && w.atis && now.atis !== w.atis) idsMsg(2, `${ICAO} ATIS ${now.atis}`);
    if (now.arr !== w.arr || now.dep !== w.dep) idsMsg(2, `RUNWAYS: ARR ${now.arr || 'NONE'}, DEP ${now.dep || 'NONE'}`);
    if (now.cl !== w.cl) idsMsg(2, now.cl ? `RUNWAY CLOSED: ${now.cl}` : 'NO RUNWAYS CLOSED');
    if (now.cat && w.cat && now.cat !== w.cat) idsMsg(2, `${ICAO} NOW ${now.cat}`);
    if (now.gs !== w.gs) idsMsg(now.gs ? 3 : 2, now.gs ? `FLOW: ${now.gs}` : 'GROUND STOPS, APREQS AND GDPS CLEARED');
  }
  for (const r of IDS.rel) {
    const t = S.targets.find(x => x.cs === r.cs && x.role === 'dep' && x.phase !== 'gone'); if (t) { r.seen = true; r.dest = t.dest || r.dest; }
    r.status = r.done ? 'AIRBORNE' : relStatus(t); const st = relState(r);
    if (!r.done && r.status === 'AIRBORNE') { r.done = +simNow(); r.late = ['early', 'missed', 'none', 'stop'].includes(st); idsMsg(r.late ? 3 : 1, `${r.cs} AIRBORNE ${idsHm(r.done)}Z${st === 'early' ? ', EARLY' : st === 'missed' ? ', LATE' : st === 'none' ? ', NO RELEASE' : st === 'stop' ? `, GROUND STOP ${flwName(r.dest)}` : ''}`); }
    else if (!r.done && st !== r.was) { if (st === 'go' && r.t.kind !== 'any') idsMsg(1, `${r.cs} RELEASE WINDOW OPEN, ${relSay(r)}`); if (st === 'missed') idsMsg(3, `${r.cs} MISSED ITS RELEASE, ${relSay(r)}`); r.was = st; }
  }
  IDS.rel = IDS.rel.filter(r => !(r.done && +simNow() - r.done > 180e3)); IDS.msgs = IDS.msgs.filter(m => !(m.ack && Date.now() - m.ack > 20e3)); idsShare();
  if (open) idsShow();
}
const idsTyping = el => el && document.activeElement && el.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
function idsShow(force) {
  const live = IDS.msgs.filter(m => !m.ack).length, c = wxCat(S.wx.raw), M = $('twmsgs'), put = (el, h) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } };
  put($('twcat'), c ? `<b style="color:${CAT_COL[c.cat]};border-color:${CAT_COL[c.cat]}">${c.cat}</b>${c.flags.map(f => `<i>${f}</i>`).join('')}` : '');
  { const d = simNow(); $('twlocal').textContent = new Intl.DateTimeFormat('en-US', { timeZone: INFO.timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).format(d) + 'L'; }
  put(M, `<span class="h">MESSAGES${live ? ` (${live})` : ''}</span><div class="l">${[...IDS.msgs].sort((x, y) => (y.level === 3 && !y.ack) - (x.level === 3 && !x.ack)).slice(0, 12).map(m => `<button type="button" data-ack="${m.id}" class="m${m.level}${m.ack ? ' ack' : (m.level === 3 || (m.level === 2 && Date.now() - m.at < 15e3)) ? ' fl' : ''}" title="Click to acknowledge">${m.z}Z ${idsEsc(m.text)}</button>`).join('') || '<span class="none">Nothing new</span>'}</div>${live ? '<button type="button" data-ack="all" class="all">ACK ALL</button>' : ''}`);
  document.querySelectorAll('#twtabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === IDS.tab));
  document.querySelectorAll('#tdw [data-pg]').forEach(p => { p.style.display = p.dataset.pg === IDS.tab ? '' : 'none'; });
  if (IDS.tab === 'rel') {
    put($('flwlist'), FLW.list.length ? FLW.list.map(f => `<div class="fl ${f.kind}"><span>${idsEsc(flwSay(f))}</span><button type="button" data-flwend="${f.id}">End it</button></div>`).join('') : '<p class="note">None in effect.</p>');
    const n = {}, P = r => { if (r.t || r.done || !r.dest) return ''; n[r.dest] = (n[r.dest] || 0) + 1; return ` (${idsEsc(r.dest.replace(/^K/, ''))} ${n[r.dest]})`; };
    put($('idsrel'), IDS.rel.length ? `<table><tr><th>Flight</th><th>To</th><th>Status</th><th>Airborne</th><th></th><th></th></tr>${IDS.rel.map(r => `<tr class="${relState(r)}${r.late ? ' late' : ''}"><td>${idsEsc(r.cs)}</td><td>${idsEsc((r.dest || '').replace(/^K(?=...$)/, ''))}${P(r)}</td><td>${r.status || ''}</td><td>${r.done ? idsHm(r.done) + 'Z' : r.gs ? `STOPPED UNTIL ${idsHm(r.gs)}Z` : r.ask ? `CALLING ${r.ctr}` : relSay(r)}${r.edct && r.t ? ' EDCT' : ''}</td><td>${relState(r) === 'go' ? 'RELEASED' : relState(r) === 'early' ? 'HOLD' : relState(r) === 'missed' ? 'NEW TIME' : relState(r) === 'stop' ? 'GROUND STOP' : relState(r) === 'none' ? 'NOT RELEASED' : r.late ? 'CHECK' : ''}</td><td>${r.ctr && !r.done && !r.gs && !r.ask && ['none', 'missed'].includes(relState(r)) ? `<button type="button" data-relask="${idsEsc(r.cs)}">Call ${r.ctr}</button>` : ''}<button type="button" data-reled="${idsEsc(r.cs)}">Change</button><button type="button" data-reldel="${idsEsc(r.cs)}">Delete</button></td></tr>`).join('')}</table>` : '<p class="note">No releases. Add the ones approach or the center wants to release.</p>');
  }
  if (IDS.tab === 'relief') reliefShow();
  if (IDS.tab === 'emrg' && $('emnow')) put($('emnow'), emNow());
  if (force && IDS.tab === 'sep') sepShow(); if (force && IDS.tab === 'cs') csShow(); if (force && IDS.tab === 'emrg') emShow();
}
function relAdd() {
  const cs = $('relcs').value.trim().toUpperCase().replace(/\s+/g, ''), tx = $('reltm').value.trim(), t = tx ? relParse(tx) : null, out = x => { $('relnote').textContent = x; };
  if (!cs) return out('Type the callsign.'); if (tx && !t) return out('Times: 2300, +5, NOW, ANY, B2300 or B+10 for before, A2300 or A+10 for after.');
  const a = S.targets.find(x => x.role === 'dep' && x.phase !== 'gone' && (x.cs === cs || (/^\d+$/.test(cs) && x.cs && x.cs.replace(/\D/g, '') === cs))), id = a ? a.cs : cs, r = IDS.rel.find(x => x.cs === id && !x.done);
  idsDo({ do: 'rel', cs: id, t, edct: $('reledct').checked, dest: $('relto').value.trim() || (r ? '' : a ? a.dest || '' : '') });
  $('relcs').value = $('reltm').value = $('relto').value = ''; $('reledct').checked = false; out(a ? '' : `${id} is not on the scope yet.`); idsTick(true); $('relcs').focus();
}
// wake turbulence, by consolidated category: lead, then the trailing aircraft A to I
const WK = { behind: { A: [, 5, 6, 6, 7, 7, 7, 8, 8], B: [, 3, 4, 4, 5, 5, 5, 5, 5], C: [, , , , 3.5, 3.5, 3.5, 5, 5], D: [, 3, 4, 4, 5, 5, 5, 5, 5], E: [, , , , , , , , 4] },
  final: { A: [, 5, 6, 6, 7, 7, 7, 8, 8], B: [, 3, 4, 4, 5, 5, 5, 5, 6], C: [, , , , 3.5, 3.5, 3.5, 5, 6], D: [, 3, 4, 4, 5, 5, 5, 6, 6], E: [, , , , , , , , 4], F: [, , , , , , , , 4] } };
function wakeFor(trail, lead) {
  const i = 'ABCDEFGHI'.indexOf(trail), late = i >= 4, I = trail === 'I', any = i >= 1;
  const min = (a, bd, c, e, fg, h) => (!any ? 0 : lead === 'A' ? a : 'BD'.includes(lead) ? bd : lead === 'C' ? (late ? c : 0) : lead === 'E' ? (I ? e : 0) : 'FG'.includes(lead) ? (I ? fg : 0) : lead === 'H' ? (I ? h : 0) : 0);
  return { behind: (WK.behind[lead] || [])[i] || 0, final: (WK.final[lead] || [])[i] || 0, dep: min(3, 2, 2, 2, 0, 0), inter: min(4, 3, 3, 3, 3, 3), opp: min(4, 3, 3, 3, 3, 0) };
}
const cwtWeight = c => ({ A: 'Super', B: 'Heavy', C: 'Heavy', D: 'Heavy', E: 'B757' }[c] || '');
function sepShow() {
  const T = $('septrail').value.trim().toUpperCase(), L = $('seplead').value.trim().toUpperCase(), a = CWT[T], b = CWT[L], o = $('sepout'), q = $('septype').value.trim().toUpperCase();
  const row = (n, v, wake, why) => `<tr><td>${n}</td><td class="${wake ? 'wk' : ''}">${v}</td><td>${why}</td></tr>`;
  if (!a || !b) o.innerHTML = `<p class="note">${(T && !a) || (L && !b) ? `No aircraft type ${idsEsc(T && !a ? T : L)}.` : 'Type both aircraft, such as A321 behind B77W.'}</p>`;
  else { const w = wakeFor(a, b), srs = a === 'I' || b === 'I';
    o.innerHTML = `<p><b>${T}</b> (category ${a}) behind <b>${L}</b> (category ${b}${cwtWeight(b) ? ', ' + cwtWeight(b) : ''})</p><table>` +
      row('Departure', w.dep ? w.dep + ' MIN' : srs ? 'SEE RUNWAY' : '6,000 FT', w.dep, w.dep ? 'Same runway, or parallels less than 2,500 ft apart (3-9-6). Or the radar distance below, when airborne.' : 'Lead airborne and that far away (3-9-6)') +
      row('Intersection departure', w.inter ? w.inter + ' MIN' : 'NO WAKE TIME', w.inter, w.inter ? 'After the lead takes off (3-9-7)' : 'Runway separation applies') +
      row('Opposite direction', w.opp ? w.opp + ' MIN' : 'NO WAKE TIME', w.opp, w.opp ? 'After the lead takes off, or makes a low or missed approach' : 'Runway separation applies') +
      row('On final', w.final ? w.final + ' NM' : '3 NM', w.final, w.final ? 'When the lead is over the threshold (5-5-4)' : 'Radar minimum. 2.5 NM inside 10 miles of the runway where it is authorized') +
      row('Directly behind', w.behind ? w.behind + ' NM' : '3 NM', w.behind, w.behind ? 'In the terminal area (5-5-4)' : 'Radar minimum') +
      row('Arrival behind arrival', 'CLEAR', 0, 'Lead clear of the runway before the next crosses the threshold') +
      row('Runway', srs ? '3,000 / 4,500 / 6,000 FT' : '6,000 FT', 0, srs ? 'Small singles 3,000; behind them a small twin 4,500; either one larger 6,000 (3-9-6)' : 'Both same runway category III (3-9-6)') + '</table><p class="note">Orange is wake turbulence. FAA JO 7110.65BB, Change 3.</p>'; }
  const onS = {}; for (const t of S.targets) if (t.type && t.cs && t.phase !== 'gone') onS[t.type] = (onS[t.type] || 0) + 1;
  const list = Object.keys(CWT).filter(k => !q ? onS[k] : k.includes(q) || (/^7\d7$/.test(q) && (k.startsWith('B' + q.slice(0, 2)) || (q === '737' && /^B3[789]M$/.test(k)))) || acTypeSay(k).toUpperCase().replace(/ /g, '').includes(q.replace(/ /g, ''))).sort((x, y) => CWT[x].localeCompare(CWT[y]) || x.localeCompare(y)).slice(0, 40), nm = k => { const n = acTypeSay(k); return /^(alpha|bravo|charlie|delta|echo|foxtrot|golf|hotel|india|juliett?|kilo|lima|mike|november|oscar|papa|quebec|romeo|sierra|tango|uniform|victor|whiskey|x.?ray|yankee|zulu)\b/i.test(n) ? '' : n; };
  $('sepdb').innerHTML = `<table><tr><th>Type</th><th>Wake</th><th>Class</th><th>Said as</th></tr>${list.map(k => `<tr><td><button type="button" data-sep="${k}">${k}</button></td><td class="wk">${CWT[k]}</td><td>${cwtWeight(CWT[k])}</td><td>${nm(k)}</td></tr>`).join('')}</table>${list.length ? '' : '<p class="note">No match.</p>'}`;
}
// company names where the page shows them: an airline is often looked up by its name, not its callsign (Kalitta Air is "Connie")
const CO_NAME = Object.fromEntries('AAL:American Airlines|ABX:ABX Air|AEA:Air Europa|AFR:Air France|AIC:Air India|AIZ:Arkia|AMX:Aeromexico|ANA:All Nippon Airways|ANZ:Air New Zealand|ASA:Alaska Airlines|ASL:Air Serbia|ATN:Air Transport International|AUA:Austrian Airlines|AVA:Avianca|BAW:British Airways|BEL:Brussels Airlines|BWA:Caribbean Airlines|CAL:China Airlines|CAO:Air China Cargo|CCA:Air China|CES:China Eastern|CFG:Condor|CKS:Kalitta Air|KFS:Kalitta Charters|KII:Kalitta Charters II|CLX:Cargolux|CMP:Copa Airlines|CPA:Cathay Pacific|CSN:China Southern|CXA:XiamenAir|DAL:Delta Air Lines|DHK:DHL Air|DLH:Lufthansa|EDV:Endeavor Air|EIN:Aer Lingus|ELY:El Al|ETD:Etihad Airways|ETH:Ethiopian Airlines|EVA:EVA Air|FDX:FedEx Express|FIN:Finnair|GFA:Gulf Air|GTI:Atlas Air|IBE:Iberia|ICE:Icelandair|ISR:Israir|ITY:ITA Airways|JAL:Japan Airlines|JBU:JetBlue Airways|KAL:Korean Air|KLM:KLM|KQA:Kenya Airways|LAN:LATAM Chile|LNE:LATAM Ecuador|LOT:LOT Polish Airlines|LPE:LATAM Peru|LRC:Avianca Costa Rica|LVL:Level|MSR:EgyptAir|PAL:Philippine Airlines|QFA:Qantas|QTR:Qatar Airways|RAM:Royal Air Maroc|RJA:Royal Jordanian|RPA:Republic Airways|RZO:Azores Airlines|SAS:Scandinavian Airlines|SCX:Sun Country|SIA:Singapore Airlines|SVA:Saudia|SWR:Swiss|TAI:Avianca El Salvador|TAM:LATAM Brasil|TAP:TAP Air Portugal|THY:Turkish Airlines|UAE:Emirates|UAL:United Airlines|UPS:UPS Airlines|UZB:Uzbekistan Airways|VIR:Virgin Atlantic|VIV:Viva|WJA:WestJet|SWA:Southwest Airlines|SKW:SkyWest Airlines|JIA:PSA Airlines|ENY:Envoy Air|PDT:Piedmont Airlines|NKS:Spirit Airlines|FFT:Frontier Airlines|ACA:Air Canada|JZA:Jazz Aviation'.split('|').map(x => x.split(':')));
function csShow() {
  const q = $('csq').value.trim().toUpperCase(), F = x => x.toUpperCase().replace(/[^A-Z0-9]/g, ''), all = Object.keys(CALLSIGN_SAY).filter(k => k.length === 3 && k !== 'TUG'), on = new Set(S.targets.filter(t => t.cs && t.role !== 'veh').map(t => t.al));
  const L = (q ? all.filter(k => k.startsWith(q) || F(CALLSIGN_SAY[k]).includes(F(q)) || F(CO_NAME[k] || '').includes(F(q))) : all.filter(k => on.has(k))).sort((a, b) => (b === q) - (a === q) || on.has(b) - on.has(a) || !!CO_NAME[b] - !!CO_NAME[a] || a.localeCompare(b)).slice(0, 60);
  $('csout').innerHTML = `${q ? '' : '<p class="note">On the scope now:</p>'}<table>${L.length ? '<tr><th>Code</th><th>Say</th><th>Company</th></tr>' : ''}${L.map(k => `<tr><td>${k}</td><td class="wk">${idsEsc(CALLSIGN_SAY[k])}</td><td>${idsEsc(CO_NAME[k] || '')}</td></tr>`).join('')}</table>${L.length ? '' : '<p class="note">No match.</p>'}`;
}
// 10-2-1: what to get from the pilot, in the order's sequence. The marks and the notes stay until they are cleared.
const EM_1 = ['Aircraft identification and type', 'Nature of the emergency', "Pilot's desires"], EM_2 = ['Altitude', 'Fuel remaining, in time', 'Weather the pilot reports', 'Pilot capability for IFR flight', 'Time and place of the last known position', 'Heading since that position', 'Airspeed', 'Navigation equipment', 'NAVAID signals received', 'Visible landmarks', 'Aircraft color', 'Number of people on board', 'Point of departure and destination', 'Emergency equipment on board'];
const emKeep = () => (MP.client ? IDS.em || (IDS.em = { on: [], note: '' }) : OPT.idsEm || (OPT.idsEm = { on: [], note: '' }));
function emNow() {      // what is going on now, and the trucks and ambulances
  const L = MP.client ? IDS.resc || [] : rescueRows(); return `<h4>Now</h4>${L.map(r => `<div class="em1${r.dec ? ' dec' : ''}"><b>${idsEsc(r.cs)}</b> ${idsEsc(r.type)} ${idsEsc(r.what)}${r.dec ? ', <b>EMERGENCY</b>' : ''}<br>${[r.rwy ? 'Runway ' + idsEsc(r.rwy) : '', r.gate ? 'gate ' + idsEsc(r.gate) : '', `${+r.souls} on board`].filter(Boolean).join(', ')}${r.n ? `<br>Fire trucks: ${+r.n}, ${idsEsc(r.st)}` : ''}${r.med ? `<br>Medics: ${idsEsc(r.med)}` : ''}<br>${r.can ? `<button type="button" data-fire="${idsEsc(r.cs)}">${r.n ? 'Send the rest' : 'Send fire trucks'}</button>` : ''}${r.off ? `<button type="button" data-fireoff="${idsEsc(r.cs)}">Stand down</button>` : ''}</div>`).join('') || '<p class="note">No emergencies.</p>'}`;
}
function emShow() {
  const E = emKeep(), li = (x, i) => `<label class="ck"><input type="checkbox" data-em="${i}" ${E.on.includes(i) ? 'checked' : ''}> ${x}</label>`;
  $('emlist').innerHTML = `<div id="emnow">${emNow()}</div><div><h4>Get first</h4>${EM_1.map(li).join('')}<h4>Notes</h4><textarea id="emnote" rows="7">${idsEsc(E.note)}</textarea><button type="button" data-emclr="1">Clear all</button></div><div><h4>After starting to help, as needed</h4>${EM_2.map((x, i) => li(x, i + 3)).join('')}</div>`;
}
// the position relief briefing: each item with what the sim knows about it right now
function reliefItems() {
  const c = wxCat(S.wx.raw), w = wxOf(S.wx.raw), G = S.targets.filter(t => t.cs && t.tagged && t.phase !== 'gone' && t.role !== 'veh'), n = f => G.filter(f).length, box = k => (idsText()[k] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || 'None', L = f => G.filter(f).map(t => t.cs).slice(0, 8).join(', ');
  const hold = L(t => ['holding', 'lined', 'lineup'].includes(t.phase) || (t.stopReason || '').startsWith('hs:')), clr = L(t => t.landClr || t.cto), xr = L(t => t.crossCleared && t.crossCleared.size && t.phase === 'taxi');
  return [['Weather', c ? `${c.cat}${c.flags.length ? ', ' + c.flags.join(', ') : ''}. Wind ${w.wind}, altimeter ${w.alt}` : 'No report'], ['ATIS', S.wx.atis ? 'Information ' + S.wx.atis : 'None'], ['Runways in use', `Arrivals ${S.cfg.arr.join(' ') || 'none'}, departures ${S.cfg.dep.join(' ') || 'none'}`],
    ['Closures', `Runways: ${RWY.filter(r => r.closed).map(r => r.name).join(' ') || 'none'}. Taxiways: ${[...CLOSED_TWY].filter(n => !(AP.unused || []).includes(n)).join(' ') || 'none'}`], ['Field conditions', box('field')], ['Equipment out of service', box('ots')], ['Flow control', [...FLW.list.map(flwSay), box('gs'), box('flow')].filter(x => x !== 'None').join('. ') || 'None'], ['Releases', IDS.rel.filter(r => !r.done).map(r => `${r.cs} ${relSay(r)}`).join(', ') || 'None'],
    ['Positions', (INFO.positions || []).filter(p => p.staffed).map(p => `${p.name} ${p.freq}`).join(', ') || 'None'], ['Clearances on the runways', [clr && 'land or take off: ' + clr, xr && 'to cross: ' + xr].filter(Boolean).join('. ') || 'None'], ['Holding short or in position', hold || 'None'],
    ['Traffic', `${n(t => t.role === 'arr' && t.phase === 'final')} on final, ${n(t => t.phase === 'taxi' || t.phase === 'clear' || t.phase === 'exit')} taxiing, ${n(t => t.role === 'dep' && t.phase === 'ready')} waiting to taxi. Vehicles: ${S.targets.filter(t => t.ops && t.phase !== 'gone').length}`], ['Anything unusual', box('free')]];
}
function reliefShow() { const el = $('relief'); el.innerHTML = reliefItems().map(([k, v], i) => `<label class="ck"><input type="checkbox" data-rl="${i}" ${IDS.rl && IDS.rl.has(i) ? 'checked' : ''}><b>${k}</b><span>${idsEsc(v)}</span></label>`).join('') + '<button type="button" data-rlclr="1">Clear the marks</button>'; }
{ const W = $('tdw');
  W.addEventListener('keydown', ev => { if (/INPUT|TEXTAREA/.test(ev.target.tagName)) { ev.stopPropagation(); if (ev.key === 'Escape') ev.target.blur(); if (ev.key === 'Enter' && ev.target.closest('#relform')) relAdd(); if (ev.key === 'Enter' && ev.target.closest('#flwform')) flwForm(); } });
  W.addEventListener('input', ev => { const id = ev.target.id; if (['septrail', 'seplead', 'septype'].includes(id)) sepShow(); if (id === 'csq') csShow(); if (id === 'emnote') { emKeep().note = ev.target.value; clearTimeout(IDS.nt); IDS.nt = setTimeout(() => idsDo({ do: 'emnote', v: ev.target.value }), 400); } });
  W.addEventListener('change', ev => { const d = ev.target.dataset; if (d.em !== undefined) idsDo({ do: 'em', i: +d.em, on: ev.target.checked }); if (d.rl !== undefined) { IDS.rl = IDS.rl || new Set(); if (ev.target.checked) IDS.rl.add(+d.rl); else IDS.rl.delete(+d.rl); } });
  W.addEventListener('click', ev => { const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.tab) { IDS.tab = d.tab; idsShow(true); }
    else if (d.ack) { idsDo({ do: 'ack', id: d.ack }); idsShow(); }
    else if (d.relask) { idsDo({ do: 'relask', cs: d.relask }); idsShow(); }
    else if (d.flwend) { idsDo({ do: 'flowend', id: d.flwend }); idsShow(); } else if (b.id === 'flwgo') flwForm();
    else if (d.reldel) { idsDo({ do: 'reldel', cs: d.reldel }); idsShow(); }
    else if (d.reled) { const r = IDS.rel.find(x => x.cs === d.reled); $('relcs').value = d.reled; $('relto').value = (r && r.dest) || ''; $('reledct').checked = !!(r && r.edct); $('reltm').focus(); }
    else if (b.id === 'relgo') relAdd(); else if (d.sep) { const e = !$('septrail').value.trim() ? $('septrail') : $('seplead'); e.value = d.sep; sepShow(); }
    else if (b.id === 'sepswap') { const x = $('septrail').value; $('septrail').value = $('seplead').value; $('seplead').value = x; sepShow(); }
    else if (d.fire) { idsDo({ do: 'fire', cs: d.fire }); idsShow(); } else if (d.fireoff) { idsDo({ do: 'fireoff', cs: d.fireoff }); idsShow(); }
    else if (d.emclr) { idsDo({ do: 'emclr' }); emShow(); } else if (d.rlclr) { IDS.rl = null; reliefShow(); } });
}

// Flight strips: an electronic strip board, laid out after the touch panels towers use now. A bay for the ramp (clearance), one for taxiing aircraft,
// one for departures held for an EDCT and one for each runway in use. Each aircraft gets a strip by itself, and it goes on to the next bay as the
// aircraft does; within a bay the order is yours, by dragging, and the number on the right is its place. Every field can be written over: what you write
// is lit yellow and stays until you clear it, and what the aircraft does is not changed by it. The one that does more is the EDCT: a time there goes in the IDS releases.
function stripRoute(route, cols, n) {   // words over n lines; what will not fit ends "***" and the last word
  const fixes = String(route || '').split(/\s+/).filter(f => f && f.length <= 15), lines = []; let b = '';
  for (const f of fixes) { if (b && b.length + 1 + f.length > cols) { lines.push(b); b = f; } else b = b ? b + ' ' + f : f; }
  if (b) lines.push(b);
  while (lines.length < n) lines.push('');
  if (lines.length > n && fixes.length > 1) { const last = fixes[fixes.length - 1]; let line = lines[n - 1]; while (line.length + last.length + 3 > cols && line.includes(' ')) line = line.slice(0, line.lastIndexOf(' ')); lines[n - 1] = line + '***' + last; }
  return lines.slice(0, n);
}
const fixName = code => { const r = FIX_RULES.find(x => x[1] === code); return r ? r[0].replace('#', '') : code || ''; };
// the fields, in the order Tab goes through them: [name, what an empty one says, longest]; an arrival has its runway exit where a departure has its EDCT
const VS_F = [['acid', 'CALLSIGN', 8], ['cid', 'CID', 4], ['eq', 'TYPE', 8], ['sq', 'SQUAWK', 4], ['from', 'FROM', 4], ['to', 'TO', 4], ['alt', 'ALT', 5], ['hdg', 'HDG', 5], ['spd', 'SPD', 5],
  ['sid', 'SID', 16], ['rwy', 'RWY', 4], ['gate', 'GATE', 5], ['time', 'TIME', 5], ['edct', 'EDCT', 6], ['exit', 'EXIT', 6], ['route', 'ROUTE', 200], ['rmk', 'REMARK', 40]];
const vsKeys = st => VS_F.map(f => f[0]).filter(k => k !== (st.kind === 'arr' ? 'edct' : 'exit'));
const VS = { strips: [], n: 0, off: 0, edit: null, drag: null, menu: false, hid: new Set(), undo: [] };
function vsReset() { VS.strips = VS.strips.filter(s => s.kind === 'div'); VS.hid.clear(); VS.undo.length = 0; }
const vsVal = (st, k) => { const w = st.w[k]; return w !== undefined ? w : (st.f && st.f[k]) || ''; };
const gateOn = t => (t.gateDest ? t.gateDest.name : '');
const vsHm = ms => idsHm(ms);
// The sim's clock was set to another date or time: what is timed by it goes along by as much, so a strip five minutes old is still five minutes old, and an EDCT in
// twenty minutes is still in twenty. What you wrote on a strip yourself stays. A guest moves only the strips; the releases are the host's.
function vsShift(d) { VS.off += d; for (const st of VS.strips) if (st.time && isFinite(st.ms)) { st.ms += d; st.time = st.time[0] + vsHm(st.ms); } }
function clockMoved(d) {
  if (!d || !isFinite(d)) return; vsShift(d);
  for (const r of IDS.rel) { if (r.t && isFinite(r.t.at)) r.t.at += d; if (r.done) r.done += d; if (r.gs) r.gs += d; }
  if (!MP.client) { for (const f of FLW.list) f.end += d; for (const k in FLW.slot) FLW.slot[k] = FLW.slot[k].map(x => x + d); }
  for (const t of S.targets) if (t.wait && t.wait.at) { t.wait.at += d; if (t.wait.z) t.wait.z = idsHm(t.wait.at); }
  vsScan(); if ($('strips').classList.contains('show')) vsRender(false);
}
// its EDCT or release time, from the releases or as the crew gave it, and whether it may go yet
function vsEdct(cs, t) {
  const r = IDS.rel.find(x => x.cs === cs && !x.done && x.t && x.t.kind === 'at' && isFinite(x.t.at)) || (t && t.wait && t.wait.z ? { edct: true, t: { kind: 'at', at: t.wait.at } } : null);
  return r ? { at: r.t.at, st: relState({ ...r, gs: 0 }), open: relWin(r)[0] } : null;
}
// What a strip carries of altitude, heading and speed (7110.65 2-3-3 and 2-3-4, and the boxes a tower uses as it likes). A departure: the altitude it asks for, in hundreds
// of feet, the heading the procedure or you give it off the runway (SID where the procedure flies its own track) and the speed it filed. An arrival: IFR, as arrival strips
// say, the final approach course, and the speed you gave it or else its approach speed.
function filedFl(t) {
  if (t.ffl) return t.ffl; const to = t.dest || '', nm = DIST[to] ?? DIST['K' + to]; if (nm === undefined || !t.type) return '';
  const rj = /^(E1[3-9]|E7|E2|CRJ)/.test(t.type), prop = /^(AT|DH|BE|B350|PC12|SR|TBM|C2\d\d$)/.test(t.type), top = prop ? 240 : rj ? 370 : t.heavy ? 390 : 380;
  let fl = nm < 150 ? 170 : nm < 250 ? 220 : nm < 400 ? 290 : nm < 800 ? 330 : nm < 1500 ? 350 : t.heavy && nm > 4500 ? 330 : 350; fl = Math.min(fl + (t.tid % 3) * 20, top);
  const east = ['East'].includes((DEP.cats || {})[fixName(t.fix)]) || /^(T|MD|S[BAU])/.test(to) || (nm > 2600 && !/^(K|P|R|Z|V|W|C)/.test(to)), odd = Math.round(fl / 10) % 2 === 1;      // eastbound odd, westbound even
  if (odd !== east) fl -= 10; return (t.ffl = String(fl));
}
const vsHdg = (t, pr) => { if (t.twrHdg) return String(t.twrHdg.h).padStart(3, '0'); if (t.role !== 'dep') { const e = RWYEND[t.rwy]; return e ? String(Math.round((e.hdg + MAGVAR + 360) % 360) || 360).padStart(3, '0') : ''; } if (t.climb) return 'SID'; const m = /(\d{3})$/.exec((pr && pr.hdg) || ''); return m ? m[1] : t.rwy ? 'SID' : ''; };
function vsSpd(t) {
  if (t.role !== 'dep') return t.phase === 'final' && t.spd && t.spd.kt ? String(Math.round(t.spd.kt)) : String(Math.round(minKt(t)));
  const y = t.type || ''; return !y ? '' : String(/^(AT|DH)/.test(y) ? 275 : /^(BE|B350|PC12|TBM)/.test(y) ? 270 : /^SR|^C[12]\d\d$/.test(y) ? 170 : /^(E1[3-9]|E7|E2|CRJ)/.test(y) ? 435 : t.heavy ? 485 : 455);
}
function vsLive(t, st) {   // what one of this scope's aircraft has on its strip
  const v = t.vstrip || {}, dep = t.role === 'dep', pr = dep && depProc(t.rwy, fixName(t.fix)), to = v.to || t.dest || '', e = vsEdct(t.cs, t), sid = t.climb ? PNAME : pr ? pr.sid : '';
  const mid = v.route ? v.route.split(/\s+/).filter(w => w && w !== ICAO && w !== to) : [sid, fixName(t.fix)].filter(Boolean);
  if (!st.time) { let ms = v.time || (t.viceDep && t.viceDep.off) || +simNow(); if (!dep && !v.time) { const n = RWYEND[t.rwy]; if (n && t.gs > 30) ms += V.dist(t.pos, n.thr) / (t.gs * KT) * 1000; } st.ms = ms; st.time = (dep ? 'P' : 'A') + vsHm(ms); }
  return { acid: t.cs, cid: v.cid || String(t.tid % 1000).padStart(3, '0'), eq: (t.type || '') + (t.cat ? '/' + t.cat : ''), sq: v.sq || t.beacon || '', from: dep ? ICAO : v.from || t.from || '', to: dep ? to : ICAO,
    alt: v.ralt ? String(Math.round(v.ralt / 100)) : dep ? filedFl(t) : 'IFR', hdg: vsHdg(t, pr), spd: vsSpd(t), sid: dep ? sid || fixName(t.fix) : '', rwy: t.rwy || '', gate: dep ? (t.gate && t.gate.name) || '' : gateOn(t), time: st.time, route: dep ? mid.slice(sid && mid[0] === sid ? 1 : 0).join(' ') : v.route || '', full: mid.join(' '), edct: e ? vsHm(e.at) : '', exit: t.exitName || '' };
}
// whose bay an aircraft's strip belongs in right now; none once it has left
const vsRwy = r => 'R:' + (r || '');
// stopped short of the runway it departs from, not one it crosses on the way: the end of its route is just past the line
const atItsRwy = t => t.phase === 'holding' || (t.phase === 'taxi' && !!t.path && t.path.length > 0 && (t._short === t.path || (t.gs < 1 && (t.stopReason || '').startsWith('hs:') && t.stopReason.includes(t.rwy) && V.dist(t.pos, t.path[t.path.length - 1]) < 900 && !!(t._short = t.path))));
function vsBay(t) {
  if (t.role === 'dep') {
    if (t.onDep || t.phase === 'gone') return null;
    if (['lineup', 'lined', 'takeoff', 'climb'].includes(t.phase)) return vsRwy(t.rwy);
    const e = vsEdct(t.cs, t); if (e && (e.st === 'early' || e.st === 'missed')) return 'EDCT';
    if (['atgate', 'push'].includes(t.phase)) return 'RAMP';
    return t.onTwr || atItsRwy(t) ? vsRwy(t.rwy) : 'TAXI';
  }
  if (t.phase === 'gone' || t.phase === 'parked') return null;
  return t.onGnd || t.phase === 'clear' || t.phase === 'taxi' ? 'TAXI' : vsRwy(t.rwy);
}
// the bays there are now, in columns: a runway no longer in use keeps its bay until the last strip has left it
function vsBays() {
  const A = S.cfg.arr, D = S.cfg.dep, rw = [...new Set([...D, ...A])], more = [...new Set(VS.strips.filter(st => st.kind !== 'div' && st.bay.startsWith('R:')).map(st => st.bay.slice(2)))].filter(r => !rw.includes(r));
  return [[['RAMP', 'RAMP / CLEARANCE']], [['TAXI', 'TAXI'], ['EDCT', 'EDCT HOLD']],
    [...rw, ...more].map(r => [vsRwy(r), `${r ? 'RUNWAY ' + r : 'RUNWAY'}${D.includes(r) && A.includes(r) ? ' ARR / DEP' : D.includes(r) ? ' DEPARTURES' : A.includes(r) ? ' ARRIVALS' : ''}`])];
}
// A strip does not say by itself what its aircraft is doing: you mark and move it. The one figure it works out is the time left on its EDCT: [badge, how it is lit]
const vsBadge = e => (!e ? ['', ''] : e.st === 'early' ? [Math.max(1, Math.ceil((e.open - +simNow()) / 60e3)) + 'm', 'wait'] : e.st === 'go' ? ['GO', 'go'] : ['LATE', 'bad']);
// Pushbacks by strip, when the board is set to it: one that ramp control would push waits at its gate until you drag its strip on to Taxi or a runway. Ramp
// still picks the moment the alley is free. A single strip can be held or let go by itself either way, and one with no strip is ramp's as ever.
const vsRampPush = t => !!t && t.role === 'dep' && t.phase === 'atgate' && !t.tow && !t.pushApproved && !(t.gate && t.gate.pushOntoTwy);
// told to hold at the gate: no push until it is released, told to push, let go on its strip, or 25 minutes before its wheels up time
function gateHold(t) { const st = VS.strips.find(o => o.cs === t.cs); t.gateHold = true; t.pushApproved = false; if (t.gate && t.gate.pushOntoTwy) t.rampPushAt = null; if (st && st.push === 'go') { st.push = ''; t.gateHold = 'go'; } }
function gateFree(t) { const h = t.gateHold; t.gateHold = false; if (h === 'go') { const st = VS.strips.find(o => o.cs === t.cs); if (st) st.push = 'go'; } return !!h; }
function vsHeld(t) { if (!vsRampPush(t)) return false; const st = VS.strips.find(o => o.cs === t.cs); if (t.gateHold && !(st && st.push === 'go') && !(t.wait && t.wait.at && +simNow() > t.wait.at - 15e5)) return true; if (!(st && st.push === 'go')) { if (flwAt(t, 'gs')) return true; const r = flwRow(t.cs); if (r && r.edct && r.t && +simNow() < r.t.at - 15e5) return true; } return !!st && (st.push ? st.push === 'hold' : !!OPT.stripPush); }
function pushMode(strip) { OPT.stripPush = strip; saveOpt(); for (const st of VS.strips) if (st.push === 'hold' || (st.push && !strip)) st.push = ''; if ($('strips').classList.contains('show')) vsRender(true); showScenario(); }      // set on the board or under Simulation, Traffic
function vsAdd(st, bay) { st.id = ++VS.n; st.bay = bay; st.auto = bay; st.w = st.w || {}; VS.strips.push(st); return st; }
function vsScan() {
  const want = new Map();   // callsign -> { bay, kind, live: what its strip says, t }
  for (const t of S.targets) { if (!t.cs || t.role === 'veh' || t.tow) continue; const bay = vsBay(t); if (bay) want.set(t.cs, { bay, kind: t.role === 'dep' ? 'dep' : 'arr', live: st => vsLive(t, st), t }); }
  if (LINK.on) for (const tr of LINK.arrs || []) {   // vice's arrivals, from 20 minutes out
    if (want.has(tr.cs)) continue;
    const p = lonLatFt(tr.lon, tr.lat), mins = tr.gs > 50 ? V.len(p) / NM / tr.gs * 60 : 99; if (mins >= 20 && !VS.strips.some(o => o.cs === tr.cs)) continue;
    const v = tr.strip || {}, words = String(v.route || '').split(/\s+/).filter(Boolean), rw = RWYEND[tr.rwy] ? tr.rwy : S.cfg.arr[0] || '';
    want.set(tr.cs, { bay: vsRwy(rw), kind: 'arr', t: null, live: st => { if (!st.time) st.time = 'A' + vsHm(v.time || (LINK.simTime || Date.now()) + mins * 60e3); return { acid: tr.cs, cid: v.cid || '', eq: (tr.type || '') + (tr.cwt ? '/' + tr.cwt : ''), sq: v.sq || '', from: v.from || '', to: ICAO, sid: words.length > 1 ? words[words.length - 2] : '', rwy: rw, time: st.time, route: v.route || '' }; } });
  }
  for (const cs of [...VS.hid]) if (!want.has(cs)) VS.hid.delete(cs);
  for (const st of VS.strips.slice()) {   // strips whose aircraft has gone come out; the rest follow their aircraft
    if (!st.cs) continue; const w = want.get(st.cs); if (!w) { VS.strips = VS.strips.filter(o => o !== st); continue; }
    const x = w.t, was = st.f.rwy; if (x && x.vstrip && !st.v) { st.v = true; st.time = ''; } st.kind = w.kind; st.f = w.live(st); st.at = x;
    if (st.f.rwy !== was) delete st.w.rwy;      // it has been given another runway: what you had written there is out of date
    st.edct = w.kind === 'dep' ? vsEdct(st.cs, x) : null; st.occ = !!(w.kind === 'arr' && x && x.gateDest && onGate(x, x.gateDest));      // something is still standing on that gate
    if (st.edct || (x && ['lineup', 'lined', 'takeoff', 'climb'].includes(x.phase))) st.held = false;
    if (w.bay !== st.auto) { st.auto = w.bay; if (st.bay !== w.bay && !st.held && !(st.push === 'go' && w.bay === 'RAMP')) vsPlace(st, w.bay); }      // one you put in EDCT Hold with no time yet stays there
    if (st.push && x && x.phase !== 'atgate' && x.phase !== 'push') st.push = '';
    want.delete(st.cs);
  }
  const add = []; for (const [cs, w] of want) { if (VS.hid.has(cs)) continue; const st = { kind: w.kind, cs, at: w.t, v: !w.t || !!w.t.vstrip, offset: false, w: {} }; st.f = w.live(st); st.edct = w.kind === 'dep' ? vsEdct(cs, w.t) : null; st.occ = !!(w.kind === 'arr' && w.t && w.t.gateDest && onGate(w.t, w.t.gateDest)); add.push([st, w.bay, w.kind === 'arr' && w.t && RWYEND[w.t.rwy] ? V.dist(w.t.pos, RWYEND[w.t.rwy].thr) : 0]); }
  for (const [st, bay] of add.sort((a, b) => a[2] - b[2])) vsAdd(st, bay);      // several at once: the nearest arrival first
}
const vsEsc = t => String(t === undefined || t === null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
function vsHtml(st, n) {
  if (st.kind === 'div') return `<div class="fs div${st.offset ? ' off' : ''}" data-id="${st.id}"><span data-an="label">${vsEsc(st.label)}</span></div>`;
  const F = k => { const v = vsVal(st, k), d = VS_F.find(f => f[0] === k), own = st.w[k] !== undefined, name = k === 'sid' && st.kind === 'arr' ? 'FIX' : d[1]; return `<span data-an="${k}" class="${v ? '' : 'e'}${own ? ' own' : ''}${k === 'gate' && st.occ && !own ? ' occ' : ''}" title="${name}${v ? ': ' + vsEsc(v) : ''}${k === 'gate' && st.occ && !own ? ', still occupied' : ''}">${vsEsc(v) || name}</span>`; };
  const [badge, blit] = vsBadge(st.edct);
  return `<div class="fs ${st.kind}${st.offset ? ' off' : ''}" data-id="${st.id}"><div class="fl"><p>${F('acid')}${F('cid')}</p><p>${F('eq')}${F('sq')}</p><p class="ft">${F('from')}${F('to')}</p></div>` +
    `<div class="fa">${F('alt')}${F('hdg')}${F('spd')}</div><div class="fb">${F('sid')}<p>${F('rwy')}${F('gate')}${F('time')}</p></div><div class="fc">${F(st.kind === 'arr' ? 'exit' : 'edct')}${F('route')}${F('rmk')}</div>` +
    `<div class="fr"><b>${n}</b>${badge ? `<em class="${blit}">${badge}</em>` : ''}</div></div>`;
}
function vsRender(force) {
  const root = $('vsroot'); if (!root || (!force && (VS.edit || VS.drag || VS.menu))) return;
  const list = k => { let n = 0; return VS.strips.filter(st => st.bay === k).map(st => vsHtml(st, st.kind === 'div' ? 0 : ++n)).join(''); }, count = k => VS.strips.filter(st => st.bay === k && st.kind !== 'div').length;
  const bays = vsBays().map(col => `<div class="vscol">${col.map(([k, n]) => `<section class="vsbay" data-bay="${k}"><h4><span>${n} (${count(k)})</span><button type="button" data-add="${k}" title="Add a strip or a divider" aria-label="Add a strip or a divider to ${n}">+</button></h4><div class="fslist" data-bay="${k}">${list(k)}</div></section>`).join('')}</div>`).join('');
  if (!root.querySelector('.vsb')) root.innerHTML = '<div class="vsb"></div><footer><button type="button" data-undo>UNDO</button><button type="button" data-push></button><span class="sp"></span><span class="clk"></span></footer>';
  const B = root.querySelector('.vsb'); if (force || B._h !== bays) { const at = {}; for (const l of B.querySelectorAll('.fslist')) at[l.dataset.bay] = l.scrollTop; const x = [B.scrollLeft, B.scrollTop]; B.innerHTML = bays; B._h = bays; for (const l of B.querySelectorAll('.fslist')) if (at[l.dataset.bay]) l.scrollTop = at[l.dataset.bay]; [B.scrollLeft, B.scrollTop] = x; }
  root.querySelector('[data-undo]').disabled = !VS.undo.length; const pb = root.querySelector('[data-push]'); pb.style.display = MP.client ? 'none' : ''; pb.textContent = 'PUSHBACKS: ' + (OPT.stripPush ? 'BY STRIP' : 'AUTO'); pb.classList.toggle('on', !!OPT.stripPush); pb.setAttribute('aria-pressed', String(!!OPT.stripPush));
  pb.title = OPT.stripPush ? 'A departure waits at its gate until you drag its strip on to Taxi. Click to let ramp control push them by itself.' : 'Ramp control pushes departures by itself. Click to have them wait until you drag the strip on to Taxi.'; vsClock();
}
const vsClock = () => { const c = $('vsroot').querySelector('.clk'); if (c) c.innerHTML = `${simNow().toISOString().slice(11, 19)}<br>${esc(String(RN).toUpperCase())} TOWER`; };
function vsFind(id) { return VS.strips.find(st => st.id === +id); }
function vsPlace(st, bay, index) {   // into a bay at a place counted from the top; with no place, at the end
  VS.strips = VS.strips.filter(o => o !== st); st.bay = bay;
  const inBay = VS.strips.filter(o => o.bay === bay);
  if (index === undefined || index >= inBay.length) VS.strips.push(st); else VS.strips.splice(VS.strips.indexOf(inBay[index]), 0, st);
}
const vsIndex = st => VS.strips.filter(o => o.bay === st.bay).indexOf(st);
function vsDid(st, back, gone) { VS.undo.push({ st, back, gone }); if (VS.undo.length > 60) VS.undo.shift(); }
function vsUndo() { for (let u; (u = VS.undo.pop());) { if (!u.gone && !VS.strips.includes(u.st)) continue; if (u.gone && u.st.cs && !S.targets.some(t => t.cs === u.st.cs && t.phase !== 'gone') && !(LINK.arrs || []).some(t => t.cs === u.st.cs)) continue; u.back(); break; } vsScan(); vsRender(true); }      // what has left since is passed over
// moved by hand. Into EDCT Hold with no time yet: it stays there, ready for the time to be written
function vsMove(st, bay, index) {
  const was = st.bay, i = vsIndex(st), held = st.held, push = st.push; vsPlace(st, bay, index); if (was === bay && vsIndex(st) === i) return;
  vsDid(st, () => { vsPlace(st, was, i); st.held = held; st.push = push; });
  if (was !== bay && vsRampPush(st.at) && (OPT.stripPush || push)) st.push = bay === 'TAXI' || bay.startsWith('R:') ? 'go' : push === 'go' ? 'hold' : push;      // on from the ramp: it may push. Back again before it has: it waits
  st.held = bay === 'EDCT' && !st.edct;
  if (st.held && was !== bay && st.kind === 'dep') setTimeout(() => { if (VS.strips.includes(st) && !VS.edit && !VS.drag) vsEdit(st, 'edct'); });
}
function vsRemove(st) { const i = vsIndex(st), bay = st.bay; VS.strips = VS.strips.filter(o => o !== st); if (st.cs) VS.hid.add(st.cs); vsDid(st, () => { VS.hid.delete(st.cs); vsPlace(st, bay, i); }, true); }
// written on a strip; nothing, and it says again what the aircraft has
function vsWrite(st, key, v) {
  if (st.kind === 'div') { const was = st.label; st.label = v || was; vsDid(st, () => { st.label = was; }); return; }
  v = v.toUpperCase(); if (v === vsVal(st, key)) return; const was = st.w[key];
  if (key === 'edct' && st.kind === 'dep') {      // a time goes in the IDS releases too, and the strip to EDCT Hold until its window opens; the crew still has to be told
    const r = IDS.rel.find(x => x.cs === st.cs && !x.done && x.t), had = r && { ...r.t }, hadE = !!(r && r.edct), off = VS.off, t = v && relParse(v), to = vsVal(st, 'to');
    if (!v || (t && isFinite(t.at))) { delete st.w.edct; if (t) idsDo({ do: 'rel', cs: st.cs, t, edct: true, dest: to }); else if (r && r.ctr && !r.edct) idsDo({ do: 'rel', cs: st.cs, t: null, dest: to }); else if (r) idsDo({ do: 'reldel', cs: st.cs });      // a center's time taken off: it can be called again
      vsDid(st, () => { if (was !== undefined) st.w.edct = was; else delete st.w.edct; if (had) idsDo({ do: 'rel', cs: st.cs, t: { ...had, at: had.at + VS.off - off }, edct: hadE, dest: to }); else idsDo({ do: 'reldel', cs: st.cs }); }); return; }
  }
  if (!v || (st.f && v === st.f[key])) delete st.w[key]; else st.w[key] = v;
  vsDid(st, () => { if (was === undefined) delete st.w[key]; else st.w[key] = was; });
}
function vsMenu(x, y, items) {
  const m = $('vsmenu'); m.innerHTML = items.map((it, i) => `<button type="button" data-i="${i}">${it[0]}</button>`).join(''); m.style.display = 'block'; const w = $('strips').getBoundingClientRect(); VS.menu = true;
  m.style.left = Math.max(0, Math.min(x, w.width - m.offsetWidth - 4)) + 'px'; m.style.top = Math.max(0, Math.min(y, w.height - m.offsetHeight - 4)) + 'px';
  m.onclick = ev => { const b = ev.target.closest('button'); if (!b) return; vsMenuClose(); items[+b.dataset.i][1](); if (!VS.edit) vsRender(true); };
}
function vsMenuClose() { $('vsmenu').style.display = 'none'; VS.menu = false; }
const vsNew = bay => [['Add a divider', () => { const st = vsAdd({ kind: 'div', label: 'Divider', offset: false }, bay); vsEdit(st, 'label'); }], ['Add a blank strip', () => { const st = vsAdd({ kind: 'blank', cs: '', f: {}, offset: false }, bay); vsEdit(st, 'acid'); }]];
function vsEdit(st, key) {   // write in a field: Enter keeps it, Tab goes on to the next, Esc leaves it as it was
  if (VS.edit) VS.edit.commit(); vsRender(true); const el = $('vsroot').querySelector(`[data-id="${st.id}"] [data-an="${key}"]`); if (!el) return;
  const inp = el.ownerDocument.createElement('input'), F = VS_F.find(f => f[0] === key); inp.maxLength = key === 'label' ? 30 : F[2]; inp.setAttribute('aria-label', key === 'label' ? 'Divider' : F[1]);
  inp.value = key === 'label' ? st.label : vsVal(st, key); el.textContent = ''; el.classList.add('ed'); el.appendChild(inp);
  const commit = () => { if (!VS.edit || VS.edit.inp !== inp) return; VS.edit = null; vsWrite(st, key, inp.value.trim()); vsScan(); vsRender(true); };
  VS.edit = { st, key, inp, commit }; inp.focus(); inp.select();
  inp.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if (ev.key === 'Enter') { ev.preventDefault(); commit(); }
    else if (ev.key === 'Escape') { VS.edit = null; vsRender(true); }
    else if (ev.key === 'Tab' && key !== 'label') { ev.preventDefault(); const K = vsKeys(st), n = K[(K.indexOf(key) + (ev.shiftKey ? K.length - 1 : 1)) % K.length]; commit(); vsEdit(st, n); }
  });
  inp.addEventListener('blur', commit);
}
{ const root = $('vsroot'), win = $('strips');
  const at = (d, ev) => {      // the bay under the pointer, and how many strips are above it there
    const over = d.el.ownerDocument.elementFromPoint(ev.clientX, ev.clientY), bay = over && over.closest && over.closest('.vsbay'); if (!bay) return null; const list = bay.querySelector('.fslist'), L = [...list.children].filter(c => +c.dataset.id !== d.st.id);
    const n = L.filter(c => { const r = c.getBoundingClientRect(); return r.top + r.height / 2 < ev.clientY; }).length; return { bay: bay.dataset.bay, list, L, n };
  };
  const unmark = () => { for (const c of root.querySelectorAll('.over,.before,.after')) c.classList.remove('over', 'before', 'after'); };
  root.addEventListener('click', ev => {
    if (ev.target.closest('[data-undo]')) { vsUndo(); return; }
    if (ev.target.closest('[data-push]')) { pushMode(!OPT.stripPush); return; }
    const b = ev.target.closest('[data-add]'); if (b) { const w = win.getBoundingClientRect(), r = b.getBoundingClientRect(); vsMenu(r.left - w.left, r.bottom - w.top, vsNew(b.dataset.add)); }
  });
  root.addEventListener('mousedown', ev => {
    if (ev.button !== 0 || ev.target.tagName === 'INPUT') return;
    const el = ev.target.closest('.fs'); if (!el) return; const st = vsFind(el.dataset.id); if (!st) return; ev.preventDefault(); const an = ev.target.closest('[data-an]'), key = an && an.dataset.an;
    if (VS.edit) VS.edit.commit(); const now = root.querySelector(`.fs[data-id="${st.id}"]`); if (now) VS.drag = { st, x: ev.clientX, y: ev.clientY, el: now, key, ghost: null };
  });
  window.addEventListener('mousemove', ev => {
    const d = VS.drag; if (!d) return;
    if (!d.ghost) { if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 5) return; const r = d.el.getBoundingClientRect(); d.ghost = d.el.cloneNode(true); d.ghost.classList.add('ghost'); d.dx = d.x - r.left; d.dy = d.y - r.top; d.ghost.style.width = r.width + 'px'; d.el.ownerDocument.body.appendChild(d.ghost); d.el.classList.add('lift'); }
    d.ghost.style.left = ev.clientX - d.dx + 'px'; d.ghost.style.top = ev.clientY - d.dy + 'px';
    unmark(); const a = at(d, ev); if (!a) return; a.list.parentNode.classList.add('over'); if (a.L[a.n]) a.L[a.n].classList.add('before'); else if (a.L.length) a.L[a.L.length - 1].classList.add('after');
    const r = a.list.getBoundingClientRect(); if (ev.clientY < r.top + 24) a.list.scrollTop -= 12; else if (ev.clientY > r.bottom - 24) a.list.scrollTop += 12;
  });
  window.addEventListener('mouseup', ev => {
    const d = VS.drag; if (!d) return; VS.drag = null;
    if (!d.ghost) { if (d.key && d.st.kind !== 'div') vsEdit(d.st, d.key); return; }   // a plain click: write in the field under it
    d.ghost.remove(); unmark(); const a = at(d, ev); if (a && VS.strips.includes(d.st)) vsMove(d.st, a.bay, a.n); vsRender(true);
  });
  root.addEventListener('dblclick', ev => { const el = ev.target.closest('.fs.div'); if (el) { const st = vsFind(el.dataset.id); if (st) vsEdit(st, 'label'); } });
  root.addEventListener('contextmenu', ev => {
    ev.preventDefault(); if (VS.edit) VS.edit.commit(); const el = ev.target.closest('.fs'), bay = ev.target.closest('.vsbay'), w = win.getBoundingClientRect(), x = ev.clientX - w.left, y = ev.clientY - w.top;
    if (el) { const st = vsFind(el.dataset.id); if (!st) return; const own = { ...st.w };
      vsMenu(x, y, [...(st.kind === 'div' ? [['Rename', () => vsEdit(st, 'label')]] : [[st.offset ? 'Straighten' : 'Offset', () => { st.offset = !st.offset; }]]), ...(vsRampPush(st.at) ? [vsHeld(st.at) ? ['Let it push', () => { const w = st.push; st.push = 'go'; vsDid(st, () => { st.push = w; }); }] : ['Hold at the gate', () => { const w = st.push; st.push = 'hold'; vsDid(st, () => { st.push = w; }); }]] : []), ...(st.cs && Object.keys(own).length ? [['Clear what I wrote', () => { st.w = {}; vsDid(st, () => { st.w = own; }); }]] : []),
        ...vsBays().flat().filter(b => b[0] !== st.bay).map(b => ['Move to ' + b[1], () => vsMove(st, b[0])]), ['Remove', () => vsRemove(st)]]);
    } else if (bay) vsMenu(x, y, vsNew(bay.dataset.bay));
  });
  window.addEventListener('mousedown', ev => { if (VS.menu && !(ev.target.closest && ev.target.closest('#vsmenu'))) vsMenuClose(); }, true);
  // the window keeps the size it is dragged to
  if (OPT.stripSize) { root.style.width = OPT.stripSize[0]; root.style.height = OPT.stripSize[1]; }
  window.addEventListener('mouseup', () => { const z = [root.style.width, root.style.height]; if (z[0] && String(OPT.stripSize) !== String(z)) { OPT.stripSize = z; saveOpt(); placeWins(); } });
  if (!OPT.stripBays) { OPT.stripBays = true; const st = OPT.win.strips; if (st) { delete st.popAt; delete st.x; delete st.y; } }      // it was a narrow window before: the place and size it had do not suit it now
}
// the same strips on paper, for the bays in the tower cab, which are Clearance, Ground and Local
function vsPaper() {
  return VS.strips.map(st => { const o = { id: st.id, kind: st.kind, label: st.label, offset: st.offset, cs: st.cs, bay: st.bay === 'RAMP' ? 'CD' : st.bay.startsWith('R:') ? 'LC' : 'GC' }; if (st.kind === 'div') return o; const v = k => vsVal(st, k), dep = st.kind !== 'arr';
    o.f = { acid: v('acid'), eq: v('eq'), cid: v('cid'), b: dep ? [v('sq'), v('time'), v('alt')] : [v('sq'), v('sid'), ICAO], c: dep ? v('from') : v('time'), d: dep ? stripRoute([v('from'), st.w.route === undefined && st.f.full || v('route'), v('to')].join(' '), 22, 3) : ['IFR', '', v('to')] }; o.ann = {}; [['10', 'gate'], ['11', 'rwy'], ['12', dep ? 'edct' : 'exit'], ['13', 'hdg'], ['14', 'spd'], ['16', 'rmk']].forEach(([n, k]) => { if (v(k)) o.ann[n] = v(k); }); return o; });
}
function renderStrips(force) { if (!$('strips').classList.contains('show') && !force) return; vsRender(force); }
setInterval(() => { vsScan(); if ($('strips').classList.contains('show')) { vsRender(false); vsClock(); } }, 1000);

// Colour codes for the Information Display System's text boxes: <NL> breaks the line; <R> <O> <Y> <G> <B> <P> <W> change the colour.
const IDS_COL = { R: '#ff4040', O: '#ff9a2e', Y: '#ffff00', G: '#35e04a', B: '#00e5ff', P: '#c77dff', W: '#ffffff' };
function idsHtml(txt, def) {
  let col = def || IDS_COL.Y, out = '';
  for (const part of String(txt).split(/(<NL>|<[ROYGBPW]>)/i)) {
    if (/^<NL>$/i.test(part)) out += '<br>'; else if (/^<[ROYGBPW]>$/i.test(part)) col = IDS_COL[part[1].toUpperCase()];
    else if (part) out += `<span style="color:${col}">${part.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`;
  }
  return out;
}
// a fresh standalone simulation
function newStandalone(n) {
  if (MP.client) mpLeave();
  vsReset(); flwReset(); VD.fpos = -1; if (VD.start) { VD.start = Math.floor(vdNow() / 60e3) * 60e3; VD.at = S.t; }
  if (LINK.on && NATIVE && NATIVE.vice) NATIVE.vice.disconnect();
  S.targets.length = 0; usedCs.clear(); S.alerts = []; beep.stop(); S.radio.length = 0; renderRadio(); S.paused = S.fresh = true; S.ff = 0; S.rate = 1; S.nextArr = 0; S.nextDep = 0;
  { const c = n || !S.cfg.arr.length || !S.cfg.dep.length ? RWY_CONFIGS[n - 1] || RWY_CONFIGS[0] : [S.cfg.arr, S.cfg.dep]; setRunways(c[0], c[1]); }      // with no number, on the runways in use
  radarSweep(); showScenario(); sysNote(PAUSED_SAY);
}
// It always starts paused, with nobody there. The first aircraft are made when it is set going, on the runways, day and rates chosen by then
const PAUSED_SAY = 'Paused. Set the runways, date and traffic under Simulation, then press play in the bar at the top: aircraft come from then on.';
function firstTraffic() {
  if (!S.fresh) return; S.fresh = false; if (VD.start && VD.traffic === 'hist' && VD.flights) return;      // the day's own flights come by themselves
  if (!LINK.deps && S.cfg.depAuto && S.cfg.depPerHr > 0) { spawnDeparture(); spawnDeparture(); } if (!LINK.on && S.cfg.arrAuto && S.cfg.arrPerHr > 0) spawnArrival();
  for (let i = 0; i < 40; i++) step(0.1); radarSweep(); showScenario();
}
document.addEventListener('click', e => {
  const x = e.target.closest('[data-x]'); if (x) { showWin(x.dataset.x, false); return; }
  const el = e.target.closest('[data-a]');
  if (!el) return;
  const a = el.dataset.a; if (a.startsWith('tab:')) { const [, w, k] = a.split(':'); winTab(w, k); saveOpt(); if (w === 'sim') showScenario(); if (e.detail) el.blur(); return; } el.blur();
  if (a.startsWith('w:')) { showWin(a.slice(2)); return; }
  if (a.startsWith('vd:')) { vdClick(a, el); return; }
  // while signed on to vice, vice's clock is the clock: pause and speed are set there
  if (MP.client && /^(pause|ff|arrnow|depnow|emgnow)$/.test(a)) { feedback[0] = 'SET BY THE HOST'; return; }
  if (a === 'pause' && !LINK.on) { S.paused = !S.paused; syncBar(); }
  if (a === 'ff' && !LINK.on && !S.paused) S.ff = (S.ff || 0) + 15;
  if (a === 'cab') { cabToggle(); return; }
  if (a === 'full') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => { }); }
  if (a === 'arrnow' && !LINK.on) { spawnArrival(); showScenario(); }
  if (a === 'emgnow' && !LINK.on) { emStart($('emgsel').value); $('emgnote').textContent = EMG.note; }
  if (a === 'depnow' && !LINK.deps) { spawnDeparture(); showScenario(); }
});
function emShowRate() { const v = +OPT.emRate || 0; $('emgrate').value = v; $('emgv').textContent = v ? `${v} an hour` : 'never'; }
$('emgsel').innerHTML = EMK.map(k => `<option value="${k.id}">${k.name}</option>`).join(''); emShowRate();
// Start reads the airport's files again if one has been edited since they were read
const filesNow = () => { try { return JSON.stringify(AIRPORTS.raw(APT)); } catch (e) { return ''; } }, FILES_READ = AIRPORTS.open ? filesNow() : '';
$('newgo').onclick = () => { if (newId() !== APT || (AIRPORTS.open && !LINK.on && filesNow() !== FILES_READ)) { openAirport(newId()); return; } newStandalone(); $('newgo').blur(); };
document.addEventListener('input', e => {
  const t = e.target, f = t.dataset && t.dataset.f;
  if (f === 'arr') { S.cfg.arrPerHr = +t.value; $('arrv').textContent = t.value; }
  if (f === 'dep') { S.cfg.depPerHr = +t.value; $('depv').textContent = t.value; }
  if (t.id === 'emgrate') { OPT.emRate = +t.value; saveOpt(); emShowRate(); }
  if (t.id === 'simrate' && !LINK.on && !MP.client) { S.rate = +t.value; syncBar(); }
  if (t.id === 'vdslide') vdSlide(+t.value);
});
document.addEventListener('change', e => {
  const t = e.target; if (!t.closest || !t.closest('.win')) return;
  if (t.dataset.rw) { const got = side => [...document.querySelectorAll(`[data-rw="${side}"]`)].filter(c => c.checked).map(c => c.value); setRunways(got('arr'), got('dep')); }
  else if (t.name === 'aid') { OPT.aid = t.value; saveOpt(); applyOpt(); }
  else if (t.id === 'cfgsel') { const c = RWY_CONFIGS[t.value - 1]; if (c) setRunways(c[0], c[1]); }
  else if (t.name === 'pushmode') pushMode(t.value === 'strip');
  else if (t.name === 'vdclock') { if (t.value === 'now') vdClear(); else { VD.cal = true; if (!VD.start) vdRefresh() || vdSet(VD.days[VD.days.length - 1] + 12 * 3600e3); } showScenario(); }
  else if (t.name === 'vdsrc') { VD.traffic = t.value; VD.fpos = -1; showScenario(); }
  else if (t.id === 'vdfolder') { if (t.files && t.files.length) vdFolder(t.files); }
  else if (t.name === 'depmode') { S.cfg.depAuto = t.value === 'auto'; showScenario(); }
  else if (t.name === 'arrmode') { S.cfg.arrAuto = t.value === 'auto'; showScenario(); }
  else if (t.dataset.o) { OPT[t.dataset.o] = t.checked; saveOpt(); applyOpt(); if (t.dataset.o === 'liveWx') { liveWxWant(); if (!LINK_ON()) wxOwn(); } }
  if (t.type !== 'text') t.blur();
});
applyOpt(); showScenario(); showStt();

// ---------------------------------------------------------------- loop
// The traced taxiway lines have small kinks and jog at junctions, and an aircraft does not: what is drawn for a taxiing
// target is its route averaged over 100 ft either side of where it is, and its heading is the line between those ends.
const smoothFt = t => (t.cat === 'A' || t.heavy ? 150 : 115);      // a long aircraft swings round more slowly
function routePoint(t, d) {   // the point d feet along the route from the aircraft (behind it when d is negative)
  if (d >= 0) {
    let a = t.pos;
    for (let k = t.pi + 1; k < t.path.length; k++) { const b = t.path[k], L = V.dist(a, b); if (L >= d && L > 0) return [a[0] + (b[0] - a[0]) * d / L, a[1] + (b[1] - a[1]) * d / L]; d -= L; a = b; }
    return a.slice();
  }
  d = -d; let a = t.pos;
  for (let k = t.pi, q = t._pre || []; k >= -q.length; k--) { const b = k >= 0 ? t.path[k] : q[-k - 1], L = V.dist(a, b); if (L >= d && L > 0) return [a[0] + (b[0] - a[0]) * d / L, a[1] + (b[1] - a[1]) * d / L]; d -= L; a = b; }
  return a.slice();
}
// the nose comes round with the ground covered, never all at once: no more than an aircraft's nosewheel turns it (a degree in about 1.5 ft)
const easeHdg = (st, want, rolled) => { if (st.hdg === undefined) return want; const d = angDiffTo(st.hdg, want), m = rolled * 0.65 + 0.05; return Math.abs(d) <= m ? want : (st.hdg + Math.sign(d) * m + 360) % 360; };
function smoothTaxi(t, st) { const r = smoothPose(t, st); st.hdg = r.hdg; return r; }
// for the tower cab and the simulator, which look many times a second: the same way of moving
const shown = t => smoothTaxi(t, t._vw || (t._vw = {}));
function smoothPose(t, st) {
  if (!t.path || !['taxi', 'exit', 'lineup'].includes(t.phase) || t.pi >= t.path.length - 1 || t.role === 'veh' || t.back) { st.at = null; st.h = undefined; return { pos: t.pos.slice(), hdg: t.hdg }; }
  // as much either side as there is, the same both ways; where a new route begins it goes on from the ground behind it, and the
  // stretch looked at only grows as it rolls, so the target never jumps when it is given its way at the edge of a ramp
  const want = smoothFt(t); let back = 0; { let a = t.pos; const q = t._pre || []; for (let k = t.pi; k >= -q.length && back < want; k--) { const b = k >= 0 ? t.path[k] : q[-k - 1]; back += V.dist(a, b); a = b; } }
  const rolled = st.at ? V.dist(st.at, t.pos) : 0; st.at = t.pos.slice();
  const h = st.h = Math.min(want, back, t.pathCum[t.pi + 1] + V.dist(t.pos, t.path[t.pi + 1]), st.h === undefined ? 1e9 : st.h + rolled * 0.7);
  if (h < 6) return { pos: t.pos.slice(), hdg: st.hdg !== undefined ? st.hdg : t.hdg };
  let x = 0, y = 0; const N = 8;
  for (let i = -N; i <= N; i++) { const p = routePoint(t, h * i / N); x += p[0]; y += p[1]; }
  const a = routePoint(t, -h), b = routePoint(t, h);
  return { pos: [x / (2 * N + 1), y / (2 * N + 1)], hdg: V.dist(a, b) > 3 ? easeHdg(st, hdgOf(V.sub(b, a)), rolled) : t.hdg };
}
let last = performance.now(), radarAcc = 0, physAcc = 0;
function radarSweep() { // the display updates once a second, like the real system
  for (const t of S.targets) {
    if (t.disp) { t.hist.push(t.disp); if (t.hist.length > 7) t.hist.shift(); }
    const sm = V.len(t.pos) < AIR_NM * NM ? smoothTaxi(t, t._ss || (t._ss = {})) : null;
    t.disp = sm ? sm.pos : null;
    t.dispHdg = sm ? sm.hdg : t.hdg; t.dispGs = t.gs; t.dispAlt = t.alt;
  }
  safetyLogic(); if (MP.on && !MP.client) mpShare();
}
// Behind a full screen game the window may not be drawn at all: the simulation then goes on by itself
setInterval(() => { const n = performance.now(); if (n - last > 300) tick(n); }, 100);
function tick(now) {
  const dt = Math.max(0, Math.min(0.5, (now - last) / 1000)); last = Math.max(last, now);
  closureSync();
  if (!S.paused && !MP.client) {
    firstTraffic(); physAcc += dt * S.rate; radarAcc += dt * S.rate;
    while (physAcc >= 0.1) { step(0.1); physAcc -= 0.1; }
    if (radarAcc >= 1) { radarAcc %= 1; radarSweep(); }
    if (S.ff > 0 && !LINK.on) { const n = Math.min(S.ff, 3); for (let k = 0; k < n; k++) { for (let j = 0; j < 10; j++) step(0.1); radarSweep(); } S.ff -= n; }   // fast forward: 15 seconds in a few frames
  }
}
function frame(now) {
  tick(now); draw();
  requestAnimationFrame(frame);
}
resize();
requestAnimationFrame(frame);
wxOwn(); if (!LINK.on) sysNote(PAUSED_SAY);
if (NATIVE && NATIVE.wx) { const l = document.getElementById('livewxopt'); if (l) l.style.display = ''; NATIVE.wx.onUpdate(liveWx); liveWxWant(); }
// ---------------------------------------------------------------- start time from vice's own data (historical weather and traffic)
// The same choice vice's new sim window gives: a date and a time of day, picked on a calendar that shows each day's weather, with
// the METAR for that moment beside it. The data is vice's own, read from the resources folder of a vice install on this computer
// (wx/metar/<month>.msgpack and traffic/flights/<cell>.flt); the readers below follow vice's wx/metarmonth.go and traffic/flights.go.
// With a start time set, the sim's clock runs from it, the weather is the report for that moment, and (if chosen) the traffic is
// the day's real schedule there. Nothing here is live traffic.
const VD_TZ = INFO.timeZone, VD_CELL = (INFO.vice || {}).flightsCell || '', VD_AP = ICAO;
const vdFmt = new Intl.DateTimeFormat('en-US', { timeZone: VD_TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
function vdParts(ms) { const o = {}; for (const p of vdFmt.formatToParts(new Date(ms))) if (p.type !== 'literal') o[p.type] = +p.value; return o; }
function vdOffset(ms) { const p = vdParts(ms); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000; }
function vdInstant(y, m, d, h, mi) { const g = Date.UTC(y, m - 1, d, h || 0, mi || 0); return g - vdOffset(g - vdOffset(g)); }   // that wall clock time at the airport
function vdDayStart(ms) { const p = vdParts(ms); return vdInstant(p.year, p.month, p.day); }
function vdNextDay(day) { const p = vdParts(day + 30 * 3600e3); return vdInstant(p.year, p.month, p.day); }                    // a day is 23 or 25 hours long when the clocks change
const VD_CITY = String(VD_TZ).split('/').pop().replace(/_/g, ' '), vdP2 = n => String(n).padStart(2, '0');
function vdLabel(ms, timeOnly) { const p = vdParts(ms); return (timeOnly ? '' : `${p.year}-${vdP2(p.month)}-${vdP2(p.day)} `) + `${vdP2(p.hour)}:${vdP2(p.minute)}` + (timeOnly ? '' : 'L'); }

// --- msgpack, as much of it as these files use
function mpDecode(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), td = new TextDecoder(); let i = 0;
  const str = n => { const s = td.decode(u8.subarray(i, i + n)); i += n; return s; }, bin = n => { const b = u8.subarray(i, i + n); i += n; return b; };
  const arr = n => { const a = new Array(n); for (let k = 0; k < n; k++) a[k] = rd(); return a; }, map = n => { const o = {}; for (let k = 0; k < n; k++) { const key = rd(); o[key] = rd(); } return o; };
  const u16 = () => { const v = dv.getUint16(i); i += 2; return v; }, u32 = () => { const v = dv.getUint32(i); i += 4; return v; };
  function rd() {
    if (i >= u8.length) throw new Error('the file ends early');
    const c = u8[i++];
    if (c < 0x80) return c; if (c < 0x90) return map(c & 15); if (c < 0xa0) return arr(c & 15); if (c < 0xc0) return str(c & 31); if (c >= 0xe0) return c - 256;
    switch (c) {
      case 0xc0: return null; case 0xc2: return false; case 0xc3: return true;
      case 0xc4: return bin(u8[i++]); case 0xc5: return bin(u16()); case 0xc6: return bin(u32());
      case 0xc7: { const n = u8[i++]; i++; return bin(n); } case 0xc8: { const n = u16(); i++; return bin(n); } case 0xc9: { const n = u32(); i++; return bin(n); }
      case 0xca: { const v = dv.getFloat32(i); i += 4; return v; } case 0xcb: { const v = dv.getFloat64(i); i += 8; return v; }
      case 0xcc: return u8[i++]; case 0xcd: return u16(); case 0xce: return u32(); case 0xcf: { const v = Number(dv.getBigUint64(i)); i += 8; return v; }
      case 0xd0: { const v = dv.getInt8(i); i += 1; return v; } case 0xd1: { const v = dv.getInt16(i); i += 2; return v; } case 0xd2: { const v = dv.getInt32(i); i += 4; return v; } case 0xd3: { const v = Number(dv.getBigInt64(i)); i += 8; return v; }
      case 0xd4: i += 2; return null; case 0xd5: i += 3; return null; case 0xd6: i += 5; return null; case 0xd7: i += 9; return null; case 0xd8: i += 17; return null;
      case 0xd9: return str(u8[i++]); case 0xda: return str(u16()); case 0xdb: return str(u32());
      case 0xdc: return arr(u16()); case 0xdd: return arr(u32()); case 0xde: return map(u16()); case 0xdf: return map(u32());
    }
    throw new Error('not a msgpack file');
  }
  return rd();
}
async function inflateRaw(u8) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); }

// --- a month of METARs (vice: wx/metarmonth.go). One blob a station: token shapes, times and thirteen columns, deflated.
const METAR_FIXED = { M: 'METAR', S: 'SPECI', K: 'RMK', u: 'AUTO', c: 'COR', 1: 'AO1', 2: 'AO2', $: '$', n: 'NOSPECI', L: 'CLR' }, METAR_COLS = 'ZtAPTWvVRCwx?';
const mPad = (v, w) => String(v).padStart(w, '0'), mCel = t => t < 0 ? 'M' + mPad(-t, 2) : mPad(t, 2), mTen = t => t < 0 ? '1' + mPad(-t, 3) : '0' + mPad(t, 3);
const METAR_DELTA = { Z: [1, v => mPad(Math.floor(v[0] / 1440), 2) + mPad(Math.floor(v[0] % 1440 / 60), 2) + mPad(v[0] % 60, 2) + 'Z'], t: [2, v => mCel(v[0]) + '/' + mCel(v[1])],
  A: [1, v => 'A' + mPad(v[0], 4)], P: [1, v => 'SLP' + mPad(v[0], 3)], T: [2, v => 'T' + mTen(v[0]) + mTen(v[1])] };
function metarBlobText(station, text) {
  if (!text) return [];
  const parts = text.split('\0'); if (parts.length !== 2 + METAR_COLS.length) throw new Error(parts.length + ' parts in the encoded reports, expected ' + (2 + METAR_COLS.length));
  const shapes = parts[0].split('\n'), times = parts[1].split('\n'); if (shapes.length !== times.length) throw new Error('the reports and their times do not match');
  const cols = {}, next = {}, prev = {}; [...METAR_COLS].forEach((k, i) => { cols[k] = parts[2 + i].split('\n'); next[k] = 0; prev[k] = [0, 0]; });
  const out = []; let t = 0;
  for (let i = 0; i < shapes.length; i++) {
    t += +times[i]; const toks = [];
    for (const k of shapes[i]) {
      if (METAR_FIXED[k]) { toks.push(METAR_FIXED[k]); continue; }
      if (k === 'I') { toks.push(station); continue; }
      const col = cols[k]; if (!col || next[k] >= col.length) throw new Error('column ' + k + ' runs out');
      const val = col[next[k]++], dk = METAR_DELTA[k];
      if (!dk) { toks.push(val); continue; }
      const v = prev[k], d = val.split(','); v[0] += +d[0]; if (dk[0] === 2) v[1] += +d[1]; toks.push(dk[1](v));
    }
    out.push({ t, raw: toks.join(' ') });
  }
  return out;
}
async function metarMonth(u8, station) {
  const list = mpDecode(u8); if (!Array.isArray(list)) throw new Error('not a METAR month file');
  for (const s of list) {
    const name = Array.isArray(s) ? s[0] : s && s.Station, blob = Array.isArray(s) ? s[1] : s && s.Blob;
    if (name === station && blob) return metarBlobText(station, new TextDecoder().decode(await inflateRaw(blob)));
  }
  return [];
}
// --- historical flights (vice: traffic/flights.go, version 4): thirteen deflated streams
function fltUvarints(u8, n, signed) {
  const out = new Array(n); let i = 0;
  for (let k = 0; k < n; k++) {
    let v = 0, mul = 1, b;
    do { if (i >= u8.length) throw new Error('a stream ends early'); b = u8[i++]; v += (b & 0x7f) * mul; mul *= 128; } while (b & 0x80);
    out[k] = signed ? (v % 2 ? -(v + 1) / 2 : v / 2) : v;
  }
  return out;
}
function fltStrings(u8) {
  let i = 0, n = 0, mul = 1, b; do { b = u8[i++]; n += (b & 0x7f) * mul; mul *= 128; } while (b & 0x80);
  if (!n) return [];
  const v = new TextDecoder().decode(u8.subarray(i)).split('\n'); if (v.length !== n) throw new Error('a stream holds ' + v.length + ' strings, expected ' + n);
  return v;
}
async function flightsDecode(u8, airport) {
  if (u8.length < 5 || String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'VFLT') throw new Error('not a flight data file');
  if (u8[4] !== 4) throw new Error('flight data version ' + u8[4] + ', expected 4');
  let i = 5; const uv = () => { let v = 0, mul = 1, b; do { b = u8[i++]; v += (b & 0x7f) * mul; mul *= 128; } while (b & 0x80); return v; };
  const firstDay = uv(), count = uv(), lens = []; for (let k = 0; k < 13; k++) lens.push(uv());
  const st = []; for (const n of lens) { st.push(await inflateRaw(u8.subarray(i, i + n))); i += n; }
  if (!count) return { all: 0, flights: [] };
  if (st[10].length !== count) throw new Error('the flight data has ' + count + ' flights but ' + st[10].length + ' directions');
  const own = fltStrings(st[0]), ownI = fltUvarints(st[1], count), bases = fltStrings(st[2]), baseI = fltUvarints(st[3], count), nums = fltUvarints(st[4], count, true), texts = fltStrings(st[5]);
  const others = fltStrings(st[6]), otherI = fltUvarints(st[7], count), types = fltStrings(st[8]), typeI = fltUvarints(st[9], count), dirs = st[10], days = fltUvarints(st[11], count, true), mins = fltUvarints(st[12], count, true);
  const want = own.indexOf(airport), out = []; let text = 0, pd = 0, pm = 0, pcs = null;
  for (let k = 0; k < count; k++) {
    const num = nums[k] === -1 ? texts[text++] : String(nums[k]); if (num === undefined) throw new Error('ran out of flight number text');
    const cs = bases[baseI[k]] + num;
    const start = k === 0 || ownI[k] !== ownI[k - 1] || cs !== pcs || dirs[k] !== dirs[k - 1]; pcs = cs;   // a run: one airport, callsign and direction; days and minutes are deltas inside it
    pd = start ? days[k] : pd + days[k]; pm = start ? mins[k] : pm + mins[k];
    if (ownI[k] === want) out.push({ t: ((firstDay + pd) * 1440 + pm) * 60e3, cs, other: others[otherI[k]], type: types[typeI[k]], dep: dirs[k] === 1 });
  }
  out.sort((a, b) => a.t - b.t);
  return { all: count, flights: out };
}
// --- what a METAR says (vice: wx/metar.go)
const mObs = raw => String(raw || '').split(' RMK')[0];
function mVis(raw) {
  const f = mObs(raw).split(/\s+/);
  for (let i = 0; i < f.length; i++) {
    if (!/SM$/.test(f[i])) continue;
    const s = f[i].slice(0, -2).replace(/^[MP]/, ''); let v;
    if (s.includes('/')) { const [n, d] = s.split('/'); if (!+d) continue; v = +n / +d; if (i > 0 && /^\d$/.test(f[i - 1])) v += +f[i - 1]; } else v = +s;
    if (Number.isFinite(v)) return v;
  }
  return null;
}
function mCeil(raw) { for (const f of mObs(raw).split(/\s+/)) { const m = /^(BKN|OVC|VV)(\d{3})/.exec(f); if (m) return 100 * +m[2]; } return null; }
function mVMC(raw) { const v = mVis(raw); if (v !== null && v < 3) return false; const c = mCeil(raw); return c === null || c >= 1000; }
function mWind(raw) { const m = /\b(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT\b/.exec(mObs(raw)); return m ? { vrb: m[1] === 'VRB', dir: m[1] === 'VRB' ? null : +m[1], spd: +m[2], gust: m[3] ? +m[3] : 0 } : null; }
const M_WX = [['TS', 'Thunderstorm'], ['FZRA', 'Freezing rain'], ['FZDZ', 'Freezing drizzle'], ['SHRA', 'Rain showers'], ['SHSN', 'Snow showers'], ['RA', 'Rain'], ['SN', 'Snow'], ['DZ', 'Drizzle'], ['PL', 'Ice pellets'], ['GR', 'Hail'],
  ['FG', 'Fog'], ['BR', 'Mist'], ['HZ', 'Haze'], ['FU', 'Smoke'], ['SQ', 'Squalls']];
const M_SKY = [['OVC', 'Overcast'], ['VV', 'Sky obscured'], ['BKN', 'Broken clouds'], ['SCT', 'Scattered clouds'], ['FEW', 'Few clouds'], ['CLR', 'Clear'], ['SKC', 'Clear']];
function mConditions(raw) {
  const f = mObs(raw).split(/\s+/).slice(2), out = [];
  for (const [code, name] of M_WX) { const t = f.find(x => /^[-+]?(VC)?[A-Z]{2,8}$/.test(x) && x.replace(/^[-+]/, '').includes(code) && !/KT$|SM$/.test(x)); if (t && !out.some(o => o.includes(name))) out.push((t[0] === '+' ? 'Heavy ' : t[0] === '-' ? 'Light ' : '') + name.toLowerCase().replace(/^./, c => t[0] === '+' || t[0] === '-' ? c : c.toUpperCase())); }
  for (const [code, name] of M_SKY) if (f.some(x => x.startsWith(code))) { out.push(name); break; }
  return out;
}
const mStrip = raw => String(raw || '').replace(/^(METAR|SPECI) /, '');
const mShown = raw => mObs(mStrip(raw)).replace(/^[A-Z0-9]{4} /, '');

// --- the data, and where it comes from
function vdAt(ms) {   // the report in force at that moment: the latest one at or before it
  const a = VD.metar; if (!a.length) return null;
  let lo = 0, hi = a.length - 1; if (ms < a[0].t * 1000) return a[0];
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m].t * 1000 <= ms) lo = m; else hi = m - 1; }
  return a[lo];
}
function vdDays() {   // days at the airport with weather for all of them, midnight to midnight
  const a = VD.metar, days = []; if (!a.length) return days;
  let i = 0;
  for (let d = vdDayStart(a[0].t * 1000); d <= a[a.length - 1].t * 1000; d = vdNextDay(d)) {
    const e = vdNextDay(d); while (i < a.length && a[i].t * 1000 < d) i++;
    let j = i, last = i > 0 ? a[i - 1].t * 1000 : -1e15, gap = 0, n = 0; if (d - last > 100 * 60e3 && !(i < a.length && a[i].t * 1000 - d < 100 * 60e3)) gap = 1e15;
    for (; j < a.length && a[j].t * 1000 < e; j++) { gap = Math.max(gap, a[j].t * 1000 - Math.max(last, d)); last = a[j].t * 1000; n++; }
    if (n >= 18 && gap <= 150 * 60e3 && e - last <= 100 * 60e3) days.push(d);
  }
  return days;
}
function vdDayStatus(day) {   // 0 all VMC, 1 all IMC, 2 mixed, -1 no reports
  const a = VD.metar, e = vdNextDay(day); let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].t * 1000 < day) lo = m + 1; else hi = m; }
  let v = false, im = false; for (let i = lo; i < a.length && a[i].t * 1000 < e; i++) { if (mVMC(a[i].raw)) v = true; else im = true; }
  return v && im ? 2 : im ? 1 : v ? 0 : -1;
}
async function vdLoad(src) {   // src: { where, months(): [..], read(rel): Uint8Array or null }
  VD.loading = true; VD.err = ''; VD.note = ''; vdShow();
  try {
    const months = (await src.months()).filter(m => /^\d{4}-\d{2}$/.test(m)).sort(), all = [], bad = [];
    for (const m of months) {
      try { const u8 = await src.read('wx/metar/' + m + '.msgpack'); if (u8) for (const r of await metarMonth(new Uint8Array(u8), VD_AP)) all.push(r); }
      catch (e) { bad.push(m + ' (' + (e && e.message || e) + ')'); }
    }
    all.sort((a, b) => a.t - b.t); VD.metar = all; VD.days = vdDays(); VD.where = src.where || ''; VD.months = months;
    if (bad.length) VD.note = 'Could not read ' + bad.join(', ') + '.';
    VD.flights = null; VD.flightsAll = 0;
    try { const f = await src.read('traffic/flights/' + VD_CELL + '.flt'); if (f) { const r = await flightsDecode(new Uint8Array(f), VD_AP); VD.flights = r.flights; VD.flightsAll = r.all; } }
    catch (e) { VD.note += (VD.note ? ' ' : '') + 'The historical flights could not be read: ' + (e && e.message || e) + '.'; }
    if (!all.length) VD.err = months.length ? `No ${RN} reports in the weather files there.` : 'No weather files there (wx/metar).';
  } catch (e) { VD.err = String(e && e.message || e); }
  VD.loading = false; VD.loaded = true; vdShow();
  return { reports: VD.metar.length, days: VD.days.length, flights: VD.flights ? VD.flights.length : null, err: VD.err, note: VD.note };
}
function vdFolder(files) {   // the web version: a folder chosen by hand
  const map = new Map(); for (const f of files) { const p = (f.webkitRelativePath || f.name).replace(/\\/g, '/'), k = p.indexOf('wx/metar/') >= 0 ? p.slice(p.indexOf('wx/metar/')) : p.indexOf('traffic/flights/') >= 0 ? p.slice(p.indexOf('traffic/flights/')) : null; if (k) map.set(k, f); }
  return vdLoad({ where: 'the folder you chose', months: async () => [...map.keys()].filter(k => k.startsWith('wx/metar/')).map(k => k.slice(9, 16)), read: async rel => map.has(rel) ? new Uint8Array(await map.get(rel).arrayBuffer()) : null });
}
function vdNative() { if (NATIVE && NATIVE.viceData) return NATIVE.viceData.info().then(info => { VD.dir = info.dir; if (!info.found) { VD.loaded = true; VD.err = 'No vice data was found at ' + info.dir + '. Start vice once so that it downloads its weather, then open this window again.'; vdShow(); return null; } return vdLoad({ where: info.dir, months: async () => info.months, read: rel => NATIVE.viceData.read(rel) }); }); return Promise.resolve(null); }

// --- choosing the time
// The wind has to call for these runways, not just allow them: within 30 degrees of the middle of the directions in use (as vice asks), and enough of it to
// matter. A light wind suits every runway and says nothing. Runway headings and the wind of a METAR are both true.
const vdOff = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
function vdMid(ids) {   // the middle of the directions in use, each counted once; none when they point opposite ways
  const H = []; for (const id of ids) { const e = RWYEND[id]; if (e && !H.some(h => vdOff(h, e.hdg) < 5)) H.push(e.hdg); }
  let x = 0, y = 0; for (const h of H) { x += Math.cos(h * Math.PI / 180); y += Math.sin(h * Math.PI / 180); } return Math.hypot(x, y) < 0.2 ? null : (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
function vdSuits(raw, wide) {   // wide: still good enough some hours later
  const ids = [...S.cfg.arr, ...S.cfg.dep], mid = vdMid(ids), w = mWind(raw); if (!w) return false; if (mid === null) return w.vrb || w.spd <= 5;      // both ways at once: only a light wind does
  if (w.vrb || w.spd < (wide ? 4 : 5) || vdOff(w.dir, mid) > (wide ? 50 : 30)) return false;
  return ids.every(id => !RWYEND[id] || Math.max(w.spd, w.gust) * Math.abs(Math.sin((w.dir - RWYEND[id].hdg) * Math.PI / 180)) <= 25);
}
function vdFits(raw) {   // the same in words, for the weather shown under the calendar
  const w = mWind(raw), name = c => [c[0].length && 'landing ' + c[0].join(' and '), c[1].length && 'departing ' + c[1].join(' and ')].filter(Boolean).join(', '), use = name([S.cfg.arr, S.cfg.dep]); if (!w || !use) return '';
  if (vdSuits(raw)) return `Suits the runways in use (${use}).`; if (w.vrb || w.spd < 5) return 'Light wind: any runways would do.';
  const best = RWY_CONFIGS.map(c => [vdMid(c.flat()), c]).filter(x => x[0] !== null).sort((a, b) => vdOff(w.dir, a[0]) - vdOff(w.dir, b[0]))[0], same = best && String(best[1]) === String([S.cfg.arr, S.cfg.dep]); return `Not the wind for ${use}` + (best && !same ? `; it favors ${name(best[1])}.` : '.');
}
function vdRefresh() {   // a moment whose weather suits the runways: by day (7 am to 7 pm) and for the next three hours too if there is one, then by day, then at any hour
  if (!VD.days.length) return false;
  const A = VD.metar, days = new Set(VD.days), ok = []; let lasts = i => { for (let j = i + 1; j < A.length && A[j].t < A[i].t + 3 * 3600; j++) if (!vdSuits(A[j].raw, true)) return false; return true; };
  for (let i = 0; i < A.length; i++) if (vdSuits(A[i].raw)) { const ms = A[i].t * 1000; if (!days.has(vdDayStart(ms))) continue; const h = vdParts(ms).hour; ok.push({ i, day: h >= 7 && h < 19, l: lasts(i) }); }
  const L = [ok.filter(x => x.day && x.l), ok.filter(x => x.day), ok].find(x => x.length);
  if (!L) { VD.filterErr = 'No weather there suits these runways'; vdShow(); return false; }
  const i = L[Math.floor(Math.random() * L.length)].i, a = A[i].t * 1000, b = i + 1 < A.length ? Math.min(A[i + 1].t * 1000, a + 3600e3) : a + 3600e3;
  VD.filterErr = ''; vdSet(Math.min(Math.ceil((a + Math.random() * (b - a)) / 60e3) * 60e3, Math.max(a, b - 60e3))); VD.auto = true; return true;
}
function vdSet(ms, quiet) {   // the sim's clock starts here, now
  if (!VD.days.length) return;
  let day = vdDayStart(ms); if (!VD.days.includes(day)) { const near = VD.days.reduce((b, d) => Math.abs(d - day) < Math.abs(b - day) ? d : b); const p = vdParts(ms), q = vdParts(near + 12 * 3600e3); ms = vdInstant(q.year, q.month, q.day, p.hour, p.minute); day = near; }
  const was = +simNow(); VD.auto = false; VD.filterErr = ''; VD.start = Math.floor(ms / 60e3) * 60e3; VD.at = S.t; VD.fpos = -1; VD.month = null; clockMoved(+simNow() - was);
  if (!LINK_ON()) { wxOwn(); if (!quiet) vdShow(); }
}
function vdClear() { const was = +simNow(); VD.start = 0; clockMoved(+simNow() - was); VD.traffic = 'rates'; if (!LINK_ON()) wxOwn(); vdShow(); }
function vdNow() { return VD.start + (S.t - VD.at) * 1000; }
// --- the day's schedule as the traffic
const VD_ARR_LEAD = 400, VD_DEP_LEAD = 20 * 60;   // an arrival shows up 15 miles out about this long before it lands; a departure is at its gate this long before it takes off
function vdTraffic() {
  const f = VD.flights; if (!f || !f.length) return;
  const now = vdNow();
  if (VD.fpos < 0) { let lo = 0, hi = f.length; const from = now + VD_ARR_LEAD * 1000; while (lo < hi) { const m = (lo + hi) >> 1; if (f[m].t < from) lo = m + 1; else hi = m; } VD.fpos = lo; VD.wait = []; VD.done = { arr: 0, dep: 0, skip: 0 }; }
  while (VD.fpos < f.length && f[VD.fpos].t - (f[VD.fpos].dep ? VD_DEP_LEAD : VD_ARR_LEAD) * 1000 <= now) VD.wait.push({ f: f[VD.fpos++], since: S.t });
  for (let k = 0; k < VD.wait.length; k++) {
    const w = VD.wait[k], fl = w.f; let ok = false, drop = S.t - w.since > 600;
    if (!vdUsable(fl)) drop = true;
    else if (fl.dep ? S.cfg.depAuto && !LINK.deps : S.cfg.arrAuto) {
      if (S.t < (VD.nextTry || 0)) continue;
      ok = fl.dep ? spawnDeparture(fl) : spawnArrival(fl); if (!ok) VD.nextTry = S.t + 15;
    }
    if (ok) VD.done[fl.dep ? 'dep' : 'arr']++; else if (drop) VD.done.skip++;
    if (ok || drop) { VD.wait.splice(k, 1); k--; if (ok) break; }   // one a step: they are spaced by the same rules as any other traffic
  }
}
const vdUsable = f => /^[A-Z]{3}\d{1,4}[A-Z]?$/.test(f.cs) && !!f.type && !S.targets.some(t => t.cs === f.cs);
function vdTarget(f) {   // a target for a flight of the schedule: its own callsign and type; the terminal is the airline's
  const al = f.cs.slice(0, 3), row = AIRLINES.find(a => a[0] === al), type = f.type, cat = CWT[type] || 'F';
  usedCs.add(f.cs); const t = baseTarget(f.cs, al, type, cat, termOf(al, f.cs, f.dep ? '' : f.other) || ''); t.sched = true; if (f.dep) t.dest = f.other; else t.from = f.other; return t;
}
function vdCount(ms) { const f = VD.flights; if (!f) return null; let a = 0, d = 0; for (const x of f) { if (x.t < ms) continue; if (x.t >= ms + 3600e3) break; if (x.dep) d++; else a++; } return [a, d]; }

// --- the day's flights as a graph under the calendar, after vice's own (cmd/vice/trafficpreview.go), but midnight to midnight: arrivals on departures, as rates an hour
const VD_BLUR = 10, VD_PAD = 3 * VD_BLUR;   // minutes: flights come in clumps, so each minute is averaged with those around it
let vdPlotWas = null;
function vdFirst(ms) { const f = VD.flights; let lo = 0, hi = f.length; while (lo < hi) { const m = (lo + hi) >> 1; if (f[m].t < ms) lo = m + 1; else hi = m; } return lo; }
function vdBetween(a, b) { const f = VD.flights, n = [0, 0]; for (let i = vdFirst(a); i < f.length && f[i].t < b; i++) n[f[i].dep ? 1 : 0]++; return n; }
function vdPlot(day) {   // the rates for each minute of that day
  if (vdPlotWas && vdPlotWas.day === day && vdPlotWas.f === VD.flights) return vdPlotWas;
  const f = VD.flights, mins = Math.round((vdNextDay(day) - day) / 60e3), from = day - VD_PAD * 60e3, raw = [0, 1].map(() => new Float64Array(mins + 2 * VD_PAD));
  for (let i = vdFirst(from); i < f.length; i++) { const m = Math.floor((f[i].t - from) / 60e3); if (m >= raw[0].length) break; raw[f[i].dep ? 1 : 0][m]++; }
  const k = []; let sum = 0; for (let i = -VD_PAD; i <= VD_PAD; i++) { const v = Math.exp(-0.5 * (i / VD_BLUR) ** 2); k.push(v); sum += v; }
  const [arr, dep] = raw.map(r => Array.from({ length: mins }, (_, m) => { let v = 0; for (let i = 0; i < k.length; i++) v += k[i] * r[m + i]; return 60 * v / sum; }));
  let peak = 0; for (let m = 0; m < mins; m++) peak = Math.max(peak, arr[m] + dep[m]);
  return vdPlotWas = { day, f, mins, arr, dep, max: Math.max(20, 20 * Math.ceil(peak / 20)), n: vdBetween(day, vdNextDay(day)) };
}
const vdN = (n, one) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;
const vdSum = day => { const n = vdBetween(day, vdNextDay(day)); return n[0] + n[1] ? `${vdN(n[0], 'arrival')}, ${vdN(n[1], 'departure')}` : 'No flights in vice\'s data'; };
function vdGraph(day, now) {
  const q = vdParts(day + 12 * 3600e3), date = new Date(Date.UTC(q.year, q.month - 1, q.day)).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const P = VD.flights && vdPlot(day), any = P && P.n[0] + P.n[1] > 0; $('vdplot').hidden = $('vdkey').hidden = !any; $('vduse').hidden = !any || VD.traffic === 'hist';
  $('vddayt').textContent = any ? `Traffic on ${date}` : VD.flights ? `vice has no ${RN} flights for ${date}: with real flights, nobody would come.` : 'To see the day\'s traffic here, start vice once so that it downloads its flights.'; if (!any) { $('vdnext').textContent = ''; return; }
  const key = day + '|' + P.n + '|' + P.max; if ($('vdplot').dataset.k !== key) {
    $('vdplot').dataset.k = key; vdHover(null);
    const y = v => (100 - 100 * v / P.max).toFixed(2), top = P.arr.map((a, m) => a + P.dep[m]), line = a => a.map((v, m) => `${m},${y(v)}`).join(' '), end = P.mins - 1;
    let g = ''; for (let h = 3; h < 24; h += 3) g += `<i style="left:${(100 * (vdInstant(q.year, q.month, q.day, h) - day) / 60e3 / P.mins).toFixed(3)}%">${vdP2(h)}:00</i>`;
    $('vdsvg').setAttribute('viewBox', `0 0 ${end} 100`);
    $('vdsvg').innerHTML = `<polygon class="vdep" points="0,100 ${line(P.dep)} ${end},100"/><polygon class="varr" points="${line(P.dep)} ${top.map((v, m) => `${m},${y(v)}`).reverse().join(' ')}"/><polyline points="${line(P.dep)}"/>`;
    $('vdgrid').innerHTML = g; $('vdmax').textContent = P.max + ' an hour'; $('vdka').textContent = vdN(P.n[0], 'arrival'); $('vdkd').textContent = vdN(P.n[1], 'departure');
  }
  const w = $('vdwin'), m0 = (now - day) / 60e3; w.style.left = (100 * m0 / P.mins).toFixed(3) + '%'; w.style.width = (100 * Math.min(120, P.mins - m0) / P.mins).toFixed(3) + '%';
  const n = vdBetween(now, now + 7200e3); $('vdnext').textContent = `Next 2 hours from ${vdLabel(now, true)}: ${vdN(n[0], 'arrival')}, ${vdN(n[1], 'departure')}.`;
}
function vdMinute(e) { const r = $('vdplot').getBoundingClientRect(), n = vdPlotWas.mins; return Math.max(0, Math.min(n - 1, Math.floor((e.clientX - r.left) / r.width * n))); }
function vdHover(e) {   // under the mouse: the time, the rate there and what the next quarter hour really brings
  const l = $('vdcur'), b = $('vdtip'); l.hidden = b.hidden = !e; if (!e) return;
  const P = vdPlotWas, m = vdMinute(e), t = P.day + m * 60e3, n = vdBetween(t, t + 900e3), x = 100 * m / P.mins; l.style.left = x + '%';
  b.style.left = x < 50 ? x + '%' : ''; b.style.right = x < 50 ? '' : (100 - x) + '%';
  b.innerHTML = `<b>${vdLabel(t, true)}</b><span>${Math.round(P.arr[m])} in, ${Math.round(P.dep[m])} out an hour</span><span>Next 15 min: ${n[0]} in, ${n[1]} out</span>`;
}
$('vdplot').addEventListener('pointermove', vdHover); $('vdplot').addEventListener('pointerleave', () => vdHover(null));
$('vdplot').addEventListener('click', e => vdSlide(Math.min(vdPlotWas.mins - 5, 5 * Math.round(vdMinute(e) / 5))));

// --- the window
function vdShow() {
  const el = $('vdnote'); if (!el) return;
  const desk = !!(NATIVE && NATIVE.viceData), have = VD.days.length > 0, linked = LINK_ON();
  const on = have && !!VD.start && !linked; $('vdrow').hidden = !have || linked; $('vdpick').hidden = !on; $('vdcalbox').hidden = !on || !VD.cal; $('vdpickp').style.display = desk || linked ? 'none' : '';
  { const c = on && VD.flights ? vdCount(vdNow()) : null;
    for (const b of document.querySelectorAll('input[name="vdsrc"]')) { b.checked = b.value === (on ? VD.traffic : 'rates'); b.disabled = linked || (b.value === 'hist' && !(on && VD.flights)); }
    for (const b of document.querySelectorAll('input[name="vdclock"]')) b.checked = (b.value === 'pick') === !!VD.start;
    $('vdcount').textContent = linked ? '' : c ? `Next hour that day: ${c[0]} arrivals, ${c[1]} departures` + (VD.traffic === 'hist' && VD.done ? `. So far ${VD.done.arr} in, ${VD.done.dep} out` + (VD.done.skip ? `, ${VD.done.skip} left out` : '') : '') + '.' : have && VD.flights ? 'For real flights, pick a date under Date & weather.' : have ? 'vice\'s historical flights are not on this computer.' : 'Real flights need vice\'s data: see Date & weather.'; }
  let note = '';
  if (linked) note = 'Signed on to vice: the date, time and weather are the session\'s.';
  else if (VD.loading) note = 'Reading vice\'s weather…';
  else if (VD.err) note = VD.err;
  else if (!VD.loaded) note = desk ? 'Looking for vice\'s data on this computer…' : 'The date and time picker uses the weather and flight files of a vice install. In the web version, choose vice\'s resources folder (on a Mac: Library/Application Support/Vice/resources; on Windows: %AppData%\\Vice\\resources).';
  else if (have) { const a = VD.days[0], b = VD.days[VD.days.length - 1]; note = `vice data from ${VD.where}: weather for ${VD.days.length} days, ${vdLabel(a).slice(0, 10)} to ${vdLabel(b).slice(0, 10)}` + (VD.flights ? `; ${VD.flights.length.toLocaleString('en-US')} ${RN} flights.` : '; no historical flights file (traffic/flights/' + VD_CELL + '.flt), so traffic stays on the rates.') + (VD.start ? '' : ''); }
  el.textContent = note + (VD.note ? ' ' + VD.note : '') + (VD.filterErr ? ' ' + VD.filterErr + '.' : '');
  if (!have || linked) return;
  const t = VD.start ? vdNow() : Date.now(), day = vdDayStart(t), mins = Math.round((vdNextDay(day) - day) / 60e3), cur = Math.min(mins - 1, Math.floor((t - day) / 60e3));
  $('vdbtn').textContent = `${vdLabel(t).slice(0, 10)} ${VD.cal ? '▴' : '▾'}`; $('vdbtn').setAttribute('aria-expanded', !!VD.cal);
  const sl = $('vdslide'); sl.max = mins - 1; if (document.activeElement !== sl) sl.value = cur; $('vdtime').textContent = `${vdLabel(t, true)} ${VD_CITY}, ${idsHm(t)}Z`;
  if (on && VD.cal) vdPopup();
}
function vdPopup() {
  const t = VD.start || (VD.days.length ? VD.days[VD.days.length - 1] + 12 * 3600e3 : Date.now()), now = VD.start ? vdNow() : t, sel = vdDayStart(now), p = vdParts(now);
  if (!VD.month) VD.month = [p.year, p.month];
  const [y, m] = VD.month, first = vdInstant(y, m, 1), lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), nd = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lo = VD.days[0], hi = VD.days[VD.days.length - 1], pl = vdParts(lo + 12 * 3600e3), ph = vdParts(hi + 12 * 3600e3), before = y * 12 + m <= pl.year * 12 + pl.month, after = y * 12 + m >= ph.year * 12 + ph.month;
  let h = `<div class="vdnav"><button type="button" class="b" data-a="vd:prev"${before ? ' disabled' : ''} aria-label="Previous month">‹</button><b>${new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })} ${y}</b><button type="button" class="b" data-a="vd:next"${after ? ' disabled' : ''} aria-label="Next month">›</button></div><div class="vdcal">`;
  for (const w of ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']) h += `<i>${w}</i>`;
  for (let k = 0; k < lead; k++) h += '<span></span>';
  for (let d = 1; d <= nd; d++) { const day = vdInstant(y, m, d), ok = VD.days.includes(day), s = ok ? vdDayStatus(day) : -1; h += `<button type="button" data-a="vd:day" data-d="${day}" class="${['vmc', 'imc', 'mix'][s] || ''}${day === sel && VD.start ? ' sel' : ''}"${ok ? '' : ' disabled'} aria-label="${d}${ok ? [', VMC all day', ', IMC all day', ', VMC and IMC'][s] || '' : ', no weather'}"${ok && VD.flights ? ` title="${vdSum(day)}"` : ''}>${d}</button>`; }
  if (VD.calWas !== h) { VD.calWas = h; $('vdcal').innerHTML = h + '</div>'; }
  if (VD.start) vdGraph(sel, now);
  const r = VD.start ? vdAt(now) : null, raw = r ? r.raw : '', esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  if (!r) { $('vdwx').innerHTML = '<p class="note">Pick a day. Green days are VMC all day, red days IMC all day, yellow days both; grey days have no weather.</p>'; return; }
  const vmc = mVMC(raw), vis = mVis(raw), ceil = mCeil(raw), w = mWind(raw), cond = mConditions(raw);
  let wind = '<circle cx="64" cy="64" r="60" class="wbg"/>';
  if (w && !w.vrb && w.spd) { const a = w.dir * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a), x0 = 64 + dx * 52, y0 = 64 + dy * 52, x1 = 64 - dx * 40, y1 = 64 - dy * 40, hx = a2 => `${(x1 + 15 * Math.sin(a + a2)).toFixed(1)},${(y1 - 15 * Math.cos(a + a2)).toFixed(1)}`;
    wind += `<path d="M${x0.toFixed(1)},${y0.toFixed(1)} L${x1.toFixed(1)},${y1.toFixed(1)} M${hx(0.44)} L${x1.toFixed(1)},${y1.toFixed(1)} L${hx(-0.44)}" class="warr ${w.spd >= 25 ? 'w3' : w.spd >= 15 ? 'w2' : 'w1'}"/>`; }
  else wind += w && w.vrb ? '<text x="64" y="69" text-anchor="middle" class="wtx">VRB</text>' : '<circle cx="64" cy="64" r="8" class="wdot"/>';
  $('vdwx').innerHTML = `<code>${esc(mShown(raw))}</code><p class="${vmc ? 'vmc' : 'imc'}"><b>${vmc ? 'VMC' : 'IMC'}</b></p><p>Visibility: ${vis === null ? 'not reported' : vis + ' SM'}<br>Ceiling: ${ceil === null ? 'none' : ceil.toLocaleString('en-US') + ' ft'}</p>` +
    `<div class="vdwind"><svg viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="Wind">${wind}</svg><div><b>${w ? (w.vrb ? 'Variable' : !w.spd ? 'Calm' : mPad(w.dir, 3) + '°') + (w.spd ? ' at ' + w.spd + ' kt' : '') + (w.gust ? ', gusts ' + w.gust : '') : 'Wind not reported'}</b>${cond.map(c => `<span>${esc(c)}</span>`).join('')}</div></div><p class="note" id="vdfit">${vdFits(raw)}</p>`;
}
function vdClick(a, el) {
  if (a === 'vd:open') { VD.cal = !VD.cal; VD.month = null; vdShow(); }
  else if (a === 'vd:refresh') vdRefresh();
  else if (a === 'vd:use') { const r = document.querySelector('input[name="vdsrc"][value="hist"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
  else if (a === 'vd:folder') $('vdfolder').click();
  else if (a === 'vd:prev' || a === 'vd:next') { const k = VD.month[0] * 12 + VD.month[1] - 1 + (a === 'vd:next' ? 1 : -1); VD.month = [Math.floor(k / 12), k % 12 + 1]; vdPopup(); }
  else if (a === 'vd:day') { const day = +el.dataset.d, p = vdParts(VD.start ? vdNow() : day + 12 * 3600e3), q = vdParts(day + 12 * 3600e3), m = VD.month; vdSet(vdInstant(q.year, q.month, q.day, p.hour, p.minute)); VD.month = m; vdShow(); }
}
function vdSlide(v) { const now = VD.start ? vdNow() : 0; if (!now) return; const day = vdDayStart(now), m = VD.month; vdSet(day + v * 60e3, true); VD.month = m; vdShow(); }
if (NATIVE && NATIVE.viceData) vdNative();
// ---------------------------------------------------------------- several controllers: the wire's two ends
MP.tell = m => NATIVE.mp.tell(m);
const MP_SKIP = new Set(['ldr', 'susp', 'pi', 'nextT']), mpStr = v => (typeof v === 'string' ? v.replace(/[<>&"]/g, '') : v), KEY_OK = /^[A-Za-z]\w{0,30}$/;
function mpPack(t) {      // what another scope needs to know about it: its plain values, and its stands by name
  const o = {}; for (const k of Object.keys(t)) { const v = t[k], y = typeof v; if (k[0] === '_' || MP_SKIP.has(k) || !(y === 'string' || y === 'boolean' || (y === 'number' && isFinite(v)))) continue; o[k] = y === 'number' ? Math.round(v * 100) / 100 : v; }
  o.x = t.disp ? t.disp.map(v => Math.round(v)).join() : ''; o.p = t.pos.map(v => Math.round(v)).join(); o.g = (t.gate && t.gate.id) || ''; o.gd = (t.gateDest && t.gateDest.id) || ''; o.tw = t.tow ? 1 : 0; o.xc = [...(t.crossCleared || [])].join('|'); if (t.vstrip) o.vs = JSON.stringify(t.vstrip); return o;
}
function mpState(full) {
  const d = [], ids = []; for (const t of S.targets) { if (t.phase === 'gone') continue; ids.push(t.tid); const o = mpPack(t), was = full ? null : MP.last.get(t.tid), c = { id: t.tid }; let any = !was; for (const k in o) if (!was || was[k] !== o[k]) { c[k] = o[k]; any = true; } if (was) for (const k in was) if (!(k in o)) { c[k] = null; any = true; } if (!full) MP.last.set(t.tid, o); if (any) d.push(c); }
  if (!full) for (const k of [...MP.last.keys()]) if (!ids.includes(k)) MP.last.delete(k);
  return { k: 's', t: Math.round(S.t * 10) / 10, now: +simNow(), paused: S.paused, rate: S.rate, arr: S.cfg.arr, dep: S.cfg.dep, wx: { raw: S.wx.raw, atis: S.wx.atis, all: S.wx.all || null }, closed: RWY.filter(r => r.closed).map(r => r.name), coast: S.coasted, d, ids, full: !!full };
}
const mpMsg = r => ({ t: Math.round(r.t), from: r.from, text: r.text, pos: r.pos, n: r.n, k: r.k, want: r.want, ph: r.ph, still: r.still, reply: r.reply });
function mpShare() {
  if (!MP.guests.size) { MP.sent = MP.n; return; } const now = performance.now(); if (now - (MP.at || 0) < 180) return; MP.at = now;
  const m = mpState(false), L = S.radio.filter(r => r.n > MP.sent); MP.sent = MP.n; if (L.length) m.r = L.map(mpMsg); NATIVE.mp.send('', m);
}
function mpWho() {
  MP.mine = new Set(POS.map(p => p.id).filter(p => (MP.own[p] || 'host') === 'host')); MP.who = [{ id: 'host', name: MP.name || 'Host', pos: [...MP.mine] }, ...[...MP.guests].map(([id, g]) => ({ id, name: g.name, pos: POS.map(p => p.id).filter(p => MP.own[p] === id) }))];
  NATIVE.mp.send('', { k: 'who', who: MP.who }); mpShow(); renderRadio();
}
function mpAssign(id, want) { const L = want.filter(p => POS.some(x => x.id === p)); for (const p of POS) if (MP.own[p.id] === id && !L.includes(p.id)) delete MP.own[p.id]; const no = L.filter(p => MP.own[p] && MP.own[p] !== id); for (const p of L) if (!MP.own[p]) MP.own[p] = id; return no; }
// what a guest says or types is done as if he sat here, on his frequencies only
function mpAs(id, fn) {
  const f0 = feedback[0], a = STT.last, b = STT.lastCmd, host = { ...SAID_LAST }; Object.assign(SAID_LAST, MP.said.get(id) || { t: null, cmds: [], undo: null, at: -999 }); MP.ctl = id; feedback[0] = '';
  try { const r = fn(); return { fb: r === undefined ? feedback[0] : r, cmd: STT.lastCmd }; } finally { MP.said.set(id, { ...SAID_LAST }); Object.assign(SAID_LAST, host); MP.ctl = null; feedback[0] = f0; STT.last = a; STT.lastCmd = b; showStt(); }
}
function mpFromGuest(m) {
  if (m.k === 'joined') {
    if (m.airport !== APT) { NATIVE.mp.kick(m.id, baseOf(String(m.airport)) === baseOf(APT) ? `The host has the MSFS version of ${baseOf(APT)} ${APT === baseOf(APT) ? 'off' : 'on'}. Set yours the same under Simulation, Session.` : `The host is working ${APT}. Open that airport first.`); return; }
    MP.guests.set(m.id, { name: mpStr(m.name) }); const no = mpAssign(m.id, m.pos || []);
    NATIVE.mp.send(m.id, { k: 'welcome', id: m.id }); NATIVE.mp.send(m.id, { ...mpState(true), old: S.radio.filter(r => r.n).slice(-40).map(mpMsg) }); idsShare(m.id); mpWho(); sysNote(`${mpStr(m.name)} has signed on.`); if (no.length) NATIVE.mp.send(m.id, { k: 'fb', text: no.map(posShort).join(', ') + ' TAKEN' }); return;
  }
  const g = MP.guests.get(m.id); if (!g) return;
  if (m.k === 'left') { MP.guests.delete(m.id); MP.said.delete(m.id); for (const p of Object.keys(MP.own)) if (MP.own[p] === m.id) delete MP.own[p]; mpWho(); sysNote(`${g.name} has signed off; you have his positions.`.replace('his', 'those')); return; }
  if (m.k === 'view') { g.view = m.on; return; }
  if (m.k === 'ids') { let o; try { o = JSON.parse(m.ids); } catch (e) { return; } if (!o || typeof o !== 'object') return; if (o.do !== 'get') { idsApply(o); if (IDS.tab === 'emrg' && $('tdw').classList.contains('show')) { const nt = $('emnote'); if (!(nt && document.activeElement === nt)) emShow(); } if ($('tdw').classList.contains('show')) tdwShow(); } idsShare(m.id); idsShare(); return; }
  if (m.k === 'pos') { const no = mpAssign(m.id, m.pos || []); mpWho(); if (no.length) NATIVE.mp.send(m.id, { k: 'fb', text: no.map(posShort).join(', ') + ' TAKEN' }); return; }
  if (m.k === 'cmd') { const x = m.text.toUpperCase().trim(); if (!/^[A-Z0-9 @\/.,+\-]{1,160}$/.test(x)) return; const r = mpAs(m.id, () => atc(x) || ''); NATIVE.mp.send(m.id, { k: 'fb', text: r.fb }); }
  if (m.k === 'say') { const x = m.text.replace(/[^\w\s.,'\-]/g, ' ').trim(); if (!x) return; const r = mpAs(m.id, () => { hear(x); }); NATIVE.mp.send(m.id, { k: 'fb', text: r.fb, cmd: r.cmd }); }
  mpShare();
}
// ---- the tower view: where every aircraft is, a few times a second, for the copy of Wigwag beside MSFS
const viewRow = (t, q) => (q = shown(t), [t.tid, Math.round(q.pos[0] * 10) / 10, Math.round(q.pos[1] * 10) / 10, Math.round(q.hdg * 10) / 10, Math.round(t.gs * 10) / 10, Math.round(t.alt || 0)]), inView = t => t.phase !== 'gone' && t.phase !== 'coast' && !!t.type && t.role !== 'veh';
if (NATIVE && NATIVE.mp) setInterval(() => { if (!MP.on || MP.client) return; const L = [...MP.guests].filter(([, g]) => g.view); if (!L.length) return; const q = S.targets.filter(inView).map(t => viewRow(t)); for (const [id] of L) NATIVE.mp.send(id, { k: 'v', t: Math.round(S.t * 1000) / 1000, q }); }, 200);
const VIEW = { on: false, st: null, last: new Map(), snap: new Map(), stands: [], file: '' };
const viewLL = p => { const [a, b, c] = GEO.x, [d, e, f] = GEO.y, x = p[0] - c, y = p[1] - f, D = a * e - b * d, X = (x * e - b * y) / D, Y = (a * y - d * x) / D; return [LL0[1] + Y / FT_PER_LAT, LL0[0] + X / FT_PER_LON]; };      // back through the map's fit to the real latitude and longitude
// The parking place in the scenery that is this gate: the same number near by, or one that is all but on it. The aircraft is eased over to it as it comes in and back as it leaves.
function viewSnap(g) {
  if (VIEW.snap.has(g.id)) return VIEW.snap.get(g.id); const p = G.nodes[g.node], num = parseInt(String(g.name || g.id.split(':')[1]).replace(/^\D+/, ''), 10); let best = null;
  for (const s of VIEW.stands) { const q = geoFt(s.lon, s.lat), d = V.dist(p, q), n = parseInt((/(\d+)[a-z]?$/i.exec(s.name) || [])[1], 10), same = n === num || (num > 500 && n === num - 500); if (d > (same ? 170 : 60) || Math.abs(angDiff(g.hdg === undefined ? s.hdg : g.hdg, s.hdg)) > 50) continue; const c = d - (same ? 200 : 0); if (!best || c < best.c) best = { c, d: [q[0] - p[0], q[1] - p[1]], h: g.hdg === undefined ? 0 : angDiff(g.hdg, s.hdg) }; }
  VIEW.snap.set(g.id, best); return best;
}
const PARTNER = { Delta: 'DAL', American: 'AAL', United: 'UAL' };
function viewFeed() {
  if (!VIEW.on) return; const out = [];
  for (const t of S.targets) { if (!inView(t)) continue; const v = MP.client ? VIEW.last.get(t.tid) : null; if (MP.client && !v) continue;
    const sh = v ? null : shown(t); let p = v ? [v[1], v[2]] : sh.pos.slice(), hdg = v ? v[3] : sh.hdg; const gs = v ? v[4] : t.gs, alt = v ? v[5] : t.alt || 0, g = alt > 5 ? null : (t.role === 'arr' ? t.gateDest || t.gate : t.gate) || null;
    if (g && G.nodes[g.node]) { const d = V.dist(p, G.nodes[g.node]), s = d < 420 ? viewSnap(g) : null; if (s) { const u = Math.max(0, Math.min(1, (420 - d) / 360)), w = u * u * (3 - 2 * u); p = [p[0] + s.d[0] * w, p[1] + s.d[1] * w]; hdg += s.h * Math.max(0, Math.min(1, (90 - d) / 80)); } }
    const [lat, lon] = viewLL(p), lv = PARTNER[liveryOf(t)]; out.push({ id: t.tid, cs: t.cs, type: t.type, al: [...new Set([t.al || t.cs.slice(0, 3), lv].filter(x => /^[A-Z]{3}$/.test(x || '')))], lat, lon, hdg: (hdg + 360) % 360, agl: alt, gs, ph: t.phase, tow: !!t.tow || t.phase === 'push', nose: hlOf(t) * 0.76 }); }
  NATIVE.msfs.feed(out, { ms: +simNow(), t: MP.client ? VIEW.t : S.t, rate: S.rate, paused: S.paused, sync: $('msfstime').checked, tower: towerSpot() });
}
// where the Kennedy Tower cockpit is held: the tower's place, with what was set by hand to sit right in the scenery there
function towerSpot() {
  if (!INFO.tower) return null; const m = OPT.towerFit || {}, f = (INFO.surroundings || {}).facing || 0, a = f * Math.PI / 180, x = m.side || 0, y = m.fwd || 0, e = x * Math.cos(a) + y * Math.sin(a), n = -x * Math.sin(a) + y * Math.cos(a);
  return { lat: INFO.tower[1] + n / 111111, lon: INFO.tower[0] + e / (111320 * Math.cos(INFO.tower[1] * Math.PI / 180)), hdg: f, floor: 93.4 + (m.up || 0) };
}
for (const k of ['up', 'fwd', 'side']) { const i = $('tw_' + k), o = $('two_' + k); if (!i) continue; const put = () => { o.textContent = (+i.value > 0 ? '+' : '') + i.value + ' m'; }; i.value = (OPT.towerFit || {})[k] || 0; put(); i.oninput = () => { (OPT.towerFit || (OPT.towerFit = {}))[k] = +i.value; put(); saveOpt(); }; }
// ---- the screens in that cockpit: each is a display of its own, drawn here and shown there, and clicks there come back here
const SCR = new Map(), scrDark = () => { const d = simNow(), t = sunTimes(d, LL0[1], LL0[0]), m = d.getUTCHours() * 60 + d.getUTCMinutes(), [a, b] = [t[0], t[1]]; return a < b ? m < a || m > b : m > b && m < a; };
function scrGet(id) { if (!/^asdex\d?$/.test(id)) return null; let s = SCR.get(id); if (!s) { const c = document.createElement('canvas'); c.width = 1640; c.height = 1000; c.getContext('2d', { willReadFrequently: true }); const keep = OPT.scr || (OPT.scr = {}); s = { id, c, m: keep[id] || (keep[id] = { view: null }), at: 0, busy: false }; SCR.set(id, s); } return s; }
function scrWith(s, fn) {      // with this display's own range, position, windows and lists in place of the main one's
  const d = CAB.dark; CAB.dark = scrDark(); const was = { ctx, W, H, DPR, P, coastBox, coastHits, b: btns.slice(), VW }, V0 = cabView(s.m); CAB.dark = d; const Q = Object.assign({}, P, V0), before = Object.assign({}, Q);
  try { ctx = s.c.getContext('2d'); W = s.c.width; H = s.c.height; DPR = 1; P = Q; draw(); fn(); } finally { const now = P; ({ ctx, W, H, DPR, P, coastBox, coastHits, VW } = was); btns.length = 0; btns.push(...was.b);
    const v = Object.fromEntries(CAB_VIEW.map(k => [k, now[k]])); if (now.night !== V0.night) v.night = now.night; else if (s.m.view && s.m.view.night !== undefined) v.night = s.m.view.night; s.m.view = cabCopy(v); for (const k in now) if (!CAB_VIEW.includes(k) && k !== 'night' && now[k] !== before[k]) P[k] = now[k]; }
}
function scrMouse(m) {
  const s = scrGet(m.v); if (!s) return; const x = Math.max(0, Math.min(1, m.x)) * s.c.width, y = Math.max(0, Math.min(1, m.y)) * s.c.height, type = { down: 'mousedown', move: 'mousemove', up: 'mouseup', wheel: 'wheel' }[m.t], o = { button: m.b, buttons: m.t === 'up' ? 0 : 1 << m.b, bubbles: false, cancelable: true };
  const mw = mouse; scrWith(s, () => { const e = m.t === 'wheel' ? new WheelEvent(type, { ...o, deltaY: m.d }) : new MouseEvent(type, o); Object.defineProperty(e, 'offsetX', { value: x }); Object.defineProperty(e, 'offsetY', { value: y }); cv.dispatchEvent(e); if (m.t === 'up') drag = null; }); mouse = mw; s.at = 0; saveOpt();
}
function scrFrame() { const now = performance.now(); for (const s of SCR.values()) { if (now - s.want > 5000 || s.busy || now - s.at < 330) continue; s.at = now; s.busy = true; scrWith(s, () => { }); s.c.toBlob(async b => { try { NATIVE.cab.screen(s.id, new Uint8Array(await b.arrayBuffer())); } finally { s.busy = false; } }, 'image/jpeg', 0.88); } }
if (NATIVE && NATIVE.cab) setInterval(scrFrame, 60);
const kept = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
function viewShow() {
  const s = VIEW.st || {}; $('msfsstate').textContent = !VIEW.on ? 'off' : s.state === 'running' || s.state === 'looking' ? 'connected' : 'waiting for MSFS'; $('msfsgo').textContent = VIEW.on ? 'Stop showing aircraft in MSFS' : 'Show aircraft in MSFS'; if (!VIEW.on) { $('msfsnote').textContent = s.why || ''; return; }
  $('msfsnote').textContent = [s.state === 'running' ? `Connected. ${s.shown} of ${s.wanted} aircraft in the sim.` : s.state === 'looking' ? 'Connected.' : 'Waiting for MSFS 2024.', s.why, s.state === 'running' ? `${s.models} FSLTL models found${s.rules ? ', with FSLTL\'s own rules' : ''}. ${s.tugs ? 'Tugs on.' : 'No pushback tug was found in the sim.'}` : '', VIEW.file ? `Parking places from ${VIEW.file} (${VIEW.stands.length}).` : 'No GSX profile for this airport was found: aircraft park where Wigwag has the gates.', s.missing && s.missing.length ? `No model for: ${s.missing.join(', ')}.` : '', APT === 'KJFK' ? 'For the iniBuilds scenery, tick the MSFS version under Simulation, Session, on both computers.' : ''].filter(Boolean).join(' ');
}
if (NATIVE && NATIVE.msfs) {
  $('msfsbox').style.display = ''; NATIVE.msfs.onStatus(s => { VIEW.st = s; viewShow(); });
  $('msfsgo').onclick = async () => { if (VIEW.on) { VIEW.on = false; if (MP.client) MP.tell({ k: 'view', on: false }); VIEW.st = await NATIVE.msfs.stop(); viewShow(); return; } const P = await NATIVE.msfs.profile(ICAO); VIEW.stands = P.stands || []; VIEW.file = P.file || ''; VIEW.snap.clear(); VIEW.on = true; if (MP.client) MP.tell({ k: 'view', on: true }); VIEW.st = await NATIVE.msfs.start(kept('wigwag.fsltl')); viewShow(); };
  $('msfsauto').checked = kept('wigwag.msfsAuto') === '1'; $('msfsauto').onchange = e => { keep('wigwag.msfsAuto', e.target.checked ? '1' : '0'); if (CHOICES) CHOICES.save({ fsltl: e.target.checked }); if (e.target.checked && !VIEW.on) $('msfsgo').click(); };
  const dirSay = () => { const d = kept('wigwag.fsltl'); $('msfsdirv').textContent = d || 'Only needed if Wigwag does not find it by itself.'; }; dirSay();
  $('msfsdir').onclick = async () => { const d = await NATIVE.msfs.folder(); if (!d) return; keep('wigwag.fsltl', d); if (CHOICES) CHOICES.save({ folder: d }); dirSay(); if (VIEW.on) { await NATIVE.msfs.stop(); VIEW.st = await NATIVE.msfs.start(d); viewShow(); } };
  if ($('msfsauto').checked) $('msfsgo').click();
  setInterval(viewFeed, 200);
}
// ---- new versions: a notice in the corner when there is one, and the same under About
if (NATIVE && NATIVE.update) {
  const U = NATIVE.update; let hush = false, asked = false; $('updbox').hidden = false; $('updauto').checked = kept('wigwag.updates') !== '0';
  const show = s => {
    const f = s.found, busy = s.state === 'installing' || s.state === 'restarting', byHand = !!f && (!s.canInstall || s.why === 'byhand' || s.why === 'installer'), go = byHand ? 'Open the download page' : 'Update and restart';
    const why = s.why === 'installer' ? 'This one comes with a new app shell: download Wigwag-Setup.exe from the page and run it.' : s.why === 'byhand' ? '' : s.why, doing = s.state === 'restarting' ? 'Restarting.' : `Downloading: ${s.progress}%`;
    $('updver').textContent = `Version ${s.version}.`; $('updsay').textContent = busy ? doing : f ? `Version ${f.version} is out. ${why}` : s.state === 'checking' ? 'Checking.' : s.state === 'latest' ? 'This is the newest.' : s.state === 'failed' && asked ? s.why + '.' : '';
    for (const b of [$('updgo'), $('updnow')]) { b.textContent = go; b.disabled = busy; } $('updgo').hidden = !f; $('updlook').hidden = !!f; $('updlook').disabled = s.state === 'checking'; $('updlater').disabled = busy;
    $('updtoast').hidden = !f || hush; if (f) { $('updhead').textContent = `Wigwag ${f.version} is available`; $('updmore').textContent = busy ? doing : why || (byHand ? `You have ${s.version}.` : `You have ${s.version}. Updating ends this session.`); }
  };
  const go = async () => { const s = await U.status(); if (s.found && (!s.canInstall || s.why === 'installer')) U.page(); else show(await U.install()); };
  U.onChange(show); $('updgo').onclick = $('updnow').onclick = go; $('updpage').onclick = () => U.page(); $('updlater').onclick = () => { hush = true; $('updtoast').hidden = true; };
  $('updlook').onclick = async () => { asked = true; show(await U.check()); }; $('updauto').onchange = e => keep('wigwag.updates', e.target.checked ? '1' : '0');
  U.status().then(s => { show(s); if ($('updauto').checked && s.state === 'idle') setTimeout(() => U.check(), 4000); });
}
// ---- the guest's side
function mpTake(m) {
  MP.applying = true;
  try {
    S.t = +m.t || 0; { const d = MP.now ? (+m.now || Date.now()) - simNow() : 0; if (Math.abs(d) > 90e3) vsShift(d); } MP.now = +m.now || Date.now(); MP.nowAt = performance.now(); const bar = S.paused !== !!m.paused || S.rate !== m.rate; S.paused = !!m.paused; S.rate = Math.max(1, Math.min(10, +m.rate || 1)); if (bar) syncBar();
    if (String(m.arr) !== String(S.cfg.arr) || String(m.dep) !== String(S.cfg.dep)) setRunways(m.arr || [], m.dep || []);
    S.wx = { raw: mpStr(String((m.wx || {}).raw || '')), atis: mpStr(String((m.wx || {}).atis || '')), own: false, all: (m.wx || {}).all || null }; for (const r of RWY) r.closed = (m.closed || []).includes(r.name); S.coasted = Array.isArray(m.coast) ? m.coast.map(c => { const o = {}; for (const k in c) if (KEY_OK.test(k)) o[k] = mpStr(c[k]); return o; }) : [];
    const have = new Map(m.full ? [] : S.targets.map(t => [t.tid, t]));
    for (const c of m.d || []) { let t = have.get(c.id); if (!t) { t = { tid: c.id, hist: [], disp: null, pos: [0, 0], path: null, pi: 0, ldr: null, susp: null, stopReason: '', crossCleared: new Set(), role: 'veh', phase: 'veh', cs: '', type: '', sp1: '', sp2: '' }; have.set(c.id, t); }
      for (const k in c) { if (!KEY_OK.test(k) || k === 'id' || ['x', 'p', 'g', 'gd', 'tw', 'xc', 'vs', 'hist', 'pos', 'path', 'disp', 'crossCleared', 'gate', 'gateDest', 'tow', 'constructor'].includes(k)) continue; if (c[k] === null) delete t[k]; else if (typeof c[k] !== 'object') t[k] = mpStr(c[k]); }
      const xy = v => { const a = String(v).split(',').map(Number); return a.length === 2 && a.every(isFinite) ? a : null; };
      if ('p' in c) t.pos = xy(c.p) || t.pos; if ('x' in c) t.nextDisp = xy(c.x); if ('g' in c) t.gate = GATE[c.g] || null; if ('gd' in c) t.gateDest = GATE[c.gd] || null; if ('tw' in c) t.tow = c.tw ? {} : null; if ('xc' in c) t.crossCleared = new Set(String(c.xc).split('|').filter(Boolean)); if ('vs' in c) { try { t.vstrip = JSON.parse(c.vs); } catch (e) { } } }
    const on = new Set(m.ids || []); S.targets = [...have.values()].filter(t => on.has(t.tid));
    for (const t of S.targets) { if (t.disp) { t.hist.push(t.disp); if (t.hist.length > 7) t.hist.shift(); } t.disp = t.nextDisp || null; }
    safetyLogic();
    const take = r => ({ t: +r.t || 0, from: mpStr(String(r.from || '')), text: String(r.text || '').slice(0, 400), pos: r.pos, n: r.n, k: r.k, want: r.want, ph: r.ph, still: r.still, reply: r.reply, got: performance.now() });
    if (m.old) { S.radio = m.old.map(take); renderRadio(); } for (const r of m.r || []) MP.inq.push(take(r)); mpHear();
  } finally { MP.applying = false; }
}
function mpHear() {      // calls wait for a gap here as they do for the host; an answer to you comes first
  for (;;) { let i = MP.inq.findIndex(r => r.reply || !works(r.pos)); if (i < 0) i = MP.inq.length && !freqBusy() ? 0 : -1; if (i < 0) return; const r = MP.inq.splice(i, 1)[0]; if (!r.reply && performance.now() - r.got > 60e3) continue;
    if (r.reply) { dropCalls(r.from); for (let k = MP.inq.length - 1; k >= 0; k--) if (MP.inq[k].from === r.from && !MP.inq[k].reply && MP.inq[k].n < r.n) MP.inq.splice(k, 1); if (!saysNo(r.text)) for (const o of S.radio) if (o.from === r.from && o.want && o.want !== 'LAND') o.done = true; }
    else if (r.want) for (const o of S.radio) if (o.from === r.from && o.want === r.want) o.done = true;
    S.radio.push(r); if (S.radio.length > 150) S.radio.shift(); renderRadio(); if (works(r.pos)) speak(r.from, r.text, !!r.reply); }
}
function mpFromHost(m) {
  if (m.k === 'welcome') { MP.id = String(m.id); MP.on = MP.client = true; flwReset(); IDS.msgs = []; IDS.rel = []; IDS.em = null; IDS.text = {}; IDS.was = null; S.targets = []; S.alerts = []; S.radio.length = 0; WAITING.length = VOICE.q.length = MP.inq.length = 0; vsReset(); syncBar(); if (VIEW.on) MP.tell({ k: 'view', on: true }); }
  else if (!MP.client) return;
  else if (m.k === 'v') { VIEW.t = +m.t || 0; VIEW.last = new Map((m.q || []).filter(r => Array.isArray(r) && r.length === 6 && r.slice(1).every(x => typeof x === 'number' && isFinite(x))).map(r => [r[0], r])); }
  else if (m.k === 'ids') idsTake(m);
  else if (m.k === 's') mpTake(m);
  else if (m.k === 'who') { MP.who = (m.who || []).map(w => ({ id: String(w.id), name: mpStr(String(w.name)).slice(0, 12), pos: (w.pos || []).map(String) })); MP.mine = new Set((MP.who.find(w => w.id === MP.id) || { pos: [] }).pos); mpShow(); renderRadio(); }
  else if (m.k === 'fb') { feedback[0] = mpStr(String(m.text || '')).slice(0, 80); if (m.cmd) { STT.lastCmd = mpStr(String(m.cmd)).slice(0, 200); showStt(); } }
  else if (m.k === 'over') { mpEnd(); $('mpmsg').textContent = String(m.why || ''); sysNote('Signed off: ' + mpStr(String(m.why || 'the session is over')) + ' This scope is on its own again.'); }
}
function mpEnd() { MP.on = MP.client = false; flwReset(); IDS.msgs = []; IDS.rel = []; IDS.em = null; IDS.text = null; IDS.was = null; IDS.tab === 'emrg' && emShow(); MP.id = 'host'; MP.who = []; MP.own = {}; MP.mine = new Set(POS.map(p => p.id)); S.targets = []; S.paused = false; MP.inq.length = 0; newStandalone(1); mpShow(); }
function mpLeave() { if (!MP.client) return; NATIVE.mp.leave(); MP.client = false; mpEnd(); $('mpmsg').textContent = 'Signed off.'; }
function mpStop() { if (!MP.on || MP.client) return; NATIVE.mp.stop(); MP.on = false; MP.guests.clear(); MP.own = {}; MP.who = []; MP.mine = new Set(POS.map(p => p.id)); mpShow(); renderRadio(); }
function mpShow() {
  showPositions(); const f = $('mpwho'); if (!f) return; const tl = $('tmp'); if (tl) tl.textContent = !MP.on ? '' : MP.client ? 'You: ' + ([...MP.mine].map(p => POS.find(x => x.id === p).name).join(', ') || 'observing') : `Hosting, ${MP.guests.size} signed on`;
  f.textContent = MP.on ? MP.who.map(w => `${w.id === MP.id ? 'You' : w.name}: ${w.pos.map(p => (POS.find(x => x.id === p) || { name: p }).name).join(', ') || 'observing'}`).join('. ') + '.' : '';
  $('mpstate').textContent = !MP.on ? 'working alone' : MP.client ? 'signed on' : `hosting, ${MP.guests.size} signed on`; $('mphostrow').style.display = MP.client ? 'none' : ''; $('mpjoinrow').style.display = MP.on && !MP.client ? 'none' : ''; $('mphost').textContent = MP.on && !MP.client ? 'End the session' : 'Host this session'; $('mpjoin').textContent = MP.client ? 'Sign off' : 'Join';
  if (MP.client) for (const c of document.querySelectorAll('[data-mpp]')) c.checked = MP.mine.has(c.value);
}
if (NATIVE && NATIVE.mp) {
  $('mpbox').style.display = ''; $('mppos').innerHTML = POS.map((p, i) => `<label style="flex-direction:row;align-items:center"><input type="checkbox" data-mpp value="${esc(p.id)}"${!p.runways ? ' checked' : ''}> ${esc(p.name)}${p.runways ? ' ' + esc(p.runways.join(', ')) : ''}</label>`).join('');
  const sv = (() => { try { return JSON.parse(localStorage.getItem('wigwag.mp') || '{}'); } catch (e) { return {}; } })(), keep = () => { try { localStorage.setItem('wigwag.mp', JSON.stringify({ name: $('mpname').value, addr: $('mpaddr').value, port: $('mpport').value })); } catch (e) { } };
  if (sv.name) $('mpname').value = sv.name; if (sv.addr) $('mpaddr').value = sv.addr; if (sv.port) $('mpport').value = sv.port;
  const want = () => [...document.querySelectorAll('[data-mpp]')].filter(c => c.checked).map(c => c.value);
  NATIVE.mp.onIn(m => { try { if (MP.on && !MP.client) mpFromGuest(m); else mpFromHost(m); } catch (e) { console.error(e); } });
  $('mphost').onclick = async () => { keep(); if (MP.on) { mpStop(); $('mpmsg').textContent = 'The session is over.'; return; } MP.name = $('mpname').value.trim().slice(0, 12); $('mphost').disabled = true; const r = await NATIVE.mp.host({ port: +$('mpport').value }); $('mphost').disabled = false; if (r.error) { $('mpmsg').textContent = r.error; return; }
    MP.on = true; MP.client = false; MP.id = 'host'; MP.own = {}; MP.sent = MP.n; MP.last.clear(); const a = r.addresses; $('mpmsg').textContent = `Hosting. Join code ${r.code}, port ${r.port}. Address: ${a.map(x => x.address + (x.tailscale ? ' (Tailscale)' : '')).join(' or ') || 'none found, check the network'}.`; mpWho(); };
  $('mpjoin').onclick = async () => { keep(); if (MP.client) { mpLeave(); return; } if (LINK.on) { $('mpmsg').textContent = 'Disconnect from vice first: the host has the link.'; return; } $('mpmsg').textContent = 'Signing on…'; $('mpjoin').disabled = true; const r = await NATIVE.mp.join({ host: $('mpaddr').value, port: +$('mpport').value, code: $('mpcode').value.trim(), name: $('mpname').value, pos: want(), airport: APT }); $('mpjoin').disabled = false; $('mpmsg').textContent = r.error || 'Signed on.'; if (!r.error && document.activeElement) document.activeElement.blur(); };
  $('mppos').onchange = () => { if (MP.client) MP.tell({ k: 'pos', pos: want() }); };
  setInterval(() => { if (MP.on && !MP.client && MP.guests.size && (S.paused || performance.now() - (MP.at || 0) > 900)) mpShare(); if (MP.client) mpHear(); }, 300);
}
// ---------------------------------------------------------------- the tower cab
// A room to stand in (src/cab.js), in a window of its own. The displays in it are this page's own: a picture of each is painted on its monitor, and the one
// leaned in to is the real thing, moved there while it is used. Outside is a simple drawing of this airport, or MSFS with its camera at the tower.
const CAB = { win: null, api: null, dark: false, in: null, sim: '' }, cabOpt = OPT.cab || (OPT.cab = {}), CAB_VIEW = ['range', 'rot', 'center', 'wins', 'act', 'prevPos', 'coastPos', 'alertPos', 'dcbPos'];
const TWR_XY = AP.tower || (INFO.tower ? lonLatFt(INFO.tower[0], INFO.tower[1]) : null), cabMsfs = !!(NATIVE && NATIVE.cab && NATIVE.msfs);
const cabCopy = o => JSON.parse(JSON.stringify(o)), cabKeep = (o => () => { clearTimeout(o.t); o.t = setTimeout(saveOpt, 400); })({});
const cabView = s => { const v = Object.assign(cabCopy(Object.fromEntries(CAB_VIEW.map(k => [k, P[k]]))), { wins: [], act: null }, s && s.view ? cabCopy(s.view) : {}); v.night = s && s.view && s.view.night !== undefined ? s.view.night : CAB.dark; return v; };
function cabScope(c, s) {      // this display with that monitor's own range, position and windows
  const was = { ctx, W, H, DPR, P, coastBox, coastHits, b: btns.slice(), VW }; try { ctx = c.getContext('2d'); W = c.width; H = c.height; DPR = 1; P = Object.assign({}, P, cabView(s)); draw(); } finally { ({ ctx, W, H, DPR, P, coastBox, coastHits, VW } = was); btns.length = 0; btns.push(...was.b); }
}
function cabRadar(c, s) { const was = [RDR.range, RDR.cx, RDR.cy, RDR_UI.back]; if (!$('rdr').classList.contains('show')) { const now = LINK.on ? performance.now() / 1000 : S.t; if (Math.abs(now - RDR_UI.last) >= 1) { RDR_UI.last = now; rdrScan(); } } try { if (s.view) [RDR.range, RDR.cx, RDR.cy] = s.view; rdrDraw(c); } finally { [RDR.range, RDR.cx, RDR.cy, RDR_UI.back] = was; } }
// Messages and the information display are ordinary page content: a picture is made of them now and then for the monitors
let cabCss = null; const cabBusy = new Set();
function cabSnap(kind, c, done) {
  if (cabBusy.has(kind)) return; const id = kind === 'ids' ? 'tdw' : 'msgs', el = $(id); if (kind === 'ids' && !el.classList.contains('show')) tdwShow(); const k = kind === 'ids' ? 0.78 : 0.62, w = Math.round(c.width * k), h = Math.round(c.height * k);
  const n = el.cloneNode(true); n.classList.add('show', 'popped'); n.removeAttribute('style'); for (const x of n.querySelectorAll('[id]')) if (x.id === 'radio') { x.removeAttribute('style'); while (x.children.length > 16) x.firstElementChild.remove(); }
  if (cabCss === null) cabCss = [...document.querySelectorAll('style')].map(x => x.textContent).join('\n').replace(/@font-face\s*{[^}]*}/g, ''); const box = document.createElement('div'), st = document.createElement('style'); st.textContent = cabCss + `#cabshot{position:relative;width:${w}px;height:${h}px;overflow:hidden;background:#0f1012;color:#e6e6e6;font:14px/1.45 "DejaVu Sans Mono",Menlo,Consolas,monospace}#cabshot .win.popped{position:absolute}#cabshot #radio{display:flex;flex-direction:column;justify-content:flex-end;overflow:hidden}#cabshot #radio>*{flex:none}`; box.id = 'cabshot'; box.append(st, n);
  const sig = n.outerHTML; if (c._sig === sig) return; const im = new Image(); cabBusy.add(kind); im.onload = () => { cabBusy.delete(kind); try { const g = c.getContext('2d'); g.drawImage(im, 0, 0, c.width, c.height); c._sig = sig; done(); } catch (e) { } }; im.onerror = () => cabBusy.delete(kind);
  im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${c.width}" height="${c.height}" viewBox="0 0 ${w} ${h}"><foreignObject width="${w}" height="${h}">${new XMLSerializer().serializeToString(box)}</foreignObject></svg>`);
}
const CAB_WIN = { ids: 'tdw', msgs: 'msgs', tdw: 'rdr', strips: 'strips' };
function cabEnter(kind, box, s) {
  const d = box.ownerDocument; if (kind === 'asdex') { const home = cv.parentNode, next = cv.nextSibling, mine = Object.fromEntries([...CAB_VIEW, 'night'].map(k => [k, P[k]])); Object.assign(P, cabView(s)); CAB.in = { kind, home, next, mine, night: P.night }; box.appendChild(d.adoptNode(cv)); resize(); drag = null; mouse = null; return; }
  const id = CAB_WIN[kind], el = $(id), st = OPT.win[id] || (OPT.win[id] = {}); if (POP.has(id)) popIn(id); CAB.in = { kind, id, st: { open: !!st.open, pop: !!st.pop }, r: kind === 'tdw' ? [RDR.range, RDR.cx, RDR.cy] : null }; st.open = true; st.pop = false; box.appendChild(d.adoptNode(el)); el.classList.add('popped', 'show');
  if (kind === 'tdw') { if (s && s.view) [RDR.range, RDR.cx, RDR.cy] = s.view; rdrOpen(); setTimeout(rdrDraw, 60); } if (kind === 'ids') tdwShow(); if (kind === 'strips') { vsScan(); renderStrips(true); } if (kind === 'msgs') setTimeout(() => { radioEl.scrollTop = radioEl.scrollHeight; }, 30);
}
function cabLeave(kind, s) {
  const I = CAB.in; if (!I) return; CAB.in = null;
  if (kind === 'asdex') { if (s) { s.view = cabCopy(Object.fromEntries(CAB_VIEW.map(k => [k, P[k]]))); if (P.night !== I.night) s.view.night = P.night; } Object.assign(P, I.mine); pending = null; drag = null; I.home.insertBefore(document.adoptNode(cv), I.next && I.next.parentNode === I.home ? I.next : null); resize(); return; }
  const el = $(I.id), st = OPT.win[I.id]; if (kind === 'tdw') { if (s) s.view = [RDR.range, RDR.cx, RDR.cy]; [RDR.range, RDR.cx, RDR.cy] = I.r; } document.body.appendChild(document.adoptNode(el)); el.classList.remove('popped'); st.open = I.st.open; st.pop = I.st.pop; placeWins(); saveOpt(); if (kind === 'tdw') setTimeout(rdrDraw, 60); if (st.open && st.pop) popOut(I.id);
}
// what there is to see from the windows, in feet: made once
// What a building is, from what stands at it: that decides its walls and how high it is
function bldKind(b, i) {
  const at = g => { const n = G.nodes[g.node]; let m = 1e9; for (let k = 0; k < b.length; k++) m = Math.min(m, segGap(b[k], b[(k + 1) % b.length], n, n)); return m; }; let area = 0; for (let k = 0; k < b.length; k++) { const p = b[k], q = b[(k + 1) % b.length]; area += p[0] * q[1] - q[0] * p[1]; } area = Math.abs(area) / 2;
  const n = { hangar: 0, cargo: 0, terminal: 0 }, v = (i * 7) % 5; for (const g of AP.gates || []) { if (!G.nodes[g.node] || g.remote) continue; const d = at(g); if (d < 480) n[g.hangar ? 'hangar' : g.cargo ? 'cargo' : 'terminal'] += (d < 300 ? 3 : 1) * (g.hangar && d < 220 ? 4 : 1); }
  const k = Object.keys(n).sort((x, y) => n[y] - n[x])[0], h = { hangar: 22 + v, cargo: 11 + v * 0.5, terminal: 16 + v * 0.8 };
  return n[k] ? [b, h[k], k] : area > 90000 ? [b, 14 + v, V.dist(b[0], AP.cta) < 3800 ? 'garage' : 'cargo'] : [b, 9 + v, 'office'];
}
// The floodlight masts: at the head of the stands between one aircraft and the next, looking back over them; at open stands by their edge. [x, y, way it looks, m high, m long, m wide]
function apronMasts() {
  const L = [], ok = p => !RWY.some(r => inPoly(p, r.poly)) && !L.some(q => V.dist(q, p) < 165); for (const g of AP.gates || []) { const n = G.nodes[g.node]; if (!n || g.hdg === undefined) continue; const f = dirOf(g.hdg), s = [f[1], -f[0]], w = Math.min(130, (g.max || 120) / 2 + 12), reach = g.remote || g.cargo ? 120 : 95;
    for (const o of [1, -1]) { const p = [n[0] + f[0] * reach + s[0] * o * w, n[1] + f[1] * reach + s[1] * o * w]; if (ok(p)) L.push([...p, (g.hdg + 180) % 360, g.cargo || g.remote ? 28 : 24, 135, 125]); } } return L;
}
function cabField() {
  const c = INFO.surroundings || {}, N = G.nodes, near = 42, E = { field: c.field, water: c.water || [], pavement: (AP.pavement || []).map(a => (Array.isArray(a[0][0]) ? a : [a])), aprons: AP.aprons, runways: RWY.map(r => r.poly), marks: [], lines: [], buildings: AP.buildings.map((b, i) => bldKind(Array.isArray(b[0][0]) ? b[0] : b, i)), masts: apronMasts(), lights: { edge: [], center: [], blue: [], green: [], red: [], flood: [], city: [], win: [] } }, L = E.lights;
  if (!E.field) { const q = AP.pavement.concat(AP.aprons).flat(2), xs = [], ys = []; for (const p of AP.buildings.flat()) { xs.push(p[0]); ys.push(p[1]); } for (const r of RWY) for (const p of r.poly) { xs.push(p[0]); ys.push(p[1]); } const m = 1500, x0 = Math.min(...xs) - m, x1 = Math.max(...xs) + m, y0 = Math.min(...ys) - m, y1 = Math.max(...ys) + m; E.field = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; }
  const rect = (a, d, l, w) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [a[0] + d[0] * i * l / 2 - d[1] * j * w / 2, a[1] + d[1] * i * l / 2 + d[0] * j * w / 2]);
  for (const r of RWY) { const [a, b] = r.ends, len = V.dist(a, b), d = V.norm(V.sub(b, a)), at = (q, o = 0) => [a[0] + d[0] * q - d[1] * o, a[1] + d[1] * q + d[0] * o], w = r.width; for (let q = 700; q < len - 600; q += 200) E.marks.push(rect(at(q), d, 120, 4)); for (const o of [-1, 1]) E.marks.push(rect(at(len / 2, o * (w / 2 - 6)), d, len - 100, 3)); for (const end of [80, len - 80]) for (let j = -5; j <= 5; j++) if (j) E.marks.push(rect(at(end, j * w / 13), d, 130, 6)); for (const q of [1080, len - 1080]) for (const o of [-1, 1]) E.marks.push(rect(at(q, o * w * 0.24), d, 150, 24));
    for (let q = 0; q <= len; q += 200) L.edge.push(at(q, w / 2), at(q, -w / 2)); for (let q = 0; q <= len; q += 50) L.center.push(at(q)); for (const q of [0, len]) for (let j = -6; j <= 6; j++) L.red.push(at(q, j * w / 12)); }
  const cell = new Map(), key = p => Math.round(p[0] / 60) + ',' + Math.round(p[1] / 60), side = []; for (const e of AP.graph.edges) { if (!e[2] || e[2].startsWith('RWY') || e[3] !== 'twy') continue; let acc = 0, n = 0; for (let i = 0; i + 1 < e[4].length; i++) { const a = e[4][i], b = e[4][i + 1], len = V.dist(a, b); if (len < 1) continue; const d = V.norm(V.sub(b, a)); if (len > 3) E.lines.push(rect(V.mid ? V.mid(a, b) : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d, len + 1, 1.6)); let q = -acc; for (; q < len; q += 65) { if (q < 0) continue; const c2 = [a[0] + d[0] * q, a[1] + d[1] * q]; L.green.push(c2); (cell.get(key(c2)) || cell.set(key(c2), []).get(key(c2))).push(c2); if (n++ % 3 === 0) for (const s of [-1, 1]) side.push([c2[0] - d[1] * s * near, c2[1] + d[0] * s * near]); } acc = len - (q - 65); } }
  for (const p of side) { let ok = true; const cx = Math.round(p[0] / 60), cy = Math.round(p[1] / 60); for (let i = -1; i <= 1 && ok; i++) for (let j = -1; j <= 1 && ok; j++) for (const o of cell.get((cx + i) + ',' + (cy + j)) || []) if (V.dist(o, p) < near - 8) { ok = false; break; } if (ok) L.blue.push(p); }
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; AP.gates.forEach((g, i) => { if (i % 2 === 0 && N[g.node]) L.flood.push([...N[g.node], 22]); }); for (const [b] of E.buildings) b.forEach((a, i) => { const q = b[(i + 1) % b.length], len = V.dist(a, q); for (let k = 0; k < Math.floor(len / 22); k++) if (rnd() < 0.55) { const t = (k + 0.5) * 22 / len; L.win.push([a[0] + (q[0] - a[0]) * t, a[1] + (q[1] - a[1]) * t, rnd() < 0.5 ? 4 : 8]); } });
  const [t0, t1] = (c.city || [0, 360]); for (let i = 0; i < 2600; i++) { const a = (t0 + rnd() * (t1 - t0)) * Math.PI / 180, r = 38000 + rnd() * 57000; L.city.push([TWR_XY[0] + r * Math.sin(a), TWR_XY[1] + r * Math.cos(a), 2 + rnd() * 14]); } return E;
}
const cabPlanes = () => { const L = []; for (const t of S.targets) { if (t.phase === 'gone' || t.phase === 'coast' || !t.pos) continue; const sh = shown(t), veh = t.role === 'veh', alt = t.alt || 0, dl = PARTNER[liveryOf(t)]; L.push({ id: t.tid, veh, type: t.arff ? 'FIRE' : t.medic ? 'AMB' : t.type || '', al: veh ? '' : dl || t.al || String(t.cs || '').slice(0, 3), al2: String(t.cs || '').slice(0, 3), x: sh.pos[0], y: sh.pos[1], hdg: sh.hdg || 0, alt, ph: t.phase, gs: t.gs || 0, L: t.arff ? 12 : t.medic ? 6.8 : veh ? 5.5 : hlOf(t) * 2 * 0.3048, W: t.arff ? 3 : veh ? 2.3 : spanOf(t) * 0.3048 }); } return L; };
function cabOpen(mode) {
  if (!TWR_XY || !window.WigwagCab) return; if (CAB.win) { cabClose(); } const ms = mode === 'msfs' && cabMsfs; let win = null, frame = null;
  if (NATIVE) { try { win = window.open('about:blank', ms ? 'wigwag-cabsim' : 'wigwag-cab', 'popup,width=1500,height=900'); if (!win || !win.document || !win.document.body) win = null; } catch (e) { win = null; } }
  if (!win) { frame = document.createElement('iframe'); frame.id = 'cabframe'; frame.title = 'Tower cab'; frame.allow = 'fullscreen'; frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:9000;background:#000'; document.body.appendChild(frame); win = frame.contentWindow; }
  const d = win.document; d.title = 'Wigwag: tower cab'; d.documentElement.lang = 'en'; for (const x of document.querySelectorAll('style')) d.head.appendChild(d.importNode(x, true)); CAB.win = win; CAB.frame = frame; CAB.mode = ms ? 'msfs' : 'own'; cabOpt.mode = CAB.mode; POP.set('~cab', { win, el: null });
  try { CAB.api = window.WigwagCab.openCab(win, { tower: TWR_XY, ll: [INFO.tower[1], INFO.tower[0]], saved: cabOpt, save: cabKeep, mode: CAB.mode, canMsfs: cabMsfs, test: !!window.__cabTest, facing: (INFO.surroundings || {}).facing, now: () => +simNow(), strips: vsPaper, aircraft: cabPlanes, field: cabField,
    wind: () => { const w = /\b(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT\b/.exec(S.wx.raw || ''); return !w ? '- - -' : !+w[2] ? 'CALM' : w[1] + '/' + w[2] + (w[3] ? 'G' + w[3] : ''); }, altimeter: () => wxNow().alt || '- - -', clock: () => { const d = simNow(), z = n => String(n).padStart(2, '0'); return `${z(d.getUTCHours())}:${z(d.getUTCMinutes())}:${z(d.getUTCSeconds())}`; },
    drawScope: cabScope, drawRadar: cabRadar, snap: cabSnap, enter: cabEnter, leave: cabLeave, busy: k => (k === 'asdex' ? !!(pending || edit || flow || active || preview) : k === 'strips' ? !!(VS.edit || VS.menu || VS.drag) : false), night: v => { CAB.dark = v; },
    camera: v => { const la = INFO.tower[1] + v.north / 111111, lo = INFO.tower[0] + v.east / (111320 * Math.cos(INFO.tower[1] * Math.PI / 180)); NATIVE.cab.camera({ lat: la, lon: lo, alt: (v.up + FIELD_ELEV * 0.3048) * (v.ft ? 1 / 0.3048 : 1), pitch: v.pitch, hdg: v.hdg, fov: v.fov }); },
    setMode: m => setTimeout(() => cabOpen(m), 50), toSim: () => NATIVE.cab.hide(), quit: () => setTimeout(cabClose, 20) }); } catch (e) { console.error(e); cabClose(); sysNote('The tower cab could not be drawn on this computer: ' + e.message); return; }
  for (const [w, type, fn, o] of HUB) (w ? win : d).addEventListener(type, fn, o); if (!frame) { win.addEventListener('pagehide', () => { if (CAB.win === win) cabClose(); }); CAB.timer = setInterval(() => { if (CAB.win === win && win.closed) cabClose(); }, 700); }
  if (ms) { if (!VIEW.on) $('msfsgo').click(); NATIVE.cab.start(); } cabBar(); saveOpt();
  CAB.err = ''; win.addEventListener('error', e => { CAB.err = String(e.message || '').slice(0, 160); }); window.addEventListener('error', e => { if (CAB.win) CAB.err = String(e.message || '').slice(0, 160); });
}
function cabClose() {
  const w = CAB.win; if (!w) return; const api = CAB.api; CAB.win = CAB.api = null; clearInterval(CAB.timer); try { if (api) api.close(); } catch (e) { console.error(e); } if (CAB.in) cabLeave(CAB.in.kind, null); POP.delete('~cab'); if (CAB.mode === 'msfs') NATIVE.cab.stop(); if (CAB.frame) CAB.frame.remove(); else try { w.close(); } catch (e) { } CAB.frame = null; cabBar(); saveOpt();
}
const cabBar = () => { const b = document.querySelector('#top [data-a="cab"]'); if (b) b.classList.toggle('on', !!CAB.win); };
function cabToggle() { if (CAB.win) { if (CAB.frame) cabClose(); else if (CAB.mode === 'msfs') NATIVE.cab.show(); else CAB.win.focus(); } else cabOpen(cabMsfs ? cabOpt.mode : 'own'); }
{ const b = document.querySelector('#top [data-a="cab"]'); if (b && (!TWR_XY || !window.WigwagCab)) b.style.display = 'none'; }
if (NATIVE && NATIVE.cab) NATIVE.cab.onDo(m => {      // the toolbar panel in MSFS, and what the sim says about its camera
  if (m.k === 'sim') { CAB.sim = m.text; if (CAB.api) CAB.api.sim(m.text); return; }
  if (m.k === 'ptt') { if (m.v) micStart(); else if (STT.down) micStop(); return; }
  if (m.k === 'scr') { const s = scrGet(m.v); if (s) { s.want = performance.now(); if (!VIEW.on && NATIVE.msfs && performance.now() > 8000 && performance.now() - (CAB.autoAt || -1e9) > 20000) { CAB.autoAt = performance.now(); $('msfsgo').click(); } } return; }
  if (m.k === 'mouse') { scrMouse(m); return; }
  if (m.k === 'enter' && VIEW.st && VIEW.st.tower) return;      // already sitting in it
  if (m.k === 'enter') { if (CAB.win && CAB.mode === 'msfs') NATIVE.cab.show(); else cabOpen('msfs'); } if (m.k === 'leave') cabClose(); if (m.k === 'show') { VIEW.on || $('msfsgo').click(); }
  if (m.k === 'planes') $('msfsgo').click(); if (m.k === 'seat' && CAB.api) { NATIVE.cab.show(); CAB.api.seat(String(m.v)); } if (m.k === 'arrange' && CAB.api) { NATIVE.cab.show(); CAB.api.setArrange(true); }
});
if (NATIVE && NATIVE.cab) setInterval(() => { NATIVE.cab.ptt((VIEW.on || (CAB.win && CAB.mode === 'msfs')) && STT.ok ? STT.key : ''); NATIVE.cab.tell({ err: CAB.win ? CAB.err : '', airport: APT, name: AP.name || INFO.name, cab: CAB.win ? CAB.mode : '', planes: VIEW.on, view: VIEW.st ? { state: VIEW.st.state, why: VIEW.st.why, shown: VIEW.st.shown, wanted: VIEW.st.wanted } : null, wind: S.wx.raw ? wxNow().wind : '', alt: wxNow().alt, atis: S.wx.atis || '', paused: S.paused, joined: MP.client }); }, 1000);
window.__sim = { iRoute, finMake, turningIn, vappOf, flownBy, finAlt, parseTaxiTokens, forwardStart, edgeDirs, FIRE, RSC, fireSend, medSend, medWay, medTwys, waysFrom, onEdge, stageFor, rescueRows, unitDo, rescueStep, geoFt, flwStep, tdwShow, FLW, flwAdd, flwEnd, flwAuto, flwAt, flwSay, flwParse, relState, relWin, idsShow, idsPack, idsTake, newStandalone, discordCard, DISCORD_ID, wxPerf, windKt, rollOf, stopFt, BRK, EMK, EMG, emBegin, emStart, emRate, emFits, soulsSay, finalKt, taxiMax, giveCode, bcnFrom, BCN, CENTER_OF, simNow, STT, micStart, micStop, hearSamples, endsQuiet, soundAlike, soundsOf, callsignBySound, phrasesBySound, spokenCallsign, spokenTokens, CALLSIGN_SAY, vsHeld, cornerOf, swingOf, runwayNodes, SLIP, slipText, inspectBegin, depPlanFor, crewSay, freqHeard, callUp, CREW, FREQ, get TWR() { return TWR_XY; }, get FACE() { return (INFO.surroundings || {}).facing || 0; }, bldKind, IDS, idsDo, idsText, emKeep, idsMsg, relAdd, beginExit, exitWay, twyMeets, apPath, apAt, apOn, toGo, goAround, APCH, wxSeeing, pushClear, exitPathOf, pushPlan, polyNear, rampAltFor, rampBlocker, rampBusyFor, rampInbound, behindUs, waitsOnUs, polyOppose, pullBack, planRoute, dijkstra, nodeHasName, edgeOther, exitLine, speak, VOICE, SCR, scrMouse, scrGet, towerSpot, get P() { return P; }, CAB, cabOpen, cabClose, cabField, VIEW, viewLL, viewSnap, viewFeed, groupSaid, liveryOf, minKt, acTypeSay, typeShort, turnTaken, MP, posOf, mpState, mpTake, mpFromGuest, mpFromHost, RB_WAIT, onPavement, lineUp, termOf, baseTarget, giveWayMeet, giveWayStop, micStart, micStop, micList, micNote, WAITING, freqBusy, waitTurn, radio, pumpVoice, popOut, popIn, POP, showWin, goesAlong, taxiingOn, findRwy, setPath, radioWaits, preview: () => preview, renderRadio, scrOf: cs => toScr(S.targets.find(t => t.cs === cs).disp || S.targets.find(t => t.cs === cs).pos), airportRead, plainJson, AIRLINES, IDS, wxCat, relParse, relWin, relSay, relState, relAdd, wakeFor, sepShow, csShow, idsTick, idsShow, reliefItems, CWT, onTwy, whereSay, nextTurn, opsVia, standSaid, describedTraffic, AIRPORTS, INFO, TRAFFIC, PROC, openAirport, laneRoom, freeHard, hardFor, isHard, hardSay, apchSay, rollOf, weightOf, safetyLogic, askAgain, voiceFor, opsOnRoad, exitPathOf, rampBlocker, outRoute, onGate, planGate, termOf, AL_GATES, vsScan, VS, spoolSecs, gateFits, fitGates, freeGate, nextGate, spanOf, pushPlan, startupOf, towBegin, towStep, TOW, tugDrive, opsInTheWay, opsMove, spawnOps, OPS, entryOf, saidMeans, beginExit, pickExit, edgePts, exitWay, HOLD_LINE, standEnd, toScr, P, mainVW, laneRoom, gateRoom, barsLit, barsAhead, rwyInUse, holdBack, pathRemainingTo, goesFirst, waitsFor, describedTraffic, netAhead, hullAt, hullGap, onFreq, rampBusyFor, AIRLINES, makeTarget, sayText_: sayText, startupOf, halfLen, startupHdg, startupPlan, pushPlan, buildTaxi, parseTaxiDest, forwardStart, showWin, VD, vdLoad, vdSet, vdRefresh, vdSuits, vdFits, vdNow, vdClear, vdShow, vdPopup, vdAt, vdDays, metarMonth, flightsDecode, mpDecode, mVMC, mVis, mCeil, mWind, vdLabel, vdInstant, pickExit, runwayNodes,  OPS, NAV: PFIX, CLIMBS, DEP_FIX: PFIX, depPlanFor, turnaroundSec, spokenTraffic, trafficLooks, wxSeeing, closureSync, CLOSED_TWY, GATES, dijkstra, okEdge, nodeHasName, liveWx, LIVEWX, VS, vsScan, vsRender, vsPlace, vsFind, vsPaper, linkPrecip, RDR_WX, tdwDepAuto, depProc, setRunways, tdwShow, sunTimes, RDR, RDR_UI, rdrScan, rdrDraw, applyTargetAction, setPreview: v => (preview = v), STAND, standSelect, renderStrips, wxNow, fixCode, coastAdd, hear, hearDry, spokenTokens, STT, CWT, RWY_X, safetyLogic, S, get P() { return P; }, get ui() { return { menu, active, pending: pending && pending.k, preview, feedback: feedback[0] }; }, OPT, atc, LINK, lonLatFt, linkTraffic, linkStatus, sayText, VOICE, voiceFor, speakTest: speak, radioAudio, radioEffect, timeStretch, STRETCH, MODEL_SPEED, dijkstra, okEdge, twyCost, GATES, GATE_AT, rwyInUse, inPoly, sharedStretch, alongRoute, exitPathOf, polyOppose, polyNear, justPushed, comingOut, rampPathOf, RWY, GATE, step, radarSweep, RWY, G, AP, planRoute, nearestNode, RWYEND, TERMINAL, spawnArrival, spawnDeparture, safetyLogic, draw };
})();
