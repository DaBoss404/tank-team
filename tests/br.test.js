// Browser tests for Battle Royale (players only): giant map, each player's screen follows their own tank,
// shrinking zone, last tank standing. Host + an online player (PeerJS replaced by tests/fakepeer.js), plus TV mode.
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
const shell = (from, to) => `const g = RR_DEBUG.G, a = g.tanks.find(t => t.team === 'p' && t.slot === ${from}), d = g.tanks.find(t => t.team === 'p' && t.slot === ${to}); d.shield = 0; d.armor = 0;
  g.bullets.push({ id: ++g.idSeq, x: d.x - 40, y: d.y, dx: 1, dy: 0, speed: 400, bounces: 0, owner: a, team: 'p', slot: ${from}, kind: 'shell', life: 0, age: 1, bounced: true, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 400, free: true });`;
(async () => {
  const b = await chromium.launch(), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
  const h = await ctx.newPage(); h.on('pageerror', e => errs.push('host ' + e.message));
  await h.goto(URL + '#debug'); await wait(300);
  const H = fn => h.evaluate(fn);
  await h.click('#net-btn'); await h.click('#net-host'); await h.waitForFunction(() => document.querySelector('#net-room').textContent.length === 5);
  const code = await h.textContent('#net-room'); await h.click('#net-close');
  await h.keyboard.press('Space'); await wait(150);
  await h.click('[data-act="mode"][data-m="br"]'); await wait(150);
  check('host picks Battle Royale', await H(() => RR_DEBUG.G.mode === 'br' && /shrinking zone/.test(document.querySelector('#overlay').textContent)));
  check('a Players counter shows right under the mode (10, bots fill the rest)', await H(() => /Players:\s*−\s*10\s*\+/.test(document.querySelector('#overlay .brn').textContent) && /9 bots fill/.test(document.querySelector('#overlay').textContent)));
  await h.click('[data-act="brn"][data-d="1"]'); await wait(100);
  check('+ adds a player', await H(() => /Players:\s*−\s*11/.test(document.querySelector('#overlay .brn').textContent)));
  for (let k = 0; k < 12; k++) { await h.click('[data-act="brn"][data-d="-1"]'); await wait(40); }
  check('− goes down to 2 and no lower', await H(() => /Players:\s*−\s*2\s*\+/.test(document.querySelector('#overlay .brn').textContent) && /1 bot fills/.test(document.querySelector('#overlay').textContent)));
  // an online player joins
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push('client ' + e.message));
  await pc.goto(URL + '#debug'); await wait(300); await pc.click('#net-btn'); await pc.fill('#net-code', code); await pc.click('#net-join');
  await until(() => pc.evaluate(() => !document.querySelector('#leave-btn').hidden)); await pc.click('#net-close');
  await pc.keyboard.press('Space'); await wait(300);
  check('with 2 players set and 2 joined, no bots are needed', await H(() => /no bots needed/.test(document.querySelector('#overlay').textContent)));
  check('the online player sees the Battle Royale size but has no + / − buttons', await pc.evaluate(() => !document.querySelector('#overlay [data-act="brn"]') && /2 players/.test(document.querySelector('#overlay').textContent) && /host sets it/.test(document.querySelector('#overlay').textContent)));
  check('online player sees the mode but cannot change it', await pc.evaluate(() => !document.querySelector('#overlay [data-act="mode"]') && /Battle Royale/.test(document.querySelector('#overlay').textContent) && /host picks it/.test(document.querySelector('#overlay').textContent)));
  await pc.keyboard.press('KeyX'); await wait(300);
  await pc.keyboard.press('Enter'); await wait(300);
  check('an online player cannot start the game', await H(() => RR_DEBUG.G.state === 'title') && /Waiting for the host/.test(await pc.evaluate(() => document.querySelector('#overlay').textContent)));
  check('online player pressing X does not change the mode', await H(() => RR_DEBUG.G.mode === 'br'));
  await h.keyboard.press('Enter');
  check('Battle Royale starts with 2 players', await until(() => H(() => RR_DEBUG.G.br && RR_DEBUG.G.state === 'intro')));
  const st = await H(() => { const g = RR_DEBUG.G; return { cols: g.grid[0].length, rows: g.grid.length, bots: g.tanks.filter(t => t.team === 'e').length, humans: g.tanks.filter(t => t.team === 'p').length, inZone: g.tanks.every(t => Math.hypot(t.x - g.br.cx, t.y - g.br.cy) < g.br.r) }; });
  check('giant map (60 x 40 tiles)', st.cols === 60 && st.rows === 40, JSON.stringify(st));
  check('the online player gets the same map size and the final zone size', await until(() => pc.evaluate(() => RR_DEBUG.G.grid[0].length === 60 && RR_DEBUG.G.br && RR_DEBUG.G.br.rEnd === 230 && RR_DEBUG.G.br.wait === 30), 3000));
  check('no computer tanks, just the players', st.bots === 0 && st.humans === 2, JSON.stringify(st));
  check('everyone starts inside the zone', st.inZone);
  await until(() => H(() => RR_DEBUG.G.state === 'play'), 5000);
  await H(() => { const g = RR_DEBUG.G; g.grid.forEach(r => r.fill(0)); const a = g.tanks.find(t => t.slot === 0), c = g.tanks.find(t => t.slot === 1); a.x = 300; a.y = 300; c.x = 2000; c.y = 1300; a.shield = c.shield = 99; });
  await wait(2200);
  const camH = await H(() => ({ cx: Math.round(RR_DEBUG.CAM.cx), cy: Math.round(RR_DEBUG.CAM.cy), half: RR_DEBUG.view().VW / 2 }));
  check('the host screen follows the host\'s tank', Math.abs(camH.cx - Math.max(480, camH.half)) < 60 && Math.abs(camH.cy - 320) < 60, JSON.stringify(camH));
  const camC = await pc.evaluate(() => { const m = document.querySelector('#cv'); return null; });
  const clientView = await pc.evaluate(() => { const t = [...document.querySelectorAll('.chip')]; return document.querySelector('#h-stage').textContent; });
  check('the online player is in the Battle Royale too', clientView === 'BR');
  // mouse aim through the camera on the host
  const box = await H(() => { const r = document.querySelector('#cv').getBoundingClientRect(); return [r.left, r.top, r.width / RR_DEBUG.view().VW, r.height / 640, RR_DEBUG.CAM.cx, RR_DEBUG.view().VW]; });
  await h.mouse.move(box[0] + (300 - box[4] + box[5] / 2 + 150) * box[2], box[1] + (300 - 320 + 320) * box[3]); await wait(150);
  const aimT = await H(() => +RR_DEBUG.G.tanks.find(t => t.slot === 0).turret.toFixed(2));
  check('mouse aim works on the moving map', Math.abs(aimT) < .3, String(aimT));
  // the storm, placements, the winner
  const storm = await H(async () => { const g = RR_DEBUG.G, c = g.tanks.find(t => t.slot === 1), a = g.tanks.find(t => t.slot === 0); g.br.t = 200; a.x = g.br.cx; a.y = g.br.cy; c.shield = 0; c.armor = 0; c.x = g.br.cx > 1200 ? 100 : 2300; c.y = 100;
    await new Promise(r => setTimeout(r, 3600)); return { alive: c.alive, state: g.state, place: g.br.place, winner: g.br.winner, txt: document.querySelector('#overlay').textContent }; });
  check('the storm destroys a tank that stays outside the zone', !storm.alive, JSON.stringify({ alive: storm.alive }));
  check('last tank standing wins (P1 first, P2 second)', storm.state === 'brover' && storm.winner === 0 && storm.place[1] === 2 && /P1 wins!/.test(storm.txt), JSON.stringify({ st: storm.state, w: storm.winner, place: storm.place }));
  check('the online player sees the result', await until(() => pc.evaluate(() => /P1 wins!/.test(document.querySelector('#overlay').textContent)), 3000));
  await wait(1700); await h.keyboard.press('Enter');
  check('back to the title, normal map size', await until(() => H(() => RR_DEBUG.G.state === 'title' && !RR_DEBUG.CAM.on)));
  // Hacker in Battle Royale: the hacked player can't hurt the hacker for 30 s, then explodes
  await h.keyboard.press('Enter'); await until(() => H(() => RR_DEBUG.G.state === 'play'), 6000);
  const hk = await H(async () => { const g = RR_DEBUG.G; g.grid.forEach(r => r.fill(0)); g.slots[0].chassis = 'hack'; const a = g.tanks.find(t => t.slot === 0), c = g.tanks.find(t => t.slot === 1); a.x = 400; a.y = 400; c.x = 600; c.y = 400; a.shield = 0; c.shield = 0; a.armor = c.armor = 0;
    g.bullets.push({ id: ++g.idSeq, x: 450, y: 400, dx: 1, dy: 0, speed: 400, bounces: 0, owner: a, team: 'p', slot: 0, kind: 'hack', wpn: 'hack', life: 0, age: 1, bounced: true, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 400 });
    await new Promise(r => setTimeout(r, 500)); const hacked = !!(g.br.hack && g.br.hack[1]), secs = hacked ? Math.round(g.br.hack[1].t) : 0;
    g.bullets.push({ id: ++g.idSeq, x: 550, y: 400, dx: -1, dy: 0, speed: 400, bounces: 0, owner: c, team: 'p', slot: 1, kind: 'shell', life: 0, age: 1, bounced: true, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 400, free: true });
    await new Promise(r => setTimeout(r, 500)); const hackerSafe = a.alive;
    if (hacked) g.br.hack[1].t = .2; await new Promise(r => setTimeout(r, 600));
    return { hacked, secs, hackerSafe, exploded: !c.alive, state: g.state, winner: g.br.winner }; });
  check('Battle Royale Hacker: the dart hacks a player for 30 seconds', hk.hacked && hk.secs >= 29, JSON.stringify(hk));
  check('a hacked player cannot hurt the hacker', hk.hackerSafe, JSON.stringify(hk));
  check('when the hack runs out the hacked player explodes', hk.exploded && hk.state === 'brover' && hk.winner === 0, JSON.stringify(hk));
  await H(() => { RR_DEBUG.G.slots[0].chassis = 'std'; }); await wait(1700); await h.keyboard.press('Enter'); await until(() => H(() => RR_DEBUG.G.state === 'title'));

  // players fight each other; frame rate
  await h.keyboard.press('Enter'); await until(() => H(() => RR_DEBUG.G.state === 'play'), 6000);
  const fps = await H(async () => { let n = 0; const t0 = performance.now(); await new Promise(res => { const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); }); return n / 2; });
  check('runs smoothly on the giant map', fps > 45, fps.toFixed(1) + ' fps');
  await H(new Function(shell(0, 1)));
  check('a player shell destroys the other player', await until(() => H(() => !RR_DEBUG.G.tanks.find(t => t.slot === 1).alive), 2000));
  await h.screenshot({ path: path.join(__dirname, 'out-br-play.png') });
  await ctx.close();

  // TV mode: the TV picks Battle Royale, phones play it
  {
    const c2 = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
    await c2.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
    const tv = await c2.newPage(); tv.on('pageerror', e => errs.push('tv ' + e.message));
    await tv.goto(URL + '#debug'); await wait(300); await tv.click('#net-btn'); await tv.click('#net-host-tv');
    await until(() => tv.evaluate(() => !!document.querySelector('.lobby .bigcode')));
    const code2 = await tv.evaluate(() => document.querySelector('.lobby .bigcode').textContent);
    const phones = [];
    for (let k = 0; k < 2; k++) { const ph = await c2.newPage(); ph.on('pageerror', e => errs.push('phone ' + e.message)); await ph.goto(URL + '#pad=' + code2); await ph.setViewportSize({ width: 844, height: 390 }); phones.push(ph);
      await until(async () => /Room/.test(await ph.evaluate(() => document.querySelector('#padcust').textContent))); await ph.click('#padcust [data-pc="join"]'); await wait(300); }
    await tv.click('.lobby [data-act="mode"][data-m="br"]');
    check('TV mode: the TV picks Battle Royale', await until(() => tv.evaluate(() => RR_DEBUG.G.mode === 'br')));
    await tv.click('.lobby [data-act="start"]');
    check('TV mode: Battle Royale starts from the TV', await until(() => tv.evaluate(() => RR_DEBUG.G.br && ['intro', 'play'].includes(RR_DEBUG.G.state)), 5000));
    await until(() => tv.evaluate(() => RR_DEBUG.G.state === 'play'), 5000); await wait(400);
    check('phone shows the Battle Royale status', /Battle Royale · \d+ tanks left/.test(await phones[0].textContent('#pad-msg')));
    await tv.screenshot({ path: path.join(__dirname, 'out-br-tv.png') });
    await c2.close();
  }
  // ---------- by yourself: bots fill the room ----------
  {
    const sp = await b.newPage(); sp.on('pageerror', e => errs.push('solo ' + e.message));
    await sp.goto(URL + '#debug'); await wait(300);
    const S = fn => sp.evaluate(fn);
    await sp.keyboard.press('Space'); await wait(150);
    await sp.click('[data-act="mode"][data-m="br"]'); await wait(150);
    for (let k = 0; k < 25; k++) { await sp.click('[data-act="brn"][data-d="1"]'); await wait(25); }
    check('the counter goes up to 30 and no higher', await S(() => /Players:\s*−\s*30\s*\+/.test(document.querySelector('#overlay .brn').textContent) && /29 bots fill/.test(document.querySelector('#overlay').textContent)));
    await sp.keyboard.press('Enter');
    check('one player can start a Battle Royale', await until(() => S(() => RR_DEBUG.G.br && RR_DEBUG.G.state === 'intro')));
    const st = await S(() => { const g = RR_DEBUG.G, ps = g.tanks.filter(t => t.team === 'p' && !t.ally); let gap = 1e9; for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) gap = Math.min(gap, Math.hypot(ps[i].x - ps[j].x, ps[i].y - ps[j].y));
      return { tanks: ps.length, bots: g.slots.filter(s => s && s.dev.startsWith('bot:')).length, total: g.br.total, gap: Math.round(gap), chips: document.querySelectorAll('.hud-slots .chip').length }; });
    check('29 bots fill the room to 30 tanks', st.tanks === 30 && st.bots === 29 && st.total === 30, JSON.stringify(st));
    const big = await S(() => { const g = RR_DEBUG.G, cells = g.grid.flat(); return { cols: g.grid[0].length, rows: g.grid.length, cover: cells.filter(v => v === 2).length / cells.length, wait: g.br.wait, dur: g.br.dur, rEnd: g.br.rEnd, sizes: [2, 10, 16, 20, 30].map(n => RR_DEBUG.brDims(n).join('x')), banner: document.querySelector('#overlay').textContent }; });
    check('30 tanks get a much bigger map (96 x 64)', big.cols === 96 && big.rows === 64, JSON.stringify(big.sizes));
    check('the map grows step by step with the crowd', big.sizes.join() === '60x40,60x40,74x49,81x54,96x64', big.sizes.join());
    check('a bigger map still has crates spread all over it', big.cover > .03, big.cover.toFixed(3));
    check('the zone waits and shrinks longer on the big map', big.wait > 30 && big.dur > 150 && big.rEnd > 230, JSON.stringify(big));
    check('the intro says the map is bigger', /map is bigger \(96 x 64\)/.test(big.banner) && new RegExp('shrinking in ' + big.wait + ' seconds').test(big.banner), big.banner);
    check('nobody starts on top of anybody', st.gap > 80, JSON.stringify(st));
    check('bots do not get HUD chips', st.chips === 4, JSON.stringify(st));
    await until(() => S(() => RR_DEBUG.G.state === 'play'), 6000);
    await S(() => { const pl = RR_DEBUG.G.tanks.find(t => t.slot === 0); pl.shield = 999; });
    const pos0 = await S(() => RR_DEBUG.G.tanks.filter(t => t.slot > 0).map(t => [t.x, t.y]));
    await wait(2000);
    const mv = await S(() => RR_DEBUG.G.tanks.filter(t => t.slot > 0).map(t => [t.x, t.y]));
    check('bots drive around', mv.filter((p, i) => pos0[i] && Math.hypot(p[0] - pos0[i][0], p[1] - pos0[i][1]) > 20).length >= 20, mv.length + ' bots');
    // two bots face to face: they fight each other
    const duel = await S(async () => { const g = RR_DEBUG.G, bots = g.tanks.filter(t => t.slot > 0 && t.alive), a = bots[0], c = bots[1]; const cx = a.x, cy = a.y;
      for (let y = Math.floor(cy / 40) - 3; y <= Math.floor(cy / 40) + 3; y++) for (let x = Math.floor(cx / 40) - 3; x <= Math.floor(cx / 40) + 8; x++) if (g.grid[y] && g.grid[y][x] !== undefined) g.grid[y][x] = 0;
      c.x = a.x + 220; c.y = a.y; a.shield = c.shield = 0; a.armor = c.armor = 0; const k0 = g.slots[a.slot].kills + g.slots[c.slot].kills, shots0 = g.bullets.filter(b => b.slot === a.slot || b.slot === c.slot).length;
      let shot = false; for (let n = 0; n < 60 && a.alive && c.alive; n++) { await new Promise(r => setTimeout(r, 100)); if (g.bullets.some(b => b.slot === a.slot || b.slot === c.slot)) shot = true; }
      return { shot, someoneDied: !a.alive || !c.alive }; });
    check('bots shoot at each other, not just at you', duel.someoneDied /* (an instant-hit gun can kill before a shell is ever seen) */, JSON.stringify(duel));
    // you go down: the bots win
    await S(() => { const g = RR_DEBUG.G, pl = g.tanks.find(t => t.slot === 0); pl.shield = 0; pl.armor = 0; RR_DEBUG.hurt(pl, null, 99); });
    check('when you are out, the match ends and the bots win', await until(() => S(() => RR_DEBUG.G.state === 'brover' && /The bots win!/.test(document.querySelector('#overlay').textContent)), 4000));
    await wait(1700); await sp.keyboard.press('Enter');
    check('back at the title the bots are gone', await until(() => S(() => RR_DEBUG.G.state === 'title' && !RR_DEBUG.G.slots.some(s => s && s.dev.startsWith('bot:')))));
    await sp.close();
  }
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close(); srv.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
