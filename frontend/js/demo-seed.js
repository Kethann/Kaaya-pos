/* Sample restaurant: a starting menu, tables and staff. Everything can be edited in the Owner screen. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.Seed = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const size = (a, b) => ({ name: 'Size', min: 1, max: 1, opts: [{ name: 'Regular', price: 0 }, { name: 'Large', price: b * 100 }] });
  const coffee = [size(0, 50), { name: 'Extras', min: 0, max: 3, opts: [{ name: 'Extra shot', price: 4000 }, { name: 'Oat milk', price: 6000 }, { name: 'Less sugar', price: 0 }] }];
  const spice = [{ name: 'Spice', min: 1, max: 1, opts: [{ name: 'Medium', price: 0 }, { name: 'Mild', price: 0 }, { name: 'Spicy', price: 0 }] }];
  const cats = [['coffee', 'Coffee', 'Bar'], ['tea', 'Tea & coolers', 'Bar'], ['small', 'Small plates', 'Kitchen'], ['tandoor', 'Tandoor', 'Tandoor'], ['mains', 'Mains', 'Kitchen'], ['rice', 'Rice & biryani', 'Kitchen'], ['bread', 'Breads', 'Tandoor'], ['pizza', 'Pizza & pasta', 'Kitchen'], ['dessert', 'Desserts', 'Bar']];
  const menu = {
    coffee: [['Espresso', 120], ['Cappuccino', 180, 'v', coffee], ['Café latte', 190, 'v', coffee], ['Filter coffee', 90], ['Mocha', 220, 'v', coffee], ['Cold coffee', 210, 'v', coffee], ['Hot chocolate', 200]],
    tea: [['Masala chai', 70], ['Ginger lemon tea', 90], ['Fresh lime soda', 110, 'v', [{ name: 'Taste', min: 1, max: 1, opts: [{ name: 'Sweet', price: 0 }, { name: 'Salt', price: 0 }, { name: 'Mixed', price: 0 }] }]], ['Virgin mojito', 170], ['Mango lassi', 150], ['Mineral water', 40]],
    small: [['Crispy corn', 210], ['French fries', 160, 'v', [{ name: 'Seasoning', min: 0, max: 1, opts: [{ name: 'Peri peri', price: 3000 }, { name: 'Cheese', price: 5000 }] }]], ['Chilli paneer', 260, 'v', spice], ['Chicken 65', 290, 'n', spice], ['Veg spring rolls', 220], ['Tomato soup', 150]],
    tandoor: [['Paneer tikka', 290, 'v', spice], ['Chicken tikka', 340, 'n', spice], ['Tandoori chicken', 380, 'n', [{ name: 'Portion', min: 1, max: 1, opts: [{ name: 'Half', price: 0 }, { name: 'Full', price: 32000 }] }]], ['Malai broccoli', 280], ['Fish tikka', 420, 'n', spice]],
    mains: [['Butter chicken', 380, 'n', spice], ['Paneer butter masala', 320, 'v', spice], ['Dal makhani', 260], ['Kadai vegetable', 270, 'v', spice], ['Andhra chicken curry', 340, 'n', spice], ['Egg masala', 220, 'e', spice]],
    rice: [['Chicken biryani', 320, 'n', spice], ['Veg biryani', 260, 'v', spice], ['Mutton biryani', 420, 'n', spice], ['Jeera rice', 160], ['Curd rice', 150]],
    bread: [['Butter naan', 60], ['Garlic naan', 80], ['Tandoori roti', 35], ['Lachha paratha', 70], ['Cheese kulcha', 110]],
    pizza: [['Margherita', 290], ['Farmhouse pizza', 360], ['Chicken tikka pizza', 420, 'n'], ['Penne arrabbiata', 310], ['Alfredo pasta', 330, 'v', [{ name: 'Add', min: 0, max: 1, opts: [{ name: 'Chicken', price: 8000 }] }]]],
    dessert: [['Gulab jamun', 110], ['Chocolate brownie', 180, 'e', [{ name: 'Add', min: 0, max: 1, opts: [{ name: 'Ice cream', price: 6000 }] }]], ['Tiramisu', 240, 'e'], ['Vanilla ice cream', 120]]
  };
  const DESC = { 'Filter coffee': 'South Indian decoction with hot, frothy milk', 'Chilli paneer': 'Crisp paneer tossed with peppers and green chilli', 'Paneer tikka': 'Cottage cheese marinated in spiced curd, cooked in the tandoor', 'Butter chicken': 'Tandoori chicken in a smooth tomato and butter gravy', 'Dal makhani': 'Black lentils simmered slowly with butter and cream', 'Chicken biryani': 'Basmati rice layered with spiced chicken, served with raita', 'Margherita': 'Tomato, mozzarella and basil', 'Chocolate brownie': 'Warm and fudgy, good with ice cream' };
  function base() {
    const S = { meta: { main: {}, settings: { name: 'Kaaya Cafe and Restaurant', address: '', phone: '', gstin: '', fssai: '', upi: '', prefix: 'KC', footer: 'Thank you. See you again soon.', gst: 5, gstIncluded: false, maxDiscount: 10, printKot: false, lateMin: 15, lockMin: 10, pointValue: 100, rupeesPerPoint: 100, visitEvery: 5, visitDays: 30, visitBonus: 50 } }, cats: {}, items: {}, tables: {}, staff: {}, orders: {}, bills: {}, customers: {}, shifts: {}, photos: {} };
    cats.forEach(([id, name, stn], i) => {
      S.cats[id] = { id, name, stn, n: i };
      menu[id].forEach((m, j) => { const c = String((i + 1) * 100 + j + 1); S.items['i' + c] = { id: 'i' + c, code: c, name: m[0], alt: '', cat: id, desc: DESC[m[0]] || '', photo: 0, price: m[1] * 100, veg: m[2] || 'v', out: false, groups: m[3] || [] }; });
    });
    let n = 0; const add = (area, pre, seats) => seats.forEach((s, i) => { const id = pre + (i + 1); S.tables[id] = { id, name: id, area, seats: s, n: n++ }; });
    add('Main hall', 'T', [2, 2, 4, 4, 4, 4, 6, 6]); add('Bar counter', 'B', [2, 2, 4, 4]); add('Family room', 'F', [8, 10]);
    // A starting floor plan. The owner moves everything in Manage, Tables.
    const at = (id, x, y, shape, rot) => Object.assign(S.tables[id], { x, y, shape }, rot ? { rot: true } : {});
    at('T1', 1, 2, 'square'); at('T2', 4, 2, 'round'); at('T3', 7, 2, 'square'); at('T4', 10, 2, 'round'); at('T8', 13, 2, 'long', true);
    at('T5', 1, 5, 'square'); at('T6', 4, 5, 'round'); at('T7', 7, 5, 'long');
    at('B1', 1, 2, 'booth'); at('B2', 4, 2, 'booth'); at('B3', 7, 2, 'round'); at('B4', 10, 2, 'round');
    at('F1', 1, 2, 'long'); at('F2', 1, 5, 'long');
    S.meta.floor = { areas: [
      { name: 'Main hall', cols: 16, rows: 10, fix: [{ k: 'window', x: 1, y: 0, w: 5, h: 1 }, { k: 'window', x: 8, y: 0, w: 5, h: 1 }, { k: 'plant', x: 15, y: 0, w: 1, h: 1 }, { k: 'door', x: 6, y: 9, w: 3, h: 1 }, { k: 'cash', x: 11, y: 8, w: 4, h: 2 }, { k: 'plant', x: 0, y: 9, w: 1, h: 1 }] },
      { name: 'Bar counter', cols: 13, rows: 7, fix: [{ k: 'bar', x: 1, y: 0, w: 11, h: 1 }, { k: 'wash', x: 11, y: 5, w: 2, h: 2 }, { k: 'plant', x: 0, y: 6, w: 1, h: 1 }] },
      { name: 'Family room', cols: 12, rows: 9, fix: [{ k: 'window', x: 0, y: 1, w: 1, h: 6 }, { k: 'stage', x: 8, y: 2, w: 3, h: 5, label: 'Play area' }, { k: 'door', x: 4, y: 8, w: 3, h: 1 }] }
    ] };
    return S;
  }
  const team = [['Kethan', 'owner', '1111'], ['Meera', 'cashier', '2222'], ['Arjun', 'waiter', '3333'], ['Sana', 'waiter', '4444'], ['Chef Ravi', 'kitchen', '5555'], ['Divya', 'manager', '6666']];

  /* A busy afternoon, for the demo: real commands, back-dated. */
  function busy(S, E, now, ctxFor) {
    let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)];
    const who = role => Object.values(S.staff).find(s => s.role === role), boss = who('owner'), waiters = Object.values(S.staff).filter(s => s.role === 'waiter');
    const run = (at, actor, cmd, args) => E.run(S, cmd, args, ctxFor(at, actor, cmd)), items = Object.values(S.items);
    const line = (code, qty, note, opt) => { const it = S.items['i' + code]; const opts = []; it.groups.forEach((g, gi) => { if (g.min) opts.push([gi, opt && opt[gi] != null ? opt[gi] : 0]); else if (opt && opt[gi] != null) opts.push([gi, opt[gi]]); }); return { item: it.id, qty, note, opts }; };
    const tables = Object.keys(S.tables);
    const sale = (at, i) => {
      const w = waiters[rnd() < .58 ? 0 : 1], take = rnd() < .3, n = 2 + Math.floor(rnd() * 4), ls = []; for (let k = 0; k < n; k++) ls.push(line(pick(items).code, 1 + Math.floor(rnd() * 2)));
      const o = run(at, w, 'order.send', { type: take ? 'take' : 'dine', table: tables[i % tables.length], guests: take ? 1 : 1 + Math.floor(rnd() * 5), lines: ls });
      const ids = S.orders[o.order].lines.map(l => l.id); run(at + (6 + rnd() * 12) * 6e4, boss, 'line.ready', { order: o.order, lines: ids }); run(at + 19 * 6e4, w, 'line.serve', { order: o.order, lines: ids });
      const p = E.price(E.unbilled(S.orders[o.order]), S.meta.settings); run(at + 27e5, who('cashier'), 'bill.pay', { order: o.order, payments: [{ m: pick(['cash', 'upi', 'upi', 'upi', 'card']), amt: p.total }], phone: rnd() < .4 ? '98480' + (10000 + Math.floor(rnd() * 40)) : '' });
    };
    const mid = new Date(now); mid.setHours(0, 0, 0, 0);
    for (let d = 7; d >= 1; d--) {
      const day = new Date(mid); day.setDate(day.getDate() - d); const t0 = +day;
      run(t0 + 9 * 36e5, who('cashier'), 'shift.open', { float: 200000 });
      const n = 16 + Math.floor(rnd() * 12), ts = Array.from({ length: n }, () => t0 + (rnd() < .45 ? 11.5 + rnd() * 3.5 : 17 + rnd() * 4.5) * 36e5).sort((a, b) => a - b); ts.forEach(sale);
      const s = E.openShift(S), cash = Object.values(S.bills).filter(b => b.shift === s.id).reduce((t, b) => t + b.payments.reduce((x, p) => x + (p.m === 'cash' ? p.amt : 0), 0), 0);
      run(t0 + 23 * 36e5, who('cashier'), 'shift.close', { counted: 200000 + cash - (d === 3 ? 5000 : 0) });
    }
    const start = Math.max(+mid + 6e4, now - 5 * 36e5); run(start, who('cashier'), 'shift.open', { float: 300000 });
    const span = now - 60 * 6e4 - start; if (span > 0) Array.from({ length: 14 }, () => start + rnd() * span).sort((a, b) => a - b).forEach(sale);
    if (S.customers['9848010012']) S.customers['9848010012'].name = 'Lakshmi';
    S.customers['9876543210'] = { phone: '9876543210', name: 'Anitha', points: 180, visits: [now - 20 * 864e5, now - 12 * 864e5, now - 6 * 864e5, now - 2 * 864e5], spent: 640000 };
    const [a, b] = waiters, m = 6e4, go = (min, w, args) => run(now - min * m, w, 'order.send', args), ready = (min, id) => run(now - min * m, boss, 'line.ready', { order: id, lines: S.orders[id].lines.map(l => l.id) }), accept = id => run(now, boss, 'line.accept', { order: id, lines: S.orders[id].lines.map(l => l.id) }), serve = id => run(now, a, 'line.serve', { order: id, lines: S.orders[id].lines.map(l => l.id) });
    let o = go(48, a, { type: 'dine', table: 'T3', guests: 4, lines: [line('501', 1, '', [2]), line('503', 1), line('702', 4), line('601', 1)] }).order; ready(30, o); serve(o); run(now - 2 * m, a, 'order.ask', { order: o });
    o = go(35, b, { type: 'dine', table: 'T7', guests: 5, lines: [line('401', 2), line('402', 1), line('304', 1), line('205', 3)] }).order; ready(20, o); serve(o);
    o = go(17, b, { type: 'dine', table: 'T7', guests: 5, lines: [line('601', 2, 'No raita', [2]), line('603', 1), line('702', 3)] }).order; accept(o);
    o = go(11, a, { type: 'dine', table: 'T5', guests: 3, lines: [line('502', 1, 'Nut allergy: no cashew', [1]), line('701', 3), line('302', 1, '', [0]), line('203', 2)] }).order; accept(o);
    o = go(9, b, { type: 'dine', table: 'B2', guests: 2, lines: [line('102', 2, '', [1, 0]), line('902', 1, '', [0])] }).order; ready(1, o);
    o = go(6, who('cashier'), { type: 'take', name: 'Rahul', lines: [line('801', 1), line('302', 2, '', [1]), line('106', 2, '', [0, 2])] }).order; accept(o);
    go(3, a, { type: 'dine', table: 'T1', guests: 2, lines: [line('104', 2), line('301', 1)] });
    go(1, b, { type: 'dine', table: 'F1', guests: 8, lines: [line('306', 6), line('401', 2, '', [2]), line('403', 1, 'Cut in 8 pieces', [1])] });
    S.items.i405.out = true;
  }
  return { base, team, busy };
});
