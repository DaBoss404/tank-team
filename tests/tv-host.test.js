// Browser tests for offline play, Host & Play, and the display-only TV host with four phone controllers.
// Run: node tests/tv-host.test.js   (needs Playwright with Chromium; PeerJS is replaced by tests/fakepeer.js)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const PORT = 8830 + Math.floor(Math.random() * 100);
const turnApi = require(path.join(root, 'api', 'turn.js'));
const accountApi = require(path.join(root, 'api', 'account.js'));
const srv = http.createServer((q, r) => {
  if (q.url.split('?')[0] === '/api/turn') return turnApi(q, r); // the real function, as Vercel runs it (no relay keys set here)
  if (q.url.split('?')[0] === '/api/account') return accountApi(q, r); // no database here: accounts are off, as on a site without one
  const f = path.join(root, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0].split('#')[0]));
  if (!f.startsWith(root)) { r.statusCode = 403; return r.end(); }
  fs.readFile(f, (e, d) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'text/html'); r.end(d); });
}).listen(PORT);
const URL = `http://localhost:${PORT}/`;
let failed = 0, passed = 0;
const check = (name, ok, info = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));
// on-screen controller helpers (pointer events, as a finger would send)
const ptr = (p, sel, type, dx, dy, id) => p.evaluate(([sel, type, dx, dy, id]) => { const el = document.querySelector(sel), r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: r.left + r.width / 2 + dx, clientY: r.top + r.height / 2 + dy, bubbles: true, cancelable: true, pointerType: 'touch' })); }, [sel, type, dx, dy, id]);
const tap = async (p, sel) => { await ptr(p, sel, 'pointerdown', 0, 0, 9); await wait(130); await ptr(p, sel, 'pointerup', 0, 0, 9); await wait(200); };
const G = (p, fn, arg) => p.evaluate(fn, arg);
const state = p => G(p, () => RR_DEBUG.G.state);
const slots = p => G(p, () => RR_DEBUG.G.slots.map(s => s && s.dev));
async function until(fn, ms = 4000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(100); } return false; }

(async () => {
  const b = await chromium.launch();
  const errs = [];
  const watch = (p, n) => { p.on('pageerror', e => errs.push(n + ': ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(n + ': ' + m.text()); }); return p; };

  // ---------- 1. offline play ----------
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const p = watch(await ctx.newPage(), 'offline');
    await p.goto(URL + '#debug'); await wait(300);
    await p.keyboard.press('Space'); await wait(150);
    check('offline: keyboard joins P1', (await slots(p))[0] === 'kb');
    await p.keyboard.press('Enter'); await wait(300);
    check('offline: game starts', ['intro', 'play'].includes(await state(p)));
    await ctx.close();
  }

  // ---------- 1b. cheats in normal play ----------
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const p = watch(await ctx.newPage(), 'cheats');
    await p.goto(URL + '#debug'); await wait(300);
    for (let k = 0; k < 3; k++) { await p.click('#overlay h1'); await wait(100); }
    await p.fill('#cheat-in', 'UNLOCKALL'); await p.click('#cheat-go'); await p.keyboard.press('Escape'); await wait(200);
    const txt = () => p.evaluate(() => document.querySelector('#overlay').textContent);
    check('UNLOCKALL: title screen shows every tank unlocked', /UNLOCKALL is on/.test(await txt()) && /Blinker ✓/.test(await txt()) && /Prism ✓/.test(await txt()) && !/0\/20/.test(await txt()));
    await p.reload(); await wait(400);
    check('UNLOCKALL: still on after a reload', /Blinker ✓/.test(await txt()));
    await p.keyboard.press('Space'); await wait(150);
    let ch = ''; for (let k = 0; k < 60 && ch !== 'j'; k++) { await p.keyboard.press('KeyC'); await wait(30); ch = await p.evaluate(() => RR_DEBUG.G.slots[0].chassis); }
    check('UNLOCKALL: Blinker can be picked', ch === 'j');
    for (let k = 0; k < 3; k++) { await p.click('#overlay h1'); await wait(100); }
    await p.fill('#cheat-in', 'CLEAR'); await p.click('#cheat-go'); await p.keyboard.press('Escape'); await wait(200);
    check('CLEAR: back to real unlocks', /Blinker 0\/20/.test(await txt()) && (await p.evaluate(() => RR_DEBUG.G.slots[0].chassis)) === 'std');
    await ctx.close();
  }

  // ---------- 2. Host & Play ----------
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
    const h = watch(await ctx.newPage(), 'host&play');
    await h.goto(URL + '#debug'); await wait(300);
    await h.click('#net-btn'); await h.click('#net-host');
    await h.waitForFunction(() => document.querySelector('#net-room').textContent.length === 5);
    const code = await h.textContent('#net-room'); await h.click('#net-close');
    await h.keyboard.press('Space'); await wait(200);
    const ph = watch(await ctx.newPage(), 'h&p-phone'); await ph.goto(URL + '#pad=' + code); await ph.setViewportSize({ width: 844, height: 390 });
    await until(async () => (await ph.textContent('#pad-title')).startsWith('Room'));
    await tap(ph, '#t-a'); await wait(300);
    const sl = await slots(h);
    check('host & play: host keyboard is P1, phone is P2', sl[0] === 'kb' && /^r:.+:pad9$/.test(sl[1] || ''), JSON.stringify(sl));
    const cl = watch(await ctx.newPage(), 'h&p-pc'); await cl.goto(URL);
    await cl.click('#net-btn'); await cl.fill('#net-code', code); await cl.click('#net-join');
    await until(() => cl.evaluate(() => !document.querySelector('#leave-btn').hidden)); await cl.click('#net-close');
    await cl.keyboard.press('Space'); await wait(300);
    const before3 = (await slots(h)).filter(Boolean).length;
    await cl.click('#leave-btn'); await cl.click('#leave-btn'); await wait(600);
    check('online mode: top-bar Leave room removes that player from the host', before3 === 3 && (await slots(h)).filter(Boolean).length === 2, before3 + '');
    check('online mode: the player who left is back on their own title screen', await cl.evaluate(() => document.querySelector('#leave-btn').hidden && document.querySelector('#net-btn').textContent === 'Play online'));
    check('host & play: host is not in TV mode', !(await h.evaluate(() => document.body.classList.contains('display'))));
    await ctx.close();
  }

  // ---------- 2b. internet relay (TURN) ----------
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
    await ctx.addInitScript(() => { const P = window.Peer; window.__peerOpts = []; window.Peer = class extends P { constructor(a, o) { super(a, o); window.__peerOpts.push(typeof a === 'object' ? a : o); } }; });
    await ctx.route('**/api/turn', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ configured: true, iceServers: [{ urls: ['turn:relay.example:3478?transport=udp'], username: 'u', credential: 'c' }] }) }));
    const h = watch(await ctx.newPage(), 'relay-host');
    await h.goto(URL + '#debug'); await wait(300);
    await h.click('#net-btn');
    check('relay: panel says the internet relay is on', await until(async () => /relay on/i.test(await h.textContent('#net-relay'))));
    await h.click('#net-host'); await h.waitForFunction(() => document.querySelector('#net-room').textContent.length === 5);
    const code = await h.textContent('#net-room');
    const ph = watch(await ctx.newPage(), 'relay-phone'); await ph.goto(URL + '#pad=' + code);
    await until(async () => (await ph.textContent('#pad-title')).startsWith('Room'));
    const hostIce = await h.evaluate(() => JSON.stringify(window.__peerOpts[0].config.iceServers)), phIce = await ph.evaluate(() => JSON.stringify(window.__peerOpts[0].config.iceServers));
    check('relay: host and phone both connect with the relay servers', /relay\.example/.test(hostIce) && /relay\.example/.test(phIce) && /stun:/.test(hostIce));
    await ctx.close();
  }
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const h = watch(await ctx.newPage(), 'no-relay');
    await h.goto(URL); await wait(300); await h.click('#net-btn');
    check('no relay set up: panel says so (and play still works, see the tests below)', await until(async () => /not set up/i.test(await h.textContent('#net-relay'))));
    await ctx.close();
  }

  // ---------- 2d. locked room code ----------
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
    // lets the test pretend the matchmaking server still remembers a code: the next N rooms report "id taken"
    await ctx.addInitScript(() => { const P = window.Peer; window.__busy = 0; window.Peer = class extends P { constructor(a, o) { super(a, o); if (typeof a === 'string' && window.__busy > 0) { window.__busy--; const em = this.emit.bind(this); this.emit = (e, ...x) => e === 'open' ? em('error', { type: 'unavailable-id' }) : em(e, ...x); } } }; });
    const h = watch(await ctx.newPage(), 'lock');
    await h.goto(URL + '#debug'); await wait(300);
    const host = async () => { await h.click('#net-host'); await h.waitForFunction(() => document.querySelector('#net-room').textContent.length === 5, null, { timeout: 15000 }); return h.textContent('#net-room'); };
    const leave = async () => { await h.click('#net-leave'); await h.click('#net-leave'); await wait(500); if (await h.evaluate(() => document.querySelector('#net').hidden)) await h.click('#net-btn'); };
    await h.click('#net-btn');
    await h.check('#net-lock');
    check('lock: box says the next hosted code will be kept', /next code/.test(await h.textContent('#net-lock-code')));
    const c1 = await host();
    check('lock: hosted code is shown as the locked one', (await h.textContent('#net-lock-code')).includes(c1));
    await leave(); const c2 = await host();
    check('lock: hosting again gives the same code', c1 === c2, c1 + ' / ' + c2);
    await leave(); await h.reload(); await wait(300); await h.click('#net-btn');
    check('lock: setting is remembered after a reload', await h.isChecked('#net-lock'));
    await h.evaluate(() => { window.__busy = 2; });
    await h.click('#net-host');
    check('lock: if the code is still taken, it says so and waits', await until(async () => /still closing/i.test(await h.textContent('#net-status')), 3000));
    const c3 = await h.waitForFunction(() => document.querySelector('#net-room').textContent.length === 5, null, { timeout: 15000 }).then(() => h.textContent('#net-room'));
    check('lock: then opens with the same code', c3 === c1, c3);
    await leave(); await h.uncheck('#net-lock'); const c4 = await host();
    check('lock off: hosting gives a new code', c4 !== c1, c4);
    await ctx.close();
  }

  // ---------- 2e. Xbox controller paired to a phone; cheat window on the TV ----------
  {
    const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
    await ctx.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
    const tv2 = watch(await ctx.newPage(), 'tv-x'); await tv2.goto(URL + '#debug'); await wait(300);
    await tv2.click('#net-btn'); await tv2.click('#net-host-tv');
    await until(() => tv2.evaluate(() => !!document.querySelector('.lobby .bigcode')));
    const code = await tv2.evaluate(() => document.querySelector('.lobby .bigcode').textContent);
    // three taps on the room code open the cheat window
    for (let k = 0; k < 3; k++) { await tv2.click('.lobby .bigcode'); await wait(120); }
    check('TV: three taps on the room code open the cheat window', await tv2.evaluate(() => !document.querySelector('#cheat').hidden));
    await tv2.fill('#cheat-in', 'UNLOCKALL'); await tv2.click('#cheat-go');
    check('TV: UNLOCKALL says it is for everyone in the room', /everyone in the room/.test(await tv2.textContent('#cheat-status')));
    await tv2.keyboard.press('Escape'); await wait(200);
    const xp = watch(await ctx.newPage(), 'phone-xbox');
    await xp.addInitScript(() => { window.__pad = { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [window.__pad, null, null, null]; });
    await xp.goto(URL + '#pad=' + code); await xp.setViewportSize({ width: 844, height: 390 });
    await until(async () => /Room/.test(await xp.evaluate(() => document.querySelector('#padcust').textContent)));
    const press = async n => { await xp.evaluate(n => { window.__pad.buttons[n] = { pressed: true, value: 1 }; }, n); await wait(150); await xp.evaluate(n => { window.__pad.buttons[n] = { pressed: false, value: 0 }; }, n); await wait(250); };
    await press(0);
    check('Xbox controller on a phone: garage says it is you', await until(async () => /You are P1/.test(await xp.textContent('#pc-head')) && /Xbox controller/.test(await xp.textContent('#pc-head'))), await xp.textContent('#pc-head').catch(() => ''));
    const lockedLeft = await xp.evaluate(() => document.querySelectorAll('#padcust .tk[data-locked]').length);
    check('TV UNLOCKALL: phone garage shows every tank unlocked', lockedLeft === 0 && /UNLOCKALL is on/.test(await xp.textContent('#pc-right')), lockedLeft + ' locked');
    await xp.click('#padcust .tk[data-v="j"]'); await wait(400);
    check('TV UNLOCKALL: phone can pick the Blinker', (await tv2.evaluate(() => RR_DEBUG.G.slots[0].chassis)) === 'j');
    await xp.click('#padcust .sw[data-v="3"]'); await wait(400);
    check('Xbox controller: garage color pick changes the controller\'s player', (await tv2.evaluate(() => RR_DEBUG.G.slots[0].color)) === 3);
    await tv2.click('.lobby [data-act="start"]');
    check('Xbox controller: the TV starts the game', await until(async () => ['intro', 'play'].includes(await tv2.evaluate(() => RR_DEBUG.G.state)), 4000));
    check('Xbox controller: no second player added from the same phone', (await tv2.evaluate(() => RR_DEBUG.G.slots.filter(Boolean).length)) === 1);
    await until(async () => (await tv2.evaluate(() => RR_DEBUG.G.state)) === 'play', 6000);
    const ui = await xp.evaluate(() => ({ title: document.querySelector('#pad-title').textContent, msg: document.querySelector('#pad-msg').textContent, sticks: getComputedStyle(document.querySelector('#touch')).display }));
    check('Xbox controller: phone shows "You are P1 · Xbox controller" and hides the sticks', /You are P1 · Xbox controller/.test(ui.title) && ui.sticks === 'none' && !/drop in/.test(ui.msg), JSON.stringify(ui));
    // during a game: three taps on "Room ABCDE" in the top bar
    for (let k = 0; k < 3; k++) { await tv2.click('#h-room'); await wait(120); }
    check('TV: three taps on the room code in the top bar open the cheat window during a game', await tv2.evaluate(() => !document.querySelector('#cheat').hidden));
    check('Blinker picked on the phone is what plays on the TV', await tv2.evaluate(() => RR_DEBUG.G.tanks.some(t => t.team === 'p' && t.slot === 0 && !t.ally && RR_DEBUG.G.slots[0].chassis === 'j')));
    await tv2.fill('#cheat-in', 'CLEAR'); await tv2.click('#cheat-go'); await wait(800);
    check('TV CLEAR: phone players go back to tanks they really unlocked', (await tv2.evaluate(() => RR_DEBUG.G.slots[0].chassis)) === 'std');
    await ctx.close();
  }

  // ---------- 2f. Xbox controller plugged into the TV itself ----------
  {
    const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
    await ctx.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
    const tv3 = watch(await ctx.newPage(), 'tv-pad');
    await tv3.addInitScript(() => { window.__pad = { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [window.__pad, null, null, null]; });
    await tv3.goto(URL + '#debug'); await wait(300);
    await tv3.click('#net-btn'); await tv3.click('#net-host-tv');
    await until(() => tv3.evaluate(() => !!document.querySelector('.lobby .bigcode')));
    const press = async n => { await tv3.evaluate(n => { window.__pad.buttons[n] = { pressed: true, value: 1 }; }, n); await wait(150); await tv3.evaluate(n => { window.__pad.buttons[n] = { pressed: false, value: 0 }; }, n); await wait(250); };
    check('TV controller: the lobby says a controller plugged into the TV can play', /Xbox controller with this screen/.test(await tv3.textContent('.lobby')));
    await tv3.keyboard.press('Enter'); await wait(250);
    check('TV controller: the TV keyboard still cannot join', (await tv3.evaluate(() => RR_DEBUG.G.slots.filter(Boolean).length)) === 0);
    await press(0);
    check('TV controller: pressing A joins as P1', await until(() => tv3.evaluate(() => RR_DEBUG.G.slots[0] && RR_DEBUG.G.slots[0].dev === 'pad0')));
    check('TV controller: the lobby card names it', await until(async () => /Xbox controller on the TV/.test(await tv3.textContent('.lobby'))), await tv3.textContent('.lobby .slots'));
    const c0 = await tv3.evaluate(() => RR_DEBUG.G.slots[0].color);
    await press(15);
    check('TV controller: D-pad changes its color', (await tv3.evaluate(() => RR_DEBUG.G.slots[0].color)) !== c0);
    await press(9);
    check('TV controller: Start starts the game', await until(async () => ['intro', 'play'].includes(await tv3.evaluate(() => RR_DEBUG.G.state)), 4000));
    await until(async () => (await tv3.evaluate(() => RR_DEBUG.G.state)) === 'play', 6000);
    const p0 = await tv3.evaluate(() => { const t = RR_DEBUG.G.tanks.find(t => t.team === 'p' && t.slot === 0); return [t.x, t.y]; });
    await tv3.evaluate(() => { window.__pad.axes = [1, 0, 0, 0]; }); await wait(700); await tv3.evaluate(() => { window.__pad.axes = [0, 0, 0, 0]; });
    const p1 = await tv3.evaluate(() => { const t = RR_DEBUG.G.tanks.find(t => t.team === 'p' && t.slot === 0); return [t.x, t.y]; });
    check('TV controller: the stick drives the tank', Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 15, JSON.stringify([p0, p1]));
    await ctx.close();
  }

  // ---------- 2c. iPhone Chrome: clean address, reload, one-tap rejoin ----------
  {
    const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1' });
    await ctx.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
    const host = watch(await ctx.newPage(), 'ios-host'); await host.setViewportSize({ width: 1280, height: 800 });
    await host.goto(URL + '#debug'); await wait(300);
    await host.click('#net-btn'); await host.click('#net-host-tv');
    await until(() => host.evaluate(() => !!document.querySelector('.lobby .bigcode')));
    const code = await host.evaluate(() => document.querySelector('.lobby .bigcode').textContent);
    const ip = watch(await ctx.newPage(), 'iphone-chrome');
    await ip.addInitScript(() => { for (const o of [Element.prototype, HTMLElement.prototype]) { delete o.requestFullscreen; delete o.webkitRequestFullscreen; } Object.defineProperty(Element.prototype, 'requestFullscreen', { value: undefined }); Object.defineProperty(Element.prototype, 'webkitRequestFullscreen', { value: undefined }); });
    await ip.goto(URL + '#pad=' + code);
    await until(async () => (await ip.textContent('#pad-title')).startsWith('Room'));
    check('iPhone: room link is removed from the address (Add to Home Screen saves the game)', await ip.evaluate(() => location.hash === ''));
    await ip.click('#padcust [data-pc="join"]'); await wait(300);
    await ip.reload(); await until(async () => (await ip.textContent('#pad-title')).length > 0);
    check('iPhone: reloading the controller page stays a controller', await until(() => ip.evaluate(() => document.body.classList.contains('padmode'))));
    await ip.click('#padcust [data-pc="leaveroom"]'); await ip.click('#padcust [data-pc="leaveroom"]'); await wait(600);
    check('iPhone: title offers one tap to be the controller for the last room', await ip.evaluate(c => { const b = document.querySelector('[data-act="padlast"]'); return !!b && b.textContent.includes(c); }, code));
    await ip.click('[data-act="padlast"]');
    check('iPhone: that button rejoins the room as a controller', await until(async () => (await ip.evaluate(() => document.body.classList.contains('padmode'))) && (await ip.textContent('#pad-title')).startsWith('Room')));
    await ctx.close();
  }

  // ---------- 3+. display-only TV host with phones ----------
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true }); // iPad-like landscape with touch
  await ctx.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
  const tv = watch(await ctx.newPage(), 'tv');
  await tv.goto(URL + '#debug'); await wait(300);
  await tv.evaluate(() => document.dispatchEvent(new TouchEvent('touchstart'))).catch(() => {});
  await tv.click('#net-btn'); await tv.click('#net-host-tv');
  await until(() => tv.evaluate(() => document.body.classList.contains('display')));
  const code = await tv.evaluate(() => document.querySelector('.lobby .bigcode') && document.querySelector('.lobby .bigcode').textContent);
  check('TV: display mode on, lobby shows a 5-letter code', /^[A-Z0-9]{5}$/.test(code || ''), code);
  check('TV: lobby shows a QR code', await tv.evaluate(() => !!document.querySelector('.lobby .qrbig img')));
  check('TV: no on-screen controls', await tv.evaluate(() => getComputedStyle(document.querySelector('#touch')).display === 'none' || document.querySelector('#touch').hidden));
  await tv.keyboard.press('Space'); await tv.keyboard.press('Enter'); await tv.mouse.click(600, 400); await wait(300);
  check('TV: host keyboard/mouse cannot take a slot or start', (await slots(tv)).every(s => !s) && (await state(tv)) === 'title');
  await tv.screenshot({ path: path.join(__dirname, 'out-tv-lobby-empty.png') });

  const phones = [];
  for (let k = 0; k < 5; k++) {
    const p = watch(await ctx.newPage(), 'phone' + (k + 1));
    await p.goto(URL + '#pad=' + code); await p.setViewportSize({ width: 844, height: 390 });
    phones.push(p);
  }
  check('QR link: all 5 phones connect in controller mode', (await Promise.all(phones.map(p => until(async () => (await p.textContent('#pad-title')).startsWith('Room'))))).every(Boolean));
  for (let k = 0; k < 4; k++) { await phones[k].click('#padcust [data-pc="join"]'); await wait(150); }
  let sl = await slots(tv);
  const ids = await Promise.all(phones.slice(0, 4).map(p => p.evaluate(() => document.querySelector('#pad-title').textContent)));
  check('four phones get P1–P4, no duplicates', sl.slice(0, 4).every(Boolean) && new Set(sl.filter(Boolean)).size === 4, JSON.stringify(ids));
  check('each phone shows its own player number', ids.join() === 'You are P1,You are P2,You are P3,You are P4', ids.join());
  check('a fifth phone that has not joined holds no slot and displaces nobody', JSON.stringify(await slots(tv)) === JSON.stringify(sl));
  check('an online room has room for more than 4 (an open P5 card)', await tv.evaluate(() => /P5/.test(document.querySelector('.lobby').textContent)));
  await tap(phones[4], '#t-start'); await wait(300);
  check('fifth phone cannot start the game', (await state(tv)) === 'title');
  const conns5 = await tv.evaluate(() => /5 phones connected/.test(document.querySelector('#overlay').textContent));
  await phones[4].click('#padcust [data-pc="leaveroom"]'); await wait(100);
  check('Leave room asks for a second tap', /again/i.test(await phones[4].textContent('#padcust [data-pc="leaveroom"]')));
  await phones[4].click('#padcust [data-pc="leaveroom"]'); await wait(700);
  check('phone that leaves the room goes back to the title screen', await phones[4].evaluate(() => !document.body.classList.contains('padmode') && /Tank/.test(document.querySelector('#overlay h1').textContent) && !/#pad=/.test(location.hash)));
  check('leaving on purpose shows no "host closed" message', await phones[4].evaluate(() => document.querySelector('#net').hidden && !/host closed/i.test(document.querySelector('#net-status').textContent)));
  check('TV lobby counts the phone as gone', conns5 && await tv.evaluate(() => /4 phones connected/.test(document.querySelector('#overlay').textContent)));
  check('TV lobby still shows an open slot with 4 players', await tv.evaluate(() => /Open · press A/.test(document.querySelector('#overlay').textContent)));
  await tv.screenshot({ path: path.join(__dirname, 'out-tv-lobby-full.png') });

  // phone garage in the TV lobby: preview, color, trail and tank picks reach the TV
  const P1 = phones[0];
  check('phone garage shows in the lobby', await P1.evaluate(() => document.body.classList.contains('cust') && !!document.querySelector('#pc-demo') && document.querySelectorAll('#padcust .sw').length > 5));
  check('controller sticks are hidden while in the garage', await P1.evaluate(() => getComputedStyle(document.querySelector('#touch')).display === 'none'));
  await P1.click('#padcust .sw[data-v="5"]'); await wait(250);
  await P1.click('#padcust .pchip[data-v="4"]'); await wait(250);
  const s0 = await G(tv, () => { const s = RR_DEBUG.G.slots[0]; return [s.color, s.trail, s.chassis]; });
  check('garage color and trail picks reach the TV', s0[0] === 5 && s0[1] === 4, JSON.stringify(s0));
  const locked = await P1.evaluate(() => document.querySelectorAll('#padcust .tk[data-locked]').length);
  check('locked tanks are shown with what unlocks them', locked > 0);
  // live demo in the preview window: same tank, color and trail; a locked tank can be previewed without picking it
  const demoFrame = () => P1.frames().find(f => /#demo=/.test(f.url()));
  const probe = async () => { const f = demoFrame(); return f ? f.evaluate(() => window.__demoProbe && window.__demoProbe()).catch(() => null) : null; };
  check('preview shows the tank with the picked color and trail', await until(async () => { const d = await probe(); return d && d.chassis === s0[2] && d.color === 5 && d.trail === 4; }, 6000));
  check('preview tank is using its weapon on targets', await until(async () => { const d = await probe(); return d && (d.ids.length > 0 || d.beams > 0 || d.strikes > 0); }, 6000));
  const firstLocked = await P1.evaluate(() => { const b = document.querySelector('#padcust .tk[data-locked]'); return b && b.dataset.v; });
  await P1.click(`#padcust .tk[data-v="${firstLocked}"]`);
  check('tapping a locked tank previews it', await until(async () => { const d = await probe(); return d && d.chassis === firstLocked; }, 4000), firstLocked);
  check('...without picking it', (await G(tv, () => RR_DEBUG.G.slots[0].chassis)) === s0[2] && /Locked/.test(await P1.textContent('#pc-info')));
  const sameFrame = await P1.evaluate(() => { window.__demoEl = document.querySelector('#pc-demo'); return true; });
  await P1.click('#padcust .sw[data-v="2"]'); await wait(400);
  check('changing color updates the preview without reloading it', await P1.evaluate(() => document.querySelector('#pc-demo') === window.__demoEl) && await until(async () => { const d = await probe(); return d && d.color === 2; }, 3000));
  await P1.click('#padcust .sw[data-v="5"]'); await wait(300);
  check('demo kills never count toward unlocks', await P1.evaluate(() => !localStorage.getItem('rr-kills-v1')));
  await P1.screenshot({ path: path.join(__dirname, 'out-phone-garage.png') });
  await P1.setViewportSize({ width: 390, height: 664 }); await wait(200);
  await P1.screenshot({ path: path.join(__dirname, 'out-phone-garage-portrait.png') });
  await P1.setViewportSize({ width: 844, height: 390 });

  // only the host starts: phones have no start button, ☰ on a phone does nothing on the title screen; the TV starts it
  check('phones have no start button (the host starts)', await phones[0].evaluate(() => !document.querySelector('#padcust [data-pc="start"]') && /host starts the game/.test(document.querySelector('#padcust').textContent)));
  await tap(phones[0], '#t-start'); await wait(400);
  check('☰ on a phone does not start the game', (await state(tv)) === 'title');
  await tv.click('.lobby [data-act="start"]');
  check('the TV starts the game', await until(async () => ['intro', 'play'].includes(await state(tv))));
  await until(async () => (await state(tv)) === 'play', 6000);
  await G(tv, () => { RR_DEBUG.G.tanks.forEach(t => { if (t.team === 'p') t.shield = 999; if (t.team === 'e') t.cool = 999; }); });
  const pos = () => G(tv, () => [0, 1, 2, 3].map(i => { const t = RR_DEBUG.G.tanks.find(t => t.team === 'p' && t.slot === i && !t.ally); return t ? [Math.round(t.x), Math.round(t.y)] : null; }));
  const before = await pos();
  await ptr(phones[2], '#t-move', 'pointerdown', 0, 0, 1); await ptr(phones[2], '#t-move', 'pointermove', 50, 0, 1); await wait(700);
  await ptr(phones[2], '#t-move', 'pointerup', 0, 0, 1);
  const after = await pos();
  const moved = after.map((a, i) => a && before[i] && Math.hypot(a[0] - before[i][0], a[1] - before[i][1]) > 20);
  check('only P3 moves when phone 3 steers', moved.join() === 'false,false,true,false', JSON.stringify([before, after]));
  await ptr(phones[1], '#t-aim', 'pointerdown', 0, 0, 2); await ptr(phones[1], '#t-aim', 'pointermove', 0, -50, 2); await wait(500);
  const shots = await G(tv, () => [...new Set(RR_DEBUG.G.bullets.filter(b => b.team === 'p').map(b => b.slot))]);
  await ptr(phones[1], '#t-aim', 'pointerup', 0, 0, 2);
  check('phone 2 fires as P2 only', shots.join() === '1', JSON.stringify(shots));
  await tv.screenshot({ path: path.join(__dirname, 'out-tv-play.png') });
  check('garage hides and controller shows once the game starts', await P1.evaluate(() => !document.body.classList.contains('cust') && getComputedStyle(document.querySelector('#touch')).display !== 'none'));
  // controller buttons never overlap or leave the screen (iPhone landscape, short Safari landscape, iPhone SE, portrait)
  for (const [w, h] of [[844, 390], [844, 320], [667, 325], [568, 300], [390, 664], [375, 560]]) {
    await P1.setViewportSize({ width: w, height: h }); await wait(120);
    const bad = await P1.evaluate(() => {
      const els = ['#t-a', '#t-b', '#t-start', '#pad-leave'].map(q => [q, document.querySelector(q).getBoundingClientRect()]);
      const out = [];
      for (const [q, r] of els) if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(q + ' off-screen');
      for (let x = 0; x < els.length; x++) for (let y = x + 1; y < els.length; y++) { const [qa, a] = els[x], [qb, b] = els[y]; if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.push(qa + ' overlaps ' + qb); }
      for (const [q, r] of els) if (!r.width) out.push(q + ' not shown');
      const msg = document.querySelector('#pad-msg').getBoundingClientRect();
      for (const [q, r] of els) if (msg.left < r.right && r.left < msg.right && msg.top < r.bottom && r.top < msg.bottom) out.push('status text overlaps ' + q);
      return out;
    });
    check(`phone controller layout ${w}×${h}: no overlaps`, bad.length === 0, bad.join(', '));
    if (w === 844 && h === 320) await P1.screenshot({ path: path.join(__dirname, 'out-phone-controller-short.png') });
  }
  await P1.setViewportSize({ width: 844, height: 390 });
  check('phone controller has no LB, RB or MINE buttons', await P1.evaluate(() => ['#t-lb', '#t-rb', '#t-mine'].every(q => getComputedStyle(document.querySelector(q)).display === 'none')));
  const lv = await P1.evaluate(() => { const r = document.querySelector('#pad-leave').getBoundingClientRect(); return r.left < 200 && r.top < 70; });
  check('Leave room sits top-left where LB / RB were', lv);
  const mines0 = await G(tv, () => RR_DEBUG.G.mines.filter(m => m.team === 'p').length);
  await tap(P1, '#t-a'); await wait(300);
  check('A still lays a mine without the MINE button', (await G(tv, () => RR_DEBUG.G.mines.filter(m => m.team === 'p').length)) > mines0);
  check('phone controller has no Full screen button', await P1.evaluate(() => !document.querySelector('#pad-fs') && !document.querySelector('[data-pc="fs"]')));
  // a quick second tap is not allowed to zoom the page
  const blocked = await P1.evaluate(() => {
    const t = document.querySelector('#padui');
    const mk = () => new TouchEvent('touchend', { bubbles: true, cancelable: true });
    t.dispatchEvent(mk()); const e2 = mk(); t.dispatchEvent(e2); return e2.defaultPrevented;
  });
  check('double tap does not zoom (second quick tap is blocked)', blocked);
  check('page zoom is turned off in the viewport settings', await P1.evaluate(() => /user-scalable=no/.test(document.querySelector('meta[name=viewport]').content)));
  check('TV: no controls drawn over the game', await tv.evaluate(() => document.querySelector('#touch').hidden));

  // pause / resume from phones
  await tap(phones[3], '#t-start');
  check('remote pause', await until(async () => (await state(tv)) === 'paused'));
  await tap(phones[0], '#t-start');
  check('remote resume', await until(async () => (await state(tv)) === 'play'));

  // disconnect: phone 2 closes, the others keep playing
  await phones[1].evaluate(() => dispatchEvent(new Event('beforeunload'))); await phones[1].close();
  await wait(600);
  sl = await slots(tv);
  check('phone 2 disconnect frees only P2', !sl[1] && sl[0] && sl[2] && sl[3], JSON.stringify(sl));
  check('remaining players keep playing', (await state(tv)) === 'play');

  // quit to lobby, phone 2 comes back (same tab = same token) and gets P2 again
  await tap(phones[0], '#t-start'); await until(async () => (await state(tv)) === 'paused');
  await tap(phones[0], '#t-b');
  check('remote quit to lobby', await until(async () => (await state(tv)) === 'title'));
  const back = watch(await ctx.newPage(), 'phone2-again');
  await back.goto(URL + '#pad=' + code); await back.setViewportSize({ width: 844, height: 390 });
  check('reconnecting phone connects', await until(async () => (await back.textContent('#pad-title')).startsWith('Room')));
  await back.click('#padcust [data-pc="join"]'); await wait(300);
  sl = await slots(tv);
  check('reconnected phone takes the free slot, no duplicates', sl.slice(0, 4).every(Boolean) && new Set(sl.filter(Boolean)).size === 4, JSON.stringify(sl));

  // same tab reconnecting while its old connection still looks alive: old one is replaced, never two slots
  const dupBefore = (await slots(tv)).filter(Boolean).length;
  await phones[2].reload(); await phones[2].setViewportSize({ width: 844, height: 390 });
  await until(async () => (await phones[2].textContent('#pad-title')).startsWith('Room'));
  await phones[2].click('#padcust [data-pc="join"]'); await wait(400);
  sl = await slots(tv);
  check('reloaded phone 3 gets P3 back (same slot), no duplicate', sl.filter(Boolean).length === dupBefore && /You are P3/.test(await phones[2].textContent('#pad-title')), JSON.stringify(sl));

  // a phone whose old connection still looks alive opens a new one (same tab token): the old one is dropped, never two slots
  const dup = await phones[3].evaluate(async ([code]) => {
    const tok = sessionStorage.getItem('rr-tab');
    const pr = new Peer(); await new Promise(r => pr.on('open', r));
    const c = pr.connect('ricochet-regiment-' + code); await new Promise(r => c.on('open', r));
    c.send({ t: 'hello', name: 'Ghost', tok });
    await new Promise(r => setTimeout(r, 300));
    c.send({ t: 'in', d: { pad9: { mx: 0, my: 0, c: {} } } });
    await new Promise(r => setTimeout(r, 100));
    c.send({ t: 'in', d: { pad9: { mx: 0, my: 0, c: { a: 1 } } } });
    await new Promise(r => setTimeout(r, 400));
    return pr.id;
  }, [code]);
  sl = await slots(tv);
  check('duplicate connection from the same phone replaces the old one (still 4 players, P4 kept)', sl.filter(Boolean).length === 4 && (sl[3] || '').startsWith('r:' + dup + ':'), JSON.stringify(sl));

  // restart after game over
  await tv.click('.lobby [data-act="start"]');
  await until(async () => (await state(tv)) === 'play', 6000);
  await G(tv, () => { const G = RR_DEBUG.G; G.lives = 1; G.tanks.forEach(t => { if (t.team === 'p') { t.shield = 0; t.alive = false; } }); });
  check('game over reached', await until(async () => (await state(tv)) === 'gameover', 6000));
  await tap(phones[3], '#t-a');
  check('remote return to lobby after game over', await until(async () => (await state(tv)) === 'title'));
  await tv.click('.lobby [data-act="start"]');
  check('restart from the TV', await until(async () => ['intro', 'play'].includes(await state(tv))));

  // manual room code entry on a phone
  const manual = watch(await ctx.newPage(), 'manual'); await manual.setViewportSize({ width: 844, height: 390 });
  await manual.goto(URL); await wait(300);
  await manual.click('#net-btn'); await manual.fill('#net-code', code.toLowerCase()); await manual.click('#net-pad');
  check('manual code entry joins as controller', await until(async () => (await manual.textContent('#pad-title')).startsWith('Room')));

  // a player leaves the room in the middle of a game: tank and slot gone right away, the others play on
  await until(async () => (await state(tv)) === 'play', 6000);
  const leaver = phones[3];
  check('phone shows a Leave room button during play', await leaver.evaluate(() => { const b = document.querySelector('#pad-leave'); return !b.hidden && b.getBoundingClientRect().width > 0; }));
  await leaver.click('#pad-leave'); await leaver.click('#pad-leave'); await wait(700);
  const gone = await G(tv, () => ({ slot: RR_DEBUG.G.slots[3], tank: RR_DEBUG.G.tanks.some(t => t.team === 'p' && t.slot === 3 && t.alive), st: RR_DEBUG.G.state, others: RR_DEBUG.G.slots.filter(Boolean).length }));
  check('player who left: slot and tank gone right away', !gone.slot && !gone.tank, JSON.stringify(gone));
  check('other players keep playing after someone leaves', gone.st === "play" && gone.others === 3, JSON.stringify(gone));
  check("phone that left mid-game is back on its title screen", await leaver.evaluate(() => !document.body.classList.contains('padmode')));

  // the host leaves: every phone goes back to the title screen with a message, nobody tries to reconnect
  await tv.evaluate(() => { document.querySelector('#leave-btn').click(); document.querySelector('#leave-btn').click(); }); await wait(900);
  check('leaving the room ends TV mode and returns the host to the title', await tv.evaluate(() => !document.body.classList.contains('display') && RR_DEBUG.G.state === 'title'));
  const back2 = await Promise.all([phones[0], phones[2], manual].map(p => p.evaluate(() => ({ pad: document.body.classList.contains('padmode'), net: !document.querySelector('#net').hidden, msg: document.querySelector('#net-status').textContent }))));
  check('host leaving sends every phone to the title screen', back2.every(x => !x.pad), JSON.stringify(back2));
  check('phones are told the host closed the room', back2.every(x => /host closed/i.test(x.msg)), JSON.stringify(back2.map(x => x.msg)));
  await wait(3000);
  check('phones do not keep trying to reconnect after the host left', (await Promise.all([phones[0], phones[2]].map(p => p.evaluate(() => document.body.classList.contains('padmode'))))).every(x => !x));

  check('no page errors', errs.length === 0, errs.slice(0, 5).join(' | '));
  await b.close(); srv.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
