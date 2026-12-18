const { _electron } = require('playwright-core'); const fs = require('fs'); const R = '/tmp/fx', O = '/tmp/shots';
(async () => {
  for (const d of ['/data-s', '/data-c']) fs.rmSync(R + d, { recursive: true, force: true }); fs.cpSync(R + '/data', R + '/data-s', { recursive: true }); fs.rmSync(R + '/data-s/state.json');
  const env = { ...process.env, DISPLAY: ':77', UC_WINE: '/tmp/wp2', UC_TEST: '1', UC_POLL: '2500' }, shot = async (p, n) => { await p.waitForTimeout(400); await p.screenshot({ path: `${O}/${n}.png` }); };
  const hook = (p, t) => { p.on('pageerror', e => console.log(t, 'PAGEERR', e.message)); p.on('console', m => m.type() === 'error' && !/404|ERR_/.test(m.text()) && console.log(t, m.text())); };
  const S = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', '--disable-gpu', 'main/server-main.js'], env: { ...env, UC_DATA: R + '/data-s', UC_ROOT: R + '/GOG-Backup' } }); const s = await S.firstWindow(); hook(s, 'SRV');
  await s.waitForSelector('.code b'); await s.waitForTimeout(12000); await shot(s, '50-server'); const code = await s.textContent('.code b'); console.log('code', code, '|', await s.textContent('.srv section:nth-of-type(2)'));
  const C = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', '--disable-gpu', '.'], env: { ...env, UC_DATA: R + '/data-c' } }); const c = await C.firstWindow(); hook(c, 'CLI'); await C.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 820));
  await c.waitForSelector('.two'); await shot(c, '51-welcome'); await c.click('.two button:first-child'); await c.waitForSelector('.choices button', { timeout: 15000 }); await c.fill('.codebox', '111111'); await c.click('.modal .primary'); await c.waitForSelector('.modal .bad-t'); console.log('wrong code:', await c.textContent('.modal .bad-t')); await shot(c, '52-connect');
  await c.fill('.codebox', code); await c.click('.modal .primary'); await c.waitForSelector('.cover', { timeout: 20000 }); await c.waitForTimeout(6000); await shot(c, '53-client');
  await C.evaluate(() => { global.__uc.lib.settings.libraries = ['/tmp/fx/lib']; }); await c.click('.gi:has-text("Silence")'); await c.waitForSelector('#extras'); await c.click('.xmain:has-text("Soundtrack")'); await c.waitForTimeout(1800); console.log('music over network', await c.textContent('.p-t')); await c.click('.player .icon-btn:last-child');
  await c.click('.big.get'); await c.waitForSelector('.units'); await c.waitForTimeout(600); await c.click('.modal footer .primary'); await c.waitForSelector('.big.go', { timeout: 60000 }); console.log('installed from server');
  await shot(s, '54-server-busy'); await c.click('nav button:has-text("Settings")'); await shot(c, '55-settings');
  await S.evaluate(({ app }) => app.exit(0)).catch(() => {}); await c.waitForSelector('.off-pill', { timeout: 20000 }); await c.click('nav button:has-text("Library")'); await shot(c, '56-offline'); console.log('offline pill:', await c.textContent('.off-pill'));
  await C.evaluate(({ app }) => app.exit(0)).catch(() => {}); process.exit(0);
})().catch(e => { console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });
