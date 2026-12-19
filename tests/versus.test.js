// Browser tests for Versus mode: local players with a keyboard and a (simulated) controller, plus TV mode phones.
// Run: node tests/versus.test.js   (needs Playwright with Chromium)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const PORT = 9000 + Math.floor(Math.random() * 60);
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
const FAKE_PAD = () => { const mk = i => ({ index: i, id: 'Xbox Wireless Controller', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }); window.__pad = mk(0); window.__pad2 = mk(1); navigator.getGamepads = () => [window.__pad, window.__pad2, null, null]; };
(async () => {
  const b = await chromium.launch(), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(FAKE_PAD);
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL + '#debug'); await wait(400);
  const G = fn => p.evaluate(fn);
  const press = async n => { await p.evaluate(n => { window.__pad.buttons[n] = { pressed: true, value: 1 }; }, n); await wait(120); await p.evaluate(n => { window.__pad.buttons[n] = { pressed: false, value: 0 }; }, n); await wait(150); };
  const killsBefore = await p.evaluate(() => localStorage.getItem('rr-kills-v1'));

  // pick Versus, join two players, try to start alone first
  await p.keyboard.press('Space'); await wait(150);
  await p.keyboard.press('KeyX'); await wait(150);
  check('X switches the title screen to Versus', await G(() => RR_DEBUG.G.mode === 'vs' && /players fight each other/.test(document.querySelector('#overlay').textContent)));
  await p.keyboard.press('Enter'); await wait(200);
  check('Versus will not start with only 1 player', await G(() => RR_DEBUG.G.state === 'title' && /at least 2 players/.test(document.querySelector('#overlay').textContent)));
  await press(0); // controller joins as P2
  check('a controller joins as P2', await G(() => RR_DEBUG.G.slots.filter(Boolean).length === 2));
  await p.keyboard.press('Enter');
  check('Versus round 1 starts', await until(() => G(() => RR_DEBUG.G.state === 'intro' && /Round 1/.test(document.querySelector('#overlay').textContent))));
  const setup = await G(() => { const t = RR_DEBUG.G.tanks; const a = t.find(x => x.slot === 0 && x.team === 'p'), c = t.find(x => x.slot === 1 && x.team === 'p'); return { enemies: t.filter(x => x.team === 'e').length, apart: Math.round(Math.hypot(a.x - c.x, a.y - c.y)), ff: RR_DEBUG.G.ff }; });
  check('arena has no enemy tanks', setup.enemies === 0, JSON.stringify(setup));
  check('players start in opposite corners', setup.apart > 600, JSON.stringify(setup));
  check('friendly fire stays off in Versus unless you turn it on', setup.ff === false);
  await until(() => G(() => RR_DEBUG.G.state === 'play'), 4000);

  // your own shell can't hurt you (friendly fire off), but does with friendly fire on
  const ownShot = () => p.evaluate(async () => { const G = RR_DEBUG.G, a = G.tanks.find(x => x.team === 'p' && x.slot === 0 && !x.ally); a.shield = 0; a.armor = 0; G.grid.forEach(r => r.fill(0)); // the corner spawn can sit next to a wooden block
    G.bullets.push({ id: ++G.idSeq, x: a.x - 40, y: a.y, dx: 1, dy: 0, speed: 300, bounces: 0, owner: a, team: 'p', slot: 0, kind: 'shell', life: 0, age: 1, bounced: true, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 300, free: true });
    for (let k = 0; k < 8 && a.alive; k++) { a.shield = 0; await new Promise(r => setTimeout(r, 100)); } return a.alive; });
  check('your own bounced shell does not hurt you', await ownShot());
  check('...but it does with friendly fire on', await (async () => { await p.evaluate(() => { RR_DEBUG.G.ff = true; }); const alive = await ownShot(); await p.evaluate(() => { RR_DEBUG.G.ff = false; const G = RR_DEBUG.G, a = G.tanks.find(x => x.team === 'p' && x.slot === 0 && !x.ally); a.alive = true; G.state = 'play'; G.vs.wins = [0, 0, 0, 0]; }); return !alive; })());
  await wait(300); await p.evaluate(() => { const G = RR_DEBUG.G; G.state = 'play'; G.vs.wins = [0, 0, 0, 0]; G.vs.last = -1; });
  // P1 shoots P2: round goes to P1
  const shootAt = (from, to) => p.evaluate(([f, t]) => { RR_DEBUG.G.grid.forEach(r => r.fill(0)); const G = RR_DEBUG.G, a = G.tanks.find(x => x.team === 'p' && x.slot === f && !x.ally), c = G.tanks.find(x => x.team === 'p' && x.slot === t && !x.ally); c.shield = 0; c.armor = 0; a.shield = 99;
    const ang = Math.atan2(c.y - a.y, c.x - a.x); G.bullets.push({ id: ++G.idSeq, x: c.x - Math.cos(ang) * 40, y: c.y - Math.sin(ang) * 40, dx: Math.cos(ang), dy: Math.sin(ang), speed: 300, bounces: 0, owner: a, team: 'p', slot: f, kind: 'shell', life: 0, age: 1, bounced: true, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 300, free: true }); }, [from, to]);
  await shootAt(0, 1);
  check('a player shell destroys the other player', await until(() => G(() => RR_DEBUG.G.state === 'vsround'), 3000));
  check('round goes to P1', await G(() => RR_DEBUG.G.vs.wins[0] === 1 && /P1 wins the round/.test(document.querySelector('#overlay').textContent)));
  check('P1 gets a kill for it', await G(() => RR_DEBUG.G.slots[0].kills === 1));
  check('next round starts by itself', await until(() => G(() => RR_DEBUG.G.vs.round === 2 && ['intro', 'play'].includes(RR_DEBUG.G.state)), 5000));
  await until(() => G(() => RR_DEBUG.G.state === 'play'), 4000);

  // special weapons go after the other player: Tesla, Carrier drones, Hunter mines
  const special = async (chassis, setupJs, ms) => { await p.evaluate(([c, js]) => { const G = RR_DEBUG.G; G.slots[0].chassis = c; G.skSig = 'x' + Math.random();
      const a = G.tanks.find(x => x.team === 'p' && x.slot === 0 && !x.ally), d = G.tanks.find(x => x.team === 'p' && x.slot === 1 && !x.ally);
      G.grid.forEach(r => r.fill(0)); a.x = 300; a.y = 320; d.x = 520; d.y = 320; a.shield = 99; d.shield = 0; d.armor = 0; a.turret = 0; a.cool = 0; new Function('a', 'd', 'G', js)(a, d, G); }, [chassis, setupJs]);
    const ok = await until(() => G(() => RR_DEBUG.G.state === 'vsround'), ms);
    await until(() => G(() => RR_DEBUG.G.state === 'play'), 8000); return ok; };
  await p.evaluate(() => { RR_DEBUG.G.vs.target = 9; }); // keep the match going through the weapon checks
  check('too-strong tanks play as Standard in Versus (Prism, Swarm, Carrier, Hacker, Pulse...)', await p.evaluate(() => { const G = RR_DEBUG.G, keep = G.slots[0].chassis; const r = ['vet', 'iron', 'car', 'hack', 'pls', 'rst'].every(k => { G.slots[0].chassis = k; return RR_DEBUG.slotChassis(0) === 'std'; }) && ['m', 'k', 'fsh', 'hnt'].every(k => { G.slots[0].chassis = k; return RR_DEBUG.slotChassis(0) === k; }); G.slots[0].chassis = keep; return r; }));
  check('homing shells (Missile) chase the other player', await special('m', `a.turret = -0.6; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); setTimeout(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })), 100);`, 4000));
  check('the Fisherman reels the other player into its spikes', await special('fsh', `d.x = 600; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); setTimeout(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })), 100);`, 4000));
  check('Hunter mines crawl to the other player', await special('hnt', `G.mines.push({ x: 360, y: 320, owner: a, team: 'p', slot: 0, type: null, t: 2, fuse: 9, alive: true, beep: 0, rad: 46, hunt: 60 }); a.mines = 1;`, 6000));

  // play it out: first to 3
  await p.evaluate(() => { const G = RR_DEBUG.G; G.slots[0].chassis = 'std'; G.vs.target = 3; G.vs.wins = [0, 0, 0, 0]; });
  let guard = 0;
  while (guard++ < 8 && !(await G(() => RR_DEBUG.G.state === 'vsover'))) { await until(() => G(() => RR_DEBUG.G.state === 'play'), 8000); await shootAt(1, 0); await until(() => G(() => ['vsround', 'vsover'].includes(RR_DEBUG.G.state)), 3000); }
  const over = await G(() => ({ st: RR_DEBUG.G.state, wins: RR_DEBUG.G.vs.wins.slice(0, 2), txt: document.querySelector('#overlay').textContent }));
  check('first to 3 round wins is the champion', over.st === 'vsover' && Math.max(...over.wins) === 3 && /is the champion/.test(over.txt), JSON.stringify(over.wins));
  await wait(1700); await p.keyboard.press('Enter');
  check('after the match, back to the title (still Versus, friendly fire restored)', await until(() => G(() => RR_DEBUG.G.state === 'title' && RR_DEBUG.G.mode === 'vs' && RR_DEBUG.G.ff === false)));
  check('Versus kills never count toward unlocks', (await p.evaluate(() => localStorage.getItem('rr-kills-v1'))) === killsBefore);

  // ---------- Team mode ----------
  const press2 = async n => { await p.evaluate(n => { window.__pad2.buttons[n] = { pressed: true, value: 1 }; }, n); await wait(120); await p.evaluate(n => { window.__pad2.buttons[n] = { pressed: false, value: 0 }; }, n); await wait(150); };
  await p.keyboard.press('KeyX'); await wait(150);
  check('X switches Versus to Teams', await G(() => RR_DEBUG.G.mode === 'team' && /Team Red vs Team Blue/.test(document.querySelector('#overlay').textContent)));
  await press2(0); // a second controller joins as P3
  const tm0 = await G(() => [0, 1, 2].map(i => document.querySelectorAll('.slot')[i].textContent.match(/Team (Red|Blue)/)?.[1]));
  check('players start as P1 Red, P2 Blue, P3 Red', tm0.join() === 'Red,Blue,Red', tm0.join());
  await press2(3); // Y switches P3's team
  check('Y switches a player to the other team', await G(() => /Team Blue/.test(document.querySelectorAll('.slot')[2].textContent)));
  await p.keyboard.press('Enter');
  check('team match starts', await until(() => G(() => RR_DEBUG.G.vs && RR_DEBUG.G.vs.team && RR_DEBUG.G.state === 'intro')));
  const sides = await G(() => RR_DEBUG.G.tanks.filter(t => t.team === 'p' && !t.ally).map(t => [t.slot, t.x < 480 ? 'L' : 'R']).sort().map(x => x.join(':')).join(' '));
  check('teammates start on the same side (Red left, Blue right)', sides === '0:L 1:R 2:R', sides);
  await until(() => G(() => RR_DEBUG.G.state === 'play'), 4000);
  await shootAt(2, 1);
  await wait(400);
  check('no friendly fire: a teammate\'s shell passes through', await G(() => RR_DEBUG.G.tanks.some(t => t.team === 'p' && t.slot === 1 && t.alive)));
  await shootAt(0, 1); await wait(500);
  check('round goes on while a team still has a tank', await G(() => RR_DEBUG.G.state === 'play' && !RR_DEBUG.G.tanks.some(t => t.slot === 1 && t.alive)));
  await shootAt(0, 2);
  check('last team standing wins the round', await until(() => G(() => RR_DEBUG.G.state === 'vsround' && RR_DEBUG.G.vs.wins[0] === 1 && /Team Red wins the round/.test(document.querySelector('#overlay').textContent)), 3000));
  await p.evaluate(() => { RR_DEBUG.G.vs.wins[0] = 2; });
  await until(() => G(() => RR_DEBUG.G.state === 'play'), 8000);
  await shootAt(0, 1); await shootAt(0, 2);
  check('first team to 3 wins the match', await until(() => G(() => RR_DEBUG.G.state === 'vsover' && /Team Red wins the match/.test(document.querySelector('#overlay').textContent)), 3000));
  await wait(1700); await p.keyboard.press('Enter'); await until(() => G(() => RR_DEBUG.G.state === 'title'));

  // Co-op still works
  await p.click('[data-act="mode"][data-m="coop"]'); await wait(150); await p.keyboard.press('Enter');
  check('Co-op still starts with enemy tanks', await until(() => G(() => RR_DEBUG.G.mode === 'coop' && RR_DEBUG.G.tanks.some(t => t.team === 'e')), 4000));
  await ctx.close();

  // TV mode: a phone switches to Versus from its garage; both phones fight
  {
    const c2 = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
    await c2.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
    const tv = await c2.newPage(); tv.on('pageerror', e => errs.push('tv ' + e.message));
    await tv.goto(URL + '#debug'); await wait(300); await tv.click('#net-btn'); await tv.click('#net-host-tv');
    await until(() => tv.evaluate(() => !!document.querySelector('.lobby .bigcode')));
    const code = await tv.evaluate(() => document.querySelector('.lobby .bigcode').textContent);
    const phones = [];
    for (let k = 0; k < 2; k++) { const ph = await c2.newPage(); ph.on('pageerror', e => errs.push('phone ' + e.message)); await ph.goto(URL + '#pad=' + code); await ph.setViewportSize({ width: 844, height: 390 }); phones.push(ph);
      await until(async () => /Room/.test(await ph.evaluate(() => document.querySelector('#padcust').textContent))); await ph.click('#padcust [data-pc="join"]'); await wait(300); }
    check('TV mode: phones cannot change the mode (no mode buttons)', await phones[0].evaluate(() => !document.querySelector('#padcust [data-pc="mode"]') && /host picks the mode/.test(document.querySelector('#padcust').textContent)));
    await phones[0].evaluate(() => { window.__sent = true; });
    await tv.click('.lobby [data-act="mode"][data-m="vs"]');
    check('TV mode: the TV switches the game to Versus', await until(() => tv.evaluate(() => RR_DEBUG.G.mode === 'vs')));
    check('TV mode: phones see Versus', await until(() => phones[1].evaluate(() => /Mode · Versus/.test(document.querySelector('#padcust').textContent))));
    await tv.click('.lobby [data-act="mode"][data-m="team"]');
    check('TV mode: the TV switches to Teams; phone garages show team buttons', await until(() => phones[0].evaluate(() => !!document.querySelector('#padcust [data-pc="team"]'))));
    const t0 = await tv.evaluate(() => [RR_DEBUG.G.teams ? RR_DEBUG.G.teams[0] : 0, RR_DEBUG.G.teams ? RR_DEBUG.G.teams[1] : 1]);
    await phones[1].click('#padcust [data-pc="team"][data-v="0"]');
    check('TV mode: a phone switches its own team', await until(() => tv.evaluate(() => RR_DEBUG.G.teams && RR_DEBUG.G.teams[1] === 0)), JSON.stringify(t0));
    check('TV mode: Teams will not start with everyone on one team', await (async () => { await tv.click('.lobby [data-act="start"]'); await wait(400); return tv.evaluate(() => RR_DEBUG.G.state === 'title' && /Both teams need/.test(document.querySelector('#overlay').textContent)); })());
    await phones[1].click('#padcust [data-pc="team"][data-v="1"]'); await wait(300);
    await tv.click('.lobby [data-act="mode"][data-m="vs"]'); await wait(300);
    await tv.click('.lobby [data-act="start"]');
    check('TV mode: Versus match starts from the TV', await until(() => tv.evaluate(() => RR_DEBUG.G.vs && ['intro', 'play'].includes(RR_DEBUG.G.state)), 4000));
    check('TV mode: phones show the round', await until(() => phones[0].evaluate(() => /Versus round 1/.test(document.querySelector('#pad-msg').textContent)), 6000));
    await c2.close();
  }
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close(); srv.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
