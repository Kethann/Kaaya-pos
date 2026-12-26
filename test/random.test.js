'use strict';
// Thousands of random actions by every kind of login. After each one, the money and the tables must still add up.
const test = require('node:test'), assert = require('node:assert/strict'), E = require('../frontend/js/engine.js'), Seed = require('../frontend/js/demo-seed.js');
test('random days never break the money, the tables or the staff totals', () => {
  let total = 0, refused = 0; const ran = {};
  for (let seed = 1; seed <= 25; seed++) {
    let r = seed * 7919; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, int = n => Math.floor(rnd() * n), pick = a => a[int(a.length)];
    const S = Seed.base(); Seed.team.forEach(([name, role], i) => { S.staff['s' + i] = { id: 's' + i, name, role }; }); const by = role => pick(Object.values(S.staff).filter(s => s.role === role));
    S.meta.settings.gstIncluded = seed % 3 === 0; S.meta.settings.gst = pick([0, 5, 5, 18]);
    let now = new Date(2026, 2, 28, 9).getTime(), sent = 0, sentQty = 0; const voided = () => 0;
    const lost = { amt: 0 };                                                                                   // value of cancelled and rejected items
    const go = (who, cmd, args) => { total++; const before = JSON.stringify(S); try { const out = E.run(S, cmd, args, { now, actor: who, approver: rnd() < .5 ? by('manager') : null, touch() {}, drop() {}, log() {} }); ran[cmd] = (ran[cmd] || 0) + 1; return out; } catch (e) { assert.ok(e instanceof E.Refused, `${cmd}: ${e.stack}`); refused++; if (!/^order\.send|^bill\.pay/.test(cmd)) assert.equal(JSON.stringify(S), before, cmd + ' changed something although it was refused'); return null; } };
    const O = () => pick(Object.values(S.orders)), ids = (o, f) => o.lines.filter(f).filter(() => rnd() < .7).map(l => l.id);
    go(by('cashier'), 'shift.open', { float: 100000 });
    for (let step = 0; step < 900; step++) {
      now += int(9) * 6e4; const x = rnd(), o = O(), staff = pick([by('waiter'), by('cashier'), by('owner')]);
      if (x < .3 || !o) {
        const lines = Array.from({ length: 1 + int(4) }, () => { const it = pick(Object.values(S.items)); const opts = []; it.groups.forEach((g, i) => { if (g.min || rnd() < .4) opts.push([i, int(g.opts.length)]); }); return { item: it.id, qty: 1 + int(4), opts, note: rnd() < .2 ? 'No onion' : '' }; });
        const a = rnd() < .7 ? { type: 'dine', table: pick(Object.keys(S.tables)), ...(rnd() < .25 ? { part: 'new' } : {}) } : { type: pick(['take', 'deliver']) }, res = go(staff, 'order.send', { ...a, guests: 1 + int(6), lines }); if (res) { const ls = S.orders[res.order].lines.slice(-lines.length); sent += ls.reduce((t, l) => t + l.price * l.qty, 0); sentQty += ls.reduce((t, l) => t + l.qty, 0); }
      } else if (x < .4) go(by('kitchen'), 'line.accept', { order: o.id, lines: ids(o, l => l.st === 'new') });
      else if (x < .55) go(by('kitchen'), 'line.ready', { order: o.id, lines: ids(o, () => true) });
      else if (x < .58) go(by('kitchen'), 'line.back', { order: o.id, lines: ids(o, () => true) });
      else if (x < .62) { const t = ids(o, () => true), v = o.lines.filter(l => t.includes(l.id) && l.st === 'new').reduce((s, l) => s + (l.billed ? 0 : l.price * l.qty), 0); if (go(by('kitchen'), 'line.reject', { order: o.id, lines: t, reason: 'Sold out' })) lost.amt += v; }
      else if (x < .66) { const l = pick(o.lines), q = 1 + int(l.qty); if (go(staff, 'line.void', { order: o.id, line: l.id, qty: q, reason: 'x' })) lost.amt += l.price * q; }
      else if (x < .7) go(staff, 'line.told', { order: o.id, lines: ids(o, l => l.tell) });
      else if (x < .8) go(staff, 'line.serve', { order: o.id, lines: ids(o, () => true) });
      else if (x < .84) go(staff, 'order.move', { order: o.id, table: pick(Object.keys(S.tables)), ...(rnd() < .3 ? { apart: true } : {}) });
      else if (x < .85) go(by('cashier'), 'item.stock', { item: pick(Object.keys(S.items)), out: rnd() < .3 });
      else if (x < .97) {
        const un = E.unbilled(o); if (!un.length) continue; let picks, lines = un; if (rnd() < .4) { picks = {}; un.forEach(l => { if (rnd() < .5) picks[l.id] = 1 + int(l.qty); }); lines = un.filter(l => picks[l.id]).map(l => ({ ...l, qty: picks[l.id] })); if (!lines.length) continue; }
        const phone = rnd() < .5 ? '900000000' + int(6) : '', c = S.customers[phone], discount = rnd() < .3 ? pick([{ pct: 10 }, { pct: 50 }, { amt: 5000 }]) : undefined, points = c && c.points && rnd() < .5 ? 1 + int(c.points) : undefined, t = E.price(lines, S.meta.settings, { ...(discount || {}), points }).total, half = 100 * int(t / 100);
        const payments = t === 0 ? [] : half > 0 && rnd() < .3 ? [{ m: 'cash', amt: half }, { m: 'upi', amt: t - half }] : [{ m: pick(['cash', 'upi', 'card']), amt: t }];
        go(by('cashier'), 'bill.pay', { order: o.id, picks, phone, discount, points, payments });
      } else if (x < .98) { const b = pick(Object.values(S.bills)); if (b) { const mine = Object.values(S.orders).flatMap(y => y.lines.filter(l => l.billed === b.id)), value = mine.length ? mine.filter(l => l.st === 'void').reduce((t, l) => t + l.price * l.qty, 0) : b.sub; if (go(by('owner'), 'bill.cancel', { bill: b.id, reason: 'x' })) lost.amt += value; } }
      if (step % 300 === 299) {                                                                                 // closing time: bill everyone, close, open again
        assert.equal(go(by('cashier'), 'shift.close', { counted: 0 }), null, 'cannot close with unpaid orders');
        for (const y of Object.values(S.orders)) if (E.unbilled(y).length) { const t = E.price(E.unbilled(y), S.meta.settings).total; assert.ok(go(by('cashier'), 'bill.pay', { order: y.id, payments: t ? [{ m: 'cash', amt: t }] : [] })); }
        const sh = E.openShift(S), cash = Object.values(S.bills).filter(b => b.shift === sh.id && !b.cancelled).reduce((t, b) => t + b.payments.reduce((u, q) => u + (q.m === 'cash' ? q.amt : 0), 0), 0), done = go(by('cashier'), 'shift.close', { counted: sh.float + cash });
        assert.equal(done.shift.diff, 0); assert.equal(Object.keys(S.orders).length, 0, 'the kitchen starts the next day empty'); go(by('cashier'), 'shift.open', { float: 100000 });
      }
      // ---- it must all still add up
      const good = Object.values(S.bills).filter(b => !b.cancelled), open = Object.values(S.orders), openAmt = open.reduce((t, y) => t + E.unbilled(y).reduce((s, l) => s + l.price * l.qty, 0), 0);
      assert.equal(good.reduce((t, b) => t + b.sub, 0) + openAmt + lost.amt, sent, `step ${step}: every rupee ordered is billed, open or cancelled`);
      const seen = new Set(), per = {}; for (const y of open) { if (y.type === 'dine' && E.unbilled(y).length) { const k = y.table + ':' + (y.part || ''); assert.ok(!seen.has(k), 'one open order per table group'); seen.add(k); (per[y.table] = per[y.table] || []).push(y); } assert.ok(y.lines.every(l => l.qty > 0 && S.cats[l.cat])); }
      for (const [t, ys] of Object.entries(per)) if (ys.length > 1) assert.ok(ys.every(y => y.part && E.PARTS.includes(y.part)) && ys.length <= E.PARTS.length, `step ${step}: every group at ${t} has its own letter`);
      const team = E.team(good, S.orders); assert.equal(team.reduce((t, w) => t + w.amt, 0), good.reduce((t, b) => t + b.sub, 0) + openAmt, 'staff totals match sales');
    }
    for (const b of Object.values(S.bills)) { assert.equal(b.payments.reduce((t, p) => t + p.amt, 0), b.total); assert.equal(b.taxable + b.cgst + b.sgst + b.round, b.total); assert.equal(b.total % 100, 0); assert.ok(b.total >= 0); }
    const nos = {}; Object.values(S.bills).forEach(b => { const [, fy, n] = b.no.split('/'); (nos[fy] = nos[fy] || []).push(+n); }); for (const l of Object.values(nos)) assert.deepEqual(l.sort((a, b) => a - b), l.map((_, i) => i + 1), 'no gaps in bill numbers');
    for (const c of Object.values(S.customers)) assert.ok(c.points >= 0 && c.spent >= 0);
  }
  for (const c of ['order.send', 'order.move', 'line.accept', 'line.reject', 'line.ready', 'line.back', 'line.serve', 'line.void', 'line.told', 'bill.pay', 'bill.cancel', 'shift.close']) assert.ok(ran[c] > 20 || (c === 'shift.close' && ran[c] > 0), `${c} ran ${ran[c]} times`);
  console.log(`${total} random actions, ${refused} correctly refused`);
});
