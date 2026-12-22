// Browser tests for menu details: scroll position kept when menus redraw, and the voice volume boost.
// Run: node tests/ui.test.js   (needs Playwright with Chromium)
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const PORT = 9200 + Math.floor(Math.random() * 60);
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
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), errs = [];
  // 1. title screen on a phone: scroll down, change your color, stay where you were
  {
    const ctx = await b.newContext({ ...devices['iPhone 13 landscape'] });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto(URL + '#debug'); await wait(400);
    await p.evaluate(() => { const b = document.querySelector('#t-a'); for (const t of ['pointerdown', 'pointerup']) b.dispatchEvent(new PointerEvent(t, { pointerId: 3, bubbles: true })); }); await wait(300);
    await p.evaluate(() => { const b = document.querySelector('#t-a'); b.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 3, bubbles: true })); setTimeout(() => b.dispatchEvent(new PointerEvent('pointerup', { pointerId: 3, bubbles: true })), 150); }); await wait(500);
    const can = await p.evaluate(() => { const pn = document.querySelector('#overlay .panel'); return pn.scrollHeight > pn.clientHeight; });
    await p.evaluate(() => { document.querySelector('#overlay .panel').scrollTop = 60; }); await wait(100);
    await p.evaluate(() => document.querySelector('[data-act="col"][data-d="1"]').click()); await wait(400);
    const y = await p.evaluate(() => document.querySelector('#overlay .panel').scrollTop);
    check('title menu keeps its scroll position when you change your color', can && y >= 50, `scrollTop ${y}`);
    await ctx.close();
  }
  // 2. phone garage: scroll down to the tank list, pick something, stay where you were
  {
    const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
    await ctx.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
    await ctx.addInitScript(() => { try { localStorage.setItem('rr-best-v1', JSON.stringify({ level: 50, kills: 2000 })); } catch (e) {} });
    const tv = await ctx.newPage(); tv.on('pageerror', e => errs.push('tv ' + e.message));
    await tv.goto(URL + '#debug'); await wait(300); await tv.click('#net-btn'); await tv.click('#net-host-tv');
    await until(() => tv.evaluate(() => !!document.querySelector('.lobby .bigcode')));
    const code = await tv.evaluate(() => document.querySelector('.lobby .bigcode').textContent);
    const ph = await ctx.newPage(); ph.on('pageerror', e => errs.push('phone ' + e.message)); await ph.goto(URL + '#pad=' + code); await ph.setViewportSize({ width: 390, height: 664 });
    await until(async () => /Room/.test(await ph.evaluate(() => document.querySelector('#padcust').textContent))); await ph.click('#padcust [data-pc="join"]'); await wait(400);
    await ph.evaluate(() => { document.querySelector('#padcust').scrollTop = 700; }); await wait(150);
    const before = await ph.evaluate(() => document.querySelector('#padcust').scrollTop);
    await ph.evaluate(() => { const b = [...document.querySelectorAll('#padcust .tk:not([data-locked])')].pop(); b.click(); }); await wait(500);
    await ph.evaluate(() => document.querySelector('#padcust .pchip[data-pc="trail"][data-v="3"]').click()); await wait(500);
    const after = await ph.evaluate(() => document.querySelector('#padcust').scrollTop);
    check('phone garage keeps its scroll position when you pick a tank or trail', before > 300 && Math.abs(after - before) < 5, `${before} -> ${after}`);
    await ctx.close();
  }
  // 3. voice volume: louder settings route the voice through a boost; 100% plays it directly
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto(URL + '#debug'); await wait(300);
    await p.click('#net-btn'); await wait(200);
    check('online panel has a voice volume setting (default 200%)', await p.evaluate(() => !!document.querySelector('#net-vvol [data-vol="2"].sel')));
    const r = await p.evaluate(async () => {
      document.body.click(); const D = RR_DEBUG; await new Promise(r => setTimeout(r, 100));
      const AC2 = new AudioContext(); const osc = AC2.createOscillator(), dst = AC2.createMediaStreamDestination(); osc.connect(dst); osc.start();
      D.NET.voice = true; D.playStream('friend', dst.stream); await new Promise(r => setTimeout(r, 100));
      const g = D.NET.vgain.friend, el = D.NET.audio.friend, out = { boosted: g ? +g.gain.gain.value.toFixed(2) : null, elMuted: el.muted };
      document.querySelector('#net-vvol [data-vol="1"]').click(); await new Promise(r => setTimeout(r, 100));
      out.at100 = { gain: g ? +g.gain.gain.value.toFixed(2) : null, elMuted: el.muted };
      document.querySelector('#net-vvol [data-vol="3"]').click(); out.at300 = +D.NET.vgain.friend.gain.gain.value.toFixed(2);
      D.NET.voice = false; D.routeVoice('friend'); out.off = { gain: +D.NET.vgain.friend.gain.gain.value.toFixed(2) };
      return out; });
    check('at 200% the voice plays through a 2x boost', r.boosted === 2 && r.elMuted === true, JSON.stringify(r));
    check('at 100% the voice plays directly, no boost', r.at100.gain === 0 && r.at100.elMuted === false, JSON.stringify(r.at100));
    check('300% is a 3x boost', r.at300 === 3, JSON.stringify(r));
    check('voice off: silent', r.off.gain === 0, JSON.stringify(r.off));
    await ctx.close();
  }
  // 4. friendly fire: only the host sets it
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
    const h = await ctx.newPage(); h.on('pageerror', e => errs.push('host ' + e.message));
    await h.goto(URL + '#debug'); await wait(300); await h.click('#net-btn'); await h.click('#net-host');
    await h.waitForFunction(() => document.querySelector('#net-room').textContent.length === 5);
    const code = await h.textContent('#net-room'); await h.click('#net-close');
    const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push('client ' + e.message));
    await pc.goto(URL); await wait(300); await pc.click('#net-btn'); await pc.fill('#net-code', code); await pc.click('#net-join');
    await until(() => pc.evaluate(() => !document.querySelector('#leave-btn').hidden)); await pc.click('#net-close');
    await pc.keyboard.press('Space'); await wait(300);
    await pc.keyboard.press('KeyF'); await wait(400);
    check('an online player pressing F does not change friendly fire', !(await h.evaluate(() => RR_DEBUG.G.ff)));
    check('online players see friendly fire but cannot click it', await pc.evaluate(() => !document.querySelector('#overlay [data-act="ff"]') && /host sets it/.test(document.querySelector('#overlay').textContent)));
    await h.keyboard.press('Space'); await wait(150); await h.keyboard.press('KeyF'); await wait(400);
    check('the host turns friendly fire on', await h.evaluate(() => RR_DEBUG.G.ff));
    check('online players see the host\'s setting', await until(() => pc.evaluate(() => /Friendly fire: On/.test(document.querySelector('#overlay').textContent))));
    await ctx.close();
  }
  {
    const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
    await ctx.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
    const tv = await ctx.newPage(); tv.on('pageerror', e => errs.push('tv ' + e.message));
    await tv.goto(URL + '#debug'); await wait(300); await tv.click('#net-btn'); await tv.click('#net-host-tv');
    await until(() => tv.evaluate(() => !!document.querySelector('.lobby .bigcode')));
    const code = await tv.evaluate(() => document.querySelector('.lobby .bigcode').textContent);
    const ph = await ctx.newPage(); ph.on('pageerror', e => errs.push('phone ' + e.message)); await ph.goto(URL + '#pad=' + code); await ph.setViewportSize({ width: 844, height: 390 });
    await until(async () => /Room/.test(await ph.evaluate(() => document.querySelector('#padcust').textContent))); await ph.click('#padcust [data-pc="join"]'); await wait(400);
    check('phone garage shows friendly fire with no button to change it', await ph.evaluate(() => !document.querySelector('#padcust [data-pc="ff"]') && /The host sets it/.test(document.querySelector('#padcust').textContent)));
    await tv.click('.lobby [data-act="ff"]');
    check('TV mode: the TV turns friendly fire on', await until(() => tv.evaluate(() => RR_DEBUG.G.ff)));
    check('phones see it', await until(() => ph.evaluate(() => /Friendly fire · On/.test(document.querySelector('#padcust').textContent))));
    await ctx.close();
  }
  // ---------- wide laptop screen: the game fills the width; click the title parade ----------
  {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const w = await ctx.newPage(); w.on('pageerror', e => errs.push('wide ' + e.message));
    await w.goto(URL + '#debug'); await wait(500);
    const box = await w.evaluate(() => { const r = document.querySelector('#cv').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
    const v = await w.evaluate(() => RR_DEBUG.view());
    check('wide screen: the game fills (almost) the whole width', box.w > 1366 * .95 && v.VW > 960, JSON.stringify([box, v.VW]));
    check('wide screen: there is a Full screen button', await w.evaluate(() => !document.querySelector('#fs-btn').hidden));
    // mouse at the middle of the screen = middle of the map
    await w.mouse.move(box.l + box.w / 2, box.t + box.h / 2); await wait(100);
    const m = await w.evaluate(() => RR_DEBUG.view());
    check('wide screen: the mouse points at the right spot on the map', Math.abs(m.mx - 480) < 4 && Math.abs(m.my - 320) < 4, JSON.stringify(m));
    // put a parade tank on the left table area and click it
    await w.evaluate(() => { const t = RR_DEBUG.parade[0]; t.x = -60; t.dead = 0; });
    const tank = await w.evaluate(() => { const t = RR_DEBUG.parade[0], v = RR_DEBUG.view(); return { x: t.x + v.off[0], y: t.y + v.off[1], VW: v.VW }; });
    const sx = box.l + tank.x / tank.VW * box.w, sy = box.t + tank.y / 640 * box.h;
    await w.evaluate(() => { RR_DEBUG.parade[0].x = -60; }); await w.mouse.move(sx, sy); await wait(60);
    check('title parade: the cursor becomes a pointer over a tank', await w.evaluate(() => document.querySelector('#cv').style.cursor === 'pointer'));
    await w.evaluate(() => { RR_DEBUG.parade[0].x = -60; }); await w.mouse.click(sx, sy); await wait(100);
    check('title parade: clicking a tank blows it up', await w.evaluate(() => RR_DEBUG.parade[0].dead > 0 && RR_DEBUG.paradeBooms.length > 0));
    check('title parade: the blown-up tank comes back', await until(() => w.evaluate(() => !(RR_DEBUG.parade[0].dead > 0)), 6000));
    check('title parade: clicking does not join a player', await w.evaluate(() => !RR_DEBUG.G.slots.some(Boolean)));
    await ctx.close();
  }
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close(); srv.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
