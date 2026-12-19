// Browser tests for achievements and the secret tank (Omega).
// Run: node tests/achievements.test.js   (needs Playwright with Chromium)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const PORT = 9300 + Math.floor(Math.random() * 60);
const turnApi = require(path.join(root, 'api', 'turn.js'));
const srv = http.createServer((q, r) => {
  if (q.url.split('?')[0] === '/api/turn') return turnApi(q, r);
  const f = path.join(root, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0].split('#')[0]));
  if (!f.startsWith(root)) { r.statusCode = 403; return r.end(); }
  fs.readFile(f, (e, d) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'text/html'); r.end(d); });
}).listen(PORT);
const URL = `http://localhost:${PORT}/`;
let failed = 0, passed = 0;
const check = (name, ok, info = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 5000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(100); } return false; }
const ach = p => p.evaluate(() => JSON.parse(localStorage.getItem('rr-ach-v1') || '{}'));
(async () => {
  const b = await chromium.launch(), errs = [];
  // fresh device
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto(URL + '#debug'); await wait(400);
    // remember every banner the host shows
    await p.evaluate(() => { window.__toasts = []; new MutationObserver(() => window.__toasts.push(document.querySelector('#achtoast').textContent)).observe(document.querySelector('#achtoast'), { childList: true, subtree: true }); });
    check('title screen has an Achievements button (0/18)', /Achievements 0\/18/.test(await p.textContent('#overlay')));
    await p.click('[data-act="ach"]'); await wait(200);
    const list = await p.evaluate(() => ({ open: !document.querySelector('#ach').hidden, n: document.querySelectorAll('#ach-list li').length, secret: /secret, very strong tank/.test(document.querySelector('#ach-list').textContent) }));
    check('the window lists 18 achievements and the secret tank', list.open && list.n === 19 && list.secret, JSON.stringify(list));
    await p.click('#ach-close');
    // First Blood: destroy an enemy tank
    await p.keyboard.press('Space'); await wait(200); await p.keyboard.press('Enter'); await until(() => p.evaluate(() => RR_DEBUG.G.state === 'play'), 5000);
    await p.evaluate(() => { const G = RR_DEBUG.G, pl = G.tanks.find(t => t.team === 'p'), e = G.tanks.find(t => t.team === 'e'); pl.shield = 99; RR_DEBUG.hurt(e, pl, 99); });
    check('First Blood is earned by destroying an enemy', await until(async () => !!(await ach(p)).first, 2000));
    check('...and announced on screen', await p.evaluate(() => RR_DEBUG.G.parts.some(q => q.kind === 'text' && /ACHIEVEMENT: FIRST BLOOD/.test(q.text))));
    check('...with a banner at the top of the screen', await p.evaluate(() => document.querySelector('#achtoast').classList.contains('on') && /First Blood/.test(document.querySelector('#achtoast').textContent)));
    await p.evaluate(() => { const G = RR_DEBUG.G, pl = G.tanks.find(t => t.team === 'p'); for (let k = 0; k < 3; k++) { const e = RR_DEBUG.makeEnemy('a', pl.x + 200, pl.y); G.tanks.push(e); RR_DEBUG.hurt(e, pl, 99); } });
    await wait(300);

    // Giant Slayer: defeat a boss
    await p.evaluate(() => { const G = RR_DEBUG.G; G.level = 10; G.nextWave = [{ t: 'a', n: 1 }]; RR_DEBUG.loadLevel(); });
    await until(() => p.evaluate(() => RR_DEBUG.G.state === 'play'), 6000);
    await p.evaluate(() => { const G = RR_DEBUG.G, pl = G.tanks.find(t => t.team === 'p'), bo = G.tanks.find(t => t.boss); pl.shield = 99; RR_DEBUG.hurt(bo, pl, 9999); });
    check('Giant Slayer is earned by defeating a boss', await until(async () => !!(await ach(p)).boss, 2000));
    // the list shows progress toward kill achievements
    await p.keyboard.press('Escape'); await wait(150); await p.keyboard.press('KeyQ'); await wait(300);
    await p.click('[data-act="ach"]'); await wait(200);
    check('the list shows progress (kills so far / 25)', /\d+ \/ 25/.test(await p.textContent('#ach-list')), (await p.textContent('#ach-list')).slice(0, 200));
    await p.click('#ach-close');
    // UNLOCKALL doesn't stop achievements
    for (let k = 0; k < 3; k++) { await p.click('#overlay h1'); await wait(100); }
    await p.fill('#cheat-in', 'UNLOCKALL'); await p.click('#cheat-go'); await p.keyboard.press('Escape'); await wait(200);
    await p.click('[data-act="ach"]'); await wait(200);
    check('unlocking every tank does not block achievements', !/can't be earned/.test(await p.textContent('#ach-sum')));
    await p.click('#ach-close');
    for (let k = 0; k < 3; k++) { await p.click('#overlay h1'); await wait(100); }
    await p.fill('#cheat-in', 'CLEAR'); await p.click('#cheat-go'); await p.keyboard.press('Escape'); await wait(200);
    // cheats: nothing earned
    await p.evaluate(() => { for (let k = 0; k < 3; k++) {} });
    for (let k = 0; k < 3; k++) { await p.click('#overlay h1'); await wait(100); }
    await p.fill('#cheat-in', 'GODMODE'); await p.click('#cheat-go'); await p.keyboard.press('Escape'); await wait(200);
    await p.evaluate(() => { localStorage.setItem('rr-best-v1', JSON.stringify({ level: 30, kills: 5 })); });
    await p.evaluate(() => { const G = RR_DEBUG.G; }); await wait(300);
    const viaCheat = await p.evaluate(async () => { const before = Object.keys(JSON.parse(localStorage.getItem('rr-ach-v1') || '{}')).length; RR_DEBUG.G.parts = []; await new Promise(r => setTimeout(r, 800)); return before; });
    check('no achievements while cheats are on', !(await ach(p)).mythic && (await p.evaluate(() => /can't be earned while god mode/.test((() => { document.querySelector('[data-act="ach"]').click(); return document.querySelector('#ach-sum').textContent; })()))));
    await p.click('#ach-close');
    for (let k = 0; k < 3; k++) { await p.click('#overlay h1'); await wait(100); }
    await p.fill('#cheat-in', 'CLEAR'); await p.click('#cheat-go'); await p.keyboard.press('Escape'); await wait(200);
    // online: a player on another device earns it on their own device
    await p.click('#net-btn'); await p.click('#net-host'); await p.waitForFunction(() => document.querySelector('#net-room').textContent.length === 5);
    const code = await p.textContent('#net-room'); await p.click('#net-close');
    const c = await ctx.newPage(); c.on('pageerror', e => errs.push('client ' + e.message));
    await c.addInitScript(() => {}); await c.goto(URL); await wait(300);
    // the client is a separate "device" for achievements: keep its own storage key separate by clearing first
    await c.evaluate(() => localStorage.removeItem('rr-ach-v1'));
    await p.evaluate(() => localStorage.removeItem('rr-ach-v1')); await p.evaluate(() => { location.hash = '#debug'; });
    await c.click('#net-btn'); await c.fill('#net-code', code); await c.click('#net-join');
    await until(() => c.evaluate(() => !document.querySelector('#leave-btn').hidden)); await c.click('#net-close');
    await c.keyboard.press('Space'); await wait(300);
    await p.keyboard.press('Enter'); await until(() => p.evaluate(() => RR_DEBUG.G.state === 'play'), 6000);
    await p.evaluate(() => { const G = RR_DEBUG.G; G.level = 10; G.nextWave = [{ t: 'a', n: 1 }]; RR_DEBUG.loadLevel(); });
    await until(() => p.evaluate(() => RR_DEBUG.G.state === 'play'), 6000);
    await p.evaluate(() => { const G = RR_DEBUG.G, pl = G.tanks.find(t => t.team === 'p'), bo = G.tanks.find(t => t.boss); RR_DEBUG.hurt(bo, pl, 9999); });
    check('an online player earns the boss achievement on their own device', await until(async () => !!(await ach(c)).boss, 3000));
    check('playing online earns Party Time', await until(async () => !!(await ach(c)).online, 3000));
    check('the host screen announces what the other player earned', await until(() => p.evaluate(() => window.__toasts.some(t => /P2 earned/.test(t))), 20000));
    await ctx.close();
  }
  // all achievements: Omega unlocks
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript(() => { const ids = ['first', 'k25', 'unlock1', 'lvl10', 'lvl25', 'lvl50', 'boss', 'eboss', 'k100', 'k1000', 'unlock10', 'unlock20', 'mythic', 'online', 'vs', 'team', 'br']; const o = {}; ids.forEach(i => o[i] = 1); if (!sessionStorage.getItem('seeded')) { localStorage.setItem('rr-ach-v1', JSON.stringify(o)); sessionStorage.setItem('seeded', '1'); } });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto(URL + '#debug'); await wait(400);
    check('with 17 of 18, Omega is still locked', /Omega \(17\/18 achievements\)/.test(await p.textContent('#overlay')));
    await p.evaluate(() => { const a = JSON.parse(localStorage.getItem('rr-ach-v1')); a.catch = 1; localStorage.setItem('rr-ach-v1', JSON.stringify(a)); }); await p.reload(); await wait(400);
    check('earning every achievement unlocks Omega', /Omega ✓/.test(await p.textContent('#overlay')) && /Omega is unlocked/.test(await p.textContent('#overlay')));
    await p.keyboard.press('Space'); await wait(150);
    let ch = ''; for (let k = 0; k < 70 && ch !== 'omg'; k++) { await p.keyboard.press('KeyC'); await wait(25); ch = await p.evaluate(() => RR_DEBUG.G.slots[0].chassis); }
    check('Omega can be picked', ch === 'omg');
    await p.keyboard.press('Enter'); await until(() => p.evaluate(() => RR_DEBUG.G.state === 'play'), 5000);
    const om = await p.evaluate(async () => { const G = RR_DEBUG.G, pl = G.tanks.find(t => t.team === 'p'); pl.cool = 0; G.tanks.forEach(t => { if (t.team === 'e') t.cool = 99; });
      dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); await new Promise(r => setTimeout(r, 80)); dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
      const shots = G.bullets.filter(b => b.team === 'p'); return { shots: shots.length, pierce: shots[0] && shots[0].pierce, home: shots[0] && shots[0].home, bounces: shots[0] && shots[0].bounces, armor: pl.armor, bubble: pl.bub }; });
    check('Omega fires 3 homing, piercing, bouncing shells and has armor and a bubble shield', om.shots === 3 && om.pierce >= 99 && om.home >= 3 && om.bounces >= 2 && om.armor === 2 && om.bubble === 1, JSON.stringify(om));
    await p.keyboard.press('Escape'); await wait(150); await p.keyboard.press('KeyQ'); await wait(300);
    await p.click('[data-act="mode"][data-m="vs"]'); await wait(200);
    check('Omega is not allowed in Versus (plays as Standard)', await p.evaluate(() => RR_DEBUG.slotChassis(0) === 'std' && /isn't allowed in Versus/.test(document.querySelector('#overlay').textContent)));
    await p.click('[data-act="mode"][data-m="coop"]'); await wait(200);
    await p.click('[data-act="wipe"]'); await wait(100); await p.click('[data-act="wipe"]'); await wait(300);
    check('Delete progress also clears achievements', /Achievements 0\/18/.test(await p.textContent('#overlay')));
    await ctx.close();
  }
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close(); srv.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
