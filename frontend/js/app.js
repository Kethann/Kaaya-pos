/* Every screen: tables, order, payment, bills and drawer, kitchen, owner. State in, HTML out. */
'use strict';
{
const E = Engine, rs = E.rs, $ = s => document.querySelector(s), root = $('#app');
const TINT = ['#a8683a', '#5d9c59', '#e09f3e', '#c8553d', '#b5476b', '#d8b13a', '#8d7355', '#d9695f', '#7a6bb0'];
const NOTES = ['Less spicy', 'No onion', 'Jain', 'Pack it'];
const VOID = ['Guest changed mind', 'Wrong item sent', 'Too slow', 'Kitchen has run out', 'Quality problem'];
let V = null, linked = true, seen = null, clockSkew = 0;
const U = { zoom: 1, screen: '', key: null, cat: null, q: '', drafts: {}, guests: {}, names: {}, modal: null, pay: null, done: null, side: false, pin: '', station: store.get('station', ''), sound: store.get('sound', true), tab: 'dash', range: 0, hist: { range: 0, q: '', st: 'all', pay: 'all', day: '' }, logk: '', logq: '', mq: '', data: {}, sent: {}, fview: store.get('fview', 'map'), farea: store.get('farea', ''), lay: null };
const now = () => Date.now() + clockSkew, mins = t => Math.max(0, Math.floor((now() - t) / 6e4)), ago = t => { const m = mins(t); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const time = t => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }), date = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0), vals = Object.values;
const can = c => !!V && (V.me.can || E.CAN[V.me.role]).includes(c),   // the server sends what this login may do, with the owner's switches applied
  boss = () => V && E.isBoss(V.me), sells = () => can('bill.pay');
const items = () => vals(V.items).sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true })), cats = () => vals(V.cats).sort((a, b) => a.n - b.n), tint = c => TINT[(V.cats[c] ? V.cats[c].n : 0) % TINT.length];
const orders = () => vals(V.orders), open = o => E.unbilled(o).length > 0, total = ls => E.price(ls, V.settings).total;
const late = o => o.lines.some(l => l.st === 'new' && mins(l.at) >= V.settings.lateMin);

const SIZES = [[0.85, 'Compact', 'More on screen. Good for a large counter monitor.'], [1, 'Normal', 'The standard size.'], [1.15, 'Large', 'Bigger text and buttons. Good for tablets held at arm’s length.'], [1.3, 'Extra large', 'For a kitchen screen read from across the room.']];
const setZoom = z => { z = SIZES.some(x => x[0] === z) ? z : 1; U.zoom = z; document.documentElement.style.zoom = z === 1 ? '' : z; store.set('zoom', z); };
const SizePick = () => h`<div class="sizes" role="radiogroup" aria-label="Screen size">${SIZES.map(([z, n, d]) => h`<button class="size ${U.zoom === z ? 'on' : ''}" role="radio" aria-checked="${String(U.zoom === z)}" data-do="zm:${z}"><b style="font-size:${Math.round(17 * z)}px">Aa</b><span>${n}<small>${d}</small></span></button>`)}</div><p class="dim">Only for this device.</p>`;
const keep = () => store.set('drafts.' + V.me.id, U.drafts);              // an unsent order belongs to the person who started it
/* ---------- the order being worked on ---------- */
// key: "t:T5" a table, "o:<id>" a token order, "n:take" / "n:deliver" a new token order
const kp = () => { const [k, id, p] = (U.key || '').split(':'); return { k, id, p: p || '' }; };
const cur = () => { if (!U.key) return null; const { k, id, p } = kp(); if (k === 'o') return V.orders[id] || null; if (k === 't' && !p) { const os = E.ordersAt(V, id); return os.length === 1 ? os[0] : null; } return null; };
const tableId = () => { const { k, id } = kp(); if (k === 't') return id; const o = cur(); return o && o.type === 'dine' ? o.table : null; };
const seatsUsed = t => sum(E.ordersAt(V, t), o => o.guests);
const defGuests = () => { const t = V.tables[tableId()]; if (!t) return 2; return kp().p === '+' ? Math.max(1, Math.min(2, t.seats - seatsUsed(t.id))) : Math.min(2, t.seats); };
const draft = () => U.drafts[U.key] || [];
const setDraft = d => { if (d.length) U.drafts[U.key] = d; else delete U.drafts[U.key]; keep(); };
const lineOf = d => { const it = V.items[d.item]; if (!it) return null; let p = it.price; const opts = []; d.opts.forEach(([g, o]) => { const x = it.groups[g] && it.groups[g].opts[o]; if (x) { p += x.price; opts.push(x.name); } }); return { item: it.id, name: it.name, veg: it.veg, cat: it.cat, price: p, qty: d.qty, opts, note: d.note, out: it.out }; };
const drafted = () => draft().map(lineOf).filter(Boolean);
const title = () => { const o = cur(); if (o) return E.label(V, o); const { k, id, p } = kp(); return k === 't' ? (V.tables[id] || { name: 'Table' }).name + (p === '+' ? ', new group' : '') : U.key === 'n:deliver' ? 'New delivery' : 'New takeaway'; };
function add(d) { const l = draft().slice(), i = l.findIndex(x => x.item === d.item && x.note === d.note && JSON.stringify(x.opts) === JSON.stringify(d.opts)); if (i >= 0) l[i] = { ...l[i], qty: Math.min(99, l[i].qty + d.qty) }; else l.push(d); setDraft(l); }
function tap(it, qty = 1) { if (it.out) return toast(`${it.name} is sold out.`, true); if (it.groups.length) U.modal = { t: 'item', item: it.id, qty, note: '', opts: it.groups.flatMap((g, i) => g.opts.slice(0, g.min).map((_, j) => [i, j])) }; else add({ item: it.id, qty, note: '', opts: [] }); }

/* ---------- commands: one id per attempt, so a retry can never double an order ---------- */
let busy = false;
async function run(cmd, args, then, opt = {}) {
  if (busy) return; busy = true; const sig = cmd + JSON.stringify(args), old = U.sent[sig], cid = old && Date.now() - old[1] < 12e4 ? old[0] : E.uid() + E.uid(); U.sent[sig] = old && old[0] === cid ? old : [cid, Date.now()];
  root.classList.add('busy');
  try { const r = await Host.cmd(cmd, opt.approve ? { ...args, approve: opt.approve } : args, cid); delete U.sent[sig]; busy = false; if (U.modal && U.modal.t === 'approve') U.modal = null; if (then) await then(r); }
  catch (e) {
    busy = false; if (!e.offline) delete U.sent[sig];
    if (e.code === 401) V = null;
    else if (/needs a manager PIN/.test(e.message)) U.modal = { t: 'approve', why: e.message, pin: '', go: pin => run(cmd, args, then, { approve: pin }) };
    else { if (U.modal && U.modal.t === 'approve') U.modal.pin = ''; toast(e.message, true); }
  } root.classList.remove('busy'); draw();
}
// A slow response must never replace a newer filter or repopulate a signed-out session.
const reads = new Map();
async function readLatest(name, q, apply) {
  const data = U.data, ticket = {}; reads.set(name, ticket);
  const current = () => U.data === data && reads.get(name) === ticket;
  try { const r = await Host.ask(q); if (!current()) return; apply(r); }
  catch (e) { if (!current()) return; toast(e.message, true); }
  draw();
}
const load = (name, q, pick) => readLatest(name, q, r => { U.data[name] = r[pick || name]; });

/* ---------- printing ---------- */
function paper(b, est) {
  const s = V.settings, half = b.gst / 2;
  return h`<div class="paper"><div class="c"><h2>${s.name}</h2>${s.address && h`<div>${s.address}</div>`}${s.phone && h`<div>Phone ${s.phone}</div>`}${s.gstin && h`<div>GSTIN ${s.gstin}</div>`}${s.fssai && h`<div>FSSAI ${s.fssai}</div>`}</div><hr>
  <table><tr><td>${est ? 'Please pay at the counter' : h`<b>${s.gstin ? 'Tax invoice' : 'Bill'} ${b.no}</b>`}</td><td>${b.where}</td></tr><tr><td>${date(b.at)}, ${time(b.at)}</td><td>${b.by}</td></tr>${b.kots && b.kots.length ? h`<tr><td>Order ${b.kots.map(k => '#' + k).join(', ')}</td><td></td></tr>` : ''}${b.custName || b.phone ? h`<tr><td>${b.custName} ${b.phone}</td><td></td></tr>` : ''}</table>${b.cancelled && h`<p class="c"><b>CANCELLED: ${b.cancelled.reason}</b></p>`}<hr>
  <table class="num">${b.rows.map(r => h`<tr><td>${r.qty} × ${r.name}${r.opts.length ? h`<br>&nbsp;&nbsp;${r.opts.join(', ')}` : ''}</td><td>${rs(r.qty * r.price)}</td></tr>`)}</table><hr>
  <table class="num"><tr><td>Subtotal</td><td>${rs(b.sub)}</td></tr>${b.disc ? h`<tr><td>Discount</td><td>-${rs(b.disc)}</td></tr>` : ''}${b.redeem ? h`<tr><td>Points used</td><td>-${rs(b.redeem)}</td></tr>` : ''}${b.gst ? h`${b.gstIncluded && h`<tr><td>Taxable value</td><td>${rs(b.taxable)}</td></tr>`}<tr><td>CGST ${half}%${b.gstIncluded ? ' (included)' : ''}</td><td>${rs(b.cgst)}</td></tr><tr><td>SGST ${half}%${b.gstIncluded ? ' (included)' : ''}</td><td>${rs(b.sgst)}</td></tr>` : ''}${b.round ? h`<tr><td>Round off</td><td>${rs(b.round)}</td></tr>` : ''}<tr class="g"><td>Total</td><td>${rs(b.total)}</td></tr>${(b.payments || []).map(p => h`<tr><td>Paid by ${WAY[p.m]}</td><td>${rs(p.amt)}</td></tr>`)}</table><hr>
  <div class="c">${s.gstin && !est && h`<div>SAC 9963, restaurant service</div>`}${b.points && b.phone && b.points.earned + b.points.bonus ? h`<div>${b.points.earned + b.points.bonus} points earned. Balance ${b.points.left}.</div>` : ''}<div>${s.footer}</div></div></div>`;
}
const WAY = { cash: 'cash', upi: 'UPI', card: 'card' };
function billText(b, wa) {
  const s = V.settings, B = x => wa ? `*${x}*` : x, pts = b.phone && b.points ? b.points.earned + b.points.bonus : 0;
  return [B(s.name), `${s.gstin ? 'Tax invoice' : 'Bill'} ${b.no}`, `${b.where}, ${date(b.at)}, ${time(b.at)}`, b.kots && b.kots.length ? `Order ${b.kots.map(k => '#' + k).join(', ')}` : null, b.custName ? `For ${b.custName}` : null, b.cancelled ? B('This bill was cancelled.') : null, '',
    ...b.rows.map(r => `${r.qty} x ${r.name}${r.opts.length ? ` (${r.opts.join(', ')})` : ''}  ${rs(r.qty * r.price)}`), '',
    `Subtotal ${rs(b.sub)}`, b.disc ? `Discount -${rs(b.disc)}` : null, b.redeem ? `Points used -${rs(b.redeem)}` : null, b.gst ? `GST ${b.gst}%${b.gstIncluded ? ' (included)' : ''} ${rs(b.cgst + b.sgst)}` : null, b.round ? `Round off ${rs(b.round)}` : null,
    B(`Total ${rs(b.total)}`), ...(b.payments || []).map(p => `Paid by ${WAY[p.m]} ${rs(p.amt)}`), pts ? `${pts} points earned. Balance ${b.points.left}.` : null, s.gstin ? `GSTIN ${s.gstin}` : null, '', s.footer || 'Thank you for visiting.'].filter(x => x !== null).join('\n');
}
const lastSent = b => b.sent && b.sent.length ? b.sent[b.sent.length - 1] : null;
function SendBox(b) {
  if (!can('bill.send') || b.cancelled) return '';
  const last = lastSent(b), mine = U.send && U.send.bill === b.id ? U.send : {}, v = mine.phone != null ? mine.phone : b.phone || (last ? last.to : ''), nm = mine.name != null ? mine.name : b.custName || '';
  return h`<div class="sendbox"><h2>Send the bill</h2><label class="f">Guest's mobile number<div class="sendrow"><span class="cc91">+91</span><input id="sendph" data-bill="${b.id}" type="tel" inputmode="numeric" autocomplete="off" placeholder="10-digit number" value="${v}"></div></label><label class="f">Guest's name<input id="sendnm" data-bill="${b.id}" maxlength="40" autocomplete="off" autocapitalize="words" placeholder="Optional" value="${nm}"></label>
  <div class="two"><button class="btn big wa" data-do="sendbill:wa">${ic('wa')}WhatsApp</button><button class="btn big" data-do="sendbill:sms">${ic('sms')}SMS</button></div>
  <p class="dim">${last ? `Sent by ${last.via === 'wa' ? 'WhatsApp' : 'SMS'} to ${last.to} at ${time(last.at)}${last.by ? ` by ${last.by}` : ''}.` : 'Opens WhatsApp or the messages app with the bill typed in. Check it and press send.'}</p></div>`;
}
// Bills print on the 80 mm printer; the monthly report on A4 paper or as a PDF.
function print(html, a4) {
  let st = document.getElementById('pgsize'); if (!st) { st = document.createElement('style'); st.id = 'pgsize'; document.head.append(st); }
  st.textContent = a4 ? '@media print{@page{size:A4;margin:12mm}}' : ''; paint($('#print'), html); setTimeout(() => Host.print(), 30);
}
// Saves a file. A link to a Blob works the same on computers and Android tablets.
async function download(q) {
  if (busy) return; busy = true; root.classList.add('busy');
  try {
    const f = await Host.ask({ q: 'export', ...q }), url = URL.createObjectURL(new Blob([f.text], { type: /\.json$/.test(f.name) ? 'application/json' : 'text/csv;charset=utf-8' })), a = document.createElement('a');
    a.href = url; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 6e4); toast(`Saved ${f.name}`, 'ok');
  } catch (e) { toast(e.message, true); }
  busy = false; root.classList.remove('busy');
}
const kotPaper = (o, kot) => { const ls = o.lines.filter(l => l.kot === kot && E.live(l)); return [...new Set(ls.map(l => l.stn))].map(s => h`<div class="paper"><h2 class="c">${E.label(V, o)}</h2><table><tr><td><b>Order #${kot}</b> · ${s}</td><td>${time(ls[0].at)}</td></tr><tr><td>${ls[0].by}</td><td></td></tr></table><hr><table class="k">${ls.filter(l => l.stn === s).map(l => h`<tr><td>${l.qty} × ${l.name}${l.opts.length || l.note ? h`<br>&nbsp;&nbsp;${[...l.opts, l.note].filter(Boolean).join(', ')}` : ''}</td><td></td></tr>`)}</table></div>`); };
const estimate = o => ({ ...E.price(E.unbilled(o), V.settings), kots: [...new Set(E.unbilled(o).map(l => l.kot))].sort((a, b) => a - b), rows: E.rows(E.unbilled(o)), at: now(), by: V.me.name, where: E.label(V, o), gst: V.settings.gst, gstIncluded: V.settings.gstIncluded });

/* ---------- login ---------- */
const pad = (what, val) => h`<div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => h`<button data-do="${what}:${n}">${n}</button>`)}<button data-do="${what}:${what === 'cash' ? '00' : 'clear'}" aria-label="${what === 'cash' ? '00' : 'Clear'}">${what === 'cash' ? '00' : ic('x')}</button><button data-do="${what}:0">0</button><button data-do="${what}:del" aria-label="Delete">${ic('del')}</button></div>`;
const dots = n => h`<div class="dots" role="img" aria-label="${n} digits entered">${[0, 1, 2, 3].map(i => h`<i class="${i < n ? 'on' : ''}"></i>`)}</div>`;
const ROLE_NAME = { owner: 'Owner', manager: 'Manager', cashier: 'Counter', waiter: 'Waiter', kitchen: 'Kitchen' };
// Test accounts: the sample staff, listed only while they still use the guide's PINs (the server decides). Tap one to sign in.
const Testers = () => { if (U.testers === undefined) { U.testers = null; if (Host.testers) Host.testers().then(t => { U.testers = t; draw(); }); } const t = U.testers || [];
  return t.length ? h`<section class="testers" aria-label="Test accounts"><h3>Test accounts</h3><p class="dim">Tap one to sign in. They go away once the PINs are changed in Users &amp; access.</p><div class="tlist">${t.map(x => h`<button data-do="tlogin:${x.pin}"><b>${x.name}</b><span>${ROLE_NAME[x.role] || x.role}</span><em>${x.pin}</em></button>`)}</div></section>` : ''; };
const Login = () => h`<div class="login"><div class="a"><div class="lmark"><img src="/img/kaaya-icon-512.png" alt="" width="512" height="512" decoding="async"><span>Kaaya Cafe and Restaurant</span></div><div class="lintro"><h1>Kaaya POS</h1><p>Billing, orders and kitchen. Enter your PIN to open your screen.</p></div></div><div class="b"><button class="btn icon aa pinaa" data-do="zoom" aria-label="Screen size">Aa</button><h2 style="text-align:center">Your PIN</h2>${dots(U.pin.length)}${pad('pin')}${Testers()}</div></div>`;

/* ---------- tables ---------- */
const STATE_IC = { sent: 'send', cooking: 'flame', ready: 'bell', eating: 'cutlery', bill: 'receipt' };
const SAY = { free: 'Free', sent: 'Sent to kitchen', cooking: 'Cooking', ready: 'Food ready', eating: 'Eating', bill: 'Wants the bill' }, SHORT = { sent: 'Sent', cooking: 'Cooking', ready: 'Ready', eating: 'Eating', bill: 'Bill' };
/* The floor as a seating map: each area drawn to scale, every table with its own shape and chairs, coloured by what is happening there. */
const SHP = { square: '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 4h4M10 20h4M4 10v4M20 10v4"/>', round: '<circle cx="12" cy="12" r="5.5"/><path d="M12 3.5V5M12 19v1.5M3.5 12H5M19 12h1.5"/>', long: '<rect x="3" y="9" width="18" height="6" rx="1.5"/><path d="M6 6h3M15 6h3M6 18h3M15 18h3"/>', booth: '<rect x="7" y="9.5" width="10" height="5" rx="1.5"/><path d="M5 5h14M5 19h14" stroke-width="3"/>', sofa: '<path d="M4.5 5v14.5H20" stroke-width="3"/><rect x="10" y="6" width="8" height="7" rx="1.5"/>', stool: '<circle cx="12" cy="12" r="4.5"/><path d="M12 16.5V21"/>' };
const ShapeIcon = s => raw(`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${SHP[s] || SHP.square}</svg>`);
const FIXIC = { door: 'door', bar: 'f_glass', cash: 'receipt', kitchen: 'flame', plant: 'leaf', wash: 'wash', stage: 'star', stairs: 'stairs' };
const FIXSIZE = { door: [3, 1], bar: [6, 1], cash: [3, 2], kitchen: [4, 2], window: [4, 1], wall: [1, 4], plant: [1, 1], wash: [2, 2], stage: [4, 3], stairs: [2, 3] };
const cu = v => `calc(var(--u)*${v})`;
// Chairs as small backs around the table; booths and sofas get benches. Positions are % of the table's box.
function furniture(s, w, ht, n) {
  const bench = (l, t, ww, hh) => h`<i class="bench" style="left:${l}%;top:${t}%;width:${ww}%;height:${hh}%"></i>`, f2 = v => +v.toFixed(2);
  if (s === 'stool') return { html: '', inset: `inset:${cu(.12)}` };
  if (s === 'booth') return ht > w ? { html: [bench(8, f2(12 / ht), 84, f2(38 / ht)), bench(8, f2(100 - 50 / ht), 84, f2(38 / ht))], inset: `inset:${cu(.62)} ${cu(.2)}` } : { html: [bench(f2(12 / w), 8, f2(38 / w), 84), bench(f2(100 - 50 / w), 8, f2(38 / w), 84)], inset: `inset:${cu(.2)} ${cu(.62)}` };
  if (s === 'sofa') return { html: [bench(4, f2(100 - 62 / ht), 92, f2(56 / ht)), bench(f2(6 / w), 5, f2(56 / w), f2(100 - 10 / ht))], inset: `inset:${cu(.32)} ${cu(.32)} ${cu(.9)} ${cu(.9)}` };
  const bx = 22 / w, by = 22 / ht, out = [];
  if (s === 'round') for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / n; out.push([50 + Math.cos(a) * (50 - bx), 50 + Math.sin(a) * (50 - by), a * 180 / Math.PI + 90]); }
  else {
    const sides = w > ht ? ['t', 'b'] : ht > w ? ['l', 'r'] : ['t', 'b', 'l', 'r'], room = { t: w * 2, b: w * 2, l: ht * 2, r: ht * 2 }, cnt = { t: 0, b: 0, l: 0, r: 0 };
    for (let i = 0; i < n; i++) { const sd = sides[i % sides.length]; if (cnt[sd] < room[sd]) cnt[sd]++; }
    for (const sd of sides) for (let i = 0; i < cnt[sd]; i++) { const f = (i + 1) / (cnt[sd] + 1) * 100; out.push(sd === 't' ? [f, by, 0] : sd === 'b' ? [f, 100 - by, 180] : sd === 'l' ? [bx, f, -90] : [100 - bx, f, 90]); }
  }
  return { html: out.map(([l, t, r]) => h`<i class="ch" style="left:${f2(l)}%;top:${f2(t)}%;--r:${Math.round(r)}deg"></i>`), inset: s === 'round' ? `inset:${cu(.44)}` : `inset:${cu(.42)}` };
}
const at_ = (x, y, w, hh) => `grid-column:${x + 1}/span ${w};grid-row:${y + 1}/span ${hh}`;
const RANK = { ready: 0, bill: 1, sent: 2, cooking: 3, eating: 4 }, urgent = os => os.slice().sort((a, b) => (RANK[E.orderState(a)] ?? 9) - (RANK[E.orderState(b)] ?? 9))[0];
function PlanTable(r, mode, L) {
  const t = r.t, os = E.ordersAt(V, t.id), multi = os.length > 1, o = multi ? urgent(os) : os[0], st = o ? E.orderState(o) : 'free', drafted_ = !o && !!U.drafts['t:' + t.id], lt = os.some(late), f = furniture(r.shape, r.w, r.h, t.seats), un = os.flatMap(x => E.unbilled(x));
  const say = multi ? `${os.length} groups: ${os.map(x => `${x.part} ${SAY[E.orderState(x)].toLowerCase()}`).join(', ')}` : o ? (open(o) ? SAY[st] : 'Paid') : drafted_ ? 'Unsent order' : 'Free';
  const label = `${t.name}, ${t.seats} seats, ${say}${o && open(o) ? `, ${rs(total(un))}${multi ? '' : `, ${ago(o.at)}`}` : ''}${lt ? ', late' : ''}`;
  if (mode === 'edit') { const key = 't:' + t.id; return h`<div class="pt ${r.shape} ed ${L.sel === key ? 'sel' : ''} ${L.bad.has(key) ? 'bad' : ''}" data-k="e${t.id}" data-ed="${key}" tabindex="0" role="button" aria-label="${t.name}, ${E.SHAPES[r.shape]}, ${t.seats} seats. Drag it, or use the arrow keys." style="${at_(r.x, r.y, r.w, r.h)}">${f.html}<span class="pt-top" style="${f.inset}"><b>${t.name}</b>${r.shape !== 'stool' ? h`<small>${t.seats} seats</small>` : ''}</span></div>`; }
  const c = mode === 'pick' && cur(), here = !!c && c.table === t.id, act = mode === 'pick' ? `domove:${t.id}` : !os.length ? `open:t:${t.id}` : multi ? `groups:${t.id}` : `open:o:${o.id}`;
  const roomy = r.w * r.h >= 6, body = multi ? h`<small class="grps">${os.map(x => h`<i class="g ${E.orderState(x)} ${late(x) ? 'late' : ''}">${x.part}</i>`)}</small>${roomy ? h`<em class="num">${rs(total(un))}</em>` : ''}` : r.shape === 'stool' ? '' : o ? (roomy ? h`<small>${ic(STATE_IC[st])}<span class="stw">${open(o) ? SHORT[st] : 'Paid'}</span></small>${open(o) ? h`<em class="num">${rs(total(un))}</em>` : ''}` : h`<small>${ic(STATE_IC[st])}<span class="num">${open(o) ? rs(total(un)) : 'Paid'}</span></small>`) : h`<small>${drafted_ ? 'Unsent' : here ? 'Now here' : `${t.seats} seats`}</small>`;
  return h`<button class="pt ${r.shape} ${st} ${lt ? 'late' : ''} ${multi ? 'multi' : ''} ${drafted_ ? 'draft' : ''} ${here ? 'here' : ''}" data-k="p${t.id}" data-do="${act}" style="${at_(r.x, r.y, r.w, r.h)}" aria-label="${label}" title="${label}" ${here && os.length < 2 && raw('disabled')}>${f.html}<span class="pt-top" style="${f.inset}"><b>${t.name}</b>${body}</span></button>`;
}
function GroupRow(o, act, verb) { const st = E.orderState(o), n = sum(o.lines.filter(E.live), l => l.qty);
  return h`<button class="grp-row ${st} ${late(o) ? 'late' : ''}" data-k="g${o.id}" data-do="${act}"><b class="grp-tag">${o.part || ic('table')}</b><span class="grp-mid"><strong>${E.label(V, o)}</strong><small>${o.guests} guest${o.guests === 1 ? '' : 's'} · ${n} item${n === 1 ? '' : 's'} · ${o.by}, ${mins(o.at) < 1 ? 'just now' : `${ago(o.at)} ago`}</small></span><span class="grp-end"><span class="grp-st">${ic(STATE_IC[st])}${late(o) ? 'Late' : SHORT[st]}</span><b class="num">${rs(total(E.unbilled(o)))}</b></span>${verb ? h`<span class="grp-verb">${verb}</span>` : ''}</button>`; }
function Fixture(f, i, mode, L) {
  const name = f.label || E.FIX[f.k], big = f.w * f.h > 1, body = h`<span>${FIXIC[f.k] ? ic(FIXIC[f.k]) : ''}${big && f.k !== 'plant' ? h`<em>${name}</em>` : ''}</span>`, cls = `fx ${f.k} ${f.h > f.w ? 'v' : ''}`;
  if (mode === 'edit') { const key = 'f:' + i; return h`<div class="${cls} ed ${L.sel === key ? 'sel' : ''} ${L.bad.has(key) ? 'bad' : ''}" data-k="f${i}" data-ed="${key}" tabindex="0" role="button" aria-label="${name}. Drag it, or use the arrow keys." style="${at_(f.x, f.y, f.w, f.h)}">${body}</div>`; }
  return h`<div class="${cls}" style="${at_(f.x, f.y, f.w, f.h)}" title="${name}" aria-hidden="true">${body}</div>`;
}
const Plan = (p, mode, L) => h`<div class="plan-scroll"><div class="plan-box" style="min-width:${p.cols * (mode === 'edit' ? 40 : 18)}px;max-width:${p.cols * (mode === 'floor' ? 54 : 66)}px"><div class="plan ${mode}" style="--cols:${p.cols};grid-template-columns:repeat(${p.cols},minmax(0,1fr));grid-template-rows:repeat(${p.rows},calc(100cqw / ${p.cols}))">${p.fix.map((f, i) => Fixture(f, i, mode, L))}${p.tables.map(r => PlanTable(r, mode, L))}</div></div></div>`;
const freeIn = a => vals(V.tables).filter(t => t.area === a && !E.orderAt(V, t.id));
function Zone(a, mode = 'floor') {
  const p = E.plan(V, a), fr = freeIn(a);
  return h`<section class="zone sec ${areaTone(a)}" data-k="z-${a}"><div class="section-heading"><h2><span class="sic">${ic('table')}</span>${a}</h2><span class="section-count num">${fr.length} of ${p.tables.length} free · ${sum(fr, t => t.seats)} seats</span></div>${Plan(p, mode)}</section>`;
}
// each area keeps its own colour, in the order the areas come
const areaTone = a => 'tone' + (Math.max(0, E.areas(V).indexOf(a)) % 4);
function Floor() {
  const all = E.areas(V), fa = all.includes(U.farea) ? U.farea : '', shown = fa ? [fa] : all, map = U.fview !== 'cards', ts = vals(V.tables).sort((a, b) => a.n - b.n), tok = orders().filter(o => o.type !== 'dine' && o.lines.some(l => E.live(l))).sort((a, b) => a.token - b.token);
  const tile = (o, name, act, k) => { const st = E.orderState(o), ls = o.lines.filter(E.live), n = sum(ls, l => l.qty), done = sum(ls.filter(l => l.st !== 'new'), l => l.qty), up = sum(ls.filter(l => l.st === 'ready'), l => l.qty), cook = sum(ls.filter(l => l.st === 'new' && l.acc), l => l.qty);
    return h`<button class="tb ${st} ${late(o) ? 'late' : ''}" data-k="${k}" data-do="${act}"><span class="row"><strong>${name}</strong><span class="m num">${ic('clock')}${ago(o.at)}</span></span><span class="table-status"><span class="state-pill">${ic(STATE_IC[st])}${open(o) ? SHORT[st] : st === 'eating' ? 'Paid' : `Paid, ${SHORT[st].toLowerCase()}`}</span>${late(o) ? h`<span class="late-label">Late</span>` : ''}</span>
    <span class="tprog"><small class="num">${n} item${n === 1 ? '' : 's'}${up ? ` · ${up} ready` : st === 'eating' ? ' · served' : cook ? ` · ${cook} cooking` : done < n ? ` · ${n - done} waiting` : ''}</small><i><i style="width:${n ? Math.round(done / n * 100) : 0}%"></i></i></span><span class="table-bottom"><span class="m">${o.type === 'dine' ? h`${ic('people')}${o.guests}` : o.name || (o.type === 'deliver' ? 'Delivery' : 'Takeaway')}</span><b class="num">${open(o) ? rs(total(E.unbilled(o))) : ''}</b></span></button>`; };
  const cards = a => h`<section class="sec ${areaTone(a)}" data-k="a-${a}"><div class="section-heading"><h2><span class="sic">${ic('table')}</span>${a}</h2><span class="section-count num">${freeIn(a).length} available</span></div><div class="tabs-t">${ts.filter(t => t.area === a).map(t => { const os = E.ordersAt(V, t.id), unsent = !!U.drafts['t:' + t.id]; return os.length ? os.map(o => tile(o, E.label(V, o), `open:o:${o.id}`, o.id)) : h`<button class="tb free ${unsent ? 'draft-table' : ''}" data-k="${t.id}" data-do="open:t:${t.id}"><span class="row"><strong>${t.name}</strong><span class="m">${ic('people')}${t.seats}</span></span><span class="table-status"><span class="state-pill">${ic(unsent ? 'note' : 'table')}${unsent ? 'Unsent order' : 'Available'}</span></span><span class="table-bottom dim">${unsent ? 'Continue order' : 'Tap to start'}</span></button>`; })}</div></section>`;
  return h`<div class="floor"><div class="halls">
    <header class="floor-head"><div><h1>Tables & orders</h1><p class="dim">${map ? 'Tap a table on the map, or start a takeaway.' : 'Choose a table or start a takeaway.'}</p></div><div class="floor-acts"><div class="seg-s rng" role="group" aria-label="Show tables as"><button class="${map ? 'on' : ''}" aria-pressed="${String(map)}" data-do="fview:map">${ic('map')}Map</button><button class="${map ? '' : 'on'}" aria-pressed="${String(!map)}" data-do="fview:cards">${ic('grid')}Cards</button></div>${can('item.stock') ? h`<button class="btn" data-do="stock">${ic('off')}Sold out</button>` : ''}</div></header>
    <div class="floor-legend" aria-label="Table status guide">${[['free', 'Available', 'table'], ['sent', 'Sent', 'send'], ['cooking', 'Cooking', 'flame'], ['ready', 'Ready', 'check'], ['eating', 'Eating', 'cutlery'], ['bill', 'Bill requested', 'receipt'], ['late', 'Late', 'clock']].map(([k, n, g]) => h`<span class="${k}"><i>${ic(g)}</i>${n}</span>`)}</div>
    ${all.length > 1 ? h`<div class="area-chips" role="group" aria-label="Areas"><button class="area-chip ${fa ? '' : 'on'}" aria-pressed="${String(!fa)}" data-do="farea:">All areas<small class="num">${vals(V.tables).filter(t => !E.orderAt(V, t.id)).length} free</small></button>${all.map((a, i) => h`<button class="area-chip ${fa === a ? 'on' : ''}" aria-pressed="${String(fa === a)}" data-do="farea:${i}">${a}<small class="num">${freeIn(a).length}/${ts.filter(t => t.area === a).length} free</small></button>`)}</div>` : ''}
    <section class="sec sec-take"><div class="section-heading"><h2><span class="sic">${ic('bag')}</span>Takeaway & delivery</h2><span class="section-count num">${tok.length} active</span></div><div class="tabs-t"><button class="tb new-order" data-k="take" data-do="new:take"><span class="new-order-icon">${ic('plus')}</span><b>New takeaway</b></button>${tok.map(o => tile(o, h`<span class="tok">${o.type === 'deliver' ? 'Delivery' : 'Token'}</span>${o.token}`, `open:o:${o.id}`, o.id))}</div></section>
    ${!ts.length ? Empty('table', 'No tables yet', boss() ? 'Add tables in Manage, Tables.' : 'The manager adds tables in Manage.') : shown.map(a => map ? Zone(a) : cards(a))}
  </div>${Next()}</div>`;
}
const goTo = o => `o:${o.id}`;
// The person who sent a dish to the kitchen. Only they get the food-ready alert; anyone on the floor may serve it.
const mineLine = l => l.byId ? l.byId === V.me.id : l.by === V.me.name;
// orders with food that just became ready and that this login sent: the only ones that pop up
// Who is told that food is ready. A waiter's order: that waiter. Food the counter (or a manager) sent: the people who carry it,
// so every waiter for a table (not the counter, who stays at the till), and the counter for a takeaway. Anyone may serve it.
const fromCounter = l => !!l.byRole && l.byRole !== 'waiter';
const alertsMe = (o, l) => !fromCounter(l) ? mineLine(l) : o.type === 'dine' ? V.me.role === 'waiter' : V.me.role === 'cashier' || mineLine(l);
const myFresh = seenRd => orders().filter(x => x.lines.some(l => l.st === 'ready' && alertsMe(x, l) && !seenRd.has(l.id))).map(x => x.id);
const whose = ls => { const me = ls.some(mineLine), rest = ls.filter(l => !mineLine(l)), others = [...new Set(rest.map(l => l.by).filter(Boolean))], desk = rest.length && rest.every(fromCounter), t = me ? (others.length ? `You and ${others.join(', ')}` : 'Your order') : others.length ? (desk ? `Counter order (${others.join(', ')}). Anyone can serve` : `${others.join(', ')}’s order`) : ''; return t ? h`<span class="whose ${me ? 'me' : ''}">${ic('guest')}${t}</span>` : ''; };
const ids = ls => [...new Set(ls.map(l => l.kot))].sort((a, b) => a - b).map(k => '#' + k).join(' ');
function nextList() {
  const list = [];
  for (const o of orders()) {
    const rd = o.lines.filter(l => l.st === 'ready'), name = o.type === 'dine' ? E.label(V, o) : o.token, k = o.id, bad = o.lines.filter(l => l.tell), wait = o.lines.filter(l => l.st === 'new' && !l.acc && mins(l.at) >= 3);
    if (bad.length) list.push([-1, o.at, h`<div class="todo bad" data-k="x${k}"><button class="tname" data-do="open:${goTo(o)}" aria-label="Open ${name}">${name}</button><p>Kitchen can’t make ${bad.map(l => `${l.qty} ${l.name}`).join(', ')}<small>${whose(bad)}${bad[0].why}. Tell the guest.${bad.some(l => l.billed) ? ' Already paid: cancel that bill in Bills, then bill again.' : ''}</small></p><span class="col"><button class="btn pri" data-do="told:${o.id}">OK</button>${can('item.stock') && bad[0].why === 'Sold out' && V.items[bad[0].item] && !V.items[bad[0].item].out ? h`<button class="btn" data-do="out:${bad[0].item}">Stop selling</button>` : ''}</span></div>`]);
    if (wait.length) list.push([1.5, o.at, h`<div class="todo late" data-k="w${k}"><button class="tname" data-do="open:${goTo(o)}" aria-label="Open ${name}">${name}</button><p><span class="oid num">${ids(wait)}</span> Kitchen has not accepted<small>${whose(wait)}Sent ${ago(wait[0].at)} ago</small></p></div>`]);
    if (rd.length) list.push([rd.some(l => alertsMe(o, l)) ? -0.5 : 0, Math.min(...rd.map(l => l.readyAt)), h`<div class="todo ready" data-k="r${k}"><button class="tname" data-do="open:${goTo(o)}" aria-label="Open ${name}">${name}</button><p><span class="oid num">${ids(rd)}</span> ${rd.map(l => `${l.qty} ${l.name}`).slice(0, 2).join(', ')}${rd.length > 2 ? ` and ${rd.length - 2} more` : ''}<small>${whose(rd)}Ready ${ago(Math.min(...rd.map(l => l.readyAt)))}</small></p><button class="btn ready" data-do="serve:${o.id}">${o.type === 'dine' ? 'Served' : 'Handed over'}</button></div>`]);
    if (o.ask && open(o)) list.push([1, o.at, h`<div class="todo bill" data-k="b${k}"><button class="tname" data-do="open:${goTo(o)}" aria-label="Open ${name}">${name}</button><p>Wants the bill<small class="num">${whose(E.unbilled(o))}${rs(total(E.unbilled(o)))}</small></p>${sells() ? h`<button class="btn bill" data-do="pay:${o.id}">Bill</button>` : ''}</div>`]);
    if (late(o)) list.push([2, o.at, h`<div class="todo late" data-k="l${k}"><button class="tname" data-do="open:${goTo(o)}" aria-label="Open ${name}">${name}</button><p>Food is late<small>${whose(o.lines.filter(l => l.st === 'new'))}Waiting ${ago(Math.min(...o.lines.filter(l => l.st === 'new').map(l => l.at)))}</small></p></div>`]);
  }
  list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return list;
}
const Todos = list => h`${drawer() && !V.shift && sells() ? h`<div class="todo"><p>The cash drawer is closed<small>Open it before taking payment</small></p><button class="btn pri" data-do="go:drawer">Open</button></div>` : ''}${list.length ? list.map(x => x[2]) : Empty('check', 'All caught up', 'Ready orders and requests appear here.')}`;
function Next() { const list = nextList(); return h`<aside class="next"><div class="section-heading"><h2><span class="sic">${ic('bell')}</span>Do next</h2><span class="section-count num">${list.length}</span></div><div class="todos">${Todos(list)}</div></aside>`; }

/* Food ready: a big card at the top of the screen, with Served right on it. After 10 seconds (held while a finger or the mouse
   is on it) it flies into the Do next button in the top bar, where it stays until the food is served. */
const POP_MS = 10000; let pop = null, bellPing = 0;
function popReady(ids) {
  pop = { k: E.uid(), ids: [...new Set([...(pop && !pop.leaving ? pop.ids : []), ...ids])], end: Date.now() + POP_MS, hold: 0 };
  try { if (navigator.vibrate) navigator.vibrate([180, 90, 180]); } catch { /* not on this device */ }
}
function popAway() {
  if (!pop || pop.leaving) return; const k = pop.k, el = $('.rpop'), bell = $('.nbell'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (el && bell && !still) { const a = el.getBoundingClientRect(), b = bell.getBoundingClientRect(); pop.tx = Math.round(b.left + b.width / 2 - (a.left + a.width / 2)); pop.ty = Math.round(b.top + b.height / 2 - (a.top + a.height / 2)); el.style.setProperty('--tx', pop.tx + 'px'); el.style.setProperty('--ty', pop.ty + 'px'); el.classList.add('away'); }
  pop.leaving = true;
  setTimeout(() => { if (pop && pop.k === k) { pop = null; bellPing = Date.now(); draw(); } }, el && bell && !still ? 460 : 0);
}
function ReadyPop() {
  if (!pop || !V) return '';
  const os = pop.ids.map(id => V.orders[id]).filter(o => o && o.lines.some(l => l.st === 'ready'));
  if (!os.length) { pop = null; return ''; }
  const show = os.slice(0, 3), more = os.length - show.length, left = pop.hold || Math.max(0, pop.end - Date.now());
  return h`<section class="rpop ${pop.hold ? 'hold' : ''} ${pop.leaving ? 'away' : ''}" data-k="${pop.k}" role="alert" aria-label="Food ready" style="--tx:${pop.tx || 0}px;--ty:${pop.ty || 0}px">
    <header><i class="rp-ic">${ic('check')}</i><div><b>Food ready</b><small>${os.length === 1 ? 'Take it to the guest' : `${os.length} orders to take out`}</small></div><button class="btn icon rp-x" data-do="popaway" aria-label="Close. It stays in Do next">${ic('x')}</button></header>
    ${show.map(o => { const rd = o.lines.filter(l => l.st === 'ready'), dishes = rd.map(l => `${l.qty} ${l.name}`); return h`<div class="rp-row" data-k="p${o.id}"><span class="rp-name">${E.label(V, o)}</span><p><b>${dishes.slice(0, 3).join(', ')}${dishes.length > 3 ? ` and ${dishes.length - 3} more` : ''}</b><small><span class="num">Order ${ids(rd)}</span>${rd.some(mineLine) ? ' · your order' : rd.every(fromCounter) ? ` · counter order, ${rd[0].by}` : ` · ${o.by}`} · ${(r => mins(r) < 1 ? 'ready just now' : `ready ${ago(r)} ago`)(Math.min(...rd.map(l => l.readyAt || o.at)))}</small></p><button class="btn ready" data-do="popserve:${o.id}">${o.type === 'dine' ? 'Served' : 'Handed over'}</button></div>`; })}
    ${more ? h`<p class="rp-more">And ${more} more in Do next</p>` : ''}
    <footer><span class="rp-bar" aria-hidden="true"><i style="transform:scaleX(${(left / POP_MS).toFixed(3)})"></i></span><span class="rp-note">Moves to Do next</span><button class="btn" data-do="popaway">Later</button></footer></section>`;
}
setInterval(() => { if (!pop || pop.leaving) return; if (!pop.hold && Date.now() >= pop.end) { popAway(); return; } const b = $('.rpop .rp-bar i'); if (b) b.style.transform = `scaleX(${((pop.hold || Math.max(0, pop.end - Date.now())) / POP_MS).toFixed(3)})`; }, 250);
// Held while a finger or the mouse is on the card, so nobody loses it mid-read
document.addEventListener('pointerover', e => { if (pop && !pop.hold && !pop.leaving && e.target.closest && e.target.closest('.rpop')) { pop.hold = Math.max(1, pop.end - Date.now()); const el = $('.rpop'); if (el) el.classList.add('hold'); } });
document.addEventListener('pointerout', e => { if (!pop || !pop.hold || !e.target.closest || !e.target.closest('.rpop') || (e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.rpop'))) return; pop.end = Date.now() + Math.max(pop.hold, 3000); pop.hold = 0; const el = $('.rpop'); if (el) el.classList.remove('hold'); });

/* ---------- order ---------- */
const lastOut = l => l.sort((a, b) => !!a.out - !!b.out);                       // sold out: faded, at the end of its row
function find(q) { return lastOut(match(q)); }
function match(q) { q = q.trim().toLowerCase(); if (!q) return items().filter(i => i.cat === U.cat); const c = q.split('*')[0]; return items().filter(i => i.code.startsWith(c) || i.name.toLowerCase().includes(c) || i.name.toLowerCase().split(/\s+/).map(w => w[0]).join('') === c || (i.alt || '').toLowerCase().includes(c)); }
function Order() {
  const o = cur(), d = drafted(), sent = o ? E.unbilled(o).slice().reverse() : [], paid = o ? o.lines.filter(l => l.billed) : [], n = sum(d, l => l.qty), count = {}; draft().forEach(x => { count[x.item] = (count[x.item] || 0) + x.qty; });
  const g = U.guests[U.key] || (o ? o.guests : defGuests()), dine = !!tableId(), seatsHere = dine && V.tables[tableId()] ? V.tables[tableId()].seats : 0, per = {}; items().forEach(i => { per[i.cat] = (per[i.cat] || 0) + 1; });
  const act = n ? h`<button class="btn pri big wide" data-do="send">Send ${n} to kitchen</button>` : '';
  const second = sells() ? (n && !dine && !o ? h`<button class="btn bill wide" data-do="send:pay">Send and take payment</button>` : !n && o && open(o) ? h`<button class="btn bill big wide" data-do="pay:${o.id}">Bill ${rs(total(E.unbilled(o)))}</button>` : '') : !n && o && open(o) ? h`<button class="btn ${o.ask ? '' : 'bill'} big wide" data-do="askbill">${o.ask ? 'Bill asked. Tap to undo' : 'Ask counter for the bill'}</button>` : '';
  const row = l => h`<button class="ln ${l.st}" data-k="${l.id}" data-do="sent:${l.id}"><span class="nm">${l.qty} × ${l.name}${l.opts.length ? h`<small>${l.opts.join(', ')}</small>` : ''}${l.note ? h`<small class="nt">${l.note}</small>` : ''}${l.st === 'served' && l.servedBy ? h`<small class="sby">Served by ${l.servedById === V.me.id ? 'you' : l.servedBy}</small>` : ''}</span><span class="st ${l.st === 'new' && !l.acc ? 'sent' : l.st}">${{ new: l.acc ? 'Cooking' : 'Sent', ready: 'Ready', served: 'Served' }[l.st]}</span></button>`;
  const list = find(U.q);
  return h`<div class="order"><div class="ohead"><button class="btn backb" data-do="go:floor" aria-label="Back to tables">${ic('back')}<span>Tables</span></button><h1>${title()}</h1>${dine ? h`<span class="step gstep ${seatsHere && g > seatsHere ? 'over' : ''}" role="group" aria-label="Guests" title="${seatsHere ? `Guests. ${V.tables[tableId()].name} has ${seatsHere} seats` : 'Guests'}"><button data-do="guest:-1" aria-label="Fewer guests" ${g <= 1 && raw('disabled')}>${ic('minus')}</button><span class="gval">${ic('people')}<b class="num" aria-live="polite" aria-label="${g} guests">${g}</b>${seatsHere ? h`<small class="num">/${seatsHere}</small>` : ''}</span><button data-do="guest:1" aria-label="More guests">${ic('plus')}</button></span>${o && open(o) && !draft().length && E.ordersAt(V, o.table).length < E.PARTS.length ? h`<button class="btn newg" data-do="open:t:${o.table}:+" title="Seat another group at this table with its own order and bill">${ic('split')}<span>New group</span></button>` : ''}` : !o ? h`<button class="btn ${U.key === 'n:deliver' ? 'on' : ''}" aria-pressed="${String(U.key === 'n:deliver')}" data-do="deliver">Delivery</button>` : ''}<div class="find">${ic('search')}<input id="q" autocomplete="off" enterkeyhint="done" placeholder="${sells() ? 'Find by name or code' : 'Find an item'}" aria-label="Find an item"></div>${can('item.stock') ? h`<button class="btn" data-do="stock">${ic('off')}Sold out</button>` : ''}</div>
  <div class="cats">${cats().map(c => h`<button data-k="${c.id}" class="${c.id === U.cat && !U.q ? 'on' : ''}" style="--c:${tint(c.id)}" data-do="cat:${c.id}">${catIc(c.id)}<span class="cn">${c.name}</span><small class="ct num">${per[c.id] || 0}<span class="ctw"> item${per[c.id] === 1 ? '' : 's'}</span></small></button>`)}</div>
  <div class="items">${U.q ? h`<div class="ihead"><b>Results for “${U.q}”</b><small class="num">${list.length} item${list.length === 1 ? '' : 's'}</small></div>` : V.cats[U.cat] ? h`<div class="ihead" style="--c:${tint(U.cat)}">${catIc(U.cat)}<b>${V.cats[U.cat].name}</b><small class="num">${list.length} item${list.length === 1 ? '' : 's'}</small></div>` : ''}${list.length ? list.map(i => h`<button class="tile ${i.out ? 'out' : ''} ${count[i.id] ? 'has' : ''} ${i.photo ? 'pic' : ''}" data-k="${i.id}" style="--c:${tint(i.cat)}" data-do="tap:${i.id}">${i.photo ? h`<img class="tph" src="${Host.photos(i)}" alt="" loading="lazy">` : ''}<b>${i.name}</b><span class="row">${veg(i.veg)}<span class="num">${i.out ? 'Sold out' : rs(i.price)}</span>${sells() && h`<span class="code num">${i.code}</span>`}</span>${count[i.id] ? h`<i class="q num">${count[i.id]}</i>` : ''}</button>`) : h`<p class="empty" style="grid-column:1/-1">No item matches “${U.q}”.</p>`}</div>
  <div id="peek">${n || (o && open(o)) ? h`<button class="btn" data-do="side">View order${o && open(o) ? h` ${rs(total([...E.unbilled(o), ...d]))}` : ''}</button>${n ? h`<button class="btn pri" data-do="send">Send ${n} to kitchen</button>` : ''}` : h`<span class="dim" style="padding:12px">Tap items to start the order.</span>`}</div>
  <div class="side ${U.side ? 'open' : ''}"><header><h2 class="grow"><span class="sic">${ic('receipt')}</span>Order</h2>${o && dine && open(o) ? h`<button class="btn" data-do="move">${ic('move')}Move</button>` : ''}${!dine ? h`<button class="btn" data-do="nameit">${(o && o.name) || U.names[U.key] || 'Add name'}</button>` : ''}${U.side ? h`<button class="btn icon" data-do="side" aria-label="Close">${ic('x')}</button>` : ''}</header>
  <div class="lines">${d.length ? h`<h3 class="lh draft">${ic('note')}Not sent yet</h3>${draft().map((x, i) => { const l = lineOf(x); return l && h`<div class="ln" data-k="d${i}"><button data-do="edit:${i}" class="nm" style="text-align:left;min-height:44px">${l.name}${l.opts.length ? h`<small>${l.opts.join(', ')}</small>` : ''}${l.note ? h`<small class="nt">${l.note}</small>` : h`<small>${rs(l.price * l.qty)}, tap to change</small>`}</button><span class="step"><button data-do="qty:${i}:-1" aria-label="One less ${l.name}">${ic('minus')}</button><b class="num">${l.qty}</b><button data-do="qty:${i}:1" aria-label="One more ${l.name}">${ic('plus')}</button></span></div>`; })}` : ''}
  ${sent.length ? h`<h3 class="lh sent">${ic('flame')}In the kitchen or served</h3>${[...new Set(sent.map(l => l.kot))].map(k => { const ls = sent.filter(l => l.kot === k); return h`<div class="oidh" data-k="k${k}"><b class="num">Order #${k}</b><span>${time(ls[0].at)} · ${ls[0].by}</span></div>${ls.map(row)}`; })}` : ''}${paid.length ? h`<h3 class="lh paid">${ic('receipt')}Already paid</h3>${paid.map(row)}` : ''}${!d.length && !sent.length && !paid.length ? h`<p class="empty">Tap items on the left to add them. They go to the kitchen when you send.</p>` : ''}</div>
  <div class="foot"><div class="row"><span>Total${V.settings.gst ? h` <span class="dim">with GST</span>` : ''}</span><span class="tot num">${rs(total([...(o ? E.unbilled(o) : []), ...d]))}</span></div>${act}${second}</div></div></div>`;
}
async function send(pay) {
  const lines = draft().filter(x => V.items[x.item]).map(({ item, qty, opts, note }) => ({ item, qty, opts, note })), tid = tableId(), dine = !!tid, o = cur(), key = U.key, newg = kp().p === '+'; if (!lines.length) return;
  const a = { type: dine ? 'dine' : o ? o.type : key.slice(2), lines }; if (dine) { a.table = tid; a.part = o ? o.part || '' : newg ? 'new' : ''; a.guests = U.guests[key] || (o ? o.guests : defGuests()); } else { if (o) a.order = o.id; if (U.names[key]) a.name = U.names[key]; }
  await run('order.send', a, r => {
    delete U.drafts[key]; delete U.guests[key]; delete U.names[key]; keep(); U.side = false; toast(`Order #${r.kot} for ${r.where || (dine ? V.tables[a.table].name : `Token ${r.token || o.token}`)} sent to the kitchen`, 'sent');
    const go = tries => { const x = V.orders[r.order]; if (!x && tries) return setTimeout(() => go(tries - 1), 60); if (x && V.settings.printKot && sells()) print(kotPaper(x, r.kot)); if (pay && x) { U.key = 'o:' + r.order; startPay(r.order); draw(); } }; go(40);
    if (!pay) { U.key = null; U.screen = 'floor'; }
  });
}

/* ---------- payment ---------- */
const drawer = () => !!V.settings.drawer;   // the cash drawer is optional, off unless the owner switches it on
function startPay(id) { if (drawer() && !V.shift) { U.screen = 'drawer'; return toast('Open the cash drawer first, then take the payment.', true); } U.pay = { order: id, picks: null, disc: null, why: '', phone: '', name: '', cust: undefined, points: 0, parts: [], pad: false, m: V.settings.upi ? 'upi' : 'cash', amt: '', share: 0 }; U.screen = 'pay'; U.side = false; }
function payMath() {
  const p = U.pay, o = V.orders[p.order]; if (!o) return null; const un = E.unbilled(o); if (!un.length) return null;
  const lines = p.picks ? un.filter(l => p.picks[l.id]).map(l => ({ ...l, qty: Math.min(l.qty, p.picks[l.id]) })) : un, t = E.price(lines, V.settings, { ...(p.disc || {}), points: p.points }), got = sum(p.parts, x => x.amt);
  return { o, un, lines, t, got, left: t.total - got };
}
function Pay() {
  const p = U.pay, x = payMath(); if (!x) { U.pay = null; U.screen = 'floor'; return Floor(); }
  const { o, un, t, left } = x, ask = p.share && p.share < left ? p.share : left, cash = p.amt === '' ? ask : Number(p.amt) * 100, s = V.settings, c = p.cust, locked = p.parts.length > 0;
  const quick = [...new Set([ask, ...[1e4, 5e4].map(n => Math.ceil(ask / n) * n), 50000 * (Math.floor(ask / 50000) + 2)])].filter(n => n >= ask).slice(0, 4), maxPts = c && s.points ? Math.min(c.points, Math.floor((t.sub - t.disc) / s.pointValue)) : 0;
  return h`<div class="pay"><div class="pay-top"><button class="btn backb" data-do="back" aria-label="Back to the order">${ic('back')}<span>Order</span></button><h1 class="grow">${E.label(V, o)}</h1></div><div class="l"><div class="row"><button class="btn backb" data-do="back" aria-label="Back to the order">${ic('back')}<span>Order</span></button><h1 class="grow">${E.label(V, o)}</h1><button class="btn" data-do="est">${ic('print')}Print bill</button></div>
  <div>${p.picks ? h`<h3>Choose what this guest pays for</h3>${un.map(l => h`<div class="ln" data-k="${l.id}"><span class="nm">${l.name}<small>${l.qty} on the table, ${rs(l.price)} each</small></span><span class="step"><button data-do="pk:${l.id}:-1" aria-label="One less">${ic('minus')}</button><b class="num">${p.picks[l.id] || 0}</b><button data-do="pk:${l.id}:1" aria-label="One more">${ic('plus')}</button></span></div>`)}` : E.rows(un).map(r => h`<div class="ln"><span class="nm">${r.qty} × ${r.name}${r.opts.length ? h`<small>${r.opts.join(', ')}</small>` : ''}</span><span class="num">${rs(r.price * r.qty)}</span></div>`)}</div>
  <div class="sums num"><div><span>Subtotal</span><span>${rs(t.sub)}</span></div>${t.disc ? h`<div><span>Discount</span><span>-${rs(t.disc)}</span></div>` : ''}${t.redeem ? h`<div><span>Points used</span><span>-${rs(t.redeem)}</span></div>` : ''}${s.gst ? h`<div class="dim"><span>CGST ${s.gst / 2}%${s.gstIncluded ? ' (included)' : ''}</span><span>${rs(t.cgst)}</span></div><div class="dim"><span>SGST ${s.gst / 2}%${s.gstIncluded ? ' (included)' : ''}</span><span>${rs(t.sgst)}</span></div>` : ''}${t.round ? h`<div class="dim"><span>Round off</span><span>${rs(t.round)}</span></div>` : ''}<div class="t"><span>Total</span><span>${rs(t.total)}</span></div></div>
  <div class="two"><button class="btn ${p.disc ? 'on' : ''}" data-do="disc" ${locked && raw('disabled')}>${p.disc ? 'Change discount' : 'Discount'}</button><button class="btn ${p.picks || p.share ? 'on' : ''}" data-do="split">Split bill</button></div>
  <div><div class="cust2"><label class="f">Customer mobile<input id="phone" type="tel" inputmode="numeric" autocomplete="off" placeholder="10-digit number" ${locked && raw('disabled')}></label><label class="f">Customer name<input id="cname" maxlength="40" autocomplete="off" autocapitalize="words" placeholder="Optional" ${locked && raw('disabled')}></label></div>${badMob(p.phone) ? h`<p class="bad hint">Mobile numbers start with 6, 7, 8 or 9.</p>` : h`<p class="dim hint">Saved with the bill.</p>`}${badMob(p.phone) ? '' : c ? h`<div class="row" style="margin-top:9px"><p class="grow"><b>${c.name || 'Regular guest'}</b><br><span class="dim">${s.points ? `${c.points} points, visit ${c.recent + 1} in ${s.visitDays} days` : `Visit ${c.visits + 1}, ${rs(c.spent)} spent so far`}</span></p>${maxPts || p.points ? h`<button class="btn ${p.points ? 'on' : ''}" data-do="pts:${maxPts}" ${locked && raw('disabled')}>${p.points ? 'Keep points' : `Use ${maxPts} points`}</button>` : ''}</div>` : c === null ? h`<p class="dim" style="margin-top:9px">New customer. They are saved with this bill.</p>` : ''}</div></div>
  <div class="r"><div class="due"><div><span>${p.parts.length ? 'Still to pay' : 'To pay'}</span><br><b class="num">${rs(left)}</b></div>${ask < left ? h`<span>This guest<br><b class="num sm">${rs(ask)}</b></span>` : ''}</div>
  ${p.parts.map((y, i) => h`<div class="change"><span>${rs(y.amt)} by ${WAY[y.m]}</span><button class="btn" data-do="unpart:${i}">Remove</button></div>`)}
  <div class="seg">${[['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']].map(([k, n]) => h`<button class="btn big ${p.m === k ? 'on' : ''}" data-do="way:${k}">${n}</button>`)}</div>
  ${left <= 0 && t.total <= 0 ? h`<p>${x.lines.length ? 'Nothing to collect on this bill.' : 'Choose items on the left.'}</p>` : p.m === 'cash' ? h`<div class="quick">${quick.map((q, i) => h`<button class="btn num ${cash === q ? 'on' : ''}" data-do="amt:${q}">${i ? rs(q) : 'Exact'}</button>`)}</div><div class="change"><span>Cash given <b class="num">${rs(cash)}</b></span><span>${cash < ask ? 'Short by' : 'Return'} <b class="num">${rs(Math.abs(cash - ask))}</b></span></div>${p.pad ? pad('cash') : h`<button class="btn" data-do="pad">Another amount</button>`}<button class="btn ready big" data-do="take" ${!(cash > 0) && raw('disabled')}>${cash >= ask ? `Take ${rs(ask)} cash` : `Take ${rs(cash)} now, rest another way`}</button>`
    : p.m === 'upi' ? (s.upi ? h`<div class="qrbox">${raw(QR.svg(QR.upi(s, ask, E.label(V, o))))}<div><h2>Scan to pay ${rs(ask)}</h2><p class="dim">Check the payment arrived before you confirm.</p>${Host.demo ? h`<p class="dim">This demo code does not belong to a real UPI account.</p>` : ''}</div></div>` : h`<div class="change"><p>Add your UPI ID in Owner, Settings to show a QR code with the amount filled in. You can still record a UPI payment.</p></div>`)
    : h`<div class="change"><p>Charge ${rs(ask)} on the card machine, then confirm here.</p></div>`}
  ${p.m !== 'cash' && left > 0 ? h`<button class="btn ready big" data-do="take">${rs(ask)} received by ${WAY[p.m]}</button>` : ''}${left <= 0 && t.total <= 0 && x.lines.length ? h`<button class="btn ready big" data-do="take">Close the bill</button>` : ''}</div></div>`;
}
function take() {
  const p = U.pay, x = payMath(); if (!x || !x.lines.length) return; const ask = p.share && p.share < x.left ? p.share : x.left, cash = p.amt === '' ? ask : Number(p.amt) * 100, amt = p.m === 'cash' ? Math.min(ask, cash) : ask;
  if (p.phone && p.phone.length !== 10) return toast('The mobile number needs 10 digits. Clear it or finish it.', true);
  const parts = amt > 0 ? [...p.parts, { m: p.m, amt, given: p.m === 'cash' ? cash : amt }] : p.parts;
  if (sum(parts, y => y.amt) < x.t.total) { p.parts = parts; p.amt = ''; return; }
  const change = p.m === 'cash' ? Math.max(0, cash - ask) : 0, order = p.order;
  run('bill.pay', { order, picks: p.picks ? Object.fromEntries(Object.entries(p.picks).filter(e => e[1])) : undefined, discount: p.disc ? { ...p.disc, why: p.why } : undefined, points: p.points || undefined, phone: p.phone || undefined, name: tidyName(p.name) || undefined, payments: parts.map(({ m, amt }) => ({ m, amt })), tendered: p.m === 'cash' ? cash : 0 }, r => { U.done = { bill: r.bill, change, order }; U.pay = null; U.screen = 'done'; beep([660, 990]); });
}
function Done() {
  const { bill: b, change, order } = U.done, more = V.orders[order] && open(V.orders[order]);
  return h`<div class="done"><div class="good"><h1>${change ? 'Return' : 'Paid'}</h1><b class="num">${rs(change || b.total)}</b><p>Bill ${b.no} for ${b.where}, ${rs(b.total)}.${b.points.bonus ? ` ${b.custName || 'This guest'} earned ${b.points.bonus} bonus points for regular visits.` : ''}</p><div class="opts"><button class="btn big" style="color:var(--ink)" data-do="pbill">${ic('print')}Print bill</button></div><button class="btn pri big" data-do="${more ? `pay:${order}` : 'go:floor'}">${more ? 'Bill the next guest' : 'Back to tables'}</button></div><div>${SendBox(b)}${paper(b)}</div></div>`;
}

/* ---------- kitchen ---------- */
function Kitchen() {
  const st = [...new Set(cats().map(c => c.stn))], station = st.includes(U.station) ? U.station : '', T = E.tickets(V, station), make = new Map(), lm = V.settings.lateMin;
  T.cooking.forEach(t => t.lines.forEach(l => { if (l.st === 'new') { const x = make.get(l.name) || [0, new Set()]; x[0] += l.qty; x[1].add(t.key); make.set(l.name, x); } }));
  const batch = [...make].filter(x => x[1][1].size > 1).sort((a, b) => b[1][0] - a[1][0]);
  const nlate = T.cooking.filter(t => mins(t.at) >= lm).length;
  return h`<div class="kit"><div class="bar">${['', ...st].map(s => h`<button class="btn ${s === station ? 'on' : ''}" data-do="station:${s}">${s || 'All'}</button>`)}<span class="grow"></span>${nlate ? h`<span class="big num">${nlate} late</span>` : ''}<button class="btn icon aa" data-do="zoom" aria-label="Screen size">Aa</button><button class="btn icon" data-do="sound" aria-label="${U.sound ? 'Turn sound off' : 'Turn sound on'}">${ic(U.sound ? 'sound' : 'mute')}</button>${V.me.role === 'kitchen' ? h`<button class="btn icon" data-do="lock" aria-label="Sign out ${V.me.name}" title="Sign out">${ic('out')}</button>` : ''}</div>
  ${batch.length ? h`<div class="make"><span>Cook together</span>${batch.map(([n, [q]]) => h`<span><b class="num">${q}</b> ${n}</span>`)}</div>` : ''}<div class="pass">${T.cooking.length ? h`<div class="rail">${T.cooking.map((t, i) => {
    const m = mins(t.at), dead = t.lines.every(l => l.st === 'void'), fresh = t.fresh && !dead;
    return h`<article class="tk ${fresh ? 'fresh' : ''} ${dead || m >= lm ? 'late' : m >= lm / 2 ? 'mid' : ''}" data-k="${t.key}"><header><strong>${t.title}</strong><time class="num">${m} min</time></header><div class="by"><span>${t.type === 'dine' ? t.by : `${t.type === 'take' ? 'Takeaway' : 'Delivery'}${t.name ? `, ${t.name}` : ''}`}</span><span class="oid num">Order #${t.kot}</span></div>${t.lines.filter(l => l.st !== 'served' && !(l.st === 'void' && l.ack)).map(l => h`<button class="li ${l.st === 'ready' ? 'ok' : l.st}" data-do="${l.st === 'ready' ? 'unmade' : 'made'}:${t.order}:${l.id}" ${(l.st === 'void' || fresh) && raw('disabled')}><b class="num">${l.qty}</b><span>${l.name}${l.alt ? h`<small>${l.alt}</small>` : ''}${l.opts.length ? h`<small>${l.opts.join(', ')}</small>` : ''}${l.note ? h`<div class="nt">${l.note}</div>` : ''}${l.st === 'void' ? h`<small>Cancelled</small>` : ''}</span>${l.st === 'ready' ? ic('check') : ''}</button>`)}<div class="acts">${dead ? '' : h`<button class="rej" data-do="reject:${t.key}">Reject</button>`}<button class="go ${dead ? 'ack' : fresh ? 'acc' : ''}" data-do="${fresh ? 'accept' : 'ready'}:${t.key}">${dead ? 'OK, stop making this' : h`${fresh ? 'Accept' : h`${ic('check')}Ready`}${i < 9 ? h` <kbd class="key">${i + 1}</kbd>` : ''}`}</button></div></article>`; })}</div>` : h`<div class="calm"><h1>All caught up</h1><p>New orders appear here with a sound.</p></div>`}</div>
  ${T.ready.length ? h`<div class="shelf"><span>Waiting to be picked up</span>${T.ready.map(t => h`<button data-k="${t.key}" data-do="recall:${t.key}" aria-label="Bring back ${t.title}">${ic('undo')}${t.title}<small>${ago(Math.max(...t.lines.map(l => l.readyAt || 0)))}</small></button>`)}</div>` : ''}</div>`;
}
const ticket = key => { const [o] = key.split(':'), T = E.tickets(V, [...new Set(cats().map(c => c.stn))].includes(U.station) ? U.station : ''); return [...T.cooking, ...T.ready].find(t => t.key === key && t.order === o); };
function bump(key) { const t = ticket(key); if (!t) return; const ids = t.lines.filter(l => l.st === 'new' || (l.st === 'void' && !l.ack)).map(l => l.id), back = t.lines.filter(l => l.st === 'new').map(l => l.id); if (!ids.length) return; run('line.ready', { order: t.order, lines: ids }, () => { if (back.length) toast(`${t.title} is ready`, 'ready', ['Undo', () => run('line.back', { order: t.order, lines: back })]); }); }
const REJECT = ['Sold out', 'Kitchen is too busy', 'Cannot make it this way', 'Equipment problem'];
function Mine() {
  const x = U.data.mine, list = orders().filter(o => o.lines.some(l => l.byId === V.me.id && E.live(l))).sort((a, b) => a.at - b.at);
  return h`<div class="page"><div class="wrap" style="max-width:820px"><h1>My orders today</h1>${x ? h`<div class="kpis num"><div>Orders taken<b>${x.orders}</b></div><div>Orders served<b>${x.trips || 0}</b></div><div>Items<b>${x.items}</b></div><div>Sales<b>${rs(x.amt)}</b></div></div>${x.helped ? h`<p class="dim">You served ${x.helped} dish${x.helped === 1 ? '' : 'es'} for other people’s orders today.</p>` : ''}` : ''}<h2>Open now</h2>${list.length ? list.map(o => { const ls = o.lines.filter(l => l.byId === V.me.id && E.live(l)), step = l => l.st === 'new' ? (l.acc ? 1 : 0) : l.st === 'ready' ? 2 : 3, at = Math.min(...ls.map(step)); return h`<button class="box trk" data-k="${o.id}" data-do="open:o:${o.id}"><div class="row"><h2 class="grow">${E.label(V, o)}</h2><span class="dim">${ago(o.at)}</span></div><p><span class="oid num">Order ${ids(ls)}</span> ${ls.map(l => `${l.qty} ${l.name}`).join(', ')}</p><div class="steps" role="img" aria-label="${['Sent', 'Cooking', 'Ready', 'Served'][at]}">${['Sent', 'Cooking', 'Ready', 'Served'].map((n, i) => h`<span class="${i <= at ? 'on' : ''}">${n}</span>`)}</div></button>`; }) : h`<p class="dim">You have no open orders.</p>`}</div></div>`;
}
function Board() { const o = orders().filter(x => x.type === 'take'), rd = o.filter(x => x.lines.some(l => l.st === 'ready') && !x.lines.some(l => l.st === 'new')), pr = o.filter(x => x.lines.some(l => l.st === 'new')); return h`<div class="board"><div><h1>Preparing</h1><div class="n num">${pr.map(x => h`<span>${x.token}</span>`)}</div></div><div class="rd"><h1>Please collect</h1><div class="n num">${rd.map(x => h`<span>${x.token}</span>`)}</div></div></div>`; }

/* ---------- bills and drawer ---------- */
function Bills() { const b = U.data.bills; return h`<div class="page"><div class="wrap">${Head('Bills', 'Tap a bill to print it again.', h`<button class="btn" data-do="go:board">Token screen</button>`)}${!b ? h`<p class="dim">Loading bills…</p>` : b.length ? h`<div class="list">${b.map(BillRow)}</div>` : h`<p class="empty">No bills yet today.</p>`}</div></div>`; }
const COINS = [500, 200, 100, 50, 20, 10, 1];
function Drawer() {
  const s = V.shift, c = U.count || {}, tot = sum(COINS, n => n * (Number(c[n]) || 0));
  const counter = !U.notes ? h`<label class="f">Cash in the drawer, in rupees<input data-coin="1" id="coin1" inputmode="numeric" maxlength="7" placeholder="0" autocomplete="off"></label><button class="btn" data-do="notes">Count by notes instead</button>` : h`<div class="grid2">${COINS.map(n => h`<label class="f">${n === 1 ? 'Coins, in rupees' : `₹${n} notes`}<input data-coin="${n}" id="coin${n}" inputmode="numeric" maxlength="6" placeholder="0" autocomplete="off"></label>`)}</div><div class="change"><span>Counted</span><b class="num">${rs(tot * 100)}</b></div>`;
  if (U.closed) { const x = U.closed; return h`<div class="page"><div class="wrap" style="max-width:640px"><h1>Drawer closed</h1><div class="box sums num"><div><span>Opening cash</span><span>${rs(x.float)}</span></div><div><span>Cash sales</span><span>${rs(x.sales.cash)}</span></div><div><span>Cash in and out</span><span>${rs(x.moved)}</span></div><div class="t"><span>Should be there</span><span>${rs(x.expected)}</span></div><div><span>You counted</span><span>${rs(x.counted)}</span></div><div class="t"><span>${x.diff === 0 ? 'Matches exactly' : x.diff < 0 ? 'Short by' : 'Extra'}</span><span>${rs(Math.abs(x.diff))}</span></div><div class="dim"><span>UPI</span><span>${rs(x.sales.upi)}</span></div><div class="dim"><span>Card</span><span>${rs(x.sales.card)}</span></div><div class="dim"><span>Bills</span><span>${x.bills}</span></div></div><button class="btn pri big" data-do="closedok">Done</button></div></div>`; }
  return h`<div class="page"><div class="wrap" style="max-width:640px"><h1>Cash drawer</h1>${s ? h`<p>Opened by ${s.by} at ${time(s.at)}.</p><div class="two"><button class="btn big" data-do="cashmove:in">Add cash</button><button class="btn big" data-do="cashmove:out">Take cash out</button></div><div class="box"><h2>Close the drawer</h2><p class="dim">Count the cash, then enter it.</p>${counter}<button class="btn pri big" data-do="closeday">Close drawer</button></div>` : h`<div class="box"><h2>Open the drawer</h2><p class="dim">Count the cash you are starting with.</p>${counter}<button class="btn pri big" data-do="openday">Open drawer with ${rs(tot * 100)}</button></div>`}</div></div>`;
}

/* ---------- manage: one place for the owner and the manager ---------- */
const startDay = (k = 0) => { const d = new Date(now()); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - k); return +d; };
const span = (i = U.range) => [[startDay(), now() + 1], [startDay(1), startDay()], [startDay(6), now() + 1], [startDay(29), now() + 1]][i];
const back = (t, n) => { const d = new Date(t); d.setDate(d.getDate() - n); return +d; };
const owns = () => !!V && V.me.role === 'owner';
const histSpan = () => { const x = U.hist; if (x.range === 4 && x.day) { const d = +new Date(x.day + 'T00:00'); return [d, back(d, -1)]; } return span(Math.min(x.range, 3)); };
const loadReport = (q, name) => readLatest(name, q, r => { U.data[name] = r.report; if (name === 'report') U.data.before = r.before; });
const loadHist = () => { const [from, to] = histSpan(); load('hist', { q: 'bills', from, to }, 'bills'); };
function loadLog(more) {
  const a = U.data.audit; return readLatest('audit', { q: 'audit', kind: U.logk, find: U.logq, before: more && a && a.length ? a[a.length - 1].n : undefined }, r => { U.data.audit = more && a ? [...a, ...r.audit] : r.audit; U.data.auditMore = r.more; });
}
function refresh() {
  if (U.screen === 'mine') load('mine', { q: 'mine' });
  if (U.screen === 'bills') load('bills', { q: 'bills' });
  if (U.screen !== 'owner') return;
  if (U.tab === 'dash' || U.tab === 'staff') { const [from, to] = span(0); loadReport({ q: 'report', from, to }, 'todayRep'); }
  if (U.tab === 'dash') load('bills', { q: 'bills' });
  if (U.tab === 'orders') loadHist();
  if (U.tab === 'guests') { U.cv = V.custVer; load('custs', { q: 'customers' }, 'customers'); }
  if (U.tab === 'analytics') { const x = ranges(); loadReport({ q: 'report', from: x.from, to: x.to }, 'report'); loadReport({ q: 'report', from: x.pfrom, to: x.pto }, 'prev'); load('shifts', { q: 'shifts' }); }
  if (U.tab === 'log') loadLog();
  if (U.tab === 'report') load('month', { q: 'month', ym: U.ym || thisMonth() });
}
const Bar = (n, v, max, show) => h`<div class="br"><div><span>${n}</span><span class="num">${show || rs(v)}</span></div><i style="width:${max ? Math.max(.5, v / max * 100) : 0}%"></i></div>`;
const Head = (title, sub, acts) => h`<div class="phead"><div class="grow"><h1>${title}</h1>${sub ? h`<p class="dim">${sub}</p>` : ''}</div>${acts || ''}</div>`;
const SECTIONS = () => (!boss() ? [['master', 'Master menu', 'cutlery'], ['menu', 'Sold out today', 'store']] : [['dash', 'Dashboard', 'grid'], ['orders', 'Orders', 'receipt'], ['guests', 'Customers', 'guest'], ['master', 'Master menu', 'cutlery'], ['menu', 'Menu', 'store'], ['tables', 'Tables', 'table'], ['staff', 'Staff', 'people'], ...(owns() ? [['access', 'Users & access', 'key'], ['analytics', 'Analytics', 'chart'], ['report', 'Monthly report', 'doc'], ['data', 'Backup & import', 'db']] : []), ['log', 'History', 'clock'], ...(owns() ? [['settings', 'Settings', 'gear']] : [])]).filter(([k]) => ({ master: can('item.save'), menu: can('item.stock'), tables: can('table.save') })[k] !== false);
function Owner() {
  const secs = SECTIONS(); if (!secs.some(s => s[0] === U.tab)) U.tab = secs[0][0];
  const warn = !Host.demo && owns() && ['dash', 'access'].includes(U.tab) && V.staff.some(s => s.sample), c = V.copy;
  const cwarn = owns() && U.tab === 'dash' && c && !c.demo && (c.error ? `The daily backup to Google Drive failed: ${c.error}` : c.dir && c.last && now() - c.last.at > 2 * 864e5 ? `The last backup copy to Google Drive was on ${date(c.last.at)}.` : !c.dir ? 'Backups are not copied off this computer yet.' : '');
  return h`<div class="admin"><nav class="side-nav" aria-label="Manage">${secs.map(([k, n, i]) => h`<button class="${U.tab === k ? 'on' : ''}" ${U.tab === k && raw('aria-current="page"')} data-do="tab:${k}">${ic(i)}<span>${n}</span></button>`)}</nav>
  <div class="page" data-k="p-${U.tab}"><div class="wrap">${warn ? h`<div class="note">${V.staff.filter(s => s.sample).map(s => s.name).join(', ')} still use the sample PINs from the guide. Change them before you open.${U.tab !== 'access' ? h` <button class="btn" data-do="tab:access">Change PINs</button>` : ''}</div>` : ''}${cwarn ? h`<div class="note">${cwarn} <button class="btn" data-do="tab:data">Backup settings</button></div>` : ''}${PAGES[U.tab]()}</div></div></div>`;
}

/* dashboard: today, at a glance */
const Stat = (n, v, cls, sub) => h`<div class="stat ${cls || ''}"><b class="num">${v}</b><span>${n}</span><small>${sub}</small></div>`;
const Metric = (label, value, sub, tone, icon) => h`<article class="metric ${tone}"><div class="metric-top"><span>${label}</span><span class="metric-icon">${ic(icon)}</span></div><b class="metric-value num">${value}</b><p>${sub}</p></article>`;
const Empty = (icon, title, sub) => h`<div class="empty-state"><span class="empty-icon">${ic(icon)}</span><b>${title}</b><p>${sub}</p></div>`;
function Dash() {
  const r = U.data.todayRep, os = orders(), run = os.filter(open), dine = run.filter(o => o.type === 'dine'), outs = items().filter(i => i.out), recent = (U.data.bills || []).slice(0, 6);
  const pending = sum(os, o => sum(o.lines.filter(l => l.st === 'new' && !l.acc), l => l.qty)), cooking = sum(os, o => sum(o.lines.filter(l => l.st === 'new' && l.acc), l => l.qty)), ready = os.filter(o => o.lines.some(l => l.st === 'ready')).length, asks = run.filter(o => o.ask).length, lateN = os.filter(late).length;
  const states = [['Awaiting acceptance', pending, 'sent', 'items sent to kitchen', 'bell'], ['Cooking', cooking, 'cook', 'items being prepared', 'cutlery'], ['Ready to serve', ready, 'ready', 'orders to carry', 'check'], ['Bill requested', asks, 'bill', 'orders awaiting payment', 'receipt'], ['Running late', lateN, 'late', `${V.settings.lateMin}+ minutes waiting`, 'clock']];
  const paid = r ? sum(vals(r.pay), n => n) : 0;
  return h`<div class="dashboard">
  ${Head('Dashboard', new Date(now()).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), h`<button class="btn pri" data-do="go:floor">${ic('table')}View tables</button>`)}
  <div class="overview">
    ${Metric('Sales today', r ? rs(r.total) : '…', r ? `${r.bills} paid bill${r.bills === 1 ? '' : 's'}${r.bills ? ` · ${rs(Math.round(r.total / r.bills / 100) * 100)} average` : ''}` : 'Loading today’s sales', 'sales', 'chart')}
    ${Metric('Not billed yet', rs(sum(run, o => total(E.unbilled(o)))), `${run.length} open order${run.length === 1 ? '' : 's'} · including GST`, 'unpaid', 'receipt')}
    ${Metric('Open tables', `${new Set(dine.map(o => o.table)).size} / ${vals(V.tables).length}`, `${sum(dine, o => o.guests)} guests on unpaid tables`, 'tables', 'people')}
  </div>
  <section class="panel service-panel"><header class="panel-head"><div><h2>Service at a glance</h2><p>What needs your team’s attention now.</p></div><span class="live-label ${linked ? '' : 'offline'}"><i></i>${linked ? 'Live service' : 'Offline'}</span></header>
    <div class="service-grid">${states.map(([n, v, cls, sub, icon]) => h`<div class="service-stat ${cls} ${v ? '' : 'quiet'}"><span class="service-icon">${ic(icon)}</span><b class="num">${v}</b><span>${n}</span><small>${sub}</small></div>`)}</div>
  </section>
  <div class="dashboard-columns"><section class="panel recent-panel"><header class="panel-head"><div><h2>Latest bills</h2><p>Your six most recent bills today.</p></div><button class="btn" data-do="tab:orders">All orders${ic('chevron')}</button></header>
    ${!U.data.bills ? h`<p class="loading-state" role="status">Loading bills…</p>` : recent.length ? h`<div class="list flat recent-bills">${recent.map(BillRow)}</div>` : Empty('receipt', 'No bills yet today', 'Completed bills will appear here.')}
  </section><div class="dashboard-side">
    <section class="panel"><header class="panel-head"><div><h2>Payments today</h2><p>Collected across all paid bills.</p></div><span class="panel-symbol">${ic('receipt')}</span></header>
    ${r ? h`<div class="payment-summary">${[['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']].map(([k, n]) => h`<div class="payment-line ${k}"><div><span><i class="payment-dot"></i>${n}</span><b class="num">${rs(r.pay[k])}</b></div><div class="payment-track" aria-hidden="true"><i style="width:${paid ? Math.max(0, Math.min(100, r.pay[k] / paid * 100)) : 0}%"></i></div></div>`)}</div>` : h`<p class="loading-state" role="status">Loading payments…</p>`}
    ${drawer() ? h`<div class="drawer-status"><div><b>Cash drawer ${V.shift ? 'open' : 'closed'}</b><p>${V.shift ? `Since ${time(V.shift.at)} · ${V.shift.by}` : 'Open the drawer to take payments.'}</p></div><button class="btn" data-do="go:drawer">${V.shift ? 'View' : 'Open'}</button></div>` : ''}
    </section>
    <section class="panel"><header class="panel-head"><div><h2>Menu availability</h2><p>${outs.length ? `${outs.length} item${outs.length === 1 ? '' : 's'} sold out today` : 'Ready for the next order.'}</p></div>${can('item.stock') ? h`<button class="btn" data-do="tab:menu">Menu${ic('chevron')}</button>` : ''}</header>
    ${outs.length ? h`<div class="stock-list">${outs.map(i => h`<div><span>${i.name}</span>${can('item.stock') ? h`<button class="btn" data-do="out:${i.id}" aria-label="Bring back ${i.name}">Bring back</button>` : h`<span class="tag no">Sold out</span>`}</div>`)}</div>` : h`<div class="availability-ok">${ic('check')}Everything is available</div>`}
    </section>
  </div></div>
  ${r && r.items.length ? h`<section class="panel"><header class="panel-head"><div><h2>Today’s best sellers</h2><p>Ranked by sales before discounts and GST.</p></div>${owns() ? h`<button class="btn" data-do="tab:analytics">Analytics${ic('chevron')}</button>` : ''}</header><div class="seller-grid">${r.items.slice(0, 4).map((i, n) => h`<div class="seller"><span class="seller-rank num">${n + 1}</span><div>${Bar(i.name, i.amt, r.items[0].amt)}<small>${i.qty} sold</small></div></div>`)}</div></section>` : ''}
  </div>`;
}

/* orders: every order is kept with its bill */
const PAYN = { cash: 'Cash', upi: 'UPI', card: 'Card' };
const when = t => E.dayKey(t) === E.dayKey(now()) ? time(t) : `${date(t)}, ${time(t)}`;
const BillRow = b => h`<button class="brow" data-k="${b.id}" data-do="bill:${b.id}"><span class="t num">${when(b.at)}</span><span class="grow"><b class="${b.cancelled ? 'no' : ''}">${b.where}</b> <span class="dim">Bill ${b.no}</span><small>${b.kots && b.kots.length ? `Order ${b.kots.map(k => '#' + k).join(', ')} · ` : ''}${sum(b.rows, r => r.qty)} items · ${b.waiter || b.by}${b.custName ? ` · ${b.custName}` : ''}${b.phone ? ` · ${mob(b.phone)}` : ''}</small></span><span class="pays">${b.cancelled ? h`<i class="tag no">Cancelled</i>` : [...new Set(b.payments.map(p => p.m))].map(m => h`<i class="tag ${m}">${PAYN[m]}</i>`)}</span><b class="num ${b.cancelled ? 'no' : ''}">${rs(b.total)}</b></button>`;
function Orders() {
  const x = U.hist, all = U.data.hist, f = x.q.trim().toLowerCase(), N = U.histN || 100, ranges = ['Today', 'Yesterday', 'Last 7 days', ...(owns() ? ['Last 30 days'] : [])];
  const list = (all || []).filter(b => (x.st === 'all' || (x.st === 'paid') === !b.cancelled) && (x.pay === 'all' || (!b.cancelled && b.payments.some(p => p.m === x.pay))) && (!f || (b.kots || []).some(k => '#' + k === f || String(k) === f) || [b.no, b.where, b.phone, b.custName, b.by, b.waiter].some(v => String(v || '').toLowerCase().includes(f)) || b.rows.some(r => r.name.toLowerCase().includes(f))));
  const good = list.filter(b => !b.cancelled), byPay = m => sum(good, b => sum(b.payments.filter(p => p.m === m), p => p.amt)), running = orders().filter(open).sort((a, b) => a.at - b.at);
  return h`${Head('Orders', 'Tap a bill to view, print or cancel it.', h`<button class="btn" data-do="go:board">Token screen</button>${owns() ? h`<button class="btn" data-do="csv">${ic('down')}CSV</button>` : ''}`)}
  ${running.length ? h`<div class="box"><h2>Running now <span class="dim num">${running.length}</span></h2><div class="list flat">${running.map(o => { const st = E.orderState(o); return h`<button class="brow" data-k="r${o.id}" data-do="open:o:${o.id}"><span class="t num">${time(o.at)}</span><span class="grow"><b>${E.label(V, o)}</b> <span class="st s-${st}">${SAY[st]}</span><small>Order ${ids(E.unbilled(o))} · ${sum(E.unbilled(o), l => l.qty)} items · ${o.by}${o.name ? ` · ${o.name}` : ''}</small></span><b class="num">${rs(total(E.unbilled(o)))}</b></button>`; })}</div></div>` : ''}
  <div class="filters"><div class="subs">${ranges.map((n, i) => h`<button class="btn ${x.range === i ? 'on' : ''}" data-do="hrange:${i}">${n}</button>`)}${owns() ? h`<input type="date" id="hday" class="dayin ${x.range === 4 ? 'on' : ''}" aria-label="Pick a day" max="${E.dayKey(now())}" value="${x.day}">` : ''}</div>
  <div class="find">${ic('search')}<input id="hq" value="${x.q}" placeholder="Order ID like #12, bill number, table, phone, name or dish" autocomplete="off" aria-label="Search orders"></div>
  <div class="subs">${[['all', 'All'], ['paid', 'Paid'], ['cancelled', 'Cancelled']].map(([k, n]) => h`<button class="btn ${x.st === k ? 'on' : ''}" data-do="hst:${k}">${n}</button>`)}<span class="sep"></span>${[['all', 'Any payment'], ['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']].map(([k, n]) => h`<button class="btn ${x.pay === k ? 'on' : ''}" data-do="hpay:${k}">${n}</button>`)}</div></div>
  ${!all ? h`<p class="dim">Loading orders…</p>` : h`<div class="kpis num small"><div>Bills<b>${good.length}</b>${list.length > good.length ? h`<span>${list.length - good.length} cancelled</span>` : ''}</div><div>Total<b>${rs(sum(good, b => b.total))}</b></div><div>Cash<b>${rs(byPay('cash'))}</b></div><div>UPI<b>${rs(byPay('upi'))}</b></div><div>Card<b>${rs(byPay('card'))}</b></div></div>
  ${list.length ? h`<div class="list">${list.slice(0, N).map(BillRow)}</div>${list.length > N ? h`<button class="btn wide" data-do="hmore">Show ${Math.min(100, list.length - N)} more of ${list.length - N}</button>` : ''}` : h`<p class="empty">No bills match.</p>`}`}`;
}

/* a drawn icon for each category, picked from its name so new categories get one too */
const FOOD = [[/coffee|espresso|latte|cappuc|brew/, 'cup'], [/soup|shorba/, 'soup'], [/tea|chai|cool|juice|shake|drink|beverage|mocktail|lassi|soda/, 'glass'], [/tandoor|kebab|kabab|grill|tikka|bbq|barbecue/, 'skewer'], [/rice|biryani|pulao|pulav/, 'pot'], [/bread|naan|roti|paratha|kulcha/, 'naan'], [/pizza|pasta|burger|sandwich/, 'pizza'], [/dessert|sweet|ice|cake|bake|kulfi|mithai/, 'scoop'], [/snack|starter|small|chaat|appet|bite|fries|samosa|pakora/, 'samosa'], [/main|curry|gravy|thali|meal|dal/, 'bowl']];
const catIc = c => { const n = ((V.cats[c] || {}).name || '').toLowerCase(), hit = FOOD.find(([re]) => re.test(n)); return h`<span class="cic">${ic('f_' + (hit ? hit[1] : 'plate'))}</span>`; };
/* customers: every guest saved with a mobile number at billing */
const mob = p => String(p).replace(/(\d{5})(\d{5})/, '$1 $2');
// What a name or mobile field accepts while typing. The engine checks them again when saving.
const nameOnly = v => v.replace(/[^\p{L}\p{M} .'-]/gu, '').replace(/^[ .'-]+/, '').replace(/ {2,}/g, ' ');
const tidyName = v => String(v || '').trim().replace(/\s+/g, ' ').replace(/(^|[ .])(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase());
const mobDigits = v => { let d = v.replace(/\D/g, ''); if (d.length > 10) d = d.replace(/^(91|0)/, ''); return d.slice(0, 10); };   // a pasted +91 or 0 is dropped
const badMob = p => !!p && /^[0-5]/.test(p);
function Guests() {
  const all = U.data.custs, sort = ['last', 'spent', 'visits'].includes(U.gsort) ? U.gsort : 'last', q = (U.gq || '').trim().toLowerCase(), dq = q.replace(/\D/g, '');
  const head = Head('Customers', 'Guests saved at billing.');
  if (!all) return h`${head}<p class="dim">Loading guests…</p>`;
  const month = Date.now() - 30 * 864e5, KEY = { last: c => c.last, spent: c => c.spent, visits: c => c.visits };
  const on = all.filter(c => !c.off), offN = all.length - on.length, off = !!U.goff && offN > 0;
  const list = all.filter(c => !!c.off === off).filter(c => !q || c.name.toLowerCase().includes(q) || (dq && c.phone.includes(dq))).sort((a, b) => KEY[sort](b) - KEY[sort](a) || a.phone.localeCompare(b.phone)), shown = list.slice(0, U.gN || 100);
  return h`${head}<div class="stats">${Stat('Guests', on.length, 'bill', 'saved with a number')}${Stat('Came back', on.filter(c => c.visits > 1).length, 'ready', 'visited more than once')}${Stat('New this month', on.filter(c => c.first > month).length, 'cook', 'first visit in 30 days')}${Stat('Spent', rs(on.reduce((t, c) => t + c.spent, 0)), 'bill', 'by saved guests')}</div>
  <div class="box"><div class="find">${ic('search')}<input id="gq" value="${U.gq || ''}" placeholder="Name or mobile number" autocomplete="off" aria-label="Find a guest"></div>
  <div class="seg-s" role="group" aria-label="Sort guests" style="margin:10px 0 4px">${[['last', 'Recent'], ['spent', 'Most spent'], ['visits', 'Most visits']].map(([k, n]) => h`<button class="${sort === k && !off ? 'on' : ''}" aria-pressed="${String(sort === k && !off)}" data-do="gsort:${k}">${n}</button>`)}${offN ? h`<button class="${off ? 'on' : ''}" aria-pressed="${String(off)}" data-do="goff">Inactive ${offN}</button>` : ''}</div>
  ${shown.length ? h`<div class="list flat glist">${shown.map(c => h`<button class="grow2" data-k="${c.phone}" data-do="cust:${c.phone}"><span class="gav">${(c.name || '#')[0].toUpperCase()}</span><span class="grow"><b>${c.name || 'No name'}</b><small class="num">+91 ${mob(c.phone)} · ${c.visits} visit${c.visits === 1 ? '' : 's'}${c.last ? ` · last ${date(c.last)}` : ''}</small></span><span class="gnum num"><b>${rs(c.spent)}</b><small>spent</small></span></button>`)}</div>${list.length > shown.length ? h`<button class="btn" data-do="gmore">Show more (${list.length - shown.length})</button>` : ''}` : h`<p class="dim">${all.length ? 'No guest matches.' : 'Guests appear here once a mobile number is typed at billing.'}</p>`}</div>`;
}
/* master menu: what the restaurant sells, with prices and photos */
function Master() {
  const c = V.cats[U.mcat] || cats()[0], f = (U.mq || '').trim().toLowerCase(), list = f ? items().filter(i => i.name.toLowerCase().includes(f) || i.code.startsWith(f)) : items().filter(i => i.cat === c.id);
  return h`${Head('Master menu', 'Changes show on every screen as soon as you save.', h`<button class="btn pri" data-do="item:">${ic('plus')}Add item</button>`)}
  <div class="find">${ic('search')}<input id="mq" value="${U.mq || ''}" placeholder="Find an item by name or code" autocomplete="off" aria-label="Find an item"></div>
  ${!f ? h`<div class="subs">${cats().map(x => h`<button class="btn ${x.id === c.id ? 'on' : ''}" style="--c:${tint(x.id)}" data-do="mcat:${x.id}">${catIc(x.id)}${x.name}<span class="cnt num">${items().filter(i => i.cat === x.id).length}</span></button>`)}<button class="btn" data-do="editcat:">${ic('plus')}Category</button></div>` : ''}
  <div class="list">${list.map(i => h`<button class="mrow" data-k="${i.id}" data-do="item:${i.id}">${i.photo ? h`<img src="${Host.photos(i)}" alt="">` : h`<span class="noimg" style="--c:${tint(i.cat)}">${catIc(i.cat)}</span>`}<span class="grow"><b>${veg(i.veg)} ${i.name}</b><small>${[`Code ${i.code}`, f ? V.cats[i.cat].name : '', i.groups.map(g => g.name).join(', '), i.desc].filter(Boolean).join(' · ')}</small></span>${i.out ? h`<i class="tag no">Sold out</i>` : ''}<b class="num">${rs(i.price)}</b></button>`)}${!list.length ? h`<p class="dim" style="padding:16px">${f ? 'No item matches.' : 'No items here yet. Add the first one.'}</p>` : ''}</div>
  ${!f ? h`<button class="btn" data-do="editcat:${c.id}">Rename or remove “${c.name}”</button>` : ''}`;
}

/* menu: what guests can order today */
function MenuToday() {
  const outs = items().filter(i => i.out), w = V.web || {};
  return h`${Head('Menu', 'Tap an item to mark it sold out.', h`<button class="btn" data-do="go:guest">See customer menu</button>`)}
  <div class="box row soldline"><span class="grow">${outs.length ? h`<b>${outs.length} sold out:</b> ${outs.map(i => i.name).join(', ')}` : 'Everything is available.'}</span>${outs.length ? h`<button class="btn" data-do="allback">Bring all back</button>` : ''}</div>
  ${cats().map(c => { const its = items().filter(i => i.cat === c.id); return its.length ? h`<div class="box" data-k="m${c.id}"><h2 class="cath" style="--c:${tint(c.id)}">${catIc(c.id)}${c.name}</h2><div class="avail">${its.map(i => h`<button class="av ${i.out ? 'off' : ''}" data-k="${i.id}" role="switch" aria-checked="${String(!i.out)}" data-do="out:${i.id}"><span class="grow">${i.name}<small class="num">${rs(i.price)}</small></span><span class="lbl">${i.out ? 'Sold out' : 'On'}</span><i class="tg" aria-hidden="true"></i></button>`)}</div></div>` : ''; })}
  <div class="box"><h2>Website</h2><p class="dim">${w.url ? (w.error ? `${w.error}. Trying again by itself.` : w.ok ? `The website is up to date. Last sent at ${time(w.ok)}.` : 'Sending the menu to the website.') : 'Changes show at once on every screen and on the customer menu page. Connect the website to update it too.'}</p>${owns() && !Host.demo ? h`<button class="btn" data-do="web">${w.url ? 'Website link' : 'Connect website'}</button>` : ''}</div>`;
}
const Guest = () => h`<div class="guestwrap">${GuestMenu(Host.menu ? Host.menu() : E.menu(V, Host.photos))}</div>`;
/* tables and the floor plan: drag tables and fixtures into place, then save. Other devices see it at once. */
const sigOf = p => JSON.stringify([p.cols, p.rows, p.fix, p.tables.map(r => [r.t.id, r.x, r.y, r.shape, r.w, r.h])]);
function layInit(area) {
  const p = E.plan(V, area);
  U.lay = { area, sel: U.lay && U.lay.area === area ? U.lay.sel : '', dirty: false, pend: 0, sig: sigOf(p), bad: new Set(), d: { cols: p.cols, rows: p.rows, fix: p.fix.map(f => ({ ...f })), tables: Object.fromEntries(p.tables.map(r => [r.t.id, { x: r.x, y: r.y, shape: r.shape, rot: !!r.t.rot }])) } };
}
// The draft drawn the same way as a saved plan. Tables added on another device meanwhile get a free spot.
function layPlan() {
  const L = U.lay, ts = vals(V.tables).filter(t => t.area === L.area).sort((a, b) => a.n - b.n);
  for (const id in L.d.tables) if (!V.tables[id] || V.tables[id].area !== L.area) delete L.d.tables[id];
  if (ts.some(t => !L.d.tables[t.id])) {
    const p = E.plan({ tables: Object.fromEntries(ts.map(t => [t.id, L.d.tables[t.id] ? { ...t, ...L.d.tables[t.id] } : { ...t, x: undefined, y: undefined }])), floor: { areas: [{ name: L.area, cols: L.d.cols, rows: L.d.rows, fix: L.d.fix }] } }, L.area);
    for (const r of p.tables) if (!L.d.tables[r.t.id]) L.d.tables[r.t.id] = { x: r.x, y: r.y, shape: r.shape, rot: false };
    L.d.rows = Math.min(40, Math.max(L.d.rows, p.rows));
  }
  return { name: L.area, cols: L.d.cols, rows: L.d.rows, fix: L.d.fix, tables: ts.map(t => { const q = { ...t, ...L.d.tables[t.id] }; return { t: q, x: q.x, y: q.y, ...E.size(q) }; }) };
}
const layBoxes = () => { const p = layPlan(); return [...p.tables.map(r => ({ key: 't:' + r.t.id, x: r.x, y: r.y, w: r.w, h: r.h, name: r.t.name })), ...p.fix.map((f, i) => ({ key: 'f:' + i, x: f.x, y: f.y, w: f.w, h: f.h, name: f.label || E.FIX[f.k] }))]; };
const layRef = key => key[0] === 't' ? U.lay.d.tables[key.slice(2)] : U.lay.d.fix[+key.slice(2)];
const layHits = () => { const bs = layBoxes(), out = []; bs.forEach((a, i) => bs.slice(i + 1).forEach(b => { if (E.overlap(a, b)) out.push([a, b]); })); return out; };
// A free spot for something w by h, scanning row by row; the area grows if it is full
function laySpot(w, hh) { const L = U.lay, bs = layBoxes(); for (let y = 0; y < 40; y++) for (let x = 0; x + w <= L.d.cols; x++) { const b = { x, y, w, h: hh }; if (y + hh <= 40 && !bs.some(q => E.overlap(q, b))) { L.d.rows = Math.max(L.d.rows, y + hh); return [x, y]; } } return null; }
function TablesTab() {
  const ts = vals(V.tables).sort((a, b) => a.n - b.n), all = E.areas(V), add = h`<button class="btn pri" data-do="table:">${ic('plus')}Add table</button>`;
  if (!all.length) return h`${Head('Tables & floor plan', 'Add tables, then arrange them on the plan.', add)}${Empty('table', 'No tables yet', 'Add your first table and the area it is in, such as Main hall.')}`;
  if (U.layWant && all.includes(U.layWant)) { layInit(U.layWant); U.layWant = null; }
  if (!U.lay || !all.includes(U.lay.area)) layInit(all[0]);
  else if (!U.lay.dirty) { const now_ = sigOf(E.plan(V, U.lay.area)); if (U.lay.pend) { if (now_ === sigOf(layPlan()) || Date.now() - U.lay.pend > 6000) { U.lay.pend = 0; U.lay.sig = now_; } } else if (now_ !== U.lay.sig) layInit(U.lay.area); }
  const L = U.lay, p = layPlan(), hits = layHits(); L.bad = new Set(hits.flatMap(([a, b]) => [a.key, b.key]));
  const step = (what, v, act) => h`<span class="lstep"><span class="dim">${what}</span><span class="step"><button data-do="${act}:-1" aria-label="Smaller ${what.toLowerCase()}">${ic('minus')}</button><b class="num">${v}</b><button data-do="${act}:1" aria-label="Bigger ${what.toLowerCase()}">${ic('plus')}</button></span></span>`;
  const inArea = ts.filter(t => t.area === L.area);
  return h`${Head('Tables & floor plan', `${ts.length} tables, ${sum(ts, t => t.seats)} seats in ${all.length} area${all.length === 1 ? '' : 's'}.`, add)}
  <div class="area-chips" role="group" aria-label="Areas">${all.map((a, i) => h`<button class="area-chip ${a === L.area ? 'on' : ''}" aria-pressed="${String(a === L.area)}" data-do="larea:${i}">${a}<small class="num">${ts.filter(t => t.area === a).length} tables</small></button>`)}<button class="btn" data-do="arename">${ic('edit')}Rename ${L.area}</button></div>
  <div class="lay"><div class="lay-main box">
    <div class="ltools">${step('Width', L.d.cols, 'lw')}${step('Depth', L.d.rows, 'lh')}<button class="btn" data-do="lauto">${ic('wand')}Arrange for me</button><span class="grow"></span>${L.dirty ? h`<span class="unsaved">Not saved yet</span><button class="btn" data-do="lundo">${ic('undo')}Undo changes</button>` : h`<span class="dim saved">${ic('check')}Saved</span>`}<button class="btn pri" data-do="lsave" ${!L.dirty && raw('disabled')}>Save layout</button></div>
    ${hits.length ? h`<p class="warnp">${hits[0][0].name} and ${hits[0][1].name} overlap. Drag one of them to a free spot.</p>` : ''}
    ${Plan(p, 'edit', L)}
    <p class="dim hint">Drag a table or fixture to move it. Tap one to change it. The arrow keys move the one you picked. One square is about one metre.</p>
  </div><aside class="lay-side box">${LaySide()}</aside></div>
  <div class="box"><h2>Tables in ${L.area}</h2><div class="tgrid">${inArea.map(t => h`<button class="tcard" data-k="c${t.id}" data-do="table:${t.id}"><span class="tcs">${ShapeIcon(E.size(t).shape)}<b>${t.name}</b></span><span class="dim">${t.seats} seats · ${E.SHAPES[E.size(t).shape]}</span></button>`)}</div></div>`;
}
function LaySide() {
  const L = U.lay, k = L.sel, adds = h`<h3>Add to the plan</h3><div class="fxadd">${Object.entries(E.FIX).map(([f, n]) => h`<button class="btn" data-do="lfix:${f}"><i class="fxs ${f}"></i>${n}</button>`)}</div>`;
  if (k && k[0] === 't' && L.d.tables[k.slice(2)] && V.tables[k.slice(2)]) {
    const t = V.tables[k.slice(2)], d = L.d.tables[t.id], z = E.size({ ...t, ...d });
    return h`<div class="lsh"><h2>${t.name}</h2><button class="btn icon" data-do="lsel:" aria-label="Done">${ic('x')}</button></div><p class="dim">${t.seats} seats · takes ${z.w} × ${z.h} squares</p>
    <h3>Shape</h3><div class="shapes">${Object.entries(E.SHAPES).map(([sh, n]) => h`<button class="shape ${z.shape === sh ? 'on' : ''}" aria-pressed="${String(z.shape === sh)}" data-do="lshape:${sh}">${ShapeIcon(sh)}<span>${n}</span></button>`)}</div>
    ${z.w !== z.h ? h`<button class="btn" data-do="lrot">${ic('rotate')}Turn it</button>` : ''}<button class="btn" data-do="table:${t.id}">${ic('edit')}Name, seats or area</button>`;
  }
  if (k && k[0] === 'f' && L.d.fix[+k.slice(2)]) {
    const f = L.d.fix[+k.slice(2)], step = (what, v, act) => h`<div class="row"><span class="grow">${what}</span><span class="step"><button data-do="${act}:-1" aria-label="Smaller">${ic('minus')}</button><b class="num">${v}</b><button data-do="${act}:1" aria-label="Bigger">${ic('plus')}</button></span></div>`;
    return h`<div class="lsh"><h2>${f.label || E.FIX[f.k]}</h2><button class="btn icon" data-do="lsel:" aria-label="Done">${ic('x')}</button></div><label class="f">Label<input id="fxl" maxlength="20" autocomplete="off" placeholder="${E.FIX[f.k]}" value="${f.label || ''}"></label>${step('Width', f.w, 'lfw')}${step('Depth', f.h, 'lfh')}<button class="btn warn" data-do="lfixrm">Remove from the plan</button>`;
  }
  return h`<h2>Arrange the room</h2><p class="dim">Tap a table to change its shape, or add the entrance, windows, the bar and other parts of the room so staff find tables quickly.</p>${adds}`;
}
/* staff: who is working and what they sent today */
function StaffTab() {
  const r = U.data.todayRep, team = r ? r.team : [];
  return h`${Head('Staff', 'Who is signed in, and today’s orders.', owns() ? h`<button class="btn" data-do="tab:access">Users & access</button>` : '')}
  <div class="list">${V.staff.filter(s => !s.off).map(s => { const t = team.find(x => x.id === s.id); return h`<button class="srow" data-k="${s.id}" data-do="${t ? `who:${s.id}` : 'stay'}"><span class="av2">${s.name[0]}</span><span class="grow"><b>${s.name}</b>${s.on ? h` <span class="st ready">Signed in</span>` : ''}<small>${E.ROLES[s.role]}</small></span>${t ? h`<span class="num dim">${t.orders} taken · ${t.trips || 0} served · ${t.items} items</span><b class="num">${rs(t.amt)}</b>` : h`<span class="dim">No orders today</span>`}</button>`; })}</div><p class="dim">Before discounts and GST.</p>`;
}
const CANDO = { owner: 'Everything, and decides what the others can do', manager: 'Runs the floor: approvals, orders and staff', cashier: 'Orders and billing', waiter: 'Takes orders at any table. No billing', kitchen: 'Accept, reject and ready. No prices or sales' };
// Fixed rows say who always can. Rows with a key are switches the owner sets per role (E.ACCESS).
const ABILITY = [['Take orders and send them to the kitchen', 'waiter cashier manager owner'], ['Accept, reject and finish food', 'kitchen manager owner'], ['Take payment and print bills', 'cashier manager owner'], ...E.ACCESS.map(a => [a.name, 'owner', a]), ['Approve big discounts and cancelled items', 'manager owner'], ['Dashboard, orders, customers, staff and history', 'manager owner'], ['Add people, PINs and roles', 'owner'], ['Analytics, monthly report and past sales', 'owner'], ['Settings, backup and import', 'owner']];
function Access() {
  const roles = Object.keys(E.ROLES);
  return h`${Head('Users & access', 'Each person signs in with their own PIN.', h`<button class="btn pri" data-do="person:">${ic('plus')}Add person</button>`)}
  <div class="list">${[...V.staff].sort((a, b) => a.off - b.off).map(s => h`<button class="srow ${s.off ? 'off' : ''}" data-k="${s.id}" data-do="person:${s.id}"><span class="av2">${s.name[0]}</span><span class="grow"><b>${s.name}</b>${s.off ? h` <i class="tag">Inactive</i>` : s.sample && !Host.demo ? h` <i class="tag no">Sample PIN</i>` : ''}<small>${s.off ? 'Cannot sign in' : CANDO[s.role]}</small></span><span class="rolechip ${s.role}">${E.ROLES[s.role]}</span></button>`)}</div>
  <div class="box"><h2>What each role can do</h2><p class="dim">Tap a switch to allow or stop it. It applies at once on every device.</p><div class="matrix"><table><thead><tr><th></th>${roles.map(r => h`<th>${E.ROLES[r]}</th>`)}</tr></thead><tbody>${ABILITY.map(([n, w, a]) => h`<tr><td>${n}</td>${roles.map(r => a && a.roles.includes(r) ? h`<td>${Switch(E.accessOn(V.settings, a, r), `acc:${a.key}:${r}`, `${E.ROLES[r]}: ${n}`)}</td>` : w.split(' ').includes(r) ? h`<td><span class="yes" aria-label="Yes">${ic('check')}</span></td>` : h`<td><span class="non" aria-label="No">–</span></td>`)}</tr>`)}</tbody></table></div></div>`;
}

/* analytics: the owner's view over time. Brown is the brand; data has its own colours: one blue for a single series,
   a light-to-dark blue for the heat map, the three checked colours for parts of a whole, grey dashes for the previous period. */
const niceTop = (m, whole) => { if (whole && m <= 4) return m <= 2 ? 2 : 4; const p = 10 ** Math.floor(Math.log10(m)), f = m / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 && !whole ? 2.5 : f <= 3 && whole ? 3 : f <= 4 && whole ? 4 : f <= 5 ? 5 : 10) * p; };   // whole: counts keep whole-number ticks
const rsk = p => { const r = p / 100, cut = (n, d) => n.toFixed(d).replace(/\.0$/, ''); return r >= 1e5 ? `₹${cut(r / 1e5, r >= 1e6 ? 0 : 1)}L` : r >= 1e3 ? `₹${cut(r / 1e3, r >= 1e4 ? 0 : 1)}K` : `₹${Math.round(r)}`; };
const hr = i => `${i % 12 || 12} ${i < 12 ? 'am' : 'pm'}`, hrs2 = i => `${hr(i)} to ${hr((i + 1) % 24)}`, cnt = n => String(Math.round(n));
const Grid = (top, fmt) => [0, .25, .5, .75, 1].map(f => h`<i class="gl" style="bottom:${f * 100}%"><span>${f * 4 % 2 ? '' : fmt(top * f)}</span></i>`);
const f2 = n => +n.toFixed(2);
function smooth(P) {
  const n = P.length; if (n < 2) return n ? `M${f2(P[0][0])} ${f2(P[0][1])}` : '';
  const d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2]; for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) { if (!d[i]) { m[i] = m[i + 1] = 0; continue; } const a = m[i] / d[i], b = m[i + 1] / d[i], q = a * a + b * b; if (q > 9) { const t = 3 / Math.sqrt(q); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; } }
  let out = `M${f2(P[0][0])} ${f2(P[0][1])}`; for (let i = 0; i < n - 1; i++) { const k = (P[i + 1][0] - P[i][0]) / 3; out += `C${f2(P[i][0] + k)} ${f2(P[i][1] + m[i] * k)} ${f2(P[i + 1][0] - k)} ${f2(P[i + 1][1] - m[i + 1] * k)} ${f2(P[i + 1][0])} ${f2(P[i + 1][1])}`; }
  return out;
}
const Grad = (id, cls) => h`<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="${cls} g0"/><stop offset=".75" class="${cls} g1"/><stop offset="1" class="${cls} g2"/></linearGradient></defs>`;
const Tip = (label, value, extra) => h`<span class="tip"><small>${label}</small><b>${value}</b>${extra || ''}</span>`;
const Table = rows => h`<details class="tv"><summary>Show as a table</summary><table class="num"><tbody>${rows.map(r => h`<tr>${r.map(c => h`<td>${c}</td>`)}</tr>`)}</tbody></table></details>`;
const Xl = (labels, n) => { const every = Math.ceil(labels.length / n); return h`<div class="xl">${labels.map((l, i) => h`<span>${i % every ? '' : l}</span>`)}</div>`; };
// One series as columns: [label, value, tooltip, long label]
function Columns(name, pts, fmt, o = {}) {
  const max = Math.max(0, ...pts.map(p => p[1])); if (!max) return h`<p class="dim">Nothing sold in this period yet.</p>`;
  const top = niceTop(max, o.whole), peak = pts.findIndex(p => p[1] === max), on = pts.filter(p => p[1] > 0), avg = o.avg && on.length > 1 ? sum(on, p => p[1]) / on.length : 0;
  return h`<figure class="cc bars" aria-label="${name}"><div class="plot">${Grid(top, fmt)}${avg ? h`<i class="ref" style="bottom:${avg / top * 100}%"><span>Average ${fmt(avg)}</span></i>` : ''}
  <div class="cols">${pts.map((p, i) => h`<div class="col ${i === peak ? 'top' : ''}" tabindex="0" style="--h:${p[1] / top * 100}%" aria-label="${p[3] || p[0]}: ${p[2]}"><i></i>${i === peak ? h`<b class="num">${fmt(p[1])}</b>` : ''}${Tip(p[3] || p[0], p[4] || p[2])}</div>`)}</div></div>${Xl(pts.map(p => p[0]), o.labels || 12)}${Table(pts.map(p => [p[3] || p[0], p[2]]))}</figure>`;
}
// Parts stacked per column: parts [[name, slot]], pts [label, [values], tooltip, long label]
function Stacked(name, parts, pts, fmt, n) {
  const max = Math.max(0, ...pts.map(p => sum(p[1], v => v))); if (!max) return h`<p class="dim">Nothing sold in this period yet.</p>`; const top = niceTop(max);
  return h`<figure class="cc" aria-label="${name}"><div class="legend top">${parts.map(([nm, s]) => h`<span><i class="s${s}"></i>${nm}</span>`)}</div><div class="plot">${Grid(top, fmt)}<div class="cols">${pts.map(p => { const t = sum(p[1], v => v); return h`<div class="col" tabindex="0" style="--h:${t / top * 100}%" aria-label="${p[0]}: ${p[2]}"><span class="stack">${p[1].map((v, i) => v ? h`<i class="s${parts[i][1]}" style="flex:${v}"></i>` : '').reverse()}</span>${Tip(p[3] || p[0], rs(t), h`<span class="pv">${parts.map(([nm], i) => p[1][i] ? `${nm} ${rs(p[1][i])}` : '').filter(Boolean).join(' · ')}</span>`)}</div>`; })}</div></div>${Xl(pts.map(p => p[0]), n)}${Table(pts.map(p => [p[3] || p[0], p[2]]))}</figure>`;
}
// This period as a line over an area, the previous period dashed behind it. Same scale, one axis.
function Trend(name, pts, prev, fmt, n) {
  const max = Math.max(0, ...pts.map(p => p[1]), ...prev); if (!max) return h`<p class="dim">Nothing sold in this period yet.</p>`;
  const top = niceTop(max), N = pts.length, x = i => (i + .5) / N * 100, y = v => 100 - v / top * 100, path = vs => smooth(vs.map((v, i) => [x(i), y(v)])), cur = pts.map(p => p[1]), peak = cur.indexOf(Math.max(...cur)), c = path(cur), hasPrev = prev.some(v => v);
  return h`<figure class="cc trend" aria-label="${name}"><div class="legend top"><span><i class="ln"></i>This period</span><span><i class="ln prev"></i>Previous period</span></div><div class="plot">${Grid(top, fmt)}
  <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${Grad('tgc', 'gc')}${Grad('tgp', 'gp')}${hasPrev ? h`<path class="parea" d="${path(prev)}L${x(N - 1)} 100L${x(0)} 100Z"/><path class="prev" d="${path(prev)}"/>` : ''}<path class="area" d="${c}L${x(N - 1)} 100L${x(0)} 100Z"/><path class="cur" d="${c}"/></svg>
  <i class="pk" style="left:${x(peak)}%;bottom:${100 - y(cur[peak])}%"><b class="num">${fmt(cur[peak])}</b></i>
  <div class="cols">${pts.map((p, i) => h`<div class="col hit" tabindex="0" style="--h:${100 - y(p[1])}%" aria-label="${p[0]}: ${p[2]}"><i class="dotm"></i>${Tip(p[3] || p[0], rs(p[1]), prev.length ? h`<span class="pv"><i></i>Previous ${rs(prev[i] || 0)}</span>` : '')}</div>`)}</div></div>${Xl(pts.map(p => p[0]), n)}${Table(pts.map((p, i) => [p[3] || p[0], rs(p[1]), `previous ${rs(prev[i] || 0)}`]))}</figure>`;
}
// When guests come: weekday by hour, one hue from light to dark
function Heat(r) {
  const used = r.heat.flatMap(x => x.map((v, i) => v ? i : -1)).filter(i => i >= 0), from = Math.min(10, ...used), to = Math.max(21, ...used), max = Math.max(1, ...r.heat.flat()), days = [1, 2, 3, 4, 5, 6, 0], DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], hours = []; for (let i = from; i <= to; i++) hours.push(i);
  return h`<figure class="heat" aria-label="Bills by weekday and hour"><div class="hm" style="grid-template-columns:40px repeat(${hours.length},minmax(0,1fr))">${days.map(d => h`<span class="dn">${DN[d]}</span>${hours.map(i => { const v = r.heat[d][i]; return h`<i tabindex="0" style="--k:${v ? 12 + v / max * 88 : 0}%;--o:${v ? (12 + v / max * 88) / 100 : 0}" aria-label="${DN[d]} ${hrs2(i)}: ${v} bills"><span class="tip">${DN[d]}, ${hrs2(i)}: ${v} bill${v === 1 ? '' : 's'}</span></i>`; })}`)}<span></span>${hours.map(i => h`<span class="hn">${i % 2 ? '' : hr(i).replace(' ', '')}</span>`)}</div>
  <div class="ramp"><span>Fewer bills</span><i></i><span>More</span></div>${Table(days.map(d => [DN[d], hours.filter(i => r.heat[d][i]).map(i => `${hr(i).replace(' ', '')}: ${r.heat[d][i]}`).join(', ') || 'none']))}</figure>`;
}
// A whole split into parts: [name, value, slot]
function Shares(list, t, cls) {
  return h`<ul class="dl">${list.map((p, i) => { const f = p[1] / t * 100; return h`<li><div class="dlh"><i class="${cls(i)}"></i><span class="grow">${p[0]}</span><span class="dim num">${p[3]}</span><b class="num">${f.toFixed(f < 10 ? 1 : 0)}%</b></div><span class="trk"><i class="${cls(i)}" style="width:${Math.max(f, .8)}%"></i></span></li>`; })}</ul>`;
}
function Split(name, parts) {
  const t = sum(parts, p => p[1]); if (!t) return h`<p class="dim">No sales yet.</p>`;
  return h`<div role="img" aria-label="${name}: ${parts.map(p => `${p[0]} ${Math.round(p[1] / t * 100)}%`).join(', ')}">${Shares(parts.map(p => [p[0], p[1], p[2], rs(p[1])]), t, i => `s${parts[i][2]}`)}</div>`;
}
const Spark = (vs, id) => { if (vs.length < 2 || !Math.max(...vs)) return h`<div class="spark none"></div>`; const m = Math.max(...vs), d = smooth(vs.map((v, i) => [i / (vs.length - 1) * 100, 30 - v / m * 26])); return h`<svg class="spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">${Grad(`sg${id}`, 'gs')}<path class="a" style="fill:url(#sg${id})" d="${d}L100 32L0 32Z"/><path class="l" d="${d}"/></svg>`; };
const ARW = up => raw(`<svg class="arw" viewBox="0 0 12 12" aria-hidden="true"><path d="${up ? 'M2.5 9.5L9.5 2.5M4 2.5h5.5V8' : 'M2.5 2.5L9.5 9.5M4 9.5h5.5V4'}"/></svg>`);
const Delta = (v, p) => { if (p == null || !p) return h`<span class="delta none">No earlier figures</span>`; const c = Math.round((v - p) / p * 100); return c === 0 ? h`<span class="delta">Same as before</span>` : h`<span class="delta ${c > 0 ? 'up' : 'down'}">${ARW(c > 0)}${c > 0 ? '+' : '−'}${Math.abs(c)}%</span>`; };
const Kpi = (icon, tone, label, value, now_, before, spark, sub) => h`<div class="kpi2 ${tone}"><div class="kt"><div><span class="kl">${label}</span><b class="num">${value}</b></div><span class="chip">${ic(icon)}</span></div><div class="kf">${Delta(now_, before)}${sub ? h`<small>${sub}</small>` : ''}</div>${Spark(spark, tone)}</div>`;
const Fact = (icon, tone, label, value, sub) => h`<div class="fact ${tone}"><span class="chip">${ic(icon)}</span><div><span>${label}</span><b>${value}</b><small>${sub || ''}</small></div></div>`;
const ranges = () => { const [from, to] = span(), len = [1, 1, 7, 30][U.range]; return { from, to, pfrom: back(from, len), pto: back(to, len) }; };
function Analytics() {
  const r = U.data.report, pv = U.data.prev, sh = U.data.shifts || [], multi = U.range > 1, by = U.best || 'amt';
  if (!r) return h`<div class="an">${AHead()}<p class="dim">Loading sales…</p></div>`;
  const { from, to, pfrom } = ranges(), dayList = [], pDays = []; for (let t = from; t < to; t = back(t, -1)) { dayList.push(E.dayKey(t)); pDays.push(E.dayKey(back(t, (to - from) > 864e5 * 2 ? Math.round((from - pfrom) / 864e5) : 1))); }
  const span_ = multi ? dayList.map((d, i) => ({ k: d, l: String(new Date(d + 'T00:00').getDate()), L: new Date(d + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }), pk: pDays[i] }))
    : Array.from({ length: 24 }, (_, i) => ({ k: i, l: hr(i).replace(' ', ''), L: hrs2(i), pk: i })).filter(x => r.hourBills[x.k] || (pv && pv.hourBills[x.k]) || (x.k >= 9 && x.k <= 22));
  const val = (rep, key, kd, kh) => rep ? (multi ? rep[kd][key] || 0 : rep[kh][key]) : 0;
  const sales = span_.map(x => [x.l, val(r, x.k, 'days', 'hours'), `${x.L}: ${rs(val(r, x.k, 'days', 'hours'))}`, x.L]), prevSales = span_.map(x => val(pv, x.pk, 'days', 'hours'));
  const series = (kd, kh) => span_.map(x => val(r, x.k, kd, kh));
  const busy = r.hourBills.map((n, i) => [hr(i).replace(' ', ''), n, `${hrs2(i)}: ${n} bills, ${rs(r.hours[i])}`, hrs2(i)]).filter((p, i) => r.hourBills.some((n, j) => n && Math.abs(j - i) <= 1) || (i >= 10 && i <= 21));
  const mix = span_.map(x => { const t = multi ? r.dayType[x.k] || { dine: 0, take: 0, deliver: 0 } : r.hourType[x.k]; return [x.l, [t.dine, t.take, t.deliver], `${x.L}: dine-in ${rs(t.dine)}, takeaway ${rs(t.take)}${t.deliver ? `, delivery ${rs(t.deliver)}` : ''}`, x.L]; });
  const peakH = r.hourBills.indexOf(Math.max(...r.hourBills)), peakD = Object.entries(r.days).sort((a, b) => b[1] - a[1])[0];
  const wk = Array.from({ length: 7 }, () => [0, 0]); dayList.forEach(d => { if (!r.days[d]) return; const w = new Date(d + 'T00:00').getDay(); wk[w][0] += r.days[d]; wk[w][1]++; });
  const weekdays = [1, 2, 3, 4, 5, 6, 0].map(w => { const n = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][w], v = wk[w][1] ? Math.round(wk[w][0] / wk[w][1]) : 0; return [n, v, `${n}: ${rs(v)} on an average trading day`]; });
  const best = r.items.slice().sort((a, b) => b[by] - a[by]).slice(0, 10), unsold = items().filter(i => !r.items.some(x => x.name === i.name)).map(i => i.name), catName = id => (V.cats[id] || { name: 'Removed category' }).name;
  const avg = r.bills ? Math.round(r.total / r.bills / 100) * 100 : 0, pAvg = pv && pv.bills ? Math.round(pv.total / pv.bills / 100) * 100 : null, word = ['yesterday by this time', 'the day before', 'the 7 days before', 'the 30 days before'][U.range];
  return h`<div class="an">${AHead()}
  <div class="kpi-row">${Kpi('receipt', 't1', 'Sales', rs(r.total), r.total, pv && pv.total, series('days', 'hours'), `vs ${word}`)}${Kpi('bag', 't2', 'Orders', r.orders, r.orders, pv && pv.orders, series('dayOrders', 'hourOrders'), 'sent to the kitchen')}${Kpi('cutlery', 't3', 'Items sold', r.sold, r.sold, pv && pv.sold, series('daySold', 'hourSold'), r.orders ? `${(r.sold / r.orders).toFixed(1)} per order` : '')}${Kpi('chart', 't4', 'Average bill', rs(avg), avg, pAvg, span_.map(x => { const b = val(r, x.k, 'dayBills', 'hourBills'); return b ? val(r, x.k, 'days', 'hours') / b : 0; }), `${r.bills} bills`)}</div>
  <div class="facts">${Fact('clock', 't1', 'Peak time', r.bills ? hrs2(peakH) : '–', r.bills ? `${r.hourBills[peakH]} bills, ${rs(r.hours[peakH])}` : '')}${multi ? Fact('chart', 't4', 'Best day', peakD ? new Date(peakD[0] + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : '–', peakD ? `${rs(peakD[1])}, ${r.dayBills[peakD[0]]} bills` : '') : Fact('chart', 't4', 'Guests', r.guests, r.guests ? `${rs(Math.round(r.total / r.guests / 100) * 100)} per guest` : '')}${Fact('cutlery', 't3', 'Top seller', r.items[0] ? r.items[0].name : '–', r.items[0] ? `${r.items[0].qty} sold, ${rs(r.items[0].amt)}` : '')}${Fact('receipt', 't2', 'Biggest bill', r.top ? rs(r.top.total) : '–', r.top ? `${r.top.where}, ${r.top.items} items, ${date(r.top.at)}` : '')}${Fact('clock', 't5', 'Food time', r.cookMin ? `${Math.round(r.cookMin)} min` : '–', 'order to ready, on average')}</div>
  <div class="box"><div class="bh"><div><h2>${multi ? 'Sales by day' : 'Sales by hour'}</h2><p class="dim">This period against the one before, on the same scale.</p></div><span class="kv"><small>Total</small><b>${rs(r.total)}</b>${Delta(r.total, pv && pv.total)}</span></div>${Trend(multi ? 'Sales by day' : 'Sales by hour', sales, prevSales, rsk, multi ? 15 : 14)}</div>
  <div class="cols"><div class="box"><div class="bh"><div><h2>Busiest hours</h2><p class="dim">Bills paid in each hour${multi ? ', all days together' : ''}.</p></div><span class="kv"><small>Peak</small><b>${r.bills ? hr(peakH) : '–'}</b></span></div>${Columns('Bills by hour', busy, cnt, { labels: 8, whole: true })}</div>
  <div class="box"><h2>Dine-in, takeaway and delivery</h2><p class="dim">Sales in each ${multi ? 'day' : 'hour'}, split by where guests ate.</p>${Stacked('Sales by type', [['Dine-in', 1], ['Takeaway', 2], ['Delivery', 3]], mix, rsk, multi ? 8 : 8)}</div></div>
  ${multi ? h`<div class="cols"><div class="box"><h2>When guests come</h2><p class="dim">Bills by weekday and hour. Darker means busier.</p>${Heat(r)}</div><div class="box"><h2>Sales by weekday</h2><p class="dim">An average trading day for each weekday.</p>${Columns('Sales by weekday', weekdays, rsk)}</div></div>` : ''}
  <div class="cols"><div class="box"><div class="row"><h2 class="grow">Best sellers</h2><div class="seg-s">${[['amt', 'By sales'], ['qty', 'By count']].map(([k, n]) => h`<button class="${by === k ? 'on' : ''}" aria-pressed="${String(by === k)}" data-do="best:${k}">${n}</button>`)}</div></div>${best.length ? h`<ol class="rank">${best.map(i => h`<li>${Bar(h`${i.name} <span class="dim">${catName(i.cat)}</span>`, i[by], best[0][by], by === 'qty' ? `${i.qty} sold` : rs(i.amt))}</li>`)}</ol>` : h`<p class="dim">No sales in this period.</p>`}</div>
  <div class="box"><h2>Sales by category</h2>${Donut(r.cats.map(c => [catName(c.cat), c.amt, c.qty]))}<h2 style="margin-top:12px">How guests paid</h2>${Split('How guests paid', [['UPI', r.pay.upi, 1], ['Cash', r.pay.cash, 2], ['Card', r.pay.card, 3]])}</div></div>
  <div class="box"><h2>Team: orders taken and served</h2>${r.team.length ? h`<div class="team num"><div class="dim"><span>Employee</span><span>Taken</span><span>Served</span><span>Items</span><span>Sales</span></div>${r.team.map(t => h`<button data-k="${t.id}" data-do="who:${t.id}"><span><b>${t.name}</b><i style="width:${t.orders / Math.max(1, ...r.team.map(x => x.orders)) * 100}%"></i></span><b>${t.orders}</b><b class="srv">${t.trips || 0}</b><span>${t.items}</span><span>${rs(t.amt)}</span></button>`)}</div><p class="dim">Taken: orders sent to the kitchen. Served: times they took food out, for anyone’s order. Sales here are before discounts and GST${U.range === 0 ? ', and include open orders' : ''}. Tap a name for details.</p>` : h`<p class="dim">No orders in this period.</p>`}</div>
  <div class="cols"><div class="box"><h2>Worth knowing</h2>${multi && unsold.length ? h`<p>Not sold in this period: ${unsold.slice(0, 8).join(', ')}${unsold.length > 8 ? ` and ${unsold.length - 8} more` : ''}.</p>` : ''}<p>GST collected: <b>${rs(r.tax)}</b> on ${rs(r.taxable)} of taxable sales.</p><p>${r.guests} guests. ${r.cancelled} cancelled bill${r.cancelled === 1 ? '' : 's'}, ${rs(r.disc)} in discounts.</p><button class="btn" data-do="tab:log">Open the history</button></div>
  ${!drawer() ? '' : h`<div class="box"><h2>Cash drawer</h2>${sh.length ? h`<div class="list flat">${sh.slice(0, 8).map(s => h`<div><span class="grow">${date(s.at)}, closed by ${s.closedBy}</span><span class="dim num">Cash ${rs(s.sales.cash)}</span><b class="num ${s.diff ? 'short' : 'ok'}">${s.diff === 0 ? 'Matched' : `${s.diff < 0 ? 'Short' : 'Extra'} ${rs(Math.abs(s.diff))}`}</b></div>`)}</div>` : h`<p class="dim">Closed drawers show here with any cash difference.</p>`}</div>`}</div></div>`;
}
// Share of a whole: the top five categories in the fixed colour order, the rest as grey "Other"
function Donut(parts) {
  const t = sum(parts, p => p[1]); if (!t) return h`<p class="dim">No sales yet.</p>`;
  const top = parts.slice(0, 5), rest = parts.slice(5), list = (rest.length ? [...top, ['Other', sum(rest, p => p[1]), sum(rest, p => p[2])]] : top).map(p => [p[0], p[1], p[2], `${rsk(p[1])} · ${p[2]} sold`]), R = 15.915, cls = i => list[i][0] === 'Other' && rest.length ? 'd5' : `d${i}`; let at = 0;
  return h`<div class="donut"><svg viewBox="0 0 42 42" role="img" aria-label="Sales by category: ${list.map(p => `${p[0]} ${Math.round(p[1] / t * 100)}%`).join(', ')}"><circle class="dbg" cx="21" cy="21" r="${R}"/>${list.map((p, i) => { const f = p[1] / t * 100, seg = h`<circle class="${cls(i)}" cx="21" cy="21" r="${R}" stroke-dasharray="${Math.max(0, f - .8)} ${100 - Math.max(0, f - .8)}" stroke-dashoffset="${25 - at}"><title>${p[0]}: ${rs(p[1])}, ${Math.round(f)}%</title></circle>`; at += f; return seg; })}<text x="21" y="20.2" class="dt">${rsk(t)}</text><text x="21" y="25.3" class="ds">${list.length > 1 ? 'all categories' : list[0][0]}</text></svg>
  ${Shares(list, t, cls)}</div>`;
}
const AHead = () => h`${Head('Analytics', 'Compared with the period before.', h`<button class="btn" data-do="csv2">${ic('down')}CSV</button>`)}<div class="seg-s rng" role="group" aria-label="Period">${['Today', 'Yesterday', 'Last 7 days', 'Last 30 days'].map((n, i) => h`<button class="${U.range === i ? 'on' : ''}" aria-pressed="${String(U.range === i)}" data-do="range:${i}">${n}</button>`)}</div>`;

/* history: everything that happened, and who did it */
const KINDS = [['', 'Everything'], ['orders', 'Orders'], ['bills', 'Bills'], ['menu', 'Menu'], ['drawer', 'Cash drawer'], ['access', 'Staff & access'], ['setup', 'Tables & settings']], KN = Object.fromEntries(KINDS.slice(1));
function LogTab() {
  const a = U.data.audit; let day = '';
  return h`${Head('History', 'Everything that happened, and who did it.')}
  <div class="subs">${KINDS.map(([k, n]) => h`<button class="btn ${U.logk === k ? 'on' : ''}" data-do="logk:${k}">${n}</button>`)}</div>
  <div class="find">${ic('search')}<input id="lq" value="${U.logq}" placeholder="Search, for example a bill number, table, dish or name" autocomplete="off" aria-label="Search the history"></div>
  ${!a ? h`<p class="dim">Loading…</p>` : a.length ? h`<div class="list log">${a.map(x => { const d = E.dayKey(x.at), head = d !== day; day = d; return h`${head ? h`<div class="dayh" data-k="d${d}">${d === E.dayKey(now()) ? 'Today' : new Date(x.at).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</div>` : ''}<div data-k="a${x.n}"><span class="t num">${time(x.at)}</span><i class="kind ${x.kind || 'setup'}">${KN[x.kind] || 'Other'}</i><span class="grow">${x.what}</span><span class="dim who">${x.who}</span></div>`; })}</div>${U.data.auditMore ? h`<button class="btn wide" data-do="logmore">Show older</button>` : ''}` : h`<p class="empty">Nothing found.</p>`}`;
}
const inp = (k, n, v, x = '') => h`<label class="f">${n}<input id="f-${k}" name="${k}" value="${v == null ? '' : v}" autocomplete="off" ${raw(x)}></label>`, sel = (k, n, v, o) => h`<label class="f">${n}<select id="f-${k}" name="${k}">${o.map(([a, b]) => h`<option value="${a}" ${String(a) === String(v) && raw('selected')}>${b}</option>`)}</select></label>`, chk = (k, n, v) => h`<label class="sw"><input type="checkbox" id="f-${k}" name="${k}" ${v && raw('checked')}>${n}</label>`, N = 'inputmode="numeric"';
function SettingsTab() { const s = V.settings; return h`${Head('Settings', '')}<div class="box"><h2>Screen size on this device</h2>${SizePick()}</div><form class="wrap" style="margin:0" data-form="settings"><div class="box"><h2>On the bill</h2><div class="grid2">${inp('name', 'Restaurant name', s.name)}${inp('phone', 'Phone', s.phone, 'type="tel"')}${inp('address', 'Address', s.address)}${sel('gst', 'GST rate', s.gst, [[0, 'No GST'], [5, '5%'], [12, '12%'], [18, '18%']])}${inp('gstin', 'GSTIN', s.gstin)}${inp('upi', 'UPI ID for the payment QR', s.upi, 'placeholder="name@bank"')}</div></div>${!U.more ? h`<button type="button" class="btn" data-k="mb" data-do="more">More settings</button>` : ''}<div class="wrap" data-k="mw" style="margin:0" ${!U.more && raw('hidden')}><div class="box"><h2>Bills and limits</h2><div class="grid2">${inp('fssai', 'FSSAI number', s.fssai)}${inp('prefix', 'Bill number starts with', s.prefix, 'maxlength="4"')}${inp('footer', 'Last line on the bill', s.footer)}${inp('maxDiscount', 'Counter can discount up to (%)', s.maxDiscount, N)}${inp('lateMin', 'Kitchen order is late after (minutes)', s.lateMin, N)}${inp('lockMin', 'Sign out a device after no use for (minutes, 0 for never)', s.lockMin == null ? 10 : s.lockMin, N)}</div>${chk('gstIncluded', 'Menu prices already include GST', s.gstIncluded)}${chk('printKot', 'Also print a paper KOT when the counter sends an order', s.printKot)}${chk('drawer', 'Use the cash drawer: open, count and close it each day', s.drawer)}</div>${s.points ? h`<div class="box"><h2>Loyalty points</h2><p class="dim">1 point is worth ₹1.</p><div class="grid2">${inp('rupeesPerPoint', 'Rupees spent to earn 1 point', s.rupeesPerPoint, N)}${inp('visitBonus', 'Bonus points for regular visits', s.visitBonus, N)}${inp('visitEvery', 'Give the bonus every (visits)', s.visitEvery, N)}${inp('visitDays', 'Count visits within (days)', s.visitDays, N)}</div></div>` : ''}</div><button class="btn pri big">Save settings</button></form>`; }

/* ---------- sheets ---------- */
const Sheet = (name, body, wide) => h`<div class="veil" data-do="shut"><div class="sheet ${wide ? 'w' : ''}" role="dialog" aria-modal="true" aria-label="${name}" data-do="stay"><header><h1>${name}</h1><button class="btn icon" data-do="shut" aria-label="Close">${ic('x')}</button></header>${body}</div></div>`;
function Modal() {
  const m = U.modal; if (!m) return '';
  if (m.t === 'item') { const it = V.items[m.item], has = (g, o) => m.opts.some(x => x[0] === g && x[1] === o), l = lineOf(m); return Sheet(it.name, h`${it.groups.map((g, gi) => h`<div><h3>${g.name}${g.min ? '' : h` <span class="dim">optional</span>`}</h3><div class="opts">${g.opts.map((o, oi) => h`<button class="btn ${has(gi, oi) ? 'on' : ''}" aria-pressed="${String(has(gi, oi))}" data-do="opt:${gi}:${oi}">${o.name}${o.price ? ` +${rs(o.price)}` : ''}</button>`)}</div></div>`)}<div><label class="f">Note for the kitchen<input id="note" maxlength="120" value="${m.note}" autocomplete="off" placeholder="Allergies or changes"></label><div class="opts">${NOTES.map(n => h`<button class="btn" data-do="note:${n}">${n}</button>`)}</div></div><div class="row"><span class="step"><button data-do="mq:-1" aria-label="One less">${ic('minus')}</button><b class="num">${m.qty}</b><button data-do="mq:1" aria-label="One more">${ic('plus')}</button></span><button class="btn pri big grow" data-do="addit">${m.edit == null ? 'Add' : 'Save'} ${rs(l.price * m.qty)}</button></div>`); }
  if (m.t === 'zoom') return Sheet('Screen size', SizePick());
  if (m.t === 'next') return Sheet('Do next', h`<div class="todos in-sheet">${Todos(nextList())}</div>`);
  if (m.t === 'seats') { const t = V.tables[m.table]; if (!t) return '';
    const taken = m.p === '+' ? Math.min(t.seats, seatsUsed(t.id)) : 0, free = t.seats - taken, top = Math.min(12, Math.max(6, free + 2)), sug = Math.max(1, Math.min(2, free || 2));
    const chair = i => h`<i class="${i < taken ? 'taken' : ''}"></i>`, upper = Math.ceil(t.seats / 2);
    return Sheet(`Guests at ${t.name}`, h`<p class="seat-sub"><b>How many people are sitting?</b><span class="dim">${t.area} · ${t.seats} seat${t.seats === 1 ? '' : 's'}${taken ? ` · ${taken} taken by the other group${E.ordersAt(V, t.id).length > 1 ? 's' : ''}, ${free} free` : ''}</span></p>
      <div class="mtable" aria-hidden="true"><div class="mrow">${Array.from({ length: upper }, (_, i) => chair(i))}</div><div class="mtop">${t.name}</div><div class="mrow">${Array.from({ length: t.seats - upper }, (_, i) => chair(upper + i))}</div></div>
      <div class="seatpick" role="group" aria-label="Guests">${Array.from({ length: top }, (_, i) => i + 1).map(n => h`<button class="${n === sug ? 'sug' : ''} ${n > free ? 'extra' : ''}" data-do="seat:${n}" aria-label="${n} guest${n === 1 ? '' : 's'}${n > free ? ', more than the free seats' : ''}"><b class="num">${n}</b><small>${n > free ? 'extra chairs' : n === 1 ? 'guest' : 'guests'}</small></button>`)}</div>
      <div class="seatmore"><span>More people</span><span class="step"><button data-do="seatn:-1" aria-label="Fewer">${ic('minus')}</button><b class="num">${m.n}</b><button data-do="seatn:1" aria-label="More">${ic('plus')}</button></span><button class="btn pri" data-do="seat:${m.n}">Start with ${m.n}</button></div>`); }
  if (m.t === 'umenu') return Sheet('Signed in', h`<div class="ucard"><span class="uav lg">${V.me.name[0]}</span><div><b>${V.me.name}</b><span class="dim">${E.ROLES[V.me.role]}${Host.demo ? '' : ' · signs out after ' + (V.settings.lockMin == null ? 10 : V.settings.lockMin) + ' min idle'}</span></div></div>
  <div><h3 class="uh">Screen size on this device</h3>${SizePick()}</div><button class="btn big warn" data-do="lock">${ic('out')}Sign out</button>`);
  if (m.t === 'approve') return Sheet('Manager PIN', h`<p>${m.why}${Host.demo ? ' In this demo the manager PIN is 6666.' : ''}</p>${dots(m.pin.length)}${pad('ap')}`);
  if (m.t === 'void') { const l = m.line; return Sheet(`${l.name}`, h`<p>${l.st === 'new' && !l.acc ? 'The kitchen has not accepted this yet, so you can cancel it.' : `${{ new: 'The kitchen is making this.', ready: 'This is ready.', served: 'This was served.' }[l.st]} Cancelling needs a manager and is recorded.`}</p>${l.qty > 1 ? h`<div class="row"><span class="grow">How many to cancel</span><span class="step"><button data-do="mq:-1" aria-label="One less">${ic('minus')}</button><b class="num">${m.qty}</b><button data-do="mq:1" aria-label="One more">${ic('plus')}</button></span></div>` : ''}<div><h3>Why?</h3><div class="opts">${VOID.map(r => h`<button class="btn warn" data-do="dovoid:${r}">${r}</button>`)}</div></div>`); }
  if (m.t === 'reject') return Sheet(`Reject from ${m.title}`, h`${m.ls.length > 1 ? h`<div><h3>What can’t you make?</h3><div class="opts">${m.ls.map(l => h`<button class="btn big ${m.on.includes(l.id) ? 'on' : ''}" aria-pressed="${String(m.on.includes(l.id))}" data-do="rpick:${l.id}">${l.qty} ${l.name}</button>`)}<button class="btn big" data-do="rall">Everything</button></div></div>` : h`<p>${m.ls[0].qty} × ${m.ls[0].name}</p>`}<div><h3>Why?</h3><div class="opts">${REJECT.map(r => h`<button class="btn big warn" data-do="doreject:${r}">${r}</button>`)}</div></div>`);
  if (m.t === 'who') { const r = U.data[m.src || 'report'], t = r && r.team.find(x => x.id === m.id); if (!t) return ''; const all = sum(r.team, x => x.orders); return Sheet(t.name, h`<div class="kpis num flat"><div>Orders taken<b>${t.orders}</b></div><div>Orders served<b>${t.trips || 0}</b></div><div>Items sold<b>${t.items}</b></div><div>Sales<b>${rs(t.amt)}</b></div></div><p>${t.orders ? `${Math.round(t.orders / Math.max(1, all) * 100)}% of all orders. Average order ${rs(Math.round(t.amt / t.orders / 100) * 100)}.` : 'Took no orders in this period.'}${t.trips ? ` Carried ${t.served} dish${t.served === 1 ? '' : 'es'} to guests${t.helped ? `, ${t.helped} of them for other people’s orders` : ''}.` : ''}</p>${t.dishes.length ? h`<div class="wrap" style="margin:0"><h2>Sold most</h2>${t.dishes.map(([n, q]) => Bar(n, q, t.dishes[0][1], `${q}`))}</div>` : ''}`); }
  if (m.t === 'groups') { const t = V.tables[m.table]; if (!t) return ''; const os = E.ordersAt(V, t.id), used = seatsUsed(t.id);
    return Sheet(t.name, h`<p class="dim">${os.length} group${os.length === 1 ? '' : 's'} at this table · ${Math.min(used, t.seats)} of ${t.seats} seats taken. Each group has its own order and bill.</p><div class="grp-list">${os.map(o => GroupRow(o, `open:o:${o.id}`))}</div>${os.length < E.PARTS.length ? h`<button class="btn pri big wide" data-do="open:t:${t.id}:+">${ic('split')}New group at ${t.name}</button>` : h`<p class="dim">This table has the most groups it can hold.</p>`}`); }
  if (m.t === 'join') { const o = cur(), t = V.tables[m.table]; if (!o || !t) return ''; const there = E.ordersAt(V, t.id).filter(x => x !== o), same = t.id === o.table;
    return Sheet(same ? `Join ${E.label(V, o)} with another group` : `${t.name} is in use`, h`<p class="dim">${same ? 'Both orders go on one bill.' : `Join an order below to share its bill, or seat ${E.label(V, o)} at ${t.name} as a separate group with its own bill.`}</p><div class="grp-list">${there.map(x => GroupRow(x, `domove:${t.id}:${x.id}`, 'Join'))}</div>${!same && there.length < E.PARTS.length ? h`<button class="btn big wide" data-do="domove:${t.id}:apart">${ic('split')}Separate group at ${t.name}</button>` : ''}`); }
  if (m.t === 'move') return Sheet(`Move ${title()} to`, h`<p class="dim">Tap a free table. On a table in use you can join its order or sit as a separate group.</p>${E.areas(V).map(a => Zone(a, 'pick'))}`, true);
  if (m.t === 'disc') return Sheet('Discount', h`<div class="quick">${[5, 10, 15, 20].map(n => h`<button class="btn big" data-do="pct:${n}">${n}%</button>`)}</div><form data-form="disc" class="wrap" style="margin:0;width:100%"><div class="grid2">${inp('amt', 'Or an amount in rupees', '', N)}${inp('why', 'Reason', U.pay.why, 'maxlength="60"')}</div><button class="btn pri big">Apply amount</button></form>${U.pay.disc ? h`<button class="btn" data-do="pct:0">Remove discount</button>` : ''}<p class="dim">Above ${V.settings.maxDiscount}% needs a manager PIN.</p>`);
  if (m.t === 'split') { const p = U.pay, lock = p.parts.length > 0; return Sheet('Split bill', h`<div><h3>Share equally</h3><div class="quick three">${[2, 3, 4].map(n => h`<button class="btn big ${p.share && p.div === n ? 'on' : ''}" data-do="share:${n}">${n} people</button>`)}</div></div>${!lock ? h`<button class="btn big" data-do="byitem:1">Each pays for their own items</button>` : ''}${(p.picks && !lock) || p.share ? h`<button class="btn" data-do="${lock ? 'share:1' : 'byitem:'}">Do not split</button>` : ''}`); }
  if (m.t === 'stock') return Sheet('Sold out today', h`<p class="dim">Tap again to bring it back.</p>${cats().map(c => h`<div><h3>${c.name}</h3><div class="opts">${items().filter(i => i.cat === c.id).map(i => h`<button class="btn ${i.out ? 'on' : ''}" aria-pressed="${String(i.out)}" data-do="out:${i.id}">${i.name}${i.out ? ', sold out' : ''}</button>`)}</div></div>`)}`, true);
  if (m.t === 'bill') { const b = m.bill; return Sheet(b.where, h`${SendBox(b)}${paper(b)}<div class="two"><button class="btn big" data-do="pthis">${ic('print')}Print</button>${can('bill.cancel') && !b.cancelled && V.shift && V.shift.id === b.shift ? h`<button class="btn big warn" data-do="nobill">Cancel bill</button>` : ''}</div>`); }
  const F = (name, form, body, btn, extra) => Sheet(name, h`<form data-form="${form}" class="wrap" style="margin:0;width:100%">${body}<button class="btn pri big">${btn}</button></form>${extra || ''}`);
  if (m.t === 'nobill') return F('Cancel this bill?', 'nobill', h`<p>${m.bill.no}, ${rs(m.bill.total)}. The number stays in your records, marked cancelled. Return the money yourself.</p>${inp('reason', 'Reason', '')}`, 'Cancel bill');
  if (m.t === 'name') return F('Name for the order', 'name', inp('name', 'Customer name', U.names[U.key] || (cur() && cur().name) || '', 'maxlength="40"'), 'Save name');
  if (m.t === 'cash') return F(m.out ? 'Take cash out' : 'Add cash', 'cash', h`${inp('amt', 'Amount in rupees', '', N)}${inp('why', 'What for', '', `placeholder="${m.out ? 'Milk, gas, wages' : 'More change'}"`)}`, m.out ? 'Take cash out' : 'Add cash');
  if (m.t === 'medit') {
    const i = V.items[m.id] || { code: '', name: '', alt: '', desc: '', cat: (V.cats[U.mcat] || cats()[0]).id, price: 0, veg: 'v', groups: [] }, pic = m.photo != null ? m.photo : i.photo ? Host.photos(i) : '', gs = [...i.groups, {}];
    return F(m.id ? 'Edit item' : 'Add item', 'item', h`${inp('name', 'Name', i.name)}<div class="grid2">${inp('price', 'Price in rupees', m.id ? i.price / 100 : '', 'inputmode="decimal"')}${sel('veg', 'Type', i.veg, [['v', 'Vegetarian'], ['n', 'Non-vegetarian'], ['e', 'Contains egg']])}</div>
    <div class="row">${pic ? h`<img class="ph" src="${pic}" alt="Photo of the item">` : ''}<label class="btn">${pic ? 'Change photo' : 'Add photo'}<input type="file" id="photo" accept="image/*" class="gone"></label>${pic ? h`<button type="button" class="btn warn" data-do="nophoto">Remove photo</button>` : ''}</div>
    ${!m.more ? h`<button type="button" class="btn" data-k="mb" data-do="mmore">Description, sizes and extras</button>` : ''}<div class="wrap" data-k="mw" style="margin:0" ${!m.more && raw('hidden')}>${inp('desc', 'Description for customers', i.desc || '', 'maxlength="160"')}
    ${gs.map((g, n) => h`<div class="box soft"><div class="grid2">${inp('gn' + n, n < i.groups.length ? 'Choice' : 'Add a choice', g.name || '', 'placeholder="Size"')}${sel('gt' + n, 'Customer picks', g.min ? 'one' : g.max > 1 ? 'many' : g.name ? 'maybe' : 'one', [['one', 'One, always'], ['maybe', 'One, if they want'], ['many', 'As many as they want']])}</div>${inp('go' + n, 'Options, with any extra price', (g.opts || []).map(o => o.name + (o.price ? ` +${o.price / 100}` : '')).join(', '), 'placeholder="Regular, Large +50"')}</div>`)}
    <div class="grid2">${sel('cat', 'Category', i.cat, cats().map(c => [c.id, c.name]))}${inp('code', 'Counter code (blank picks one)', i.code, 'maxlength="6"')}${inp('alt', 'Name in the kitchen’s language', i.alt)}</div></div>`, 'Save item', m.id && h`<button class="btn warn" data-do="rmitem">Remove from menu</button>`);
  }
  if (m.t === 'cat') { const c = V.cats[m.id] || { name: '', stn: 'Kitchen' }, st = [...new Set([...cats().map(x => x.stn), 'Kitchen'])]; return F(m.id ? 'Edit category' : 'Add category', 'cat', h`<div class="grid2">${inp('name', 'Name', c.name, 'maxlength="24"')}${sel('stn', 'Made in', c.stn, st.map(x => [x, x]))}</div>`, 'Save category', m.id && h`<button class="btn warn" data-do="rmcat">Remove category</button>`); }
  if (m.t === 'web') { const w = V.web; return F('Connect website', 'web', h`<p>The person who runs the website gives you this link. Every menu change is then sent there.</p>${inp('url', 'Website menu link', w.url, 'inputmode="url" placeholder="https://"')}${w.key ? h`<label class="f">Secret key, for the website only<input readonly value="${w.key}" id="f-key"></label>` : h`<p class="dim">After you save, open this again to copy the secret key for the website.</p>`}`, 'Save link'); }
  if (m.t === 'tedit') { const t = V.tables[m.id] || { name: '', area: (U.lay && U.lay.area) || E.areas(V)[0] || 'Main hall', seats: 4 }; return F(m.id ? 'Edit table' : 'Add table', 'table', h`<div class="grid2">${inp('name', 'Name', t.name, 'maxlength="8"')}${inp('seats', 'Seats', t.seats, N)}${inp('area', 'Area', t.area, 'maxlength="24" list="arealist"')}${sel('shape', 'Shape', E.size(t).shape, Object.entries(E.SHAPES))}</div><datalist id="arealist">${E.areas(V).map(a => h`<option value="${a}">`)}</datalist><p class="dim">A new area starts its own floor plan. Arrange it in Tables.</p>`, 'Save table', m.id && h`<button class="btn warn" data-do="rmtable">Remove table</button>`); }
  if (m.t === 'copydir') { const c = V.copy || {}, sp = c.spots || []; return F('Backup folder', 'copydir', h`<p>A folder that Google Drive for desktop keeps in sync. Every daily backup is saved there and goes to Google Drive by itself.</p>${sp.length ? h`<div class="spots">${sp.map((s, i) => h`<button type="button" class="btn ${m.dir === s.dir ? 'on' : ''}" data-do="copyspot:${i}">${ic('cloud')}<span><b>${s.label}</b><small>${s.dir}</small></span></button>`)}</div>` : h`<p class="dim">Google Drive was not found on this computer. Install Google Drive for desktop, sign in, then come back here.</p>`}${inp('dir', 'Folder path', m.dir === undefined ? c.dir : m.dir, 'placeholder="G:\\My Drive\\Kaaya POS backups" spellcheck="false"')}`, 'Save folder', c.dir ? h`<button class="btn warn" data-do="copyoff">Stop copying to Google Drive</button>` : ''); }
  if (m.t === 'mail') { const c = V.mail || {}; return F('Weekly report by email', 'mail', h`<p>The report is sent from the cafe's Gmail. In that Google account: Security, turn on 2-Step Verification, then App passwords: make one named Kaaya POS and paste it here.</p>
    ${inp('to', 'Send the report to (up to 5, with commas)', (c.to || []).join(', '), 'inputmode="email" placeholder="owner@gmail.com" spellcheck="false"')}
    <div class="grid2">${inp('user', 'Send from (the cafe’s Gmail)', c.user || '', 'inputmode="email" placeholder="cafe@gmail.com" spellcheck="false"')}${inp('pass', c.pass ? 'App password (saved; type to change)' : 'App password (16 letters)', '', 'type="password" autocomplete="new-password" spellcheck="false"')}</div>
    <div class="grid2">${inp('host', 'Mail server', c.host || 'smtp.gmail.com', 'spellcheck="false"')}${inp('port', 'Port', c.port || 465, 'inputmode="numeric"')}</div>`, 'Save', c.on ? h`<button class="btn warn" data-do="mailoff">Stop the weekly email</button>` : ''); }
  if (m.t === 'rename') return F(`Rename ${U.lay.area}`, 'rename', inp('name', 'Area name', U.lay.area, 'maxlength="24"'), 'Save name');
  if (m.t === 'import') {
    const r = m.res, n = r.added + r.updated, chip = (t, v, c) => h`<div class="ichip ${v ? c || '' : ''}"><b class="num">${v}</b>${t}</div>`;
    return Sheet('Check before importing', h`<p class="fname">${ic('doc')}<b>${m.name}</b><span class="dim">${r.rows} rows</span></p>
    <div class="ichips">${chip('New', r.added, 'ok')}${chip('Changed', r.updated, 'ch')}${chip('No change', r.same)}${m.kind === 'bills' ? chip('Already saved', r.skipped) : ''}${r.cats ? chip('New categories', r.cats, 'ch') : ''}</div>
    ${r.errors.length ? h`<div class="ierr"><b>${r.errors.length >= 200 ? 'Over 200' : r.errors.length} row${r.errors.length === 1 ? '' : 's'} to fix. Nothing was imported.</b><ul>${r.errors.slice(0, 60).map(e => h`<li><span>Row ${e.line}</span>${e.msg}</li>`)}</ul></div>` : n ? h`<button class="btn pri big" data-do="doimport">Import ${n} ${{ menu: 'menu items', guests: 'guests', bills: 'bills' }[m.kind]}</button>` : h`<p class="dim">Nothing new in this file.</p>`}`);
  }
  if (m.t === 'restore') {
    const r = m.res, c = r.counts;
    return Sheet('Restore this backup?', h`<div class="rcard"><b>${r.cafe}</b><span class="dim">${r.made ? 'Made ' + new Date(r.made).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : m.name}</span></div>
    <div class="kpis small num">${[['Menu items', c.items], ['Guests', c.guests], ['Bills', c.bills], ['Staff', c.staff]].map(([t, v]) => h`<div>${t}<b>${v}</b></div>`)}</div>
    <p class="warnp">Everything on this POS is replaced. A copy of the current data is saved first${Host.demo ? '' : ', and everyone signs in again'}.</p><button class="btn warn big" data-do="dorestore">${m.sure ? 'Tap again to replace all data' : 'Replace all data'}</button>`);
  }
  if (m.t === 'cust') {
    const c = (U.data.custs || []).find(x => x.phone === m.phone) || { phone: m.phone, name: '', points: 0, visits: 0, spent: 0, last: 0, first: 0 };
    return Sheet(c.name || mob(c.phone), h`<div class="gcard"><span class="gav lg">${(c.name || '#')[0].toUpperCase()}</span><div><b>${c.name || 'No name yet'}${c.off ? h` <i class="tag">Inactive</i>` : ''}</b><span class="dim num">+91 ${mob(c.phone)}</span></div></div>
    <div class="kpis small num"><div>Visits<b>${c.visits}</b></div><div>Spent<b>${rs(c.spent)}</b></div><div>First visit<b>${c.first ? date(c.first) : '–'}</b></div><div>Last visit<b>${c.last ? date(c.last) : '–'}</b></div></div>
    ${can('cust.save') ? h`<form data-form="cust" class="row" style="align-items:flex-end;gap:10px"><label class="f grow">Name<input name="name" value="${c.name}" maxlength="40" autocomplete="off" autocapitalize="words" data-kind="name" placeholder="Guest's name"></label><button class="btn pri">Save name</button></form>` : ''}
    <h2 style="margin-top:6px">Bills</h2>${m.bills == null ? h`<p class="dim">Loading bills…</p>` : m.bills.length ? h`<div class="cbills">${m.bills.map(BillRow)}</div>${owns() ? '' : h`<p class="dim">Managers see the last 7 days of bills.</p>`}` : h`<p class="dim">${owns() ? 'No bills with this number yet.' : 'No bills in the last 7 days.'}</p>`}
    ${owns() ? h`<button class="btn ${c.off ? '' : 'warn'}" data-do="custoff:${c.off ? 0 : 1}">${c.off ? 'Make active' : 'Make inactive'}</button>` : ''}`, true);
  }
  if (m.t === 'person') { const s = V.staff.find(x => x.id === m.id) || { name: '', role: 'waiter' }; return F(s.off ? `Make ${s.name} active again` : m.id ? 'Edit person' : 'Add person', 'person', h`<div class="grid2">${inp('name', 'Name', s.name, 'maxlength="30" autocapitalize="words" data-kind="name"')}${sel('role', 'Works as', s.role, Object.entries(E.ROLES).map(([k, n]) => [k, `${n}: ${CANDO[k].toLowerCase()}`]))}${inp('pin', m.id && !s.off ? 'New PIN (blank keeps the old one)' : '4-digit PIN', '', `inputmode="numeric" maxlength="4" pattern="[0-9]{4}" data-kind="pin" ${s.off ? 'required' : ''}`)}</div>`, s.off ? 'Make active' : 'Save person', m.id && m.id !== V.me.id && !s.off && h`<button class="btn warn" data-do="offperson">Make ${s.name} inactive</button><p class="dim">Their PIN stops working. Their bills stay.</p>`); }
  return '';
}

/* ---------- drawing ---------- */
const ALLOW = { kitchen: ['kitchen'], waiter: ['floor', 'order', 'mine'], cashier: ['floor', 'order', 'pay', 'done', 'bills', 'drawer', 'board', 'owner', 'guest'] }, mayOpen = s => Host.demo && s === 'guest' || !ALLOW[V.me.role] || ALLOW[V.me.role].includes(s);
function nav() {
  const r = V.me.role, rd = orders().filter(o => o.lines.some(l => l.st === 'ready')).length, tabs = [];
  if (r === 'kitchen') return U.screen === 'guest' ? h`<header id="top"><b>${V.settings.name}</b><nav></nav><button class="btn" data-do="go:kitchen">Back to kitchen</button></header>` : '';
  tabs.push(['floor', h`Tables${rd ? h`<em class="num">${rd}</em>` : ''}`]); if (r === 'waiter') tabs.push(['mine', 'My orders']); if (boss()) tabs.push(['kitchen', 'Kitchen']); if (sells() && !boss()) tabs.push(['bills', 'Bills']); if ((can('item.save') || can('item.stock')) && !boss()) tabs.push(['owner', 'Menu']); if (sells() && drawer()) tabs.push(['drawer', h`Drawer${!V.shift ? h`<em class="num off">closed</em>` : ''}`]); if (boss()) tabs.push(['owner', 'Manage']);
  const on = { order: 'floor', pay: 'floor', done: 'floor', board: boss() ? 'owner' : 'bills', bills: boss() ? 'owner' : 'bills', guest: can('item.save') || can('item.stock') ? 'owner' : '' }[U.screen] || U.screen;
  return h`<header id="top" class="${on === 'kitchen' || on === 'board' ? 'dk' : ''}"><img class="brand-mark" src="img/kaaya-mark.png" alt="" width="40" height="40"><b>${V.settings.name}</b><nav aria-label="Screens">${tabs.length > 1 && tabs.map(([k, n]) => h`<button class="${on === k ? 'on' : ''}" ${on === k && raw('aria-current="page"')} data-do="go:${k}">${n}</button>`)}</nav>${(() => { const n = nextList().length; return h`<button class="btn icon nbell ${n ? 'has' : ''} ${Date.now() - bellPing < 2000 ? 'ping' : ''}" data-do="nextshow" aria-label="Do next: ${n ? n + ' waiting' : 'nothing waiting'}" title="Do next">${ic('bell')}${n ? h`<em class="num">${n}</em>` : ''}</button>`; })()}<button class="btn ubtn" data-do="umenu" aria-label="${V.me.name}, ${E.ROLES[V.me.role]}. Screen size and sign out"><span class="uav">${V.me.name[0]}</span><span class="un"><b>${V.me.name}</b><small>${E.ROLES[V.me.role]}</small></span></button></header>`;
}
const Switch = (on, act, label) => h`<button class="sw ${on ? 'on' : ''}" role="switch" aria-checked="${String(on)}" aria-label="${label}" data-do="${act}"><i></i></button>`;
/* monthly report: the month at a glance, to print or hand to the accountant */
const ym0 = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const thisMonth = () => ym0(new Date(now()));
const monthList = () => { const d = new Date(now()); return Array.from({ length: 36 }, (_, i) => { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); return [ym0(x), `${Data.MONTHS[x.getMonth()]} ${x.getFullYear()}`]; }); };
const MonthPick = (id, val, all) => h`<select id="${id}" class="mpick" aria-label="Month">${all ? h`<option value="" ${!val && raw('selected')}>All bills</option>` : ''}${monthList().map(([v, n]) => h`<option value="${v}" ${v === val && raw('selected')}>${n}</option>`)}</select>`;
const dayName = d => new Date(d + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
function Report() {
  const ym = U.ym || thisMonth(), r = U.data.month && U.data.month.ym === ym ? U.data.month : null, l = monthList(), i = l.findIndex(x => x[0] === ym), off = !r || !r.total.bills;
  const head = Head('Monthly report', r ? r.title : '', h`<button class="btn" data-do="mdl:month" ${off && raw('disabled')}>${ic('down')}Day-wise CSV</button><button class="btn" data-do="mdl:monthitems" ${off && raw('disabled')}>${ic('down')}Items CSV</button><button class="btn pri" data-do="mprint" ${off && raw('disabled')}>${ic('print')}Print</button>`);
  const bar = h`<div class="mbar"><button class="btn icon" data-do="ym:1" aria-label="Earlier month" ${i >= l.length - 1 && raw('disabled')}>${ic('back')}</button>${MonthPick('rym', ym)}<button class="btn icon fwd" data-do="ym:-1" aria-label="Later month" ${i <= 0 && raw('disabled')}>${ic('back')}</button></div>`;
  if (!r) return h`${head}${bar}<p class="dim">Loading…</p>`;
  const t = r.total, pv = r.prev, ch = pv && pv.total ? Math.round((t.total - pv.total) / pv.total * 100) : null, today = E.dayKey(now());
  const stats = h`<div class="stats">${Stat('Net sales', rs(t.total), 'ready', ch == null ? 'with GST, after discounts' : `${ch >= 0 ? '+' : ''}${ch}% on last month`)}${Stat('Bills', t.bills, 'bill', `${r.open} day${r.open === 1 ? '' : 's'} open`)}${Stat('Average bill', t.bills ? rs(Math.round(t.total / t.bills / 100) * 100) : '–', 'bill', `${t.guests} guests`)}${Stat('GST', rs(t.cgst + t.sgst), 'cook', `on ${rs(t.taxable)} taxable`)}</div>`;
  if (off) return h`${head}${bar}${stats}<p class="dim">No bills in ${r.title}.</p>`;
  const days = r.days.filter(d => d.day <= today && (d.bills || d.cancelled)), M = v => h`<td class="num">${v ? rs(v) : '–'}</td>`;
  const items = U.ritems ? r.items : r.items.slice(0, 15), pays = [['Cash', t.cash], ['UPI', t.upi], ['Card', t.card]], types = [['Dine in', r.types.dine], ['Takeaway', r.types.take], ['Delivery', r.types.deliver]].filter(x => x[1].n);
  return h`${head}${bar}${stats}
  <div class="box"><h2>Day by day</h2><div class="rtab"><table><thead><tr><th>Date</th><th>Bills</th><th>Gross</th><th>Discount</th><th>GST</th><th>Net sales</th><th>Cash</th><th>UPI</th><th>Card</th></tr></thead>
  <tbody>${days.map(d => h`<tr class="${d.bills ? '' : 'z'} ${d.day === r.best ? 'top' : ''}"><td>${dayName(d.day)}${d.day === r.best ? h` <i class="tag ok">Best</i>` : ''}</td><td class="num">${d.bills || '–'}</td>${M(d.sub)}${M(d.disc)}${M(d.cgst + d.sgst)}<td class="num"><b>${d.total ? rs(d.total) : '–'}</b></td>${M(d.cash)}${M(d.upi)}${M(d.card)}</tr>`)}</tbody>
  <tfoot><tr><td>Total</td><td class="num">${t.bills}</td>${M(t.sub)}${M(t.disc)}${M(t.cgst + t.sgst)}<td class="num">${rs(t.total)}</td>${M(t.cash)}${M(t.upi)}${M(t.card)}</tr></tfoot></table></div>
  ${t.cancelled ? h`<p class="dim">${t.cancelled} cancelled bill${t.cancelled === 1 ? '' : 's'} (${rs(t.cancelledAmt)}) not counted.</p>` : ''}</div>
  <div class="cols"><div class="box"><h2>Payments</h2>${pays.map(([n, v]) => Bar(n, v, t.total, `${rs(v)} · ${pct(v, t.total)}%`))}</div>
  <div class="box"><h2>Order types</h2>${types.map(([n, x]) => Bar(n, x.amt, t.total, `${x.n} bills · ${rs(x.amt)}`))}</div></div>
  <div class="cols"><div class="box"><h2>Categories</h2>${r.cats.map(c => Bar(c.name, c.amt, r.cats[0].amt, `${c.qty} sold · ${rs(c.amt)}`))}</div>
  <div class="box"><h2>Items sold</h2><div class="rtab"><table class="items"><thead><tr><th>Item</th><th>Qty</th><th>Sales</th><th>Share</th></tr></thead><tbody>${items.map(x => h`<tr><td>${x.name}<small>${x.cat}</small></td><td class="num">${x.qty}</td><td class="num">${rs(x.amt)}</td><td class="num">${pct(x.amt, t.sub)}%</td></tr>`)}</tbody></table></div>
  ${r.items.length > 15 ? h`<button class="btn" data-do="ritems">${U.ritems ? 'Show top 15' : `Show all ${r.items.length} items`}</button>` : ''}</div></div>`;
}
// The printed report: A4, black on white, every number the accountant asks for.
function ReportPaper(r) {
  const s = V.settings, t = r.total, R = v => h`<td>${(v / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>`;
  return h`<div class="rdoc"><header><div><h1>${s.name}</h1><p>${[s.address, s.phone && 'Phone ' + s.phone, s.gstin && 'GSTIN ' + s.gstin].filter(Boolean).join(' · ')}</p></div><div class="rt"><h2>Sales report</h2><p>${r.title}</p></div></header>
  <table class="rsum"><tr><td>Net sales<b>${rs(t.total)}</b></td><td>Bills<b>${t.bills}</b></td><td>Average bill<b>${rs(Math.round(t.total / t.bills / 100) * 100)}</b></td><td>Guests<b>${t.guests}</b></td><td>Items sold<b>${t.sold}</b></td></tr>
  <tr><td>Gross sales<b>${rs(t.sub)}</b></td><td>Discounts<b>${rs(t.disc)}</b></td><td>Taxable value<b>${rs(t.taxable)}</b><small>Round off ${rs(t.round)}</small></td><td>CGST + SGST<b>${rs(t.cgst + t.sgst)}</b></td><td>Cancelled bills<b>${t.cancelled ? `${t.cancelled} · ${rs(t.cancelledAmt)}` : 'None'}</b></td></tr></table>
  <h3>Day by day <i>₹</i></h3><table class="days"><thead><tr><th>Date</th><th>Bills</th><th>Gross</th><th>Discount</th><th>CGST</th><th>SGST</th><th>Net sales</th><th>Cash</th><th>UPI</th><th>Card</th></tr></thead>
  <tbody>${r.days.filter(d => d.bills).map(d => h`<tr><td>${dayName(d.day)}</td><td>${d.bills}</td>${R(d.sub)}${R(d.disc)}${R(d.cgst)}${R(d.sgst)}${R(d.total)}${R(d.cash)}${R(d.upi)}${R(d.card)}</tr>`)}</tbody>
  <tfoot><tr><td>Total</td><td>${t.bills}</td>${R(t.sub)}${R(t.disc)}${R(t.cgst)}${R(t.sgst)}${R(t.total)}${R(t.cash)}${R(t.upi)}${R(t.card)}</tr></tfoot></table>
  <div class="two"><div><h3>Payments</h3><table><tbody>${[['Cash', t.cash], ['UPI', t.upi], ['Card', t.card]].map(([n, v]) => h`<tr><td>${n}</td>${R(v)}<td>${pct(v, t.total)}%</td></tr>`)}</tbody></table></div>
  <div><h3>Order types</h3><table><tbody>${[['Dine in', r.types.dine], ['Takeaway', r.types.take], ['Delivery', r.types.deliver]].map(([n, x]) => h`<tr><td>${n}</td><td>${x.n} bills</td>${R(x.amt)}</tr>`)}</tbody></table></div></div>
  <h3>Categories <i>₹</i></h3><table><thead><tr><th>Category</th><th>Qty</th><th>Sales</th><th>Share</th></tr></thead><tbody>${r.cats.map(c => h`<tr><td>${c.name}</td><td>${c.qty}</td>${R(c.amt)}<td>${pct(c.amt, t.sub)}%</td></tr>`)}</tbody></table>
  <h3>Items sold <i>₹</i></h3><table><thead><tr><th>Item</th><th>Category</th><th>Qty</th><th>Sales</th><th>Share</th></tr></thead><tbody>${r.items.map(x => h`<tr><td>${x.name}</td><td>${x.cat}</td><td>${x.qty}</td>${R(x.amt)}<td>${pct(x.amt, t.sub)}%</td></tr>`)}</tbody></table>
  <footer>Printed ${new Date(now()).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} by ${V.me.name}. Net sales include GST and round off, after discounts. Cancelled bills are not counted.</footer></div>`;
}

/* backup and import: the owner's files */
// A daily copy (.json.gz) is sent squeezed, as base64: a year of bills stays a few MB
const b64 = f => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = bad; r.readAsDataURL(f); });
async function pickFile(kind, f) {
  const gz = kind === 'backup' && /\.json\.gz$/i.test(f.name);
  if (f.size > (gz ? 100e6 : 30e6)) return toast(`The file is too big. The limit is ${gz ? 100 : 30} MB.`, true);
  if (kind === 'backup' ? !gz && !/\.json$/i.test(f.name) : !/\.csv$/i.test(f.name) && !/csv/i.test(f.type)) return toast(kind === 'backup' ? 'Choose a backup file ending in .json or .json.gz.' : 'Choose a .csv file. In Excel use File, Save as, CSV UTF-8.', true);
  let text; try { text = gz ? await b64(f) : await f.text(); } catch { return toast('This file could not be read.', true); }
  if (kind === 'backup') { const file = gz ? { gz: text } : { text }; run('data.restore', { ...file, dry: true }, r => { U.modal = { t: 'restore', name: f.name, file, res: r }; }); }
  else run('data.import', { kind, text, dry: true }, r => { U.modal = { t: 'import', kind, name: f.name, text, res: r }; });
}
function DataTab() {
  const row = (icn, t, sub, act) => h`<div class="drow"><span class="dic">${ic(icn)}</span><span class="grow"><b>${t}</b><small>${sub}</small></span><span class="dact">${act}</span></div>`;
  const get = w => h`<button class="btn" data-do="dl:${w}">${ic('down')}Download</button>`, put = (kind, accept) => h`<label class="btn">${ic('up')}Choose file<input type="file" data-imp="${kind}" accept="${accept}" hidden></label>`;
  return h`${Head('Backup & import', 'Files open in Excel or Google Sheets.')}${CopyBox(row)}
  <div class="box"><h2>Download</h2>
  ${row('db', 'Full backup', 'Everything, to restore later. Keep a copy off this computer.', get('backup'))}
  ${row('cutlery', 'Menu', 'Codes, names, categories and prices.', get('menu'))}
  ${row('guest', 'Customers', 'Mobile, name, visits and spending.', get('guests'))}
  ${row('receipt', 'Bills', 'Every bill with its items, GST and payments.', h`${MonthPick('bym', U.bym === undefined ? thisMonth() : U.bym, true)}${get('bills')}`)}</div>
  <div class="box"><h2>Import from CSV</h2><p class="dim">Use the same columns as the downloads. Every row is checked first, and nothing is deleted.</p>
  ${row('cutlery', 'Menu', 'Matched by code, then by name.', put('menu', '.csv,text/csv'))}
  ${row('guest', 'Customers', 'Matched by mobile number.', put('guests', '.csv,text/csv'))}
  ${row('receipt', 'Bills', 'Bills already saved are skipped.', put('bills', '.csv,text/csv'))}</div>
  <div class="box"><h2>Restore a backup</h2>
  ${row('undo', 'Replace all data', `From a full backup file (.json) or a daily copy (.json.gz). Everything comes back as it was on that date${Host.demo ? '' : ', and a copy of the current data is saved first'}.`, put('backup', '.json,.gz,application/json,application/gzip'))}</div>`;
}
// The weekly report by email: sent by the counter computer every Monday morning
function MailBox() {
  const c = V.mail, top = h`<h2>${ic('doc')}Weekly report by email</h2>`;
  if (!c) return h`<div class="box cbox">${top}<p class="dim">Every Monday the counter computer (CafePOS) emails last week's sales to the owner as a PDF. This online test version does not send email.</p></div>`;
  if (c.demo) return h`<div class="box cbox">${top}<p class="dim">The demo does not send email.</p></div>`;
  const nx = c.next ? new Date(c.next).toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  const [tone, icn, msg] = c.error ? ['bad', 'x', `Not sent: ${c.error}`] : c.busy ? ['', 'clock', 'Sending the report now…'] : c.last && c.last.at ? ['ok', 'check', `Sent ${when(c.last.at)}: ${c.last.title}, to ${c.last.to}${c.last.pdf ? '' : ' (without the PDF)'}`] : c.on ? ['', 'clock', `The first report goes on ${nx}.`] : ['warn', 'note', 'Not set up.'];
  return h`<div class="box cbox">${top}<div class="cstat ${tone}">${ic(icn)}<span>${msg}</span></div>
  ${c.on ? h`<div class="drow"><span class="dic">${ic('guest')}</span><span class="grow"><b>${c.to.join(', ')}</b><small>Every Monday at 9 am${nx ? `. Next: ${nx}` : ''}. Sent from ${c.user}.</small></span><span class="dact"><button class="btn" data-do="mailset">Change</button><button class="btn pri" data-do="mailsend" ${c.busy && raw('disabled')}>${ic('send')}Send last week now</button></span></div>`
    : h`<div class="drow"><span class="dic">${ic('guest')}</span><span class="grow"><b>Get last week's sales every Monday</b><small>A PDF with sales, days, payments, best sellers and the team. If the computer is off on Monday, it goes when it starts.</small></span><span class="dact"><button class="btn pri" data-do="mailset">Set up</button></span></div>`}</div>`;
}
const mb = n => n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
// The daily backup copy: made by the counter computer, sent to a folder that Google Drive syncs
function CopyBox(row) {
  const c = V.copy, top = h`<h2>${ic('cloud')}Daily backup to Google Drive</h2>`;
  if (!c) return h`<div class="box cbox">${top}<p class="dim">The counter computer (CafePOS) saves a full backup every day and copies it to Google Drive. This online test version keeps its data with Cloudflare instead.</p></div>`;
  if (c.demo) return h`<div class="box cbox">${top}<p class="dim">The demo keeps no backups: its sample data starts fresh each time.</p></div>`;
  const [tone, icn, msg] = c.error ? ['bad', 'x', c.error] : c.busy ? ['', 'clock', 'Making a copy now…'] : c.last ? ['ok', 'check', h`Last copy ${when(c.last.at)} · ${c.last.file} · ${mb(c.last.size)}`] : c.dir ? ['', 'clock', 'The first copy is being made.'] : ['warn', 'note', 'Not set up: backups stay on this computer only. If it breaks or is stolen, the data is lost.'];
  return h`<div class="box cbox">${top}<div class="cstat ${tone}">${ic(icn)}<span>${msg}</span></div>
  ${c.dir ? row('db', 'Folder', c.dir, h`<button class="btn" data-do="copyset">Change</button><button class="btn pri" data-do="copynow" ${c.busy && raw('disabled')}>${ic('up')}Copy now</button>`)
    : row('db', 'Choose the Google Drive folder', 'Install Google Drive for desktop on this computer and sign in with the cafe’s Google account first.', h`<button class="btn pri" data-do="copyset">Set up</button>`)}
  <p class="dim">One file a day, updated every hour while the cafe works, and at every shift close. The last 30 days are kept, then one per month for 3 years. If the data is ever lost, choose any of these files in Restore a backup below: everything comes back as it was on that date.</p></div>`;
}

const PAGES = { dash: Dash, orders: Orders, guests: Guests, master: Master, menu: MenuToday, tables: TablesTab, staff: StaffTab, access: Access, analytics: Analytics, report: () => h`${Report()}${MailBox()}`, data: DataTab, log: LogTab, settings: SettingsTab };
const SCREENS = { floor: Floor, mine: Mine, order: Order, pay: Pay, done: Done, kitchen: Kitchen, board: Board, bills: Bills, guest: Guest, drawer: Drawer, owner: Owner };
/* Kitchen board: tickets pack like a wall of notes, each into the column that frees up first, so short tickets leave no
   gaps. Oldest stays first. Re-packs when tickets change, the screen turns, or the text size changes. */
const RAIL_ROW = 2, RAIL_GAP = 14, railSeen = new WeakSet(), railWatch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => packRail()) : null;
function packRail() {
  const r = document.querySelector('.rail'); if (!r) return;
  if (railWatch && !railSeen.has(r)) { railSeen.add(r); railWatch.observe(r); }
  for (const t of r.children) { if (railWatch && !railSeen.has(t)) { railSeen.add(t); railWatch.observe(t); } const n = 'span ' + Math.max(1, Math.ceil((t.offsetHeight + RAIL_GAP) / RAIL_ROW)); if (t.style.gridRowEnd !== n) t.style.gridRowEnd = n; }
}
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => packRail());
function draw() {
  const strip = Host.strip ? Host.strip(V, U.screen === 'guest') : '';
  if (!V) { paint(root, h`${strip}<main>${Login()}</main><div id="modal">${U.modal && U.modal.t === 'zoom' ? Modal() : ''}</div>`); return; }
  if (!SCREENS[U.screen] || !mayOpen(U.screen)) U.screen = V.me.role === 'kitchen' ? 'kitchen' : 'floor';
  if (U.screen === 'order' && (!U.key || (U.key[0] === 'o' && !cur()) || (U.key[0] === 't' && !V.tables[kp().id]))) U.screen = 'floor';
  if (V.me.role !== 'kitchen' && !V.cats[U.cat]) U.cat = cats()[0]?.id || null;
  const body = SCREENS[U.screen]();
  paint(root, h`${strip}${nav()}${!linked ? h`<div id="net">No connection to the counter computer. Trying again. Do not close this screen.</div>` : ''}<main data-k="${U.screen}">${body}</main><div id="rpop">${ReadyPop()}</div><div id="modal">${Modal()}</div>`);
  packRail();
  const ph = $('#phone'); if (ph && U.pay && document.activeElement !== ph) ph.value = U.pay.phone;
  const cn = $('#cname'); if (cn && U.pay && document.activeElement !== cn) cn.value = U.pay.name;
}
function onState(s) {
  const first = !V; V = s; busy = false; if (!s) { Object.assign(U, { screen: '', key: null, modal: null, pay: null, done: null, side: false, pin: '', data: {}, closed: null, count: null, lay: null }); seen = null; draw(); return; }
  clockSkew = Host.demo ? 0 : s.now - Date.now(); if (first && store.get('who') !== s.me.id) { store.set('who', s.me.id); }
  if (first) { U.drafts = store.get('drafts.' + s.me.id, {}); if (!Host.demo && stale(s)) { V = null; Host.logout(); return; } used(); }
  const kots = new Set(), rd = new Set(); orders().forEach(o => o.lines.forEach(l => { const mine = !U.station || l.stn === U.station; if (l.st === 'new' && mine) kots.add(l.id); if (l.st === 'void' && !l.ack && mine) kots.add('x' + l.id); if (l.st === 'ready') rd.add(l.id); if (l.tell) rd.add('t' + l.id); }));
  if (seen && U.sound) { if (U.screen === 'kitchen' && [...kots].some(k => !seen.kots.has(k))) beep([880, 1175, 880]); else if (V.me.role !== 'kitchen' && !boss() && orders().some(o => o.lines.some(l => (l.st === 'ready' && alertsMe(o, l) && !seen.rd.has(l.id)) || (l.tell && !seen.rd.has('t' + l.id))))) { beep([660, 880]); } }
  if (seen && V.me.role !== 'kitchen' && !boss() && U.screen !== 'kitchen') { const fresh = myFresh(seen.rd); if (fresh.length) popReady(fresh); }
  if (seen && U.screen === 'kitchen' && [...kots].some(k => k[0] !== 'x' && !seen.kots.has(k))) toast('New order', 'sent');
  seen = { kots, rd };
  if (U.screen === 'owner' && U.tab === 'guests' && U.cv !== s.custVer) refresh();
  draw();
}

/* ---------- actions ---------- */
const go = s => { if (s === 'owner' && !boss()) U.tab = 'master'; U.screen = s; U.modal = null; U.side = false; U.q = ''; if (s === 'floor') { U.key = null; U.pay = U.done = null; } draw(); refresh(); };
const digit = (s, k, max) => k === 'clear' ? '' : k === 'del' ? s.slice(0, -1) : (s + k).slice(0, max);
const m = () => U.modal;
const ACT = {
  async tlogin(p) { U.pin = ''; try { await Host.login(p); U.testers = undefined; } catch (e) { toast(e.message, true); } },
  async pin(k) { U.pin = digit(U.pin, k, 4); draw(); if (U.pin.length === 4) { const p = U.pin; try { await Host.login(p); U.testers = undefined; } catch (e) { toast(e.message, true); } U.pin = ''; } },
  ap(k) { m().pin = digit(m().pin, k, 4); if (m().pin.length === 4) m().go(m().pin); },
  lock() { Host.logout(); }, go, toastAct() { const f = toast.act; $('#toast').className = ''; toast.act = null; if (f) f(); }, shut() { U.modal = null; }, stay() {},
  open(k, id, p) {
    const key = [k, id, p].filter(Boolean).join(':');   // a new table, or a new group at a shared one: first ask how many guests
    if (k === 't' && V.tables[id] && !U.drafts[key] && !U.guests[key] && (p === '+' || !E.ordersAt(V, id).length)) { const t = V.tables[id], free = p === '+' ? Math.max(0, t.seats - seatsUsed(id)) : t.seats; U.modal = { t: 'seats', table: id, p: p || '', n: Math.min(60, Math.max(13, free + 3)) }; return; }
    U.key = key; U.screen = 'order'; U.q = ''; U.side = false; U.modal = null;
  },
  seat(n) { const m = U.modal; if (!m || m.t !== 'seats') return; const key = ['t', m.table, m.p].filter(Boolean).join(':'); U.guests[key] = Math.min(60, Math.max(1, Number(n) || 1)); U.key = key; U.screen = 'order'; U.q = ''; U.side = false; U.modal = null; },
  seatn(d) { const m = U.modal; if (m && m.t === 'seats') m.n = Math.min(60, Math.max(1, m.n + Number(d))); },
  nextshow() { U.modal = { t: 'next' }; },
  popaway() { popAway(); },
  popserve(id) { if (V.orders[id]) ACT.serve(id); }, groups(t) { U.modal = { t: 'groups', table: t }; }, deliver() { const to = U.key === 'n:deliver' ? 'n:take' : 'n:deliver', d = draft(); setDraft([]); U.names[to] = U.names[U.key]; U.key = to; setDraft(d); }, new(t) { U.key = 'n:' + t; U.screen = 'order'; U.q = ''; }, cat(c) { U.cat = c; U.q = ''; const q = $('#q'); if (q) q.value = ''; const el = $('.items'); if (el) el.scrollTop = 0; },
  tap(id) { tap(V.items[id]); }, side() { U.side = !U.side; },
  guest(n) {   // a sent order saves the new number by itself, a moment after the last tap
    const o = cur(), key = U.key, g = Math.min(60, Math.max(1, (U.guests[key] || (o ? o.guests : defGuests())) + Number(n))); U.guests[key] = g;
    if (!o || o.type !== 'dine' || !open(o)) return; const id = o.id; clearTimeout(guestT);
    guestT = setTimeout(() => { const v = U.guests[key]; if (!V || !V.orders[id] || v == null) return; if (V.orders[id].guests === v) { delete U.guests[key]; draw(); return; } run('order.guests', { order: id, guests: v }, () => { if (V && V.orders[id]) V.orders[id].guests = v; if (U.guests[key] === v) delete U.guests[key]; }); }, 700);
  },
  qty(i, n) { const d = draft().slice(); d[i] = { ...d[i], qty: Math.min(99, d[i].qty + Number(n)) }; setDraft(d.filter(x => x.qty > 0)); },
  edit(i) { const d = draft()[i]; U.modal = { t: 'item', item: d.item, qty: d.qty, note: d.note, opts: d.opts.slice(), edit: Number(i) }; },
  opt(g, o) { g = +g; o = +o; const grp = V.items[m().item].groups[g], on = m().opts.some(x => x[0] === g && x[1] === o); let mine = m().opts.filter(x => x[0] === g); if (on) { if (mine.length > grp.min) mine = mine.filter(x => x[1] !== o); } else if (grp.max === 1) mine = [[g, o]]; else if (mine.length < grp.max) mine.push([g, o]); m().opts = [...m().opts.filter(x => x[0] !== g), ...mine].sort((a, b) => a[0] - b[0] || a[1] - b[1]); },
  note(n) { const s = m().note.trim(); if (!s.includes(n)) m().note = s ? `${s}, ${n}` : n; $('#note').value = m().note; },
  mq(n) { m().qty = Math.max(1, Math.min(m().line ? m().line.qty : 99, m().qty + Number(n))); },
  addit() { const { item, qty, note, opts, edit } = m(), d = { item, qty, note: note.trim(), opts }; if (edit == null) add(d); else setDraft(draft().map((x, i) => i === edit ? d : x)); U.modal = null; },
  send(p) { send(p === 'pay'); }, askbill() { const o = cur(); run('order.ask', { order: o.id, on: !o.ask }, () => toast(o.ask ? 'Bill request removed' : 'The counter has been told', 'ok')); },
  serve(id) { const o = V.orders[id]; run('line.serve', { order: id, lines: o.lines.filter(l => l.st === 'ready').map(l => l.id) }); },
  sent(id) { const l = cur().lines.find(x => x.id === id); if (l.billed) return; U.modal = { t: 'void', line: l, qty: l.qty, order: cur().id }; },
  dovoid(why) { const { line, qty, order } = m(); U.modal = null; run('line.void', { order, line: line.id, qty, reason: why }, () => toast(`${line.name} cancelled`)); },
  move() { U.modal = { t: 'move' }; }, domove(t, how) { const o = cur(); if (!o) return; const there = E.ordersAt(V, t).filter(x => x !== o); if (!how && there.length) { U.modal = { t: 'join', table: t }; return; }
    const from = title(), a = { order: o.id, table: t }; if (how === 'apart') a.apart = true; else if (how) a.into = how;
    run('order.move', a, r => { const nk = 'o:' + r.order, d = U.drafts[U.key]; if (d) { delete U.drafts[U.key]; if (U.key !== nk) U.drafts[nk] = [...(U.drafts[nk] || []), ...d]; keep(); } delete U.guests[U.key]; U.key = nk; U.modal = null; toast(a.into || (!a.apart && there.length) ? `${from} joined ${r.where}` : `${from} is now ${r.where}`); }); }, nameit() { U.modal = { t: 'name' }; },
  pay(id) { startPay(id); }, back() { const o = V.orders[U.pay.order]; U.key = 'o:' + o.id; U.pay = null; U.screen = 'order'; }, est() { const o = V.orders[U.pay.order]; print(paper(estimate(o), true)); if (!o.ask) run('order.ask', { order: o.id }); },
  way(k) { U.pay.m = k; U.pay.amt = ''; }, amt(n) { U.pay.amt = String(n / 100); }, cash(k) { const p = U.pay; p.amt = digit(p.amt, k, 7).replace(/^0+/, ''); }, share(n) { const p = U.pay, x = payMath(); p.div = +n; p.share = Math.ceil(x.left / n / 100) * 100; p.amt = ''; U.modal = null; }, take, unpart(i) { U.pay.parts.splice(i, 1); },
  pad() { U.pay.pad = true; }, disc() { U.modal = { t: 'disc' }; }, pct(n) { const w = $('#f-why'); U.pay.why = w ? w.value : ''; U.pay.disc = +n ? { pct: +n } : null; U.pay.amt = ''; U.pay.share = 0; U.pay.points = 0; U.modal = null; }, split() { U.modal = { t: 'split' }; }, byitem(on) { const p = U.pay; p.picks = on ? {} : null; p.amt = ''; p.share = p.div = 0; if (on) { p.points = 0; p.disc = null; } U.modal = null; }, pk(id, n) { const p = U.pay, l = payMath().un.find(x => x.id === id); p.picks[id] = Math.max(0, Math.min(l.qty, (p.picks[id] || 0) + Number(n))); p.amt = ''; p.share = 0; p.points = 0; }, pts(n) { U.pay.points = U.pay.points ? 0 : +n; U.pay.amt = ''; U.pay.share = 0; },
  sendbill(via) {
    const box = $('#sendph'), b = U.modal && U.modal.t === 'bill' ? U.modal.bill : U.screen === 'done' && U.done ? U.done.bill : null; if (!b || !box) return;
    const ph = box.value.replace(/\D/g, ''); if (!/^[6-9]\d{9}$/.test(ph)) { box.focus(); return toast('Enter the guest\'s 10-digit mobile number.', true); }
    const txt = encodeURIComponent(billText(b, via === 'wa'));
    if (via === 'wa') window.open(`https://wa.me/91${ph}?text=${txt}`, '_blank', 'noopener'); else { const a = document.createElement('a'); a.href = `sms:+91${ph}?body=${txt}`; a.click(); }
    const nm = ($('#sendnm') || {}).value || ''; run('bill.send', { bill: b.id, phone: ph, name: nm.trim() || undefined, via }, () => { b.sent = (b.sent || []).concat({ at: now(), by: V.me.name, via, to: ph }); if (!b.phone) { b.phone = ph; b.member = false; } if (nm.trim()) b.custName = nm.trim(); U.send = null; toast(`Bill ${b.no} opened in ${via === 'wa' ? 'WhatsApp' : 'messages'}`, 'ok'); });
  },
  cust(phone) { U.modal = { t: 'cust', phone, bills: null }; Host.ask({ q: 'custbills', phone }).then(r => { if (U.modal && U.modal.phone === phone) { U.modal.bills = r.bills; draw(); } }).catch(e => toast(e.message, true)); },
  gsort(k) { U.gsort = k; U.goff = false; }, goff() { U.goff = !U.goff; }, custoff(n) { const ph = m().phone; run('cust.save', { phone: ph, off: n === '1' }, () => { const c = (U.data.custs || []).find(x => x.phone === ph); if (c) c.off = n === '1'; U.modal = null; toast(n === '1' ? 'Made inactive' : 'Active again', 'ok'); }); }, gmore() { U.gN = (U.gN || 100) + 100; },
  pbill() { print(paper(U.done.bill)); }, pthis() { print(paper(m().bill)); }, bill(id) { const b = [...(U.data.bills || []), ...(U.data.hist || []), ...(U.modal && U.modal.bills || [])].find(x => x.id === id); if (b) U.modal = { t: 'bill', bill: b }; }, nobill() { U.modal = { t: 'nobill', bill: m().bill }; },
  station(s) { U.station = s; store.set('station', s); seen = null; }, sound() { U.sound = !U.sound; store.set('sound', U.sound); if (U.sound) beep([880, 1175]); }, stock() { U.modal = { t: 'stock' }; }, out(id) { const i = V.items[id]; run('item.stock', { item: id, out: !i.out }, () => toast(`${i.name} is ${i.out ? 'back on the menu' : 'sold out on every screen'}`)); },
  told(id) { run('line.told', { order: id, lines: V.orders[id].lines.filter(l => l.tell).map(l => l.id) }); }, accept(key) { const t = ticket(key); if (t) run('line.accept', { order: t.order, lines: t.lines.filter(l => l.st === 'new').map(l => l.id) }); }, reject(key) { const t = ticket(key), ls = t ? t.lines.filter(l => l.st === 'new') : []; if (ls.length) U.modal = { t: 'reject', order: t.order, title: t.title, ls, on: ls.length === 1 ? [ls[0].id] : [] }; }, rpick(id) { const x = m(); x.on = x.on.includes(id) ? x.on.filter(y => y !== id) : [...x.on, id]; }, rall() { m().on = m().ls.map(l => l.id); }, doreject(why) { const x = m(); if (!x.on.length) return toast('Choose what you cannot make.', true); run('line.reject', { order: x.order, lines: x.on, reason: why }, () => { U.modal = null; toast(`${x.title}: the waiter has been told`); }); }, who(id) { U.modal = { t: 'who', id, src: U.tab === 'analytics' ? 'report' : 'todayRep' }; },
  ready: bump, made(o, l) { run('line.ready', { order: o, lines: [l] }); }, unmade(o, l) { run('line.back', { order: o, lines: [l] }); }, recall(key) { const t = ticket(key); if (t) run('line.back', { order: t.order, lines: t.lines.filter(l => l.st === 'ready').map(l => l.id) }, () => toast(`${t.title} is back on the screen`)); },
  notes() { U.notes = true; U.count = null; }, cashmove(d) { U.modal = { t: 'cash', out: d === 'out' }; }, openday() { run('shift.open', { float: counted() }, () => { U.count = null; U.notes = false; clearCoins(); toast('Drawer is open', 'ok'); go('floor'); }); }, closeday() { run('shift.close', { counted: counted() }, r => { U.closed = r.shift; U.count = null; U.notes = false; }); }, closedok() { U.closed = null; go('floor'); },
  more() { U.more = !U.more; },
  acc(key, role) { const a = E.ACCESS.find(x => x.key === key), all = {}; for (const x of E.ACCESS) { all[x.key] = {}; for (const r of x.roles) all[x.key][r] = E.accessOn(V.settings, x, r); } all[key][role] = !all[key][role]; run('settings.save', { access: all }, () => toast(`${E.ROLES[role]}: ${all[key][role] ? 'allowed' : 'stopped'}`, 'ok')); }, tab(t) { U.tab = t; U.more = false; U.screen = 'owner'; const pg = $('.admin .page'); if (pg) pg.scrollTop = 0; draw(); refresh(); }, range(i) { U.range = +i; U.data.report = U.data.prev = null; draw(); refresh(); }, csv() { const [from, to] = histSpan(); download({ what: 'bills', from, to }); }, csv2() { const [from, to] = span(); download({ what: 'bills', from, to }); },
  mdl(w) { download({ what: w, ym: U.ym || thisMonth() }); }, mprint() { if (U.data.month) print(ReportPaper(U.data.month), true); }, ritems() { U.ritems = !U.ritems; },
  ym(n) { const l = monthList(), i = Math.max(0, l.findIndex(x => x[0] === (U.ym || thisMonth()))); U.ym = l[Math.max(0, Math.min(l.length - 1, i + Number(n)))][0]; refresh(); },
  mailset() { U.modal = { t: 'mail' }; }, mailsend() { run('mail.send', {}, () => toast('Sending last week’s report', 'ok')); }, mailoff() { run('mail.set', { off: true }, () => { U.modal = null; toast('Weekly email stopped'); }); },
  copyset() { U.modal = { t: 'copydir' }; }, copyspot(i) { const s = (V.copy.spots || [])[+i]; if (s) m().dir = s.dir; },
  copynow() { run('copy.now', {}, () => toast('Making a copy now', 'ok')); }, copyoff() { run('copy.set', { dir: '' }, () => { U.modal = null; toast('Backups now stay on this computer only'); }); },
  dl(w) { download(w === 'bills' ? { what: 'bills', ym: U.bym === undefined ? thisMonth() : U.bym || undefined } : { what: w }); },
  doimport() { const x = m(); run('data.import', { kind: x.kind, text: x.text }, r => { U.modal = null; toast(`Imported: ${r.added} new, ${r.updated} changed`, 'ok'); }); },
  dorestore() { const x = m(); if (!x.sure) { x.sure = true; return; } run('data.restore', x.file, () => { U.modal = null; toast('Backup restored', 'ok'); if (!Host.demo) setTimeout(() => location.reload(), 1200); }); }, hrange(i) { Object.assign(U.hist, { range: +i, day: '' }); U.histN = 100; U.data.hist = null; loadHist(); }, hst(k) { U.hist.st = k; U.histN = 100; }, hpay(k) { U.hist.pay = k; U.histN = 100; }, hmore() { U.histN = (U.histN || 100) + 100; }, logk(k) { U.logk = k; U.data.audit = null; loadLog(); }, logmore() { loadLog(true); }, best(k) { U.best = k; }, zoom() { U.modal = { t: 'zoom' }; }, umenu() { U.modal = { t: 'umenu' }; }, zm(z) { setZoom(Number(z)); }, async allback() { for (const i of items().filter(x => x.out)) await run('item.stock', { item: i.id, out: false }); toast('Everything is back on the menu', 'ok'); }, item(id) { U.modal = { t: 'medit', id }; }, table(id) { U.modal = { t: 'tedit', id }; }, person(id) { U.modal = { t: 'person', id }; },
  mcat(c) { U.mcat = c; }, editcat(id) { U.modal = { t: 'cat', id }; }, rmcat() { run('cat.save', { id: m().id, remove: true }, ok('Category removed')); }, web() { U.modal = { t: 'web' }; }, mmore() { m().more = true; }, nophoto() { m().photo = ''; }, jump(id) { const e = document.getElementById('gm-' + id); if (e) e.scrollIntoView({ block: 'start' }); },
  rmitem() { run('item.save', { id: m().id, gone: true }, () => { U.modal = null; toast('Removed from the menu'); }); }, rmtable() { run('table.save', { id: m().id, remove: true }, () => { U.modal = null; toast('Table removed'); }); }, offperson() { run('staff.save', { id: m().id, off: true }, () => { U.modal = null; toast('Made inactive'); }); },
  demo(r) { Host.as(r); },
  fview(v) { U.fview = v === 'cards' ? 'cards' : 'map'; store.set('fview', U.fview); }, farea(i) { const a = i === '' ? '' : E.areas(V)[+i] || ''; U.farea = a; store.set('farea', a); },
  larea(i) { const a = E.areas(V)[+i]; if (!a || a === U.lay.area) return; if (U.lay.dirty) return toast(`Save or undo the changes to ${U.lay.area} first.`, true); layInit(a); },
  lsel(k) { U.lay.sel = k || ''; }, arename() { if (U.lay.dirty) return toast(`Save or undo the changes to ${U.lay.area} first.`, true); U.modal = { t: 'rename' }; },
  lshape(sh) { const d = layRef(U.lay.sel); if (!d) return; d.shape = sh; if (!['long', 'booth', 'sofa'].includes(sh)) d.rot = false; U.lay.dirty = true; layFit(U.lay.sel); },
  lrot() { const d = layRef(U.lay.sel); if (!d) return; d.rot = !d.rot; U.lay.dirty = true; layFit(U.lay.sel); },
  lw(n) { const L = U.lay, c = L.d.cols + Number(n); if (c < 6 || c > 40) return; if (layBoxes().some(b => b.x + b.w > c)) return toast('Move things away from the right edge first.', true); L.d.cols = c; L.dirty = true; },
  lh(n) { const L = U.lay, r = L.d.rows + Number(n); if (r < 4 || r > 40) return; if (layBoxes().some(b => b.y + b.h > r)) return toast('Move things away from the bottom edge first.', true); L.d.rows = r; L.dirty = true; },
  lauto() { const L = U.lay, ts = vals(V.tables).filter(t => t.area === L.area), p = E.plan({ tables: Object.fromEntries(ts.map(t => [t.id, { ...t, ...L.d.tables[t.id], x: undefined, y: undefined }])), floor: { areas: [{ name: L.area, cols: L.d.cols, rows: 4, fix: L.d.fix }] } }, L.area); for (const r of p.tables) Object.assign(L.d.tables[r.t.id], { x: r.x, y: r.y }); L.d.cols = Math.min(40, p.cols); L.d.rows = Math.min(40, Math.max(p.rows, ...L.d.fix.map(f => f.y + f.h))); L.dirty = true; },
  lundo() { layInit(U.lay.area); },
  lsave() { const L = U.lay, hits = layHits(); if (hits.length) return toast(`${hits[0][0].name} and ${hits[0][1].name} overlap. Move one of them first.`, true); const d = L.d; run('floor.save', { area: L.area, cols: d.cols, rows: d.rows, fix: d.fix, tables: d.tables }, () => { L.dirty = false; L.pend = Date.now(); toast(`${L.area} layout saved. Every screen shows it now.`, 'ok'); }); },
  lfix(k) { const L = U.lay, [w, hh] = FIXSIZE[k] || [2, 1], ww = Math.min(w, L.d.cols), sp = laySpot(ww, hh); if (!sp) return toast('The area is full. Make it bigger first.', true); L.d.fix.push({ k, x: sp[0], y: sp[1], w: ww, h: hh }); L.sel = 'f:' + (L.d.fix.length - 1); L.dirty = true; },
  lfw(n) { const L = U.lay, f = layRef(L.sel); if (!f) return; const w = f.w + Number(n); if (w < 1 || f.x + w > L.d.cols) return; f.w = w; L.dirty = true; },
  lfh(n) { const L = U.lay, f = layRef(L.sel); if (!f) return; const hh = f.h + Number(n); if (hh < 1 || f.y + hh > 40) return; f.h = hh; L.d.rows = Math.max(L.d.rows, f.y + hh); L.dirty = true; },
  lfixrm() { const L = U.lay; if (L.sel[0] !== 'f') return; L.d.fix.splice(+L.sel.slice(2), 1); L.sel = ''; L.dirty = true; }
};
// After a shape or turn changes a table's size: keep it inside, and find it a free spot if it now overlaps
function layFit(key) {
  const L = U.lay, r = layRef(key), b = layBoxes().find(q => q.key === key); if (!r || !b) return;
  if (b.w > L.d.cols) L.d.cols = Math.min(40, b.w); r.x = Math.max(0, Math.min(L.d.cols - b.w, r.x)); L.d.rows = Math.min(40, Math.max(L.d.rows, r.y + b.h));
  const nb = { ...b, x: r.x }; if (layBoxes().some(q => q.key !== key && E.overlap(q, nb))) { const x0 = r.x; r.x = -999; const sp = laySpot(b.w, b.h); if (sp) [r.x, r.y] = sp; else r.x = x0; }
}
const counted = () => sum(COINS, n => n * (Number((U.count || {})[n]) || 0)) * 100, clearCoins = () => document.querySelectorAll('[data-coin]').forEach(e => { e.value = ''; });
const rupees = v => Math.round(Number(String(v).replace(/[₹,\s]/g, '')) * 100), whole = v => v === '' ? NaN : Number(v), ok = msg => () => { U.modal = null; toast(msg, 'ok'); };
const FORM = {
  settings(f) { const a = { ...f }; for (const k of ['maxDiscount', 'lateMin', 'lockMin', 'rupeesPerPoint', 'visitBonus', 'visitEvery', 'visitDays']) a[k] = whole(a[k]); run('settings.save', a, ok('Settings saved')); },
  disc(f) { const n = rupees(f.amt); if (!(n > 0)) return toast('Enter the discount amount.', true); Object.assign(U.pay, { disc: { amt: n }, why: f.why, amt: '', share: 0, points: 0 }); U.modal = null; },
  cust(f) { const ph = m().phone; run('cust.save', { phone: ph, name: f.name }, () => { const c = (U.data.custs || []).find(x => x.phone === ph); if (c) c.name = tidyName(f.name); toast('Name saved', 'ok'); }); },
  nobill(f) { run('bill.cancel', { bill: m().bill.id, reason: f.reason }, () => { U.modal = null; toast('Bill cancelled'); U.data.hist = null; refresh(); }); }, name(f) { U.names[U.key] = f.name.trim(); U.modal = null; },
  cash(f) { const out = m().out; run('shift.cash', { amt: rupees(f.amt), why: f.why, out }, ok(out ? 'Cash taken out' : 'Cash added')); },
  item(f) {
    const groups = [], a = { id: m().id || undefined, name: f.name, price: f.price === '' ? NaN : rupees(f.price), veg: f.veg, cat: f.cat, code: f.code, alt: f.alt, desc: f.desc, groups }; if (m().photo != null) a.photo = m().photo;
    for (let n = 0; 'gn' + n in f; n++) { const name = f['gn' + n].trim(), list = f['go' + n].split(',').map(x => x.trim()).filter(Boolean); if (!name && !list.length) continue; groups.push({ name, pick: f['gt' + n], opts: list.map(x => { const p = /^(.*?)\s*\+\s*₹?\s*(\d+(?:\.\d+)?)$/.exec(x); return p ? { name: p[1], price: rupees(p[2]) } : { name: x, price: 0 }; }) }); }
    run('item.save', a, () => { U.mcat = a.cat; U.modal = null; toast(`${a.name} saved`, 'ok'); });
  }, cat(f) { run('cat.save', { ...f, id: m().id || undefined }, r => { U.mcat = r.id; U.modal = null; toast('Category saved', 'ok'); }); }, mail(f) { run('mail.set', f, () => { U.modal = null; toast('Saved. Use Send last week now to try it.', 'ok'); }); }, copydir(f) { if (!f.dir.trim()) return toast('Enter the folder path, or choose one above.', true); run('copy.set', { dir: f.dir }, () => { U.modal = null; toast('Folder saved. Making the first copy now.', 'ok'); }); }, web(f) { run('web.save', { url: f.url }, ok(f.url.trim() ? 'Website link saved. Sending the menu now.' : 'Website disconnected')); }, table(f) { run('table.save', { ...f, id: m().id || undefined, seats: whole(f.seats) }, ok('Table saved')); }, rename(f) { const to = f.name.trim(); run('floor.save', { area: U.lay.area, rename: to }, () => { U.layWant = to; if (U.farea === U.lay.area) { U.farea = to; store.set('farea', to); } U.modal = null; toast('Area renamed', 'ok'); }); }, person(f) { run('staff.save', { name: f.name, role: f.role, pin: f.pin || undefined, id: m().id || undefined }, ok('Saved')); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (!b || b.disabled) return; if (b.nodeName === 'BUTTON') e.preventDefault(); const [name, ...a] = b.dataset.do.split(':'); if (name === 'stay') return; if (['ready', 'recall', 'accept', 'reject'].includes(name)) ACT[name](a.join(':')); else ACT[name](...a); draw(); });
document.addEventListener('submit', e => { e.preventDefault(); const f = e.target; const d = Object.fromEntries(new FormData(f)); f.querySelectorAll('[type=checkbox]').forEach(c => { d[c.name] = c.checked; }); FORM[f.dataset.form](d); draw(); });
document.addEventListener('input', e => {
  const t = e.target; if (t.id === 'q') { U.q = t.value; draw(); } if (t.id === 'note' && U.modal) U.modal.note = t.value; if (t.id === 'hq') { U.hist.q = t.value; U.histN = 100; draw(); } if (t.id === 'mq') { U.mq = t.value; draw(); } if (t.id === 'lq') { U.logq = t.value; clearTimeout(lqT); lqT = setTimeout(() => loadLog(), 300); } if (t.dataset.coin) { (U.count = U.count || {})[t.dataset.coin] = t.value.replace(/\D/g, ''); draw(); }
  if (t.id === 'cname' || t.id === 'sendnm' || t.dataset.kind === 'name') { const v = nameOnly(t.value); if (v !== t.value) t.value = v; }
  if (t.dataset.kind === 'pin') { const v = t.value.replace(/\D/g, '').slice(0, 4); if (v !== t.value) t.value = v; }
  if (t.id === 'cname' && U.pay) U.pay.name = t.value;
  if (t.id === 'gq') { U.gq = t.value; draw(); }
  if (t.id === 'fxl' && U.lay && U.lay.sel[0] === 'f') { const f = layRef(U.lay.sel); if (f) { const v = t.value.trim().slice(0, 20); if (v) f.label = v; else delete f.label; U.lay.dirty = true; draw(); } }
  if (t.id === 'sendnm') { U.send = { ...(U.send || {}), bill: t.dataset.bill, name: t.value }; }
  if (t.id === 'sendph') { const v = mobDigits(t.value); t.value = v; U.send = { ...(U.send && U.send.bill === t.dataset.bill ? U.send : {}), bill: t.dataset.bill, phone: v }; }
  if (t.id === 'phone') { const p = U.pay, v = mobDigits(t.value); t.value = p.phone = v; p.cust = undefined; p.points = 0; if (v.length === 10) Host.ask({ q: 'customer', phone: v }).then(r => { if (U.pay === p && p.phone === v) { p.cust = r.customer; if (r.customer && r.customer.name && !p.name) { p.name = r.customer.name; const n = $('#cname'); if (n) n.value = p.name; } draw(); } }).catch(() => {}); draw(); }
});
// Dragging on the floor plan: follows the finger in whole squares; a spot that is taken sends it back
let drag = null;
document.addEventListener('pointerdown', e => {
  const el = e.target.closest && e.target.closest('[data-ed]'); if (!el || !U.lay || e.button > 0) return;
  const key = el.dataset.ed, b = layBoxes().find(q => q.key === key), pl = el.closest('.plan'); if (!b || !pl) return;
  U.lay.sel = key; drag = { key, sx: e.clientX, sy: e.clientY, x0: b.x, y0: b.y, ok: [b.x, b.y], cell: pl.getBoundingClientRect().width / U.lay.d.cols };
  try { el.setPointerCapture(e.pointerId); } catch { /* old browsers */ } e.preventDefault(); el.focus({ preventScroll: true }); draw();
});
document.addEventListener('pointermove', e => {
  if (!drag || !U.lay) return; const L = U.lay, b = layBoxes().find(q => q.key === drag.key); if (!b) return;
  const x = Math.max(0, Math.min(L.d.cols - b.w, drag.x0 + Math.round((e.clientX - drag.sx) / drag.cell))), y = Math.max(0, Math.min(40 - b.h, drag.y0 + Math.round((e.clientY - drag.sy) / drag.cell)));
  if (x === b.x && y === b.y) return; const r = layRef(drag.key); r.x = x; r.y = y; L.d.rows = Math.max(L.d.rows, y + b.h); L.dirty = true;
  if (!layBoxes().some(q => q.key !== drag.key && E.overlap(q, { x, y, w: b.w, h: b.h }))) drag.ok = [x, y]; draw();
});
const endDrag = () => { if (!drag) return; const d = drag; drag = null; if (!U.lay) return; const b = layBoxes().find(q => q.key === d.key); if (b && layBoxes().some(q => q.key !== d.key && E.overlap(q, b))) { const r = layRef(d.key); [r.x, r.y] = d.ok; toast('That spot is taken, so it went back.', true); } draw(); };
document.addEventListener('pointerup', endDrag); document.addEventListener('pointercancel', endDrag);
let lqT; document.addEventListener('change', async e => {
  if (e.target.id === 'rym') { U.ym = e.target.value; refresh(); return; }
  if (e.target.id === 'bym') { U.bym = e.target.value; return; }
  if (e.target.dataset.imp) { const f = e.target.files[0], kind = e.target.dataset.imp; e.target.value = ''; if (f) pickFile(kind, f); return; }
  if (e.target.id === 'hday') { if (e.target.value) { Object.assign(U.hist, { range: 4, day: e.target.value }); U.histN = 100; U.data.hist = null; loadHist(); } return; }
  if (e.target.id !== 'photo' || !e.target.files[0] || !U.modal) return; const box = U.modal, file = e.target.files[0]; e.target.value = '';
  try { const b = await createImageBitmap(file), c = document.createElement('canvas'), k = Math.max(480 / b.width, 480 / b.height); c.width = c.height = 480; c.getContext('2d').drawImage(b, (480 - b.width * k) / 2, (480 - b.height * k) / 2, b.width * k, b.height * k); let q = .8, d; do { d = c.toDataURL('image/jpeg', q); q -= .15; } while (d.length > 15e4 && q > .2); box.photo = d; draw(); }
  catch { toast('This photo type does not open here. Use a JPG or PNG.', true); }
});
document.addEventListener('keydown', e => {
  const typing = /INPUT|SELECT|TEXTAREA/.test(e.target.nodeName); if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') { if (U.modal) { U.modal = null; draw(); } else if (U.screen === 'pay') { ACT.back(); draw(); } else if (U.screen === 'order') go('floor'); return; }
  const d = /^\d$/.test(e.key) ? e.key : e.key === 'Backspace' ? 'del' : null;
  if (!V) { if (d) { ACT.pin(d); } return; } if (U.modal && U.modal.t === 'approve') { if (d) { ACT.ap(d); draw(); } return; } if (U.modal) return;
  const ed = e.target.dataset && e.target.dataset.ed;
  if (ed && U.lay && U.screen === 'owner' && U.tab === 'tables') {                    // the floor plan: arrow keys move what is picked
    const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (mv) { e.preventDefault(); U.lay.sel = ed; const b = layBoxes().find(q => q.key === ed); if (b) { const nb = { ...b, x: b.x + mv[0], y: b.y + mv[1] }; if (nb.x >= 0 && nb.y >= 0 && nb.x + b.w <= U.lay.d.cols && nb.y + b.h <= 40 && !layBoxes().some(q => q.key !== ed && E.overlap(q, nb))) { const r = layRef(ed); r.x = nb.x; r.y = nb.y; U.lay.d.rows = Math.max(U.lay.d.rows, nb.y + b.h); U.lay.dirty = true; } } draw(); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); U.lay.sel = ed; draw(); return; }
    if (e.key === 'Delete' && ed[0] === 'f') { U.lay.sel = ed; ACT.lfixrm(); draw(); return; }
  }
  if (U.screen === 'order') { if (e.key === 'F2') { e.preventDefault(); send(); } else if (e.key === 'F4' && sells() && cur() && open(cur()) && !draft().length) { e.preventDefault(); startPay(cur().id); draw(); } else if (e.target.id === 'q' && e.key === 'Enter') { e.preventDefault(); const [c, n] = U.q.trim().split('*'), list = find(U.q), it = list.find(i => i.code === c) || list[0]; if (it && c) { tap(it, Math.min(99, Math.max(1, parseInt(n, 10) || 1))); U.q = e.target.value = ''; draw(); } } else if (!typing && /^[a-z0-9/]$/i.test(e.key)) $('#q').focus(); return; }
  if (typing) return; if (U.screen === 'pay' && U.pay.m === 'cash' && d) { U.pay.pad = true; ACT.cash(d); draw(); } if (U.screen === 'kitchen' && /^[1-9]$/.test(e.key)) { const b = document.querySelectorAll('.tk .go')[e.key - 1]; if (b) b.click(); }
});
let idle = 0, tick = 0, dashT = 0, guestT = null; const used = () => { idle = Date.now(); store.set('used', idle); };   // remembered on the device, so a reload or a reopened tab cannot skip the sign-out
const lockOf = s => s.settings.lockMin == null ? 10 : s.settings.lockMin, stale = s => { const lock = lockOf(s), last = Math.max(idle, store.get('used', 0)); return s.me.role !== 'kitchen' && lock > 0 && last > 0 && Date.now() - last > lock * 6e4; };   // never used on this device yet: not idle
for (const t of ['pointerdown', 'keydown']) document.addEventListener(t, used, true);
setInterval(() => {
  if (!V) return;
  if (['board', 'guest', 'kitchen'].includes(U.screen)) used(); else if (!Host.demo && stale(V)) return Host.logout();   // so orders count for the right person
  if (U.screen === 'kitchen' && U.sound && ++tick % 2 === 0 && E.tickets(V, U.station).cooking.some(t => t.fresh)) beep([880, 1175]);                      // keep calling until accepted
  if (U.screen === 'mine' || (U.screen === 'owner' && U.tab === 'dash' && ++dashT % 3 === 0)) refresh();
}, 10000);
setInterval(() => { if (V && !(document.activeElement && /SELECT/.test(document.activeElement.nodeName))) draw(); }, 10000);
let wake; const stayOn = async () => {
  try { if (navigator.wakeLock && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); return; } } catch { /* browsers allow it only on https or on the counter computer itself */ }
  // Over the shop Wi-Fi a tablet cannot keep its own screen on: say so once on each kitchen screen
  if (U.screen === 'kitchen' && document.visibilityState === 'visible' && !store.get('wakeTip', false)) { store.set('wakeTip', true); toast('So this kitchen screen never goes dark, set the tablet\'s screen timeout to Never (Settings, Display).', '', ['Got it', () => {}]); }
};
document.addEventListener('visibilitychange', stayOn); document.addEventListener('click', () => { if (!wake || wake.released) stayOn(); });
setZoom(store.get('zoom', 1)); draw(); Host.start(onState, ok => { if (linked !== ok) { linked = ok; draw(); } });
}
