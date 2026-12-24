// Browser tests for the newer tanks: each one is spawned in a real level and checked for its special behavior.
// Run: node tests/tanks.test.js   (needs Playwright with Chromium)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const PORT = 8930 + Math.floor(Math.random() * 60);
const srv = http.createServer((q, r) => {
  const f = path.join(root, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0].split('#')[0]));
  if (!f.startsWith(root)) { r.statusCode = 403; return r.end(); }
  fs.readFile(f, (e, d) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'text/html'); r.end(d); });
}).listen(PORT);
let failed = 0, passed = 0;
const check = (name, ok, info = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };
(async () => {
  const b = await chromium.launch(), errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.on('pageerror', e => errs.push(e.message));
  await p.goto(`http://localhost:${PORT}/#debug`); await p.waitForTimeout(300);
  await p.keyboard.press('Space'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  // set up an open arena with one enemy of the given type; returns after `ms` with whatever `probe` reports
  const arena = (type, setup, probe, ms = 3000) => p.evaluate(async ([type, setup, probe, ms]) => {
    const G = RR_DEBUG.G; G.state = 'play'; G.bullets = []; G.mines = []; G.strikes = []; G.portals = []; G.grid.forEach(r => r.fill(0));
    G.tanks = G.tanks.filter(t => t.team === 'p' && !t.ally && !t.half); const pl = G.tanks[0]; pl.alive = true; pl.x = 200; pl.y = 320; pl.shield = 0; pl.armor = 0; pl.empT = 0; pl.pullT = 0;
    const e = RR_DEBUG.makeEnemy(type, 600, 320); e.cool = 99; G.tanks.push(e);
    const spare = RR_DEBUG.makeEnemy('a', 900, 600); spare.cool = 99; spare.spec = Object.assign({}, spare.spec, { speed: 0 }); G.tanks.push(spare);
    const ctx = { G, pl, e, spare, data: {} };
    new Function('ctx', setup)(ctx);
    const t0 = performance.now();
    while (performance.now() - t0 < ms) { await new Promise(r => setTimeout(r, 50)); if (G.state !== 'play' && G.state !== 'fail') G.state = 'play'; new Function('ctx', 'ctx.tick && ctx.tick(ctx)')(ctx); }
    return new Function('ctx', probe)(ctx);
  }, [type, setup, probe, ms]);
  await p.evaluate(() => { RR_DEBUG.G.slots[0].chassis = 'std'; });

  // Hunter (enemy): its mines crawl toward you, and a shell sets one off
  let r = await arena('hnt', `ctx.e.ai.mineT = 0; ctx.e.spec = Object.assign({}, ctx.e.spec); ctx.pl.shield = 99;`,
    `const m = ctx.G.mines.find(m => m.hunt); return m ? { hunt: m.hunt, dx: Math.round(600 - m.x) } : null;`, 3500);
  check('Hunter lays crawling mines that move toward you', r && r.hunt > 0 && r.dx > 20, JSON.stringify(r));
  r = await p.evaluate(async () => { const G = RR_DEBUG.G, m = G.mines.find(m => m.hunt); if (!m) return null; const pl = G.tanks.find(t => t.team === 'p'); const a = Math.atan2(m.y - pl.y, m.x - pl.x);
    G.bullets.push({ id: ++G.idSeq, x: m.x - Math.cos(a) * 26, y: m.y - Math.sin(a) * 26, dx: Math.cos(a), dy: Math.sin(a), speed: 300, bounces: 0, owner: pl, team: 'p', slot: 0, kind: 'shell', life: 0, age: 1, bounced: true, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 300, free: true });
    await new Promise(r => setTimeout(r, 500)); return m.alive; });
  check('shooting a Hunter mine sets it off', r === false);

  // Rewind: jumps back when a shell is about to hit it
  r = await arena('rwd', `ctx.e.ai.rwT = 0; ctx.e.spec = Object.assign({}, ctx.e.spec, { speed: 60 }); ctx.pl.shield = 99;`, `return null;`, 3200);
  r = await p.evaluate(async () => { const G = RR_DEBUG.G, e = G.tanks.find(t => t.type === 'rwd'), pl = G.tanks.find(t => t.team === 'p'); e.ai.rwT = 0; const x0 = e.x, y0 = e.y, back = e.ai.hist && e.ai.hist[0];
    G.bullets.push({ id: ++G.idSeq, x: e.x - 100, y: e.y, dx: 1, dy: 0, speed: 260, bounces: 0, owner: pl, team: 'p', slot: 0, kind: 'shell', life: 0, age: 1, bounced: true, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 260, free: true });
    await new Promise(r => setTimeout(r, 700)); return { alive: e.alive, moved: Math.round(Math.hypot(e.x - x0, e.y - y0)), hadHistory: !!back }; });
  check('Rewind jumps back in time to dodge a shell', r.alive && r.moved > 30 && r.hadHistory, JSON.stringify(r));

  // Sticky Bomb: sticks to you, then explodes
  r = await arena('stk', `const G = ctx.G, e = ctx.e, pl = ctx.pl; G.bullets.push({ id: ++G.idSeq, x: 400, y: 320, dx: -1, dy: 0, speed: 200, bounces: 0, owner: e, team: 'e', slot: -1, kind: 'sticky', life: 0, age: 1, bounced: false, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 200 }); ctx.tick = c => { const s = c.G.bullets.find(b => b.kind === 'sticky'); if (s && s.on) c.data.stuck = true; };`,
    `return { stuck: !!ctx.data.stuck, alive: ctx.pl.alive };`, 3200);
  check('Sticky Bomb sticks to you and then blows you up', r.stuck && !r.alive, JSON.stringify(r));
  r = await arena('stk', `const G = ctx.G, e = ctx.e; G.grid[7][8] = 1; G.bullets.push({ id: ++G.idSeq, x: 400, y: 300, dx: -1, dy: 0, speed: 200, bounces: 0, owner: e, team: 'e', slot: -1, kind: 'sticky', life: 0, age: 1, bounced: false, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 200 }); ctx.pl.y = 520; ctx.tick = c => { const s = c.G.bullets.find(b => b.kind === 'sticky'); if (s && s.stuckT !== undefined && !s.on) c.data.wall = true; };`,
    `return { wall: !!ctx.data.wall, gone: !ctx.G.bullets.some(b => b.kind === 'sticky') };`, 2600);
  check('Sticky Bomb sticks to walls and explodes there', r.wall && r.gone, JSON.stringify(r));

  // Bulldozer: blade blocks shells from the front, it shoves you, and plows crates
  r = await arena('blz', `const G = ctx.G, e = ctx.e, pl = ctx.pl; e.turret = Math.PI; e.x = 400; G.grid[8][7] = 2; pl.shield = 99;
    G.bullets.push({ id: ++G.idSeq, x: 300, y: 320, dx: 1, dy: 0, speed: 300, bounces: 1, owner: pl, team: 'p', slot: 0, kind: 'shell', life: 0, age: 1, bounced: true, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 300, free: true });`,
    `return { alive: ctx.e.alive };`, 600);
  check('Bulldozer blade blocks shells from the front', r.alive, JSON.stringify(r));
  r = await arena('blz', `const G = ctx.G, e = ctx.e, pl = ctx.pl; e.x = 300; e.y = 320; pl.x = 250; pl.y = 320; pl.shield = 99; G.grid[8][9] = 2; ctx.data.px = pl.x;`,
    `return { pushed: Math.round(Math.abs(ctx.pl.x - ctx.data.px) + Math.abs(ctx.pl.y - 320)), crate: ctx.G.grid[8][9] };`, 4500);
  check('Bulldozer shoves you around', r.pushed > 3, JSON.stringify(r)); // how far varies a lot with where the AI drives

  // EMP: jams your gun
  r = await arena('emp', `const G = ctx.G, e = ctx.e, pl = ctx.pl; G.bullets.push({ id: ++G.idSeq, x: 400, y: 320, dx: -1, dy: 0, speed: 300, bounces: 0, owner: e, team: 'e', slot: -1, kind: 'emp', life: 0, age: 1, bounced: false, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 300 });`,
    `return { jam: ctx.pl.empT > 0, alive: ctx.pl.alive };`, 1000);
  check('EMP jams your gun instead of destroying you', r.jam && r.alive, JSON.stringify(r));
  r = await p.evaluate(async () => { const G = RR_DEBUG.G, pl = G.tanks.find(t => t.team === 'p'); pl.cool = 0; const n0 = G.bullets.filter(b => b.team === 'p').length;
    dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); await new Promise(r => setTimeout(r, 120)); dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })); await new Promise(r => setTimeout(r, 60));
    return G.bullets.filter(b => b.team === 'p').length - n0; });
  check('a jammed tank cannot fire', r === 0, r + ' shells');

  // Smoke: a cloud that hides you from enemy aim
  r = await arena('smk', `ctx.e.ai.smT = 0; ctx.pl.shield = 99; ctx.pl.x = 450;`, `const z = ctx.G.strikes.find(s => s.smoke); return { smoke: !!z };`, 1200);
  check('Smoke drops a smoke cloud', r.smoke);
  r = await arena('a', `ctx.pl.shield = 99; ctx.G.strikes.push({ x: ctx.pl.x, y: ctx.pl.y, t: 9, team: 'e', r: 95, smoke: true }); ctx.e.cool = 0; ctx.e.x = 500; ctx.tick = c => { c.e.cool = Math.min(c.e.cool, .3); if (c.G.bullets.some(b => b.team === 'e')) c.data.shot = true; };`,
    `return { shot: !!ctx.data.shot };`, 2500);
  check('enemies still aim and shoot at you inside smoke', r.shot, JSON.stringify(r));

  // Portal: opens two portals and shoots through them; shells come out the other side
  r = await arena('prt', `ctx.e.ai.ptT = 0; ctx.e.cool = 0; ctx.pl.shield = 99; ctx.tick = c => { if ((c.G.portals || []).length) c.data.portal = true; for (const b of c.G.bullets) if (b.team === 'e' && b.portT) c.data.through = true; };`,
    `return { portal: !!ctx.data.portal, through: !!ctx.data.through };`, 3500);
  check('Portal opens a pair of portals', r.portal, JSON.stringify(r));
  check('Portal shoots through its portals', r.through, JSON.stringify(r));

  // Glue: puddles slow you to about half speed
  r = await arena('glu', `const G = ctx.G, e = ctx.e, pl = ctx.pl; G.bullets.push({ id: ++G.idSeq, x: 400, y: 320, dx: -1, dy: 0, speed: 300, bounces: 0, owner: e, team: 'e', slot: -1, kind: 'goo', wpn: 'glue', life: 0, age: 1, bounced: false, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 300 });`,
    `return { puddle: ctx.G.strikes.some(s => s.glue), alive: ctx.pl.alive };`, 800);
  check('Glue leaves a sticky puddle (and does not destroy you)', r.puddle && r.alive, JSON.stringify(r));
  const speed = async glue => p.evaluate(async glue => { const G = RR_DEBUG.G, pl = G.tanks.find(t => t.team === 'p'); G.strikes = glue ? [{ x: 200, y: 320, t: 9, team: 'e', r: 200, glue: true }] : []; pl.x = 200; pl.y = 320; pl.body = 0;
    dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' })); await new Promise(r => setTimeout(r, 500)); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD' })); return pl.x - 200; }, glue);
  const fast = await speed(false), slow = await speed(true);
  check('Glue puddle slows you to about half speed', slow < fast * .6 && slow > 5, `${Math.round(fast)}px vs ${Math.round(slow)}px`);

  // Grappler: hooks you and pulls you in
  r = await arena('grp', `ctx.e.ai.hkT = 0; ctx.pl.x = 280; ctx.data.x = ctx.pl.x; ctx.tick = c => { if (c.pl.pullT > 0) c.data.hooked = true; };`,
    `return { hooked: !!ctx.data.hooked, pulled: Math.round(ctx.pl.x - ctx.data.x) };`, 2200);
  check('Grappler hooks you and pulls you toward it', r.hooked && r.pulled > 60, JSON.stringify(r));

  // Fisherman (playable): the line reels an enemy into the spikes
  await p.evaluate(() => { RR_DEBUG.G.slots[0].chassis = 'fsh'; });
  r = await arena('a', `const pl = ctx.pl; pl.shield = 99; pl.turret = 0; pl.cool = 0; ctx.e.x = 520; ctx.e.y = 320; ctx.e.spec = Object.assign({}, ctx.e.spec, { speed: 0 });
    dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })), 100);
    ctx.tick = c => { if (c.e.pullT > 0) c.data.hooked = true; };`, `return { hooked: !!ctx.data.hooked, dead: !ctx.e.alive };`, 3000);
  check('Fisherman line hooks an enemy and reels it into the spikes', r.hooked && r.dead, JSON.stringify(r));
  r = await arena('a', `const G = ctx.G, pl = ctx.pl; pl.shield = 99; pl.turret = 0; pl.cool = 0; const ts = 960 / G.grid[0].length; for (const c of [Math.floor(400 / ts), Math.floor(700 / ts)]) G.grid.forEach(row => row[c] = 1);
    ctx.e.x = 900; ctx.e.y = 320; ctx.e.spec = Object.assign({}, ctx.e.spec, { speed: 0 }); ctx.data.t0 = performance.now();
    dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })), 100);
    ctx.tick = c => { if (c.e.pullT > 0 && !c.data.hooked) c.data.hooked = performance.now() - c.data.t0; if (!c.e.alive && !c.data.dead) c.data.dead = performance.now() - c.data.t0; };`, `return { hooked: Math.round(ctx.data.hooked || 0), dead: Math.round(ctx.data.dead || 0) };`, 3000);
  check('Fisherman casts over two walls, 700px away, and reels the catch over them fast', r.hooked > 0 && r.dead > 0 && r.dead - r.hooked < 1500, JSON.stringify(r));
  r = await arena('a', `const G = ctx.G, pl = ctx.pl; pl.shield = 99; pl.turret = Math.PI; pl.cool = 0; ctx.e.x = 600; ctx.e.y = 560; ctx.e.spec = Object.assign({}, ctx.e.spec, { speed: 0 }); const ts = 960 / G.grid[0].length; G.grid.forEach(row => row[Math.floor(100 / ts)] = 1);
    dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })), 100);
    ctx.tick = c => { const h = c.G.bullets.find(b => b.alive && b.kind === 'hook'); if (h) { c.data.seen = true; if (h.bounced) c.data.bounced = true; c.data.maxX = Math.max(c.data.maxX || 0, h.x); c.data.minX = Math.min(c.data.minX ?? 999, h.x); } else if (c.data.seen) c.data.gone = true; };`,
    `return { bounced: !!ctx.data.bounced, minX: Math.round(ctx.data.minX), maxX: Math.round(ctx.data.maxX), gone: !!ctx.data.gone };`, 3600);
  check('Fisherman line flies over walls, bounces off the edge of the map once, crosses the whole map, then stops', r.bounced && r.minX < 45 && r.maxX > 900 && r.gone, JSON.stringify(r));
  { const bx = await p.evaluate(() => { const r = document.querySelector('#cv').getBoundingClientRect(); return [r.left, r.top, r.width / 960, r.height / 640]; }); await p.mouse.move(bx[0] + 20 * bx[2], bx[1] + 320 * bx[3]); }
  r = await arena('a', `const pl = ctx.pl; pl.shield = 99; pl.turret = Math.PI; ctx.e.x = 236; ctx.e.y = 320; ctx.e.spec = Object.assign({}, ctx.e.spec, { speed: 0 });`, `return { dead: !ctx.e.alive };`, 800);
  check('Fisherman spikes only work on the front (an enemy behind is safe)', !r.dead, JSON.stringify(r));
  await p.evaluate(() => { RR_DEBUG.G.slots[0].chassis = 'std'; });
  // Devourer: the grapple pulls a tank in and eats it; fire spits it back out as a huge shell
  const press = code => `dispatchEvent(new KeyboardEvent('keydown', { code: '${code}' })); setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { code: '${code}' })), 100);`;
  { const r = await p.evaluate(() => { const r = document.querySelector('#cv').getBoundingClientRect(); return [r.left + r.width * .95, r.top + r.height / 2]; }); await p.mouse.move(r[0], r[1]); } // aim right
  await p.evaluate(() => { const s = RR_DEBUG.G.slots[0]; s.chassis = 'eat'; s.belly = []; s.absorb = ''; });
  r = await arena('c', `const pl = ctx.pl; pl.turret = 0; pl.shield = 99; pl.grabCd = 0; ctx.e.x = 340; ctx.e.y = 320; ctx.e.spec = Object.assign({}, ctx.e.spec, { speed: 0 }); ${press('KeyE')}
    ctx.tick = c => { if (c.e.pullT > 0 && c.e.grabbed) c.data.grabbed = true; const g = c.G.bullets.find(b => b.kind === 'grab'); if (g) c.data.claw = [Math.round(g.x), Math.round(g.y), Math.round(c.pl.x), Math.round(c.pl.turret*100), c.e.shield, c.e.alive]; };`,
    `return { claw: !!ctx.data.claw, grabbed: !!ctx.data.grabbed, dead: !ctx.e.alive, belly: (ctx.G.slots[0].belly || []).length };`, 1500);
  check('Devourer: the mine button fires a grapple that grabs a nearby tank', r.claw && r.grabbed, JSON.stringify(r));
  check('Devourer: the grabbed tank is pulled in and eaten (1 in the belly)', r.dead && r.belly === 1, JSON.stringify(r));
  r = await arena('c', `const pl = ctx.pl; pl.turret = 0; pl.shield = 99; pl.grabCd = 0; ctx.e.x = 560; ctx.e.y = 320; ctx.e.spec = Object.assign({}, ctx.e.spec, { speed: 0 }); ${press('KeyE')}
    ctx.tick = c => { if (c.e.pullT > 0) c.data.grabbed = true; };`, `return { grabbed: !!ctx.data.grabbed, alive: ctx.e.alive };`, 1200);
  check('Devourer: the grapple is short (a tank 360px away is out of reach)', !r.grabbed && r.alive, JSON.stringify(r));
  r = await arena('a', `const pl = ctx.pl; pl.turret = 0; pl.shield = 99; pl.cool = 0; ctx.G.slots[0].belly = ['#ff0000']; ctx.e.x = 480; ctx.e.y = 320; ctx.e.spec = Object.assign({}, ctx.e.spec, { speed: 0 });
    const e2 = RR_DEBUG.makeEnemy('a', 560, 320); e2.cool = 99; e2.spec = Object.assign({}, e2.spec, { speed: 0 }); ctx.G.tanks.push(e2); ctx.e2 = e2; ${press('Space')}
    ctx.tick = c => { const b = c.G.bullets.find(b => b.kind === 'tank'); if (b) { c.data.shot = true; c.data.col = b.col; } };`,
    `return { shot: !!ctx.data.shot, col: ctx.data.col, belly: ctx.G.slots[0].belly.length, killed: [ctx.e.alive, ctx.e2.alive].filter(a => !a).length };`, 1800);
  check('Devourer: fire spits out the eaten tank (in its color) and empties that spot', r.shot && r.col === '#ff0000' && r.belly === 0, JSON.stringify(r));
  check('Devourer: the spat-out tank smashes through 2 tanks in a row', r.killed === 2, JSON.stringify(r));
  r = await arena('a', `const pl = ctx.pl; pl.turret = 0; pl.shield = 99; pl.cool = 0; ctx.G.slots[0].belly = []; ctx.e.x = 700; ${press('Space')}`,
    `return { shots: ctx.G.bullets.filter(b => b.owner === ctx.pl).length };`, 600);
  check('Devourer: with an empty belly there is no gun', r.shots === 0, JSON.stringify(r));
  r = await arena('c', `const pl = ctx.pl; pl.turret = 0; pl.shield = 99; pl.grabCd = 0; ctx.G.slots[0].belly = Array(6).fill('#123456'); ctx.e.x = 340; ctx.e.y = 320; ctx.e.spec = Object.assign({}, ctx.e.spec, { speed: 0 }); ${press('KeyE')}
    ctx.tick = c => { if (c.G.bullets.some(b => b.kind === 'grab')) c.data.claw = true; };`, `return { claw: !!ctx.data.claw, belly: ctx.G.slots[0].belly.length, alive: ctx.e.alive };`, 900);
  check('Devourer: holds up to 6 (no grapple when the belly is full)', !r.claw && r.belly === 6 && r.alive, JSON.stringify(r));
  // Mimic: the grapple pulls a tank in, destroys it and steals its ability
  await p.evaluate(() => { const s = RR_DEBUG.G.slots[0]; s.chassis = 'abs'; s.belly = []; s.absorb = ''; });
  r = await arena('c', `const pl = ctx.pl; pl.turret = 0; pl.shield = 99; pl.grabCd = 0; ctx.e.x = 340; ctx.e.y = 320; ctx.e.spec = Object.assign({}, ctx.e.spec, { speed: 0 }); ${press('KeyE')}`,
    `const ch = RR_DEBUG.chassisOf(ctx.pl); return { dead: !ctx.e.alive, absorb: ctx.G.slots[0].absorb, kind: ch.kind, grab: ch.grab };`, 1500);
  check('Mimic: grabs a Hornet, destroys it and steals its rockets', r.dead && r.absorb === 'c' && r.kind === 'rocket', JSON.stringify(r));
  check('Mimic: keeps its grapple on the mine button after stealing', r.grab === 'absorb', JSON.stringify(r));
  r = await arena('a', `const pl = ctx.pl; pl.turret = 0; pl.shield = 99; pl.cool = 0; ctx.e.x = 700; ${press('Space')} ctx.tick = c => { const b = c.G.bullets.find(b => b.owner === c.pl); if (b) c.data.kind = b.kind; };`, `return { kind: ctx.data.kind };`, 700);
  check('Mimic: now fires the stolen gun', r.kind === 'rocket', JSON.stringify(r));
  r = await arena('fsh', `const pl = ctx.pl; pl.turret = 0; pl.shield = 99; pl.grabCd = 0; ctx.e.x = 340; ctx.e.y = 320; ctx.e.cool = 99; ctx.e.ai.hkT = 99; ctx.e.spec = Object.assign({}, ctx.e.spec, { speed: 0, hook: 0 }); ${press('KeyE')} ctx.tick = c => { if (c.G.bullets.some(b => b.kind === 'grab')) c.data.claw = 1; if (c.e.grabbed) c.data.gr = 1; c.data.ex = Math.round(c.e.x); c.data.cd = c.pl.grabCd; c.data.ab = c.G.slots[0].absorb; };`,
    `return { dead: !ctx.e.alive, absorb: ctx.G.slots[0].absorb, fish: !!RR_DEBUG.chassisOf(ctx.pl).fish, d: ctx.data };`, 1500);
  check('Mimic: stealing again swaps the ability (Fisherman)', r.dead && r.absorb === 'fsh' && r.fish, JSON.stringify(r));
  r = await arena('a', `const pl = ctx.pl; pl.turret = 0; pl.shield = 0; pl.armor = 0; RR_DEBUG.hurt(pl, null, 9);`, `return { absorb: ctx.G.slots[0].absorb, ch: RR_DEBUG.chassisOf(ctx.pl).kind || 'shell' };`, 200);
  check('Mimic: loses the stolen ability when destroyed', r.absorb === '' && r.ch === 'shell', JSON.stringify(r));
  await p.evaluate(() => { const s = RR_DEBUG.G.slots[0]; s.chassis = 'std'; s.absorb = ''; s.belly = []; });

  // Fisherman (enemy): hooks you and reels you into its spikes
  r = await arena('fsh', `ctx.e.ai.hkT = 0; ctx.pl.x = 330; ctx.tick = c => { if (c.pl.pullT > 0) c.data.hooked = true; };`, `return { hooked: !!ctx.data.hooked, alive: ctx.pl.alive };`, 3500);
  check('enemy Fisherman reels you into its spikes', r.hooked && !r.alive, JSON.stringify(r));

  // Hacker (elite): a hacked enemy fights for you, then self-destructs
  await p.evaluate(() => { RR_DEBUG.G.slots[0].chassis = 'hack'; });
  r = await arena('a', `const G = ctx.G, pl = ctx.pl, e = ctx.e; e.spec = Object.assign({}, e.spec, { speed: 0 }); e.x = 400; ctx.spare.x = 700; ctx.spare.y = 320; ctx.spare.cool = 99; pl.shield = 99; pl.turret = 0; pl.cool = 0;
    G.bullets.push({ id: ++G.idSeq, x: 300, y: 320, dx: 1, dy: 0, speed: 300, bounces: 0, owner: pl, team: 'p', slot: 0, kind: 'hack', wpn: 'hack', life: 0, age: 1, bounced: true, alive: true, trailT: 0, pierce: 0, hitIds: [], base: 300 });
    ctx.tick = c => { if (c.e.hacked > 0) c.data.hacked = true; if (c.G.bullets.some(b => b.owner === c.e && b.team === 'p')) c.data.fought = true; };`,
    `return { hacked: !!ctx.data.hacked, fought: !!ctx.data.fought, spareAlive: ctx.spare.alive };`, 4000);
  check('Hacker dart turns an enemy to your side', r.hacked, JSON.stringify(r));
  check('a hacked enemy shoots at other enemies', r.fought, JSON.stringify(r));
  r = await p.evaluate(async () => { const G = RR_DEBUG.G, e = G.tanks.find(t => t.hacked > 0); if (!e) return 'none'; e.hacked = .2; await new Promise(r => setTimeout(r, 500)); return e.alive; });
  check('a hacked enemy self-destructs when the hack ends', r === false, String(r));
  await p.evaluate(() => { RR_DEBUG.G.slots[0].chassis = 'std'; });

  // unlock rules and catalog
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close(); srv.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
