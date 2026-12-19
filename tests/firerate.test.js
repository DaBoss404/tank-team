// Pause screen: type a number to set your bullets per second.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, m, i = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m + (i ? '  — ' + i : '')); };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split(/[?#]/)[0]); const f = path.join(root, u === '/' ? 'index.html' : u); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html' : 'text/javascript' }); r.end(d); } }); }).listen(0);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`http://localhost:${srv.address().port}/#debug`); await wait(400);
  await p.keyboard.press('Space'); await wait(200); await p.keyboard.press('Enter');
  await p.waitForFunction(() => RR_DEBUG.G.state === 'play', null, { timeout: 6000 });
  const prep = () => p.evaluate(() => { const G = RR_DEBUG.G; G.grid.forEach(r => r.fill(0)); G.tanks = G.tanks.filter(t => t.team === 'p'); const e = RR_DEBUG.makeEnemy('a', 900, 600); e.cool = 99; e.spec = Object.assign({}, e.spec, { speed: 0 }); G.tanks.push(e); const pl = G.tanks[0]; pl.x = 300; pl.y = 320; pl.shield = 99; pl.cool = 0; G.bullets = []; });
  const shots = async ms => { await prep(); await p.mouse.move(640, 100);
    return p.evaluate(async ms => { const G = RR_DEBUG.G, seen = new Set();
      dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); const t0 = performance.now();
      while (performance.now() - t0 < ms) { G.bullets.forEach(b => b.team === 'p' && seen.add(b.id)); await new Promise(r => setTimeout(r, 16)); }
      dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })); return seen.size; }, ms); };
  const normal = await shots(1000);
  await p.keyboard.press('Escape'); await wait(200);
  ok(await p.evaluate(() => RR_DEBUG.G.state === 'paused'), 'Escape pauses');
  ok(/Fire rate/.test(await p.textContent('#overlay')), 'pause screen explains the fire rate option');
  await p.keyboard.press('Digit2'); await p.keyboard.press('Digit0'); await wait(200);
  ok(/20 per second/.test(await p.textContent('#overlay')), 'typing 2 then 0 sets 20 per second', (await p.textContent('#overlay')).slice(-160));
  ok(await p.evaluate(() => RR_DEBUG.G.slots[0].rps === 20), 'the setting is on your slot');
  await p.keyboard.press('Enter'); await wait(300);
  const fast = await shots(1000);
  ok(fast >= 14 && fast <= 24, 'holding fire shoots about 20 bullets in a second', `normal ${normal}, now ${fast}`);
  await p.keyboard.press('Escape'); await wait(200);
  await p.keyboard.press('Digit0'); await wait(100);
  ok(/Now: normal/.test(await p.textContent('#overlay')) && !(await p.evaluate(() => RR_DEBUG.G.slots[0].rps)), '0 goes back to normal');
  await wait(1600); await p.keyboard.press('Digit3'); await wait(100); await p.keyboard.press('Backspace'); await wait(100);
  ok(/Now: normal/.test(await p.textContent('#overlay')), 'Backspace clears it');
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); srv.close(); process.exit(fail ? 1 : 0);
})();
