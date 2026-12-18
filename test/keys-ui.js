// Screenshots and key settings in the running app (Linux, Xvfb :77).
const { _electron } = require('playwright-core'); const fs = require('fs'), path = require('path'), { execSync } = require('child_process'); const R = '/tmp/fx', O = '/tmp/shots', D = R + '/shots-test';
(async () => {
  fs.rmSync(D, { recursive: true, force: true }); fs.rmSync(R + '/data-k', { recursive: true, force: true }); fs.cpSync(R + '/data', R + '/data-k', { recursive: true });
  const cfg = { ...(() => { try { return JSON.parse(fs.readFileSync(R + '/data-k/settings.json', 'utf8')); } catch { return {}; } })(), shotDir: D, shotKey: 'F9' }; delete cfg.keys; fs.writeFileSync(R + '/data-k/settings.json', JSON.stringify(cfg));
  const A = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', '--disable-gpu', '.'], env: { ...process.env, DISPLAY: ':77', UC_WINE: '/tmp/wp2', UC_TEST: '1', UC_DATA: R + '/data-k', UC_ROOT: R + '/GOG-Backup', UC_LIB: R + '/lib' } });
  const p = await A.firstWindow(); p.on('pageerror', e => console.log('PAGEERR', e.message)); p.on('console', m => m.type() === 'error' && !/404|ERR_/.test(m.text()) && console.log(m.text()));
  const keys = () => A.evaluate(() => global.__uc.lib.settings.keys), ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; };
  await p.waitForSelector('.cover', { timeout: 30000 });  console.log(JSON.stringify(await keys()), fs.readFileSync(R + '/data-k/settings.json', 'utf8').slice(0, 300)); ok('old F9 choice carried over', (await keys()).shot === 'F9' && !('shotKey' in await A.evaluate(() => global.__uc.lib.settings)));
  await p.keyboard.press('F9'); await p.waitForSelector('.toast:has-text("F9 takes a screenshot while")'); ok('pressing it with no game running explains itself', true);
  await p.click('nav button:has-text("Settings")'); const row = n => p.locator(`.keys li:has-text("${n}")`);
  const set = async (n, k) => { await row(n).locator('.key').click(); await p.waitForTimeout(250); await p.keyboard.press(k); await p.waitForTimeout(250); };
  await set('Take a screenshot', 'F12'); ok('F12 set', (await keys()).shot === 'F12');
  await set('Take a screenshot', 'w'); ok('plain letter refused with a reason', (await keys()).shot === 'F12' && /Games use that key/.test(await row('Take a screenshot').textContent())); await row('Take a screenshot').scrollIntoViewIfNeeded(); await p.screenshot({ path: O + '/60-keys.png' });
  await p.keyboard.press('Escape'); await set('Show UnderGOG', 'Control+Shift+U'); ok('combination set', (await keys()).show === 'Ctrl+Shift+U');
  await set('Take a screenshot', 'Control+f'); ok('same key twice refused', (await keys()).shot === 'F12'); await p.keyboard.press('Escape');
  await set('Search your games', 'F3'); await p.keyboard.press('F3'); ok('new search key works', await p.evaluate(() => document.activeElement.id === 'q'));
  await row('Show UnderGOG').locator('button:has-text("Turn off")').click(); await p.waitForTimeout(200); ok('turned off', (await keys()).show === '');
  const r = await A.evaluate(async () => { const g = global.__uc.lib.games[0]; global.__uc.lib.running.set(g.key, { key: g.key, title: g.title }); return global.__uc.capture(); });
  ok('picture saved: ' + (r.file || r.error), r.file && fs.statSync(r.file).size > 20000); await p.waitForTimeout(500);
  execSync(`import -display :77 -window root ${O}/61-saved.png || true`, { stdio: 'ignore' });
  fs.rmSync(D, { recursive: true, force: true }); fs.writeFileSync(D, 'in the way'); const b = await A.evaluate(() => global.__uc.capture()); ok('failure is reported: ' + b.error, !!b.error); await p.waitForTimeout(500); execSync(`import -display :77 -window root ${O}/62-failed.png || true`, { stdio: 'ignore' }); fs.rmSync(D);
  await A.evaluate(({ app }) => app.exit(0)).catch(() => {}); process.exit();
})().catch(e => { console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });
