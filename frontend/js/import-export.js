/* Data in and out of the POS: CSV files for the menu, guests and bills, the monthly sales report and full backups.
   Runs on the server and in the browser demo, like engine.js. Money is whole paise; files show rupees with 2 decimals. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./engine.js'));
  else root.Data = make(root.Engine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';

  const no = msg => { throw new E.Refused(msg); };
  const KINDS = ['meta', 'cats', 'items', 'tables', 'staff', 'orders', 'customers', 'shifts', 'photos', 'bills'];
  const pad2 = n => String(n).padStart(2, '0');
  const r2 = p => (p / 100).toFixed(2);
  const hm = t => { const d = new Date(t); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
  const copy = x => JSON.parse(JSON.stringify(x));
  const VEG = { v: 'Veg', n: 'Non-veg', e: 'Egg' }, TYPE = { dine: 'Dine in', take: 'Takeaway', deliver: 'Delivery' };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /* ---------- CSV ---------- */
  // A cell starting with = + - @ would run as a formula in a spreadsheet, so it gets an apostrophe. Numbers stay numbers.
  const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const toCsv = rows => '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';   // the BOM makes Excel read it as UTF-8

  // Rows of cells, each with the spreadsheet row number it started on. Blank rows are dropped.
  function parse(text) {
    const s = String(text).replace(/^\ufeff/, ''), out = []; let row = [], f = '', q = false, line = 1, start = 1;
    const end = () => { row.push(f); if (row.some(x => x.trim() !== '')) out.push({ line: start, cells: row.map(x => x.trim().replace(/^'(?=[=+\-@])/, '')) }); row = []; f = ''; };
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else { if (c === '\n') line++; f += c; } continue; }
      if (c === '"' && f.trim() === '') { q = true; f = ''; }
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; end(); line++; start = line; }
      else f += c;
    }
    if (f !== '' || row.length) end();
    return out;
  }
  // Reads a CSV with a header row. Columns are found by name, in any order, any case.
  function table(text, cols, what) {
    const rows = parse(text); if (!rows.length) no('The file is empty.');
    const key = h => h.toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim(), head = rows[0].cells.map(key), at = {};
    for (const c of cols) {
      const i = head.findIndex(h => c.names.includes(h));
      if (i >= 0) at[c.key] = i; else if (c.need) no(`This file has no ${c.title} column. Download the ${what} CSV to see the format.`);
    }
    if (rows.length < 2) no('The file has no rows under the header.');
    if (rows.length > 50001) no('The file has more than 50,000 rows. Split it into smaller files.');
    return rows.slice(1).map(r => ({ line: r.line, has: k => at[k] != null && (r.cells[at[k]] || '') !== '', get: k => at[k] == null ? '' : r.cells[at[k]] || '' }));
  }
  const col = (key, title, need, ...more) => ({ key, title, need, names: [title.toLowerCase(), ...more] });

  // ₹1,491.50 or 1491.5 or 1491 -> 149150
  function money(v, what, neg) {
    const s = String(v).replace(/[₹,\s]/g, '').replace(/^rs\.?/i, '');
    if (!/^-?\d+(\.\d{1,2})?$/.test(s)) no(`${what} "${v}" is not an amount.`);
    const p = Math.round(Number(s) * 100); if (p < 0 && !neg) no(`${what} cannot be below zero.`); if (Math.abs(p) > 1e10) no(`${what} is too large.`); return p;
  }
  // 2026-12-22, 22-12-2026 or 22/12/2026, with 19:30, 19:30:00 or 7:30 pm
  function when(d, t, now) {
    let m, y, mo, da;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(d))) [, y, mo, da] = m;
    else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(d))) [, da, mo, y] = m;
    else no(`Date "${d}" should look like 2026-12-22.`);
    const tm = /^(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([ap]\.?m\.?)?$/i.exec(t || '00:00') || no(`Time "${t}" should look like 19:30.`);
    let h = +tm[1]; if (tm[3]) { if (h < 1 || h > 12) no(`Time "${t}" is not a real time.`); h = h % 12 + (/^p/i.test(tm[3]) ? 12 : 0); }
    const x = new Date(+y, mo - 1, +da, h, +tm[2]);
    if (x.getMonth() !== mo - 1 || x.getDate() !== +da || h > 23 || +tm[2] > 59) no(`"${d} ${t}" is not a real date and time.`);
    if (+x > now + 864e5) no(`${d} is in the future.`);
    return +x;
  }
  const yes = v => /^(yes|y|true|1|sold out)$/i.test(String(v).trim());
  const vegOf = v => { const s = String(v).trim().toLowerCase().replace(/[^a-z]/g, ''); if (!s) return null; if (['v', 'veg', 'vegetarian', 'pureveg'].includes(s)) return 'v'; if (['n', 'nonveg', 'nonvegetarian'].includes(s)) return 'n'; if (['e', 'egg', 'eggetarian'].includes(s)) return 'e'; no(`Veg should be Veg, Non-veg or Egg, not "${v}".`); };
  const typeOf = v => { const s = String(v).trim().toLowerCase().replace(/[^a-z]/g, ''); return ['take', 'takeaway', 'parcel'].includes(s) ? 'take' : ['deliver', 'delivery'].includes(s) ? 'deliver' : 'dine'; };
  const byCode = (a, b) => a.code.localeCompare(b.code, 'en', { numeric: true });
  const slug = s => (String(s.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'cafe');
  const fileName = (s, what, ext, now) => `${slug(s)}-${what}${now ? '-' + E.dayKey(now) : ''}.${ext}`;

  /* ---------- downloads ---------- */
  function menuCsv(S) {
    const rows = [['Code', 'Name', 'Category', 'Kitchen station', 'Price', 'Veg', 'Description', 'Other name', 'Sold out']];
    for (const c of Object.values(S.cats).sort((a, b) => a.n - b.n)) for (const i of Object.values(S.items).filter(i => !i.gone && i.cat === c.id).sort(byCode)) rows.push([i.code, i.name, c.name, c.stn, r2(i.price), VEG[i.veg] || 'Veg', i.desc || '', i.alt || '', i.out ? 'Yes' : 'No']);
    return toCsv(rows);
  }
  function guestsCsv(S) {
    const rows = [['Mobile', 'Name', 'Visits', 'Spent', 'First visit', 'Last visit', 'Status']];
    for (const c of Object.values(S.customers).sort((a, b) => (b.visits[b.visits.length - 1] || 0) - (a.visits[a.visits.length - 1] || 0))) rows.push([c.phone, c.name || '', c.visits.length, r2(c.spent || 0), c.visits.length ? E.dayKey(c.visits[0]) : '', c.visits.length ? E.dayKey(c.visits[c.visits.length - 1]) : '', c.off ? 'Inactive' : 'Active']);
    return toCsv(rows);
  }
  // 2 x Masala dosa [Large, Extra butter] @ 120.00; 1 x Filter coffee @ 90.00
  const clean = s => String(s).replace(/[;[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  const itemsText = rows => (rows || []).map(r => `${r.qty} x ${clean(r.name)}${r.opts && r.opts.length ? ` [${r.opts.map(clean).join(', ')}]` : ''} @ ${r2(r.price)}`).join('; ');
  const BILL_HEAD = ['Bill no', 'Order IDs', 'Date', 'Time', 'Type', 'Table or token', 'Guests', 'Customer', 'Mobile', 'Items', 'Subtotal', 'Discount', 'Points used', 'Taxable', 'GST %', 'CGST', 'SGST', 'Round off', 'Total', 'Cash', 'UPI', 'Card', 'Billed by', 'Status', 'Cancel reason'];
  function billsCsv(bills) {
    const rows = bills.slice().sort((a, b) => a.at - b.at).map(b => {
      const m = k => r2(b.payments.reduce((t, p) => t + (p.m === k ? p.amt : 0), 0));
      return [b.no, (b.kots || []).map(k => '#' + k).join(' '), E.dayKey(b.at), hm(b.at), TYPE[b.type] || b.type, b.where, b.guests || 0, b.custName || '', b.phone || '', itemsText(b.rows), r2(b.sub), r2(b.disc), r2(b.redeem || 0), r2(b.taxable), b.gst == null ? '' : b.gst, r2(b.cgst), r2(b.sgst), r2(b.round), r2(b.total), m('cash'), m('upi'), m('card'), b.by, b.cancelled ? 'Cancelled' : 'Paid', b.cancelled ? b.cancelled.reason || '' : ''];
    });
    return toCsv([BILL_HEAD, ...rows]);
  }

  /* ---------- the monthly report ---------- */
  const monthSpan = ym => { const [y, m] = String(ym).split('-').map(Number); if (!y || !m || m > 12) no('Choose a month.'); return { y, m, from: +new Date(y, m - 1, 1), to: +new Date(y, m, 1), title: `${MONTHS[m - 1]} ${y}` }; };
  // A week: Monday to Sunday, from the Monday on or before the given day
  const weekSpan = day => {
    const d = new Date(String(day) + 'T00:00'); if (isNaN(d)) no('Choose a week.'); d.setDate(d.getDate() - (d.getDay() + 6) % 7);
    const from = +d, e = new Date(d); e.setDate(e.getDate() + 7); const last = new Date(+e - 864e5), f = x => `${x.getDate()} ${MONTHS[x.getMonth()].slice(0, 3)}`;
    return { key: E.dayKey(from), from, to: +e, title: `${f(d)}${d.getFullYear() !== last.getFullYear() ? ' ' + d.getFullYear() : ''} – ${f(last)} ${last.getFullYear()}` };
  };
  function monthly(bills, S, ym, prev) { const sp = monthSpan(ym); return { ym, ...period(bills, S, sp, prev) }; }
  function weekly(bills, S, day, prev) { const sp = weekSpan(day); return { week: sp.key, ...period(bills, S, sp, prev) }; }
  function period(bills, S, sp, prev) {
    const days = [], at = {}, items = {}, cats = {}, types = { dine: { n: 0, amt: 0 }, take: { n: 0, amt: 0 }, deliver: { n: 0, amt: 0 } };
    const blank = () => ({ bills: 0, guests: 0, sold: 0, sub: 0, disc: 0, taxable: 0, cgst: 0, sgst: 0, round: 0, total: 0, cash: 0, upi: 0, card: 0, cancelled: 0, cancelledAmt: 0 });
    for (const d = new Date(sp.from); +d < sp.to; d.setDate(d.getDate() + 1)) { const day = E.dayKey(+d); days.push(at[day] = { day, ...blank() }); }
    const T = blank(), catName = id => (S.cats[id] && S.cats[id].name) || 'Other';
    for (const b of bills) {
      const r = at[E.dayKey(b.at)]; if (!r) continue;
      if (b.cancelled) { r.cancelled++; r.cancelledAmt += b.total; T.cancelled++; T.cancelledAmt += b.total; continue; }
      const add = { bills: 1, guests: b.guests || 0, sub: b.sub, disc: b.disc + (b.redeem || 0), taxable: b.taxable, cgst: b.cgst, sgst: b.sgst, round: b.round, total: b.total, sold: 0 };
      for (const p of b.payments) add[p.m] = (add[p.m] || 0) + p.amt;
      for (const x of b.rows || []) {
        add.sold += x.qty;
        const i = items[x.name] = items[x.name] || { name: x.name, cat: catName(x.cat), qty: 0, amt: 0 }; i.qty += x.qty; i.amt += x.qty * x.price;
        const c = cats[i.cat] = cats[i.cat] || { name: i.cat, qty: 0, amt: 0 }; c.qty += x.qty; c.amt += x.qty * x.price;
      }
      for (const k in add) { r[k] += add[k]; T[k] += add[k]; }
      const t = types[b.type] || types.dine; t.n++; t.amt += b.total;
    }
    const best = days.reduce((a, d) => d.total > (a ? a.total : 0) ? d : a, null);
    return { title: sp.title, from: sp.from, to: sp.to, days, total: T, items: Object.values(items).sort((a, b) => b.amt - a.amt || b.qty - a.qty), cats: Object.values(cats).sort((a, b) => b.amt - a.amt), types, best: best && best.total ? best.day : '', open: days.filter(d => d.bills).length, prev: prev || null };
  }
  function monthCsv(rep) {
    const head = ['Date', 'Day', 'Bills', 'Guests', 'Items sold', 'Gross sales', 'Discount', 'Taxable', 'CGST', 'SGST', 'Round off', 'Net sales', 'Cash', 'UPI', 'Card', 'Cancelled bills', 'Cancelled amount'];
    const line = (a, b, r) => [a, b, r.bills, r.guests, r.sold, r2(r.sub), r2(r.disc), r2(r.taxable), r2(r.cgst), r2(r.sgst), r2(r.round), r2(r.total), r2(r.cash), r2(r.upi), r2(r.card), r.cancelled, r2(r.cancelledAmt)];
    return toCsv([head, ...rep.days.map(d => line(d.day, new Date(d.day + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short' }), d)), line('Total', rep.title, rep.total)]);
  }
  function monthItemsCsv(rep) {
    const all = rep.total.sub || 1;
    return toCsv([['Item', 'Category', 'Quantity', 'Sales', 'Share %'], ...rep.items.map(i => [i.name, i.cat, i.qty, r2(i.amt), (i.amt / all * 100).toFixed(1)]), ['Total', '', rep.total.sold, r2(rep.total.sub), '100.0']]);
  }

  /* ---------- imports ----------
     Each import checks every row first. If any row is wrong, nothing changes and the rows are listed.
     Nothing is ever deleted by an import. */
  const result = () => ({ added: 0, updated: 0, same: 0, skipped: 0, cats: 0, errors: [], rows: 0 });
  const quiet = ctx => Object.assign({}, ctx, { log() {} });
  function each(T, res, f) { for (const r of T) { res.rows++; try { f(r); } catch (e) { if (!(e instanceof E.Refused)) throw e; if (res.errors.length < 200) res.errors.push({ line: r.line, msg: e.message }); } } }

  const MENU_COLS = [col('code', 'Code', false, 'item code'), col('name', 'Name', true, 'item', 'item name'), col('cat', 'Category', true), col('stn', 'Kitchen station', false, 'station'), col('price', 'Price', true, 'rate', 'mrp'), col('veg', 'Veg', false, 'veg non veg', 'type'), col('desc', 'Description', false, 'details'), col('alt', 'Other name', false, 'alt name', 'local name'), col('out', 'Sold out', false)];
  function importMenu(S, text, ctx) {
    const T = table(text, MENU_COLS, 'menu'), res = result(), codes = {}, names = {}, q = quiet(ctx);
    each(T, res, r => {
      const name = E.text(r.get('name'), 60), catName = E.text(r.get('cat'), 24), code = E.text(r.get('code'), 6);
      if (!name) no('Name is empty.'); if (!catName) no('Category is empty.');
      if (code && !/^[A-Za-z0-9]{1,6}$/.test(code)) no(`Code "${code}" should be 1 to 6 letters or numbers.`);
      const price = money(r.get('price'), 'Price'), nk = catName.toLowerCase() + '\n' + name.toLowerCase();
      if (code && codes[code]) no(`Code ${code} is also on row ${codes[code]}.`); if (names[nk]) no(`${name} in ${catName} is also on row ${names[nk]}.`);
      if (code) codes[code] = r.line; names[nk] = r.line;
      let cat = Object.values(S.cats).find(c => c.name.toLowerCase() === catName.toLowerCase());
      if (!cat) { cat = S.cats[E.run(S, 'cat.save', { name: catName, stn: r.get('stn') || 'Kitchen' }, q).id]; res.cats++; }
      const live = Object.values(S.items).filter(i => !i.gone);
      const old = (code && live.find(i => i.code === code)) || live.find(i => i.cat === cat.id && i.name.toLowerCase() === name.toLowerCase());
      const v = vegOf(r.get('veg')), a = { id: old ? old.id : undefined, code: code || undefined, name, cat: cat.id, price, veg: v || (old ? old.veg : 'v'), alt: r.has('alt') ? r.get('alt') : old ? old.alt || '' : '' };
      if (r.has('desc')) a.desc = r.get('desc');
      const out = r.has('out') ? yes(r.get('out')) : old ? !!old.out : false;
      if (old && old.name === name && old.cat === cat.id && old.price === price && old.veg === a.veg && (old.alt || '') === E.text(a.alt, 60) && (!('desc' in a) || (old.desc || '') === E.text(a.desc, 160)) && (!code || old.code === code) && !!old.out === out) { res.same++; return; }
      const id = E.run(S, 'item.save', a, q).id; if (S.items[id].out !== out) S.items[id].out = out;
      if (old) res.updated++; else res.added++;
    });
    return res;
  }

  const GUEST_COLS = [col('mobile', 'Mobile', true, 'phone', 'mobile number', 'phone number'), col('name', 'Name', false, 'customer', 'guest'), col('status', 'Status', false)];
  function importGuests(S, text, ctx) {
    const T = table(text, GUEST_COLS, 'customers'), res = result(), seen = {};
    each(T, res, r => {
      const phone = E.mobile(r.get('mobile')) || no('Mobile is empty.'); if (seen[phone]) no(`Mobile ${phone} is also on row ${seen[phone]}.`); seen[phone] = r.line;
      const name = E.person(r.get('name'), 40, 'The name'), st = r.get('status').toLowerCase(); if (st && !['active', 'inactive'].includes(st)) no('Status should be Active or Inactive.');
      const c = S.customers[phone];
      if (!c) { S.customers[phone] = Object.assign({ phone, name, points: 0, visits: [], spent: 0 }, st === 'inactive' ? { off: true } : {}); ctx.touch('customers', phone); res.added++; return; }
      const rename = name && name !== c.name, flip = st && (st === 'inactive') !== !!c.off;
      if (!rename && !flip) { res.same++; return; }
      if (rename) c.name = name; if (flip) { if (st === 'inactive') c.off = true; else delete c.off; }
      ctx.touch('customers', phone); res.updated++;
    });
    return res;
  }

  const BILL_COLS = [col('no', 'Bill no', true, 'bill number', 'invoice no'), col('kots', 'Order IDs', false), col('date', 'Date', true), col('time', 'Time', false), col('type', 'Type', false), col('where', 'Table or token', false, 'table'), col('guests', 'Guests', false),
    col('cust', 'Customer', false), col('mobile', 'Mobile', false), col('items', 'Items', false), col('sub', 'Subtotal', false), col('disc', 'Discount', false), col('redeem', 'Points used', false), col('taxable', 'Taxable', false), col('gst', 'GST %', false, 'gst'), col('cgst', 'CGST', false), col('sgst', 'SGST', false), col('round', 'Round off', false),
    col('total', 'Total', true), col('cash', 'Cash', false), col('upi', 'UPI', false), col('card', 'Card', false), col('by', 'Billed by', false), col('status', 'Status', false), col('why', 'Cancel reason', false)];
  function parseItems(s, S) {
    if (!s.trim()) return [];
    const byName = {}; for (const i of Object.values(S.items)) byName[i.name.toLowerCase()] = byName[i.name.toLowerCase()] || i.cat;
    return s.split(/;\s*/).filter(x => x.trim()).map(x => {
      const m = /^(\d+)\s*x\s+(.+?)(?:\s*\[(.*)\])?\s+@\s*([\d.,]+)$/i.exec(x.trim()) || no(`Item "${x.trim()}" should look like 2 x Masala dosa @ 120.00`);
      return { name: E.text(m[2], 60), opts: m[3] ? m[3].split(/,\s*/).map(o => E.text(o, 30)).filter(Boolean) : [], price: money(m[4], 'Item price'), qty: Number(m[1]) || no(`Item "${x.trim()}" has no quantity.`), cat: byName[m[2].toLowerCase()] || '' };
    });
  }
  // has: the bill numbers already saved. Those rows are skipped, never doubled.
  function importBills(S, text, ctx, has) {
    const T = table(text, BILL_COLS, 'bills'), res = result(), seen = {};
    each(T, res, r => {
      const no_ = r.get('no'), m = /^([A-Za-z0-9]{1,4})\/(\d{2}-\d{2})\/(\d{1,7})$/.exec(no_) || no(`Bill no "${no_}" should look like KC/26-27/00151.`);
      if (seen[no_]) no(`Bill ${no_} is also on row ${seen[no_]}.`); seen[no_] = r.line;
      if (has.has(no_)) { res.skipped++; return; }
      const at = when(r.get('date'), r.get('time'), ctx.now), opt = (k, what, neg) => r.has(k) ? money(r.get(k), what, neg) : 0;
      if (E.finYear(at) !== m[2]) no(`Bill ${no_} is dated ${r.get('date')}, outside the year ${m[2]}.`);
      const total = money(r.get('total'), 'Total'), cancelled = /cancel/i.test(r.get('status'));
      const payments = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']].map(([k, n]) => ({ m: k, amt: opt(k, n) })).filter(p => p.amt);
      if (!payments.length && !cancelled) payments.push({ m: 'cash', amt: total });
      const paid = payments.reduce((t, p) => t + p.amt, 0); if (paid !== total) no(`Cash, UPI and card add up to ${E.rs(paid)}, not the total ${E.rs(total)}.`);
      const rows = parseItems(r.get('items'), S), sub = r.has('sub') ? money(r.get('sub'), 'Subtotal') : rows.reduce((t, x) => t + x.qty * x.price, 0) || total;
      const phone = r.has('mobile') ? E.mobile(r.get('mobile')) : '', custName = E.person(r.get('cust'), 40, "The customer's name");
      const g = r.has('gst') ? Number(r.get('gst')) : null; if (g != null && ![0, 5, 12, 18].includes(g)) no('GST % should be 0, 5, 12 or 18.');
      const id = E.uid(), b = {
        id, no: no_, at, by: E.text(r.get('by'), 30) || 'Imported', shift: '', type: typeOf(r.get('type')), where: E.text(r.get('where'), 20) || '-', order: '', kots: (r.get('kots').match(/\d+/g) || []).map(Number), token: null,
        guests: r.has('guests') ? Math.max(0, Math.min(999, parseInt(r.get('guests'), 10) || 0)) : 0, waiter: '', staff: {}, cook: null, rows, gst: g, gstIncluded: false, payments, tendered: 0, phone, custName, member: false,
        points: { used: 0, earned: 0, bonus: 0, left: 0 }, why: '', sub, disc: opt('disc', 'Discount'), redeem: opt('redeem', 'Points used'), taxable: r.has('taxable') ? money(r.get('taxable'), 'Taxable') : total, cgst: opt('cgst', 'CGST'), sgst: opt('sgst', 'SGST'), round: opt('round', 'Round off', true), total, imported: ctx.now
      };
      if (cancelled) b.cancelled = { at, by: b.by, reason: E.text(r.get('why'), 80) || 'Imported as cancelled' };
      S.bills[id] = b; ctx.touch('bills', id);
      const main = S.meta.main, fy = m[2], n = Number(m[3]); main.bills = main.bills || {}; if ((main.bills[fy] || 0) < n) { main.bills[fy] = n; ctx.touch('meta', 'main'); }   // new bills carry on after the highest number
      if (phone && !cancelled) {
        const c = S.customers[phone] || (S.customers[phone] = { phone, name: '', points: 0, visits: [], spent: 0 });
        if (!c.visits.some(t => E.dayKey(t) === E.dayKey(at))) { c.visits.push(at); c.visits.sort((x, y) => x - y); }
        c.spent = (c.spent || 0) + total; if (!c.name && custName) c.name = custName; ctx.touch('customers', phone);
      }
      res.added++;
    });
    return res;
  }

  const IMPORT = { menu: importMenu, guests: importGuests, bills: importBills };
  const NAMES = { menu: 'menu items', guests: 'guests', bills: 'bills' };
  // A trial copy holds only what an import can change, so checking a file never touches the real data.
  const trialOf = (S, kind) => ({ meta: copy(S.meta), cats: copy(S.cats), items: copy(S.items), photos: {}, customers: copy(S.customers), bills: {} });
  E.register('data.import', (S, a, ctx) => {
    const kind = Object.prototype.hasOwnProperty.call(IMPORT, a.kind) ? a.kind : no('Choose what to import.'), text = String(a.text == null ? '' : a.text), has = ctx.billNos || new Set();
    if (text.length > 20e6) no('The file is too big. Split it into smaller files.');
    const trial = IMPORT[kind](trialOf(S, kind), text, Object.assign({}, ctx, { touch() {}, drop() {}, log() {} }), has);
    if (a.dry || trial.errors.length) return trial;
    const done = IMPORT[kind](S, text, ctx, has);
    if (done.added || done.updated) ctx.log(`Imported ${NAMES[kind]} from a file: ${done.added} new, ${done.updated} changed${done.skipped ? `, ${done.skipped} already saved` : ''}`);
    return done;
  });

  /* ---------- full backups ---------- */
  const countsOf = d => ({ items: Object.values(d.items || {}).filter(i => !i.gone).length, cats: Object.keys(d.cats || {}).length, tables: Object.keys(d.tables || {}).length, staff: Object.values(d.staff || {}).filter(s => !s.off).length, guests: Object.keys(d.customers || {}).length, bills: Object.keys(d.bills || {}).length });
  // data: every document by kind; history: [at, who, what, kind] rows
  function backupText(data, history, now) {
    const s = data.meta.settings;
    return JSON.stringify({ app: 'cafe-pos', type: 'backup', version: 1, cafe: s.name, made: new Date(now).toISOString(), counts: countsOf(data), data, history });
  }
  const SAFE_ID = id => /^[A-Za-z0-9_.-]{1,64}$/.test(id) && !['__proto__', 'constructor', 'prototype'].includes(id);
  function readBackup(text) {
    let j; try { j = JSON.parse(String(text).replace(/^\ufeff/, '')); } catch { j = null; }
    if (!j || j.app !== 'cafe-pos' || j.type !== 'backup' || !j.data || typeof j.data !== 'object') no('This is not a backup file from this POS.');
    if (j.version > 1) no('This backup was made by a newer version of the POS. Update the POS first.');
    const data = {};
    for (const k of KINDS) {
      const v = j.data[k] || {}; if (typeof v !== 'object' || Array.isArray(v)) no('The backup file is damaged.');
      for (const [id, d] of Object.entries(v)) if (!SAFE_ID(id) || !d || typeof d !== 'object' || Array.isArray(d) || (k !== 'meta' && d.id !== id && k !== 'customers') || (k === 'customers' && d.phone !== id)) no('The backup file is damaged.');
      data[k] = v;
    }
    if (!data.meta.settings || typeof data.meta.settings.name !== 'string') no('The backup file is damaged.');
    if (!Object.values(data.staff).some(s => s.role === 'owner' && !s.off)) no('The backup has no owner, so nobody could manage it.');
    const history = (Array.isArray(j.history) ? j.history : []).filter(h => Array.isArray(h) && h.length >= 3).map(([at, who, what, kind]) => [Number(at) || 0, String(who).slice(0, 40), String(what).slice(0, 300), kind ? String(kind).slice(0, 12) : null]);
    return { data, history, cafe: data.meta.settings.name, made: Date.parse(j.made) || 0, counts: countsOf(data) };
  }

  return { parse, toCsv, menuCsv, guestsCsv, billsCsv, monthly, weekly, weekSpan, monthCsv, monthItemsCsv, monthSpan, backupText, readBackup, countsOf, fileName, itemsText, KINDS, MONTHS };
});
