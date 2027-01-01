// The tower view: the aircraft of this simulation shown in Microsoft Flight Simulator 2024 on the same computer, through SimConnect (the node-simconnect
// library, LGPL). The page says a few times a second where every aircraft is; this places one in the sim for each, in the FSLTL models that are installed
// there, and moves it every frame between those positions, a little behind, so it glides. Nothing in the sim's own folders is changed: the model rules and the
// GSX profile are only read, on this computer.
const fs = require('fs'), path = require('path'), os = require('os');
const LAG = 700, FAMILY = ['B738 B739 B737 B38M B39M', 'B38M B39M B738 B739', 'A320 A20N A319 A321', 'A20N A320', 'A321 A21N A320', 'A21N A321 A20N A320', 'A319 A19N A318 A320', 'A332 A333 A339 A338', 'A333 A332 A339', 'A339 A338 A333 A332', 'A359 A35K', 'A35K A359', 'B77W B773 B772 B77L', 'B77L B77F B772 B77W', 'B772 B77L B77W', 'B788 B789 B78X', 'B789 B788 B78X', 'B78X B789', 'B744 B748 B74F', 'B748 B744 B74F', 'B763 B762 B764', 'B764 B763', 'B752 B753 B763', 'E75L E75S E175 E170 E190', 'E190 E195 E290 E75L', 'E145 E135 CRJ2', 'CRJ9 CRJ7 CRJX CRJ2', 'CRJ7 CRJ9 CRJ2', 'CRJ2 CRJ7 E145', 'BCS3 BCS1', 'BCS1 BCS3', 'A306 A30B A310', 'MD11 DC10', 'A388'].map(x => x.split(' '));
// a regional that flies for several has a model in each one's colours: the one it is flying for goes first. And airlines whose aircraft wear another's paint
const BRAND = { DAL: /DAL|Delta/i, AAL: /AAL|American/i, UAL: /UAL|United/i }, PAINT = { LPE: ['LAN', 'TAM'], ASA: ['HAL'] }, plain = n => /ZZZZ/i.test(n);
const family = t => (FAMILY.find(f => f[0] === t) || [t]).filter(x => x !== t);
const walk = (dir, re, depth, out = []) => { try { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) { if (depth > 0) walk(p, re, depth - 1, out); } else if (re.test(e.name)) out.push(p); } } catch (e) { } return out; };
// where MSFS 2024 keeps its add-ons on this computer (Steam, then the Microsoft Store)
function community() {
  const L = [], roam = process.env.APPDATA || '', loc = process.env.LOCALAPPDATA || '';
  for (const p of [process.env.WIGWAG_USERCFG, roam && path.join(roam, 'Microsoft Flight Simulator 2024', 'UserCfg.opt'), loc && path.join(loc, 'Packages', 'Microsoft.Limitless_8wekyb3d8bbwe', 'LocalCache', 'UserCfg.opt')].filter(Boolean)) {
    let t = ''; try { t = fs.readFileSync(p, 'utf8'); } catch (e) { continue; }
    const m = /^\s*InstalledPackagesPath\s+"([^"]+)"/m.exec(t); for (const d of [m && path.join(m[1], 'Community'), path.join(path.dirname(p), 'Packages', 'Community')]) if (d && fs.existsSync(d) && !L.includes(d)) L.push(d);
  }
  return L;
}
// the rules that come with FSLTL: which model for which airline and type
function readRules(text) {
  const out = []; for (const m of text.matchAll(/<ModelMatchRule\b([^>]*)>/g)) { const a = {}; for (const x of m[1].matchAll(/(\w+)\s*=\s*"([^"]*)"/g)) a[x[1]] = x[2]; if (a.TypeCode && a.ModelName) out.push({ al: (a.CallsignPrefix || '').toUpperCase(), type: a.TypeCode.toUpperCase(), names: a.ModelName.split('//').map(s => s.trim()).filter(Boolean) }); } return out;
}
// the parking places of a GSX profile for this scenery: name, latitude, longitude, heading
function readStands(text) {
  const out = []; let name = ''; for (const l of text.split(/\r?\n/)) { let m; if ((m = /^\[(.+)\]\s*$/.exec(l))) name = m[1]; else if ((m = /^\s*this_parking_pos\s*=\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(l))) out.push({ name, lat: +m[1], lon: +m[2], hdg: (+m[3] + 360) % 360 }); } return out;
}
const wrap = a => ((a + 540) % 360) - 180;
class Msfs {
  constructor(emit) { this.emit = emit; this.on = false; this.h = null; this.ac = new Map(); this.byReq = new Map(); this.bySend = new Map(); this.titles = []; this.rules = []; this.next = 100; this.state = 'off'; this.why = ''; }
  status() { const A = [...this.ac.values()]; return { on: this.on, tower: !!this.inTower, state: this.state, why: this.why, models: this.titles.length, tugs: (this.tugs || []).length, rules: this.rules.length, stands: this.stands ? this.stands.length : 0, wanted: A.length, shown: A.filter(a => a.obj).length, missing: [...new Set(A.filter(a => a.none).map(a => a.type || '?'))].slice(0, 12) }; }
  say(state, why) { this.state = state; this.why = why || ''; this.emit('msfs-status', this.status()); }
  // which parking places the scenery has, from the GSX profile on this computer
  profile(icao) {
    this.stands = []; this.standFile = ''; const dirs = [process.env.WIGWAG_GSX, process.env.APPDATA && path.join(process.env.APPDATA, 'Virtuali', 'GSX', 'MSFS'), process.env.APPDATA && path.join(process.env.APPDATA, 'Virtuali', 'GSX')].filter(Boolean), id = String(icao || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const files = [...new Set(dirs.flatMap(d => walk(d, /\.ini$/i, 1)))].filter(f => path.basename(f).toLowerCase().includes(id)); files.sort((a, b) => /inibuilds/i.test(b) - /inibuilds/i.test(a));
    for (const f of files) try { const L = readStands(fs.readFileSync(f, 'utf8')); if (L.length > this.stands.length) { this.stands = L; this.standFile = path.basename(f); } } catch (e) { }
    return { file: this.standFile, stands: this.stands };
  }
  async start(folder) {
    if (this.on) return this.status(); this.on = true; this.play = this.newest = undefined; this.say('connecting');
    this.rules = [...community(), ...(folder ? [folder] : [])].flatMap(d => { let L = []; try { L = fs.readdirSync(d).filter(n => /fsltl/i.test(n)).flatMap(n => walk(path.join(d, n), /\.vmr$/i, 1)); if (d === folder) L.push(...walk(d, /\.vmr$/i, 1)); } catch (e) { } return L.sort((a, b) => /fsltl_rules\.vmr$/i.test(b) - /fsltl_rules\.vmr$/i.test(a)).slice(0, 1); }).flatMap(f => { try { return readRules(fs.readFileSync(f, 'utf8')); } catch (e) { return []; } });
    this.connect(); return this.status();
  }
  async connect() {
    if (!this.on || this.h) return; let r; const S = this.S = require('node-simconnect'), t = process.env.WIGWAG_SIMCONNECT, opt = t ? { host: t.split(':')[0], port: +t.split(':')[1] } : undefined;
    try { r = await Promise.race([S.open('Wigwag tower view', S.Protocol.SunRise, opt), new Promise((a, b) => setTimeout(() => b(new Error('no answer')), 8000))]); } catch (e) { if (this.on) { this.say('waiting', 'MSFS 2024 is not running yet, or no flight is loaded.'); setTimeout(() => this.connect(), 10000); } return; }
    if (!this.on) { r.handle.close(); return; }
    this.cam = 0; const h = this.h = r.handle; this.sim = r.recvOpen.applicationName; const lost = why => { if (this.h !== h) return; this.h = null; clearInterval(this.timer); for (const a of this.ac.values()) this.fresh(a); if (this.on) { this.say('waiting', why); setTimeout(() => this.connect(), 10000); } };
    h.on('close', () => lost('The connection to MSFS was lost.')); h.on('quit', () => lost('MSFS was closed.')); h.on('error', () => lost('The connection to MSFS was lost.'));
    this.defs(h, S); this.titles = []; this.tugs = []; this.liv = new Map(); this.listDone = false;
    h.on('enumerateSimobjectAndLiveryList', d => { if (d.requestID === 2) { for (const x of d.simobjectLiveries || []) if (/push ?back|tow ?tug|\btug\b|_tug/i.test(x.aircraftTitle)) this.tugs.push([x.aircraftTitle, x.liveryName || '']); return; } for (const x of d.simobjectLiveries || []) if (/^FSLTL/i.test(x.aircraftTitle)) { this.titles.push(x.aircraftTitle); this.liv.set(x.aircraftTitle, x.liveryName || ''); } if (d.entryNumber + 1 >= d.outOf) this.listed(); });
    try { h.enumerateSimObjectsAndLiveries(2, S.SimObjectType.GROUND); h.enumerateSimObjectsAndLiveries(1, S.SimObjectType.AIRCRAFT); } catch (e) { }
    this.camHook(h); this.listT = setTimeout(() => this.listed(), 15000); this.say('looking', 'Reading which aircraft models are installed.');
  }
  listed() {
    if (this.listDone || !this.h) return; this.listDone = true; clearTimeout(this.listT); this.index = null; this.titles = [...new Set(this.titles)];
    if (!this.titles.length && !this.rules.length) this.say('running', 'No FSLTL models were found in MSFS. Install FSLTL Traffic Base Models for MSFS 2024 and restart it.'); else this.say('running');
    this.last = 0; this.timer = setInterval(() => { if (Date.now() - this.last > 45) this.frame(); }, 16);
  }
  defs(h, S) {
    const D = S.SimConnectDataType.FLOAT64, C = S.SimConnectConstants; for (const [v, u] of [['PLANE LATITUDE', 'degrees'], ['PLANE LONGITUDE', 'degrees'], ['PLANE ALTITUDE', 'feet'], ['PLANE PITCH DEGREES', 'degrees'], ['PLANE BANK DEGREES', 'degrees'], ['PLANE HEADING DEGREES TRUE', 'degrees']]) h.addToDataDefinition(1, v, u, D);
    for (const [v, u] of [['GROUND ALTITUDE', 'feet'], ['STATIC CG TO GROUND', 'feet'], ['STATIC PITCH', 'degrees']]) h.addToDataDefinition(2, v, u, D);
    for (const [v, u] of [['ZULU TIME', 'seconds'], ['ZULU DAY OF YEAR', 'number'], ['ZULU YEAR', 'number']]) h.addToDataDefinition(3, v, u, D); h.requestDataOnSimObject(60, 3, 0, S.SimConnectPeriod.SECOND);
    [['ZULU_HOURS_SET', 5], ['ZULU_MINUTES_SET', 6], ['ZULU_DAY_SET', 7], ['ZULU_YEAR_SET', 8]].forEach(([n, i]) => h.mapClientEventToSimEvent(i, n));
    [['FREEZE_LATITUDE_LONGITUDE_SET', 1], ['FREEZE_ALTITUDE_SET', 2], ['FREEZE_ATTITUDE_SET', 3], ['GEAR_SET', 4]].forEach(([n, i]) => h.mapClientEventToSimEvent(i, n));
    const LT = ['NAV_LIGHTS', 'BEACON_LIGHTS', 'TAXI_LIGHTS', 'STROBES', 'LANDING_LIGHTS', 'LOGO_LIGHTS', 'WING_LIGHTS']; LT.forEach((n, i) => { h.mapClientEventToSimEvent(20 + i, n + '_SET'); h.mapClientEventToSimEvent(27 + i, n + '_ON'); h.mapClientEventToSimEvent(41 + i, n + '_OFF'); }); h.mapClientEventToSimEvent(40, 'MASTER_BATTERY_ON');
    for (const v of ['NAV', 'BEACON', 'TAXI', 'STROBE', 'LANDING', 'LOGO', 'WING']) h.addToDataDefinition(4, 'LIGHT ' + v, 'bool', D);
    h.on('assignedObjectID', m => { const tg = this.byReq.get('t' + m.requestID); if (tg) { this.byReq.delete('t' + m.requestID); if (this.ac.get(tg.id) !== tg || !tg.tow) { h.aIRemoveObject(m.objectID, 9); return; } tg.tug = m.objectID; for (const e of [1, 2, 3]) h.transmitClientEvent(tg.tug, e, 1, 1, 0x10); return; } const a = this.byReq.get(m.requestID); this.byReq.delete(m.requestID); if (!a) return; if (this.ac.get(a.id) !== a || a.obj) { h.aIRemoveObject(m.objectID, 9); return; }
      a.obj = m.objectID; a.at = Date.now(); a.busy = 0; h.aIReleaseControl(a.obj, 8); for (const e of [1, 2, 3]) this.event(a, e, 1); a.gear = null; a.req = this.next++; this.byReq.set('d' + a.req, a); h.requestDataOnSimObject(a.req, 2, a.obj, S.SimConnectPeriod.SECOND); });
    h.addToDataDefinition(5, 'TITLE', null, S.SimConnectDataType.STRING256); for (const [v, u] of [['PLANE LATITUDE', 'degrees'], ['PLANE LONGITUDE', 'degrees'], ['PLANE ALTITUDE', 'feet'], ['GROUND ALTITUDE', 'feet'], ['PLANE HEADING DEGREES TRUE', 'degrees']]) h.addToDataDefinition(5, v, u, D); h.requestDataOnSimObject(61, 5, 0, S.SimConnectPeriod.SECOND);
    h.on('simObjectData', m => { if (m.requestID === 61) { this.towerAt(m.data); return; } if (m.requestID === 60) { this.clock(m.data.readFloat64(), m.data.readFloat64(), m.data.readFloat64()); return; } const a = this.byReq.get('d' + m.requestID); if (!a) return; a.gnd = m.data.readFloat64(); a.cg = m.data.readFloat64(); a.spitch = m.data.readFloat64(); });
    h.on('exception', e => { const a = this.bySend.get(e.sendId); if (!a) return; this.bySend.delete(e.sendId); if (a.obj) return; a.busy = 0; a.tryN++; });      // that model could not be made: the next best
    h.on('eventFrame', () => { this.last = Date.now(); if (this.listDone) this.frame(); }); h.subscribeToSystemEvent(50, 'Frame');
  }
  // the sim's clock follows Wigwag's: set when the two are more than a minute and a half apart
  clock(sec, day, year) {
    if (!this.time || !this.syncTime || Date.now() - (this.setAt || 0) < 30000) return; const want = new Date(this.time.ms + (Date.now() - this.time.at) * this.time.rate), y = want.getUTCFullYear(), d = Math.floor((Date.UTC(y, want.getUTCMonth(), want.getUTCDate()) - Date.UTC(y, 0, 1)) / 864e5) + 1;
    const have = Date.UTC(Math.round(year), 0, 1) + (Math.round(day) - 1) * 864e5 + sec * 1000; if (Math.abs(have - want) < 90000) return; this.setAt = Date.now();
    for (const [e, v] of [[8, y], [7, d], [5, want.getUTCHours()], [6, want.getUTCMinutes()]]) this.h.transmitClientEvent(0, e, v, 1, 0x10);
  }
  // The Kennedy Tower cockpit: when that is what is loaded in the sim, it is put at the top of the tower and held there
  towerAt(d) {
    const name = d.readString256(), v = [d.readFloat64(), d.readFloat64(), d.readFloat64(), d.readFloat64(), d.readFloat64()], was = this.inTower; this.inTower = /Wigwag Kennedy Tower/i.test(name); if (was !== this.inTower) { this.held = 0; this.emit('msfs-status', this.status()); }
    const T = this.tower; if (!this.inTower || !T) return; const now = Date.now(), S = this.S, h = this.h, alt = v[3] + T.floor * 3.28084, off = Math.hypot((v[0] - T.lat) * 111111, (v[1] - T.lon) * 111320 * Math.cos(T.lat * Math.PI / 180));
    if (now - (this.held || 0) > 10000) { this.held = now; for (const e of [1, 2, 3]) h.transmitClientEvent(0, e, 1, 1, 0x10); }
    if (off < 0.05 && Math.abs(v[2] - alt) < 0.15 && Math.abs(wrap(v[4] - T.hdg)) < 0.05) return; const b = new S.RawBuffer(48); for (const x of [T.lat, T.lon, alt, 0, 0, T.hdg]) b.writeFloat64(x); h.setDataOnSimObject(1, 0, { tagged: false, arrayCount: 1, buffer: b });
  }
  event(a, id, v) { this.h.transmitClientEvent(a.obj, id, v, 1, 0x10); }
  fresh(a) { a.lit = ''; a.tug = 0; a.tugAt = 0; a.obj = 0; a.busy = 0; a.gnd = undefined; if (a.req) this.byReq.delete('d' + a.req); a.req = 0; }
  // ---- models: the FSLTL rule for this airline and type, else the names of the models themselves, else the nearest type
  models(type, als) {
    const have = new Set(this.titles), ok = n => !have.size || have.has(n), out = [], brand = als.map(x => BRAND[x]).find(Boolean), rank = n => (brand && !brand.test(n) ? 1 : 0), put = L => { for (const n of L.sort(() => Math.random() - 0.5).sort((a, b) => rank(a) - rank(b))) if (ok(n) && !out.includes(n)) out.push(n); };
    if (!this.index) this.index = this.titles.map(n => ({ n, p: n.toUpperCase().split(/[_\s-]+/) })); if (this.byRule !== this.rules) { this.byRule = this.rules; this.ruleMap = new Map(); for (const r of this.rules) { const k = r.al + ' ' + r.type, L = this.ruleMap.get(k); if (L) L.push(...r.names); else this.ruleMap.set(k, r.names.slice()); } }
    const rule = (al, ty) => (this.ruleMap.get(al + ' ' + ty) || []).slice(), named = (al, ty) => this.index.filter(x => x.p.includes(ty) && (al === null || x.p.includes(al))).map(x => x.n), near = family(type), theirs = [...als, ...als.flatMap(x => PAINT[x] || [])], painted = L => L.filter(n => !plain(n));
    // FSLTL's rules have every type for every airline, with a plain white model where there is none in its colours: that comes after a painted one of nearly the same type
    for (const al of theirs) { put(painted(rule(al, type))); put(painted(named(al, type))); } for (const al of theirs) for (const ty of near) { put(painted(rule(al, ty))); put(painted(named(al, ty))); }
    for (const al of als) put(rule(al, type)); for (const ty of [type, ...near]) { put(rule('', ty)); put(named('ZZZZ', ty)); } for (const ty of [type, ...near]) put(named(null, ty));
    // nothing of that family installed: something of its size, so nobody is invisible
    const size = /^(E|CRJ|AT|DH)/.test(type) ? ['E75L', 'CRJ9', 'E190', 'CRJ7'] : /^(A30|A310|A3[3-8]|B7[4678]|MD1|DC1)/.test(type) ? ['A333', 'B763', 'B77W', 'B789', 'A359'] : ['A320', 'B738', 'A20N', 'A321'];
    if (!out.length) for (const al of [...als, 'ZZZZ', null]) for (const ty of size) { if (al !== null) put(rule(al === 'ZZZZ' ? '' : al, ty)); put(named(al, ty)); }
    return out;
  }
  // ---- from the page: [{ id, cs, type, al: [codes], lat, lon, hdg, agl, gs, ph }], everything there is now
  feed(list, time) {
    if (time && time.tower && Object.values(time.tower).every(Number.isFinite)) this.tower = time.tower;
    if (time && isFinite(time.ms)) this.time = { ms: +time.ms, rate: time.paused ? 0 : Math.max(0, Math.min(10, +time.rate || 1)), at: Date.now() }; if (time) this.syncTime = time.sync !== false;
    const T = time && isFinite(time.t) ? time.t * 1000 : Date.now(), rate = this.time ? this.time.rate : 1; if (this.newest !== undefined && T < this.newest - 2000) { this.play = undefined; for (const a of this.ac.values()) a.S = []; } this.newest = T; this.pace = rate;
    if (!this.on || !Array.isArray(list)) return; const now = Date.now(), seen = new Set();
    for (const p of list.slice(0, 150)) { if (!p || !isFinite(p.lat) || !isFinite(p.lon) || !isFinite(p.hdg)) continue; const id = String(p.id); seen.add(id); let a = this.ac.get(id);
      if (a && (a.type !== p.type || a.cs !== p.cs && String(a.al) !== String(p.al))) { this.drop(a); a = null; }
      if (!a) { a = { id, cs: String(p.cs || '').slice(0, 11), type: String(p.type || ''), al: p.al || [], S: [], tryN: 0, bank: 0, pitch: 0 }; this.ac.set(id, a); }
      a.tow = !!p.tow; a.nose = Math.max(15, Math.min(130, +p.nose || 50));
      const z = a.S[a.S.length - 1]; if (z && T <= z.t) { a.seen = now; if (T === z.t) Object.assign(z, { lat: p.lat, lon: p.lon, hdg: p.hdg }); continue; }
      a.S.push({ t: T, lat: p.lat, lon: p.lon, hdg: p.hdg, agl: Math.max(0, +p.agl || 0), gs: +p.gs || 0, ph: p.ph }); if (a.S.length > 16) a.S.shift(); a.seen = now; }
    for (const [id, a] of this.ac) if (!seen.has(id) && now - a.seen > 2500) this.drop(a);
    if (now - (this.toldAt || 0) > 2000) { this.toldAt = now; this.emit('msfs-status', this.status()); }
  }
  drop(a) { this.ac.delete(a.id); if (a.tug && this.h) this.h.aIRemoveObject(a.tug, 9); a.tug = 0; if (a.req) this.byReq.delete('d' + a.req); if (a.obj && this.h) this.h.aIRemoveObject(a.obj, 9); }
  // where it is at a moment: along a curve through the positions told, so turns are round and speeds even
  at(a, t) {
    const L = a.S; if (!L.length) return null; let k = L.length - 1; while (k > 0 && L[k].t > t) k--; const p = L[k], q = L[k + 1]; if (!q || t <= p.t) return p;
    const u = Math.min(1, (t - p.t) / (q.t - p.t || 1)), o = L[k - 1] || p, n = L[k + 2] || q, D = (x, y, key) => (y.t > x.t ? (y[key] - x[key]) / (y.t - x.t) : 0) * (q.t - p.t), u2 = u * u, u3 = u2 * u, H = key => { let a0 = D(o, q, key), a1 = D(p, n, key); const s = q[key] - p[key]; if (s === 0) return p[key]; const f = Math.max(0, Math.min(3, a0 / s)), g = Math.max(0, Math.min(3, a1 / s)); return (2 * u3 - 3 * u2 + 1) * p[key] + (u3 - 2 * u2 + u) * f * s + (3 * u2 - 2 * u3) * q[key] + (u3 - u2) * g * s; };
    return { lat: H('lat'), lon: H('lon'), hdg: p.hdg + wrap(q.hdg - p.hdg) * u, agl: H('agl'), gs: p.gs + (q.gs - p.gs) * u, ph: q.ph, turn: wrap(q.hdg - p.hdg) / Math.max(0.05, (q.t - p.t) / 1000) };
  }
  frame() {
    if (!this.h || !this.listDone) return; const now = Date.now(), dt = Math.min(0.2, (now - (this.fAt || now)) / 1000); this.fAt = now; const S = this.S;
    // the moment being shown, on Wigwag's own clock: it runs at the simulation's speed, a little behind the newest position, and is only nudged to stay there
    if (this.newest === undefined) return; { const goal = this.newest - LAG * Math.max(1, this.pace); if (this.play === undefined || Math.abs(goal - this.play) > 1500 * Math.max(1, this.pace)) this.play = goal; else this.play = Math.min(this.newest, this.play + dt * 1000 * this.pace + (goal - this.play) * Math.min(1, dt * 0.6)); }
    let made = 0; for (const a of this.ac.values()) {
      const p = this.at(a, this.play); if (!p) continue;
      if (!a.obj) { if (made || now - (this.madeAt || 0) < 250 || now - (a.busy || 0) < 15000 || a.S.length < 2) continue; if (!a.names) a.names = this.models(a.type, a.al); const n = a.names[a.tryN]; if (!n || a.tryN > 5) { a.none = true; continue; }
        a.busy = now; made++; this.madeAt = now; const I = new S.InitPosition(); Object.assign(I, { latitude: p.lat, longitude: p.lon, altitude: 13 + p.agl + 10, heading: (p.hdg + 360) % 360, onGround: p.agl < 5, airspeed: Math.round(p.agl < 5 ? 0 : p.gs) }); const rq = this.next++; this.byReq.set(rq, a); this.bySend.set(this.h.aICreateNonATCAircraftEx1(n, (this.liv && this.liv.get(n)) || '', a.cs, I, rq), a); if (this.bySend.size > 300) this.bySend.delete(this.bySend.keys().next().value); continue; }
      if (a.gnd === undefined && now - a.at < 3000) continue;
      const air = p.agl > 3, gnd = a.gnd === undefined ? 13 : a.gnd, cg = a.cg > 0 && a.cg < 40 ? a.cg : 10, wantP = !air ? (a.spitch || 0) : p.ph === 'final' ? -2.5 : p.ph === 'climb' || p.ph === 'takeoff' || p.ph === 'goaround' ? -9 : -2, wantB = air ? Math.max(-25, Math.min(25, -(p.turn || 0) * Math.max(120, p.gs) / 19)) : 0, ez = (x, y, r) => x + Math.max(-r * dt, Math.min(r * dt, y - x));
      a.pitch = ez(a.pitch, wantP, 3); a.bank = ez(a.bank, wantB, 5);
      const alt = air ? Math.max(gnd, this.field === undefined ? 13 : this.field) + p.agl + cg : gnd + cg + p.agl;
      this.towTug(a, p, gnd, now);
      const v = [p.lat, p.lon, alt, a.pitch, a.bank, (p.hdg + 360) % 360]; if (a.sent && !air && now - a.sentAt < 1000 && v.every((x, i) => Math.abs(x - a.sent[i]) < 1e-8)) continue; a.sent = v; a.sentAt = now;
      const b = new S.RawBuffer(48); for (const x of v) b.writeFloat64(x); this.h.setDataOnSimObject(1, a.obj, { tagged: false, arrayCount: 1, buffer: b });
      const gear = p.agl < 250 || p.ph === 'final' ? 1 : 0; if (gear !== a.gear) { a.gear = gear; this.event(a, 4, gear); }
      this.lights(a, p, now);
    }
  }
  // Lights as crews use them: position lights with power on, the beacon from the push until the engines stop, the taxi light while moving, strobes on the runway
  // and in the air, landing lights from the start of the takeoff roll and on the approach
  lights(a, p, now) {
    const g = p.ph, run = ['lineup', 'lined', 'takeoff', 'rollout'].includes(g) || p.agl > 3, gone = g === 'parked' || g === 'atgate', L = [1, gone ? 0 : 1, !gone && !a.tow && g !== 'push' && (p.gs > 1 || run) && g !== 'lined' ? 1 : 0, run ? 1 : 0, g === 'takeoff' || g === 'rollout' || p.agl > 3 ? 1 : 0, 1, run ? 1 : 0], k = L.join('');
    if (k === a.lit && now - a.litAt < 20000) return; const S = this.S; if (!a.lit) this.event(a, 40, 0); const all = !a.lit || k === a.lit; const was = a.lit || ''; a.lit = k; a.litAt = now;
    L.forEach((v, i) => { if (all || was[i] !== k[i]) { this.event(a, 20 + i, v); this.event(a, (v ? 27 : 41) + i, 0); } }); const b = new S.RawBuffer(L.length * 8); for (const v of L) b.writeFloat64(v); this.h.setDataOnSimObject(4, a.obj, { tagged: false, arrayCount: 1, buffer: b });
  }
  // the sim's own pushback tug, at the nose wheel of one that is being towed or pushed. Its origin is where the wheel sits, its front toward the aircraft.
  towTug(a, p, gnd, now) {
    if (!a.tow) { if (a.tug) this.h.aIRemoveObject(a.tug, 9); a.tug = 0; a.tugAt = 0; a.tsent = null; return; } if (!this.tugs.length) return;
    const h = p.hdg * Math.PI / 180, lat = p.lat + a.nose * Math.cos(h) / 364320, lon = p.lon + a.nose * Math.sin(h) / (364320 * Math.cos(p.lat * Math.PI / 180) * 1.0033), S = this.S;
    if (!a.tug) { if (a.tugAt && now - a.tugAt < 20000) return; a.tugAt = now; const [n, l] = this.tugs[a.id.length % this.tugs.length], I = new S.InitPosition(), rq = this.next++; Object.assign(I, { latitude: lat, longitude: lon, altitude: gnd, heading: (p.hdg + 180) % 360, onGround: true, airspeed: 0 }); this.byReq.set('t' + rq, a); this.h.aICreateSimulatedObjectEx1(n, l, I, rq); return; }
    const v = [lat, lon, gnd, 0, 0, (p.hdg + 180) % 360]; if (a.tsent && v.every((x, i) => Math.abs(x - a.tsent[i]) < 1e-8)) return; a.tsent = v; const b = new S.RawBuffer(48); for (const x of v) b.writeFloat64(x); this.h.setDataOnSimObject(1, a.tug, { tagged: false, arrayCount: 1, buffer: b });
  }
  // ---- the sim's camera, held at the tower while the cab is open (the Camera API of MSFS 2024)
  camHook(h) {
    h.on('cameraStatus', m => { const was = this.cam; this.cam = m.acquiredState; this.camGame = m.gameControlled; if (was !== this.cam || !this.camSaid) this.camSay(); }); h.on('cameraData', m => { const c = m.cameraData, n = v => (Math.abs(v) < 1000 ? v.toFixed(5) : v.toFixed(1)); this.camAt = `Sim's camera: ${n(c.position.x)}, ${n(c.position.y)}, ${n(c.position.z)}; pitch ${c.pbh.pitch.toFixed(1)}, heading ${c.pbh.heading.toFixed(1)}; zoom ${c.fov.toFixed(3)}.`; this.camSay(); });
    try { h.subscribeToCameraStatusUpdate(); } catch (e) { } if (this.camWant) this.camera(true);
  }
  camSay() { this.camSaid = true; if (!this.camWant) return; this.emit('cab-do', { k: 'sim', text: [!this.h ? 'Not connected to MSFS yet.' : this.camErr ? this.camErr : this.cam === 1 ? 'Wigwag has the sim\'s camera.' : this.cam === 2 ? 'Another program has the sim\'s camera.' : this.cam === 3 ? 'The sim took its camera back; asking for it again.' : 'Asking MSFS for its camera.', this.cam === 1 && this.camAt || ''].filter(Boolean).join(' ') }); }
  camera(on) {
    this.camWant = on; clearInterval(this.camT); if (!on) { this.camErr = ''; if (this.h && this.cam === 1) try { this.h.cameraRelease('Wigwag'); } catch (e) { } this.cam = 0; return; }
    const ask = () => { if (!this.h || !this.camWant) { this.camSay(); return; } try { if (this.cam !== 1) this.h.cameraAcquire('Wigwag'); else if (this.cam === 1) this.h.cameraGet(2); this.h.cameraGetStatus(); this.camErr = ''; } catch (e) { this.camErr = 'This MSFS does not let programs move its camera. It needs MSFS 2024 with its current update.'; } this.camSay(); };
    ask(); this.camT = setInterval(ask, 3000);
  }
  look(v) {      // latitude, longitude, height, which way and how wide, every frame of the cab
    if (!this.h || this.cam !== 1 || !v || ![v.lat, v.lon, v.alt, v.pitch, v.hdg, v.fov].every(Number.isFinite)) return; const S = this.S, c = this.camD || (this.camD = new (S.CameraData || require('node-simconnect/dist/dto/CameraData').CameraData)());
    Object.assign(c.position, { x: v.lat, y: v.lon, z: v.alt }); c.positionReferential = c.rotationReferential = 2; Object.assign(c.pbh, { pitch: v.pitch, bank: 0, heading: v.hdg }); c.fov = v.fov; this.h.cameraSet(c, 27);
  }
  stop() { this.camera(false); this.on = false; clearInterval(this.timer); clearTimeout(this.listT); const h = this.h; for (const a of [...this.ac.values()]) this.drop(a); this.h = null; this.listDone = false; if (h) setTimeout(() => { try { h.close(); } catch (e) { } }, 300); this.say('off'); return this.status(); }
}
module.exports = { Msfs, readRules, readStands };
