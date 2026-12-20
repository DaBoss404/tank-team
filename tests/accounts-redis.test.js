// api/account.js against an Upstash-style REST database (a local stand-in that speaks the same protocol:
// POST a JSON array command with a Bearer token, get {"result": ...} back). No browser needed.
// Run: node tests/accounts-redis.test.js
const http = require('http'), path = require('path');
const file = path.join(__dirname, '..', 'api', 'account.js');
let failed = 0, passed = 0;
const check = (name, ok, info = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };
(async () => {
  // the stand-in database: Upstash REST protocol on top of the module's own in-memory commands
  const store = require(file)._mem; delete require.cache[require.resolve(file)];
  let calls = 0, badAuth = 0;
  const db = http.createServer((q, r) => { let d = ''; q.on('data', c => d += c); q.on('end', () => {
    if (q.headers.authorization !== 'Bearer secret-token') { badAuth++; r.statusCode = 401; return r.end(JSON.stringify({ error: 'Unauthorized' })); }
    calls++; const cmd = JSON.parse(d); r.setHeader('content-type', 'application/json');
    if (!Array.isArray(cmd) || cmd.some(x => typeof x !== 'string')) { r.statusCode = 400; return r.end(JSON.stringify({ error: 'bad command' })); }
    try { r.end(JSON.stringify({ result: store(...cmd) })); } catch (e) { r.statusCode = 400; r.end(JSON.stringify({ error: e.message })); } }); }).listen(0);
  process.env.KV_REST_API_URL = `http://localhost:${db.address().port}`; process.env.KV_REST_API_TOKEN = 'secret-token'; delete process.env.ACCOUNTS_MEMORY;
  const account = require(file);
  const call = (a, body) => new Promise(res => { const req = { method: 'POST', url: '/api/account?a=' + a, body }; const out = { statusCode: 200, setHeader() {}, end: s => res(JSON.parse(s)) }; account(req, out); });
  const r1 = await call('register', { name: 'Space Ace 🚀' });
  check('register works through the REST database', r1.ok && r1.token && calls > 0, JSON.stringify(r1));
  check('the same name again is refused', !(await call('register', { name: 'space ace 🚀' })).ok);
  const cad = await call('register', { name: 'Space Cadet' }); await call('register', { name: 'Spade' });
  const s = await call('search', { q: 'space' });
  check('search finds names by prefix (including emoji names)', s.ok && s.names.length === 2 && s.names.includes('Space Ace 🚀') && s.names.includes('Space Cadet'), JSON.stringify(s));
  const me = { user: 'Space Ace 🚀', token: r1.token };
  const them = { user: 'Space Cadet', token: cad.token };
  const ad = await call('add', Object.assign({ friend: 'space cadet' }, me));
  check('add friend sends a request (not friends yet)', ad.ok && ad.requested && ad.friends.length === 0 && ad.sent.join() === 'Space Cadet', JSON.stringify(ad));
  const inc = await call('invites', them);
  check('they see the request', inc.requests.join() === 'Space Ace 🚀', JSON.stringify(inc));
  check('declining removes it for both', (await call('respond', Object.assign({ from: 'Space Ace 🚀', accept: false }, them))).requests.length === 0 && (await call('me', me)).sent.length === 0);
  await call('add', Object.assign({ friend: 'Space Cadet' }, me));
  const acc = await call('respond', Object.assign({ from: 'space ace 🚀', accept: true }, them));
  check('accepting makes you friends both ways', acc.ok && acc.friends.join() === 'Space Ace 🚀' && (await call('me', me)).friends.join() === 'Space Cadet', JSON.stringify(acc));
  const sp = await call('register', { name: 'Spud' }), spud = { user: 'Spud', token: sp.token };
  await call('add', Object.assign({ friend: 'Space Cadet' }, spud));
  const back = await call('add', Object.assign({ friend: 'Spud' }, them));
  check('adding someone who already asked you makes you friends at once', back.accepted && back.friends.includes('Spud') && (await call('me', spud)).friends.join() === 'Space Cadet', JSON.stringify(back));
  const rm = await call('remove', Object.assign({ friend: 'Spud' }, them));
  check('removing a friend removes it on both sides', !rm.friends.includes('Spud') && (await call('me', spud)).friends.length === 0);
  check('invite', (await call('invite', Object.assign({ to: 'Space Cadet', code: 'abc12' }, me))).ok);
  const cadet = await call('register', { name: 'x' }); // (another account just to be sure tokens differ)
  check('tokens are different per account', cadet.token !== r1.token);
  check('the right token is required', (await call('me', { user: 'Space Ace 🚀', token: 'nope' })).signedOut === true);
  check('every request used the database token', badAuth === 0);
  console.log(`\n${passed} passed, ${failed} failed`); db.close(); process.exit(failed ? 1 : 0);
})();
