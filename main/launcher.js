'use strict';
// Starting games, the way GOG's own shortcuts do, and keeping track of play time.
const fsp = require('fs').promises;
const path = require('path');
const { spawn } = require('child_process');
const { readJson, exists, inside, walk, find } = require('./util');
const win = require('./win');

async function info(inst) {
  let files = [];
  try { files = (await fsp.readdir(inst.path)).filter(f => /^goggame-\d+\.info$/i.test(f)); } catch {}
  files.sort((a, b) => (b.includes(inst.id) ? 1 : 0) - (a.includes(inst.id) ? 1 : 0));
  const all = [];
  for (const f of files) { const j = await readJson(path.join(inst.path, f), null); if (j) all.push(j); }
  return all;
}

async function tasks(inst) {
  if (inst.native) return [{ name: 'Play', kind: 'game', primary: true, file: inst.exe, args: '', cwd: inst.path }];
  if (inst.portable) return [{ name: 'Play', kind: 'game', primary: true, file: inst.exe, args: '', cwd: path.dirname(inst.exe) }];
  const out = [], seen = new Set();
  for (const j of await info(inst)) {
    for (const t of j.playTasks || []) {
      if (t.isHidden) continue;
      if (t.type === 'URLTask') { if (/^https?:\/\//i.test(t.link || '')) out.push({ name: t.name || t.link, kind: 'link', url: t.link }); continue; }
      const file = await find(inst.path, String(t.path || '').replace(/[\\/]+/g, path.sep));
      if (!t.path || !inside(inst.path, file) || !(await exists(file))) continue;
      const k = file.toLowerCase() + '|' + (t.arguments || '');
      if (seen.has(k)) continue;
      seen.add(k);
      const doc = !/\.(exe|bat|cmd|lnk|com)$/i.test(file);
      out.push({ name: t.name || path.basename(file), kind: doc ? 'document' : t.category === 'game' || t.isPrimary ? 'game' : 'tool', primary: !!t.isPrimary, file, args: t.arguments || '', cwd: t.workingDir ? await find(inst.path, t.workingDir.replace(/[\\/]+/g, path.sep)) : path.dirname(file) });
    }
  }
  if (!out.some(t => t.file && t.kind !== 'document') && inst.exe && (await exists(inst.exe))) out.unshift({ name: path.basename(inst.exe, '.exe'), kind: 'game', primary: true, file: inst.exe, args: inst.args || '', cwd: inst.workingDir || path.dirname(inst.exe) });
  const r = t => (t.primary ? 0 : t.kind === 'game' ? 1 : t.kind === 'tool' ? 2 : 3);
  return out.sort((a, b) => r(a) - r(b));
}

async function play(inst, task, extraArgs, { onEnd, onStart }) {
  const args = [task.args, extraArgs].filter(Boolean).join(' ');
  const t0 = Date.now();
  let child = null, childAlive = false, ended = false, seenAny = false, quiet = 0, pids = [];
  // On Linux a game can also be started by a script or program of the person's own.
  if (win.wine && !/\.(exe|com|bat|cmd|lnk|msi)$/i.test(task.file)) { child = spawn(task.file, win.splitArgs(args), { cwd: task.cwd, detached: true, stdio: 'ignore' }); await new Promise((ok, no) => { child.once('spawn', ok); child.once('error', e => no(e.code === 'EACCES' ? new Error('That file isn’t allowed to run. In its Properties, turn on “Allow executing”.') : e)); }); }
  else if (win.wine) child = spawn(win.bin(), [...win.starts(task.file), ...win.splitArgs(args)], { ...win.wine, cwd: (await exists(task.cwd)) ? task.cwd : inst.path, detached: true, stdio: 'ignore' });
  else {
    try {
      child = await new Promise((res, rej) => {
        const isBat = /\.(bat|cmd|lnk)$/i.test(task.file);
        if (isBat) return rej(new Error('shell'));
        const c = spawn(task.file, args ? [args] : [], { cwd: task.cwd, detached: true, stdio: 'ignore', windowsVerbatimArguments: true });
        c.once('spawn', () => res(c)); c.once('error', rej);
      });
    } catch { child = null; await win.shellStart(task.file, args, task.cwd); }
  }
  if (child) { childAlive = true; child.unref(); child.on('exit', () => { childAlive = false; }); child.on('error', () => { childAlive = false; }); }
  const names = [];
  for await (const f of walk(inst.path)) { if (/\.exe$/i.test(f)) names.push(path.basename(f).slice(0, -4)); if (names.length > 60) break; }
  // Many games start through a small launcher that closes itself, so the whole folder is watched.
  const w = win.watchFolder(inst.path, [...new Set(names)], ids => {
    pids = ids;
    if (ids.length || childAlive) { seenAny = true; quiet = 0; } else quiet++;
    if (quiet >= (seenAny ? 3 : 8)) end();
  });
  function end() { if (ended) return; ended = true; w.stop(); const s = Math.round((Date.now() - t0) / 1000) - quiet * 4; onEnd(Math.max(0, s), seenAny || !!child); }
  onStart && onStart();
  return { since: t0, stop: force => win.closeProcesses([...new Set([...pids, ...(childAlive ? [child.pid] : [])])], force), end };
}

module.exports = { tasks, play };
