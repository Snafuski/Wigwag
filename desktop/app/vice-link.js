// Link to a vice server (release 0.15.6, RPC version 121). The app signs on to a running session the way a second
// controller does, with instructor privileges, reads the traffic once a second, and can send commands such as a
// go around. Only what the tower scope needs is passed on to the page.
const { ViceRPC } = require('./vice-rpc');
const zlib = require('zlib');
const { decode: unpack } = require('./msgpack.min.js');

// The session's weather radar picture, as vice's own radar scope gets it (SimManager.GetPrecip): a grid of reflectivity
// around the facility, compressed. Turned here into STARS weather levels 0 to 6 by vice's thresholds.
const WX_DBZ = [20, 30, 40, 45, 50, 55];
function decodePrecip(encoded) {
  const p = unpack(zlib.zstdDecompressSync(Buffer.from(encoded)));
  const d = p.DBZ, n = d.length, lev = new Uint8Array(n); let prev = 0, any = 0;
  for (let i = 0; i < n; i++) { prev = (prev + d[i]) & 255; let L = 0; for (let k = 5; k >= 0; k--) if (prev > WX_DBZ[k]) { L = k + 1; break; } lev[i] = L; if (L) any++; }
  const nx = p.NX > 0 ? p.NX : p.Resolution, ny = p.NX > 0 ? p.NY : p.Resolution; let b;
  if (p.NX > 0 && p.Bounds) { const B = p.Bounds, p0 = B.P0 || B[0], p1 = B.P1 || B[1]; b = [p0[0], p0[1], p1[0], p1[1]]; }
  else { const r = p.Resolution / 4, dlat = r / 60, dlon = r / (60 * Math.cos(p.Latitude * Math.PI / 180)); b = [p.Longitude - dlon, p.Latitude - dlat, p.Longitude + dlon, p.Latitude + dlat]; }
  if (nx * ny > n) throw new Error('radar image is short');
  return { nx, ny, b, lev, cells: any };
}

const VICE_RELEASE = '0.15.6', RPC_VERSION = 121, DEFAULT_PORT = 8000 - 90 + RPC_VERSION;
// The airport this scope is on, what its scenarios hold (its vice.json) and the neighbours whose weather is shown: set by setAirport.
let AIRPORT = 'KJFK', STATIC = null, NEIGHBOURS = [];

// Weather reports. A 0.15.6 server sends none: vice reads them from its own files. This is the same data for the New York
// airports, taken from vice 0.15.6's files (24 July 2025 to 26 December 2026): for each airport, a list of
// [seconds since 1970, report], in time order.
let METARS = null;
function metarAt(airport, ms) {
  if (METARS === null) { try { METARS = JSON.parse(zlib.gunzipSync(require('fs').readFileSync(require('path').join(__dirname, 'metar-0156.json.gz'))).toString('utf8')); } catch (e) { METARS = {}; } }
  const L = METARS[airport]; if (!L || !L.length) return '';
  const t = ms / 1000; if (t < L[0][0] || t > L[L.length - 1][0] + 6 * 3600) return '';   // outside what the file covers
  let lo = 0, hi = L.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (L[mid][0] <= t) lo = mid; else hi = mid - 1; }
  return L[lo][1];
}

const LEAD_MS = 20 * 60e3;   // a departure shows at its gate this long before vice has it due, to leave time to push and taxi
class ViceLink {
  constructor(notify) {
    this.notify = notify;       // (channel, payload) => void
    this.rpc = null; this.token = null; this.info = null; this.seq = 0; this.gen = 0;
    this.status = { state: 'off', error: '', release: VICE_RELEASE, port: DEFAULT_PORT };
  }
  setAirport(id, data, neighbours) { AIRPORT = id; STATIC = data; NEIGHBOURS = neighbours; }
  setStatus(s) { this.status = Object.assign({ release: VICE_RELEASE, port: DEFAULT_PORT }, s); this.notify('vice-status', this.status); }
  friendly(e) {
    const m = String(e && e.message || e);
    if (/RPC versions don't match/i.test(m)) return `That server is not vice ${VICE_RELEASE}. This build of the app only talks to ${VICE_RELEASE}.`;
    if (/ECONNREFUSED/.test(m)) return 'Nothing is listening at that address and port. Is the vice server running?';
    if (/ENOTFOUND|EAI_AGAIN/.test(m)) return 'That server name could not be found.';
    if (/timed out/.test(m)) return 'The server did not answer.';
    if (/Invalid password/i.test(m)) return 'Wrong password for that session.';
    if (/No Sim with that name/i.test(m)) return 'That session is no longer running.';
    return m;
  }
  async open(host, port) {
    const rpc = new ViceRPC(); await rpc.connect(host, port || DEFAULT_PORT);
    const hello = await rpc.call('SimManager.Connect', RPC_VERSION);
    return { rpc, sims: hello || {} };   // 0.15.6: the answer is the running sessions
  }
  // the sessions running on a server
  async sessions(host, port) {
    try {
      const { rpc, sims } = await this.open(host, port); rpc.close();
      return { ok: true, sessions: Object.keys(sims).sort().map(n => ({ name: n, scenario: sims[n].ScenarioName, password: !!sims[n].RequirePassword })) };
    } catch (e) { return { ok: false, error: this.friendly(e) }; }
  }
  async connect(opt) {
    if (!STATIC) { const error = `There is no vice data for ${AIRPORT} yet (vice.json in its folder), so it cannot join a vice session.`; this.setStatus({ state: 'error', error }); return { error }; }
    await this.disconnect();
    const host = String(opt.host || '127.0.0.1').trim(), port = +opt.port || DEFAULT_PORT, initials = String(opt.initials || 'TW').toUpperCase().slice(0, 2);
    this.setStatus({ state: 'connecting', error: '', host, port });
    try {
      const { rpc, sims } = await this.open(host, port);
      const name = opt.session || (Object.keys(sims).length === 1 ? Object.keys(sims)[0] : '');
      if (!name || !sims[name]) { rpc.close(); throw new Error(Object.keys(sims).length ? 'Pick a session.' : 'No session is running on that server. Start one in vice first.'); }
      // Take a position of our own that controls nothing, so no one's scope is taken over; failing that, sit beside one.
      const cons = sims[name].CurrentConsolidation || {};
      const empty = Object.keys(cons).filter(w => !cons[w].PrimaryTCP && !(cons[w].SecondaryTCPs || []).length).sort().reverse();
      let joined = null, relief = false, lastErr = null;
      for (const tcw of empty) {
        try { joined = await rpc.call('SimManager.ConnectToSim', { SimName: name, TCW: tcw, SelectedTCPs: [], Initials: initials, Password: opt.password || '', Privileged: true, JoiningAsRelief: false }, 30000); break; }
        catch (e) { lastErr = e; if (!/already occupied/i.test(e.message)) throw e; }
      }
      if (!joined) {
        for (const tcw of Object.keys(cons).sort()) {
          try { joined = await rpc.call('SimManager.ConnectToSim', { SimName: name, TCW: tcw, SelectedTCPs: [], Initials: initials, Password: opt.password || '', Privileged: true, JoiningAsRelief: true }, 30000); relief = true; break; }
          catch (e) { lastErr = e; }
        }
      }
      if (!joined) { rpc.close(); throw lastErr || new Error('Could not sign on to that session.'); }
      // 0.15.6 no longer sends the scenario's fixed data (approaches, runways in use, go around assignments) when you
      // sign on, and does not save it either: vice builds it from its own scenario files. This app carries the same
      // data for the scenarios that include the airport, taken from vice 0.15.6's files (the airport's vice.json).
      const st = joined.StateUpdate || {}, sel = joined.Selection || {};
      const scenario = sel.ScenarioName || sims[name].ScenarioName, sc = STATIC.scenarios[scenario] || null, lc0 = st.LaunchConfig || sel.LaunchConfig || {};
      if (String(sel.Facility || '') !== STATIC.facility) { try { await rpc.call('Sim.SignOff', joined.ControllerToken); } catch (e) { } rpc.close(); throw new Error(`That session is ${sel.Facility || 'another facility'}, not ${STATIC.facility}: its scenario does not include ${AIRPORT}.`); }
      const approaches = STATIC.approaches;   // approach id -> runway
      // a scenario of your own that this app has no data for: departure runways from the session's launch settings,
      // landing runways learned from the arrivals as they join an approach
      const depFromLaunch = [...new Set(Object.keys((lc0.DepartureRates || {})[AIRPORT] || {}).map(r => r.split('.')[0]))];
      if (!sc && !depFromLaunch.length && !Object.values(st.Tracks || {}).some(t => t.ArrivalAirport === AIRPORT || t.DepartureAirport === AIRPORT)) { try { await rpc.call('Sim.SignOff', joined.ControllerToken); } catch (e) { } rpc.close(); throw new Error(`That session's scenario does not include ${AIRPORT}.`); }
      const goAround = sc ? Object.assign({}, sc.goAround) : {};
      this.rpc = rpc; this.token = joined.ControllerToken;
      this.info = { session: name, scenario, tcw: joined.UserTCW, privileged: !!joined.UserIsPrivileged, relief,
        magVar: STATIC.magVar, approaches, goAround, arr: sc ? sc.arr.slice() : [], dep: sc ? sc.dep.slice() : depFromLaunch, known: !!sc };
      rpc.onclose = why => { if (this.rpc === rpc) { this.rpc = null; this.token = null; this.setStatus({ state: 'error', error: 'Lost the connection to vice (' + why + ').', host, port }); } };
      this.facility = String(sel.Facility || STATIC.facility); this.startMs = sel.StartTime ? new Date(sel.StartTime).getTime() || 0 : 0; this.wxNext = 0; this.wxBusy = false; this.wxNote = '';
      this.launchConfig = st.LaunchConfig || null; this.sched = []; this.launched = new Set(); this.byVice = null; this.expect = null; this.depsOn = false; this.nextVfr = {}; this.schedAt = 0; this.schedBusy = false; this.lastAssert = 0;
      await this.startDepartures(rpc).catch(e => { this.info.departures = 'off'; this.info.departuresWhy = String(e.message || e); });
      this.setStatus({ state: 'connected', error: '', host, port, info: this.info });
      this.push(st); this.poll(rpc);
      return { ok: true, info: this.info };
    } catch (e) {
      const error = this.friendly(e); this.setStatus({ state: 'error', error, host, port }); return { ok: false, error };
    }
  }
  // Departures. vice normally launches its departures itself, on its own clock. To make the aircraft this scope
  // clears for takeoff the ones vice flies, the session's departures are switched to manual launch: this app then
  // launches JFK's when they are cleared for takeoff here, and launches every other airport's on schedule, as vice
  // would have. That needs vice's schedule of real flights, which only historical and timetable traffic have.
  async startDepartures(rpc) {
    const info = this.info; info.departures = 'off'; info.departuresWhy = '';
    await this.readSchedule(rpc);
    if (!this.sched.some(f => f.airport === AIRPORT)) { info.departuresWhy = 'the session is not flying historical or timetable traffic'; return; }
    const lc = this.launchConfig; if (!lc) { info.departuresWhy = 'no launch settings from vice'; return; }
    this.modeBefore = lc.DepartureMode | 0;
    if (this.modeBefore !== 1) await rpc.call('Sim.SetLaunchConfig', { ControllerToken: this.token, Config: Object.assign({}, lc, { DepartureMode: 1 }) }, 20000);
    this.depsOn = true; info.modeResets = 0; this.lcKey = this.lcSig(lc); info.departures = 'vice'; info.depRunways = Object.keys((lc.DepartureRates || {})[AIRPORT] || {}).map(r => r.split('.')[0]);
  }
  // the launch settings that change which flights are in the schedule, or when
  lcSig(lc) {   // (keys sorted: vice sends its maps in no fixed order)
    const canon = v => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().map(k => [k, canon(v[k])]) : v;
    return lc ? JSON.stringify(canon([lc.TrafficSource, lc.DepartureRateScale, lc.PublishedDepartureRateScale, lc.TimetableAirport, lc.TimetableID, lc.DepartureRates && lc.DepartureRates[AIRPORT]])) : '';
  }
  // Someone's vice can put the session back on automatic departures (its launch control window sends the whole
  // launch settings). vice would then fly the airport's departures by itself, so manual launch is switched on again,
  // and the schedule is read again whenever the settings that shape it change.
  async keepManual(rpc, u) {
    if (!this.depsOn || !u || !u.LaunchConfig) return;
    const lc = u.LaunchConfig, now = Date.now();
    if ((lc.DepartureMode | 0) !== 1 && now - (this.lastAssert || 0) > 3000) {
      this.lastAssert = now;
      try { await rpc.call('Sim.SetLaunchConfig', { ControllerToken: this.token, Config: Object.assign({}, lc, { DepartureMode: 1 }) }, 20000); this.info.modeResets = (this.info.modeResets || 0) + 1; this.notify('vice-status', this.status); this.schedAt = 0; }
      catch (e) { this.info.modeError = this.friendly(e); this.notify('vice-status', this.status); }
    }
    const k = this.lcSig(lc); if (k !== this.lcKey) { this.lcKey = k; this.schedAt = 0; }
    if (now - this.schedAt > 5 * 60e3 && !this.schedBusy) { this.schedBusy = true; this.readSchedule(rpc).catch(() => { }).then(() => { this.schedBusy = false; }); }
  }
  async readSchedule(rpc) {
    const sim = JSON.parse(Buffer.from(await rpc.call('SimManager.GetSerializeSimJSON', this.token, 60000)).toString('utf8'));
    const deps = (sim.Schedule && sim.Schedule.Departures) || [];
    this.sched = deps.filter(d => d.Source !== 0).map(d => ({ cs: d.Callsign, type: d.AircraftType, dest: d.ArrivalAirport, airport: d.DepartureAirport, spawn: Date.parse(d.SpawnTime), day: d.Day, minute: d.Minute }));
    this.schedAt = Date.now();
  }
  key(f) { return f.cs + '/' + f.day + '/' + f.minute; }
  // each update: launch what is due at the other airports, the way automatic mode would
  async runLaunches(rpc, u) {
    if (!this.depsOn || !u || !Array.isArray(u.DepartureLaunchSlots)) return;
    const now = u.SimTime instanceof Date ? u.SimTime.getTime() : 0, lc = u.LaunchConfig || this.launchConfig || {};
    this.exits = this.exits || {};
    for (const sl of u.DepartureLaunchSlots) {
      if (!sl || !sl.Callsign) continue;
      if (sl.Airport === AIRPORT) { this.exits[sl.Callsign] = sl.Exit || ''; this.slotRunway = String(sl.Runway || ''); continue; }
      const k = sl.Callsign + '/' + sl.Day + '/' + sl.Minute; if (this.launched.has(k)) continue;
      let due = false;
      const f = this.sched.find(x => x.cs === sl.Callsign && x.day === sl.Day && x.minute === sl.Minute);
      if (f) due = f.spawn <= now;
      else { // a flight the scenario makes up (VFR traffic): keep to the airport's rate
        const id = sl.Airport + '/' + sl.Runway + '/' + sl.Category, rate = ((lc.VFRAirportRates || {})[sl.Airport] || 0) * (lc.VFRDepartureRateScale === undefined ? 1 : lc.VFRDepartureRateScale);
        if (rate > 0) { if (!this.nextVfr[id]) this.nextVfr[id] = now + (-Math.log(1 - Math.random()) * 3600e3 / rate); due = now >= this.nextVfr[id]; if (due) this.nextVfr[id] = now + (-Math.log(1 - Math.random()) * 3600e3 / rate); }
      }
      if (!due) continue;
      this.launched.add(k);
      rpc.call('Sim.LaunchAircraft', { ControllerToken: this.token, Flight: { Callsign: sl.Callsign, Departure: true, Runway: sl.Runway, Day: sl.Day, Minute: sl.Minute, AircraftTypeOverride: '', ImmediateTakeoff: false } }).catch(() => { });
    }
  }
  // a JFK departure that has just been cleared for takeoff here: have vice start it rolling
  async launch(o) {
    if (!this.rpc || !this.depsOn) return { ok: false, error: 'Departures are not linked to vice.' };
    const f = this.sched.find(x => x.cs === o.callsign && x.day === o.day && x.minute === o.minute);
    if (!f) return { ok: false, error: 'vice has no such flight in its schedule.' };
    const k = this.key(f); if (this.launched.has(k)) return { ok: true, already: true };
    // vice 0.15.6 launches by the scenario's own name for the runway ("31L.Background"). Given the plain runway it
    // accepts the launch, uses the flight up, and flies nothing; so only the scenario's names are ever sent.
    const lc = this.launchConfig || {}, keys = Object.keys((lc.DepartureRates || {})[AIRPORT] || {});
    const mine = keys.filter(k => k.split('.')[0] === o.runway), tries = [...new Set([...mine, keys.includes(this.slotRunway) ? this.slotRunway : '', ...keys].filter(Boolean))];
    let last = 'no departure runway in the session';
    for (const rw of tries) {
      try {
        await this.rpc.call('Sim.LaunchAircraft', { ControllerToken: this.token, Flight: { Callsign: f.cs, Departure: true, Runway: rw, Day: f.day, Minute: f.minute, AircraftTypeOverride: '', ImmediateTakeoff: true } });
        this.launched.add(k); this.expect = this.expect || {}; this.expect[f.cs] = Date.now();
        return { ok: true, runway: String(rw).split('.')[0], asked: o.runway };
      } catch (e) { last = this.friendly(e); }
    }
    return { ok: false, error: last };
  }
  async poll(rpc) {
    const mine = this.token;
    while (this.rpc === rpc && this.token === mine) {
      const t0 = Date.now();
      try { const u = await rpc.call('Sim.GetStateUpdate', mine, 20000); if (this.rpc !== rpc) break; if (u && u.LaunchConfig) this.launchConfig = u.LaunchConfig; this.push(u); this.keepManual(rpc, u).catch(() => { }); this.runLaunches(rpc, u).catch(() => { }); }
      catch (e) { if (this.rpc !== rpc) break; if (rpc.closed) break; this.notify('vice-status', Object.assign({}, this.status, { warning: String(e.message || e) })); await new Promise(z => setTimeout(z, 1500)); }
      const spent = Date.now() - t0; if (spent < 250) await new Promise(z => setTimeout(z, 250 - spent));
    }
  }
  push(u) {
    if (!u || !u.Tracks || !this.info) return;
    const mv = this.info.magVar, out = [];
    const radar = [];   // every track in the session, for the tower radar window
    { const t = u.SimTime instanceof Date ? u.SimTime.getTime() : 0; if (t && t >= this.wxNext && !this.wxBusy) this.fetchPrecip(t); }
    const onf = u.OnFrequency || {};
    // who tracks each aircraft, kept after STARS drops the flight plan on short final: a go around is handed to them
    this.tracking = this.tracking || {}; for (const cs of Object.keys(this.tracking)) if (!(u.Tracks || {})[cs]) delete this.tracking[cs];
    for (const t of Object.values(u.Tracks || {})) if (t.FlightPlan && t.FlightPlan.TrackingController) this.tracking[t.ADSBCallsign] = String(t.FlightPlan.TrackingController);   // 0.15.6: frequency, approach and clearance are listed here, by callsign
    for (const t of Object.values(u.Tracks)) {
      const arr = t.ArrivalAirport === AIRPORT, dep = t.DepartureAirport === AIRPORT, of = onf[t.ADSBCallsign] || null;
      { const l = t.Location || [0, 0], f = t.FlightPlan || null;
        if (l[0] || l[1]) radar.push({ cs: String(t.ADSBCallsign), lon: l[0], lat: l[1], alt: +t.TrueAltitude || 0, gs: +t.Groundspeed || 0, type: (f && f.AircraftType) || (of && of.AircraftType) || '', cwt: (f && f.CWTCategory) || '',
          tcp: f ? String(f.TrackingController || '') : '', sp: f ? String(f.Scratchpad || '') : '', sq: t.Squawk ? Number(t.Squawk).toString(8).padStart(4, '0') : '', fp: !!f, here: arr || dep }); }
      if (!arr && !dep) continue;
      const loc = t.Location || [0, 0], fp = t.FlightPlan || {};
      // the runway: from the approach the pilot expects; failing that, the final the track is on
      let rwy = (of && this.info.approaches[of.ApproachId]) || '';
      if (!rwy && arr && t.ATPAVolumeId) rwy = String(t.ATPAVolumeId).split('.')[0];
      out.push({ cs: String(t.ADSBCallsign), lon: loc[0], lat: loc[1], alt: +t.TrueAltitude || 0, gs: +t.Groundspeed || 0, hdg: ((+t.Heading || 0) - mv + 360) % 360,
        type: fp.AircraftType || (of && of.AircraftType) || '', cwt: fp.CWTCategory || '', rwy,
        strip: { sq: fp.AssignedSquawk ? Number(fp.AssignedSquawk).toString(8).padStart(4, '0') : '', route: String(fp.Route || ''), ralt: +fp.RequestedAltitude || 0, cid: fp.StripCID ? String(fp.StripCID) : '', time: fp.CoordinationTime instanceof Date ? fp.CoordinationTime.getTime() : 0, from: String(t.DepartureAirport || fp.DepartureAirport || ''), to: String(t.ArrivalAirport || fp.ArrivalAirport || ''), rules: fp.Rules === 2 ? 'VFR' : 'IFR' }, freq: (of && of.ControllerFrequency) || '', on: !!t.OnApproach, app: (of && of.ApproachId) || '', clr: !!(of && of.ClearedForApproach), arr, dep: dep && !arr });
    }
    const now = u.SimTime instanceof Date ? u.SimTime.getTime() : 0;
    // Kennedy departures that are flying in vice: one this scope still has on the ground was launched by vice itself
    const flown = Object.values(u.Tracks).filter(t => t.DepartureAirport === AIRPORT).map(t => String(t.ADSBCallsign));
    // a launch vice accepted should be flying within seconds: say so if it is not
    if (this.expect) for (const cs of Object.keys(this.expect)) {
      if (flown.includes(cs)) delete this.expect[cs];
      else if (Date.now() - this.expect[cs] > 25000 && !u.Paused) { delete this.expect[cs]; this.info.lost = (this.info.lost || []).concat(cs).slice(-6); this.notify('vice-status', this.status); }
    }
    if (this.depsOn) for (const f of this.sched) if (f.airport === AIRPORT && flown.includes(f.cs) && !this.launched.has(this.key(f))) { this.launched.add(this.key(f)); this.byVice = this.byVice || new Set(); this.byVice.add(f.cs); }
    // JFK departures due within the next 20 minutes (and not yet flown), for this scope to park, push and taxi in time
    let deps = null;
    if (this.depsOn) deps = this.sched.filter(f => f.airport === AIRPORT && f.spawn <= now + LEAD_MS && f.spawn > now - 45 * 60e3 && !this.launched.has(this.key(f)))
      .slice(0, 40).map(f => ({ cs: f.cs, type: f.type, dest: f.dest, day: f.day, minute: f.minute, off: f.spawn, exit: (this.exits || {})[f.cs] || '' }));
    // the scenario's weather for the airport: the METAR text and the ATIS code
    // vice 0.15.6 takes each airport's report from its own METAR archive: the last one at or before the sim time, and
    // before the session's start time (while it fills the sky) the one in force at the start
    const wt = Math.max(now, this.startMs || 0);
    const atis = u.ATISLetter || {}, raw = metarAt(AIRPORT, wt), wx = raw ? { raw, atis: String(atis[AIRPORT] || ''), all: {} } : null;
    if (wx) for (const ap of NEIGHBOURS) { const r = metarAt(ap, wt); if (r) wx.all[ap] = { raw: r, atis: String(atis[ap] || '') }; }   // the neighbours, for the IDS
    this.notify('vice-traffic', { seq: ++this.seq, simTime: now, paused: !!u.Paused, rate: +u.SimRate || 1, tracks: out, deps, wx, radar, flown: this.byVice ? flown.filter(c => this.byVice.has(c)) : [] });
  }
  // the weather radar picture for the session's time; asked for again when vice says the next one is due
  fetchPrecip(t) {
    const rpc = this.rpc; if (!rpc) return; this.wxBusy = true;
    rpc.call('SimManager.GetPrecip', { Facility: this.facility, Time: new Date(t) }, 20000).then(r => {
      if (this.rpc !== rpc) return;
      const next = r && r.NextTime instanceof Date ? r.NextTime.getTime() : 0; this.wxNext = next > t ? next : t + 5 * 60e3;
      if (r && r.Encoded && r.Encoded.length) { const p = decodePrecip(r.Encoded); this.wxNote = ''; this.notify('vice-precip', { time: t, nx: p.nx, ny: p.ny, b: p.b, lev: p.lev, cells: p.cells }); }
      else { this.wxNote = 'vice has no radar picture for this time'; this.notify('vice-precip', { time: t, none: this.wxNote }); }
    }).catch(e => { if (this.rpc !== rpc) return; this.wxNext = t + 60e3; this.wxNote = String(e.message || e); this.notify('vice-precip', { time: t, none: this.wxNote }); })
      .finally(() => { this.wxBusy = false; });
  }
  async command(callsign, commands) {
    if (!this.rpc || !this.token) return { ok: false, error: 'Not connected to vice.' };
    try {
      const r = await this.rpc.call('Sim.RunAircraftCommands', { ControllerToken: this.token, Callsign: String(callsign), Commands: String(commands), Multiple: false, ClickedTrack: false, EnableTTS: false });
      return r && r.ErrorMessage ? { ok: false, error: r.ErrorMessage } : { ok: true, readback: r && r.ReadbackText || '' };
    } catch (e) { return { ok: false, error: this.friendly(e) }; }
  }
  // vice's go around command is GOA; on its own it leaves the pilot on the tower frequency, so the pilot is also
  // told to contact the controller the scenario gives go arounds to
  // (the scenario's go around assignment, else its departure assignment, else whoever tracks the aircraft: the order
  // vice itself uses)
  goAround(callsign, runway) {
    const tcp = (this.info && this.info.goAround && this.info.goAround[runway]) || (this.tracking && this.tracking[callsign]) || '';
    return this.command(callsign, tcp ? 'GOA CT' + tcp : 'GOA').then(r => Object.assign(r, { to: tcp || '' }));
  }
  async disconnect() {
    const rpc = this.rpc, token = this.token, depsOn = this.depsOn, before = this.modeBefore, lc = this.launchConfig;
    this.rpc = null; this.token = null; this.info = null; this.depsOn = false; this.tracking = null;
    if (rpc) {
      // hand departures back to vice the way they were, so the session does not sit waiting for launches
      if (depsOn && before !== 1 && lc) { try { await rpc.call('Sim.SetLaunchConfig', { ControllerToken: token, Config: Object.assign({}, lc, { DepartureMode: before | 0 }) }, 5000); } catch (e) { } }
      try { await rpc.call('Sim.SignOff', token, 3000); } catch (e) { }
      rpc.close(); this.setStatus({ state: 'off', error: '' });
    }
    return { ok: true };
  }
}
module.exports = { decodePrecip, ViceLink, VICE_RELEASE, RPC_VERSION, DEFAULT_PORT };
