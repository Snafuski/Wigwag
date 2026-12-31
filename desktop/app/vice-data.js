// vice's own data on this computer: the resources folder of a vice install (weather, historical flights, its recognition model).
// Read only, and only the three kinds of file the app uses.
const fs = require('fs'), path = require('path'), os = require('os');
function configDir() {   // where Go's os.UserConfigDir puts it, which is where vice keeps its folder
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support');
  if (process.platform === 'win32') return process.env.AppData || path.join(os.homedir(), 'AppData', 'Roaming');
  return process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
}
const MODEL = 'ggml-rasr-parakeet-v1-q8_0.bin';
const dir = () => process.env.ASDEX_VICE_RESOURCES || path.join(configDir(), 'Vice', 'resources');
function info() {
  const d = dir(); let months = [];
  try { months = fs.readdirSync(path.join(d, 'wx', 'metar')).filter(f => /^\d{4}-\d{2}\.msgpack$/.test(f)).map(f => f.slice(0, 7)).sort(); } catch (e) { }
  let model = path.join(d, 'models', MODEL); try { if (fs.statSync(model).size < 50e6) model = ''; } catch (e) { model = ''; }
  return { dir: d, found: months.length > 0, months, flights: fs.existsSync(path.join(d, 'traffic', 'flights')), model };
}
function read(rel) {
  if (!/^(wx\/metar\/\d{4}-\d{2}\.msgpack|traffic\/flights\/[NS]\d{2}[EW]\d{3}\.flt)$/.test(String(rel))) return null;
  try { return fs.readFileSync(path.join(dir(), rel)); } catch (e) { return null; }
}
module.exports = { info, read, dir, MODEL };
