// Up to 8 players in an online room (Co-op, Versus, Teams): bigger maps, more enemies, a follow camera.
// Run: node tests/eight.test.js   (needs Playwright with Chromium; PeerJS is replaced by tests/fakepeer.js)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const srv = http.createServer((q, r) => {
  const f = path.join(root, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0].split('#')[0]));
  fs.readFile(f, (e, d) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'text/html'); r.end(d); });
}).listen(0);
let failed = 0, passed = 0;
const check = (name, ok, info = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 5000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(100); } return false; }
(async () => {
  const URL = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch(), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  await ctx.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
  const tv = await ctx.newPage(); tv.on('pageerror', e => errs.push('tv ' + e.message));
  await tv.goto(URL + '#debug'); await wait(300);
  await tv.click('#net-btn'); await tv.click('#net-host-tv');
  await until(() => tv.evaluate(() => document.body.classList.contains('display')));
  const code = await tv.evaluate(() => document.querySelector('.lobby .bigcode').textContent);
  const phones = [];
  for (let k = 0; k < 9; k++) {
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('phone ' + e.message));
    await p.goto(URL + '#pad=' + code); await p.setViewportSize({ width: 844, height: 390 }); phones.push(p);
  }
  await Promise.all(phones.map(p => until(async () => (await p.textContent('#pad-title')).startsWith('Room'), 8000)));
  for (let k = 0; k < 9; k++) { await phones[k].click('#padcust [data-pc="join"]').catch(() => {}); await wait(150); }
  const n = await tv.evaluate(() => RR_DEBUG.G.slots.filter(Boolean).length);
  check('8 phones join an online Co-op room (P1-P8)', n === 8, n + ' joined');
  check('the 9th phone is told the game is full (8 players)', await until(() => phones[8].evaluate(() => /full \(8 players\)/.test(document.body.textContent)), 4000));
  check('the TV lobby shows 8 player cards', await tv.evaluate(() => document.querySelectorAll('.lobby .lslot.on').length === 8));
  // Co-op with 8: bigger map, more enemies, follow camera
  await tv.click('.lobby [data-act="start"]');
  await until(() => tv.evaluate(() => RR_DEBUG.G.state === 'play'), 8000);
  const co = await tv.evaluate(() => { const G = RR_DEBUG.G; return { w: G.grid[0].length, h: G.grid.length, players: G.tanks.filter(t => t.team === 'p' && !t.ally).length, enemies: G.tanks.filter(t => t.team === 'e').length, cam: RR_DEBUG.CAM.on,
    stuck: G.tanks.filter(t => t.team === 'p').some(t => G.grid[Math.floor(t.y / 40)][Math.floor(t.x / 40)] !== 0) }; });
  await wait(1500); await tv.screenshot({ path: process.env.SHOT || path.join(__dirname, 'out-eight-coop.png') });
  check('8-player Co-op uses a bigger map (36 x 24)', co.w === 36 && co.h === 24, JSON.stringify(co));
  check('all 8 tanks spawn on open ground', co.players === 8 && !co.stuck, JSON.stringify(co));
  check('there are more enemies than a level normally has', co.enemies >= 6, JSON.stringify(co));
  check('the camera follows the action on the big map', co.cam);
  check('phones see the big map too', await until(() => phones[0].evaluate(() => document.body.classList.contains('padmode')), 2000));
  check('the HUD shows chips for P1-P8', await tv.evaluate(() => document.querySelectorAll('.hud-slots .chip').length === 8));
  // back to the lobby and play Teams 4 v 4
  await tv.evaluate(() => { RR_DEBUG.G.state = 'paused'; }); await wait(200);
  await phones[0].evaluate(() => { }); await tv.evaluate(() => { const G = RR_DEBUG.G; G.state = 'gameover'; }); await wait(200);
  await tv.evaluate(() => { const G = RR_DEBUG.G; G.state = 'title'; G.tanks = []; }); await wait(300);
  await tv.click('.lobby [data-act="mode"][data-m="team"]'); await wait(200);
  check('the host can switch to Teams with 8 players', await tv.evaluate(() => RR_DEBUG.G.mode === 'team'));
  await tv.evaluate(() => { const G = RR_DEBUG.G; G.teams = Array.from({ length: 30 }, (_, k) => k % 2); });
  await tv.click('.lobby [data-act="start"]');
  await until(() => tv.evaluate(() => RR_DEBUG.G.state === 'play'), 8000);
  const tm = await tv.evaluate(() => { const G = RR_DEBUG.G, ps = G.tanks.filter(t => t.team === 'p' && !t.ally);
    const pos = ps.map(t => [Math.round(t.x), Math.round(t.y), t.slot % 2]); let minGap = 1e9; for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) minGap = Math.min(minGap, Math.hypot(pos[i][0] - pos[j][0], pos[i][1] - pos[j][1]));
    const left = pos.filter(p => p[2] === 0).every(p => p[0] < G.grid[0].length * 40 / 2), right = pos.filter(p => p[2] === 1).every(p => p[0] > G.grid[0].length * 40 / 2);
    return { n: ps.length, minGap: Math.round(minGap), left, right, enemies: G.tanks.filter(t => t.team === 'e').length }; });
  check('Teams 4 v 4: 8 tanks, nobody spawns on top of anybody', tm.n === 8 && tm.minGap > 60, JSON.stringify(tm));
  check('Teams 4 v 4: Red starts on the left, Blue on the right, no enemy tanks', tm.left && tm.right && tm.enemies === 0, JSON.stringify(tm));
  // Versus free-for-all with 8
  await tv.evaluate(() => { const G = RR_DEBUG.G; G.state = 'title'; G.tanks = []; G.vs = null; }); await wait(300);
  await tv.click('.lobby [data-act="mode"][data-m="vs"]'); await wait(200);
  await tv.click('.lobby [data-act="start"]');
  await until(() => tv.evaluate(() => RR_DEBUG.G.state === 'play'), 8000);
  const vs = await tv.evaluate(() => { const ps = RR_DEBUG.G.tanks.filter(t => t.team === 'p' && !t.ally); let minGap = 1e9; for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) minGap = Math.min(minGap, Math.hypot(ps[i].x - ps[j].x, ps[i].y - ps[j].y)); return { n: ps.length, minGap: Math.round(minGap) }; });
  check('Versus with 8: everyone starts in a different spot', vs.n === 8 && vs.minGap > 150, JSON.stringify(vs));
  // a local game (not online) still has 4 slots
  const solo = await b.newPage(); solo.on('pageerror', e => errs.push('solo ' + e.message)); await solo.goto(URL + '#debug'); await wait(300);
  check('a game on one computer still has 4 player slots', await solo.evaluate(() => document.querySelectorAll('#overlay .slot').length === 4));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${passed} passed, ${failed} failed`); await b.close(); srv.close(); process.exit(failed ? 1 : 0);
})();
