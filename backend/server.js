/* The counter computer runs this. Tablets and the kitchen screen open it over the shop Wi-Fi.
   Needs only Node 22.13 or newer: no npm install, no internet. */
'use strict';
const major = process.versions.node.split('.').map(Number);
if (major[0] < 22 || (major[0] === 22 && major[1] < 13)) { console.error(`This needs Node 22.13 or newer. You have ${process.versions.node}. Install the LTS version from nodejs.org.`); process.exit(1); }
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto'), zlib = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');                    // the cafe-pos folder: frontend/ beside backend/, data/ at the top
const E = require('../frontend/js/engine.js'), Data = require('../frontend/js/import-export.js'), Seed = require('../frontend/js/demo-seed.js'), Weekly = require('./weekly.js');

const DEMO = process.argv.includes('--demo');
const PORT = Number(process.env.PORT || 4300);
const DIR = process.env.POS_DATA || path.join(ROOT, 'data');
const FILE = path.join(DIR, DEMO ? 'demo.db' : 'pos.db');
fs.mkdirSync(DIR, { recursive: true });
if (DEMO) try { for (const x of ['', '-wal', '-shm']) fs.rmSync(FILE + x, { force: true }); } catch { console.error(`The demo is already running on this computer. Close the other window first.`); process.exit(1); }

/* ---------- storage ---------- */
const db = new DatabaseSync(FILE);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
  CREATE TABLE IF NOT EXISTS docs(kind TEXT, id TEXT, at INTEGER, json TEXT NOT NULL, PRIMARY KEY(kind,id)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS docs_at ON docs(kind, at);
  CREATE TABLE IF NOT EXISTS audit(n INTEGER PRIMARY KEY, at INTEGER, who TEXT, what TEXT);
  CREATE TABLE IF NOT EXISTS done(cid TEXT PRIMARY KEY, at INTEGER, json TEXT);
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, staff TEXT, at INTEGER);`);
const put = db.prepare('INSERT INTO docs(kind,id,at,json) VALUES(?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET at=excluded.at,json=excluded.json');
const del = db.prepare('DELETE FROM docs WHERE kind=? AND id=?');
if (!db.prepare("SELECT 1 FROM pragma_table_info('audit') WHERE name='kind'").get()) db.exec('ALTER TABLE audit ADD COLUMN kind TEXT');   // older data: history gets categories
const addAudit = db.prepare('INSERT INTO audit(at,who,what,kind) VALUES(?,?,?,?)');
const KINDS = ['meta', 'cats', 'items', 'tables', 'staff', 'orders', 'customers', 'shifts', 'photos', 'bills'];
const tx = f => { db.exec('BEGIN IMMEDIATE'); try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
const hash = pin => { const salt = crypto.randomBytes(16); return salt.toString('hex') + ':' + crypto.scryptSync(pin, salt, 32).toString('hex'); };
const match = (pin, h) => { const [s, k] = h.split(':'); return crypto.timingSafeEqual(crypto.scryptSync(pin, Buffer.from(s, 'hex'), 32), Buffer.from(k, 'hex')); };

let S;
function load() {
  S = Object.fromEntries(KINDS.map(k => [k, {}]));
  const recent = Date.now() - 3 * 864e5;
  for (const r of db.prepare('SELECT kind,id,json FROM docs WHERE kind NOT IN (\'bills\',\'shifts\')').all()) S[r.kind][r.id] = JSON.parse(r.json);
  for (const r of db.prepare('SELECT id,json FROM docs WHERE kind=\'shifts\' ORDER BY at DESC LIMIT 60').all()) S.shifts[r.id] = JSON.parse(r.json);
  const sh = E.openShift(S);                               // keep every bill of the open drawer, however long it stays open
  for (const r of db.prepare('SELECT id,json FROM docs WHERE kind=\'bills\' AND at>=?').all(Math.min(recent, sh ? sh.at : recent))) S.bills[r.id] = JSON.parse(r.json);
}
function firstRun() {
  S = Seed.base();
  Seed.team.forEach(([name, role, pin], i) => { S.staff['s' + i] = { id: 's' + i, name, role, hash: hash(pin), sample: true }; });
  const log = [];
  if (DEMO) Seed.busy(S, E, Date.now(), (now, actor, cmd) => ({ now, actor, touch() {}, drop() {}, log: w => log.push([now, actor.name, w, E.KIND(cmd)]) }));
  tx(() => { for (const k of KINDS) for (const id in S[k]) put.run(k, id, S[k][id].at || 0, JSON.stringify(S[k][id])); log.forEach(l => addAudit.run(...l)); });
}
if (db.prepare('SELECT count(*) n FROM docs').get().n) load(); else { firstRun(); load(); }

function backup(tag) {
  if (DEMO) return;
  const dir = path.join(DIR, 'backups'); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `pos-${E.dayKey(Date.now())}${tag ? '-' + tag : ''}.db`), tmp = f + '.new'; fs.rmSync(tmp, { force: true });
  db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`); fs.renameSync(tmp, f);
  fs.readdirSync(dir).filter(n => /^pos-.*\.db$/.test(n)).sort().slice(0, -30).forEach(n => fs.rmSync(path.join(dir, n)));
}
try { backup(); } catch (e) { console.error('Backup failed:', e.message); }

/* ---------- the daily copy: a full backup file, kept here and in a folder that leaves this computer ----------
   Google Drive for desktop (or OneDrive) syncs that folder, so a copy is safe off this computer. Each day has one file,
   rewritten while the day goes on, so the file of a date holds everything as it was at the end of that date. Any of them
   restores the whole POS: Backup & import, Restore a backup. Kept: the last 30 days, then the last file of each month. */
const COPY_CFG = path.join(DIR, 'backup-copy.json'), COPY_RE = /-backup-(\d{4}-\d{2}-\d{2})\.json\.gz$/;
const copy = { dir: '', last: null, error: '', busy: false, again: false, changed: true };
try { const c = JSON.parse(fs.readFileSync(COPY_CFG, 'utf8')); Object.assign(copy, { dir: typeof c.dir === 'string' ? c.dir : '', last: c.last || null, error: c.error || '' }); } catch { /* not set up yet */ }
const saveCopyCfg = () => { const t = COPY_CFG + '.new'; fs.writeFileSync(t, JSON.stringify({ dir: copy.dir, last: copy.last, error: copy.error }, null, 1)); fs.renameSync(t, COPY_CFG); };
function backupFile(now = Date.now()) {
  const data = Object.fromEntries(Data.KINDS.map(k => [k, {}]));
  for (const r of db.prepare('SELECT kind,id,json FROM docs').all()) if (data[r.kind]) data[r.kind][r.id] = JSON.parse(r.json);
  const history = db.prepare('SELECT at,who,what,kind FROM audit ORDER BY n').all().map(r => [r.at, r.who, r.what, r.kind]);
  return { name: Data.fileName(S.meta.settings, 'backup', 'json', now), text: Data.backupText(data, history, now) };
}
// Keep the last 30 days, and for older months the last file of each month (36 months). Only this POS's files are touched.
function prune(dir) {
  const files = fs.readdirSync(dir).filter(n => COPY_RE.test(n)).map(n => ({ n, d: COPY_RE.exec(n)[1] })).sort((a, b) => b.d.localeCompare(a.d) || a.n.localeCompare(b.n));
  const days = [...new Set(files.map(f => f.d))], keep = new Set(days.slice(0, 30)), months = new Set();
  for (const d of days) { const m = d.slice(0, 7); if (!months.has(m)) { months.add(m); if (months.size <= 36) keep.add(d); } }
  for (const f of files) if (!keep.has(f.d)) fs.rmSync(path.join(dir, f.n), { force: true });
}
function writeCopy(dir, name, gz) { const f = path.join(dir, name), t = f + '.new'; fs.writeFileSync(t, gz); fs.renameSync(t, f); prune(dir); }
// Make today's copy now. Several calls while one runs make one more run after it.
async function copyNow() {
  if (DEMO) return;
  if (copy.busy) { copy.again = true; return; }
  copy.busy = true; copy.changed = false;
  try {
    const now = Date.now(), b = backupFile(now), name = Data.fileName(S.meta.settings, 'backup', 'json.gz', now);
    const gz = await new Promise((ok, bad) => zlib.gzip(b.text, { level: 6 }, (e, r) => e ? bad(e) : ok(r)));
    const here = path.join(DIR, 'backups'); fs.mkdirSync(here, { recursive: true }); writeCopy(here, name, gz);
    if (copy.dir) {
      if (!fs.existsSync(copy.dir)) throw new Error(`The folder ${copy.dir} cannot be found. Is Google Drive running and signed in?`);
      writeCopy(copy.dir, name, gz);
      copy.last = { at: now, file: name, size: gz.length }; copy.error = '';
    }
  } catch (e) { copy.error = e.message || String(e); copy.changed = true; console.error('Backup copy failed:', copy.error); }
  finally { copy.busy = false; try { saveCopyCfg(); } catch { /* the status is shown from memory */ } tell(); if (copy.again) { copy.again = false; copyNow(); } }
}
// Where Google Drive for desktop or OneDrive keep their files on this computer: offered when the owner sets the folder.
let spots = null, spotsAt = 0;
function copySpots() {
  if (spots && Date.now() - spotsAt < 60000) return spots;
  const name = `${S.meta.settings.name.replace(/[^\w .-]/g, '').trim() || 'Cafe'} POS backups`, home = os.homedir(), out = [];
  const add = (label, base) => { try { if (base && fs.statSync(base).isDirectory()) out.push({ label, dir: path.join(base, name) }); } catch { /* not there */ } };
  if (process.platform === 'win32') for (const l of 'DEFGHIJKLMNOPQRSTUVWXYZ') add(`Google Drive (${l}:)`, `${l}:\\My Drive`);
  add('Google Drive', path.join(home, 'Google Drive', 'My Drive')); add('Google Drive', path.join(home, 'My Drive'));
  if (!out.length) add('Google Drive', path.join(home, 'Google Drive'));
  add('OneDrive', process.env.OneDrive);
  spots = out.filter((s, i) => out.findIndex(x => x.dir === s.dir) === i); spotsAt = Date.now(); return spots;
}
const copyView = () => DEMO ? { demo: true } : { dir: copy.dir, last: copy.last, error: copy.error, busy: copy.busy, spots: copy.dir ? [] : copySpots() };
// The owner chooses the folder (empty: stop copying off this computer), or asks for a copy now
function copyCmd(who, cmd, a) {
  if (who.role !== 'owner') throw new E.Refused('Your login cannot do that.');
  if (DEMO) throw new E.Refused('The demo keeps no backups.');
  if (cmd === 'copy.now') { copyNow(); return {}; }
  const dir = String(a.dir || '').trim().replace(/^"|"$/g, '');
  if (dir) {
    if (!path.isAbsolute(dir) || dir.length > 260) throw new E.Refused('Enter the full folder path, for example G:\\My Drive\\Kaaya POS backups.');
    const inData = path.relative(path.resolve(DIR), path.resolve(dir)); if (!inData || (!inData.startsWith('..') && !path.isAbsolute(inData))) throw new E.Refused('Choose a folder outside the POS data folder, one that Google Drive syncs.');
    if (!fs.existsSync(path.dirname(dir))) throw new E.Refused(`${path.dirname(dir)} cannot be found. Is Google Drive running and signed in?`);
    try { fs.mkdirSync(dir, { recursive: true }); const t = path.join(dir, '.pos-check'); fs.writeFileSync(t, 'ok'); fs.rmSync(t); } catch { throw new E.Refused('The POS cannot save files in that folder.'); }
  }
  copy.dir = dir ? path.resolve(dir) : ''; copy.error = ''; if (!dir) copy.last = null;
  saveCopyCfg(); addAudit.run(Date.now(), who.name, dir ? `Backup copies now go to ${copy.dir}` : 'Stopped the backup copies off this computer', 'setup');
  if (dir) copyNow(); else tell();
  return {};
}
db.prepare('DELETE FROM done WHERE at<?').run(Date.now() - 2 * 864e5);
db.prepare('DELETE FROM sessions WHERE at<?').run(Date.now() - 864e5);

/* ---------- the weekly report: every Monday morning, last week's sales go to the owner by email, as a PDF ----------
   Sent through the cafe's own mailbox (Gmail with an app password). The password stays in data/mail.json on this computer:
   it never reaches a screen. If the computer is off on Monday, the report goes as soon as it starts. */
const MAIL_CFG = path.join(DIR, 'mail.json'), SEND_HOUR = 9, EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i;
const mail = { to: [], user: '', pass: '', host: 'smtp.gmail.com', port: 465, last: null, done: '', error: '', busy: false, tried: 0 };
try { const c = JSON.parse(fs.readFileSync(MAIL_CFG, 'utf8')); for (const k of ['to', 'user', 'pass', 'host', 'port', 'last', 'done', 'error']) if (c[k] !== undefined) mail[k] = c[k]; } catch { /* not set up yet */ }
const saveMail = () => { const t = MAIL_CFG + '.new'; fs.writeFileSync(t, JSON.stringify({ to: mail.to, user: mail.user, pass: mail.pass, host: mail.host, port: mail.port, last: mail.last, done: mail.done, error: mail.error }, null, 1)); fs.renameSync(t, MAIL_CFG); };
const mailOn = () => !!(mail.to.length && mail.user && mail.pass);
const lastWeek = (now = Date.now()) => Data.weekSpan(E.dayKey(now - 7 * 864e5));
const nextSend = (now = Date.now()) => { const w = Data.weekSpan(E.dayKey(now)), at = w.from + SEND_HOUR * 36e5; return now < at || mail.done !== lastWeek(now).key ? at : at + 7 * 864e5; };
const mailView = () => DEMO ? { demo: true } : { to: mail.to, user: mail.user, host: mail.host, port: mail.port, pass: !!mail.pass, on: mailOn(), last: mail.last, error: mail.error, busy: mail.busy, next: mailOn() ? nextSend() : 0 };
function weekReport(day) {
  const sp = Data.weekSpan(day), bills = billsBetween(sp.from, sp.to), pp = Data.weekSpan(E.dayKey(sp.from - 864e5));
  const prev = Data.weekly(billsBetween(pp.from, pp.to), S, pp.key).total;
  return { rep: Data.weekly(bills, S, sp.key, prev), team: E.team(bills, {}) };
}
const mailError = e => e.code === 'ENOTFOUND' || e.code === 'EAI_AGAIN' || e.code === 'ECONNREFUSED' || e.code === 'ETIMEDOUT' || e.code === 'ECONNRESET' ? 'No internet, or the mail server could not be reached.' : e.message || String(e);
// Make the week's PDF, keep a copy, and email it. by: who pressed Send now, or empty when it goes by itself.
async function sendWeek(day, by) {
  if (mail.busy) return; mail.busy = true; mail.tried = Date.now(); tell();
  try {
    const s = S.meta.settings, { rep, team } = weekReport(day), name = Data.fileName(s, `weekly-${rep.week}`, 'pdf', 0);
    let pdf = null, note = '';
    try { pdf = await Weekly.pdf(Weekly.report(rep, s, team, Date.now())); } catch (e) { note = `The PDF could not be made on the counter computer (${e.message}). The numbers are above.`; }
    if (pdf) {
      try { const dir = path.join(DIR, 'reports'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), pdf); } catch { /* the email still goes */ }
      if (copy.dir) try { const dir = path.join(copy.dir, 'Weekly reports'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), pdf); } catch { /* Drive is optional */ }
    }
    await Weekly.send(mail, { from: mail.user, fromName: `${s.name} POS`, to: mail.to, subject: `${s.name}: weekly sales, ${rep.title}`, text: Weekly.text(rep, s, note), html: Weekly.summary(rep, s, note), files: pdf ? [{ name, type: 'application/pdf', data: pdf }] : [] });
    mail.last = { week: rep.week, title: rep.title, at: Date.now(), to: mail.to.join(', '), pdf: !!pdf }; mail.error = '';
    if (!by) mail.done = rep.week; else if (rep.week === lastWeek().key) mail.done = rep.week;
    addAudit.run(Date.now(), by || 'POS', `Weekly report for ${rep.title} emailed to ${mail.to.join(', ')}`, 'setup');
  } catch (e) { mail.error = mailError(e); console.error('Weekly report not sent:', mail.error); }
  finally { mail.busy = false; try { saveMail(); } catch { /* shown from memory */ } tell(); }
}
// Every few minutes: is last week's report due? A failed try waits 30 minutes before the next.
function mailDue(now = Date.now()) { return !DEMO && mailOn() && !mail.busy && now >= Data.weekSpan(E.dayKey(now)).from + SEND_HOUR * 36e5 && mail.done !== lastWeek(now).key && now - mail.tried > 30 * 6e4; }
function mailCmd(who, cmd, a) {
  if (who.role !== 'owner') throw new E.Refused('Your login cannot do that.');
  if (DEMO) throw new E.Refused('The demo does not send email.');
  if (cmd === 'mail.send') { if (!mailOn()) throw new E.Refused('Set up the weekly email first.'); if (mail.busy) throw new E.Refused('A report is being sent now.'); sendWeek(a.week ? String(a.week) : E.dayKey(Date.now() - 7 * 864e5), who.name); return {}; }
  if (a.off) { Object.assign(mail, { to: [], user: '', pass: '', last: null, error: '' }); saveMail(); addAudit.run(Date.now(), who.name, 'Stopped the weekly report email', 'setup'); tell(); return {}; }
  const to = [...new Set(String(a.to || '').split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))], user = String(a.user || '').trim().toLowerCase(), pass = String(a.pass || '').replace(/\s+/g, '');
  if (!to.length) throw new E.Refused('Enter the email address that gets the report.'); if (to.length > 5) throw new E.Refused('Up to 5 addresses.');
  const bad = to.find(x => !EMAIL.test(x)); if (bad) throw new E.Refused(`${bad} is not an email address.`);
  if (!EMAIL.test(user)) throw new E.Refused('Enter the email address that sends the report.');
  if (!pass && !mail.pass) throw new E.Refused('Enter the app password of that mailbox.'); if (pass && pass.length < 8) throw new E.Refused('That app password is too short.');
  const host = String(a.host || 'smtp.gmail.com').trim().toLowerCase(), port = Number(a.port || 465);
  if (!/^[a-z0-9.-]+$/.test(host)) throw new E.Refused('Enter the mail server, for example smtp.gmail.com.'); if (!Number.isInteger(port) || port < 1 || port > 65535) throw new E.Refused('Enter the mail server port, for example 465.');
  const fresh = !mailOn(); Object.assign(mail, { to, user, host, port, error: '' }); if (pass) mail.pass = pass;
  if (fresh && !mail.done) mail.done = lastWeek().key;          // the first automatic report is next Monday; Send now tries it today
  saveMail(); addAudit.run(Date.now(), who.name, `Weekly report email goes to ${to.join(', ')}`, 'setup'); tell();
  return {};
}

/* ---------- PIN checks ---------- */
const tries = new Map();   // address -> { n, until }
// The sample staff from the guide, while they still have the guide's PINs (those PINs are public in the README anyway).
// The list empties by itself as each PIN is changed or the person is made inactive, so a shop that is set up shows none.
const testers = () => Seed.team.map(([name, role, pin], i) => ({ s: S.staff['s' + i], pin })).filter(t => t.s && t.s.sample === true && !t.s.off).map(t => ({ name: t.s.name, role: t.s.role, pin: t.pin }));
// Through a Cloudflare Tunnel every visitor arrives from cloudflared on this computer. Only then is Cloudflare's header
// believed, so wrong PINs lock out that visitor alone, not every device. A tablet on the shop Wi-Fi cannot fake it.
const LOOP = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
// Opened through the shop's pages.dev address, every visitor reaches the tunnel from Cloudflare's servers. That page then
// names the real visitor, together with the secret in data/web-key.txt, and only a request carrying that secret is believed.
const WEB_KEY = (() => { try { return fs.readFileSync(path.join(DIR, 'web-key.txt'), 'utf8').trim(); } catch { return ''; } })();
const sha = t => crypto.createHash('sha256').update(String(t)).digest();
const keyOk = req => WEB_KEY.length >= 32 && typeof req.headers['x-kaaya-key'] === 'string' && crypto.timingSafeEqual(sha(req.headers['x-kaaya-key']), sha(WEB_KEY));
const IPISH = /^[0-9a-fA-F.:]{3,45}$/;
const clientIp = req => { const r = req.socket.remoteAddress || ''; if (!LOOP.has(r)) return r;
  const v = String(req.headers['x-kaaya-visitor'] || ''), h = String(req.headers['cf-connecting-ip'] || '');
  return IPISH.test(v) && keyOk(req) ? v : IPISH.test(h) ? h : r; };
// From the internet (a Cloudflare link), the guide's sample PINs are public knowledge, so they do not open the POS and the
// login page does not list them. Staff in the shop are unaffected. POS_TEST_LINK=1 allows them, for a temporary test link only.
const TEST_LINK = process.env.POS_TEST_LINK === '1';
const fromWeb = req => LOOP.has(req.socket.remoteAddress || '') && req.headers['cf-connecting-ip'] !== undefined;
function whoHas(pin, ip, web) {
  const t = tries.get(ip) || { n: 0, until: 0 };
  if (t.until > Date.now()) throw new E.Refused(`Too many wrong PINs. Wait ${Math.ceil((t.until - Date.now()) / 1000)} seconds.`);
  const s = /^\d{4,6}$/.test(String(pin)) ? Object.values(S.staff).find(x => !x.off && match(String(pin), x.hash)) : null;
  if (s && web && s.sample && !TEST_LINK) throw new E.Refused('This is a sample PIN from the guide, so it does not work over the internet. Change it on the counter computer first.');
  if (s) { tries.delete(ip); return s; }
  t.n++; if (t.n % 5 === 0) t.until = Date.now() + Math.min(600, 30 * 2 ** (t.n / 5 - 1)) * 1000; tries.set(ip, t);
  throw new E.Refused('Wrong PIN. Try again.');
}

/* ---------- what each screen is told ---------- */
const screens = new Set(), polled = new Map(); let custVer = 1;   // polled: staff id -> last time a screen asked for /api/state (links that cannot stream)                 // goes up whenever a guest is added or changed, so open Customers pages reload
function snapshot(who) {
  const w = who.role === 'owner' ? { url: '', key: '', ...S.meta.web, ...web } : who.role === 'manager' ? { url: S.meta.web && S.meta.web.url ? 'on' : '', ...web } : null;
  const v = E.view(S, who, { web: w, on: new Set([...[...screens].map(c => c.staff), ...[...polled].filter(([, t]) => Date.now() - t < 10000).map(([id]) => id)]), custVer });
  if (who.role === 'owner' && typeof copyView === 'function') { v.copy = copyView(); v.mail = mailView(); }
  return v;
}
let pending = false;
function tell() {
  if (pending) return; pending = true;
  setImmediate(() => { pending = false; for (const c of screens) { const who = S.staff[c.staff]; if (!who || who.off) { c.res.end(); continue; } c.res.write(`data: ${JSON.stringify(snapshot(who))}\n\n`); } });
}
setInterval(() => { for (const c of screens) c.res.write('event: ping\ndata: 1\n\n'); }, 15000).unref();   // a named event: screens notice when it stops (a tablet woke with a dead link)

/* ---------- the website's menu: every change is sent out, and retried until it arrives ---------- */
const web = { ok: 0, error: '' }; let webTimer = null, webWait = 2000, webRun = 0;
function sendMenu(delay = 1500) { clearTimeout(webTimer); webTimer = setTimeout(pushMenu, delay); }
async function pushMenu() {
  const w = S.meta.web, mine = ++webRun; if (!w || !w.url || DEMO) return;
  const body = JSON.stringify({ sentAt: Date.now(), ...E.menu(S, i => S.photos[i.id] ? S.photos[i.id].data : null) }), sign = crypto.createHmac('sha256', w.key).update(body).digest('hex');
  let error = ''; try { const r = await fetch(w.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Menu-Signature': sign }, body, redirect: 'error', signal: AbortSignal.timeout(20000) }); if (!r.ok) error = `The website answered with error ${r.status}`; } catch { error = 'The website could not be reached'; }
  if (mine !== webRun) return;
  if (error) { web.error = error; sendMenu(webWait); webWait = Math.min(webWait * 2, 3e5); } else { web.ok = Date.now(); web.error = ''; webWait = 2000; } tell();
}
sendMenu();

/* ---------- commands ---------- */
function command(who, body, ip, web) {
  const cid = String(body.cid || ''); if (!/^[\w-]{8,64}$/.test(cid)) throw new E.Refused('Missing request id.');
  const key = who.id + ':' + cid, before = db.prepare('SELECT json FROM done WHERE cid=?').get(key); if (before) return JSON.parse(before.json);
  if (body.cmd === 'data.restore') return restore(who, body.args || {});
  if (body.cmd === 'copy.set' || body.cmd === 'copy.now') return copyCmd(who, body.cmd, body.args || {});
  if (body.cmd === 'mail.set' || body.cmd === 'mail.send') return mailCmd(who, body.cmd, body.args || {});
  const args = Object.assign({}, body.args), dirty = new Map(), logs = [];
  const approver = args.approve ? whoHas(args.approve, ip, web) : null; delete args.approve;
  if (approver && !E.isBoss(approver)) throw new E.Refused('That PIN is not a manager or owner.');
  if (body.cmd === 'staff.save') {
    delete args.hash;
    if (args.pin) {
      if (!E.CAN[who.role].includes('staff.save')) throw new E.Refused('Your login cannot do that.');
      if (!/^\d{4}$/.test(args.pin)) throw new E.Refused('The PIN must be 4 digits.');
      if (Object.values(S.staff).some(s => !s.off && s.id !== args.id && match(args.pin, s.hash))) throw new E.Refused('Choose a different PIN.');
      args.hash = hash(args.pin); delete args.pin;
    }
  }
  if (body.cmd === 'web.save') args.key = crypto.randomBytes(24).toString('hex');
  const now = Date.now(), ctx = { now, actor: who, approver, billNos: body.cmd === 'data.import' && args.kind === 'bills' ? new Set(db.prepare("SELECT json_extract(json,'$.no') AS no FROM docs WHERE kind='bills'").all().map(r => r.no)) : null, touch: (k, id) => dirty.set(k + '\n' + id, 1), drop: (k, id) => dirty.set(k + '\n' + id, 0), log: w => logs.push(w) };
  try {
    const out = E.run(S, body.cmd, args, ctx) || {};
    tx(() => {
      for (const [k, keep] of dirty) { const [kind, id] = k.split('\n'); if (keep && S[kind][id]) { put.run(kind, id, S[kind][id].at || 0, JSON.stringify(S[kind][id])); } else del.run(kind, id); }
      logs.forEach(w => addAudit.run(now, who.name, w, E.KIND(body.cmd))); db.prepare('INSERT INTO done VALUES(?,?,?)').run(key, now, JSON.stringify(out));
      if (body.cmd === 'staff.save' && (args.hash || args.off) && args.id) db.prepare('DELETE FROM sessions WHERE staff=? AND staff<>?').run(args.id, who.id);
    });
    if ([...dirty.keys()].some(k => /^(items|cats|photos)\n|^meta\n(settings|web)$/.test(k))) { webWait = 2000; sendMenu(); }
    if ([...dirty.keys()].some(k => k.startsWith('customers\n'))) custVer++;
    if (dirty.size) copy.changed = true;
    tell(); if (body.cmd === 'shift.close' || out.rolled) setImmediate(() => { try { backup(); } catch (e) { console.error('Backup failed:', e.message); } copyNow(); });
    return out;
  } catch (e) { load(); throw e; }                          // memory always matches the disk
}
// Replace everything with a backup file. A copy of the current data is saved first, and everyone signs in again.
function restore(who, a) {
  if (who.role !== 'owner') throw new E.Refused('Your login cannot do that.');
  const b = Data.readBackup(a.gz ? gunzip(a.gz) : a.text);
  for (const s of Object.values(b.data.staff)) {
    if (typeof s.hash === 'string' && /^[0-9a-f]{32}:[0-9a-f]{64}$/.test(s.hash)) continue;
    if (/^\d{4}$/.test(String(s.pin || ''))) { s.hash = hash(String(s.pin)); delete s.pin; } else if (!s.off) throw new E.Refused(`${s.name || 'Someone'} in the backup has no PIN.`); else s.hash = hash(crypto.randomInt(1e4).toString().padStart(4, '0'));
  }
  const sum = { cafe: b.cafe, made: b.made, counts: b.counts };
  if (a.dry) return sum;
  backup('before-restore');
  tx(() => {
    db.exec('DELETE FROM docs; DELETE FROM audit; DELETE FROM sessions; DELETE FROM done;');
    for (const k of Data.KINDS) for (const id in b.data[k]) put.run(k, id, b.data[k][id].at || 0, JSON.stringify(b.data[k][id]));
    b.history.forEach(h => addAudit.run(...h)); addAudit.run(Date.now(), who.name, `Restored the backup of ${b.cafe} made on ${b.made ? new Date(b.made).toLocaleString('en-IN') : 'an unknown date'}`, 'setup');
  });
  load(); custVer++; webWait = 2000; sendMenu(); copy.changed = true;
  for (const c of screens) c.res.end(); screens.clear();
  return sum;
}
// A backup file that was squeezed (.json.gz), sent as base64. Unpacked with a ceiling, so a bad file cannot fill the memory.
function gunzip(b64) {
  try { return zlib.gunzipSync(Buffer.from(String(b64), 'base64'), { maxOutputLength: 5e8 }).toString('utf8'); }
  catch { throw new E.Refused('This backup file is damaged or not a backup from this POS.'); }
}
// A file to download: CSVs and the full backup.
function exportFile(q) {
  const s = S.meta.settings, now = Date.now(), csv = (what, text, stamp = now) => ({ name: Data.fileName(s, what, 'csv', stamp), text });
  if (q.what === 'menu') return csv('menu', Data.menuCsv(S));
  if (q.what === 'guests') return csv('customers', Data.guestsCsv(S));
  if (q.what === 'bills') { if (q.ym) { const sp = Data.monthSpan(q.ym); return csv(`bills-${q.ym}`, Data.billsCsv(billsBetween(sp.from, sp.to)), 0); } return csv('bills', Data.billsCsv(billsBetween(Number(q.from) || 0, Number(q.to) || now + 1))); }
  if (q.what === 'month' || q.what === 'monthitems') { const sp = Data.monthSpan(q.ym), rep = Data.monthly(billsBetween(sp.from, sp.to), S, q.ym); return csv(`sales-${q.ym}${q.what === 'monthitems' ? '-items' : ''}`, q.what === 'month' ? Data.monthCsv(rep) : Data.monthItemsCsv(rep), 0); }
  if (q.what === 'backup') return backupFile(now);
  throw new E.Refused('Choose what to download.');
}
const monthReport = ym => { const sp = Data.monthSpan(ym), p = new Date(sp.from); p.setMonth(p.getMonth() - 1); const pb = billsBetween(+p, sp.from).filter(b => !b.cancelled); return Data.monthly(billsBetween(sp.from, sp.to), S, ym, { total: pb.reduce((t, b) => t + b.total, 0), bills: pb.length }); };
const billsBetween = (from, to) => db.prepare('SELECT json FROM docs WHERE kind=\'bills\' AND at>=? AND at<? ORDER BY at DESC').all(from, to).map(r => JSON.parse(r.json));
const canSell = w => ['cashier', 'manager', 'owner'].includes(w.role), owner = w => w.role === 'owner';
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return +d; };
function ask(who, q) {
  if (q.q === 'customer' && canSell(who)) { const c = /^\d{10}$/.test(q.phone) && S.customers[q.phone]; return { customer: c ? E.custView(c, S.meta.settings, Date.now()) : null }; }
  if (q.q === 'bills' && canSell(who)) {                    // the counter sees today, a manager the last 7 days, the owner everything
    const floor = owner(who) ? 0 : E.isBoss(who) ? today() - 6 * 864e5 : today(), to = Number(q.to) || Date.now() + 1; let from = q.from == null || q.from === '' ? today() : Number(q.from) || 0;
    if (from < floor) { if (to <= floor) throw new E.Refused(E.isBoss(who) ? 'Managers can see the last 7 days. Ask the owner for older bills.' : 'The counter can see today’s bills.'); from = floor; }
    return { bills: billsBetween(from, to).slice(0, 2000) };
  }
  if (q.q === 'mine') return { mine: E.team(billsBetween(today(), Date.now() + 1), S.orders).find(t => t.id === who.id) || { orders: 0, items: 0, amt: 0, dishes: [] } };
  if (!E.isBoss(who)) throw new E.Refused('Your login cannot see that.');
  if (q.q === 'customers') return { customers: Object.values(S.customers).map(c => E.custView(c, S.meta.settings, Date.now())).sort((a, b) => b.last - a.last || a.phone.localeCompare(b.phone)) };
  if (q.q === 'custbills') {                                 // one guest's bills: the owner sees all, a manager the last 7 days
    const ph = String(q.phone || ''); if (!/^\d{10}$/.test(ph)) throw new E.Refused('Enter a 10-digit mobile number.');
    return { bills: db.prepare('SELECT json FROM docs WHERE kind=\'bills\' AND at>=? AND json LIKE ? ORDER BY at DESC LIMIT 200').all(owner(who) ? 0 : today() - 6 * 864e5, `%"phone":"${ph}"%`).map(r => JSON.parse(r.json)).filter(b => b.phone === ph) };
  }
  if (q.q === 'report') {
    const from = Number(q.from) || 0, to = Number(q.to) || Date.now(); if (!owner(who) && from < today()) throw new E.Refused('Only the owner can see past sales.');
    return { report: E.report(billsBetween(from, to), to >= Date.now() - 6e4 ? S.orders : {}), before: owner(who) && q.before ? billsBetween(Number(q.before), Number(q.until)).reduce((t, b) => t + (b.cancelled ? 0 : b.total), 0) : null };
  }
  if (q.q === 'audit') {                                     // the history: newest first, 100 at a time
    const kind = typeof q.kind === 'string' ? q.kind.slice(0, 12) : '', find = String(q.find || '').trim().slice(0, 60), like = '%' + find.replace(/[%_\\]/g, '\\$&') + '%', before = Number(q.before) > 0 ? Number(q.before) : Number.MAX_SAFE_INTEGER;
    const rows = db.prepare("SELECT n,at,who,what,kind FROM audit WHERE n<? AND (?='' OR kind=?) AND (?='' OR what LIKE ? ESCAPE '\\' OR who LIKE ? ESCAPE '\\') ORDER BY n DESC LIMIT 101").all(before, kind, kind, find, like, like);
    return { audit: rows.slice(0, 100), more: rows.length > 100 };
  }
  if (!owner(who)) throw new E.Refused('Only the owner can see that.');
  if (q.q === 'month') return { month: monthReport(q.ym) };
  if (q.q === 'export') return exportFile(q);
  if (q.q === 'shifts') return { shifts: Object.values(S.shifts).filter(s => s.closedAt).sort((a, b) => b.at - a.at).slice(0, 31) };
  throw new E.Refused('Unknown question.');
}

/* ---------- web ---------- */
const PUB = path.join(ROOT, 'frontend'), MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json; charset=utf-8' };
const session = req => { const m = /(?:^|;\s*)pos=([a-f0-9]{64})/.exec(req.headers.cookie || ''); if (!m) return null; const token = crypto.createHash('sha256').update(m[1]).digest('hex'), r = db.prepare('SELECT staff,at FROM sessions WHERE token=?').get(token); const w = r && Date.now() - r.at < 864e5 && S.staff[r.staff]; return w && !w.off ? { who: w, token } : null; };
const readBody = (req, max) => new Promise((ok, bad) => { let n = 0; const b = []; req.on('data', c => { n += c.length; if (n > max) { bad(new E.Refused(max > 3e5 ? 'The file is too big.' : 'Too much data.')); req.destroy(); } else b.push(c); }); req.on('end', () => { try { const j = JSON.parse(Buffer.concat(b).toString() || '{}'); ok(j && typeof j === 'object' ? j : {}); } catch { bad(new E.Refused('Bad request.')); } }); req.on('error', bad); });
const SAFE = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" };

const server = http.createServer(async (req, res) => {
  const send = (code, obj, extra) => { res.writeHead(code, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store', ...SAFE, ...extra }); res.end(JSON.stringify(obj)); };
  try {
    const url = new URL(req.url, 'http://pos'), p = url.pathname, ip = clientIp(req), web = fromWeb(req);
    if (p === '/api/menu' && req.method === 'GET') return send(200, E.menu(S, i => `/photo/${i.id}?v=${i.photo}`), { 'Access-Control-Allow-Origin': '*' });
    if (p.startsWith('/photo/') && req.method === 'GET') { const id = p.slice(7), ph = Object.prototype.hasOwnProperty.call(S.photos, id) && S.photos[id]; if (!ph) { res.writeHead(404, SAFE); return res.end(); } res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=31536000', ...SAFE }); return res.end(Buffer.from(ph.data.split(',')[1], 'base64')); }
    if (p.startsWith('/api/')) {
      const ses = session(req);
      if (req.method === 'POST') {
        if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(415, { error: 'Bad request.' });
        const body = await readBody(req, ses && ses.who.role === 'owner' && p === '/api/cmd' ? 150e6 : 3e5);   // the owner uploads import and backup files (a daily copy holds years of bills)
        if (p === '/api/login') {
          const w = whoHas(body.pin, ip, web), key = crypto.randomBytes(32).toString('hex');
          db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(crypto.createHash('sha256').update(key).digest('hex'), w.id, Date.now());
          return send(200, { ok: true }, { 'Set-Cookie': `pos=${key}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400` });
        }
        if (p === '/api/logout') { if (ses) db.prepare('DELETE FROM sessions WHERE token=?').run(ses.token); return send(200, {}, { 'Set-Cookie': 'pos=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' }); }
        if (!ses) return send(401, { error: 'Enter your PIN.' });
        if (p === '/api/cmd') return send(200, command(ses.who, body, ip, web));
        if (p === '/api/ask') return send(200, ask(ses.who, body));
      } else if (req.method === 'GET') {
        if (p === '/api/testers') return send(200, { testers: web && !TEST_LINK ? [] : testers() });   // before sign-in: the login page lists them
        if (!ses) return send(401, { error: 'Enter your PIN.' });
        // The same data as /api/live, asked for again and again by screens whose link holds back a live stream (a temporary
        // Cloudflare link, some office networks). Those screens switch to this by themselves.
        if (p === '/api/state') { polled.set(ses.who.id, Date.now()); return send(200, snapshot(ses.who)); }
        if (p === '/api/live') {
          res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', ...SAFE });
          const c = { res, staff: ses.who.id }; screens.add(c); tell(); req.on('close', () => { screens.delete(c); tell(); }); res.write(`retry: 1500\ndata: ${JSON.stringify(snapshot(ses.who))}\n\n`); return;
        }
      }
      return send(404, { error: 'Not found.' });
    }
    if (req.method !== 'GET') return send(405, { error: 'Not allowed.' });
    let rel; try { rel = p === '/' ? 'index.html' : p === '/menu' ? 'menu.html' : decodeURIComponent(p); } catch { res.writeHead(404, SAFE); return res.end('Not found'); }
    const file = path.normalize(path.join(PUB, rel));
    if (!file.startsWith(PUB + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404, SAFE); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': file.endsWith('.woff2') ? 'max-age=31536000' : 'no-cache', ...SAFE }); fs.createReadStream(file).pipe(res);
  } catch (e) {
    if (e instanceof E.Refused) return send(400, { error: e.message });
    console.error(e); if (!res.headersSent) send(500, { error: 'Something failed on the counter computer. Nothing was saved. Try again.' });
  }
});
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `The POS is already running on port ${PORT}.` : e); process.exit(1); });
server.listen(PORT, () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log(`\n  ${S.meta.settings.name} POS is running${DEMO ? ' with sample orders (demo data, wiped on restart)' : ''}\n\n  On this computer      http://localhost:${PORT}${ips.map(i => `\n  On tablets / kitchen  http://${i}:${PORT}`).join('')}\n`);
});
// The copy: soon after start, then every hour when something changed (and again at shift close and the day's change).
if (!DEMO) { setTimeout(copyNow, 20000).unref(); setInterval(() => { if (copy.changed || copy.error) copyNow(); }, 36e5).unref(); }
// The weekly report: checked a minute after start, then every 5 minutes
if (!DEMO) { setTimeout(() => { if (mailDue()) sendWeek(E.dayKey(Date.now() - 7 * 864e5)); }, 60000).unref(); setInterval(() => { if (mailDue()) sendWeek(E.dayKey(Date.now() - 7 * 864e5)); }, 5 * 6e4).unref(); }
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { db.close(); process.exit(0); });
