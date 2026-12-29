/* The owner's sales dashboard. It reads the bills the counter computer copies to Firestore (cloud.js in the POS).
   Only the Google accounts in ownerEmails can read them: Firestore's rules check that, not this page.
   The numbers come from the POS's own report code (engine.js), so they match the POS. */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { getFirestore, collection, query, where, orderBy, onSnapshot, doc } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

const E = window.Engine, app = document.getElementById('app'), tip = document.getElementById('tip');
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rs = p => E.rs(Math.round(Number(p) || 0)), count = n => (Number(n) || 0).toLocaleString('en-IN');
const LATE = 12 * 6e4;                                   // the POS reports every 5 minutes: quiet for 12 means power or internet is off
const PAY = { cash: 'Cash', upi: 'UPI', card: 'Card' }, TYPE = { dine: 'Dine-in', take: 'Takeaway', deliver: 'Delivery' };

const midnight = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return +d; };
const plusDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return +d; };
const RANGES = {
  today: { name: 'Today', span: () => { const a = midnight(Date.now()); return [a, plusDays(a, 1)]; } },
  yesterday: { name: 'Yesterday', span: () => { const a = midnight(Date.now()); return [plusDays(a, -1), a]; } },
  week: { name: 'Last 7 days', span: () => { const a = midnight(Date.now()); return [plusDays(a, -6), plusDays(a, 1)]; } },
  month: { name: 'This month', span: () => { const d = new Date(); return [+new Date(d.getFullYear(), d.getMonth(), 1), +new Date(d.getFullYear(), d.getMonth() + 1, 1)]; } }
};
const time = t => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const date = t => new Date(t).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const hourName = h => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;

let ready = false, busy = false, auth, db, user = null, range = 'today', span = null, bills = null, info, problem = '', stopBills = null, stopInfo = null;

/* ---------- Firebase ---------- */
async function boot() {
  let cfg;
  // firebase-config.json (made by the online check) on Cloudflare or GitHub Pages; Firebase Hosting serves its own settings instead.
  const read = async u => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(String(r.status)); const j = await r.json(); if (!j.apiKey || !j.projectId) throw new Error('incomplete'); return j; };
  try { cfg = await read('firebase-config.json').catch(() => read('/__/firebase/init.json')); }
  catch { app.innerHTML = '<p class="note">This page has no Firebase settings yet. Run Online check.bat on the counter computer, then publish the dashboard folder again (docs/ONLINE.md). It cannot run from a file.</p>'; return; }
  // Google sign-in works best on the project's own firebaseapp.com address
  if (cfg.authDomain && /\.web\.app$/.test(location.hostname) && location.hostname !== cfg.authDomain) { location.replace(`https://${cfg.authDomain}${location.pathname}`); return; }
  const fb = initializeApp(cfg); auth = getAuth(fb); db = getFirestore(fb);
  getRedirectResult(auth).catch(e => { problem = signInText(e); draw(); });
  onAuthStateChanged(auth, u => { ready = true; busy = false; user = u; problem = ''; listen(); draw(); });
}
function signInText(e) {
  const c = (e && e.code) || '';
  if (c === 'auth/unauthorized-domain') return `This address is not allowed to sign in. In Firebase, Authentication, Settings, Authorized domains, add ${location.hostname}.`;
  if (c === 'auth/operation-not-allowed') return 'Google sign-in is switched off. In Firebase, Authentication, Sign-in method, turn on Google.';
  if (c === 'auth/invalid-credential' || c === 'auth/wrong-password' || c === 'auth/user-not-found' || c === 'auth/invalid-email') return 'That email and password do not match. Check them and try again.';
  if (c === 'auth/too-many-requests') return 'Too many tries. Wait a few minutes, then try again.';
  if (c === 'auth/network-request-failed') return 'No internet. Check the connection and try again.';
  return `Sign-in did not work (${c || (e && e.message) || 'unknown error'}). Try again.`;
}
async function signIn() {
  const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); problem = ''; busy = true; draw();
  try { await signInWithPopup(auth, p); }
  catch (e) {
    if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') return signInWithRedirect(auth, p);
    busy = false; if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') problem = signInText(e); draw();
  }
}
// Test accounts (testViewers in the POS's cloud.json) sign in with an email and password
async function signInEmail(form) {
  const email = form.email.value.trim(), password = form.password.value; if (!email || !password) { problem = 'Type the email and the password.'; draw(); return; }
  problem = ''; busy = true; draw();
  try { await signInWithEmailAndPassword(auth, email, password); } catch (e) { busy = false; problem = signInText(e); draw(); const f = app.querySelector('form'); if (f) { f.email.value = email; f.password.focus(); } }
}
const failed = e => { problem = e && e.code === 'permission-denied' ? 'denied' : `Could not load the bills (${(e && (e.code || e.message)) || 'unknown error'}).`; draw(); };
function listen() {
  if (stopBills) stopBills(); if (stopInfo) stopInfo(); stopBills = stopInfo = null; bills = null; info = undefined;
  if (!user) return;
  stopInfo = onSnapshot(doc(db, 'shop', 'info'), s => { info = s.exists() ? s.data() : null; drawStatus(); }, failed);
  watchBills();
}
function watchBills() {
  if (stopBills) stopBills(); bills = null; span = RANGES[range].span();
  const q = query(collection(db, 'bills'), where('at', '>=', span[0]), where('at', '<', span[1]), orderBy('at', 'desc'));
  stopBills = onSnapshot(q, snap => {
    bills = []; for (const d of snap.docs) { try { bills.push(JSON.parse(d.data().json)); } catch { /* a damaged copy is skipped; the shop has the original */ } }
    if (problem && problem !== 'denied') problem = ''; draw();
  }, failed);
}

/* ---------- screens ---------- */
const G = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.6c-.5 2.9-2.2 5.4-4.7 7.1l7.6 5.9c4.4-4.1 7-10.2 7-17.5z"/><path fill="#FBBC05" d="M10.6 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.2 0-11.5-4.2-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';
const brand = () => `<div class="brand"><img src="img/kaaya-mark.png" alt="" width="64" height="64"><h1>Kaaya Sales</h1><p class="dim">Sales of Kaaya Cafe and Restaurant, live from the POS</p></div>`;
// On the shop's one address (POS at /, this dashboard at /dashboard/), staff who land here get a way to the POS.
const posLink = () => location.pathname.startsWith('/dashboard/') ? '<a class="xlink" href="/">Staff? Open Kaaya POS</a>' : '';
const signinPage = () => `<section class="login">${brand()}<div class="card lbox">
  <h2>Sign in</h2><p class="dim small">The owner signs in with Google.</p>
  <button class="gbtn" data-do="in" ${busy ? 'disabled' : ''}>${G}<span>${busy ? 'Signing in…' : 'Sign in with Google'}</span></button>
  <div class="or"><span>or with a test account</span></div>
  <form class="lform" novalidate><label>Email<input name="email" type="email" autocomplete="username" inputmode="email" placeholder="test1@kaaya-pos.test" ${busy ? 'disabled' : ''}></label><label>Password<input name="password" type="password" autocomplete="current-password" ${busy ? 'disabled' : ''}></label><button class="btn pri wide" ${busy ? 'disabled' : ''}>Sign in</button></form>
  ${problem ? `<p class="lerr" role="alert">${esc(problem)}</p>` : ''}
</div><p class="dim small hint">Nothing happens on Sign in with Google? Allow pop-ups for this site (the icon at the right of the address bar), then tap it again.</p>${posLink()}</section>`;
function draw() {
  const open = [...app.querySelectorAll('details[open][data-id]')].map(d => d.dataset.id);
  if (!ready) app.innerHTML = '<p class="note">Checking sign-in…</p>';
  else if (!user) app.innerHTML = signinPage();
  else if (problem === 'denied') app.innerHTML = `<section class="login">${brand()}<div class="card lbox"><h2>No access</h2><p>The account <b>${esc(user.email || '')}</b> cannot see this shop's sales.</p><p class="dim small">Sign in with the owner's Google account. To let another account in, add it to ownerEmails in the POS's cloud.json, then run Online check.bat and publish the rules (docs/ONLINE.md).</p><button class="btn wide" data-do="out">Use another account</button></div></section>`;
  else app.innerHTML = `<header class="top"><h1>${esc((info && info.name) || 'Sales')}</h1><div class="who"><span class="dim">${esc(user.email)}</span><button class="btn" data-do="out">Sign out</button></div></header>
    <div id="status"></div>
    <nav class="tabs" aria-label="Period">${Object.entries(RANGES).map(([k, r]) => `<button data-range="${k}" aria-pressed="${k === range}">${r.name}</button>`).join('')}</nav>
    ${problem ? `<p class="status bad" role="alert">${esc(problem)}</p>` : ''}
    ${bills === null ? '<p class="note">Loading the bills…</p>' : body()}`;
  for (const id of open) { const d = app.querySelector(`details[data-id="${CSS.escape(id)}"]`); if (d) d.open = true; }
  drawStatus();
}
function drawStatus() {
  const el = document.getElementById('status'); if (!el) return;
  if (info === undefined) { el.innerHTML = ''; return; }
  if (info === null) { el.innerHTML = '<p class="status warn" role="status">The counter computer has not connected yet. Start the POS with the online copy switched on (ONLINE.md).</p>'; return; }
  const seen = Number(info.seen) || 0, waiting = Number(info.waiting) || 0, when = midnight(seen) === midnight(Date.now()) ? time(seen) : `${time(seen)} on ${date(seen)}`;
  el.innerHTML = Date.now() - seen < LATE
    ? `<p class="status ok" role="status"><b>Shop connected</b><span>Last update ${esc(when)}.${waiting ? ` ${count(waiting)} older bill${waiting > 1 ? 's are' : ' is'} still being sent.` : ''}</span></p>`
    : `<p class="status bad" role="status"><b>No contact since ${esc(when)}</b><span>The power or internet may be off at the shop. Bills made meanwhile are safe on the counter computer and appear here when it reconnects.</span></p>`;
}
function body() {
  const r = E.report(bills, {}), multi = span[1] - span[0] > 1.5 * 864e5;
  if (!bills.length) return `<p class="card note">No bills ${range === 'today' ? 'yet today' : 'in this period'}.</p>`;
  const kpi = (name, value, hero) => `<div class="kpi${hero ? ' hero' : ''}"><small>${name}</small><b class="num">${value}</b></div>`;
  return `<section class="kpis" aria-label="Totals">
      ${kpi('Sales', rs(r.total), true)}${kpi('Bills', count(r.bills))}${kpi('Average bill', r.bills ? rs(r.total / r.bills) : '–')}${kpi('Items sold', count(r.sold))}
      ${kpi('GST collected', rs(r.tax))}${kpi('Discounts', rs(r.disc))}${kpi('Cancelled bills', count(r.cancelled))}
    </section>
    <section class="card"><h2>${multi ? 'Sales each day' : 'Sales each hour'}</h2>${multi ? dayChart(r) : hourChart(r)}</section>
    <div class="grid">
      <section class="card"><h2>How guests paid</h2>${split(Object.keys(PAY).map(k => [PAY[k], r.pay[k] || 0]))}</section>
      <section class="card"><h2>Dine-in, takeaway and delivery</h2>${split(Object.keys(TYPE).map(k => [TYPE[k], r.type[k] || 0]))}</section>
    </div>
    <div class="grid">
      <section class="card"><h2>Best sellers</h2>${table(['Item', 'Qty', 'Value'], r.items.slice(0, 10).map(i => [esc(i.name), count(i.qty), rs(i.amt)]))}</section>
      <section class="card"><h2>Staff</h2>${table(['Name', 'Orders taken', 'Orders served', 'Value'], r.team.map(t => [esc(t.name), count(t.orders), count(t.trips || 0), rs(t.amt)]))}<p class="dim" style="font-size:13px;margin-top:8px">Orders served counts each time someone took food out, for anyone’s order. Value is the menu price of what each person sent to the kitchen, before GST and discounts.</p></section>
    </div>
    <section class="card"><h2>Bills</h2>${billList(multi)}</section>`;
}
// One series, one colour. Each bar is a button: hover, tap or focus shows its numbers; the table below holds them all.
function bars(cols, every) {
  const max = Math.max(...cols.map(c => c.v), 0);
  return `<div class="chart">${cols.map(c => `<button class="col" type="button" data-tip="${esc(`${c.long} · ${rs(c.v)} · ${count(c.n)} bill${c.n === 1 ? '' : 's'}`)}" aria-label="${esc(`${c.long}: ${rs(c.v)}, ${c.n} bills`)}"><i style="height:${max ? Math.max(c.v ? 1.5 : 0, c.v / max * 100).toFixed(1) : 0}%"></i></button>`).join('')}</div>
    <div class="ticks" aria-hidden="true">${cols.map((c, i) => `<span>${i % every === 0 ? esc(c.short) : ''}</span>`).join('')}</div>
    <details data-id="chart-table"><summary>Show as a table</summary>${table(['', 'Sales', 'Bills'], cols.map(c => [esc(c.long), rs(c.v), count(c.n)]))}</details>`;
}
function hourChart(r) {
  const busy = r.hourBills.map((n, h) => n ? h : -1).filter(h => h >= 0);
  let lo = busy.length ? Math.min(...busy) : 9, hi = busy.length ? Math.max(...busy) : 21;   // every bill cancelled: show the usual opening hours
  while (hi - lo < 5) { if (lo > 0) lo--; if (hi - lo < 5 && hi < 23) hi++; }
  const cols = []; for (let h = lo; h <= hi; h++) cols.push({ short: hourName(h), long: `${hourName(h)} to ${hourName((h + 1) % 24)}`, v: r.hours[h], n: r.hourBills[h] });
  return bars(cols, cols.length > 12 ? 3 : cols.length > 8 ? 2 : 1);
}
function dayChart(r) {
  const cols = []; for (let t = span[0]; t < span[1] && t <= Date.now(); t = plusDays(t, 1)) { const k = E.dayKey(t); cols.push({ short: String(new Date(t).getDate()), long: date(t), v: r.days[k] || 0, n: r.dayBills[k] || 0 }); }
  return bars(cols, cols.length > 16 ? 5 : 1);
}
function split(rows) {
  const all = rows.reduce((t, x) => t + x[1], 0);
  return `<div class="split">${rows.map(([name, v]) => `<div><span>${name}</span><span class="track"><i style="width:${all ? (v / all * 100).toFixed(1) : 0}%"></i></span><b class="num">${rs(v)}<span class="dim"> ${all ? Math.round(v / all * 100) : 0}%</span></b></div>`).join('')}</div>`;
}
const table = (head, rows) => rows.length ? `<table><thead><tr>${head.map((h, i) => `<th${i ? ' class="r"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${i ? ' class="r num"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="dim">Nothing yet.</p>';
function billList(multi) {
  const shown = bills.slice(0, 100);
  return `<div class="bills">${shown.map(b => {
    const pays = (b.payments || []).map(p => `${PAY[p.m] || esc(p.m)} ${rs(p.amt)}`).join(', ');
    return `<details data-id="${esc(b.id)}"><summary><span class="num dim">${multi ? esc(`${new Date(b.at).getDate()}/${new Date(b.at).getMonth() + 1} `) : ''}${esc(time(b.at))}</span><span>${esc(b.no)} · ${esc(b.where)}${b.cancelled ? '<span class="tag">Cancelled</span>' : ''}</span><b class="num${b.cancelled ? ' cut' : ''}">${rs(b.total)}</b></summary>
      <div class="rows">${(b.rows || []).map(x => `<div>${count(x.qty)} × ${esc(x.name)}${x.opts && x.opts.length ? ` (${esc(x.opts.join(', '))})` : ''} <span class="num">${rs(x.qty * x.price)}</span></div>`).join('')}
      <div>${pays ? `Paid: ${pays}. ` : ''}Billed by ${esc(b.by)}.${b.disc ? ` Discount ${rs(b.disc)}.` : ''}</div>
      ${b.cancelled ? `<div>Cancelled by ${esc(b.cancelled.by)}: ${esc(b.cancelled.reason)}</div>` : ''}</div></details>`;
  }).join('')}</div>${bills.length > shown.length ? `<p class="dim" style="margin-top:8px">Showing the latest ${shown.length} of ${count(bills.length)} bills. The totals above count all of them.</p>` : ''}`;
}

/* ---------- taps, the tooltip, and the clock ---------- */
app.addEventListener('click', e => {
  const t = e.target.closest('[data-do],[data-range]'); if (!t) return;
  if (t.dataset.range && t.dataset.range !== range) { range = t.dataset.range; watchBills(); draw(); }
  if (t.dataset.do === 'in' && !busy) signIn();
  if (t.dataset.do === 'out') signOut(auth);
});
app.addEventListener('submit', e => { if (e.target.matches('.lform')) { e.preventDefault(); if (!busy) signInEmail(e.target); } });
function showTip(el) {
  tip.textContent = el.dataset.tip; tip.hidden = false;
  const b = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(6, Math.min(innerWidth - w - 6, b.left + b.width / 2 - w / 2)) + 'px'; tip.style.top = Math.max(6, b.top - h - 8) + 'px';
}
for (const ev of ['pointerover', 'focusin']) app.addEventListener(ev, e => { const el = e.target.closest('[data-tip]'); if (el) showTip(el); });
for (const ev of ['pointerout', 'focusout']) app.addEventListener(ev, e => { if (e.target.closest('[data-tip]')) tip.hidden = true; });
addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
setInterval(() => {                                       // keep "last update" honest, and roll "Today" over at midnight
  drawStatus();
  if (user && span) { const s = RANGES[range].span(); if (s[0] !== span[0]) { watchBills(); draw(); } }
}, 30000);

boot();
