'use strict';
// The floor plan: each area as a seating map. Rules in the engine, the map on the Tables screen, the editor in Manage.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const E = require('../frontend/js/engine.js');
const Seed = require('../frontend/js/demo-seed.js');
const Data = require('../frontend/js/import-export.js');

function world() {
  const S = Seed.base();
  Seed.team.forEach(([name, role], i) => { S.staff['s' + i] = { id: 's' + i, name, role }; });
  const as = role => Object.values(S.staff).find(s => s.role === role), logs = [];
  const run = (role, cmd, args) => E.run(S, cmd, args, { now: Date.now(), actor: as(role), touch() {}, drop() {}, log: w => logs.push(w) });
  const layout = area => { const p = E.plan(S, area); return { area, cols: p.cols, rows: p.rows, fix: p.fix, tables: Object.fromEntries(p.tables.map(r => [r.t.id, { x: r.x, y: r.y, shape: r.shape, rot: !!r.t.rot }])) }; };
  return { S, run, layout, logs };
}

test('the sample floor plan is valid and every table keeps its place', () => {
  const { S, run, layout } = world();
  for (const a of E.areas(S)) {
    const p = E.plan(S, a);
    assert.ok(p.saved, `${a} has a saved plan`);
    for (const r of p.tables) assert.deepEqual([r.x, r.y], [r.t.x, r.t.y], `${r.t.name} stays where the plan puts it`);
    run('owner', 'floor.save', layout(a));                 // what the plan shows can always be saved again
  }
});

test('tables without a place, or that no longer fit, are placed without overlapping', () => {
  const { S, run } = world();
  for (let i = 0; i < 12; i++) run('owner', 'table.save', { name: 'N' + i, area: 'Terrace', seats: [1, 2, 4, 6, 8, 12][i % 6], shape: ['stool', 'round', 'square', 'long', 'booth', 'sofa'][i % 6] });
  S.tables.T1.seats = 12;                                   // grew: no longer fits where it was
  for (const a of E.areas(S)) {
    const p = E.plan(S, a), boxes = [...p.fix, ...p.tables];
    assert.equal(p.tables.length, Object.values(S.tables).filter(t => t.area === a).length, `every table of ${a} is on the plan`);
    boxes.forEach((x, i) => boxes.slice(i + 1).forEach(y => assert.ok(!E.overlap(x, y), `${a}: nothing overlaps`)));
    p.tables.forEach(r => assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= p.cols && r.y + r.h <= p.rows, `${r.t.name} is inside ${a}`));
  }
});

test('saving a layout checks overlaps, edges, shapes and who may do it', () => {
  const { S, run, layout, logs } = world();
  const L = layout('Main hall');
  assert.throws(() => run('owner', 'floor.save', { ...L, tables: { ...L.tables, T2: { ...L.tables.T1 } } }), /T1 and T2 overlap/);
  assert.throws(() => run('owner', 'floor.save', { ...L, tables: { ...L.tables, T1: { ...L.tables.T1, x: L.cols - 1 } } }), /T1 does not fit/);
  assert.throws(() => run('owner', 'floor.save', { ...L, tables: { ...L.tables, T1: { ...L.tables.T1, shape: 'triangle' } } }), /Choose a shape/);
  assert.throws(() => run('owner', 'floor.save', { ...L, fix: [{ k: 'rocket', x: 0, y: 0, w: 1, h: 1 }] }), /what the fixture is/);
  assert.throws(() => run('owner', 'floor.save', { ...L, fix: [{ k: 'door', x: 1, y: 2, w: 2, h: 1 }] }), /overlap/);
  const { T1, ...rest } = L.tables; assert.throws(() => run('owner', 'floor.save', { ...L, tables: rest }), /Place T1/);
  assert.throws(() => run('owner', 'floor.save', { ...L, cols: 3 }), /width is not valid/);
  assert.throws(() => run('waiter', 'floor.save', L), /cannot do that/);
  assert.throws(() => run('cashier', 'floor.save', L), /cannot do that/);
  run('manager', 'floor.save', { ...L, tables: { ...L.tables, T1: { ...L.tables.T1, shape: 'round' } } });
  assert.equal(S.tables.T1.shape, 'round'); assert.match(logs.at(-1), /Changed the layout of Main hall/);
  S.meta.settings.access = { tables: { manager: false } };   // the owner can stop managers editing tables and the plan
  assert.throws(() => run('manager', 'floor.save', L), /cannot do that/);
});

test('editing a table keeps its place; moving it to another area places it again', () => {
  const { S, run } = world();
  const { x, y } = S.tables.T3;
  run('manager', 'table.save', { id: 'T3', name: 'T3', area: 'Main hall', seats: 4 });
  assert.deepEqual([S.tables.T3.x, S.tables.T3.y, S.tables.T3.shape], [x, y, 'square']);
  run('manager', 'table.save', { id: 'T3', name: 'T3', area: 'Bar counter', seats: 4 });
  assert.equal(S.tables.T3.x, undefined);
  const p = E.plan(S, 'Bar counter'), r = p.tables.find(q => q.t.id === 'T3'); assert.ok(r && Number.isInteger(r.x), 'placed on the bar plan');
});

test('renaming an area moves its tables and its plan', () => {
  const { S, run } = world();
  assert.throws(() => run('owner', 'floor.save', { area: 'Family room', rename: 'main HALL' }), /already exists/);
  assert.throws(() => run('owner', 'floor.save', { area: 'Nowhere', rename: 'X' }), /no tables/);
  run('owner', 'floor.save', { area: 'Family room', rename: 'Party hall' });
  assert.deepEqual(E.areas(S), ['Main hall', 'Bar counter', 'Party hall']);
  assert.ok(E.plan(S, 'Party hall').saved, 'the plan came along');
  assert.equal(Object.values(S.tables).filter(t => t.area === 'Family room').length, 0);
});

test('a backup keeps the floor plan', () => {
  const { S } = world();
  const b = Data.readBackup(Data.backupText(JSON.parse(JSON.stringify(Object.fromEntries(Data.KINDS.map(k => [k, S[k]])))), [], Date.now()));
  assert.deepEqual(b.data.meta.floor, S.meta.floor);
  assert.equal(b.data.tables.T8.shape, 'long');
});

/* the screens */
const source = name => fs.readFileSync(path.join(__dirname, '../frontend/js', name), 'utf8');
function app() {
  const root = { classList: { add() {}, remove() {} } }, notices = [];
  const context = vm.createContext({
    Engine: E, Data, console, Date, setTimeout, clearTimeout, setInterval() {}, localStorage: { getItem() { return null; }, setItem() {} },
    document: { querySelector: q => q === '#app' ? root : null, querySelectorAll: () => [], addEventListener() {}, documentElement: { style: {} }, activeElement: null, getElementById: () => null },
    navigator: {}, window: {}, Host: { demo: true, photos: i => `/photo/${i.id}`, start() {}, ask: async () => ({}), cmd: async () => ({}) }, notices
  });
  vm.runInContext(source('dom.js'), context);
  vm.runInContext('paint = (el, html) => { el.html = flat(html); }; toast = message => notices.push(message);', context);
  vm.runInContext(source('menu-view.js'), context);
  const code = source('app.js');
  vm.runInContext(code.slice(0, code.lastIndexOf('}')) + `
    globalThis.ui = { U, ACT, view: s => { V = s; }, render: f => flat(f()), Floor, Order, PAGES, Modal, layBoxes, layHits, ReadyPop, popReady, nav, myFresh };
  }`, context);
  const S = Seed.base(); Seed.team.forEach(([name, role], i) => { S.staff['s' + i] = { id: 's' + i, name, role }; });
  const as = role => Object.values(S.staff).find(s => s.role === role);
  return { ...context.ui, S, as, notices, see: role => context.ui.view(E.view(S, as(role))) };
}

test('the Tables screen draws each area as a map, with shapes, chairs and states', () => {
  const a = app(), now = Date.now();
  E.run(a.S, 'order.send', { type: 'dine', table: 'T7', guests: 5, lines: [{ item: 'i104', qty: 2 }] }, { now: now - 30 * 6e4, actor: a.as('waiter'), touch() {}, drop() {}, log() {} });
  a.see('waiter');
  let html = a.render(a.Floor);
  for (const area of ['Main hall', 'Bar counter', 'Family room']) assert.ok(html.includes(`>${area}</h2>`), area);
  assert.match(html, /class="pt long sent late[^"]*"[^>]*data-do="open:o:[^"]+"/, 'T7: a long table, sent, and late, opening its order');
  assert.match(html, /class="pt round free/); assert.match(html, /class="pt booth free/);
  assert.equal((html.match(/data-k="pT2"[\s\S]*?<\/button>/)[0].match(/class="ch"/g) || []).length, 2, 'T2 has two chairs');
  assert.match(html, /class="fx bar /); assert.match(html, /Entrance/);
  assert.match(html, /4 of 8 free|7 of 8 free/);
  a.ACT.farea('1'); html = a.render(a.Floor);
  assert.ok(!html.includes('>Main hall</h2>') && html.includes('>Bar counter</h2>'), 'one area at a time');
  a.ACT.fview('cards'); html = a.render(a.Floor);
  assert.match(html, /class="tabs-t"/); assert.ok(!html.includes('class="plan '), 'cards instead of the map');
  assert.match(html, /<span class="tok">Token<\/span>|New takeaway/);
});

test('the floor plan editor shows overlaps and refuses to save them', () => {
  const a = app(); a.see('owner'); a.U.tab = 'tables';
  let html = a.render(a.PAGES.tables);
  assert.match(html, /Tables &#38; floor plan/); assert.match(html, /data-ed="t:T1"/); assert.match(html, /Save layout/);
  const t1 = a.U.lay.d.tables.T1, t2 = a.U.lay.d.tables.T2; t2.x = t1.x; t2.y = t1.y; a.U.lay.dirty = true;
  html = a.render(a.PAGES.tables);
  assert.match(html, /T1 and T2 overlap/); assert.match(html, /class="pt round ed  bad"/);
  a.ACT.lsave(); assert.match(a.notices.at(-1), /overlap/);
  a.ACT.lauto(); assert.equal(a.layHits().length, 0, 'Arrange for me clears overlaps');
  a.ACT.lfix('plant'); assert.equal(a.U.lay.d.fix.at(-1).k, 'plant'); assert.equal(a.layHits().length, 0, 'a new fixture goes to a free spot');
  a.ACT.lsel('t:T7'); a.ACT.lshape('booth'); assert.equal(a.layHits().length, 0, 'a bigger shape finds room');
  a.ACT.lundo(); assert.equal(a.U.lay.dirty, false);
});

test('a big table can seat separate groups, each with its own order and bill', () => {
  const w = world(), line = [{ item: 'i104', qty: 1 }], O = id => w.S.orders[id];
  const a = w.run('waiter', 'order.send', { type: 'dine', table: 'T7', guests: 2, lines: line });
  assert.equal(a.where, 'T7', 'one group keeps the plain table name');
  const b = w.run('waiter', 'order.send', { type: 'dine', table: 'T7', part: 'new', guests: 3, lines: line });
  assert.notEqual(b.order, a.order); assert.equal(b.where, 'T7-B'); assert.equal(O(a.order).part, 'A', 'the first group becomes A');
  assert.equal(w.run('waiter', 'order.send', { type: 'dine', table: 'T7', part: 'A', lines: line }).order, a.order, 'more food for group A');
  assert.throws(() => w.run('waiter', 'order.send', { type: 'dine', table: 'T7', lines: line }), /2 groups/);
  assert.throws(() => w.run('waiter', 'order.send', { type: 'dine', table: 'T7', part: 'Z', lines: line }), /Choose a group/);
  assert.deepEqual(E.ordersAt(w.S, 'T7').map(o => o.part), ['A', 'B']);
  assert.ok(E.tickets(w.S, '').cooking.some(t => t.title === 'T7-B'), 'the kitchen sees which group');
  // group B pays alone; A is still open
  const total = E.price(E.unbilled(O(b.order)), w.S.meta.settings).total;
  w.run('cashier', 'bill.pay', { order: b.order, payments: [{ m: 'cash', amt: total }] });
  const paid = Object.values(w.S.bills).find(x => x.order === b.order); assert.equal(paid.where, 'T7-B'); assert.deepEqual(E.ordersAt(w.S, 'T7').map(o => o.part), ['A']);
  // a third group gets the free letter, and can join A to share one bill
  const c = w.run('waiter', 'order.send', { type: 'dine', table: 'T7', part: 'new', lines: line }); assert.equal(c.where, 'T7-B');
  const j = w.run('waiter', 'order.move', { order: c.order, table: 'T7', into: a.order }); assert.equal(j.order, a.order); assert.equal(O(c.order), undefined);
  // a group moving to a busy table chooses: join (default when one group) or sit apart
  w.run('waiter', 'order.send', { type: 'dine', table: 'T1', lines: line });
  const apart = w.run('waiter', 'order.move', { order: a.order, table: 'T1', apart: true }); assert.equal(apart.where, 'T1-B');
  assert.deepEqual(E.ordersAt(w.S, 'T7'), []); assert.deepEqual(E.ordersAt(w.S, 'T1').map(o => o.part), ['A', 'B']);
  assert.throws(() => w.run('waiter', 'order.move', { order: a.order, table: 'T1' }), /same table/);
  const solo = w.run('waiter', 'order.move', { order: a.order, table: 'T3' }); assert.equal(solo.where, 'T3', 'an empty table drops the letter');
  // cancelling a paid bill while new guests sit there brings it back as its own group
  w.run('waiter', 'order.send', { type: 'dine', table: 'T7', lines: line });
  w.run('owner', 'bill.cancel', { bill: paid.id, reason: 'Wrong table' });
  assert.equal(E.ordersAt(w.S, 'T7').length, 2); assert.ok(E.ordersAt(w.S, 'T7').every(o => o.part));
  // at most six groups
  for (let i = 0; i < 4; i++) w.run('waiter', 'order.send', { type: 'dine', table: 'T7', part: 'new', lines: line });
  assert.throws(() => w.run('waiter', 'order.send', { type: 'dine', table: 'T7', part: 'new', lines: line }), /6 groups/);
});

test('the Tables screen shows each group on a shared table and opens the right one', () => {
  const a = app(), ctx = { now: Date.now() - 5 * 6e4, actor: a.as('waiter'), touch() {}, drop() {}, log() {} };
  const g1 = E.run(a.S, 'order.send', { type: 'dine', table: 'T8', guests: 2, lines: [{ item: 'i104', qty: 1 }] }, ctx);
  a.see('waiter'); let html = a.render(a.Floor);
  assert.match(html, new RegExp(`data-k="pT8" data-do="open:o:${g1.order}"`), 'one group: the table opens its order');
  E.run(a.S, 'order.send', { type: 'dine', table: 'T8', part: 'new', guests: 2, lines: [{ item: 'i104', qty: 1 }] }, ctx);
  a.see('waiter'); html = a.render(a.Floor);
  assert.match(html, /class="pt long [^"]*multi[^"]*" data-k="pT8" data-do="groups:T8"/, 'two groups: the table asks which');
  assert.match(html, /<small class="grps"><i class="g sent [^"]*">A<\/i><i class="g sent [^"]*">B<\/i><\/small>/);
  assert.match(html, /T8-A[\s\S]*T8-B|T8-B[\s\S]*T8-A/, 'Do next names the groups');
  a.ACT.groups('T8'); a.U.modal = { t: 'groups', table: 'T8' }; const sheet = a.render(a.Modal);
  assert.match(sheet, /2 groups at this table · 4 of 6 seats taken/); assert.match(sheet, /data-do="open:t:T8:\+"/); assert.equal((sheet.match(/class="grp-row/g) || []).length, 2);
  a.ACT.open('t', 'T8', '+'); assert.equal(a.U.modal.t, 'seats', 'a new group is first asked how many guests');
  const seats = a.render(a.Modal); assert.match(seats, /Guests at T8/); assert.match(seats, /How many people are sitting/); assert.match(seats, /4 taken by the other groups, 2 free/); assert.equal((seats.match(/<i class="taken">/g) || []).length, 4, 'the taken chairs are shown');
  assert.match(seats, /class="sug " data-do="seat:2"/, 'the free seats are suggested'); assert.match(seats, /class=" extra" data-do="seat:3"/, 'more than the free seats is marked');
  a.ACT.seat(2); assert.equal(a.U.key, 't:T8:+'); assert.equal(a.U.modal, null);
  const order = a.render(a.Order); assert.match(order, /<h1>T8, new group<\/h1>/); assert.match(order, /aria-label="2 guests">2<\/b><small class="num">\/6<\/small>/, 'two guests, of the six seats');
  a.U.key = 'o:' + g1.order; assert.match(a.render(a.Order), /<h1>T8-A<\/h1>[\s\S]*data-do="open:t:T8:\+"/, 'an open group offers New group');
});

test('a new table asks how many guests first; an open table or an unsent order opens straight away', () => {
  const a = app(); a.see('waiter');
  a.ACT.open('t', 'T2'); assert.equal(a.U.modal.t, 'seats'); assert.equal(a.U.screen, '', 'nothing opens until the guests are chosen');
  let html = a.render(a.Modal); assert.match(html, /Guests at T2/); assert.match(html, /Main hall · 2 seats/); assert.equal((html.match(/<i class="">/g) || []).length, 2, 'two free chairs');
  assert.equal((html.match(/data-do="seat:\d+"/g) || []).length, 7, 'numbers 1 to 6, and Start with the More people number');
  a.ACT.seatn(1); a.ACT.seatn(-3); assert.equal(a.U.modal.n, 11); a.ACT.seat(4);
  assert.equal(a.U.key, 't:T2'); assert.equal(a.U.screen, 'order'); assert.equal(a.U.guests['t:T2'], 4);
  html = a.render(a.Order); assert.match(html, /class="step gstep over"/, 'four guests at a table for two is shown in red'); assert.match(html, /aria-label="4 guests">4<\/b><small class="num">\/2<\/small>/);
  a.U.screen = 'floor'; a.U.key = null; a.U.modal = null; a.ACT.open('t', 'T2'); assert.equal(a.U.screen, 'order', 'guests already chosen: opens straight away');
  a.U.screen = 'floor'; a.U.key = null; delete a.U.guests['t:T2']; a.U.drafts['t:T3'] = [{ item: 'i104', qty: 1, opts: [], note: '' }]; a.ACT.open('t', 'T3'); assert.equal(a.U.key, 't:T3', 'an unsent order opens straight away');
  E.run(a.S, 'order.send', { type: 'dine', table: 'T4', guests: 3, lines: [{ item: 'i104', qty: 1 }] }, { now: Date.now(), actor: a.as('waiter'), touch() {}, drop() {}, log() {} }); a.see('waiter');
  a.U.modal = null; a.ACT.open('t', 'T4'); assert.equal(a.U.key, 't:T4'); assert.equal(a.U.modal, null, 'a table with an order opens it');
});

test('the guest count of a sent order is saved on its own, by floor staff only', () => {
  const S = Seed.base(); Seed.team.forEach(([name, role], i) => { S.staff['s' + i] = { id: 's' + i, name, role }; });
  const as = role => Object.values(S.staff).find(s => s.role === role), logs = [], touched = [];
  const ctx = role => ({ now: Date.now(), actor: as(role), touch: (k, id) => touched.push(k + ':' + id), drop() {}, log: w => logs.push(w) });
  const o = E.run(S, 'order.send', { type: 'dine', table: 'T1', guests: 2, lines: [{ item: 'i104', qty: 1 }] }, ctx('waiter')).order;
  E.run(S, 'order.guests', { order: o, guests: 3 }, ctx('waiter')); assert.equal(S.orders[o].guests, 3); assert.deepEqual(logs.slice(-1), ['T1 now has 3 guests']); assert.ok(touched.includes('orders:' + o));
  const n = logs.length; E.run(S, 'order.guests', { order: o, guests: 3 }, ctx('cashier')); assert.equal(logs.length, n, 'the same number changes nothing');
  E.run(S, 'order.guests', { order: o, guests: 1 }, ctx('manager')); assert.equal(S.orders[o].guests, 1); assert.deepEqual(logs.slice(-1), ['T1 now has 1 guest']);
  assert.throws(() => E.run(S, 'order.guests', { order: o, guests: 4 }, ctx('kitchen')), /cannot do that/);
  for (const g of [0, 61, 2.5, 'x']) assert.throws(() => E.run(S, 'order.guests', { order: o, guests: g }, ctx('waiter')), /Guests is not valid/);
  const tk = E.run(S, 'order.send', { type: 'take', lines: [{ item: 'i104', qty: 1 }] }, ctx('cashier')).order;
  assert.throws(() => E.run(S, 'order.guests', { order: tk, guests: 2 }, ctx('cashier')), /Only a table has guests/);
  assert.throws(() => E.run(S, 'order.guests', { order: 'nope', guests: 2 }, ctx('waiter')), /already closed/);
});

test('food ready: a big card with Served, then it waits in Do next until it is served', () => {
  const a = app(), at = { now: Date.now() - 6e4, actor: null, touch() {}, drop() {}, log() {} }, as = r => ({ ...at, actor: a.as(r) });
  const o = E.run(a.S, 'order.send', { type: 'dine', table: 'T5', guests: 2, lines: [{ item: 'i104', qty: 2 }, { item: 'i101', qty: 1 }] }, as('waiter')).order;
  const tk = E.run(a.S, 'order.send', { type: 'take', name: 'Rahul', lines: [{ item: 'i104', qty: 1 }] }, as('cashier')).order;
  for (const id of [o, tk]) E.run(a.S, 'line.ready', { order: id, lines: a.S.orders[id].lines.map(l => l.id) }, as('kitchen'));
  a.see('waiter'); a.popReady([o, tk]);
  let html = a.render(a.ReadyPop);
  assert.match(html, /class="rpop/); assert.match(html, /<b>Food ready<\/b><small>2 orders to take out<\/small>/);
  assert.match(html, /<span class="rp-name">T5<\/span><p><b>2 [^<]+, 1 [^<]+<\/b><small><span class="num">Order #1<\/span> · your order · ready/);
  assert.match(html, new RegExp(`data-do="popserve:${o}">Served<`)); assert.match(html, new RegExp(`<span class="rp-name">Token 1</span>[\\s\\S]*data-do="popserve:${tk}">Handed over<`));
  assert.match(html, /data-do="popaway">Later</); assert.match(html, /Moves to Do next/);
  assert.match(a.render(a.nav), /class="btn icon nbell has [^"]*" data-do="nextshow" aria-label="Do next: 2 waiting"[^>]*>[\s\S]*<em class="num">2<\/em>/, 'the top bar counts what waits');
  a.ACT.nextshow(); html = a.render(a.Modal); assert.match(html, /aria-label="Do next"/); assert.equal((html.match(/class="todo ready"/g) || []).length, 2, 'Do next lists both from any screen');
  E.run(a.S, 'line.serve', { order: o, lines: a.S.orders[o].lines.map(l => l.id) }, as('waiter')); a.see('waiter');
  html = a.render(a.ReadyPop); assert.doesNotMatch(html, /popserve:${o}/, 'served food leaves the card'); assert.match(html, /Take it to the guest/);
  assert.equal((a.render(a.Modal).match(/class="todo ready"/g) || []).length, 1, 'and leaves Do next');
  E.run(a.S, 'line.serve', { order: tk, lines: a.S.orders[tk].lines.map(l => l.id) }, as('cashier')); a.see('waiter');
  assert.equal(a.render(a.ReadyPop), '', 'nothing ready: no card');
  assert.match(a.render(a.nav), /aria-label="Do next: nothing waiting"/);
});

test('serving: anyone on the floor may serve, the server is recorded and counted, also after payment', () => {
  const S = Seed.base(); Seed.team.forEach(([name, role], i) => { S.staff['s' + i] = { id: 's' + i, name, role }; });
  const waiters = Object.values(S.staff).filter(s => s.role === 'waiter'), [w1, w2] = waiters, as = role => Object.values(S.staff).find(s => s.role === role);
  let t = Date.now() - 36e5; const ctx = actor => ({ now: (t += 1000), actor, touch() {}, drop() {}, log() {} });
  assert.ok(w2, 'the sample team has two waiters');
  // w1 takes T1; w2 carries it out
  const a = E.run(S, 'order.send', { type: 'dine', table: 'T1', guests: 2, lines: [{ item: 'i104', qty: 2 }, { item: 'i101', qty: 1 }] }, ctx(w1)).order;
  E.run(S, 'line.ready', { order: a, lines: S.orders[a].lines.map(l => l.id) }, ctx(as('kitchen')));
  E.run(S, 'line.serve', { order: a, lines: S.orders[a].lines.map(l => l.id) }, ctx(w2));
  for (const l of S.orders[a].lines) { assert.equal(l.servedById, w2.id); assert.equal(l.servedBy, w2.name); assert.ok(l.servedAt); }
  let tm = E.team([], S.orders), x1 = tm.find(x => x.id === w1.id), x2 = tm.find(x => x.id === w2.id);
  assert.equal(x1.orders, 1); assert.equal(x1.trips, 0, 'taking is not serving');
  assert.equal(x2.orders, 0); assert.equal(x2.trips, 1, 'one Served tap = one trip'); assert.equal(x2.served, 3); assert.equal(x2.helped, 3, 'all for someone else’s order');
  // billing keeps it: the bill carries who served
  const b1 = E.run(S, 'bill.pay', { order: a, payments: [{ m: 'cash', amt: E.price(E.unbilled(S.orders[a]), S.meta.settings).total }] }, ctx(as('cashier'))).bill;
  assert.deepEqual(Object.keys(b1.servers), [w2.id]); assert.equal(S.orders[a], undefined, 'paid and served: the table is free');
  tm = E.team([b1], S.orders); assert.equal(tm.find(x => x.id === w2.id).trips, 1); assert.equal(tm.find(x => x.id === w1.id).orders, 1);
  // takeaway paid first, handed over after: the bill learns who handed it over
  const k = E.run(S, 'order.send', { type: 'take', lines: [{ item: 'i104', qty: 1 }] }, ctx(as('cashier'))).order;
  const b2 = E.run(S, 'bill.pay', { order: k, payments: [{ m: 'cash', amt: E.price(E.unbilled(S.orders[k]), S.meta.settings).total }] }, ctx(as('cashier'))).bill;
  assert.deepEqual(b2.servers, {}, 'nothing served yet');
  E.run(S, 'line.ready', { order: k, lines: S.orders[k].lines.map(l => l.id) }, ctx(as('kitchen')));
  E.run(S, 'line.serve', { order: k, lines: S.orders[k].lines.map(l => l.id) }, ctx(w1));
  assert.equal(S.bills[b2.id].servers[w1.id].items, 1, 'served after paying still counts'); assert.equal(S.orders[k], undefined);
  tm = E.team([b1, S.bills[b2.id]], S.orders); assert.equal(tm.find(x => x.id === w1.id).trips, 1); assert.equal(tm.find(x => x.id === w1.id).helped, 1);
  // a bill that closes a table marks ready food served by itself: that counts for nobody
  const c = E.run(S, 'order.send', { type: 'dine', table: 'T2', guests: 1, lines: [{ item: 'i104', qty: 1 }] }, ctx(w1)).order;
  E.run(S, 'line.ready', { order: c, lines: S.orders[c].lines.map(l => l.id) }, ctx(as('kitchen')));
  const b3 = E.run(S, 'bill.pay', { order: c, payments: [{ m: 'cash', amt: E.price(E.unbilled(S.orders[c]), S.meta.settings).total }] }, ctx(as('cashier'))).bill;
  assert.deepEqual(b3.servers, {}); tm = E.team([b1, S.bills[b2.id], b3], S.orders); assert.equal(sumTrips(tm), 2);
  // a cancelled bill takes its serving out of the counts too
  S.bills[b1.id].cancelled = { at: t, by: 'x', reason: 'test' }; assert.equal(sumTrips(E.team([S.bills[b1.id], S.bills[b2.id], b3], S.orders)), 1);
  assert.throws(() => E.run(S, 'line.serve', { order: 'nope', lines: ['x'] }, ctx(w1)), /already closed/);
  function sumTrips(list) { return list.reduce((n, x) => n + x.trips, 0); }
});

test('food ready alerts only the person who took the order; Do next names whose order it is', () => {
  const a = app(), at = { now: Date.now() - 6e4, actor: null, touch() {}, drop() {}, log() {} }, as = s => ({ ...at, actor: s });
  const [w1, w2] = Object.values(a.S.staff).filter(s => s.role === 'waiter'), kit = a.as('kitchen');
  const o1 = E.run(a.S, 'order.send', { type: 'dine', table: 'T3', guests: 2, lines: [{ item: 'i104', qty: 1 }] }, as(w1)).order;
  const o2 = E.run(a.S, 'order.send', { type: 'dine', table: 'T4', guests: 2, lines: [{ item: 'i101', qty: 1 }] }, as(w2)).order;
  for (const id of [o1, o2]) E.run(a.S, 'line.ready', { order: id, lines: a.S.orders[id].lines.map(l => l.id) }, as(kit));
  const view = s => a.view(E.view(a.S, s));
  view(w1); assert.deepEqual([...a.myFresh(new Set())], [o1], 'w1 is alerted for their own order only');
  view(w2); assert.deepEqual([...a.myFresh(new Set())], [o2]);
  assert.deepEqual([...a.myFresh(new Set(a.S.orders[o2].lines.map(l => l.id)))], [], 'already seen: no second alert');
  view(w1); a.ACT.nextshow(); const html = a.render(a.Modal);
  assert.equal((html.match(/class="todo ready"/g) || []).length, 2, 'Do next still lists every ready order, so anyone can serve');
  assert.match(html, /<span class="whose me">[\s\S]*?Your order<\/span>/); assert.match(html, new RegExp(`<span class="whose ">[\\s\\S]*?${w2.name}’s order</span>`));
  assert.ok(html.indexOf('whose me') < html.indexOf(`${w2.name}’s order`), 'your own ready food comes first');
  // serving someone else's order shows who served it
  E.run(a.S, 'line.serve', { order: o2, lines: a.S.orders[o2].lines.map(l => l.id) }, as(w1));
  view(w2); a.U.key = 'o:' + o2; a.U.screen = 'order';
  assert.match(a.render(a.Order), new RegExp(`<small class="sby">Served by ${w1.name}</small>`));
});
test('the counter can place orders too: table food alerts every waiter, takeaway alerts the counter, and anyone serves', () => {
  const a = app(), at = { now: Date.now() - 6e4, actor: null, touch() {}, drop() {}, log() {} }, as = s => ({ ...at, actor: s });
  const [w1, w2] = Object.values(a.S.staff).filter(s => s.role === 'waiter'), desk = a.as('cashier'), kit = a.as('kitchen');
  const dine = E.run(a.S, 'order.send', { type: 'dine', table: 'T5', guests: 2, lines: [{ item: 'i104', qty: 1 }] }, as(desk)).order;
  const take = E.run(a.S, 'order.send', { type: 'take', lines: [{ item: 'i101', qty: 1 }] }, as(desk)).order;
  const mine = E.run(a.S, 'order.send', { type: 'dine', table: 'T6', guests: 2, lines: [{ item: 'i101', qty: 1 }] }, as(w2)).order;
  assert.equal(a.S.orders[dine].lines[0].byRole, 'cashier', 'each line remembers the role that sent it');
  for (const id of [dine, take, mine]) E.run(a.S, 'line.ready', { order: id, lines: a.S.orders[id].lines.map(l => l.id) }, as(kit));
  const view = s => a.view(E.view(a.S, s)), fresh = () => [...a.myFresh(new Set())].sort();
  view(w1); assert.deepEqual(fresh(), [dine], 'a waiter hears about the counter’s table order, not the takeaway or another waiter’s order');
  view(w2); assert.deepEqual(fresh(), [dine, mine].sort(), 'every waiter hears about it, and about their own');
  view(desk); assert.deepEqual(fresh(), [take], 'the counter hears about the takeaway it hands over');
  view(w1); a.ACT.nextshow(); const html = a.render(a.Modal);
  assert.match(html, new RegExp(`Counter order \\(${desk.name}\\)\\. Anyone can serve`), 'Do next says it is a counter order anyone can serve');
  // a waiter serves it, and the counter person keeps the credit for taking it
  E.run(a.S, 'line.serve', { order: dine, lines: a.S.orders[dine].lines.map(l => l.id) }, as(w1));
  const l = a.S.orders[dine].lines[0]; assert.equal(l.st, 'served'); assert.equal(l.servedBy, w1.name); assert.equal(l.by, desk.name);
  // the counter can serve too (a guest collects at the counter)
  E.run(a.S, 'line.serve', { order: take, lines: a.S.orders[take].lines.map(l => l.id) }, as(desk)); assert.equal(a.S.orders[take].lines[0].servedBy, desk.name);
  // older lines, saved before roles were kept, still alert only the person who sent them
  delete a.S.orders[mine].lines[0].byRole; a.S.orders[mine].lines[0].st = 'ready'; view(w1); assert.deepEqual(fresh(), []);
});
