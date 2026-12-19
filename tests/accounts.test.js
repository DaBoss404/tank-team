// Accounts, friends and room invites. The real api/account.js runs here with an in-memory database.
// Run: node tests/accounts.test.js   (needs Playwright with Chromium; PeerJS is replaced by tests/fakepeer.js)
process.env.ACCOUNTS_MEMORY = '1';
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const account = require(path.join(root, 'api', 'account.js'));
const srv = http.createServer((q, r) => {
  if (q.url.split('?')[0] === '/api/account') return account(q, r);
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
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript({ path: path.join(__dirname, 'fakepeer.js') });
  const page = async who => { const p = await ctx.newPage(); p.on('pageerror', e => errs.push(who + ' ' + e.message)); await p.addInitScript(k => { sessionStorage.setItem('rr-acct-key', k); }, 'rr-account-' + who); await p.goto(URL + '#debug'); return p; };
  const st = p => p.textContent('#acct-st');
  const typeName = async (p, v) => { await p.fill('#acct-name', ''); await p.type('#acct-name', v); await wait(600); };
  const A = await page('a');
  check('first visit asks for a username', await until(() => A.evaluate(() => !document.querySelector('#acct').hidden && !!document.querySelector('#acct-name'))));
  await typeName(A, 'Tank Boss');
  check('a free username is accepted', /free/.test(await st(A)) && !(await A.isDisabled('#acct-make')), await st(A));
  await A.click('#acct-make'); await wait(500);
  check('creating it signs you in', /You're Tank Boss/.test(await A.textContent('#acct-body')), await A.textContent('#acct-body'));
  check('your username becomes your online name', await A.evaluate(() => document.querySelector('#net-name').value === 'Tank Boss'));
  await A.click('#acct-close');
  const B = await page('b');
  await until(() => B.evaluate(() => !!document.querySelector('#acct-name')));
  await typeName(B, 'tank  BOSS');
  check('a taken username (any capitals or spacing) is refused: pick another', /already has that username/.test(await st(B)) && await B.isDisabled('#acct-make'), await st(B));
  await typeName(B, 'abcdefghijklmnopqrstuvwxyz');
  check('the box stops at 20 characters', (await B.inputValue('#acct-name')).length === 20);
  check('the counter shows 20/20', /20\/20/.test(await B.textContent('#acct-cnt')));
  const api = (p, a, body) => p.evaluate(([a, body]) => fetch('/api/account?a=' + a, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json()), [a, body]);
  check('the server refuses 21 characters (spaces and symbols count)', !(await api(B, 'register', { name: 'a b c d e f g h i j k' })).ok);
  await typeName(B, 'f.u.c.k');
  check('offensive words are refused', /isn't allowed/.test(await st(B)), await st(B));
  await typeName(B, 'Sh1t Tank');
  check('...even written with numbers', /isn't allowed/.test(await st(B)), await st(B));
  await typeName(B, 'Peacock');
  check('normal words that contain a bad word are fine (Peacock)', /free/.test(await st(B)), await st(B));
  await typeName(B, 'Rocket Kid');
  await B.click('#acct-make'); await wait(500);
  check('the second player gets their own username', /You're Rocket Kid/.test(await B.textContent('#acct-body')));
  // friends
  await B.type('#acct-q', 'tank'); await wait(700);
  check('searching finds Tank Boss', /Tank Boss/.test(await B.textContent('#acct-res')), await B.textContent('#acct-res'));
  await B.click('#acct-res [data-a="add"]'); await wait(400);
  check('Add friend puts them on your friends list', /Tank Boss/.test(await B.textContent('#acct-fr')) && /✓ Friend/.test(await B.textContent('#acct-res')));
  check('you cannot invite until you make a room', await B.isDisabled('#acct-fr [data-a="invite"]'));
  await A.click('#acct-btn'); await wait(400);
  await A.type('#acct-q', 'ROCK'); await wait(700);
  await A.click('#acct-res [data-a="add"]'); await wait(400);
  check('Tank Boss adds Rocket Kid', /Rocket Kid/.test(await A.textContent('#acct-fr')));
  await A.click('#acct-close');
  const tok = await A.evaluate(() => JSON.parse(localStorage.getItem('rr-account-a')));
  check('you can only invite people on your friends list', /friends list/.test((await api(A, 'invite', Object.assign({ to: 'Nobody Here', code: 'ABCDE' }, { user: tok.name, token: tok.token }))).reason || ''));
  check('someone else cannot use your account without its secret', (await api(B, 'me', { user: 'Tank Boss', token: 'wrong' })).signedOut === true);
  // invite to a room
  await A.click('#net-btn'); await A.click('#net-host'); await A.waitForFunction(() => document.querySelector('#net-room').textContent.length === 5);
  const code = await A.textContent('#net-room'); await A.click('#net-close');
  await A.click('#acct-btn'); await wait(400);
  check('with a room open, the friends list offers Invite', !(await A.isDisabled('#acct-fr [data-a="invite"]')) && new RegExp(code).test(await A.textContent('#acct-body')));
  await A.click('#acct-fr [data-a="invite"]'); await wait(400);
  if (process.env.SHOT) await A.locator('#acct .net-card').screenshot({ path: process.env.SHOT });
  check('the invite is sent', /Invite sent to Rocket Kid/.test(await st(A)), await st(A));
  await B.click('#acct-close');
  check('the friend gets the invite', await until(() => B.evaluate(() => !document.querySelector('#invite').hidden && /Tank Boss/.test(document.querySelector('#invite').textContent)), 8000));
  if (process.env.SHOT2) await B.screenshot({ path: process.env.SHOT2, clip: { x: 300, y: 40, width: 680, height: 160 } });
  await B.click('#inv-no'); await wait(300);
  check('Decline closes it and they stay where they were', await B.evaluate(() => document.querySelector('#invite').hidden && RR_DEBUG.NET.mode === 'off'));
  await A.click('#acct-fr [data-a="invite"]'); await wait(300);
  check('a second invite arrives', await until(() => B.evaluate(() => !document.querySelector('#invite').hidden), 8000));
  await B.click('#inv-yes');
  check('Accept puts them in the room', await until(() => B.evaluate(c => RR_DEBUG.NET.mode === 'client' && RR_DEBUG.NET.code === c, code), 8000));
  check('the host sees them by their username', await until(() => A.evaluate(() => RR_DEBUG.NET.roster.some(r => r.name === 'Rocket Kid')), 5000));
  // signed in on the next visit
  await B.reload(); await wait(1200);
  check('the next visit remembers your username (no sign-up popup)', await B.evaluate(() => document.querySelector('#acct').hidden && document.querySelector('#net-name').value === 'Rocket Kid'));
  // without a database the game says accounts are off and does not nag
  const C = await b.newPage(); C.on('pageerror', e => errs.push('c ' + e.message));
  await C.route('**/api/account**', r => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, notSetUp: true }) }));
  await C.goto(URL); await wait(1200);
  check('without a database: no popup', await C.evaluate(() => document.querySelector('#acct').hidden));
  await C.click('#acct-btn'); await wait(300);
  check('...and Friends explains accounts are not switched on', /aren't switched on/.test(await C.textContent('#acct-body')));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${passed} passed, ${failed} failed`); await b.close(); srv.close(); process.exit(failed ? 1 : 0);
})();
