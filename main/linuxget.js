'use strict';
// Adds the Linux versions to a gogrepoc backup. It never downloads anything itself: it only changes which versions the person's own
// backup script asks for (with a copy of the old script kept), and makes a second script that fetches the missing ones once.
const fsp = require('fs').promises;
const path = require('path');
const { exists } = require('./util');

const WORD = '(?!\\d>)(?:"[^"]*"|[^\\s"&|<>^]+)';
// The words after an option such as -os, up to the next option.
const opt = n => new RegExp(`(\\s${n}(?![\\w-]))((?:\\s+(?!-)${WORD})*)`, 'i');
const isCmd = (l, c) => !/^\s*(@?rem\b|::|#)/i.test(l) && new RegExp(`gogrepoc?(?:\\.py|\\.exe)?"?\\s+${c}\\b`, 'i').test(l);
const has = (s, w) => s.split(/\s+/).some(x => x.replace(/"/g, '').toLowerCase() === w);

// One line with Linux added. Null when the line is written in a way this can't be sure about.
function withLinux(l, cmd) {
  const skip = opt('-skipos').exec(l), os = opt('-os').exec(l);
  if (skip) { if (/[%!$]/.test(skip[2])) return null; const left = skip[2].split(/\s+/).filter(x => x && x.toLowerCase() !== 'linux'); return l.replace(skip[0], left.length ? `${skip[1]} ${left.join(' ')}` : ''); }
  if (os) { if (/[%!$]/.test(os[2])) return null; return has(os[2], 'linux') ? l : l.replace(os[0], `${os[1]}${os[2]} linux`); }
  return cmd === 'update' ? l.replace(/(gogrepoc?(?:\.py|\.exe)?"?\s+update)\b/i, '$1 -os windows linux') : l;       // a plain "download" already takes every version it knows
}
// The same line, only for these games.
function onlyFor(l, ids) {
  for (const n of ['-ids', '-skipids', '-id']) { const m = opt(n).exec(l); if (m) l = l.replace(m[0], ''); }
  l = l.replace(/\s-(skipknown|updateonly|standard|full)\b/gi, '');
  // At the end of the command, before anything like "> log.txt" or "& pause": right after "download" it would swallow the folder that follows.
  const add = ` -ids ${ids.join(' ')}` + (isCmd(l, 'update') && !/\s-resumemode\b/i.test(l) ? ' -resumemode noresume' : ''), at = /gogrepoc?(?:\.py|\.exe)?"?\s+(?:update|download)\b/i.exec(l); let i = at.index + at[0].length, q = false;
  for (; i < l.length; i++) { if (l[i] === '"') q = !q; else if (!q && /[&|<>)]/.test(l[i])) { if (/[<>]/.test(l[i]) && /\s\d$/.test(l.slice(0, i))) i--; break; } }
  const a = l.slice(0, i), b = l.slice(i); return a.replace(/\s+$/, '') + add + (b ? ' ' + b : '');
}
async function plan(bat, ids) {
  const text = await fsp.readFile(bat, 'latin1'), nl = /\r\n/.test(text) ? '\r\n' : '\n', lines = text.split(/\r?\n/), changes = [], out = []; let ups = 0, downs = 0;
  for (const l of lines) {
    const cmd = isCmd(l, 'update') ? 'update' : isCmd(l, 'download') ? 'download' : null; if (!cmd) { out.push(l); continue; } if (/\^\s*$/.test(l)) return { why: 'split' };
    cmd === 'update' ? ups++ : downs++; const n = withLinux(l, cmd); if (n == null) return { why: 'variable' }; if (n !== l) changes.push({ from: l.trim(), to: n.trim() }); out.push(n);
  }
  if (!ups || !downs) return { why: 'none' };
  // Inside the one-time script, "this folder" still means the folder of the original one. Checking and tidying up is left to the normal run.
  const here = path.dirname(bat), sh = !/\.(bat|cmd)$/i.test(bat);
  const once = out.map(l => (isCmd(l, 'update') || isCmd(l, 'download') ? onlyFor(l, ids) : /gogrepoc?(?:\.py|\.exe)?"?\s+(verify|clean|backup|trash|import)\b/i.test(l) ? (sh ? '# ' : 'rem ') + l.trim() : l)).map(l => l.replace(/%~dp0\\?/gi, () => here + '\\'));
  return { text: out.join(nl), once: once.join(nl), changes, nl };
}
async function apply(bat, ids, data) {
  const p = await plan(bat, ids); if (p.why) throw new Error('Your backup file is written in a way that can’t be changed safely.');
  const name = path.basename(bat), ext = path.extname(bat), keep = path.join(data, `${path.basename(bat, ext)} (before Linux)${ext}`);
  if (p.changes.length) { if (!(await exists(keep))) await fsp.copyFile(bat, keep); await fsp.writeFile(bat + '.tmp', p.text, 'latin1'); await fsp.rename(bat + '.tmp', bat); }
  const once = path.join(data, `Get Linux versions${ext}`); await fsp.writeFile(once, (/\.(bat|cmd)$/i.test(bat) ? `@cd /d "${path.dirname(bat)}"${p.nl}` : `cd "${path.dirname(bat)}"${p.nl}`) + p.once, { encoding: 'latin1', mode: 0o755 }); return { once, keep, name };
}
module.exports = { plan, apply, withLinux, onlyFor };
