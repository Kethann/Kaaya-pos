'use strict';
// The online copy, against a stand-in for Firebase on this computer. Run with: node --test
const test = require('node:test'), assert = require('node:assert/strict'), http = require('node:http'), { spawn } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const E = require('../frontend/js/engine.js'), Cloud = require('../backend/cloud.js');

/* ---------- a pretend Firebase: sign-in, commit, read ---------- */
const fake = { down: false, rulesOpen: false, rulesMissing: false, docs: new Map(), commits: 0, signIns: 0, password: 'right-pass' };
const PROJECT = 'kaaya-test-1', BASE = `/v1/projects/${PROJECT}/databases/(default)/documents`;
const mock = http.createServer((req, res) => {
  let b = ''; req.on('data', c => { b += c; }); req.on('end', () => {
    const send = (code, j) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (fake.down) return send(503, { error: { status: 'UNAVAILABLE' } });
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword') {
      fake.signIns++; const j = JSON.parse(b);
      if (u.searchParams.get('key') !== 'AIzaFakeKeyForTests_0123456789') return send(400, { error: { message: 'API key not valid. Please pass a valid API key.' } });
      if (j.email !== 'shop@kaaya.test' || j.password !== fake.password) return send(400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } });
      return send(200, { idToken: 'token-' + fake.signIns, localId: 'ShopUid123', expiresIn: '3600' });
    }
    if (!/^Bearer token-\d+$/.test(req.headers.authorization || '')) return send(401, { error: { status: 'UNAUTHENTICATED' } });
    if (req.method === 'POST' && u.pathname === BASE + ':commit') {
      if (fake.rulesMissing) return send(403, { error: { status: 'PERMISSION_DENIED' } });
      fake.commits++; for (const w of JSON.parse(b).writes) fake.docs.set(w.update.name.slice(BASE.length - 3), w.update.fields); return send(200, {});
    }
    if (req.method === 'GET' && u.pathname === BASE + '/shop/check') return fake.rulesOpen ? send(200, {}) : send(403, { error: { status: 'PERMISSION_DENIED' } });
    send(404, { error: { status: 'NOT_FOUND' } });
  });
});
const bills = () => [...fake.docs].filter(([k]) => k.startsWith('bills/')).map(([k, f]) => ({ id: k.slice(6), at: Number(f.at.integerValue), total: Number(f.total.integerValue), day: f.day.stringValue, cancelled: f.cancelled.booleanValue, no: f.no.stringValue, bill: JSON.parse(f.json.stringValue) }));
const until = async (what, f, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = f(); if (v) return v; await new Promise(r => setTimeout(r, 100)); } throw new Error('Timed out waiting for ' + what); };

/* ---------- the real POS, pointed at the pretend Firebase ---------- */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-cloud-')), PORT = 4900 + Math.floor(Math.random() * 90), url = `http://127.0.0.1:${PORT}`;
let proc, out = '', host;
const writeCfg = more => fs.writeFileSync(path.join(dir, 'cloud.json'), JSON.stringify({ apiKey: 'AIzaFakeKeyForTests_0123456789', projectId: PROJECT, shopEmail: 'shop@kaaya.test', shopPassword: 'right-pass', ownerEmails: ['Owner@Gmail.com'], ...more }));
const start = async () => {
  out = ''; proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, '../backend/server.js')], { env: { ...process.env, PORT, POS_DATA: dir, FIREBASE_AUTH_EMULATOR_HOST: host, FIRESTORE_EMULATOR_HOST: host } });
  proc.stdout.on('data', d => { out += d; }); proc.stderr.on('data', d => { out += d; });
  for (let i = 0; i < 80; i++) { try { await fetch(url); return; } catch { await new Promise(r => setTimeout(r, 100)); } } throw new Error('no start: ' + out);
};
const stop = sig => new Promise(r => { if (proc.exitCode !== null) return r(); proc.once('exit', r); proc.kill(sig); });
const login = async pin => { const r = await fetch(url + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) }); return r.headers.get('set-cookie').split(';')[0]; };
let n = 0; const cmd = async (c, name, args) => { const r = await fetch(url + '/api/cmd', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: c }, body: JSON.stringify({ cmd: name, args, cid: `cloud-test-${Date.now()}-${++n}` }) }); return { ok: r.ok, ...(await r.json()) }; };
const live = async c => { const a = new AbortController(), r = await fetch(url + '/api/live', { headers: { Cookie: c }, signal: a.signal }), rd = r.body.getReader(); let s = ''; while (!/data: .*\n\n/.test(s)) s += Buffer.from((await rd.read()).value).toString(); a.abort(); return JSON.parse(/data: (.*)\n\n/.exec(s)[1]); };
async function sell(cash, extra = {}) {
  const { order } = await cmd(cash, 'order.send', { type: 'take', name: 'Ravi', lines: [{ item: 'i104', qty: 2, opts: [] }] });
  const v = await live(cash), total = E.price(E.unbilled(v.orders[order]), v.settings).total;
  const r = await cmd(cash, 'bill.pay', { order, payments: [{ m: 'cash', amt: total }], ...extra }); if (!r.ok) throw new Error(r.error); return r.bill;
}

test.before(async () => { await new Promise(r => mock.listen(0, '127.0.0.1', r)); host = `127.0.0.1:${mock.address().port}`; });
test.after(async () => { if (proc) await stop(); mock.close(); });

test('bills made before the online copy was switched on go up once it is', async () => {
  await start(); assert.match(out, /Online copy\s+off \(no data\/cloud\.json/);
  const cash = await login('2222'), first = await sell(cash);
  await new Promise(r => setTimeout(r, 300)); assert.equal(fake.commits, 0, 'nothing is sent while it is off');
  await stop(); writeCfg(); await start(); assert.match(out, /Online copy\s+on, to Firebase project kaaya-test-1/);
  const got = await until('the old bill', () => bills().find(b => b.id === first.id));
  assert.equal(got.total, first.total); assert.equal(got.no, first.no); assert.equal(got.at, first.at); assert.equal(got.day, E.dayKey(first.at)); assert.equal(got.cancelled, false);
  const info = await until('the shop info', () => fake.docs.get('shop/info')); assert.equal(info.name.stringValue, 'Kaaya Cafe and Restaurant'); assert.ok(Math.abs(Number(info.seen.integerValue) - Date.now()) < 60000);
});

test('a new bill goes up within seconds, without the guest mobile number or name', async () => {
  const cash = await login('2222'), b = await sell(cash, { phone: '9876543210', name: 'Asha Rao' });
  assert.equal(b.phone, '9876543210', 'the shop keeps the number');
  const got = await until('the new bill', () => bills().find(x => x.id === b.id), 10000);
  assert.equal(got.bill.phone, undefined); assert.equal(got.bill.custName, undefined); assert.equal(got.bill.total, b.total); assert.deepEqual(got.bill.rows, b.rows);
  assert.ok(!JSON.stringify([...fake.docs.values()]).includes('9876543210'), 'the number is nowhere online');
  const r = E.report(bills().map(x => x.bill), {}); assert.equal(r.bills, 2, 'the dashboard can use the same report code');
});

test('a cancelled bill is updated online', async () => {
  const cash = await login('2222'), owner = await login('1111'), b = await sell(cash);
  await until('the bill', () => bills().find(x => x.id === b.id), 10000);
  const c = await cmd(owner, 'bill.cancel', { bill: b.id, reason: 'Wrong order' }); assert.ok(c.ok, c.error);
  const got = await until('the cancelled bill', () => bills().find(x => x.id === b.id && x.cancelled), 10000); assert.equal(got.bill.cancelled.reason, 'Wrong order');
});

test('no internet and a power cut: bills wait on this computer and all go up later', async () => {
  fake.down = true; const cash = await login('2222'), made = [];
  for (let i = 0; i < 3; i++) made.push(await sell(cash));
  await until('the waiting message', () => /not sent: .*bills? wait/.test(out), 15000);
  await stop('SIGKILL'); fake.down = false; await start();             // power cut while offline, then power and internet come back
  for (const b of made) await until('bill ' + b.no, () => bills().find(x => x.id === b.id), 15000);
  assert.ok(Number(fake.docs.get('shop/info').waiting.integerValue) === 0);
});

test('a wrong password does not stop billing, and says what to fix', async () => {
  await stop(); fake.password = 'changed'; await start();
  const cash = await login('2222'), b = await sell(cash); assert.ok(b.id, 'billing works');
  await until('the message', () => /shopEmail or shopPassword in cloud\.json is wrong/.test(out), 10000);
  fake.password = 'right-pass'; await stop(); await start();
  await until('the bill after the fix', () => bills().find(x => x.id === b.id), 15000);
});

test('rules not published: the POS says so and keeps the bills', async () => {
  fake.rulesMissing = true; const cash = await login('2222'), b = await sell(cash);
  await until('the message', () => /security rules are not published/.test(out), 10000);
  fake.rulesMissing = false; await stop(); await start();
  await until('the bill', () => bills().find(x => x.id === b.id), 15000);
});

test('the demo never sends anything; broken cloud.json is reported', async () => {
  await stop(); const before = fake.commits;
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, '../backend/server.js'), '--demo'], { env: { ...process.env, PORT, POS_DATA: dir, FIREBASE_AUTH_EMULATOR_HOST: host, FIRESTORE_EMULATOR_HOST: host } }); out = '';
  proc.stdout.on('data', d => { out += d; }); await until('demo start', () => /Online copy\s+off in the demo/.test(out)); await new Promise(r => setTimeout(r, 4000));
  assert.equal(fake.commits, before); await stop();
  fs.writeFileSync(path.join(dir, 'cloud.json'), '{ "apiKey": "x", }'); await start(); assert.match(out, /not valid JSON/); assert.match(out, /Online copy\s+OFF: data\/cloud\.json needs fixing/);
  const cash = await login('2222'); assert.ok((await sell(cash)).id, 'billing still works');
});

test('the online check makes the files and catches unpublished or open rules', async () => {
  const fb = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-fb-')), d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-cfg-')), lines = [], print = t => lines.push(t);
  process.env.FIREBASE_AUTH_EMULATOR_HOST = host; process.env.FIRESTORE_EMULATOR_HOST = host;
  try {
    assert.equal(await Cloud.check(d2, fb, print), false); assert.ok(fs.existsSync(path.join(d2, 'cloud.json')), 'a cloud.json to fill in is made');
    assert.equal(await Cloud.check(d2, fb, print), false); assert.match(lines.join('\n'), /apiKey:/);
    fs.copyFileSync(path.join(dir, 'cloud.json'), path.join(d2, 'cloud.json')); writeCfg(); fs.copyFileSync(path.join(dir, 'cloud.json'), path.join(d2, 'cloud.json'));
    fake.rulesMissing = true; lines.length = 0; assert.equal(await Cloud.check(d2, fb, print), false); assert.match(lines.join('\n'), /rules are not published yet/);
    const rules = fs.readFileSync(path.join(fb, 'firestore.rules'), 'utf8'); assert.match(rules, /request\.auth\.uid == 'ShopUid123'/); assert.match(rules, /in \['owner@gmail\.com'\]/);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(fb, '.firebaserc'), 'utf8')), { projects: { default: PROJECT } }); assert.ok(fs.existsSync(path.join(fb, 'public', 'engine.js')));
    const web = fs.readFileSync(path.join(fb, 'public', 'firebase-config.json'), 'utf8'), shop = JSON.parse(fs.readFileSync(path.join(d2, 'cloud.json'), 'utf8'));   // for GitHub or Cloudflare Pages
    assert.deepEqual(Object.keys(JSON.parse(web)).sort(), ['apiKey', 'authDomain', 'projectId']); assert.equal(JSON.parse(web).projectId, PROJECT); assert.ok(!web.includes(shop.shopPassword), 'the public file never holds the shop password');
    fake.rulesMissing = false; fake.rulesOpen = true; lines.length = 0; assert.equal(await Cloud.check(d2, fb, print), false); assert.match(lines.join('\n'), /can READ the data/);
    fake.rulesOpen = false; lines.length = 0; assert.equal(await Cloud.check(d2, fb, print), true, lines.join('\n')); assert.match(lines.join('\n'), /All good/);
  } finally { delete process.env.FIREBASE_AUTH_EMULATOR_HOST; delete process.env.FIRESTORE_EMULATOR_HOST; }
});

test('document names are always safe for Firestore', () => {
  assert.equal(Cloud.docId('mk3x9a1b2c'), 'mk3x9a1b2c'); assert.match(Cloud.docId('a/b'), /^h[0-9a-f]{40}$/); assert.match(Cloud.docId('__x__'), /^h[0-9a-f]{40}$/);
  const cfg = { projectId: 'p', sendGuestDetails: true }, d = Cloud.billDoc(cfg, { id: 'x', at: 1, total: 5, phone: '9876543210', custName: 'A' });
  assert.equal(JSON.parse(d.update.fields.json.stringValue).phone, '9876543210', 'sendGuestDetails: true keeps them');
});

test('the dashboard address can be another host, such as Cloudflare Pages; anything but https is ignored', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-dash-')), base = { apiKey: 'AIzaFakeKeyForTests_0123456789', projectId: 'kaaya-test-2', shopEmail: 'shop@kaaya.test', shopPassword: 'right-pass', ownerEmails: ['o@gmail.com'] };
  const read = more => { fs.writeFileSync(path.join(d, 'cloud.json'), JSON.stringify({ ...base, ...more })); return Cloud.readConfig(d).cfg; };
  assert.equal(read({ dashboard: 'https://kaaya-pos.pages.dev' }).dashboard, 'https://kaaya-pos.pages.dev');
  assert.equal(read({ dashboard: 'javascript:alert(1)' }).dashboard, ''); assert.equal(read({}).dashboard, '');
  fs.rmSync(d, { recursive: true, force: true });
});

test('test viewers are allowed by their user id only, never the shop account, and a broken id is dropped', () => {
  const shop = 'ShopUid1234567890abcdef', v = 'ViewerUid1234567890abcd', r = Cloud.rulesText(shop, ['o@gmail.com'], [{ email: 't@kaaya.test', uid: v }]);
  assert.match(r, new RegExp(`request\\.auth\\.uid in \\['${v}'\\] && request\\.auth\\.uid != '${shop}'`)); assert.match(r, /allow read: if owner\(\) \|\| viewer\(\)/);
  assert.match(Cloud.rulesText(shop, ['o@gmail.com']), /request\.auth\.uid in \[\]/, 'no viewers: nobody but the owner reads');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-view-'));
  fs.writeFileSync(path.join(d, 'cloud.json'), JSON.stringify({ apiKey: 'AIzaFakeKeyForTests_0123456789', projectId: 'kaaya-test-2', shopEmail: 'shop@kaaya.test', shopPassword: 'right-pass', ownerEmails: ['o@gmail.com'], testViewers: [{ email: 'T@Kaaya.test', uid: v }, { email: 'x@y.z', uid: "a'] || true || ['" }] }));
  assert.deepEqual(Cloud.readConfig(d).cfg.testViewers, [{ email: 't@kaaya.test', uid: v }]); fs.rmSync(d, { recursive: true, force: true });
});
