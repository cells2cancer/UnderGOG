// The in-game key logic with simulated presses, F12 included.
const { Keys } = require('../main/keys'); const held = new Set(), since = new Set(), wait = ms => new Promise(r => setTimeout(r, ms));
const api = { down: vk => { const s = (held.has(vk) ? -32768 : 0) | (since.has(vk) ? 1 : 0); since.delete(vk); return s; } }, press = v => { held.add(v); since.add(v); }, up = v => held.delete(v);
(async () => {
  const got = [], k = new Keys(null, 10, api); let bad = 0; const set = () => k.set({ shot: ['F12', () => got.push('F12')], show: ['Ctrl+Shift+U', () => got.push('CSU')], alt: ['Alt+F12', () => got.push('AF12')] });
  set(); await wait(30); const tap = async (ms, ...v) => { for (const x of v) press(x); if (ms) await wait(ms); for (const x of v) up(x); await wait(40); };
  const t = async (n, want, ms, ...v) => { got.length = 0; await tap(ms, ...v); const ok = got.join() === want; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', n, got.join()); };
  await t('F12', 'F12', 40, 0x7b); await t('F12 held a long time counts once', 'F12', 300, 0x7b); await t('very quick F12', 'F12', 0, 0x7b); await t('F12 while holding Shift', 'F12', 40, 0x10, 0x7b); await t('Alt+F12 wins over F12', 'AF12', 40, 0x12, 0x7b); await t('Ctrl+Shift+U', 'CSU', 40, 0x11, 0x10, 0x55); await t('U alone', '', 40, 0x55); await t('F11', '', 40, 0x7a);
  k.paused = true; await t('while setting keys', '', 40, 0x7b); k.paused = false; press(0x7b); got.length = 0; set(); await wait(40); up(0x7b); await wait(30); if (got.length) bad++; console.log(got.length ? 'FAIL' : 'ok  ', 'a key already down at the start'); k.clear(); await t('after the game ends', '', 40, 0x7b); console.log(bad ? 'KEYS FAILED' : 'KEYS OK'); process.exit(bad ? 1 : 0);
})();
