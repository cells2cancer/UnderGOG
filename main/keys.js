'use strict';
// Keys that work while a game is in front. Windows keeps F12 for itself and won't let an app reserve it, so the
// chosen keys (and only those) are checked directly. Nothing else that is typed is looked at.
const isWin = process.platform === 'win32';
const VK = { PrintScreen: 0x2c, Insert: 0x2d, Delete: 0x2e, Home: 0x24, End: 0x23, PageUp: 0x21, PageDown: 0x22, Pause: 0x13, ScrollLock: 0x91, Space: 0x20, Tab: 0x09, Enter: 0x0d, Backspace: 0x08, Left: 0x25, Up: 0x26, Right: 0x27, Down: 0x28,
  Num0: 0x60, Num1: 0x61, Num2: 0x62, Num3: 0x63, Num4: 0x64, Num5: 0x65, Num6: 0x66, Num7: 0x67, Num8: 0x68, Num9: 0x69, NumMult: 0x6a, NumAdd: 0x6b, NumSub: 0x6d, NumDec: 0x6e, NumDiv: 0x6f,
  ';': 0xba, '=': 0xbb, ',': 0xbc, '-': 0xbd, '.': 0xbe, '/': 0xbf, '`': 0xc0, '[': 0xdb, '\\': 0xdc, ']': 0xdd, "'": 0xde };
const MODS = { Ctrl: 0x11, Alt: 0x12, Shift: 0x10 };

function parse(combo) {
  const p = String(combo || '').split('+'), main = p.pop(), mods = p;
  if (!main || mods.some(m => !MODS[m])) return null;
  const f = /^F(\d{1,2})$/.exec(main), vk = f && +f[1] >= 1 && +f[1] <= 24 ? 0x6f + +f[1] : /^[A-Z0-9]$/.test(main) ? main.charCodeAt(0) : VK[main];
  return vk ? { vk, main, mods } : null;
}
// In a game, plain letters, numbers and arrows are needed for playing, so those have to be pressed together with Ctrl or Alt.
function problem(combo, inGame) {
  const k = parse(combo); if (!k) return 'That key can’t be used. Try another one.';
  if (k.main === 'F4' && k.mods.includes('Alt')) return 'Windows uses Alt+F4 to close programs. Try another one.';
  if (k.main === 'Tab' && k.mods.includes('Alt')) return 'Windows uses Alt+Tab to switch programs. Try another one.';
  if (!/^F\d|^PrintScreen$|^Pause$|^ScrollLock$|^Insert$|^Home$|^End$|^Page|^Num/.test(k.main) && !k.mods.includes('Ctrl') && !k.mods.includes('Alt')) return inGame ? 'Games use that key. Hold Ctrl or Alt with it, or pick a key like F10.' : 'Hold Ctrl or Alt with that key, or pick a key like F3.';
  return null;
}

let api;
function load() {
  if (api !== undefined) return api;
  api = null;
  if (isWin) try {
    let koffi; try { koffi = require('koffi'); } catch { koffi = require(require('path').join(process.resourcesPath, 'app.asar', 'node_modules', 'koffi')); } // an update borrows it from the installed version
    const u = koffi.load('user32.dll'), sh = koffi.load('shell32.dll');
    api = { down: u.func('int16 __stdcall GetAsyncKeyState(int vk)'), state: sh.func('int32 __stdcall SHQueryUserNotificationState(_Out_ int *s)') };
  } catch (e) { api = null; console.error('keys', e.message); }
  return api;
}
// True when a game has taken over the whole screen in a way that no other window can show on top of.
function exclusive() { const a = load(); if (!a) return false; const o = [0]; try { a.state(o); } catch {} return o[0] === 3; }

// shortcuts is Electron's globalShortcut, used only where the direct way isn't available.
class Keys {
  constructor(shortcuts, every = 20, reader) { this.reader = reader; this.shortcuts = shortcuts; this.every = every; this.list = []; this.paused = false; }
  // map: { name: [combo, action] }. Returns the names that could not be turned on.
  set(map) {
    this.clear(); const bad = [], a = this.reader || load();
    for (const [name, [combo, run]] of Object.entries(map)) {
      if (!combo) continue;
      const k = parse(combo); if (!k) { bad.push(name); continue; }
      if (a) this.list.push({ ...k, run, was: true });
      else { let ok = false; try { ok = this.shortcuts.register(combo.replace(/\bNum(?=\d)/, 'num').replace(/\bCtrl\b/, 'Control'), () => this.paused || run()); } catch {} if (!ok) bad.push(name); }
    }
    if (this.list.length) { for (const k of this.list) a.down(k.vk); this.timer = setInterval(() => this.tick(a), this.every); }
    return bad;
  }
  // Extra keys held down are fine: a player may be holding Shift to run while pressing the screenshot key.
  tick(a) {
    const held = Object.keys(MODS).filter(m => (a.down(MODS[m]) & 0x8000) !== 0), hit = {};
    const now = new Map(); for (const k of this.list) if (!now.has(k.vk)) now.set(k.vk, a.down(k.vk));
    for (const k of this.list) {
      const s = now.get(k.vk), down = (s & 0x8000) !== 0;
      if ((down || (s & 1) !== 0) && !k.was && !this.paused && k.mods.every(m => held.includes(m)) && (!hit[k.vk] || hit[k.vk].mods.length < k.mods.length)) hit[k.vk] = k;
      k.was = down;
    }
    for (const k of Object.values(hit)) k.run();
  }
  clear() { clearInterval(this.timer); this.timer = null; this.list = []; if (this.shortcuts) try { this.shortcuts.unregisterAll(); } catch {} }
}
module.exports = { Keys, parse, problem, exclusive, load };
