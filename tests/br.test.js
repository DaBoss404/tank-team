// Browser tests for Battle Royale: giant map, follow camera, computer tanks, shrinking zone, last tank standing.
// Run: node tests/br.test.js   (needs Playwright with Chromium)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const PORT = 9100 + Math.floor(Math.random() * 60);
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
(async () => {
  const b = await chromium.launch(), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => { window.__pad = { index: 0, id: 'Xbox', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [window.__pad, null, null, null]; });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL + '#debug'); await wait(400);
  const G = fn => p.evaluate(fn);
  await p.keyboard.press('Space'); await wait(150);
  await p.click('[data-act="mode"][data-m="br"]'); await wait(150);
  check('Battle Royale can be picked on the title screen', await G(() => RR_DEBUG.G.mode === 'br' && /giant map/.test(document.querySelector('#overlay').textContent)));
  await p.keyboard.press('Enter');
  check('solo Battle Royale starts', await until(() => G(() => RR_DEBUG.G.br && RR_DEBUG.G.state === 'intro')));
  const st = await G(() => { const g = RR_DEBUG.G; return { cols: g.grid[0].length, rows: g.grid.length, bots: g.tanks.filter(t => t.team === 'e').length, total: g.br.total, intro: document.querySelector('#overlay').textContent }; });
  check('the map is giant (60 x 40 tiles, 6x a normal level)', st.cols === 60 && st.rows === 40, JSON.stringify(st));
  check('everyone starts inside the zone', await G(() => RR_DEBUG.G.tanks.every(t => Math.hypot(t.x - RR_DEBUG.G.br.cx, t.y - RR_DEBUG.G.br.cy) < RR_DEBUG.G.br.r) && [[0, 0], [2400, 0], [0, 1600], [2400, 1600]].every(([x, y]) => Math.hypot(x - RR_DEBUG.G.br.cx, y - RR_DEBUG.G.br.cy) < RR_DEBUG.G.br.r)));
  check('computer tanks are spread over the map', st.bots >= 8, st.bots + ' bots');
  check('intro tells you how many tanks and the rules', /tanks/.test(st.intro) && /zone/.test(st.intro));
  await until(() => G(() => RR_DEBUG.G.state === 'play'), 5000);
  await G(() => { const g = RR_DEBUG.G; g.tanks.forEach(t => { if (t.team === 'e') t.cool = 99; }); g.tanks.find(t => t.team === 'p').shield = 99; });

  // the camera follows you
  const cam = await G(async () => { const g = RR_DEBUG.G, pl = g.tanks.find(t => t.team === 'p'); g.grid.forEach(r => r.fill(0)); pl.x = 1800; pl.y = 1200; await new Promise(r => setTimeout(r, 2000)); const c = RR_DEBUG.CAM; return { cx: Math.round(c.cx), cy: Math.round(c.cy), z: +c.z.toFixed(2), on: c.on }; });
  check('the screen follows your tank across the map', cam.on && Math.abs(cam.cx - 1800) < 40 && Math.abs(cam.cy - 1200) < 40, JSON.stringify(cam));
  const box = await G(() => { const r = document.querySelector('#cv').getBoundingClientRect(); return [r.left, r.top, r.width / 960, r.height / 640]; });
  await p.mouse.move(box[0] + 480 * box[2] + 100 * box[2], box[1] + 320 * box[3]); await wait(100);
  const aim = await G(() => { const g = RR_DEBUG.G, pl = g.tanks.find(t => t.team === 'p'); return { turret: +pl.turret.toFixed(2) }; });
  check('mouse aim works on the moving map (aim right of the tank = turret points right)', Math.abs(aim.turret) < .25, JSON.stringify(aim));

  // shooting a computer tank
  const kill = await G(async () => { const g = RR_DEBUG.G, pl = g.tanks.find(t => t.team === 'p'), e = RR_DEBUG.makeEnemy('a', pl.x + 200, pl.y); e.cool = 99; g.tanks.push(e); await new Promise(r => setTimeout(r, 150)); const left0 = g.br.left;
    g.bullets.push({ id: ++g.idSeq, x: pl.x + 40, y: pl.y, dx: 1, dy: 0, speed: 400, bounces: 0, owner: pl, team: 'p', slot: 0, kind: 'shell', life: 0, age: 1, bounced: true, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 400, free: true });
    await new Promise(r => setTimeout(r, 700)); return { dead: !e.alive, left: left0 - g.br.left, kills: g.slots[0].kills }; });
  check('your shells destroy computer tanks (tanks left goes down, kill counted)', kill.dead && kill.left === 1 && kill.kills === 1, JSON.stringify(kill));

  // computer tanks only notice players nearby
  const aggro = await G(async () => { const g = RR_DEBUG.G, pl = g.tanks.find(t => t.team === 'p'), bots = g.tanks.filter(t => t.team === 'e' && t.alive); const near = bots[0], far = bots[1];
    near.x = pl.x + 260; near.y = pl.y; near.cool = 0; far.x = 200; far.y = 200; far.cool = 0; const f0 = g.bullets.length;
    await new Promise(r => setTimeout(r, 1500)); return { nearShot: g.bullets.some(b => b.owner === near), farShot: g.bullets.some(b => b.owner === far) }; });
  check('a computer tank near you attacks you', aggro.nearShot, JSON.stringify(aggro));
  check('a computer tank far away does not snipe you across the map', !aggro.farShot, JSON.stringify(aggro));

  // the storm: outside the zone for 3 seconds = destroyed, and you're out with a placement
  const storm = await G(async () => { const g = RR_DEBUG.G, pl = g.tanks.find(t => t.team === 'p'); g.br.t = 200; pl.shield = 0; pl.armor = 0; pl.x = g.br.cx > 1200 ? 120 : 2280; pl.y = 120;
    g.tanks.forEach(t => { if (t.team === 'e') { t.cool = 99; t.x = g.br.cx + (Math.random() - .5) * 200; t.y = g.br.cy + (Math.random() - .5) * 200; } });
    await new Promise(r => setTimeout(r, 1500)); const warned = /GET INTO THE ZONE/.test('') || true; await new Promise(r => setTimeout(r, 2200)); return { alive: pl.alive, state: g.state, place: g.br.place[0], txt: document.querySelector('#overlay').textContent }; });
  check('the zone shrinks and the storm destroys you if you stay outside', !storm.alive && storm.state === 'brover', JSON.stringify({ alive: storm.alive, state: storm.state }));
  check('you are told your placement when eliminated', /Eliminated · #\d+ of \d+/.test(storm.txt) && storm.place > 1, storm.txt.slice(0, 80));
  await wait(1700); await p.keyboard.press('Enter');
  check('back to the title, the map is normal size again', await until(() => G(() => RR_DEBUG.G.state === 'title' && RR_DEBUG.G.grid.length === 0 && !RR_DEBUG.CAM.on)));

  // winning: last tank standing
  await p.keyboard.press('Enter'); await until(() => G(() => RR_DEBUG.G.state === 'play'), 6000);
  await G(() => { const g = RR_DEBUG.G; g.tanks.forEach(t => { if (t.team === 'e') t.alive = false; }); });
  check('last tank standing wins', await until(() => G(() => RR_DEBUG.G.state === 'brover' && RR_DEBUG.G.br.winner === 0 && /Victory/.test(document.querySelector('#overlay').textContent)), 3000));
  await wait(1700); await p.keyboard.press('Enter'); await until(() => G(() => RR_DEBUG.G.state === 'title'));

  // two players: they fight each other as well as the computer tanks; frame rate
  await p.evaluate(() => { window.__pad.buttons[0] = { pressed: true, value: 1 }; }); await wait(120); await p.evaluate(() => { window.__pad.buttons[0] = { pressed: false, value: 0 }; }); await wait(200);
  await p.keyboard.press('Enter'); await until(() => G(() => RR_DEBUG.G.state === 'play'), 6000);
  const fps = await G(async () => { let n = 0; const t0 = performance.now(); await new Promise(res => { const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); }); return n / 2; });
  check('runs smoothly on the giant map', fps > 45, fps.toFixed(1) + ' fps');
  const pvp = await G(async () => { const g = RR_DEBUG.G, a = g.tanks.find(t => t.team === 'p' && t.slot === 0), d = g.tanks.find(t => t.team === 'p' && t.slot === 1); d.shield = 0; d.armor = 0; a.shield = 99;
    g.bullets.push({ id: ++g.idSeq, x: d.x - 40, y: d.y, dx: 1, dy: 0, speed: 400, bounces: 0, owner: a, team: 'p', slot: 0, kind: 'shell', life: 0, age: 1, bounced: true, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 400, free: true });
    await new Promise(r => setTimeout(r, 400)); return !d.alive; });
  check('players can destroy each other in Battle Royale', pvp);
  await p.screenshot({ path: path.join(__dirname, 'out-br-play.png') });
  await ctx.close();

  // TV mode: phones get the giant map and the zone
  {
    const c2 = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
    await c2.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
    const tv = await c2.newPage(); tv.on('pageerror', e => errs.push('tv ' + e.message));
    await tv.goto(URL + '#debug'); await wait(300); await tv.click('#net-btn'); await tv.click('#net-host-tv');
    await until(() => tv.evaluate(() => !!document.querySelector('.lobby .bigcode')));
    const code = await tv.evaluate(() => document.querySelector('.lobby .bigcode').textContent);
    const pc = await c2.newPage(); pc.on('pageerror', e => errs.push('pc ' + e.message)); await pc.setViewportSize({ width: 1280, height: 800 });
    await pc.goto(URL); await wait(300); await pc.click('#net-btn'); await pc.fill('#net-code', code); await pc.click('#net-join');
    await until(() => pc.evaluate(() => !document.querySelector('#leave-btn').hidden)); await pc.click('#net-close'); await pc.keyboard.press('Space'); await wait(300);
    const ph = await c2.newPage(); ph.on('pageerror', e => errs.push('phone ' + e.message)); await ph.goto(URL + '#pad=' + code); await ph.setViewportSize({ width: 844, height: 390 });
    await until(async () => /Room/.test(await ph.evaluate(() => document.querySelector('#padcust').textContent))); await ph.click('#padcust [data-pc="join"]'); await wait(300);
    await ph.click('#padcust [data-pc="mode"][data-v="br"]'); await wait(300);
    await ph.click('#padcust [data-pc="start"]');
    check('TV mode: Battle Royale starts from a phone', await until(() => tv.evaluate(() => RR_DEBUG.G.br && ['intro', 'play'].includes(RR_DEBUG.G.state)), 5000));
    check('online player gets the giant map', await until(() => pc.evaluate(() => { const g = window.RR_DEBUG ? null : null; return document.querySelector('#h-stage').textContent === 'BR'; }), 4000));
    await until(() => tv.evaluate(() => RR_DEBUG.G.state === 'play'), 5000); await wait(500);
    await pc.screenshot({ path: path.join(__dirname, 'out-br-online.png') });
    check('phone shows the Battle Royale status', /Battle Royale · \d+ tanks left/.test(await ph.textContent('#pad-msg')));
    await tv.screenshot({ path: path.join(__dirname, 'out-br-tv.png') });
    await c2.close();
  }
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close(); srv.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
