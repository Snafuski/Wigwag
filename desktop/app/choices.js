// What was ticked in the installer (choices.json beside the program): the page takes it up once, and keeps the file in step afterwards, so installing again starts from what you have now.
const fs = require('fs'), path = require('path');
const file = () => process.env.WIGWAG_CHOICES || path.join(path.dirname(process.execPath), 'choices.json');
function read() { try { const c = JSON.parse(fs.readFileSync(file(), 'utf8').replace(/^\uFEFF/, '')); return { at: String(c.at || ''), iniBuilds: !!c.iniBuilds, fsltl: !!c.fsltl, folder: typeof c.folder === 'string' ? c.folder : '' }; } catch (e) { return null; } }
function save(c) { const was = read(); if (!was) return; const now = { ...was }; for (const k of ['iniBuilds', 'fsltl']) if (typeof c[k] === 'boolean') now[k] = c[k]; if (typeof c.folder === 'string') now.folder = c.folder; try { fs.writeFileSync(file(), JSON.stringify(now)); } catch (e) { } }
module.exports = { read, save };
