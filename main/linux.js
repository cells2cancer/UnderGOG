'use strict';
// What is different on Linux: Wine for the games, menu entries, starting with the computer, and opening a terminal.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { spawn, execFileSync } = require('child_process');

const which = n => { for (const d of String(process.env.PATH || '/usr/local/bin:/usr/bin:/bin').split(':').filter(Boolean)) { const f = path.join(d, n); try { fs.accessSync(f, fs.constants.X_OK); return f; } catch {} } return null; };
// Found each time it's needed, so installing Wine while UnderGOG is open just works.
const wine = () => process.env.UC_WINE_BIN || which('wine') || which('wine-stable') || ['stable', 'staging', 'devel'].map(x => `/opt/wine-${x}/bin/wine`).find(f => fs.existsSync(f)) || which('wine64');
function how() {
  let t = ''; try { t = fs.readFileSync('/etc/os-release', 'utf8'); } catch {}
  const id = [...t.matchAll(/^(?:ID|ID_LIKE)="?([^"\n]+)/gm)].map(m => m[1]).join(' ');
  if (/debian|ubuntu/.test(id)) return 'sudo dpkg --add-architecture i386 && sudo apt update && sudo apt install wine wine32';
  if (/fedora|rhel/.test(id)) return 'sudo dnf install wine'; if (/arch/.test(id)) return 'sudo pacman -S wine'; if (/suse/.test(id)) return 'sudo zypper install wine';
  return null;
}
const needWine = part => Object.assign(new Error(`${part ? 'Wine is missing its 32-bit part, which GOG’s installers need' : 'Windows games need Wine to run on Linux'}. ${how() ? `Open a terminal and run: ${how()}` : 'Install “wine” with your software manager'}, then press Retry.`), { wine: true });

// The folder UnderGOG is installed in has a small "start" script that picks the right options for this computer.
const starter = () => { const f = path.join(path.dirname(process.execPath), 'start'); return fs.existsSync(f) ? f : process.execPath; };
const esc = s => `"${String(s).replace(/(["`$\\])/g, '\\$1').replace(/%/g, '%%')}"`;
const entry = ({ name, comment, icon, args = [], hidden }) => `[Desktop Entry]\nType=Application\nName=${name.replace(/[\r\n]/g, ' ')}\nComment=${(comment || '').replace(/[\r\n]/g, ' ')}\nExec=${[starter(), ...args].map(esc).join(' ')}\nIcon=${icon}\nTerminal=false\nCategories=Game;\n${hidden ? 'X-GNOME-Autostart-enabled=true\n' : ''}`;
async function autostart(on, id, o) {
  const f = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart', id + '.desktop');
  if (!on) return fsp.rm(f, { force: true }); await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(f, entry({ ...o, args: ['--hidden'], hidden: true }));
}
async function shortcut(f, o) { await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(f, entry(o)); await fsp.chmod(f, 0o755); try { execFileSync('gio', ['set', f, 'metadata::trusted', 'true'], { stdio: 'ignore', timeout: 4000 }); } catch {} }

// A script in its own terminal window, started from its own folder. With no screen it runs quietly and writes to a log.
async function terminal(file, log) {
  const cmd = ['bash', '-c', 'cd "$1" && bash "$2"; echo; read -r -p "Finished. Press Enter to close this window."', 'undergog', path.dirname(file), file];
  const t = [['x-terminal-emulator', '-e'], ['gnome-terminal', '--'], ['ptyxis', '--'], ['kgx', '--'], ['konsole', '-e'], ['xfce4-terminal', '-x'], ['mate-terminal', '-x'], ['alacritty', '-e'], ['kitty'], ['foot'], ['xterm', '-e']].find(([n]) => which(n));
  if (t && (process.env.DISPLAY || process.env.WAYLAND_DISPLAY)) { const p = spawn(t[0], [...t.slice(1), ...cmd], { cwd: path.dirname(file), detached: true, stdio: 'ignore' }); await new Promise((ok, no) => { p.once('spawn', ok); p.once('error', no); }); p.unref(); return; }
  const out = fs.openSync(log, 'w'), p = spawn('bash', [file], { cwd: path.dirname(file), detached: true, stdio: ['ignore', out, out] }); await new Promise((ok, no) => { p.once('spawn', ok); p.once('error', no); }); fs.closeSync(out); p.unref();
}
// Opens the two ports in the firewall this computer uses, after Linux asks for the password.
async function firewall(tcp, udp) {
  const ufw = which('ufw') || ['/usr/sbin/ufw'].find(fs.existsSync), fwd = which('firewall-cmd'); if (!ufw && !fwd) throw new Error('No firewall was found on this computer, so nothing here is blocking it.');
  const c = ufw ? `${ufw} allow ${tcp}/tcp && ${ufw} allow ${udp}/udp` : `${fwd} --permanent --add-port=${tcp}/tcp --add-port=${udp}/udp && ${fwd} --reload`;
  if (!which('pkexec')) throw new Error(`Open a terminal and run: sudo sh -c '${c}'`);
  const r = await new Promise(ok => { const p = spawn('pkexec', ['sh', '-c', c], { stdio: 'ignore' }); p.on('exit', ok); p.on('error', () => ok(1)); }); if (r === 126 || r === 127) throw new Error('Linux asked for permission and it was not given.'); if (r) throw new Error('Linux would not change the firewall.');
}

// Programs that live in a folder. Under Wine they show up with a Windows-style path, or only with the folder they work in.
async function inFolder(dir) {
  const a = dir.toLowerCase() + '/', ids = [];
  for (const id of await fsp.readdir('/proc').catch(() => [])) {
    if (!/^\d+$/.test(id) || +id === process.pid) continue;
    const c = (await fsp.readFile(`/proc/${id}/cmdline`, 'utf8').catch(() => '')).replace(/\0/g, ' ').trim(); if (!c) continue;
    const low = c.toLowerCase().replace(/\\/g, '/'); if (!/\.(exe|com|bat)\b/.test(low) && !low.startsWith(a) && !/^(\.{0,2}\/|(ba|da)?sh \.?\/)/.test(low)) continue;
    if (low.includes(a) || (await fsp.readlink(`/proc/${id}/exe`).catch(() => '')).toLowerCase().startsWith(a) || ((await fsp.readlink(`/proc/${id}/cwd`).catch(() => '')).toLowerCase() + '/').startsWith(a)) ids.push(+id);
  }
  return ids;
}
// GOG's own Linux installers: a script with the game inside. These are the options its quiet mode understands.
const runInstaller = (file, dir) => new Promise((ok, no) => {
  const p = spawn('bash', [file, '--nox11', '--', '--i-agree-to-all-licenses', '--noreadme', '--nooptions', '--noprompt', '--destination', dir], { cwd: path.dirname(file), stdio: ['ignore', 'ignore', 'pipe'] });
  let e = ''; p.stderr.on('data', d => { e = (e + d).slice(-2000); }); p.on('error', no); p.on('exit', c => ok({ code: c ?? 1, err: e.trim().split('\n').pop() || '' }));
});
// Menu and desktop entries the game's installer made for itself.
async function dropEntries(dir) {
  for (const d of [path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'applications'), path.join(os.homedir(), 'Desktop')]) for (const n of await fsp.readdir(d).catch(() => [])) if (/\.desktop$/.test(n)) { const f = path.join(d, n); if ((await fsp.readFile(f, 'utf8').catch(() => '')).includes(dir + '/')) await fsp.rm(f, { force: true }); }
}
module.exports = { runInstaller, dropEntries, which, wine, how, needWine, autostart, shortcut, terminal, firewall, inFolder };
