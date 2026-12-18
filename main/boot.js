'use strict';
// Starts the newest version on this computer: the one that was installed, or a later one fetched with the Update button.
// If an update ever fails to start, it is set aside and the installed version runs instead.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const updates = require('./updates');

const own = require('../package.json'), server = /server/i.test(own.name), entry = server ? 'server-main.js' : 'main.js';
if (process.env.UC_DATA) app.setPath('userData', process.env.UC_DATA);
let used = null;
if (!process.argv.some(a => a.startsWith('--run-setups='))) used = updates.pick(app.getPath('userData'), own.version);
const start = dir => {
  global.__undergog = { version: used ? used.version : own.version, base: own.version, server };
  app.getVersion = () => global.__undergog.version;
  require(path.join(dir, 'main', entry));
};
if (!used) start(path.join(__dirname, '..'));
else {
  // The mark is taken away once the window has opened. Still there next time means it never got that far.
  fs.writeFileSync(used.mark, '1');
  const ok = () => { try { fs.rmSync(used.mark, { force: true }); } catch {} };
  app.once('browser-window-created', (_e, w) => w.webContents.once('did-finish-load', () => setTimeout(ok, 1500)));
  app.once('will-quit', () => { if (app.isReady() && !app.__failed) ok(); });
  try { start(used.dir); } catch (e) { console.error('update', used.version, e); app.__failed = true; used = null; app.relaunch(); app.exit(1); }
}
