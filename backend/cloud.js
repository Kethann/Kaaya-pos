/* The online copy: every bill also goes to the owner's Firebase project, for the dashboard the owner opens from anywhere.
   The shop never waits for it. Bills queue in pos.db, in the same save as the bill itself, so a power cut or a dead
   internet line loses nothing: they go up when the line is back. Settings: data/cloud.json (see docs/ONLINE.md).
   Uses only Firebase's web addresses, so there is still nothing to install. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const E = require('../frontend/js/engine.js'), ROOT = path.join(__dirname, '..');

const BEAT = 5 * 6e4, FIRST = 3000, SOON = 2000, SLOWEST = 5 * 6e4, BATCH = 100;
const PRIVATE = ['phone', 'custName', 'sent'];          // guest mobile numbers and names stay in the shop unless cloud.json says otherwise
const EMAIL = /^[^\s@"'\\]+@[^\s@"'\\]+\.[^\s@"'\\]+$/;
const TEMPLATE = {
  apiKey: 'PASTE apiKey FROM FIREBASE',
  projectId: 'PASTE projectId FROM FIREBASE',
  shopEmail: 'shop@yourcafe.com',
  shopPassword: 'PASTE THE SHOP ACCOUNT PASSWORD',
  ownerEmails: ['put-your-google-account-here@gmail.com'],
  sendGuestDetails: false
};

/* ---------- settings ---------- */
function readConfig(dir) {
  const file = path.join(dir, 'cloud.json');
  if (!fs.existsSync(file)) return { off: true, file };
  let c; try { c = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { return { file, problems: [`cloud.json is not valid JSON (${e.message}). Check the commas and quotes.`] }; }
  if (!c || typeof c !== 'object' || Array.isArray(c)) return { file, problems: ['cloud.json should hold one { ... } block.'] };
  if (c.enabled === false) return { off: true, file, disabled: true };
  const p = [], str = k => typeof c[k] === 'string' ? c[k].trim() : '';
  const cfg = { apiKey: str('apiKey'), projectId: str('projectId'), shopEmail: str('shopEmail').toLowerCase(), shopPassword: typeof c.shopPassword === 'string' ? c.shopPassword : '', ownerEmails: Array.isArray(c.ownerEmails) ? c.ownerEmails.map(x => String(x).trim().toLowerCase()).filter(Boolean) : [], sendGuestDetails: c.sendGuestDetails === true,
    // optional, for testing: accounts that may read the sales with an email and password. Allowed by their Firebase user id, never by email
    testViewers: Array.isArray(c.testViewers) ? c.testViewers.filter(v => v && typeof v.uid === 'string' && /^[A-Za-z0-9]{20,40}$/.test(v.uid)).map(v => ({ email: String(v.email || '').trim().toLowerCase(), uid: v.uid })) : [],
    dashboard: typeof c.dashboard === 'string' && /^https:\/\/[^\s]+$/.test(c.dashboard.trim()) ? c.dashboard.trim() : '' };   // optional: the dashboard's address when it is not on Firebase Hosting
  if (!/^[\w-]{20,80}$/.test(cfg.apiKey)) p.push('apiKey: copy it from Firebase, Project settings, General, Your apps.');
  if (!/^[a-z0-9][a-z0-9-]{3,38}[a-z0-9]$/.test(cfg.projectId)) p.push('projectId: copy it from Firebase, Project settings, General (small letters, digits and hyphens).');
  if (!EMAIL.test(cfg.shopEmail) || cfg.shopEmail === TEMPLATE.shopEmail) p.push('shopEmail: the email of the shop account you added in Firebase, Authentication, Users.');
  if (!cfg.shopPassword || cfg.shopPassword === TEMPLATE.shopPassword) p.push('shopPassword: the password of that shop account.');
  if (!cfg.ownerEmails.length || cfg.ownerEmails.some(e => !EMAIL.test(e) || e === TEMPLATE.ownerEmails[0])) p.push('ownerEmails: the Google account(s) allowed to open the dashboard, like ["you@gmail.com"].');
  return p.length ? { file, problems: p } : { file, cfg };
}

/* ---------- Firebase over plain HTTPS ---------- */
class CloudError extends Error { constructor(msg, opts = {}) { super(msg); this.status = opts.status || 0; this.fix = !!opts.fix; } }
const authBase = () => process.env.FIREBASE_AUTH_EMULATOR_HOST ? `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com` : 'https://identitytoolkit.googleapis.com';
const dbBase = () => process.env.FIRESTORE_EMULATOR_HOST ? `http://${process.env.FIRESTORE_EMULATOR_HOST}` : 'https://firestore.googleapis.com';
const dashUrl = cfg => cfg.dashboard || `https://${cfg.projectId}.firebaseapp.com`;
const docsPath = cfg => `projects/${cfg.projectId}/databases/(default)/documents`;

async function call(url, init) {
  let r; try { r = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(30000) }); }
  catch { throw new CloudError('No internet, or Firebase could not be reached.'); }
  const j = await r.json().catch(() => ({})); return { r, j };
}
async function signIn(cfg) {
  const { r, j } = await call(`${authBase()}/v1/accounts:signInWithPassword?key=${encodeURIComponent(cfg.apiKey)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: cfg.shopEmail, password: cfg.shopPassword, returnSecureToken: true }) });
  if (r.ok && j.idToken) return { token: j.idToken, uid: j.localId, until: Date.now() + Math.max(60, Number(j.expiresIn) || 3600) * 1000 - 5 * 6e4 };
  const m = String((j.error && j.error.message) || '');
  if (/^(INVALID_LOGIN_CREDENTIALS|EMAIL_NOT_FOUND|INVALID_PASSWORD|INVALID_EMAIL)/.test(m)) throw new CloudError('The shopEmail or shopPassword in cloud.json is wrong, or that user is not in Firebase, Authentication, Users.', { fix: true });
  if (/^USER_DISABLED/.test(m)) throw new CloudError('The shop account is disabled in Firebase, Authentication, Users.', { fix: true });
  if (/^(OPERATION_NOT_ALLOWED|PASSWORD_LOGIN_DISABLED)/.test(m)) throw new CloudError('Email/Password sign-in is off. Turn it on in Firebase, Authentication, Sign-in method.', { fix: true });
  if (/API key not valid|API_KEY_INVALID/i.test(m)) throw new CloudError('The apiKey in cloud.json is wrong.', { fix: true });
  if (/CONFIGURATION_NOT_FOUND/.test(m)) throw new CloudError('Authentication is not set up yet. In Firebase, open Authentication and press Get started.', { fix: true });
  if (/^TOO_MANY_ATTEMPTS/.test(m)) throw new CloudError('Firebase paused sign-ins for a while after many tries. It will try again by itself.');
  throw new CloudError(`Firebase sign-in failed (${r.status}${m ? ' ' + m : ''}).`, { status: r.status });
}
function dbError(r, j) {
  const m = String((j.error && (j.error.status || j.error.message)) || '');
  if (r.status === 401) return new CloudError('The sign-in ran out. Signing in again.', { status: 401 });
  if (r.status === 403) return new CloudError('Firebase refused the bills: the security rules are not published yet. Run the online check, then publish (see docs/ONLINE.md).', { status: 403, fix: true });
  if (r.status === 404) return new CloudError('No Firestore database in this project. In Firebase, open Firestore Database and press Create database. Check projectId in cloud.json.', { status: 404, fix: true });
  return new CloudError(`Firebase answered with error ${r.status}${m ? ' ' + m : ''}.`, { status: r.status });
}
async function commit(cfg, auth, writes) {
  const { r, j } = await call(`${dbBase()}/v1/${docsPath(cfg)}:commit`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` }, body: JSON.stringify({ writes }) });
  if (!r.ok) throw dbError(r, j);
}

/* ---------- what goes up ---------- */
const I = n => ({ integerValue: String(Math.trunc(Number(n) || 0)) }), T = s => ({ stringValue: String(s == null ? '' : s) }), B = b => ({ booleanValue: !!b });
const docId = id => /^[A-Za-z0-9_-]{1,200}$/.test(id) && !/^__.*__$/.test(id) ? id : 'h' + crypto.createHash('sha256').update(String(id)).digest('hex').slice(0, 40);
function billDoc(cfg, b) {
  const copy = Object.assign({}, b); if (!cfg.sendGuestDetails) for (const k of PRIVATE) delete copy[k];
  return { update: { name: `${docsPath(cfg)}/bills/${docId(b.id)}`, fields: { at: I(b.at), day: T(E.dayKey(b.at || 0)), no: T(b.no), total: I(b.total), cancelled: B(b.cancelled), json: T(JSON.stringify(copy)) } } };
}
const infoDoc = (cfg, info, waiting) => ({ update: { name: `${docsPath(cfg)}/shop/info`, fields: { name: T(info.name), seen: I(Date.now()), orders: I(info.orders), waiting: I(waiting) } } });

/* ---------- the sender ---------- */
const OFF = { on: false, queue() {}, fill() {}, line: () => 'off', stop() {} };
// db: the POS database. info(): { name, orders } for the dashboard's header. Prints only when the state changes.
function start({ db, dir, demo, info, print = console.log }) {
  if (demo) return { ...OFF, line: () => 'off in the demo' };
  const c = readConfig(dir);
  if (c.off) return { ...OFF, line: () => c.disabled ? 'off (cloud.json says enabled: false)' : 'off (no data/cloud.json, see docs/ONLINE.md)' };
  if (c.problems) { print(`\n  Online copy is OFF. Fix data/cloud.json:\n${c.problems.map(x => '   - ' + x).join('\n')}\n`); return { ...OFF, line: () => 'OFF: data/cloud.json needs fixing (see above)' }; }
  const cfg = c.cfg;
  db.exec(`CREATE TABLE IF NOT EXISTS cloud_out(id TEXT PRIMARY KEY, n INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS cloud_state(k TEXT PRIMARY KEY, v TEXT);`);
  const enqueue = db.prepare('INSERT INTO cloud_out(id,n) VALUES(?, (SELECT IFNULL(MAX(n),0)+1 FROM cloud_out)) ON CONFLICT(id) DO UPDATE SET n=excluded.n');
  const next = db.prepare('SELECT id,n FROM cloud_out ORDER BY n DESC LIMIT ?'), count = db.prepare('SELECT count(*) AS c FROM cloud_out');
  const sent = db.prepare('DELETE FROM cloud_out WHERE id=? AND n=?'), getBill = db.prepare("SELECT json FROM docs WHERE kind='bills' AND id=?");
  const getState = db.prepare('SELECT v FROM cloud_state WHERE k=?'), setState = db.prepare('INSERT INTO cloud_state(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v');
  const inTx = f => { if (db.isTransaction) return f(); db.exec('BEGIN IMMEDIATE'); try { f(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } };

  // Every bill already here goes up once per Firebase project: the first time, and again after a restore.
  function fill(force) {
    if (!force && getState.get('filled') && getState.get('filled').v === cfg.projectId) return;
    inTx(() => { db.prepare("INSERT OR IGNORE INTO cloud_out(id,n) SELECT id, at FROM docs WHERE kind='bills'").run(); setState.run('filled', cfg.projectId); });
    kick();
  }

  let auth = null, timer = null, busy = false, again = false, wait = 5000, holdUntil = 0, lastBeat = 0, said = '', stopped = false;
  const say = (key, text) => { if (key !== said) { said = key; print(`  ${new Date().toLocaleTimeString('en-IN')}  Online copy: ${text}`); } };
  const schedule = ms => { if (stopped) return; clearTimeout(timer); timer = setTimeout(run, ms); timer.unref(); };
  function kick() { if (busy) again = true; else schedule(Math.max(SOON, holdUntil - Date.now())); }

  async function run() {
    if (busy || stopped) return; busy = true; let after = BEAT;
    try {
      const rows = next.all(BATCH), due = Date.now() - lastBeat >= BEAT - 1000;
      if (rows.length || due) {
        if (!auth || auth.until < Date.now()) auth = await signIn(cfg);
        const writes = [];
        for (const r of rows) { const d = getBill.get(r.id); if (d) writes.push(billDoc(cfg, JSON.parse(d.json))); }
        const left = count.get().c - rows.length, nf = info();
        writes.push(infoDoc(cfg, nf, left));
        await commit(cfg, auth, writes);
        inTx(() => { for (const r of rows) sent.run(r.id, r.n); });
        lastBeat = Date.now(); wait = 5000; holdUntil = 0;
        const still = count.get().c;
        if (still) { after = 500; say('sending', `connected. Sending the bills that were waiting, ${still} to go.`); }
        else say('ok', `working. All bills are online in Firebase project ${cfg.projectId}.`);
      }
    } catch (e) {
      if (e.status === 401) auth = null;
      let waiting = 0; try { waiting = count.get().c; } catch {}
      if (e.fix) wait = SLOWEST; after = wait; holdUntil = Date.now() + wait; wait = Math.min(wait * 2, SLOWEST);
      say('err:' + e.message, `not sent: ${e.message}${waiting ? ` ${waiting} bill${waiting > 1 ? 's wait' : ' waits'} safely on this computer.` : ''} Trying again in ${Math.round(after / 1000)} seconds.`);
    } finally {
      busy = false;
      if (again) { again = false; after = Math.min(after, Math.max(SOON, holdUntil - Date.now())); }
      schedule(after);
    }
  }

  fill(false); schedule(FIRST);
  return {
    on: true,
    queue(id) { enqueue.run(id); kick(); },          // called inside the bill's own save, so both are kept or neither
    fill,
    line: () => `on, to Firebase project ${cfg.projectId}. Dashboard: ${dashUrl(cfg)}`,
    stop() { stopped = true; clearTimeout(timer); }
  };
}

/* ---------- the online check: makes the Firebase files and tests every step ---------- */
function rulesText(uid, owners, viewers = []) {
  return `rules_version = '2';
// Made by the POS online check. Only the shop's counter computer can add bills; only the owners can read them.
service cloud.firestore {
  match /databases/{database}/documents {
    function shop() { return request.auth != null && request.auth.uid == '${uid}'; }
    function owner() {
      return request.auth != null && request.auth.token.email_verified == true
        && request.auth.token.firebase.sign_in_provider == 'google.com'
        && request.auth.token.email in [${owners.map(e => `'${e}'`).join(', ')}];
    }
    function viewer() { return request.auth != null && request.auth.uid in [${viewers.map(v => `'${v.uid}'`).join(', ')}] && request.auth.uid != '${uid}'; }
    match /bills/{id} { allow read: if owner() || viewer(); allow create, update: if shop(); }
    match /shop/{id} { allow read: if owner() || viewer(); allow create, update: if shop(); }
  }
}
`;
}
async function check(dir, out = process.env.POS_FIREBASE_DIR || path.join(ROOT, 'dashboard'), print = console.log) {
  const ok = t => print('  OK    ' + t), bad = t => print('  FIX   ' + t), next = t => print('\n  NEXT  ' + t + '\n');
  print('\n  Online check: data folder ' + dir + '\n');
  const c = readConfig(dir);
  if (c.off && !c.disabled) {
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(c.file, JSON.stringify(TEMPLATE, null, 2) + '\n');
    bad('There was no cloud.json, so I made one: ' + c.file); next('Fill it in (docs/ONLINE.md, step 4), then run this check again.'); return false;
  }
  if (c.disabled) { bad('cloud.json has "enabled": false. Remove that line to switch the online copy on.'); return false; }
  if (c.problems) { c.problems.forEach(bad); next('Fix those in ' + c.file + ', then run this check again.'); return false; }
  const cfg = c.cfg; ok('cloud.json is filled in (project ' + cfg.projectId + ')');
  let auth; try { auth = await signIn(cfg); } catch (e) { bad(e.message); next('Fix that, then run this check again.'); return false; }
  ok('The shop account can sign in (' + cfg.shopEmail + ')');

  fs.mkdirSync(path.join(out, 'public'), { recursive: true });
  fs.writeFileSync(path.join(out, 'firestore.rules'), rulesText(auth.uid, cfg.ownerEmails, cfg.testViewers));
  fs.writeFileSync(path.join(out, '.firebaserc'), JSON.stringify({ projects: { default: cfg.projectId } }, null, 2) + '\n');
  fs.copyFileSync(path.join(ROOT, 'frontend', 'js', 'engine.js'), path.join(out, 'public', 'engine.js'));
  // For hosts other than Firebase (GitHub Pages, Cloudflare Pages): the public web settings only, never the shop password
  fs.writeFileSync(path.join(out, 'public', 'firebase-config.json'), JSON.stringify({ apiKey: cfg.apiKey, projectId: cfg.projectId, authDomain: cfg.projectId + '.firebaseapp.com' }, null, 2) + '\n');
  ok('Made the Firebase files in ' + out + ' (owners: ' + cfg.ownerEmails.join(', ') + ')');

  try { await commit(cfg, auth, [{ update: { name: `${docsPath(cfg)}/shop/check`, fields: { at: I(Date.now()) } } }]); }
  catch (e) {
    if (e.status === 403) { bad('Firebase refused a test write: the rules are not published yet.'); next('Publish the rules and the dashboard (docs/ONLINE.md, step 6), then run this check again.'); return false; }
    bad(e.message); next('Fix that, then run this check again.'); return false;
  }
  ok('A test write reached Firestore');
  const { r } = await call(`${dbBase()}/v1/${docsPath(cfg)}/shop/check`, { headers: { Authorization: `Bearer ${auth.token}` } }).catch(() => ({ r: { status: 0 } }));
  if (r.status === 200) { bad('The shop account can READ the data, so the POS rules are not published. Anyone with a login could read them too.'); next('Publish the rules (docs/ONLINE.md, step 6), then run this check again.'); return false; }
  if (r.status !== 403) { bad(`Could not confirm the rules (answer ${r.status}). Check the internet and run this again.`); return false; }
  ok('The rules are published: the shop can only add, the owner can read');
  print(`\n  All good. Restart the POS: bills will go online. Owner dashboard: ${dashUrl(cfg)}\n`);
  return true;
}

module.exports = { start, check, readConfig, rulesText, billDoc, docId };
if (require.main === module && process.argv.includes('--check')) {
  check(process.env.POS_DATA || path.join(ROOT, 'data')).then(good => { process.exitCode = good ? 0 : 1; }, e => { console.error(e); process.exitCode = 1; });
}
