const { _electron } = require('playwright-core'); const R = '/tmp/fx', O = '/tmp/shots';
(async () => {
  const app = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', '--disable-gpu', '.'], env: { ...process.env, DISPLAY: ':77', UC_WINE: '/tmp/wp2', UC_DATA: R + '/data-ui', UC_ROOT: R + '/GOG-Backup', UC_LIB: R + '/lib', UC_TEST: '1' } });
  const p = await app.firstWindow(); p.on('pageerror', e => console.log('PAGEERR', e.message)); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 820));
  await p.waitForSelector('.cover', { timeout: 60000 }); await p.waitForTimeout(1500); await p.screenshot({ path: O + '/30-home.png' });
  await app.evaluate(() => { const { jobs } = global.__uc; const mk = (key, title, o) => jobs.list.push({ id: key + Math.random(), key, title, type: 'install', lane: 'install', state: 'active', done: 0, total: 0, speed: 0, hist: [], ...o });
    jobs.list = []; mk('metro_exodus', 'Metro Exodus', { phase: 'copy', done: 41e9, total: 78e9, speed: 108e6, hist: Array.from({ length: 80 }, (_, i) => 9e7 + Math.sin(i / 5) * 2e7 + (i % 7) * 2e6) }); mk('hacknet', 'Hacknet', { state: 'queued' }); mk('northgard', 'Northgard', { state: 'queued' }); mk('terraria', 'Terraria', { state: 'error', error: 'Lost the connection to the backup. Check that the other computer is on, then press Retry.' }); mk('moonlighter', 'Moonlighter', { type: 'verify', lane: 'check', phase: 'check', done: 3, total: 9 }); mk('stasis', 'STASIS', { state: 'done', type: 'verify', finished: Date.now(), result: { files: 900, missing: ['a'], changed: ['b', 'c'], settings: [] } }); jobs.push(true); });
  await p.click('nav button:has-text("Downloads")'); await p.waitForTimeout(500); await p.screenshot({ path: O + '/31-dl.png' });
  await p.click('.gi:has-text("Metro Exodus")'); await p.waitForTimeout(700); await p.screenshot({ path: O + '/32-g.png' });
  await p.click('nav button:has-text("Settings")'); await p.waitForTimeout(500); await p.screenshot({ path: O + '/33-set.png' });
  await app.evaluate(({ app }) => app.exit(0)).catch(() => {}); process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
