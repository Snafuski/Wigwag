// The airports: one folder each, named by ICAO code (and -NAME for another version of the same airport), holding airport.json, map.json, traffic.json and, if there are any, gates.json,
// departures.json, radar.json and vice.json. They are looked for in two places: the airports folder inside the app, and your own
// airports folder, which updates never touch. Your file holds only what you want different: the page lays it over the app's file.
const fs = require('fs'), path = require('path');
const FILES = ['airport', 'map', 'gates', 'traffic', 'departures', 'radar', 'vice'], ID = /^[A-Z][A-Z0-9]{3}(-[A-Z0-9]{1,10})?$/;
const read = p => fs.readFileSync(p, 'utf8');
// the airport's own name: the first "name" outside any inner { } or [ ]
function nameIn(text) { let d = 0; const re = /"(?:\\.|[^"\\\n])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\/|[{}[\]]/g; let m; while ((m = re.exec(text))) { const c = m[0]; if (c === '{' || c === '[') d++; else if (c === '}' || c === ']') d--; else if (d === 1 && c === '"name"') { const v = /^\s*:\s*"((?:\\.|[^"\\\n])*)"/.exec(text.slice(re.lastIndex)); if (v) return v[1]; } } return ''; }
class Airports {
  constructor(builtIn, own) { this.builtIn = builtIn; this.own = own; }
  at(dir, id, f) { const p = path.join(dir, id, f + '.json'); return fs.existsSync(p) ? p : null; }
  ids() { const s = new Set(); for (const d of [this.own, this.builtIn]) try { for (const e of fs.readdirSync(d)) if (ID.test(e) && fs.statSync(path.join(d, e)).isDirectory()) s.add(e); } catch (e) { } return [...s].sort(); }
  list() { return this.ids().filter(id => this.at(this.own, id, 'map') || this.at(this.builtIn, id, 'map') || this.at(this.own, id, 'airport')).map(id => { let name = ''; for (const d of [this.own, this.builtIn]) { const p = this.at(d, id, 'airport'); if (p && !name) try { name = nameIn(read(p)); } catch (e) { } } return { id, name }; }); }
  // the app's files as they are, yours under own/; an airport that is all yours needs no laying over
  load(id) { const out = {}; if (!this.ids().includes(id)) return out; for (const f of FILES) { const a = this.at(this.builtIn, id, f), b = this.at(this.own, id, f); if (a) out[f] = read(a); if (b) out[(a ? 'own/' : '') + f] = read(b); } return out; }
  // your folder, with the guide and the examples in it, brought up to date each time it is opened; your airports are left alone
  openOwn(shell) {
    fs.mkdirSync(this.own, { recursive: true });
    try { const g = path.join(this.builtIn, 'README.txt'); if (fs.existsSync(g)) fs.copyFileSync(g, path.join(this.own, 'README.txt')); const x = path.join(this.builtIn, 'Examples'); if (fs.existsSync(x)) fs.cpSync(x, path.join(this.own, 'Examples'), { recursive: true }); } catch (e) { }
    return shell.openPath(this.own);
  }
}
module.exports = { Airports };
