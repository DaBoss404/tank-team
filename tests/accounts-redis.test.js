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
  // ---------- changing your username ----------
  // Space Ace 🚀 and Space Cadet are friends; Spud asks Space Cadet; Space Cadet invites Space Ace
  await call('add', Object.assign({ friend: 'Space Cadet' }, spud));
  await call('invite', Object.assign({ to: 'Space Ace 🚀', code: 'ROOM1' }, them));
  const rn = await call('rename', Object.assign({ name: 'Captain Cadet' }, them));
  check('rename works', rn.ok && rn.name === 'Captain Cadet', JSON.stringify(rn));
  const nowThem = { user: 'Captain Cadet', token: cad.token };
  check('the new name signs in with the same secret', (await call('me', nowThem)).ok && (await call('me', them)).signedOut === true);
  check('friends keep you: their list shows the new name', (await call('me', me)).friends.join() === 'Captain Cadet');
  check('your own friends and requests moved too', rn.friends.join() === 'Space Ace 🚀' && rn.requests.join() === 'Spud', JSON.stringify(rn));
  check('the person who asked you sees the new name in "sent"', (await call('me', spud)).sent.join() === 'Captain Cadet');
  const inv = await call('invites', me);
  check('invites you sent show the new name', inv.invites.length === 1 && inv.invites[0].from === 'Captain Cadet', JSON.stringify(inv.invites));
  check('friends get a notice about the new name', (inv.notices || []).some(n => /Space Cadet changed their username to Captain Cadet/.test(n.text)), JSON.stringify(inv.notices));
  check('...only once', ((await call('invites', me)).notices || []).length === 0);
  const s2 = await call('search', { q: 'space' }), s3 = await call('search', { q: 'capt' });
  check('search finds the new name and not the old one', !s2.names.includes('Space Cadet') && s3.names.includes('Captain Cadet'), JSON.stringify([s2, s3]));
  check('the old name is free for someone else now', (await call('check', { name: 'Space Cadet' })).available === true);
  check('someone else\'s name is refused', /already has/.test((await call('rename', Object.assign({ name: 'spud' }, nowThem))).reason || ''));
  check('offensive names are refused here too', !(await call('rename', Object.assign({ name: 'sh1t head' }, nowThem))).ok);
  const caps = await call('rename', Object.assign({ name: 'captain CADET' }, nowThem));
  check('changing only the capitals works', caps.ok && caps.name === 'captain CADET' && (await call('me', me)).friends.join() === 'captain CADET', JSON.stringify(caps));
  // ---------- old one-way friendships become requests ----------
  const o1 = await call('register', { name: 'Old Timer' }), o2 = await call('register', { name: 'Newbie' });
  const ot = { user: 'Old Timer', token: o1.token }, nb = { user: 'Newbie', token: o2.token };
  store('SADD', 'f:old timer', 'Newbie'); store('DEL', 'mig:old timer'); // what the old one-way "Add friend" left behind
  const fx = await call('me', ot);
  check('a one-way friendship is no longer counted as a friend', fx.friends.length === 0 && fx.sent.join() === 'Newbie', JSON.stringify(fx));
  const nbi = await call('invites', nb);
  check('...the other person gets it as a friend request instead', nbi.requests.join() === 'Old Timer', JSON.stringify(nbi));
  await call('respond', Object.assign({ from: 'Old Timer', accept: true }, nb));
  check('...and accepting makes it two-way', (await call('me', ot)).friends.join() === 'Newbie' && (await call('me', nb)).friends.join() === 'Old Timer');
  // ---------- the username filter ----------
  const bad = ['oh my god', 'OhMyGod', 'Oh-My-God!!', 'omg', 'damn', 'DAMN', 'god damn', 'goddamn', 'Dammit', 'fyou', 'FYOU', 'Fyou', 'fYOU', 'F you', 'FU', 'Fu', 'fU', 'f u', 'F.U.', 'GD', 'gd', 'G.D.'];
  const good = ['Kung Fu Tank', 'Amsterdam', 'Adam Nelson', 'Godzilla', 'Good Day', 'GD Tank', 'Furious', 'Omega', 'Goddess', 'Oh My Goodness', 'Oh My Gosh', 'Peacock', 'Therapist'];
  bad.push('WTF', 'WTF Tank', 'WtfTank', 'wtftank', 'W.T.F.', 'STFU', 'Stfu Noob', 's t f u', 'GTFO', 'FFS', 'FML', 'LMFAO', 'IDGAF', 'OMFG', 'Mofo', 'BS', 'Fkn Tank', 'KMS');
  good.push('Best Funny', 'BestFunny', 'Newt Fox', 'Growth', 'Afro Tank', 'Poseidon', 'Position', 'Bose', 'Staff Unit', 'McDonald');
  const leak = bad.filter(n => account.checkName(n).ok), wrong = good.filter(n => !account.checkName(n).ok);
  check('blocked: oh my god, damn, god damn, fyou / FU / GD on their own, and swear abbreviations like WTF / STFU anywhere', !leak.length, leak.join(', '));
  check('still allowed: normal names that contain those letters', !wrong.length, wrong.join(', '));
  check('every request used the database token', badAuth === 0);
  console.log(`\n${passed} passed, ${failed} failed`); db.close(); process.exit(failed ? 1 : 0);
})();
