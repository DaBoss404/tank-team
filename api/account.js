// Vercel serverless function: /api/account
// Accounts (unique usernames), friend lists and room invites for Tank Team.
//
// Storage: an Upstash Redis database. In Vercel: Storage → Create Database → Upstash (Redis) → connect it to this
// project. That sets KV_REST_API_URL + KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)
// automatically. Without a database the function answers "notSetUp" and the game keeps working without accounts.
// (ACCOUNTS_MEMORY=1 keeps everything in memory instead; that's only for local tests.)
//
// There are no passwords: creating a username gives the browser a secret token, kept in that browser's storage,
// that proves it owns the name. Only a hash of the token is stored.
const crypto = require('crypto');

const MAX_LEN = 20, INVITE_TTL = 600, MAX_FRIENDS = 200;

// ---------- names ----------
// Case and repeated spaces don't make a different name: "Tank Boss", "tank  boss" and "TANK BOSS" are the same
const keyOf = name => String(name).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const clean = name => String(name || '').normalize('NFKC').replace(/\s+/g, ' ').trim();
const RESERVED = new Set(['player', 'tv display', 'host', 'admin', 'administrator', 'moderator', 'mod', 'bot', 'system', 'tank team', 'anonymous', 'guest', 'claude', 'anthropic']);

// Offensive words. Letters are un-disguised first (0→o, 1→i, 3→e, 4→a, 5→s, 7→t, @→a, $→s, ! → i, |→i) and spaces,
// dots, dashes and other symbols are ignored, so "f.u.c.k" or "5h1t" are caught too.
// ANY: blocked anywhere inside the name. WORD: blocked only as a whole word, because they hide inside normal
// words ("class", "grape", "peacock", "Scunthorpe", "Sussex"...).
const ANY = ['fuck', 'fuk', 'fck', 'shit', 'bitch', 'biatch', 'cunt', 'nigg', 'niga', 'faggot', 'fagot', 'whore', 'slut', 'pussy', 'penis', 'vagina',
  'porn', 'twat', 'wanker', 'retard', 'nazi', 'hitler', 'kkk', 'kike', 'tranny', 'bollock', 'bastard', 'asshole', 'arsehole', 'dildo', 'boob', 'jizz',
  'motherf', 'killyourself', 'molest', 'pedophile', 'paedophile', 'blowjob', 'handjob', 'cocksuck', 'dickhead', 'clitoris', 'testicle',
  'scrotum', 'jihad', 'terrorist', 'nutsack', 'ballsack', 'titties', 'tittie', 'orgasm', 'hentai',
  'goddamn', 'goddam', 'dammit', 'damnit', 'omfg',
  'xxx', 'milf', 'gangbang', 'chingchong', 'wetback', 'beaner', 'raghead', 'towelhead', 'shemale', 'butthole'];
// (whole words only, because they hide inside normal words: "class", "grape", "peacock", "therapist", "torpedo", "swanky"...)
const WORD = ['ass', 'arse', 'fag', 'fags', 'dick', 'dicks', 'cock', 'cocks', 'cum', 'sex', 'sexy', 'rape', 'raped', 'rapist', 'raping', 'tit', 'tits',
  'spic', 'spick', 'chink', 'coon', 'dyke', 'homo', 'kys', 'nude', 'nudes', 'naked', 'piss', 'slag', 'skank', 'thot', 'hoes', 'negro', 'jap',
  'paki', 'gyp', 'tard', 'smd', 'stfu', 'gtfo', 'nsfw', 'fap', 'pube', 'pubes', 'prick', 'wank', 'pedo', 'paedo', 'semen', 'anus', 'horny', 'heil',
  'gook', 'clit', 'erection', 'nigga', 'damn', 'damned', 'omg', 'fyou', 'fuyou', 'fucyou'];
// Blocked only when they're the whole name (they're fine inside other names, like "Kung Fu Tank")
const EXACT = ['fu', 'fyou', 'fuyou', 'gd'];
// Abbreviations of swear words: blocked as a word anywhere in the name ("WTF Tank", "xX STFU Xx", "WtfTank")
const ABBR = ['wtf', 'wtfs', 'stfu', 'stfup', 'stfd', 'gtfo', 'gtfoh', 'ffs', 'af', 'fml', 'mf', 'mfs', 'mofo', 'mfer', 'mfing', 'mfking', 'bs', 'pos', 'sob',
  'dafuq', 'wth', 'fk', 'fks', 'fkn', 'fkin', 'fking', 'fker', 'fkr', 'fcking', 'fcker', 'fuq', 'fuc', 'fukin', 'fuking', 'sht', 'shyt', 'btch', 'bish',
  'jfc', 'gfy', 'idgaf', 'idfc', 'idfk', 'lmao', 'lmfao', 'pmo', 'tf', 'omfg', 'kms', 'azz', 'dmn', 'smfh', 'stg', 'phuk', 'phuck'];
// ...and these are also blocked inside a longer word ("wtftank", "xxstfuxx"), because normal words don't contain them
const ABBR_IN = ['wtf', 'stfu', 'stfd', 'gtfo', 'lmfao', 'omfg', 'idgaf', 'idfk', 'mofo', 'fml', 'dafuq', 'fkn', 'fking', 'fcking', 'phuk', 'phuck', 'smfh'];
const LEET = { '0': 'o', '1': 'i', '2': 'z', '3': 'e', '4': 'a', '5': 's', '6': 'g', '7': 't', '8': 'b', '9': 'g', '@': 'a', '$': 's', '!': 'i', '|': 'i', '+': 't', '€': 'e', '¡': 'i' };
const unleet = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[0-9@$!|+€¡]/g, c => LEET[c] || c);
const squash = s => s.replace(/(.)\1+/g, '$1'), squash2 = s => s.replace(/(.)\1{2,}/g, '$1$1');
function offensive(name) {
  const base = unleet(name), letters = base.replace(/[^a-z]/g, '');
  // also split words where the capitals change ("WtfTank" -> "wtf tank"), so glued-together names are caught
  const camel = unleet(String(name).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2'));
  const words = [...new Set([...base.split(/[^a-z]+/), ...camel.split(/[^a-z]+/)])].filter(Boolean);
  for (const w of words) if (ABBR.includes(w) || ABBR.includes(squash(w))) return true;
  for (const w of camel.split(/[^a-z]+/)) if (ABBR_IN.some(a => w.includes(a) || squash(w).includes(a))) return true; // (capital-split pieces, so "BestFunny" is fine)
  if (ABBR.includes(letters) || ABBR.includes(squash(letters))) return true; // "W.T.F", "s t f u"
  // stretched letters ("fuuuuck") are squeezed back; only for words that still have 4+ letters once squeezed ("kkk" must not become "k")
  for (const w of ANY) if (letters.includes(w) || (squash(w).length >= 4 && squash(letters).includes(squash(w)))) return true;
  for (const w of words) if (WORD.includes(w) || WORD.includes(squash2(w)) || WORD.includes(squash(w))) return true;
  if (WORD.includes(letters) || WORD.includes(squash2(letters))) return true; // "a.s.s" written with symbols between the letters
  const omg = /(^|[^a-z])o+h+[^a-z]*m+y+[^a-z]*g+o+d+($|[^a-z])/, plain = name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[0-9@$]/g, c => LEET[c] || c);
  if (omg.test(base) || omg.test(plain)) return true; // "oh my god", "OhMyGod", "oh-my-g0d" (but not "Oh My Goodness")
  if (EXACT.includes(letters) || EXACT.includes(squash(letters))) return true; // "FU", "f u", "G.D." on their own
  return false;
}
function checkName(raw) {
  const name = clean(raw);
  if (!name) return { ok: false, reason: 'Type a username.' };
  if ([...name].length > MAX_LEN) return { ok: false, reason: `Usernames can be up to ${MAX_LEN} characters (spaces and symbols count).` };
  if (/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/.test(name)) return { ok: false, reason: 'That username has characters that can\'t be used.' };
  if (RESERVED.has(keyOf(name))) return { ok: false, reason: 'That username is reserved. Try another one.' };
  if (offensive(name)) return { ok: false, reason: 'That username isn\'t allowed. Please pick a different one.' };
  return { ok: true, name, key: keyOf(name) };
}

// ---------- storage ----------
const env = process.env;
const REDIS_URL = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL, REDIS_TOKEN = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
async function redis(...cmd) {
  const r = await fetch(REDIS_URL, { method: 'POST', headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd.map(String)) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error('database: ' + (d.error || r.status));
  return d.result;
}
// The same commands in memory (tests only)
const MEM = { kv: new Map(), exp: new Map(), sets: new Map(), z: new Map() };
function mem(op, ...a) {
  const now = Date.now(), live = k => { const e = MEM.exp.get(k); if (e && e < now) { MEM.kv.delete(k); MEM.exp.delete(k); } return MEM.kv.has(k); };
  switch (op) {
    case 'GET': return live(a[0]) ? MEM.kv.get(a[0]) : null;
    case 'SET': {
      const [k, v, ...o] = a; if (o.includes('NX') && live(k)) return null;
      MEM.kv.set(k, String(v)); const ex = o.indexOf('EX'); if (ex >= 0) MEM.exp.set(k, now + +o[ex + 1] * 1000); else MEM.exp.delete(k); return 'OK';
    }
    case 'DEL': return [MEM.kv.delete(a[0]), MEM.sets.delete(a[0])].some(Boolean) ? 1 : 0;
    case 'SADD': { const s = MEM.sets.get(a[0]) || new Set(); MEM.sets.set(a[0], s); const n = s.size; a.slice(1).forEach(x => s.add(String(x))); return s.size - n; }
    case 'SREM': { const s = MEM.sets.get(a[0]); if (!s) return 0; let n = 0; a.slice(1).forEach(x => { if (s.delete(String(x))) n++; }); return n; }
    case 'SMEMBERS': return [...(MEM.sets.get(a[0]) || [])];
    case 'SISMEMBER': return (MEM.sets.get(a[0]) || new Set()).has(String(a[1])) ? 1 : 0;
    case 'SCARD': return (MEM.sets.get(a[0]) || new Set()).size;
    case 'ZADD': { const z = MEM.z.get(a[0]) || new Set(); MEM.z.set(a[0], z); z.add(String(a[2])); return 1; }
    case 'ZREM': { const z = MEM.z.get(a[0]); return z && z.delete(String(a[1])) ? 1 : 0; }
    case 'ZRANGE': { // ZRANGE key [min (max BYLEX LIMIT off n
      const z = [...(MEM.z.get(a[0]) || [])].sort(), lo = a[1].slice(1), hi = a[2].slice(1), n = +a[6];
      return z.filter(m => m >= lo && m < hi).slice(0, n);
    }
  }
  throw new Error('unknown command ' + op);
}
const db = (...cmd) => REDIS_URL && REDIS_TOKEN ? redis(...cmd) : mem(...cmd);
const ready = () => !!(REDIS_URL && REDIS_TOKEN) || env.ACCOUNTS_MEMORY === '1';

const hash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
async function getUser(key) { const v = await db('GET', 'u:' + key); return v ? JSON.parse(v) : null; }
// The signed-in user making the request, or null
async function auth(b) {
  if (!b || typeof b.user !== 'string' || typeof b.token !== 'string') return null;
  const key = keyOf(b.user), u = await getUser(key);
  if (!u || !crypto.timingSafeEqual(Buffer.from(u.th), Buffer.from(hash(b.token)))) return null;
  return Object.assign({ key }, u);
}
const sorted = async k => (await db('SMEMBERS', k)).sort((a, b) => a.localeCompare(b));
const friendsOf = key => sorted('f:' + key);
// Friend requests: rq:<key> = names asking to be my friend, rqo:<key> = names I asked
const requestsOf = key => sorted('rq:' + key);
const sentOf = key => sorted('rqo:' + key);
async function lists(me) { return { friends: await friendsOf(me.key), requests: await requestsOf(me.key), sent: await sentOf(me.key) }; }
async function befriend(a, b) { // a and b are {key, name}; makes it two-way and clears any requests between them
  await db('SADD', 'f:' + a.key, b.name); await db('SADD', 'f:' + b.key, a.name);
  await db('SREM', 'rq:' + a.key, b.name); await db('SREM', 'rq:' + b.key, a.name);
  await db('SREM', 'rqo:' + a.key, b.name); await db('SREM', 'rqo:' + b.key, a.name);
}
async function invitesOf(key) {
  const v = await db('GET', 'inv:' + key); let list = v ? JSON.parse(v) : [];
  list = list.filter(i => Date.now() - i.at < INVITE_TTL * 1000); return list;
}
// Notices for a player (for example "Rocket Kid changed their username to Rocket Queen"), shown once by their game
const NOTICE_TTL = 3 * 24 * 3600;
async function noticesOf(key) { const v = await db('GET', 'nt:' + key); return v ? JSON.parse(v) : []; }
async function addNotice(key, text) { const list = (await noticesOf(key)).concat({ text, at: Date.now() }).slice(-20); await db('SET', 'nt:' + key, JSON.stringify(list), 'EX', NOTICE_TTL); }
// Friends used to be added one way. Any friendship that's still one way becomes a friend request the other
// person can accept or decline (done once per account; new friendships are always two-way).
async function fixOneWay(me) {
  if (await db('GET', 'mig:' + me.key)) return;
  for (const n of await friendsOf(me.key)) {
    const k = keyOf(n), u = await getUser(k);
    if (!u) { await db('SREM', 'f:' + me.key, n); continue; }
    if (!(await db('SISMEMBER', 'f:' + k, me.name))) { await db('SREM', 'f:' + me.key, n); await db('SADD', 'rq:' + k, me.name); await db('SADD', 'rqo:' + me.key, u.name); }
  }
  await db('SET', 'mig:' + me.key, '1');
}
const saveInvites = (key, list) => list.length ? db('SET', 'inv:' + key, JSON.stringify(list), 'EX', INVITE_TTL) : db('DEL', 'inv:' + key);

// ---------- requests ----------
async function handle(a, b) {
  switch (a) {
    case 'check': { // is this username free?
      const c = checkName(b.name); if (!c.ok) return { ok: true, available: false, reason: c.reason };
      const taken = !!(await getUser(c.key));
      return { ok: true, available: !taken, reason: taken ? 'Someone already has that username. Please pick a different one.' : '' };
    }
    case 'register': {
      const c = checkName(b.name); if (!c.ok) return { ok: false, reason: c.reason };
      const token = crypto.randomBytes(24).toString('hex');
      const made = await db('SET', 'u:' + c.key, JSON.stringify({ name: c.name, th: hash(token), at: Date.now() }), 'NX');
      if (!made) return { ok: false, reason: 'Someone already has that username. Please pick a different one.' };
      await db('ZADD', 'names', 0, c.key + '\t' + c.name); await db('SET', 'mig:' + c.key, '1');
      return { ok: true, name: c.name, token };
    }
    case 'search': { // names starting with what you typed
      const q = keyOf(b.q || '').slice(0, MAX_LEN); if (!q) return { ok: true, names: [] };
      const me = keyOf(b.user || '');
      const cps = [...q], next = cps.slice(0, -1).join('') + String.fromCodePoint(cps[cps.length - 1].codePointAt(0) + 1); // everything starting with q sorts below this
      const rows = await db('ZRANGE', 'names', '[' + q, '(' + next, 'BYLEX', 'LIMIT', 0, 12);
      return { ok: true, names: rows.map(r => r.split('\t')).filter(([k]) => k !== me).map(([, n]) => n).slice(0, 10) };
    }
  }
  const me = await auth(b);
  if (!me) return { ok: false, reason: 'Your account could not be found on this device. Create a username again.', signedOut: true };
  switch (a) {
    case 'me': await fixOneWay(me); return Object.assign({ ok: true, name: me.name }, await lists(me));
    case 'rename': { // change your username; friends, requests and invites follow the new name
      const c = checkName(b.name); if (!c.ok) return { ok: false, reason: c.reason };
      if (c.name === me.name) return Object.assign({ ok: true, name: me.name }, await lists(me));
      await fixOneWay(me);
      const old = { key: me.key, name: me.name }, neu = { key: c.key, name: c.name }, moved = old.key !== neu.key;
      const rec = JSON.stringify({ name: neu.name, th: me.th, at: me.at, renamed: Date.now() });
      if (!moved) await db('SET', 'u:' + old.key, rec); // only capitals or spacing changed
      else {
        if (!(await db('SET', 'u:' + neu.key, rec, 'NX'))) return { ok: false, reason: 'Someone already has that username. Please pick a different one.' };
        await db('DEL', 'u:' + old.key);
      }
      await db('ZREM', 'names', old.key + '\t' + old.name); await db('ZADD', 'names', 0, neu.key + '\t' + neu.name);
      const friends = await friendsOf(old.key), inc = await requestsOf(old.key), out = await sentOf(old.key);
      if (moved) for (const pre of ['f:', 'rq:', 'rqo:']) { const m = await db('SMEMBERS', pre + old.key); if (m.length) await db('SADD', pre + neu.key, ...m); await db('DEL', pre + old.key); }
      const swap = async k => { if (await db('SREM', k, old.name)) await db('SADD', k, neu.name); };
      for (const f of friends) {
        const fk = keyOf(f); await swap('f:' + fk);
        const list = await invitesOf(fk); let ch = false; for (const i of list) if (keyOf(i.from) === old.key) { i.from = neu.name; ch = true; }
        if (ch) await saveInvites(fk, list);
        await addNotice(fk, `${old.name} changed their username to ${neu.name}`);
      }
      for (const r of inc) await swap('rqo:' + keyOf(r));
      for (const t of out) await swap('rq:' + keyOf(t));
      if (moved) {
        const inv = await invitesOf(old.key); if (inv.length) await saveInvites(neu.key, inv); await db('DEL', 'inv:' + old.key);
        const nt = await noticesOf(old.key); if (nt.length) await db('SET', 'nt:' + neu.key, JSON.stringify(nt), 'EX', NOTICE_TTL); await db('DEL', 'nt:' + old.key);
        await db('SET', 'mig:' + neu.key, '1'); await db('DEL', 'mig:' + old.key);
      }
      return Object.assign({ ok: true, name: neu.name }, await lists(neu));
    }
    case 'add': { // sends a friend request (or accepts theirs if they already asked you)
      const f = await getUser(keyOf(b.friend || ''));
      if (!f) return { ok: false, reason: 'There is nobody with that username.' };
      const fk = keyOf(f.name), them = { key: fk, name: f.name };
      if (fk === me.key) return { ok: false, reason: 'That\'s you!' };
      if (await db('SISMEMBER', 'f:' + me.key, f.name)) return Object.assign({ ok: true, already: true, name: f.name }, await lists(me));
      if (await db('SCARD', 'f:' + me.key) >= MAX_FRIENDS) return { ok: false, reason: `You can have up to ${MAX_FRIENDS} friends.` };
      if (await db('SISMEMBER', 'rq:' + me.key, f.name)) { await befriend(me, them); return Object.assign({ ok: true, accepted: true, name: f.name }, await lists(me)); }
      if (await db('SCARD', 'rq:' + fk) >= MAX_FRIENDS) return { ok: false, reason: `${f.name} has too many friend requests waiting right now.` };
      await db('SADD', 'rq:' + fk, me.name); await db('SADD', 'rqo:' + me.key, f.name);
      return Object.assign({ ok: true, requested: true, name: f.name }, await lists(me));
    }
    case 'respond': { // accept or decline a friend request
      const from = (await requestsOf(me.key)).find(n => keyOf(n) === keyOf(b.from || ''));
      if (!from) return Object.assign({ ok: false, reason: 'That friend request is no longer there.' }, await lists(me));
      const them = { key: keyOf(from), name: from };
      if (b.accept && await getUser(them.key)) {
        if (await db('SCARD', 'f:' + me.key) >= MAX_FRIENDS) return { ok: false, reason: `You can have up to ${MAX_FRIENDS} friends.` };
        await befriend(me, them);
      } else { await db('SREM', 'rq:' + me.key, from); await db('SREM', 'rqo:' + them.key, me.name); }
      return Object.assign({ ok: true, accepted: !!b.accept, name: from }, await lists(me));
    }
    case 'remove': { // unfriends both ways, and cancels requests either way
      const n = clean(b.friend), k = keyOf(n), u = await getUser(k), name = u ? u.name : n;
      await db('SREM', 'f:' + me.key, name); await db('SREM', 'rq:' + me.key, name); await db('SREM', 'rqo:' + me.key, name);
      await db('SREM', 'f:' + k, me.name); await db('SREM', 'rq:' + k, me.name); await db('SREM', 'rqo:' + k, me.name);
      return Object.assign({ ok: true }, await lists(me));
    }
    case 'invite': {
      const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length !== 5) return { ok: false, reason: 'Make an online room first, then invite your friends.' };
      const friends = await friendsOf(me.key), to = friends.find(n => keyOf(n) === keyOf(b.to || ''));
      if (!to) return { ok: false, reason: 'You can only invite people on your friends list.' };
      const list = (await invitesOf(keyOf(to))).filter(i => keyOf(i.from) !== me.key);
      list.push({ from: me.name, code, at: Date.now() });
      await saveInvites(keyOf(to), list.slice(-10));
      return { ok: true };
    }
    case 'invites': {
      await fixOneWay(me);
      const notices = await noticesOf(me.key); if (notices.length) await db('DEL', 'nt:' + me.key);
      return { ok: true, notices, invites: await invitesOf(me.key), requests: await requestsOf(me.key), sent: await sentOf(me.key), friends: await friendsOf(me.key) };
    }
    case 'answer': { // accept or decline: either way the invite goes away
      const list = await invitesOf(me.key), inv = list.find(i => keyOf(i.from) === keyOf(b.from || ''));
      await saveInvites(me.key, list.filter(i => i !== inv));
      if (!inv) return { ok: false, reason: 'That invite has expired.' };
      return { ok: true, code: b.accept ? inv.code : null };
    }
  }
  return { ok: false, reason: 'Unknown request.' };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const send = (code, obj) => { res.statusCode = code; res.end(JSON.stringify(obj)); };
  // (a normal answer, not an error code, so browsers don't log it as a failure on every visit)
  if (!ready()) return send(200, { ok: false, notSetUp: true, reason: 'Accounts aren\'t switched on for this website yet.' });
  try {
    let body = req.body;
    if (body === undefined) body = await new Promise(r => { let d = ''; req.on('data', c => { d += c; if (d.length > 4000) req.destroy(); }); req.on('end', () => r(d)); req.on('error', () => r('')); });
    if (typeof body === 'string') { try { body = body ? JSON.parse(body) : {}; } catch (e) { body = {}; } }
    body = body && typeof body === 'object' ? body : {};
    const url = new URL(req.url, 'http://x'), a = url.searchParams.get('a') || body.a;
    if (req.method === 'GET') for (const [k, v] of url.searchParams) if (!(k in body)) body[k] = v;
    send(200, await handle(a, body));
  } catch (e) {
    send(500, { ok: false, reason: 'The account server had a problem. Try again in a moment.' });
  }
};
module.exports.checkName = checkName; // for tests
module.exports._mem = mem;
