/* The rules of the restaurant: orders, kitchen, money, permissions.
   Runs on the server (the real thing) and in the browser (the demo). Money is always whole paise. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Engine = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  class Refused extends Error {}
  const no = msg => { throw new Refused(msg); };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
  const text = (v, max = 80) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
  // A person's name: letters in any script, spaces, dots, apostrophes and hyphens. Each word starts with a capital.
  const person = (v, max, what = 'A name') => {
    const s = text(v, max).replace(/\s+/g, ' '); if (!s) return '';
    if (!/^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u.test(s)) no(`${what} can only have letters, spaces, dots and hyphens.`);
    return s.replace(/(^|[ .])(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase());
  };
  // An Indian mobile number: 10 digits starting 6 to 9. A +91 or 0 in front is dropped. Blank stays blank.
  const mobile = v => {
    let d = String(v == null ? '' : v).replace(/[\s()-]/g, ''); if (!d) return '';
    if (/^(\+?91)\d{10}$/.test(d)) d = d.slice(-10); else if (/^0\d{10}$/.test(d)) d = d.slice(1);
    return /^[6-9]\d{9}$/.test(d) ? d : no('Enter a 10-digit mobile number, starting with 6, 7, 8 or 9.');
  };
  const int = (v, lo, hi, what) => { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) no(`${what} is not valid.`); return n; };
  const pad = (n, w) => String(n).padStart(w, '0');
  const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`; };
  // Indian financial year, April to March: "26-27"
  const finYear = t => { const d = new Date(t), y = d.getFullYear() - (d.getMonth() < 3 ? 1 : 0); return `${pad(y % 100, 2)}-${pad((y + 1) % 100, 2)}`; };

  const ROLES = { owner: 'Owner', manager: 'Manager', cashier: 'Counter', waiter: 'Waiter', kitchen: 'Kitchen' };
  const FLOOR = ['order.send', 'order.move', 'order.ask', 'order.guests', 'line.serve', 'line.void', 'line.told'];
  const COOK = ['line.accept', 'line.reject', 'line.ready', 'line.back', 'line.ack'];
  const COUNTER = [...FLOOR, 'bill.pay', 'shift.open', 'shift.close', 'shift.cash', 'item.stock', 'item.save', 'cat.save', 'bill.send'];   // the counter keeps the menu up to date
  const MANAGER = [...COUNTER, ...COOK, 'bill.cancel', 'table.save', 'floor.save', 'cust.save'];
  const CAN = { waiter: FLOOR, cashier: COUNTER, kitchen: COOK, manager: MANAGER, owner: [...MANAGER, 'staff.save', 'settings.save', 'web.save'] };
  // What the owner can switch on or off for a role. Everything else is fixed by CAN.
  const ACCESS = [
    { key: 'menu', name: 'Add and edit menu items, prices and photos', cmds: ['item.save', 'cat.save'], roles: ['cashier', 'manager'] },
    { key: 'stock', name: 'Mark items sold out', cmds: ['item.stock'], roles: ['waiter', 'cashier', 'manager'] },
    { key: 'cancel', name: 'Cancel paid bills', cmds: ['bill.cancel'], roles: ['manager'] },
    { key: 'tables', name: 'Add and edit tables and the floor plan', cmds: ['table.save', 'floor.save'], roles: ['manager'] },
    { key: 'guests', name: 'Correct customer names', cmds: ['cust.save'], roles: ['manager'] }
  ];
  const accessOn = (set, a, role) => { const v = set && set.access && set.access[a.key] && set.access[a.key][role]; return typeof v === 'boolean' ? v : a.cmds.every(c => CAN[role].includes(c)); };
  function allowed(S, role, cmd) {
    if (!CAN[role]) return false; if (role === 'owner') return CAN.owner.includes(cmd);
    const a = ACCESS.find(x => x.cmds.includes(cmd) && x.roles.includes(role));
    return a ? accessOn(S.meta && S.meta.settings, a, role) : CAN[role].includes(cmd);
  }
  // Which part of the history a command belongs to
  const KIND = c => /^(order|line)\./.test(c) ? 'orders' : /^bill\./.test(c) ? 'bills' : /^shift\./.test(c) ? 'drawer' : /^(item|cat|web)\./.test(c) ? 'menu' : c === 'staff.save' ? 'access' : 'setup';
  const isBoss = s => !!s && (s.role === 'owner' || s.role === 'manager');

  const live = l => l.st !== 'void';
  const unbilled = o => o.lines.filter(l => live(l) && !l.billed);

  /* ---------- money ---------- */
  function price(lines, set, cut = {}) {
    const sub = sum(lines, l => l.price * l.qty);
    let disc = 0;
    if (cut.pct) disc = Math.round(sub * cut.pct / 100);
    else if (cut.amt) disc = cut.amt;
    disc = Math.max(0, Math.min(sub, disc));
    const redeem = Math.max(0, Math.min(sub - disc, (cut.points || 0) * set.pointValue));
    const net = sub - disc - redeem;                       // discount comes off before GST
    const rate = set.gst;
    const taxable = set.gstIncluded ? Math.round(net * 100 / (100 + rate)) : net;
    const tax = set.gstIncluded ? net - taxable : 2 * Math.round(taxable * rate / 200);
    const cgst = Math.floor(tax / 2), sgst = tax - cgst;
    const raw = taxable + tax, total = Math.round(raw / 100) * 100;
    return { sub, disc, redeem, taxable, cgst, sgst, round: total - raw, total };
  }
  // Same dish + same options + same price prints as one row
  function rows(lines) {
    const m = new Map();
    for (const l of lines) {
      const k = [l.item, l.price, l.opts.join('|')].join('~');
      if (m.has(k)) m.get(k).qty += l.qty; else m.set(k, { name: l.name, opts: l.opts, price: l.price, qty: l.qty, cat: l.cat });
    }
    return [...m.values()];
  }

  /* ---------- lookups shared with the screens ---------- */
  /* A big table can seat separate groups (T7-A, T7-B), each with its own order and bill.
     A table with one group keeps the plain name; letters are given once a second group sits down. */
  const PARTS = 'ABCDEF';
  const ordersAt = (S, table) => Object.values(S.orders).filter(o => o.table === table && unbilled(o).length).sort((a, b) => (a.part || '').localeCompare(b.part || '') || a.at - b.at);
  const orderAt = (S, table) => ordersAt(S, table)[0];
  const freePart = (S, table, but) => [...PARTS].find(p => !ordersAt(S, table).some(o => o !== but && o.part === p));
  function letter(S, ctx, table) { for (const x of ordersAt(S, table)) if (!x.part) { x.part = freePart(S, table, x); ctx.touch('orders', x.id); } }
  function orderState(o) {
    if (!o) return 'free';
    if (o.ask) return 'bill';
    if (o.lines.some(l => l.st === 'ready')) return 'ready';
    if (o.lines.some(l => l.st === 'new' && l.acc)) return 'cooking';
    if (o.lines.some(l => l.st === 'new')) return 'sent';
    return 'eating';
  }
  const openShift = S => Object.values(S.shifts).find(s => !s.closedAt) || null;
  function settle(S, s, counted, ctx) {                    // works out what the drawer should hold, and closes it
    const mine = Object.values(S.bills).filter(b => b.shift === s.id && !b.cancelled), by = { cash: 0, upi: 0, card: 0 };
    for (const b of mine) for (const p of b.payments) by[p.m] += p.amt;
    s.sales = by; s.bills = mine.length; s.moved = sum(s.moves, m => m.amt); s.expected = s.float + by.cash + s.moved;
    s.counted = counted == null ? s.expected : counted; s.diff = s.counted - s.expected; s.closedAt = ctx.now; s.closedBy = ctx.actor.name;
    ctx.touch('shifts', s.id);
  }
  // With the drawer switched off (settings.drawer), bills still need a shift: one opens by itself each day.
  function dayShift(S, ctx) {
    let s = openShift(S); if (s && dayKey(s.at) === dayKey(ctx.now)) return s;
    if (s) { settle(S, s, null, ctx); s.auto = true; ctx.rolled = true; }
    const id = uid(); s = S.shifts[id] = { id, at: ctx.now, by: ctx.actor.name, float: 0, moves: [], auto: true }; ctx.touch('shifts', id); return s;
  }
  const label = (S, o) => o.type === 'dine' ? (S.tables[o.table] ? S.tables[o.table].name : 'Table') + (o.part ? '-' + o.part : '') : `Token ${o.token}`;

  // One kitchen ticket = everything sent in one go, optionally for one station
  function tickets(S, station) {
    const m = new Map();
    for (const o of Object.values(S.orders)) for (const l of o.lines) {
      if (station && l.stn !== station) continue;
      const k = o.id + ':' + l.kot;
      if (!m.has(k)) m.set(k, { key: k, order: o.id, kot: l.kot, at: l.at, by: l.by, title: label(S, o), type: o.type, name: o.name, lines: [] });
      m.get(k).lines.push(l);
    }
    const cooking = [], ready = [];
    for (const t of m.values()) {
      const need = t.lines.some(l => l.st === 'new' || (l.st === 'void' && !l.ack));
      t.fresh = t.lines.some(l => l.st === 'new' && !l.acc);
      if (need) cooking.push(t);
      else if (t.lines.some(l => l.st === 'ready')) ready.push(t);
    }
    const old = (a, b) => a.at - b.at || a.kot - b.kot;
    return { cooking: cooking.sort(old), ready: ready.sort(old) };
  }

  /* ---------- customers and points ---------- */
  function custView(c, set, now) {
    const since = now - set.visitDays * 864e5;
    return { phone: c.phone, name: c.name, points: c.points, visits: c.visits.length, recent: c.visits.filter(t => t > since).length, spent: c.spent || 0, last: c.visits.length ? c.visits[c.visits.length - 1] : 0, first: c.visits.length ? c.visits[0] : 0, off: !!c.off };
  }

  /* ---------- commands ---------- */
  // ctx: { now, actor, approver, touch(kind,id), drop(kind,id), log(text) }
  function shut(S, ctx, o) {
    if (o.lines.every(l => (live(l) && l.billed && l.st === 'served') || (l.st === 'void' && l.ack && !l.tell))) { delete S.orders[o.id]; ctx.drop('orders', o.id); }
    else ctx.touch('orders', o.id);
  }
  function needBoss(ctx, what) { if (!isBoss(ctx.actor) && !isBoss(ctx.approver)) no(`${what} needs a manager PIN.`); return isBoss(ctx.actor) ? ctx.actor : ctx.approver; }
  const getOrder = (S, id) => (Object.prototype.hasOwnProperty.call(S.orders, id) ? S.orders[id] : no('That order is already closed.'));
  const own = (map, id) => Object.prototype.hasOwnProperty.call(map, id) ? map[id] : null;
  function daily(S, ctx, name) {
    const d = dayKey(ctx.now), m = S.meta.main; if (!m[name] || m[name].day !== d) m[name] = { day: d, n: 0 };
    ctx.touch('meta', 'main'); return ++m[name].n;
  }
  function pickLines(o, ids) { const set = new Set(ids || []); const l = o.lines.filter(x => set.has(x.id)); if (!l.length) no('Nothing was selected.'); return l; }

  const DO = {
    'order.send'(S, a, ctx) {
      const type = ['dine', 'take', 'deliver'].includes(a.type) ? a.type : no('Choose dine-in or takeaway.');
      if (!Array.isArray(a.lines) || !a.lines.length || a.lines.length > 100) no('Add at least one item.');
      let o = a.order ? own(S.orders, a.order) : null;
      let part = null;
      if (type === 'dine') {
        const t = own(S.tables, a.table) || no('Choose a table.'), here = ordersAt(S, t.id);
        if (a.part === 'new') {                               // another group sits at a table that is already in use
          o = null; if (here.length) { if (here.length >= PARTS.length) no(`${t.name} already has ${PARTS.length} groups.`); letter(S, ctx, t.id); part = freePart(S, t.id); }
        } else if (a.part) {
          if (typeof a.part !== 'string' || a.part.length !== 1 || !PARTS.includes(a.part)) no('Choose a group.');
          o = here.find(x => x.part === a.part) || null;
          if (!o && here.length) { if (here.length >= PARTS.length) no(`${t.name} already has ${PARTS.length} groups.`); letter(S, ctx, t.id); part = freePart(S, t.id); }
        } else {
          if (here.length > 1) no(`${t.name} has ${here.length} groups. Open the group you want.`);
          o = here[0] || null;
        }
      }
      if (a.order && type !== 'dine' && !o) no('That order is already closed.');
      const built = a.lines.map(x => {
        const it = own(S.items, x.item); if (!it || it.gone) no('An item is no longer on the menu.');
        if (it.out) no(`${it.name} is sold out.`);
        const picked = new Map((x.opts || []).map(p => [`${p[0]}:${p[1]}`, p]));
        let extra = 0; const names = [];
        (it.groups || []).forEach((g, gi) => {
          const chosen = g.opts.filter((_, oi) => picked.has(`${gi}:${oi}`));
          if (chosen.length < g.min) no(`Choose ${g.name.toLowerCase()} for ${it.name}.`);
          if (chosen.length > g.max) no(`Too many choices for ${it.name}.`);
          chosen.forEach(c => { extra += c.price; names.push(c.name); });
        });
        return { id: uid(), item: it.id, name: it.name, alt: it.alt || '', cat: it.cat, veg: it.veg, price: it.price + extra, qty: int(x.qty, 1, 99, 'Quantity'), opts: names, note: text(x.note, 120), stn: S.cats[it.cat].stn, st: 'new' };
      });
      if (!o) {
        o = { id: uid(), type, table: type === 'dine' ? a.table : null, token: type === 'dine' ? null : daily(S, ctx, 'token'), at: ctx.now, by: ctx.actor.name, byId: ctx.actor.id, guests: int(a.guests || 1, 1, 60, 'Guests'), name: text(a.name, 40), lines: [], ask: false };
        if (part) o.part = part;
        S.orders[o.id] = o;
      } else { if (a.guests) o.guests = int(a.guests, 1, 60, 'Guests'); if (a.name) o.name = text(a.name, 40); }
      const kot = daily(S, ctx, 'kot');
      for (const l of built) o.lines.push(Object.assign(l, { kot, at: ctx.now, by: ctx.actor.name, byId: ctx.actor.id, byRole: ctx.actor.role }));   // the role says who is told when it is ready
      o.ask = false; ctx.touch('orders', o.id);
      const n = sum(built, l => l.qty); ctx.log(`Sent ${n} item${n === 1 ? '' : 's'} for ${label(S, o)} to the kitchen, Order #${kot}`);
      return { order: o.id, kot, token: o.token, where: label(S, o) };
    },
    'order.move'(S, a, ctx) {
      const o = getOrder(S, a.order); if (o.type !== 'dine') no('Only table orders can move.');
      const to = own(S.tables, a.table) || no('Choose a table.'), from = label(S, o), here = ordersAt(S, to.id).filter(x => x !== o);
      const join = there => { there.lines.push(...o.lines); there.guests = Math.min(60, there.guests + o.guests); there.ask = false; delete S.orders[o.id]; ctx.drop('orders', o.id); ctx.touch('orders', there.id); ctx.log(`Joined ${from} into ${label(S, there)}`); return { order: there.id, where: label(S, there) }; };
      if (a.into) return join(here.find(x => x.id === a.into) || no('That group has already paid. Choose again.'));
      if (o.table === to.id) no('That is the same table.');
      if (here.length && !a.apart) { if (here.length > 1) no(`${to.name} has ${here.length} groups. Choose which one to join.`); return join(here[0]); }
      if (here.length) { if (here.length >= PARTS.length) no(`${to.name} already has ${PARTS.length} groups.`); letter(S, ctx, to.id); o.table = to.id; o.part = freePart(S, to.id, o); }
      else { o.table = to.id; delete o.part; }
      ctx.touch('orders', o.id); ctx.log(`Moved ${from} to ${label(S, o)}`); return { order: o.id, where: label(S, o) };
    },
    // How many people sit at a table's order: changed on its own, without sending more food
    'order.guests'(S, a, ctx) { const o = getOrder(S, a.order); if (o.type !== 'dine') no('Only a table has guests.'); const g = int(a.guests, 1, 60, 'Guests'); if (o.guests === g) return {}; o.guests = g; ctx.touch('orders', o.id); ctx.log(`${label(S, o)} now has ${g} guest${g === 1 ? '' : 's'}`); return {}; },
    'order.ask'(S, a, ctx) { const o = getOrder(S, a.order); o.ask = a.on !== false; ctx.touch('orders', o.id); return {}; },
    'line.ready'(S, a, ctx) { const o = getOrder(S, a.order); for (const l of pickLines(o, a.lines)) if (l.st === 'new') { l.st = 'ready'; l.acc = l.acc || ctx.now; l.readyAt = ctx.now; } else if (l.st === 'void') l.ack = true; shut(S, ctx, o); return {}; },
    'line.accept'(S, a, ctx) { const o = getOrder(S, a.order); for (const l of pickLines(o, a.lines)) if (l.st === 'new' && !l.acc) l.acc = ctx.now; ctx.touch('orders', o.id); return {}; },
    'line.reject'(S, a, ctx) {
      const o = getOrder(S, a.order), ls = pickLines(o, a.lines).filter(l => l.st === 'new'), reason = text(a.reason, 80) || no('Choose a reason.'); if (!ls.length) no('Those items are already done.');
      for (const l of ls) { l.st = 'void'; l.ack = true; l.tell = true; l.why = reason; }                       // the waiter and counter are told
      ctx.log(`Kitchen rejected ${ls.map(l => `${l.qty} × ${l.name}`).join(', ')} on ${label(S, o)} (${reason})`); ctx.touch('orders', o.id); return {};
    },
    'line.told'(S, a, ctx) { const o = getOrder(S, a.order); for (const l of pickLines(o, a.lines)) delete l.tell; shut(S, ctx, o); return {}; },
    'line.back'(S, a, ctx) { const o = getOrder(S, a.order); for (const l of pickLines(o, a.lines)) if (l.st === 'ready') { l.st = 'new'; delete l.readyAt; } ctx.touch('orders', o.id); return {}; },
    'line.ack'(S, a, ctx) { const o = getOrder(S, a.order); for (const l of pickLines(o, a.lines)) if (l.st === 'void') l.ack = true; shut(S, ctx, o); return {}; },
    'line.serve'(S, a, ctx) {
      const o = getOrder(S, a.order), bills = new Set();
      for (const l of pickLines(o, a.lines)) if (l.st === 'ready') { l.st = 'served'; Object.assign(l, { servedAt: ctx.now, servedBy: ctx.actor.name, servedById: ctx.actor.id }); if (l.billed && S.bills[l.billed]) bills.add(l.billed); }
      // food served after it was paid for: the bill keeps who served it, so the reports still count it
      for (const id of bills) { S.bills[id].servers = byServer(o.lines.filter(l => l.billed === id), o.id); ctx.touch('bills', id); }
      shut(S, ctx, o); return {};
    },
    'line.void'(S, a, ctx) {
      const o = getOrder(S, a.order), l = pickLines(o, [a.line])[0]; if (!live(l)) no('That item is already cancelled.'); if (l.billed) no('That item is already billed.');
      const reason = text(a.reason, 80) || no('Choose a reason.'), qty = int(a.qty || l.qty, 1, l.qty, 'Quantity');
      const started = l.st !== 'new' || l.acc, boss = started ? needBoss(ctx, 'The kitchen has accepted this. Cancelling it') : ctx.actor;
      let v = l; if (qty < l.qty) { l.qty -= qty; v = Object.assign({}, l, { id: uid(), qty }); o.lines.push(v); }
      v.ack = v.st !== 'new' || !v.acc; v.st = 'void'; v.why = reason;
      ctx.log(`Cancelled ${qty} × ${l.name} on ${label(S, o)} (${reason})${started ? `, approved by ${boss.name}` : ', before the kitchen accepted'}`); shut(S, ctx, o); return {};
    },
    'bill.pay'(S, a, ctx) {
      const set = S.meta.settings, shift = set.drawer ? openShift(S) || no('Open the cash drawer first.') : null, o = getOrder(S, a.order);
      let lines = unbilled(o), plan = null;
      if (a.picks) {                                         // some items only: split the bill
        plan = Object.entries(a.picks).map(([id, q]) => { const l = lines.find(x => x.id === id) || no('The order changed. Check the bill again.'); return [l, int(q, 1, l.qty, 'Quantity')]; });
        if (!plan.length) no('Choose the items to bill.');
        lines = plan.map(([l, q]) => Object.assign({}, l, { qty: q }));
      }
      if (!lines.length) no('Nothing left to bill.');
      const cut = {}; const d = a.discount || {};
      if (d.pct) cut.pct = Number(d.pct) > 0 && Number(d.pct) <= 100 ? Number(d.pct) : no('Discount is not valid.');
      else if (d.amt) cut.amt = int(d.amt, 1, 1e9, 'Discount');
      const phone = mobile(a.phone), name = person(a.name, 40, "The guest's name"), pts = !!set.points;   // points are switched off for now: set settings.points to bring them back
      let c = phone ? S.customers[phone] : null;
      if (a.points && !pts) no('Points are switched off.');
      if (a.points) { cut.points = int(a.points, 1, 1e6, 'Points'); if (!c || c.points < cut.points) no('Not enough points.'); }
      const p = price(lines, set, cut); if (cut.points) cut.points = Math.ceil(p.redeem / set.pointValue);
      const why = text(d.why, 60);
      if (p.disc) { if (p.disc * 100 > p.sub * set.maxDiscount) needBoss(ctx, `A discount above ${set.maxDiscount}%`); }
      const pays = (a.payments || []).map(x => ({ m: ['cash', 'upi', 'card'].includes(x.m) ? x.m : no('Choose how they paid.'), amt: int(x.amt, 1, 1e10, 'Amount') }));
      if (sum(pays, x => x.amt) !== p.total) no('The order changed. Check the total and take payment again.');
      const m = S.meta.main, fy = finYear(ctx.now); m.bills = m.bills || {}; m.bills[fy] = (m.bills[fy] || 0) + 1; ctx.touch('meta', 'main');
      const id = uid(), no_ = `${set.prefix}/${fy}/${pad(m.bills[fy], 5)}`;
      if (plan) for (const [l, q] of plan) { let t = l; if (q < l.qty) { l.qty -= q; t = Object.assign({}, l, { id: uid(), qty: q }); o.lines.push(t); } t.billed = id; }
      else for (const l of lines) l.billed = id;
      let earned = 0, bonus = 0;
      if (phone) {
        if (!c) c = S.customers[phone] = { phone, name: '', points: 0, visits: [], spent: 0 };
        delete c.off;                                               // an inactive guest who comes back is active again
        if (name) c.name = name;
        c.points -= cut.points || 0;
        if (pts) earned = Math.floor(p.total / 100 / set.rupeesPerPoint);
        const today = dayKey(ctx.now); if (!c.visits.some(t => dayKey(t) === today)) {
          c.visits.push(ctx.now); const n = c.visits.filter(t => t > ctx.now - set.visitDays * 864e5).length;
          if (pts && set.visitEvery && n % set.visitEvery === 0) bonus = set.visitBonus;
        }
        c.points += earned + bonus; c.spent += p.total; ctx.touch('customers', phone);
      }
      const kots = [...new Set(lines.map(l => l.kot))].sort((x, y) => x - y);
      const bill = Object.assign({ id, no: no_, at: ctx.now, by: ctx.actor.name, shift: (shift || dayShift(S, ctx)).id, type: o.type, where: label(S, o), order: o.id, kots, token: o.token || null, guests: plan ? 0 : o.guests, waiter: o.by, staff: byStaff(lines, o.id), servers: byServer(lines, o.id), cook: { n: lines.filter(l => l.readyAt).length, ms: sum(lines.filter(l => l.readyAt), l => l.readyAt - l.at) }, rows: rows(lines), gst: set.gst, gstIncluded: set.gstIncluded, payments: pays, tendered: a.tendered ? int(a.tendered, 0, 1e10, 'Cash') : 0, phone: phone || '', custName: c ? c.name : name, member: !!phone, points: { used: cut.points || 0, earned, bonus, left: c ? c.points : 0 }, why }, p);
      S.bills[id] = bill; ctx.touch('bills', id); ctx.log(`Bill ${no_} of ${rs(p.total)} for ${label(S, o)}, ${pays.length ? `paid by ${[...new Set(pays.map(x => ({ cash: 'cash', upi: 'UPI', card: 'card' })[x.m]))].join(' and ')}` : 'nothing to pay'}${plan ? ', part of the table' : ''} (${kots.map(k => '#' + k).join(', ')})`);
      if (p.disc) ctx.log(`Discount ${rs(p.disc)} on ${no_}${why ? ` (${why})` : ''}${ctx.approver ? `, approved by ${ctx.approver.name}` : ''}`);
      o.ask = false;
      if (!unbilled(o).length && o.type === 'dine') for (const l of o.lines) if (l.st === 'ready') l.st = 'served';
      shut(S, ctx, o); return ctx.rolled ? { bill, rolled: true } : { bill };
    },
    'bill.send'(S, a, ctx) {                                // the guest asked for the bill on WhatsApp or SMS: keep a note of where it went
      const b = own(S.bills, a.bill) || no('Bill not found.'), to = mobile(a.phone) || no('Enter the mobile number.');
      const via = a.via === 'wa' || a.via === 'sms' ? a.via : no('Choose WhatsApp or SMS.');
      const name = person(a.name, 40, "The guest's name");
      if (!b.phone) { b.phone = to; b.member = false; }                 // a number added after payment: saved, but no points for this bill
      if (name) b.custName = name;
      const c = S.customers[to] || (S.customers[to] = { phone: to, name: '', points: 0, visits: [], spent: 0 }); delete c.off; if (name) c.name = name; else if (!b.custName && c.name) b.custName = c.name; ctx.touch('customers', to);
      b.sent = (b.sent || []).concat({ at: ctx.now, by: ctx.actor.name, via, to }).slice(-20); ctx.touch('bills', b.id);
      ctx.log(`Sent bill ${b.no} by ${via === 'wa' ? 'WhatsApp' : 'SMS'} to the mobile ending ${to.slice(-4)}`); return {};
    },
    'cust.save'(S, a, ctx) {                                // correct a guest's name, or (owner) make them inactive. Never removed: their bills point to them.
      const c = own(S.customers, String(a.phone || '')) || no('Guest not found.'), end = c.phone.slice(-4);
      if (a.remove) no('Guests cannot be removed. Make them inactive instead.');
      if ('off' in a) {
        if (ctx.actor.role !== 'owner') no('Only the owner can do that.'); if (!!c.off === !!a.off) return {};
        if (a.off) c.off = true; else delete c.off; ctx.touch('customers', c.phone); ctx.log(`Made the guest with the mobile ending ${end} ${a.off ? 'inactive' : 'active again'}`); return {};
      }
      const name = person(a.name, 40, "The guest's name"), old = c.name; if (name === old) return {};
      c.name = name; ctx.touch('customers', c.phone); ctx.log(`Guest with the mobile ending ${end}: name ${old ? `changed from ${old} to` : 'set to'} ${name || 'blank'}`); return {};
    },
    'bill.cancel'(S, a, ctx) {
      const b = own(S.bills, a.bill) || no('Bill not found.'); if (b.cancelled) no('That bill is already cancelled.');
      const sh = openShift(S); if (!sh || sh.id !== b.shift) no('Only bills from the open drawer can be cancelled.');
      const reason = text(a.reason, 80) || no('Give a reason.');
      const o = Object.values(S.orders).find(x => x.lines.some(l => l.billed === b.id));                         // food still on its way: the order opens again
      if (o && o.type === 'dine') {                                                                              // new guests sat there since: the order comes back as its own group
        const others = ordersAt(S, o.table).filter(x => x !== o);
        if (others.length >= PARTS.length) no(`${label(S, o)} has ${others.length} other groups now. Bill one of them first.`);
        if (others.length) {
          if (!o.part || others.some(x => x.part === o.part)) delete o.part;
          const take = () => [...PARTS].find(p => p !== o.part && !others.some(y => y.part === p));
          for (const x of others) if (!x.part) { x.part = take(); ctx.touch('orders', x.id); }
          if (!o.part) o.part = take(); ctx.touch('orders', o.id);
        }
      }
      if (o) { for (const l of o.lines) if (l.billed === b.id) delete l.billed; shut(S, ctx, o); }
      b.cancelled = { at: ctx.now, by: ctx.actor.name, reason }; ctx.touch('bills', b.id);
      const c = b.phone && b.member !== false && S.customers[b.phone]; if (c) { c.points = Math.max(0, c.points + b.points.used - b.points.earned - b.points.bonus); c.spent -= b.total; const d = dayKey(b.at); if (!Object.values(S.bills).some(x => x !== b && !x.cancelled && x.phone === c.phone && dayKey(x.at) === d)) c.visits = c.visits.filter(t => dayKey(t) !== d); ctx.touch('customers', c.phone); }
      ctx.log(`Cancelled bill ${b.no} of ${rs(b.total)} (${reason})`); return {};
    },
    'shift.open'(S, a, ctx) { if (openShift(S)) no('The drawer is already open.'); const id = uid(); S.shifts[id] = { id, at: ctx.now, by: ctx.actor.name, float: int(a.float, 0, 1e9, 'Opening cash'), moves: [] }; ctx.touch('shifts', id); ctx.log(`Opened the drawer with ${rs(S.shifts[id].float)}`); return {}; },
    'shift.cash'(S, a, ctx) { const s = openShift(S) || no('Open the cash drawer first.'); const amt = int(a.amt, 1, 1e9, 'Amount'), why = text(a.why, 60) || no('Say what it was for.'); s.moves.push({ at: ctx.now, by: ctx.actor.name, amt: a.out ? -amt : amt, why }); ctx.touch('shifts', s.id); ctx.log(`${a.out ? 'Took' : 'Added'} ${rs(amt)} ${a.out ? 'from' : 'to'} the drawer (${why})`); return {}; },
    'shift.close'(S, a, ctx) {
      const s = openShift(S) || no('The drawer is not open.');
      const waiting = Object.values(S.orders).filter(o => unbilled(o).length).length; if (waiting) no(`${waiting} order${waiting > 1 ? 's are' : ' is'} still unpaid. Bill ${waiting > 1 ? 'them' : 'it'} first.`);
      for (const o of Object.values(S.orders)) { delete S.orders[o.id]; ctx.drop('orders', o.id); }                 // paid orders nobody marked as served
      settle(S, s, int(a.counted, 0, 1e10, 'Counted cash'), ctx); ctx.log(`Closed the drawer: counted ${rs(s.counted)}, expected ${rs(s.expected)}`); return { shift: s };
    },
    'item.stock'(S, a, ctx) { const it = own(S.items, a.item) || no('Item not found.'); it.out = !!a.out; ctx.touch('items', it.id); ctx.log(`${it.name} marked ${it.out ? 'sold out' : 'available'}`); return {}; },
    'item.save'(S, a, ctx) {
      const old = a.id ? own(S.items, a.id) || no('Item not found.') : null, id = old ? old.id : uid();
      if (a.gone) { old.gone = true; ctx.touch('items', id); ctx.log(`Removed ${old.name} from the menu`); return {}; }
      const cat = own(S.cats, a.cat) || no('Choose a category.'), name = text(a.name, 60) || no('Give the item a name.'), code = text(a.code, 6) || (old ? old.code : freeCode(S, cat));
      if (Object.values(S.items).some(i => i.id !== id && !i.gone && i.code === code)) no(`Code ${code} is already used.`);
      const it = { id, code, name, alt: text(a.alt, 60), cat: cat.id, price: int(a.price, 0, 1e8, 'Price'), veg: ['v', 'n', 'e'].includes(a.veg) ? a.veg : 'v', out: old ? old.out : false, groups: 'groups' in a ? choices(a.groups) : old ? old.groups : [], desc: 'desc' in a ? text(a.desc, 160) : old ? old.desc || '' : '', photo: old ? old.photo || 0 : 0 };
      if (a.photo) { if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(a.photo) || a.photo.length > 2e5) no('That photo could not be used.'); S.photos[id] = { id, data: a.photo }; it.photo = ctx.now; ctx.touch('photos', id); }
      else if (a.photo === '') { delete S.photos[id]; it.photo = 0; ctx.drop('photos', id); }
      if (old && old.price !== it.price) ctx.log(`${name} price ${rs(old.price)} to ${rs(it.price)}`); else if (!old) ctx.log(`Added ${name} at ${rs(it.price)}`); else ctx.log(`Edited ${name}`);
      S.items[id] = it; ctx.touch('items', id); return { id };
    },
    'cat.save'(S, a, ctx) {
      const old = a.id ? own(S.cats, a.id) || no('Category not found.') : null;
      if (a.remove) { if (Object.values(S.items).some(i => i.cat === old.id && !i.gone)) no('Move or remove its items first.'); if (Object.keys(S.cats).length < 2) no('Keep at least one category.'); for (const i of Object.values(S.items)) if (i.cat === old.id) { delete S.items[i.id]; ctx.drop('items', i.id); } delete S.cats[old.id]; ctx.drop('cats', old.id); ctx.log(`Removed category ${old.name}`); return {}; }
      const name = text(a.name, 24) || no('Give the category a name.'); if (Object.values(S.cats).some(c => c !== old && c.name.toLowerCase() === name.toLowerCase())) no(`${name} already exists.`);
      const id = old ? old.id : uid(); S.cats[id] = { id, name, stn: text(a.stn, 16) || 'Kitchen', n: old ? old.n : Math.max(-1, ...Object.values(S.cats).map(c => c.n)) + 1 }; ctx.touch('cats', id); ctx.log(old ? (old.name !== name ? `Renamed category ${old.name} to ${name}` : `Edited category ${name}`) : `Added category ${name}`); return { id };
    },
    'web.save'(S, a, ctx) {
      const url = text(a.url, 300); if (url) { let u; try { u = new URL(url); } catch { no('Paste the full link, starting with https://'); } if (u.protocol !== 'https:' || u.username) no('The link must start with https://'); }
      S.meta.web = { url, key: (S.meta.web && S.meta.web.key) || a.key }; ctx.touch('meta', 'web'); ctx.log(url ? 'Connected the menu to the website' : 'Disconnected the website'); return {};
    },
    'table.save'(S, a, ctx) {
      if (a.remove) { const t = own(S.tables, a.id) || no('Table not found.'); if (orderAt(S, t.id)) no('That table has an open order.'); delete S.tables[t.id]; ctx.drop('tables', t.id); ctx.log(`Removed table ${t.name}`); return {}; }
      const id = a.id ? (own(S.tables, a.id) || no('Table not found.')).id : uid(), name = text(a.name, 8) || no('Give the table a name.');
      if (Object.values(S.tables).some(t => t.id !== id && t.name.toLowerCase() === name.toLowerCase())) no(`${name} already exists.`);
      const was = S.tables[id], area = text(a.area, 24) || 'Main', shape = own(SHAPES, a.shape) ? a.shape : was && was.shape ? was.shape : null;
      const t = { id, name, area, seats: int(a.seats || 4, 1, 40, 'Seats'), n: was ? was.n : ctx.now };
      if (shape) t.shape = shape;
      if (was && was.area === area && Number.isInteger(was.x)) { t.x = was.x; t.y = was.y; if (was.rot) t.rot = true; }   // stays where it was on the plan; a new area places it again
      S.tables[id] = t; ctx.touch('tables', id); ctx.log(`${was ? 'Edited' : 'Added'} table ${name}`); return { id };
    },
    // The plan of one area: where each table and fixture sits. Or a new name for the area.
    'floor.save'(S, a, ctx) {
      const area = text(a.area, 24), ts = Object.values(S.tables).filter(t => t.area === area); if (!ts.length) no('That area has no tables.');
      const list = floors(S);
      if ('rename' in a) {
        const to = text(a.rename, 24) || no('Give the area a name.'); if (to === area) return {};
        if (to.toLowerCase() !== area.toLowerCase() && areas(S).some(x => x.toLowerCase() === to.toLowerCase())) no(`${to} already exists.`);
        for (const t of ts) { t.area = to; ctx.touch('tables', t.id); }
        S.meta.floor = { areas: list.filter(f => f.name !== to).map(f => f.name === area ? Object.assign({}, f, { name: to }) : f) }; ctx.touch('meta', 'floor');
        ctx.log(`Renamed the area ${area} to ${to}`); return {};
      }
      const cols = int(a.cols, 6, 40, 'The width'), rows = int(a.rows, 4, 40, 'The depth'), boxes = [];
      const fits = (what, x, y, w, h) => { if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x + w > cols || y + h > rows) no(`${what} does not fit inside the area. Make the area bigger or move it.`); const b = { what, x, y, w, h }, hit = boxes.find(o => overlap(o, b)); if (hit) no(`${hit.what} and ${what} overlap. Move one of them.`); boxes.push(b); };
      if (a.fix != null && !Array.isArray(a.fix)) no('The plan is not valid.'); if ((a.fix || []).length > 60) no('Up to 60 fixtures in one area.');
      const fix = (a.fix || []).map(f => {
        const k = f && own(FIX, f.k) ? f.k : no('Choose what the fixture is.'), w = int(f.w, 1, 40, 'A size'), h = int(f.h, 1, 40, 'A size'), label = text(f.label, 20);
        fits(label || FIX[k], Number(f.x), Number(f.y), w, h); const o = { k, x: Number(f.x), y: Number(f.y), w, h }; if (label) o.label = label; return o;
      });
      const pos = a.tables && typeof a.tables === 'object' ? a.tables : {};
      const next = ts.map(t => {
        const p = own(pos, t.id) || no(`Place ${t.name} on the plan.`), shape = own(SHAPES, p.shape) ? p.shape : no('Choose a shape for each table.'), q = Object.assign({}, t, { shape, x: Number(p.x), y: Number(p.y) });
        if (p.rot) q.rot = true; else delete q.rot; const z = size(q); fits(t.name, q.x, q.y, z.w, z.h); return q;
      });
      for (const q of next) { S.tables[q.id] = q; ctx.touch('tables', q.id); }
      S.meta.floor = { areas: [...list.filter(f => f.name !== area), { name: area, cols, rows, fix }] }; ctx.touch('meta', 'floor');
      ctx.log(`Changed the layout of ${area}`); return {};
    },
    'staff.save'(S, a, ctx) {   // the host has already turned a.pin into a.hash and checked it is unique
      const old = a.id ? own(S.staff, a.id) || no('Staff not found.') : null;
      const lastOwner = old && old.role === 'owner' && Object.values(S.staff).filter(s => s.role === 'owner' && !s.off).length === 1;
      if (a.off) {                                                  // never deleted: orders and bills keep pointing to them
        if (!old) no('Staff not found.'); if (old.off) return {}; if (old.id === ctx.actor.id) no('You cannot make yourself inactive.'); if (lastOwner) no('There must be at least one owner.');
        old.off = true; ctx.touch('staff', old.id); ctx.log(`Made ${old.name} inactive`); return {};
      }
      if (old && old.off && !a.hash) no(`Choose a new 4-digit PIN to make ${old.name} active again.`);
      const role = own(ROLES, a.role) ? a.role : no('Choose a role.'); if (lastOwner && role !== 'owner') no('There must be at least one owner.');
      if (!old && !a.hash) no('Choose a 4-digit PIN.');
      const id = old ? old.id : uid(), s = { id, name: person(a.name, 30) || no('Enter a name.'), role, hash: a.hash || old.hash, sample: a.hash ? false : old.sample };
      S.staff[id] = s; ctx.touch('staff', id); ctx.log(`${!old ? 'Added' : old.off ? 'Made active again:' : 'Updated'} ${s.name} as ${ROLES[role]}`); return { id };
    },
    'settings.save'(S, a, ctx) {
      const s = Object.assign({}, S.meta.settings);
      for (const k of ['name', 'address', 'phone', 'gstin', 'fssai', 'upi', 'footer']) if (k in a) s[k] = text(a[k], 120);
      if (!s.name) no('Enter the restaurant name.');
      if (s.phone && !/^\+?[\d -]{6,16}$/.test(s.phone)) no('The phone number can only have digits, spaces and a + in front.');
      if ('prefix' in a) s.prefix = /^[A-Za-z0-9]{1,4}$/.test(a.prefix) ? a.prefix.toUpperCase() : no('Bill prefix: 1 to 4 letters or numbers.');
      if (s.upi && !/^[\w.\-]{2,}@[A-Za-z][\w.]*$/.test(s.upi)) no('UPI ID should look like name@bank.');
      if (s.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(s.gstin = s.gstin.toUpperCase())) no('GSTIN should be 15 characters, like 37ABCDE1234F1Z5.');
      if ('gst' in a) s.gst = [0, 5, 12, 18].includes(Number(a.gst)) ? Number(a.gst) : no('Choose a GST rate.');
      if ('gstIncluded' in a) s.gstIncluded = !!a.gstIncluded; if ('printKot' in a) s.printKot = !!a.printKot; if ('points' in a) s.points = !!a.points; if ('drawer' in a && !!a.drawer !== !!s.drawer) { s.drawer = !!a.drawer; const auto = openShift(S); if (s.drawer && auto && auto.auto) settle(S, auto, null, ctx); ctx.log(`Cash drawer ${s.drawer ? 'switched on' : 'switched off'}`); }
      const range = { maxDiscount: [0, 100], rupeesPerPoint: [1, 100000], visitEvery: [0, 365], visitDays: [1, 365], visitBonus: [0, 100000], lateMin: [2, 120], lockMin: [0, 240] };
      for (const k in range) if (k in a) s[k] = int(a[k], ...range[k], 'A setting');
      if (a.access && typeof a.access === 'object') {                  // who may do what: only the owner reaches settings.save
        const acc = {}, said = [];
        for (const x of ACCESS) for (const r of x.roles) { const on = a.access[x.key] && typeof a.access[x.key][r] === 'boolean' ? a.access[x.key][r] : accessOn(s, x, r); (acc[x.key] = acc[x.key] || {})[r] = on; if (on !== accessOn(S.meta.settings, x, r)) said.push(`${ROLES[r]}: ${x.name.toLowerCase()} ${on ? 'allowed' : 'not allowed'}`); }
        s.access = acc; S.meta.settings = s; ctx.touch('meta', 'settings'); said.forEach(w => ctx.log(w)); return {};
      }
      S.meta.settings = s; ctx.touch('meta', 'settings'); ctx.log('Changed settings'); return {};
    }
  };

  /* ---------- floor plan: every area is a grid of square cells, like a seating map ---------- */
  const SHAPES = { square: 'Square', round: 'Round', long: 'Long table', booth: 'Booth', sofa: 'Sofa', stool: 'Bar stool' };
  const FIX = { door: 'Entrance', bar: 'Bar counter', cash: 'Cash counter', kitchen: 'Kitchen', window: 'Window', wall: 'Wall', plant: 'Plants', wash: 'Washroom', stage: 'Stage', stairs: 'Stairs' };
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  // How many cells a table takes. The shape and the seats decide it; rot turns it a quarter.
  function size(t) {
    const n = t.seats || 4, shape = own(SHAPES, t.shape || '') ? t.shape : n > 6 ? 'long' : 'square'; let w, h;
    if (shape === 'stool') w = h = 1;
    else if (shape === 'long') { w = Math.min(8, Math.max(3, Math.ceil(n / 2) + 1)); h = 2; }
    else if (shape === 'booth') { w = Math.min(6, Math.max(2, Math.ceil(n / 2))); h = 3; }
    else if (shape === 'sofa') { w = Math.min(6, Math.max(3, Math.ceil(n / 2) + 1)); h = 2; }
    else w = h = n > 4 ? 3 : 2;
    return t.rot && w !== h ? { w: h, h: w, shape } : { w, h, shape };
  }
  const floors = S => (S.meta && S.meta.floor && Array.isArray(S.meta.floor.areas) ? S.meta.floor.areas : S.floor && Array.isArray(S.floor.areas) ? S.floor.areas : []);
  // Areas in the order their first table was added
  function areas(S) { const seen = []; for (const t of Object.values(S.tables).sort((a, b) => a.n - b.n)) if (!seen.includes(t.area)) seen.push(t.area); return seen; }
  // One area ready to draw. A table with no place yet, or one that no longer fits, goes to the first free spot.
  function plan(S, area) {
    const f = floors(S).find(x => x.name === area) || null, ts = Object.values(S.tables).filter(t => t.area === area).sort((a, b) => a.n - b.n);
    const all = ts.map(t => Object.assign({ t }, size(t)));
    const cols = Math.max(f ? f.cols : 14, ...all.map(r => r.w + 2)), fix = f ? f.fix.filter(x => x.x + x.w <= cols) : [], busy = fix.slice(), out = [], loose = [];
    const free = (x, y, w, hh) => x >= 0 && y >= 0 && x + w <= cols && !busy.some(b => overlap(b, { x, y, w, h: hh }));
    for (const r of all) { if (Number.isInteger(r.t.x) && Number.isInteger(r.t.y) && free(r.t.x, r.t.y, r.w, r.h)) { r.x = r.t.x; r.y = r.t.y; busy.push(r); out.push(r); } else loose.push(r); }
    for (const r of loose) {                                 // reading order, with a free cell around each table
      let done = false;
      for (let y = 1; y < 400 && !done; y++) for (let x = 1; x + r.w < cols && !done; x++) {
        if (!busy.some(b => overlap(b, { x: x - 1, y: y - 1, w: r.w + 2, h: r.h + 2 }))) { r.x = x; r.y = y; busy.push(r); out.push(r); done = true; }
      }
    }
    const rows = Math.min(400, Math.max(f ? f.rows : 0, 4, ...busy.map(b => b.y + b.h + (f && !loose.length ? 0 : 1))));
    return { name: area, cols, rows, fix, tables: out, saved: !!f };
  }

  function freeCode(S, cat) { const used = new Set(Object.values(S.items).filter(i => !i.gone).map(i => i.code)); let n = (cat.n + 1) * 100 + 1; while (used.has(String(n))) n++; return String(n); }
  // Sizes and extras arrive as [{ name, pick: 'one' | 'maybe' | 'many', opts: [{ name, price }] }]
  function choices(gs) {
    if (!Array.isArray(gs) || gs.length > 8) no('Too many choices.');
    return gs.map(g => {
      const name = text(g.name, 24) || no('Give each choice a title, such as Size.'), opts = (Array.isArray(g.opts) ? g.opts : []).slice(0, 20).map(o => ({ name: text(o.name, 30) || no('An option has no name.'), price: int(o.price, 0, 1e7, 'Extra price') }));
      if (!opts.length) no(`Add options for ${name}.`); return { name, min: g.pick === 'one' ? 1 : 0, max: g.pick === 'many' ? opts.length : 1, opts };
    });
  }
  // The menu as customers and the website see it. Prices in rupees.
  function menu(S, photo) {
    const s = S.meta ? S.meta.settings : S.settings, items = Object.values(S.items).filter(i => !i.gone).sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
    return { restaurant: s.name, currency: 'INR', gstPercent: s.gst, gstIncluded: s.gstIncluded, categories: Object.values(S.cats).sort((a, b) => a.n - b.n).map(c => ({ id: c.id, name: c.name, items: items.filter(i => i.cat === c.id).sort((a, b) => !!a.out - !!b.out).map(i => ({ id: i.id, name: i.name, description: i.desc || '', price: i.price / 100, type: { v: 'veg', n: 'nonveg', e: 'egg' }[i.veg], soldOut: !!i.out, photo: i.photo ? photo(i) : null, choices: i.groups.map(g => ({ name: g.name, required: g.min > 0, max: g.max, options: g.opts.map(o => ({ name: o.name, extra: o.price / 100 })) })) })) })).filter(c => c.items.length) };
  }

  // Commands from other files, such as import-export.js. Only the owner may run them.
  function register(name, f) { if (own(DO, name)) throw new Error(name + ' exists'); DO[name] = f; CAN.owner.push(name); }
  function run(S, cmd, args, ctx) {
    const f = own(DO, cmd) || no('Unknown action.');
    if (!ctx.actor || !allowed(S, ctx.actor.role, cmd)) no('Your login cannot do that.');
    return f(S, args || {}, ctx);
  }

  /* ---------- reports ---------- */
  // Who took what. Orders = times they sent something to the kitchen.
  function byStaff(lines, order) {
    const m = {}; for (const l of lines) { const t = m[l.byId || l.by] = m[l.byId || l.by] || { name: l.by, kots: [], items: 0, amt: 0, dishes: {} }, k = order + ':' + l.kot; if (!t.kots.includes(k)) t.kots.push(k); t.items += l.qty; t.amt += l.qty * l.price; t.dishes[l.name] = (t.dishes[l.name] || 0) + l.qty; } return m;
  }
  // Who carried food to the guests. Any floor login can serve any order. A trip = one Served tap on one order.
  // Helped = dishes served for an order someone else took. Food a bill marks as served by itself counts for nobody.
  function byServer(lines, order) {
    const m = {}; for (const l of lines) { if (l.st !== 'served' || !l.servedById) continue; const t = m[l.servedById] = m[l.servedById] || { name: l.servedBy, trips: [], items: 0, helped: 0 }, k = order + ':' + l.servedAt; if (!t.trips.includes(k)) t.trips.push(k); t.items += l.qty; if ((l.byId || l.by) !== l.servedById) t.helped += l.qty; } return m;
  }
  function team(bills, orders) {
    const m = new Map(), get = (id, name) => { const x = m.get(id) || { id, name, kots: new Set(), items: 0, amt: 0, dishes: {}, trips: new Set(), served: 0, helped: 0 }; m.set(id, x); if (name) x.name = name; return x; };
    const put = (id, t) => { const x = get(id, t.name); t.kots.forEach(k => x.kots.add(k)); x.items += t.items; x.amt += t.amt; for (const d in t.dishes) x.dishes[d] = (x.dishes[d] || 0) + t.dishes[d]; };
    const gave = (id, t) => { const x = get(id, t.name); t.trips.forEach(k => x.trips.add(k)); x.served += t.items; x.helped += t.helped; };
    for (const b of bills) if (!b.cancelled) { for (const [id, t] of Object.entries(b.staff || {})) put(id, t); for (const [id, t] of Object.entries(b.servers || {})) gave(id, t); }
    for (const o of Object.values(orders || {})) { const un = unbilled(o); for (const [id, t] of Object.entries(byStaff(un, o.id))) put(id, t); for (const [id, t] of Object.entries(byServer(un, o.id))) gave(id, t); }
    return [...m.values()].map(x => ({ id: x.id, name: x.name, orders: x.kots.size, items: x.items, amt: x.amt, dishes: Object.entries(x.dishes).sort((a, b) => b[1] - a[1]).slice(0, 5), trips: x.trips.size, served: x.served, helped: x.helped })).sort((a, b) => b.orders - a.orders || b.trips - a.trips || b.amt - a.amt);
  }
  // What a login may see. The kitchen never receives prices, sales or customer numbers.
  function view(S, who, more = {}) {
    const boss = isBoss(who), sh = openShift(S), me = { id: who.id, name: who.name, role: who.role, can: Object.keys(DO).filter(c => allowed(S, who.role, c)) }, s = S.meta.settings, now = Date.now();
    if (who.role === 'kitchen') return { settings: { name: s.name, lateMin: s.lateMin }, cats: S.cats, items: {}, tables: S.tables, shift: null, staff: [], web: null, me, now, orders: Object.fromEntries(Object.values(S.orders).map(o => [o.id, { id: o.id, type: o.type, table: o.table, token: o.token, name: o.name, lines: o.lines.map(({ id, name, alt, qty, opts, note, stn, st, kot, at, by, acc, ack, readyAt }) => ({ id, name, alt, qty, opts, note, stn, st, kot, at, by, acc, ack, readyAt })) }])) };
    return { settings: s, cats: S.cats, items: Object.fromEntries(Object.entries(S.items).filter(([, i]) => !i.gone)), tables: S.tables, floor: S.meta.floor || { areas: [] }, orders: S.orders, shift: sh ? { id: sh.id, at: sh.at, by: sh.by } : null, staff: boss ? Object.values(S.staff).filter(x => !x.off || who.role === 'owner').map(x => ({ id: x.id, name: x.name, role: x.role, off: !!x.off, sample: !x.off && !!x.sample, on: !!(more.on && more.on.has(x.id)) })) : [], web: more.web || null, me, now, custVer: boss ? more.custVer || 0 : 0 };
  }
  function report(bills, orders) {
    const good = bills.filter(b => !b.cancelled), tally = {}, cats = {}, hours = Array(24).fill(0), hourBills = Array(24).fill(0), pay = { cash: 0, upi: 0, card: 0 }, cook = { n: 0, ms: 0 }, type = { dine: 0, take: 0, deliver: 0 }, days = {}, dayBills = {}, kots = new Set(), heat = Array.from({ length: 7 }, () => Array(24).fill(0)), dayType = {}, hourType = Array.from({ length: 24 }, () => ({ dine: 0, take: 0, deliver: 0 })), daySold = {}, dayKots = {}, hourSold = Array(24).fill(0), hourKots = Array.from({ length: 24 }, () => new Set());
    let top = null;
    for (const b of good) {
      const h = new Date(b.at).getHours(), d = dayKey(b.at);
      hours[h] += b.total; hourBills[h]++; heat[new Date(b.at).getDay()][h]++; (dayType[d] = dayType[d] || { dine: 0, take: 0, deliver: 0 })[b.type] += b.total; hourType[h][b.type] += b.total; const n = sum(b.rows, r => r.qty); daySold[d] = (daySold[d] || 0) + n; hourSold[h] += n; days[d] = (days[d] || 0) + b.total; dayBills[d] = (dayBills[d] || 0) + 1; type[b.type] += b.total;
      if (b.cook) { cook.n += b.cook.n; cook.ms += b.cook.ms; } for (const p of b.payments) pay[p.m] += p.amt;
      for (const t of Object.values(b.staff || {})) t.kots.forEach(k => { kots.add(k); (dayKots[d] = dayKots[d] || new Set()).add(k); hourKots[h].add(k); });                     // an order = one send to the kitchen
      if (!top || b.total > top.total) top = { no: b.no, where: b.where, total: b.total, at: b.at, items: sum(b.rows, r => r.qty) };
      for (const r of b.rows) { const t = tally[r.name] = tally[r.name] || { name: r.name, cat: r.cat, qty: 0, amt: 0 }; t.qty += r.qty; t.amt += r.qty * r.price; const c = cats[r.cat] = cats[r.cat] || { cat: r.cat, qty: 0, amt: 0 }; c.qty += r.qty; c.amt += r.qty * r.price; }
    }
    const items = Object.values(tally).sort((a, b) => b.amt - a.amt);
    return { total: sum(good, b => b.total), bills: good.length, orders: kots.size, sold: sum(items, i => i.qty), guests: sum(good, b => b.guests), tax: sum(good, b => b.cgst + b.sgst), taxable: sum(good, b => b.taxable), disc: sum(good, b => b.disc + b.redeem), cancelled: bills.length - good.length, hours, hourBills, days, dayBills, heat, dayType, hourType, daySold, hourSold, dayOrders: Object.fromEntries(Object.entries(dayKots).map(([k, v]) => [k, v.size])), hourOrders: hourKots.map(x => x.size), pay, type, top, team: team(good, orders), cookMin: cook.n ? cook.ms / cook.n / 6e4 : 0, items, cats: Object.values(cats).sort((a, b) => b.amt - a.amt) };
  }

  const rs = p => { const neg = p < 0, n = Math.abs(p), r = Math.floor(n / 100), f = n % 100; return (neg ? '-' : '') + '₹' + r.toLocaleString('en-IN') + (f ? '.' + pad(f, 2) : ''); };

  return { KIND, Refused, run, register, allowed, ACCESS, accessOn, text, mobile, person, menu, view, team, price, rows, orderAt, ordersAt, PARTS, orderState, openShift, label, tickets, unbilled, live, custView, report, rs, dayKey, finYear, uid, isBoss, ROLES, CAN, SHAPES, FIX, size, plan, areas, overlap };
});
