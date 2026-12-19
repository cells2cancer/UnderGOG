'use strict';
// Everything that talks to Windows itself: registry, admin prompts, process watching.
const { spawn, execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { isWin } = require('./util');
const linux = require('./linux');

// On Linux, Windows games live in Wine, in a place of their own so nothing else on the computer is touched.
let prefix = process.env.UC_WINE || null;
const wine = isWin ? null : process.env.UC_WINE ? { env: { HOME: '/root', PATH: '/usr/bin:/bin', WINEPREFIX: process.env.UC_WINE, WINEDEBUG: '-all', DISPLAY: process.env.DISPLAY || '' } } : { env: { ...process.env, WINEDEBUG: '-all', WINEDLLOVERRIDES: 'winemenubuilder.exe=d' } };
function setup(data) { if (wine && !process.env.UC_WINE) { prefix = path.join(data, 'wine'); wine.env.WINEPREFIX = prefix; } }
const bin = part => { const b = linux.wine(); if (!b) throw linux.needWine(part); return b; };
const ready = () => !!prefix && fs.existsSync(path.join(prefix, 'system.reg'));
const toWin = p => (wine ? 'Z:' + p.replace(/\//g, '\\') : p);
const fromWin = p => (wine ? p.replace(/^Z:/i, '').replace(/^C:/i, prefix + '/drive_c').replace(/\\/g, '/') : p);

function run(file, args, opts = {}) {
  return new Promise(resolve => {
    execFile(file, args, { windowsHide: true, maxBuffer: 1 << 28, encoding: 'utf8', ...opts }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, stdout: stdout || '', stderr: stderr || '', err });
    });
  });
}

const PS = isWin ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : 'powershell';
const ps = (script, env = {}) => run(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { env: { ...process.env, ...env } });

function parseReg(out) {
  const rows = [];
  let cur = null;
  for (const line of out.split(/\r?\n/)) {
    if (/^HKEY_/.test(line)) { cur = { key: line.trim(), v: {} }; rows.push(cur); continue; }
    const m = /^\s{2,}(.+?)\s{2,}REG_\w+(?:\s{2,}(.*))?$/.exec(line);
    if (m && cur) cur.v[m[1].toLowerCase()] = (m[2] || '').trim();
  }
  return rows;
}

async function regQuery(key) {
  if (wine) {
    if (!ready() || !linux.wine()) return [];
    const r = await run(bin(), ['reg', 'query', key, '/s'], { ...wine, timeout: 30000, killSignal: 'SIGKILL' }); if (r.err && r.err.killed) throw new Error('Wine took too long to list installed games.'); return parseReg(r.stdout);
  }
  if (!isWin) return [];
  const sys = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
  const r = await run(path.join(sys, 'cmd.exe'), ['/d', '/s', '/c', `"chcp 65001>nul & reg query "${key}" /s"`], { windowsVerbatimArguments: true, timeout: 20000 });
  if (r.err && r.err.killed) throw new Error('Windows took too long to list installed games.');
  return parseReg(r.stdout);
}

async function installedGames() {
  const games = new Map();
  for (const root of ['HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games', 'HKLM\\SOFTWARE\\GOG.com\\Games', 'HKCU\\SOFTWARE\\GOG.com\\Games']) {
    for (const { key, v } of await regQuery(root)) {
      const id = v.gameid || (/\\Games\\(\d+)$/i.exec(key) || [])[1];
      if (!id || !v.path || games.has(id)) continue;
      games.set(id, {
        id, name: v.gamename || v.startmenu || '', path: fromWin(v.path.replace(/^"|"$/g, '').replace(/[\\/]+$/, '')),
        exe: v.exe ? fromWin(v.exe.replace(/^"|"$/g, '')) : null, exeFile: v.exefile || null, args: v.launchparam || '', workingDir: v.workingdir ? fromWin(v.workingdir) : null,
        version: v.ver || null, buildId: v.buildid || null, dependsOn: v.dependson || null,
        uninstall: v.uninstallcommand ? fromWin(v.uninstallcommand.replace(/^"|"$/g, '')) : null, language: v.language || null,
      });
    }
  }
  return [...games.values()];
}

// Starts a program with the normal Windows "do you want to allow this" prompt and waits for it.
async function runAsAdmin(file, args, { wait = true } = {}) {
  if (wine) { const fresh = !ready(); if (fresh) await fs.promises.mkdir(prefix, { recursive: true }); const r = await run(bin(), [toWin(file), ...splitArgs(args)], { ...wine }); if (r.code && /wine32 is missing|wine32:i386|Bad EXE format|could not load kernel32/i.test(r.stderr)) throw linux.needWine(true); return r.code; }
  if (!isWin) throw new Error('Only available on Windows');
  const script = `
$ErrorActionPreference='Stop'
try {
  $a=@{FilePath=$env:UC_FILE;Verb='RunAs';PassThru=$true;WorkingDirectory=(Split-Path -Parent $env:UC_FILE)}
  if($env:UC_ARGS){$a.ArgumentList=$env:UC_ARGS}
  $p=Start-Process @a
  $null=$p.Handle
  ${wait ? '$p.WaitForExit(); exit $p.ExitCode' : 'exit 0'}
} catch {
  $x=$_.Exception; while($x){ if($x -is [ComponentModel.Win32Exception] -and $x.NativeErrorCode -eq 1223){exit 1223}; $x=$x.InnerException }
  if("$_" -match 'cancel'){exit 1223}
  [Console]::Error.WriteLine("$_"); exit 1
}`;
  const r = await ps(script, { UC_FILE: file, UC_ARGS: args || '' });
  return r.code;
}

// Opens a program the way double-clicking it would (handles games that need admin).
async function shellStart(file, args, cwd) {
  const r = await ps(`$a=@{FilePath=$env:UC_FILE}; if($env:UC_ARGS){$a.ArgumentList=$env:UC_ARGS}; if($env:UC_CWD){$a.WorkingDirectory=$env:UC_CWD}; Start-Process @a`, { UC_FILE: file, UC_ARGS: args || '', UC_CWD: cwd || '' });
  if (r.code) throw new Error((r.stderr || 'Windows could not start the game').split('\n')[0].trim());
}

function splitArgs(s) {
  const out = [];
  for (const m of String(s || '').matchAll(/(?:[^\s"]+|"[^"]*")+/g)) out.push(m[0].replace(/"/g, ''));
  return out;
}

// Reports, every few seconds, the ids of processes whose program lives in the game's folder.
function watchFolder(dir, exeNames, onTick) {
  if (!isWin) { const tick = async () => { const l = await linux.inFolder(dir); if (!off) onTick(l); }; let off = false; const t = setInterval(() => tick().catch(() => {}), 4000); return { stop() { off = true; clearInterval(t); } }; }
  const script = `
$d=$env:UC_DIR.TrimEnd('\\')+'\\'; $n=@($env:UC_NAMES -split '\\|' | ?{$_})
while($true){
  $ids=@(Get-Process -ErrorAction SilentlyContinue | ?{ $x=$null; try{$x=$_.Path}catch{}; if($x){$x.StartsWith($d,[StringComparison]::OrdinalIgnoreCase)}else{$n -contains $_.ProcessName} } | %{$_.Id})
  [Console]::Out.WriteLine('T '+($ids -join ',')); [Console]::Out.Flush()
  Start-Sleep -Seconds 4
}`;
  const p = spawn(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, env: { ...process.env, UC_DIR: dir, UC_NAMES: exeNames.join('|') }, stdio: ['ignore', 'pipe', 'ignore'] });
  let buf = '';
  p.stdout.on('data', d => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l.startsWith('T')) onTick(l.slice(2).split(',').filter(Boolean).map(Number)); }
  });
  p.on('error', () => {});
  return { stop() { try { p.kill(); } catch {} } };
}

async function closeProcesses(pids, force) {
  if (!pids.length) return;
  if (!isWin) { for (const p of pids) try { process.kill(p, force ? 'SIGKILL' : 'SIGTERM'); } catch {} return; }
  await run('taskkill', [...pids.flatMap(p => ['/PID', String(p)]), '/T', ...(force ? ['/F'] : [])]);
}

// Where Windows programs keep their settings and saves.
function homes() { if (isWin) return []; const u = path.join(prefix || '', 'drive_c', 'users'); try { return fs.readdirSync(u).filter(n => n !== 'Public').map(n => path.join(u, n)); } catch { return []; } }
const starts = f => (/\.(bat|cmd)$/i.test(f) ? ['cmd', '/c', toWin(f)] : /\.lnk$/i.test(f) ? ['start', '/wait', toWin(f)] : [toWin(f)]);
module.exports = { setup, bin, homes, starts, run, installedGames, runAsAdmin, shellStart, splitArgs, watchFolder, closeProcesses, toWin, wine, parseReg };
