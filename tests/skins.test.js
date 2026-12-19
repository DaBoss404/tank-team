// Skins: every tank has its own look (barrel + hull pattern + turret emblem), and all of them render.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split(/[?#]/)[0]) === '/' ? 'index.html' : decodeURIComponent(q.url.split(/[?#]/)[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html' : 'text/javascript' }); r.end(d); } }); }).listen(0);
  const port = srv.address().port, b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`http://localhost:${port}/index.html#debug`); await p.waitForTimeout(400);
  const r = await p.evaluate(() => {
    const { CHASSIS, ETYPES, SKINS, R, drawStyledTank, setCtx } = window.RR_DEBUG;
    const keys = [...new Set([...Object.keys(CHASSIS), ...Object.keys(ETYPES)])];
    const missing = keys.filter(k => !SKINS[k]);
    const seen = {}, dup = [];
    for (const k of keys) { if (k === 'dcy') continue; const id = SKINS[k] && SKINS[k].join('/'); if (seen[id]) dup.push(k + '=' + seen[id]); seen[id] = k; }
    const allKeyed = Object.entries(CHASSIS).every(([k, v]) => v.key === k) && Object.entries(ETYPES).every(([k, v]) => v.key === k);
    // draw every tank on one sheet
    const sheet = document.createElement('canvas'); sheet.width = 1280; sheet.height = 880; sheet.id = 'sheet';
    const ctx = sheet.getContext('2d'), old = setCtx(ctx); ctx.fillStyle = '#e9dcc0'; ctx.fillRect(0, 0, 1280, 880);
    ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
    const pairs = [...Object.keys(CHASSIS).map(k => ['P', k]), ...Object.keys(ETYPES).filter(k => !CHASSIS[k]).map(k => ['E', k])];
    pairs.forEach(([kind, k], i) => {
      const x = 50 + (i % 13) * 98, y = 50 + Math.floor(i / 13) * 100;
      const S = kind === 'P' ? CHASSIS[k] : ETYPES[k];
      const t = { x, y, r: R, body: 0, turret: -.5, hit: 0 };
      drawStyledTank(t, S, kind === 'P' ? (S.elite ? '#b58cf0' : '#3b82f6') : S.color, kind === 'P' ? '#1e3a8a' : 'rgba(20,14,8,.85)', 1);
      ctx.fillStyle = '#222'; ctx.fillText(S.name, x, y + 36);
    });
    document.body.appendChild(sheet); sheet.style.cssText = 'position:fixed;left:0;top:0;z-index:99999';
    setCtx(old);
    return { n: keys.length, missing, dup, allKeyed };
  });
  ok(r.missing.length === 0, 'every tank has a skin (' + r.n + ' tanks) ' + r.missing.join(','));
  ok(r.dup.length === 0, 'no two tanks share a skin ' + r.dup.join(','));
  ok(r.allKeyed, 'every tank definition knows its key');
  await p.locator('#sheet').screenshot({ path: process.env.SHOT || path.join(root, 'tests', 'skins-sheet.png') });
  ok(errs.length === 0, 'drawing all tanks threw no errors ' + errs.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); srv.close(); process.exit(fail ? 1 : 0);
})();
