/* The owner's sales dashboard. It reads the bills the counter computer copies to Firestore (cloud.js in the POS).
   Only the Google accounts in ownerEmails can read them: Firestore's rules check that, not this page.
   The numbers come from the POS's own report code (engine.js), so they match the POS. */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult, signOut } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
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

let auth, db, user = null, range = 'today', span = null, bills = null, info, problem = '', stopBills = null, stopInfo = null;

/* ---------- Firebase ---------- */
async function boot() {
  let cfg;
  // Firebase Hosting serves its own settings. On GitHub Pages or Cloudflare Pages, firebase-config.json (made by the online check) does.
  const read = async u => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(String(r.status)); const j = await r.json(); if (!j.apiKey || !j.projectId) throw new Error('incomplete'); return j; };
  try { cfg = await read('/__/firebase/init.json').catch(() => read('firebase-config.json')); }
  catch { app.innerHTML = '<p class="note">This page has no Firebase settings yet. Run Online check.bat on the counter computer, then publish the dashboard folder again (docs/ONLINE.md). It cannot run from a file.</p>'; return; }
  // Google sign-in works best on the project's own firebaseapp.com address
  if (cfg.authDomain && /\.web\.app$/.test(location.hostname) && location.hostname !== cfg.authDomain) { location.replace(`https://${cfg.authDomain}${location.pathname}`); return; }
  const fb = initializeApp(cfg); auth = getAuth(fb); db = getFirestore(fb);
  getRedirectResult(auth).catch(e => { problem = signInText(e); draw(); });
  onAuthStateChanged(auth, u => { user = u; problem = ''; listen(); draw(); });
}
function signInText(e) {
  const c = (e && e.code) || '';
  if (c === 'auth/unauthorized-domain') return `This address is not allowed to sign in. In Firebase, Authentication, Settings, Authorized domains, add ${location.hostname}.`;
  if (c === 'auth/operation-not-allowed') return 'Google sign-in is switched off. In Firebase, Authentication, Sign-in method, turn on Google.';
  if (c === 'auth/network-request-failed') return 'No internet. Check the connection and try again.';
  return `Sign-in did not work (${c || (e && e.message) || 'unknown error'}). Try again.`;
}
async function signIn() {
  const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); problem = ''; draw();
  try { await signInWithPopup(auth, p); }
  catch (e) {
    if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') return signInWithRedirect(auth, p);
    if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') { problem = signInText(e); draw(); }
  }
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
function draw() {
  const open = [...app.querySelectorAll('details[open][data-id]')].map(d => d.dataset.id);
  if (!user) app.innerHTML = `<section class="card signin"><h1>Sales dashboard</h1><p class="dim">Sign in with the owner's Google account to see the shop's sales.</p><button class="btn pri" data-do="in">Sign in with Google</button>${problem ? `<p role="alert">${esc(problem)}</p>` : ''}</section>`;
  else if (problem === 'denied') app.innerHTML = `<section class="card signin"><h1>No access</h1><p>The Google account <b>${esc(user.email)}</b> cannot see this shop's sales.</p><p class="dim">Sign in with an account listed in ownerEmails in the POS's cloud.json, then run the online check again and publish (ONLINE.md).</p><button class="btn" data-do="out">Sign out</button></section>`;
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
      <section class="card"><h2>Staff</h2>${table(['Name', 'Orders', 'Value'], r.team.map(t => [esc(t.name), count(t.orders), rs(t.amt)]))}<p class="dim" style="font-size:13px;margin-top:8px">Value is the menu price of what each person sent to the kitchen, before GST and discounts.</p></section>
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
  if (t.dataset.do === 'in') signIn();
  if (t.dataset.do === 'out') signOut(auth);
});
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
