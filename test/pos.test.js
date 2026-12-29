'use strict';
// Run with: node --test
const test = require('node:test'), assert = require('node:assert/strict'), { spawn } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const E = require('../frontend/js/engine.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-')), WEB_KEY = 'k'.repeat(20) + Math.random().toString(36).slice(2).padEnd(20, 'x'), PORT = 4700 + Math.floor(Math.random() * 200), url = `http://127.0.0.1:${PORT}`;
fs.writeFileSync(path.join(dir, 'web-key.txt'), WEB_KEY + '\n');
let proc; const start = async () => { proc = spawn(process.execPath, [path.join(__dirname, '../backend/server.js')], { env: { ...process.env, PORT, POS_DATA: dir }, stdio: 'ignore' }); for (let i = 0; i < 60; i++) { try { await fetch(url); return; } catch { await new Promise(r => setTimeout(r, 100)); } } throw new Error('no start'); };
const stop = sig => new Promise(r => { proc.once('exit', r); proc.kill(sig); });
const login = async pin => { const r = await fetch(url + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) }); if (!r.ok) throw new Error((await r.json()).error); return r.headers.get('set-cookie').split(';')[0]; };
const post = async (c, p, b) => { const r = await fetch(url + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: c }, body: JSON.stringify(b) }); return { ok: r.ok, ...(await r.json()) }; };
let n = 0; const cmd = (c, name, args, cid) => post(c, '/api/cmd', { cmd: name, args, cid: cid || `test-cid-${++n}` });
const live = async c => { const a = new AbortController(), r = await fetch(url + '/api/live', { headers: { Cookie: c }, signal: a.signal }), rd = r.body.getReader(); let s = ''; while (!s.includes('\n\ndata') && !/data: .*\n\n/.test(s)) s += Buffer.from((await rd.read()).value).toString(); a.abort(); return JSON.parse(/data: (.*)\n\n/.exec(s)[1]); };
let cash, waiter, waiter2, chef, owner;
test.before(async () => { await start(); [cash, waiter, waiter2, chef, owner] = [await login('2222'), await login('3333'), await login('4444'), await login('5555'), await login('1111')]; });
test.after(() => stop());

const set = { gst: 5, gstIncluded: false, pointValue: 100 }, L = (price, qty = 1) => ({ price, qty });
test('GST: discount comes off first, halves match, total is a whole rupee', () => {
  const p = E.price([L(32000), L(8000, 3)], set, { pct: 10 });
  assert.deepEqual([p.sub, p.disc, p.taxable, p.cgst, p.sgst, p.round, p.total], [56000, 5600, 50400, 1260, 1260, -20, 52900]);
  for (let i = 1; i < 4000; i += 7) for (const inc of [true, false]) { const q = E.price([L(i * 13, 3)], { ...set, gstIncluded: inc }, { amt: i }); assert.equal(q.taxable + q.cgst + q.sgst + q.round, q.total); assert.equal(q.total % 100, 0); assert.ok(Math.abs(q.cgst - q.sgst) <= 1 && Math.abs(q.round) <= 50); }
  assert.equal(E.price([L(10500)], { ...set, gstIncluded: true }).total, 10500);
});
test('financial year turns over in April', () => { assert.equal(E.finYear(new Date(2027, 2, 31, 23)), '26-27'); assert.equal(E.finYear(new Date(2027, 3, 1)), '27-28'); });
test('wrong logins and wrong roles are refused by the server', async () => {
  assert.equal((await post('', '/api/cmd', { cmd: 'order.send' })).ok, false);
  assert.match((await cmd(waiter, 'bill.pay', {})).error, /cannot do that/); assert.match((await cmd(chef, 'order.send', {})).error, /cannot do that/);
  assert.match((await cmd(cash, 'staff.save', { name: 'x', role: 'owner', pin: '9999' })).error, /cannot do that/); assert.equal((await post(waiter, '/api/ask', { q: 'report' })).ok, false);
  assert.match((await cmd(owner, 'constructor', {})).error, /Unknown/);
});
test('a full table: order, cook, serve, split the bill, close the drawer', async () => {
  assert.match((await cmd(cash, 'shift.open', { float: 100000 })).error || '', /^$/);
  const lines = [{ item: 'i601', qty: 2, opts: [[0, 2]], note: 'No onion' }, { item: 'i702', qty: 3, opts: [] }];
  const [a, b] = await Promise.all([cmd(waiter, 'order.send', { type: 'dine', table: 'T4', guests: 4, lines }, 'double-tap-1'), cmd(waiter, 'order.send', { type: 'dine', table: 'T4', guests: 4, lines }, 'double-tap-1')]);
  assert.deepEqual(a, b, 'the same tap twice is one order'); assert.equal((await live(cash)).orders[a.order].lines.length, 2);
  assert.match((await cmd(waiter, 'order.send', { type: 'dine', table: 'T4', lines: [{ item: 'i601', qty: 1, opts: [] }] })).error, /Choose spice/);
  const c = await cmd(waiter2, 'order.send', { type: 'dine', table: 'T4', lines: [{ item: 'i101', qty: 1, opts: [], price: 1 }] }); assert.equal(c.order, a.order, 'a second waiter adds to the same table');
  let o = (await live(cash)).orders[a.order]; assert.equal(o.lines[2].price, 12000, 'price comes from the menu, not the tablet');
  await cmd(chef, 'line.ready', { order: o.id, lines: o.lines.map(l => l.id) }); await cmd(waiter, 'line.serve', { order: o.id, lines: o.lines.map(l => l.id) });
  assert.match((await cmd(cash, 'line.void', { order: o.id, line: o.lines[2].id, reason: 'x' })).error, /manager PIN/); assert.match((await cmd(cash, 'line.void', { order: o.id, line: o.lines[2].id, reason: 'x', approve: '3333' })).error, /not a manager/);
  assert.ok((await cmd(cash, 'line.void', { order: o.id, line: o.lines[2].id, reason: 'Wrong item sent', approve: '6666' })).ok);
  assert.match((await cmd(cash, 'shift.close', { counted: 0 })).error, /still unpaid/);
  const half = E.price([L(32000)], set).total; assert.match((await cmd(cash, 'bill.pay', { order: o.id, picks: { [o.lines[0].id]: 1 }, payments: [{ m: 'cash', amt: half - 100 }] })).error, /order changed/);
  assert.ok((await cmd(owner, 'settings.save', { points: true })).ok, 'points are off by default; these tests switch them on');
  const b1 = await cmd(cash, 'bill.pay', { order: o.id, picks: { [o.lines[0].id]: 1 }, payments: [{ m: 'cash', amt: half }], tendered: 50000, phone: '9876543210' }); assert.ok(b1.ok); assert.equal(b1.bill.points.earned, 3);
  o = (await live(cash)).orders[a.order]; const rest = E.price(E.unbilled(o), set).total; const b2 = await cmd(cash, 'bill.pay', { order: o.id, payments: [{ m: 'upi', amt: 10000 }, { m: 'card', amt: rest - 10000 }] }); assert.ok(b2.ok);
  assert.equal(Number(b2.bill.no.slice(-5)), Number(b1.bill.no.slice(-5)) + 1, 'bill numbers have no gaps'); assert.equal(b1.bill.sub + b2.bill.sub, 32000 * 2 + 8000 * 3); assert.equal((await live(cash)).orders[a.order], undefined);
  assert.match((await cmd(cash, 'bill.pay', { order: a.order, payments: [{ m: 'cash', amt: rest }] })).error, /already closed/);
  const s = await cmd(cash, 'shift.close', { counted: 100000 + half - 5000 }); assert.equal(s.shift.diff, -5000); assert.equal(s.shift.expected, 100000 + half);
});
test('large discounts need approval; points cannot be overspent; cancelled bills keep their number', async () => {
  await cmd(cash, 'shift.open', { float: 0 }); const { order, token } = await cmd(cash, 'order.send', { type: 'take', name: 'Ravi', lines: [{ item: 'i104', qty: 4, opts: [] }] }); assert.ok(token >= 1);
  const o = (await live(cash)).orders[order], t = E.price(o.lines, set, { pct: 20 }).total, pay = { order, discount: { pct: 20 }, payments: [{ m: 'cash', amt: t }] };
  assert.match((await cmd(cash, 'bill.pay', pay)).error, /manager PIN/); assert.match((await cmd(cash, 'bill.pay', { ...pay, phone: '9876543210', points: 900 })).error, /Not enough points/);
  const b = await cmd(cash, 'bill.pay', { ...pay, approve: '6666' }); assert.ok(b.ok); assert.ok((await live(cash)).orders[order], 'paid takeaway stays with the kitchen until handed over');
  assert.match((await cmd(cash, 'bill.cancel', { bill: b.bill.id, reason: 'x' })).error, /cannot do that/); assert.ok((await cmd(owner, 'bill.cancel', { bill: b.bill.id, reason: 'Wrong order' })).ok);
  const r = await post(owner, '/api/ask', { q: 'report', from: 0 }); assert.equal(r.report.bills, 2); assert.equal(r.report.cancelled, 1);
});
test('regular visits earn the bonus', () => {
  const S = require('../frontend/js/demo-seed.js').base(); let now = new Date(2026, 5, 1, 12).getTime(); const ctx = () => ({ now, actor: { role: 'owner', name: 'A' }, touch() {}, drop() {}, log() {} }), got = [];
  S.meta.settings.points = true; E.run(S, 'shift.open', { float: 0 }, ctx()); for (let i = 0; i < 6; i++, now += 864e5) { const { order } = E.run(S, 'order.send', { type: 'take', lines: [{ item: 'i104', qty: 1 }] }, ctx()); got.push(E.run(S, 'bill.pay', { order, phone: '9000000001', payments: [{ m: 'cash', amt: E.price(S.orders[order].lines, S.meta.settings).total }] }, ctx()).bill.points.bonus); }
  assert.deepEqual(got, [0, 0, 0, 0, 50, 0]);
});
test('sold out, moving and joining tables, kitchen undo', async () => {
  await cmd(cash, 'item.stock', { item: 'i501', out: true }); { const rice = (await (await fetch(url + '/api/menu')).json()).categories.find(c => c.id === 'mains').items; assert.equal(rice.at(-1).id, 'i501', 'sold out goes last'); assert.equal(rice.at(-1).soldOut, true); }
  assert.match((await cmd(waiter, 'order.send', { type: 'dine', table: 'T1', lines: [{ item: 'i501', qty: 1, opts: [[0, 0]] }] })).error, /sold out/);
  const x = await cmd(waiter, 'order.send', { type: 'dine', table: 'T1', lines: [{ item: 'i104', qty: 1 }] }), y = await cmd(waiter, 'order.send', { type: 'dine', table: 'T2', lines: [{ item: 'i105', qty: 1, opts: [[0, 1]] }] });
  assert.equal((await cmd(waiter, 'order.move', { order: x.order, table: 'T2' })).order, y.order); const o = (await live(cash)).orders[y.order]; assert.equal(o.lines.length, 2); assert.equal(o.lines[0].price, 27000, 'Large adds 50 rupees');
  await cmd(chef, 'line.ready', { order: o.id, lines: [o.lines[0].id] }); await cmd(chef, 'line.back', { order: o.id, lines: [o.lines[0].id] }); assert.equal((await live(chef)).orders[o.id].lines[0].st, 'new');
});
test('a menu change reaches every menu, and only the counter and managers can make one', async () => {
  const pub = async () => (await (await fetch(url + '/api/menu')).json()).categories, jpg = 'data:image/jpeg;base64,' + Buffer.from([255, 216, 255, 217]).toString('base64');
  assert.match((await cmd(waiter, 'item.save', { name: 'x' })).error, /cannot do that/); assert.match((await cmd(cash, 'table.save', { name: 'x' })).error, /cannot do that/);
  const ci = await cmd(cash, 'item.save', { name: 'Counter special', price: 9900, veg: 'v', cat: 'coffee' }); assert.ok(ci.ok, 'the counter can add to the menu'); assert.ok((await pub()).find(x => x.id === 'coffee').items.some(i => i.name === 'Counter special'));
  const c = await cmd(owner, 'cat.save', { name: 'Dosa', stn: 'Kitchen' }), it = await cmd(owner, 'item.save', { name: 'Ghee dosa', price: 12000, veg: 'v', cat: c.id, photo: jpg, desc: 'Crisp', groups: [{ name: 'Size', pick: 'one', opts: [{ name: 'Regular', price: 0 }, { name: 'Family', price: 9000 }] }] }); assert.ok(it.ok, it.error);
  let d = (await pub()).find(x => x.name === 'Dosa').items[0]; assert.deepEqual([d.name, d.price, d.soldOut, d.choices[0].options[1].extra], ['Ghee dosa', 120, false, 90]); assert.equal((await fetch(url + d.photo)).headers.get('content-type'), 'image/jpeg');
  await cmd(cash, 'item.stock', { item: it.id, out: true }); await cmd(owner, 'item.save', { id: it.id, name: 'Ghee dosa', price: 13000, veg: 'v', cat: c.id }); d = (await pub()).find(x => x.name === 'Dosa').items[0]; assert.deepEqual([d.price, d.soldOut, d.choices.length, !!d.photo], [130, true, 1, true]);
  assert.match((await cmd(owner, 'cat.save', { id: c.id, remove: true })).error, /items first/); assert.match((await cmd(owner, 'item.save', { name: 'Bad', price: 1, cat: c.id, photo: 'data:text/html;base64,AAAA' })).error, /photo/);
  assert.match((await cmd(owner, 'web.save', { url: 'http://x.com' })).error, /https/); assert.ok(!JSON.stringify(await live(cash)).includes('"key"'));
});
test('the kitchen login can accept, reject and finish food, and nothing else', async () => {
  for (const c of ['order.send', 'item.stock', 'item.save', 'line.void', 'line.serve', 'bill.pay', 'shift.open', 'settings.save', 'staff.save']) assert.match((await cmd(chef, c, {})).error, /cannot do that/, c);
  for (const c of ['line.accept', 'line.reject', 'bill.cancel', 'shift.open', 'item.stock', 'item.save']) assert.match((await cmd(waiter, c, {})).error, /cannot do that/, c);
  assert.match((await cmd(cash, 'line.ready', {})).error, /cannot do that/); assert.equal((await post(chef, '/api/ask', { q: 'bills' })).ok, false);
  const seen = JSON.stringify(await live(chef)); for (const w of ['"price"', 'maxDiscount', '"upi"', '"shift":{']) assert.ok(!seen.includes(w), w);
  const a = await cmd(waiter, 'order.send', { type: 'dine', table: 'T7', lines: [{ item: 'i104', qty: 2 }, { item: 'i201', qty: 1 }, { item: 'i202', qty: 1 }] }); let ls = (await live(chef)).orders[a.order].lines;
  assert.ok((await cmd(waiter, 'line.void', { order: a.order, line: ls[2].id, reason: 'Wrong item sent' })).ok, 'a waiter can undo before the kitchen accepts');
  await cmd(chef, 'line.accept', { order: a.order, lines: [ls[0].id, ls[1].id] }); assert.match((await cmd(waiter, 'line.void', { order: a.order, line: ls[0].id, reason: 'x' })).error, /manager PIN/);
  await cmd(chef, 'line.reject', { order: a.order, lines: [ls[1].id], reason: 'Sold out' }); let o = (await live(waiter)).orders[a.order]; assert.equal(o.lines[1].tell, true); assert.equal(E.unbilled(o).length, 1);
  await cmd(waiter, 'line.told', { order: a.order, lines: [ls[1].id] }); assert.equal((await live(waiter)).orders[a.order].lines[1].tell, undefined);
});
test('each employee is credited with exactly what they sent', async () => {
  const mine = async c => (await post(c, '/api/ask', { q: 'mine' })).mine, w1 = await mine(waiter), w2 = await mine(waiter2);
  const a = await cmd(waiter, 'order.send', { type: 'dine', table: 'T8', lines: [{ item: 'i104', qty: 2 }] }); await cmd(waiter2, 'order.send', { type: 'dine', table: 'T8', lines: [{ item: 'i101', qty: 1 }] });
  const check = async () => { const x = await mine(waiter), y = await mine(waiter2); assert.deepEqual([x.orders - w1.orders, x.items - w1.items, x.amt - w1.amt, y.orders - w2.orders, y.amt - w2.amt], [1, 2, 18000, 1, 12000]); }; await check();
  const o = (await live(cash)).orders[a.order], p = l => E.price([l], set).total;                          // split one waiter's order over two bills: still one order
  await cmd(cash, 'bill.pay', { order: o.id, picks: { [o.lines[0].id]: 1 }, payments: [{ m: 'cash', amt: p(L(9000)) }] }); await check();
  const rest = (await live(cash)).orders[a.order], b = await cmd(cash, 'bill.pay', { order: o.id, payments: [{ m: 'cash', amt: E.price(E.unbilled(rest), set).total }] }); assert.ok(b.ok, b.error); await check();
  assert.ok((await cmd(owner, 'bill.cancel', { bill: b.bill.id, reason: 'Wrong table' })).ok); assert.ok(E.orderAt(await live(cash), 'T8'), 'food still in the kitchen: the table opens again'); await check();
});
test('guests keep adding to the same table until the whole bill is paid', () => {
  const S = require('../frontend/js/demo-seed.js').base(), now = Date.now(), who = role => ({ id: role, role, name: role }), ctx = r => ({ now, actor: who(r), touch() {}, drop() {}, log() {} }), run = (r, c, a) => E.run(S, c, a, ctx(r));
  run('cashier', 'shift.open', { float: 0 });
  const a = run('waiter', 'order.send', { type: 'dine', table: 'T3', guests: 2, lines: [{ item: 'i104', qty: 2 }] });
  run('waiter', 'order.ask', { order: a.order });
  const b = run('cashier', 'order.send', { type: 'dine', table: 'T3', lines: [{ item: 'i201', qty: 1 }] });
  assert.equal(b.order, a.order, 'more items after asking for the bill join the same order'); assert.equal(S.orders[a.order].ask, false, 'the bill request is cleared, so the counter sees the new total');
  const o = S.orders[a.order], stale = E.price(o.lines.slice(0, 1), S.meta.settings).total;
  assert.throws(() => run('cashier', 'bill.pay', { order: o.id, payments: [{ m: 'cash', amt: stale }] }), /order changed/, 'an old total is refused');
  run('cashier', 'bill.pay', { order: o.id, picks: { [o.lines[0].id]: 1 }, payments: [{ m: 'upi', amt: E.price([{ ...o.lines[0], qty: 1 }], S.meta.settings).total }] });
  const c = run('waiter', 'order.send', { type: 'dine', table: 'T3', lines: [{ item: 'i202', qty: 1 }] }); assert.equal(c.order, a.order, 'still the same order after a part payment');
  run('cashier', 'bill.pay', { order: o.id, payments: [{ m: 'cash', amt: E.price(E.unbilled(o), S.meta.settings).total }] });
  assert.equal(E.orderAt(S, 'T3'), undefined, 'paid in full: the table is free');
  const d = run('waiter', 'order.send', { type: 'dine', table: 'T3', lines: [{ item: 'i104', qty: 1 }] }); assert.notEqual(d.order, a.order, 'new guests start a new order');
});
test('analytics, users and old bills are for the owner; the history records everything', async () => {
  const boss = await login('6666'), ask = (c, q) => post(c, '/api/ask', q), day = new Date(); day.setHours(0, 0, 0, 0); const today = +day;
  assert.match((await ask(boss, { q: 'report', from: today - 864e5 })).error, /Only the owner/); assert.ok((await ask(boss, { q: 'report', from: today })).ok, 'a manager sees today');
  assert.equal((await ask(boss, { q: 'report', from: today, before: today - 864e5, until: today })).before, null, 'no comparison with past days');
  assert.match((await ask(boss, { q: 'shifts' })).error, /Only the owner/); assert.ok((await ask(owner, { q: 'shifts' })).ok);
  assert.equal((await post(boss, '/api/ask', { q: 'export', what: 'bills' })).ok, false, 'only the owner downloads files'); assert.match((await post(owner, '/api/ask', { q: 'export', what: 'bills' })).text, /^\ufeffBill no,/);
  assert.match((await ask(boss, { q: 'bills', from: 0, to: today - 30 * 864e5 })).error, /last 7 days/); assert.ok((await ask(owner, { q: 'bills', from: 0, to: today - 30 * 864e5 })).ok);
  assert.match((await cmd(boss, 'staff.save', { name: 'X', role: 'waiter', pin: '7777' })).error, /cannot do that/, 'only the owner manages users');
  assert.equal((await ask(waiter, { q: 'audit' })).ok, false);
  const o = await cmd(waiter, 'order.send', { type: 'take', lines: [{ item: 'i104', qty: 3 }] }); assert.ok(o.ok);
  await cmd(cash, 'shift.open', { float: 0 }); const lo = (await live(cash)).orders[o.order]; const pb = await cmd(cash, 'bill.pay', { order: o.order, payments: [{ m: 'upi', amt: E.price(E.unbilled(lo), set).total }] }); assert.deepEqual(pb.bill.kots, [o.kot], 'the bill keeps the Order ID the kitchen and waiter used'); assert.equal(pb.bill.order, o.order);
  const h = await ask(boss, { q: 'audit', kind: 'orders' }); assert.ok(h.audit.every(x => x.kind === 'orders')); assert.match(h.audit[0].what, /Sent 3 items for Token \d+ to the kitchen, Order #\d+/); assert.equal(h.audit[0].who, 'Arjun');
  const f = await ask(boss, { q: 'audit', find: '100%_' }); assert.ok(f.ok, 'search text with wildcards is safe'); const bills = await ask(owner, { q: 'audit', kind: 'bills' }); assert.ok(bills.audit.some(x => /^Bill .* paid by/.test(x.what)));
  const all = await ask(owner, { q: 'audit' }); if (all.more) { const next = await ask(owner, { q: 'audit', before: all.audit.at(-1).n }); assert.ok(next.audit[0].n < all.audit.at(-1).n, 'older pages continue where the last stopped'); }
});
test('pulling the plug loses nothing', async () => { const before = (await live(owner)).orders; await stop('SIGKILL'); await start(); assert.deepEqual((await live(owner)).orders, before); });
test('PIN guessing is slowed, and PINs never reach the screens', async () => {
  const s = JSON.stringify(await live(owner)); assert.ok(!s.includes('hash')); const w = await live(waiter); assert.deepEqual(w.staff, []);
  let last; for (let i = 0; i < 6; i++) await login('0000').catch(e => { last = e.message; }); assert.match(last, /Too many wrong PINs/);
  assert.equal((await fetch(url + '/..%2fserver.js')).status, 404);
  for (const f of ['/..%2fbackend%2fserver.js', '/..%2fdata%2fpos.db', '/..%2fpackage.json']) assert.equal((await fetch(url + f)).status, 404, f);
  assert.equal((await fetch(url + '/img/kaaya-mark.png')).headers.get('content-type'), 'image/png');
});

test('the counter can send a paid bill on WhatsApp or SMS, and the bill and history remember it', async () => {
  const ask = (c, q) => post(c, '/api/ask', q);
  const o = await cmd(waiter, 'order.send', { type: 'take', lines: [{ item: 'i104', qty: 1 }] }); assert.ok(o.ok);
  await cmd(cash, 'shift.open', { float: 0 }); const lo = (await live(cash)).orders[o.order];
  const pb = await cmd(cash, 'bill.pay', { order: o.order, payments: [{ m: 'cash', amt: E.price(E.unbilled(lo), set).total }] }); assert.ok(pb.ok);
  assert.match((await cmd(waiter, 'bill.send', { bill: pb.bill.id, phone: '9876543210', via: 'wa' })).error, /cannot do that/, 'waiters do not send bills');
  assert.match((await cmd(cash, 'bill.send', { bill: pb.bill.id, phone: '12345', via: 'wa' })).error, /10-digit/);
  assert.match((await cmd(cash, 'bill.send', { bill: pb.bill.id, phone: '9876543210', via: 'fax' })).error, /WhatsApp or SMS/);
  assert.match((await cmd(cash, 'bill.send', { bill: 'nope', phone: '9876543210', via: 'sms' })).error, /not found/);
  assert.ok((await cmd(cash, 'bill.send', { bill: pb.bill.id, phone: '9876543210', via: 'wa' })).ok);
  assert.ok((await cmd(cash, 'bill.send', { bill: pb.bill.id, phone: '9123456780', via: 'sms' })).ok);
  const b = (await ask(cash, { q: 'bills' })).bills.find(x => x.id === pb.bill.id);
  assert.deepEqual(b.sent.map(s => [s.via, s.to]), [['wa', '9876543210'], ['sms', '9123456780']]); assert.equal(b.phone, '9876543210', 'the first number sent to is saved on the bill'); assert.equal(b.member, false, 'but it earns no points after payment');
  const h = await ask(owner, { q: 'audit', kind: 'bills' }); assert.match(h.audit[0].what, new RegExp(`Sent bill ${pb.bill.no.replace(/\//g, '\\/')} by SMS to the mobile ending 6780`));
});

test('the bill keeps the guest name and mobile, through a restart, and sending fills them in later', async () => {
  const ask = (c, q) => post(c, '/api/ask', q), pay = async (extra) => { const o = await cmd(waiter, 'order.send', { type: 'take', lines: [{ item: 'i104', qty: 1 }] }); await cmd(cash, 'shift.open', { float: 0 }); const lo = (await live(cash)).orders[o.order]; const r = await cmd(cash, 'bill.pay', { order: o.order, payments: [{ m: 'cash', amt: E.price(E.unbilled(lo), set).total }], ...extra }); assert.ok(r.ok, r.error); return r.bill; };
  const a = await pay({ phone: '9811122233', name: 'Priya Nair' }); assert.equal(a.custName, 'Priya Nair'); assert.equal(a.phone, '9811122233'); assert.equal(a.member, true);
  const known = (await ask(cash, { q: 'customer', phone: '9811122233' })).customer; assert.equal(known.name, 'Priya Nair', 'the name is kept for next time');
  const b = await pay({ name: 'Walk-in Ravi' }); assert.equal(b.custName, 'Walk-in Ravi'); assert.equal(b.phone, '');
  const c = await pay({}); assert.ok((await cmd(cash, 'bill.send', { bill: c.id, phone: '9811122233', via: 'wa' })).ok);
  const d = await pay({}); assert.ok((await cmd(cash, 'bill.send', { bill: d.id, phone: '9700011122', name: 'Sam', via: 'sms' })).ok);
  await stop('SIGKILL'); await start();
  const bills = (await ask(cash, { q: 'bills' })).bills, by = id => bills.find(x => x.id === id);
  assert.deepEqual([by(a.id).custName, by(a.id).phone], ['Priya Nair', '9811122233']);
  assert.deepEqual([by(b.id).custName, by(b.id).phone], ['Walk-in Ravi', '']);
  assert.deepEqual([by(c.id).custName, by(c.id).phone, by(c.id).member], ['Priya Nair', '9811122233', false], 'a number added after paying is saved with the known name');
  assert.deepEqual([by(d.id).custName, by(d.id).phone], ['Sam', '9700011122']);
  assert.equal((await ask(cash, { q: 'customer', phone: '9700011122' })).customer.name, 'Sam');
  const spent = (await ask(cash, { q: 'customer', phone: '9811122233' })).customer;
  assert.ok((await cmd(owner, 'bill.cancel', { bill: c.id, reason: 'test' })).ok);
  assert.deepEqual((await ask(cash, { q: 'customer', phone: '9811122233' })).customer, spent, 'cancelling a bill that earned no points leaves the guest\'s points alone');
  const csv = (await post(owner, '/api/ask', { q: 'export', what: 'bills', from: 0 })).text; assert.match(csv, /Customer,Mobile/); assert.match(csv, /Priya Nair,9811122233/);
});

test('customers: bosses see every saved guest, live, and menu edits reach every screen at once', async () => {
  const ask = (c, q) => post(c, '/api/ask', q), boss = await login('6666');
  assert.equal((await ask(cash, { q: 'customers' })).ok, false, 'the counter does not browse the guest list');
  assert.equal((await ask(waiter, { q: 'custbills', phone: '9811122233' })).ok, false);
  const v0 = (await live(boss)).custVer;
  const o = await cmd(waiter, 'order.send', { type: 'take', lines: [{ item: 'i104', qty: 2 }] }); await cmd(cash, 'shift.open', { float: 0 }); const lo = (await live(cash)).orders[o.order];
  const pb = await cmd(cash, 'bill.pay', { order: o.order, phone: '9988776655', name: 'Kiran', payments: [{ m: 'upi', amt: E.price(E.unbilled(lo), set).total }] }); assert.ok(pb.ok);
  assert.ok((await live(boss)).custVer > v0, 'open Customers pages are told to reload');
  const list = (await ask(boss, { q: 'customers' })).customers, k = list.find(c => c.phone === '9988776655');
  assert.equal(k.name, 'Kiran'); assert.equal(k.visits, 1); assert.equal(k.spent, pb.bill.total); assert.equal(list[0].phone, '9988776655', 'newest visit first');
  assert.deepEqual((await ask(boss, { q: 'custbills', phone: '9988776655' })).bills.map(b => b.id), [pb.bill.id]);
  assert.equal((await ask(boss, { q: 'custbills', phone: '99887' })).ok, false);
  assert.match((await cmd(cash, 'cust.save', { phone: '9988776655', name: 'X' })).error, /cannot do that/);
  assert.ok((await cmd(boss, 'cust.save', { phone: '9988776655', name: 'Kiran Kumar' })).ok);
  assert.equal((await ask(boss, { q: 'customer', phone: '9988776655' })).customer.name, 'Kiran Kumar');
  assert.match((await cmd(boss, 'cust.save', { phone: '0000000000', name: 'a' })).error, /not found/);
  assert.match((await cmd(owner, 'cust.save', { phone: '9988776655', remove: true })).error, /cannot be removed/, 'guests stay: their bills point to them');
  assert.match((await cmd(boss, 'cust.save', { phone: '9988776655', off: true })).error, /Only the owner/);
  assert.ok((await cmd(owner, 'cust.save', { phone: '9988776655', off: true })).ok);
  assert.equal((await ask(boss, { q: 'customers' })).customers.find(c => c.phone === '9988776655').off, true, 'inactive, still listed for the owner to find');
  const o2 = await cmd(waiter, 'order.send', { type: 'take', lines: [{ item: 'i104', qty: 1 }] }), lo2 = (await live(cash)).orders[o2.order];
  assert.ok((await cmd(cash, 'bill.pay', { order: o2.order, phone: '9988776655', payments: [{ m: 'cash', amt: E.price(E.unbilled(lo2), set).total }] })).ok);
  const back = (await ask(boss, { q: 'customer', phone: '9988776655' })).customer; assert.deepEqual([back.off, back.visits], [false, 1], 'billing them again makes them active; same day is one visit');
  assert.match((await cmd(boss, 'cust.save', { phone: '9988776655', name: 'Kiran 2' })).error, /only have letters/);
  assert.equal((await ask(boss, { q: 'customer', phone: '9988776655' })).customer.name, 'Kiran Kumar');
  assert.equal((await ask(owner, { q: 'custbills', phone: '9988776655' })).bills.length, 2, 'both bills are on their record');
  // menu: name, details, price and photo reach a waiter's tablet and the public menu straight away
  const it = (await live(cash)).items.i104, jpg = 'data:image/jpeg;base64,' + Buffer.from('fakejpegdata').toString('base64');
  assert.ok((await cmd(cash, 'item.save', { id: 'i104', name: 'Filter coffee (large)', price: 9900, cat: it.cat, veg: it.veg, desc: 'Strong and sweet', photo: jpg })).ok);
  const w = (await live(waiter)).items.i104; assert.deepEqual([w.name, w.price, w.desc], ['Filter coffee (large)', 9900, 'Strong and sweet']); assert.ok(w.photo > 0);
  const img = await fetch(`${url}/photo/i104?v=${w.photo}`); assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/jpeg');
  const menu = await (await fetch(url + '/api/menu')).json(); assert.ok(JSON.stringify(menu).includes('Filter coffee (large)'));
  assert.match((await cmd(cash, 'item.save', { id: 'i104', name: 'x', price: 100, cat: it.cat, photo: 'data:image/png;base64,AAAA' })).error, /photo could not be used/);
});

test('names and mobile numbers are checked and tidied the same way everywhere', () => {
  const S = require('../frontend/js/demo-seed.js').base(), ctx = { now: new Date(2026, 5, 1, 12).getTime(), actor: { id: 'x', role: 'owner', name: 'A' }, touch() {}, drop() {}, log() {} };
  E.run(S, 'shift.open', { float: 0 }, ctx);
  const pay = extra => { const { order } = E.run(S, 'order.send', { type: 'take', lines: [{ item: 'i104', qty: 1 }] }, ctx); return E.run(S, 'bill.pay', { order, payments: [{ m: 'cash', amt: E.price(S.orders[order].lines, S.meta.settings).total }], ...extra }, ctx).bill; };
  for (const phone of ['12345', '5123456789', '98765abcde', '98765432101']) assert.throws(() => pay({ phone }), /10-digit mobile/, phone);
  assert.throws(() => pay({ phone: '9876500001', name: 'R4vi' }), /only have letters/);
  const b = pay({ phone: '+91 98765 00001', name: '  priya   sharma ' }); assert.equal(b.phone, '9876500001'); assert.equal(b.custName, 'Priya Sharma');
  assert.equal(S.customers['9876500001'].name, 'Priya Sharma'); assert.equal(pay({ phone: '09876500002', name: 'Ananya' }).phone, '9876500002');
  assert.equal(pay({ name: 'శ్రీనివాస్' }).custName, 'శ్రీనివాస్', 'names in any script');
  assert.deepEqual([b.points.earned, b.points.bonus], [0, 0], 'points are off unless switched on'); assert.throws(() => pay({ phone: '9876500001', points: 1 }), /switched off/);
  assert.throws(() => E.run(S, 'settings.save', { phone: 'call me' }, ctx), /phone number/); E.run(S, 'settings.save', { phone: '+91 40 2345 6789' }, ctx);
});
test('staff are made inactive, never deleted, and can come back with a new PIN', async () => {
  const add = await cmd(owner, 'staff.save', { name: 'temp worker', role: 'waiter', pin: '7171' }); assert.ok(add.ok);
  const tw = await login('7171'); assert.ok((await cmd(tw, 'order.send', { type: 'take', lines: [{ item: 'i104', qty: 1 }] })).ok);
  assert.match((await cmd(owner, 'staff.save', { name: 'Bad 1', role: 'waiter', pin: '7272' })).error, /only have letters/);
const me = (await live(owner)).me; assert.match((await cmd(owner, 'staff.save', { id: me.id, off: true })).error, /yourself/);
  assert.ok((await cmd(owner, 'staff.save', { id: add.id, off: true })).ok);
  assert.equal((await post(tw, '/api/ask', { q: 'report' })).ok, false, 'their session ends');
  const r = await fetch(url + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: '7171' }) }); assert.equal(r.ok, false, 'their PIN stops working');
  const v = await live(owner), p = v.staff.find(s => s.id === add.id); assert.deepEqual([p.name, p.off], ['Temp Worker', true], 'the owner still sees them, marked inactive');
  assert.equal((await live(await boss6())).staff.some(s => s.id === add.id), false, 'managers only see active staff');
  assert.match((await cmd(owner, 'staff.save', { id: add.id, name: 'Temp Worker', role: 'waiter' })).error, /new 4-digit PIN/);
  assert.ok((await cmd(owner, 'staff.save', { id: add.id, name: 'Temp Worker', role: 'waiter', pin: '7373' })).ok); assert.ok(await login('7373'));
  assert.equal((await live(owner)).staff.find(s => s.id === add.id).off, false);
});
const boss6 = () => login('6666');
test('every button action on the screens has its own name', () => {
  // Two actions with one name in an object literal: the second silently replaces the first (this once broke "Send to kitchen").
  const src = fs.readFileSync(path.join(__dirname, '../frontend/js/app.js'), 'utf8');
  for (const name of ['ACT', 'FORM']) {
    const start = src.indexOf(`const ${name} = {`) + `const ${name} = `.length; let d = 0, i = start; const keys = [];
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === "'" || c === '"' || c === '`') { for (i++; i < src.length && src[i] !== c; i++) if (src[i] === '\\') i++; continue; }
      if (c === '/' && src[i + 1] === '/') { while (src[i] !== '\n') i++; continue; }
      if ('{(['.includes(c)) { if (d === 1 && c === '(') { const m = /([A-Za-z_$][\w$]*)\s*$/.exec(src.slice(i - 40, i)); if (m) keys.push(m[1]); } d++; }
      else if ('})]'.includes(c) && --d === 0) break;
    }
    const twice = keys.filter((k, j) => keys.indexOf(k) !== j); assert.ok(keys.length > 5, name); assert.deepEqual(twice, [], `${name} has ${twice.join(', ')} twice`);
  }
});
test('downloads, imports and a full restore: checked first, never doubled', async () => {
  boss6v = await login('6666'); const ask = (c, q) => post(c, '/api/ask', q), imp = (kind, text, dry) => cmd(owner, 'data.import', { kind, text, dry });
  const menu = (await ask(owner, { q: 'export', what: 'menu' })).text; assert.match(menu, /^\ufeffCode,Name,Category,Kitchen station,Price,Veg/);
  assert.equal((await ask(boss6v, { q: 'export', what: 'menu' })).ok, false); assert.match((await cmd(boss6v, 'data.import', { kind: 'menu', text: menu })).error, /cannot do that/);
  // the same menu again changes nothing; a file with a repeated code changes nothing either
  const same = await imp('menu', menu); assert.deepEqual([same.added, same.updated, same.errors.length], [0, 0, 0]);
  const bad = await imp('menu', 'Code,Name,Category,Price\nT91,Masala tea,Tea,25\nT91,Ginger tea,Tea,30\n');
  assert.deepEqual(bad.errors.map(e => e.line), [3]); assert.equal(Object.values((await live(cash)).items).some(i => i.code === 'T91'), false, 'nothing was saved');
  const ok = await imp('menu', 'Code,Name,Category,Price,Veg\nT91,Masala tea,Tea specials,25.50,Veg\n104,Filter coffee,Coffee,95,\n'); assert.deepEqual([ok.added, ok.updated, ok.cats], [1, 1, 1]);
  const v = await live(cash), mt = Object.values(v.items).find(i => i.code === 'T91'); assert.equal(mt.price, 2550); assert.equal(v.items.i104.price, 9500); assert.ok(Object.values(v.cats).some(c => c.name === 'Tea specials'));
  // guests: matched by mobile; a repeated mobile is refused
  assert.deepEqual((await imp('guests', 'Mobile,Name\n9000011111,meena rao\n+91 90000 11111,Meena\n')).errors.map(e => e.line), [3]);
  assert.equal((await imp('guests', 'Mobile,Name\n9000011111,meena rao\n')).added, 1); assert.equal((await ask(owner, { q: 'customer', phone: '9000011111' })).customer.name, 'Meena Rao');
  // bills: a downloaded file imported back adds nothing; lost bills come back and the bill counter moves past them
  const all = (await ask(owner, { q: 'export', what: 'bills', from: 0 })).text, again = await imp('bills', all); assert.equal(again.added, 0); assert.ok(again.skipped > 0);
  const lost = 'Bill no,Date,Time,Type,Customer,Mobile,Items,Subtotal,Taxable,CGST,SGST,Round off,Total,Cash,UPI,Card,Status\n' + `KC/${E.finYear(Date.now())}/09000,${E.dayKey(Date.now() - 864e5)},13:05,Takeaway,Lata,9000022222,2 x Masala dosa @ 120.00,240.00,240.00,6.00,6.00,0.00,252.00,252.00,0.00,0.00,Paid\n`;
  assert.equal((await imp('bills', lost)).added, 1); assert.equal((await imp('bills', lost)).skipped, 1, 'never doubled');
  assert.equal((await ask(owner, { q: 'customer', phone: '9000022222' })).customer.spent, 25200);
  const o = await cmd(waiter, 'order.send', { type: 'take', lines: [{ item: 'i104', qty: 1 }] }), lo = (await live(cash)).orders[o.order];
  if (!(await live(cash)).shift) await cmd(cash, 'shift.open', { float: 0 });
  const nb = await cmd(cash, 'bill.pay', { order: o.order, payments: [{ m: 'cash', amt: E.price(E.unbilled(lo), set).total }] }); assert.equal(nb.bill.no.slice(-5), '09001');
  // the monthly report and its CSVs
  const ym = E.dayKey(Date.now()).slice(0, 7), rep = (await ask(owner, { q: 'month', ym })).month; assert.equal(rep.days.length >= 28, true); assert.ok(rep.total.bills > 0);
  assert.equal(rep.days.reduce((t, d) => t + d.total, 0), rep.total.total); assert.equal(rep.total.cash + rep.total.upi + rep.total.card, rep.total.total, 'payments add up to net sales');
  assert.match((await ask(owner, { q: 'export', what: 'month', ym })).text, /\r\nTotal,/); assert.equal((await ask(boss6v, { q: 'month', ym })).ok, false);
  // full backup: restore it after a change, and the change is gone
  const bk = await ask(owner, { q: 'export', what: 'backup' }); assert.match(bk.name, /backup-\d{4}-\d\d-\d\d\.json$/);
  assert.ok((await cmd(owner, 'item.save', { id: 'i104', name: 'Changed after backup', price: 1, cat: v.items.i104.cat })).ok);
  assert.match((await cmd(owner, 'data.restore', { text: '{"app":"other"}' })).error, /not a backup/);
  const dry = await cmd(owner, 'data.restore', { text: bk.text, dry: true }); assert.equal(dry.cafe, 'Kaaya Cafe and Restaurant'); assert.ok(dry.counts.bills > 0);
  assert.equal((await live(cash)).items.i104.name, 'Changed after backup', 'a check changes nothing');
  assert.ok((await cmd(owner, 'data.restore', { text: bk.text })).ok);
  assert.equal((await post(owner, '/api/ask', { q: 'report' })).ok, false, 'everyone signs in again');
  owner = await login('1111'); cash = await login('2222'); waiter = await login('3333'); waiter2 = await login('4444'); chef = await login('5555'); boss6v = await login('6666');
  assert.equal((await live(cash)).items.i104.name, 'Filter coffee'); assert.equal((await ask(owner, { q: 'customer', phone: '9000022222' })).customer.spent, 25200);
  assert.ok(fs.readdirSync(path.join(dir, 'backups')).some(f => f.includes('before-restore')), 'the replaced data was saved first');
});
test('weekly report: Monday to Sunday, compared with the week before', () => {
  const D = require('../frontend/js/import-export.js'), sp = D.weekSpan('2026-12-31');
  assert.equal(sp.key, '2026-12-28'); assert.equal(sp.title, '28 Dec 2026 – 3 Jan 2027'); assert.equal(D.weekSpan('2027-01-03').key, '2026-12-28', 'Sunday ends the week');
  const S = { cats: {}, meta: {} }, bill = (day, total, m = 'cash', more = {}) => ({ at: +new Date(day + 'T13:00'), total, sub: total, disc: 0, taxable: total, cgst: 0, sgst: 0, round: 0, guests: 2, type: 'dine', payments: [{ m, amt: total }], rows: [{ name: 'Tea', cat: 'x', qty: 2, price: total / 2 }], ...more });
  const r = D.weekly([bill('2026-12-28', 10000), bill('2027-01-03', 30000, 'upi'), bill('2027-01-04', 99900), bill('2026-12-30', 5000, 'cash', { cancelled: true })], S, '2026-12-28', { total: 20000, bills: 1 });
  assert.equal(r.days.length, 7); assert.equal(r.total.bills, 2, 'the next Monday is not in this week'); assert.equal(r.total.total, 40000);
  assert.equal(r.total.upi, 30000); assert.equal(r.total.cancelled, 1); assert.equal(r.best, '2027-01-03'); assert.equal(r.prev.total, 20000);
});
test('the weekly report email: only the owner sets it up, the password never reaches a screen, and the PDF arrives', async () => {
  const net = require('node:net'), Weekly = require('../backend/weekly.js'); owner = await login('1111'); cash = await login('2222');
  const got = []; const smtp = net.createServer(c => {
    let buf = '', data = false, msg = '', step = ''; const say = l => c.write(l + '\r\n'); say('220 test');
    c.on('data', d => { buf += d.toString(); let i; while ((i = buf.indexOf('\r\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2);
      if (data) { if (l === '.') { data = false; got.push(msg); msg = ''; say('250 queued'); } else msg += l + '\r\n'; continue; }
      if (step === 'user') { step = 'pass'; got.user = Buffer.from(l, 'base64').toString(); say('334 UGFzc3dvcmQ6'); continue; }
      if (step === 'pass') { step = ''; say(Buffer.from(l, 'base64').toString() === 'abcdefghijklmnop' ? '235 ok' : '535 bad'); continue; }
      if (/^EHLO/.test(l)) { say('250-test'); say('250 AUTH LOGIN'); } else if (l === 'AUTH LOGIN') { step = 'user'; say('334 VXNlcm5hbWU6'); } else if (l === 'DATA') { data = true; say('354 go'); } else if (l === 'QUIT') { say('221 bye'); c.end(); } else say('250 ok'); } });
  }); await new Promise(r => smtp.listen(0, '127.0.0.1', r)); const port = smtp.address().port;
  const wait = async f => { for (let i = 0; i < 300; i++) { const v = await f(); if (v) return v; await new Promise(r => setTimeout(r, 100)); } throw new Error('timed out'); };
  const set = (c, a) => cmd(c, 'mail.set', a), cfg = { to: 'Owner@Example.com, partner@example.com', user: 'cafe@example.com', pass: 'abcd efgh ijkl mnop', host: '127.0.0.1', port };
  assert.match((await set(cash, cfg)).error, /cannot do that/); assert.equal((await live(cash)).mail, undefined, 'only the owner sees it');
  assert.match((await set(owner, { ...cfg, to: 'nobody' })).error, /not an email address/); assert.match((await set(owner, { ...cfg, pass: '' })).error, /app password/);
  assert.match((await cmd(owner, 'mail.send', {})).error, /Set up the weekly email first/);
  assert.ok((await set(owner, cfg)).ok); const v = (await live(owner)).mail;
  assert.deepEqual(v.to, ['owner@example.com', 'partner@example.com']); assert.equal(v.on, true); assert.equal(v.pass, true); assert.ok(v.next > Date.now(), 'the first report goes next Monday');
  assert.ok(!JSON.stringify(await live(owner)).includes('abcdefgh'), 'the password never reaches a screen');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'mail.json'), 'utf8')).pass, 'abcdefghijklmnop', 'kept on the counter computer only, spaces taken out');
  assert.ok((await cmd(owner, 'mail.send', {})).ok);
  const sent = await wait(async () => { const m = (await live(owner)).mail; return m.last && !m.busy && m; }); assert.equal(sent.error, '');
  assert.equal(got.length, 1); assert.equal(got.user, 'cafe@example.com'); const m = got[0];
  assert.match(m, /^To: owner@example\.com, partner@example\.com$/m); assert.match(m, /^Subject: =\?UTF-8\?B\?/m);
  const subject = Buffer.from(/^Subject: =\?UTF-8\?B\?(.*)\?=$/m.exec(m)[1], 'base64').toString(); assert.match(subject, /^Kaaya Cafe and Restaurant: weekly sales, \d+ \w{3}/);
  const part = type => { const i = m.indexOf('Content-Type: ' + type); return Buffer.from(m.slice(m.indexOf('\r\n\r\n', i) + 4, m.indexOf('\r\n--', i)).replace(/\s+/g, ''), 'base64'); };
  assert.match(part('text/plain').toString(), /weekly sales report/); assert.match(part('text/html').toString(), /Weekly sales report/);
  if (Weekly.browser()) { assert.equal(part('application/pdf').slice(0, 5).toString(), '%PDF-', 'the PDF is attached'); assert.ok(fs.readdirSync(path.join(dir, 'reports')).some(n => /-weekly-\d{4}-\d\d-\d\d\.pdf$/.test(n)), 'and kept on this computer'); }
  assert.ok((await post(owner, '/api/ask', { q: 'audit' })).audit.some(r => /Weekly report for .* emailed to owner@example\.com/.test(r.what)), 'the history records it');
  // a wrong password is reported to the owner
  assert.ok((await set(owner, { ...cfg, pass: 'wrongpass99' })).ok); assert.ok((await cmd(owner, 'mail.send', {})).ok);
  const bad = await wait(async () => { const x = (await live(owner)).mail; return x.error && !x.busy && x; }); assert.match(bad.error, /did not accept/);
  assert.ok((await set(owner, { off: true })).ok); assert.equal((await live(owner)).mail.on, false); smtp.close();
});
test('the daily backup copy: the owner picks a Google Drive folder, every day has one file, and any file restores', async () => {
  owner = await login('1111'); cash = await login('2222');
  const zlib = require('node:zlib'), wait = async f => { for (let i = 0; i < 100; i++) { const v = await f(); if (v) return v; await new Promise(r => setTimeout(r, 100)); } throw new Error('timed out'); };
  const c0 = (await live(owner)).copy; assert.equal(c0.dir, ''); assert.ok(Array.isArray(c0.spots)); assert.equal((await live(cash)).copy, undefined, 'only the owner sees it');
  const drive = path.join(dir, '..', path.basename(dir) + '-drive'), into = path.join(drive, 'Kaaya POS backups'); fs.mkdirSync(drive, { recursive: true });
  assert.match((await cmd(cash, 'copy.set', { dir: into })).error, /cannot do that/);
  assert.match((await cmd(owner, 'copy.set', { dir: 'My Drive\\x' })).error, /full folder path/);
  assert.match((await cmd(owner, 'copy.set', { dir: path.join(dir, 'x') })).error, /outside the POS data folder/);
  assert.match((await cmd(owner, 'copy.set', { dir: path.join(drive, 'nope', 'x') })).error, /cannot be found/);
  // older files: 40 recent days, three old months, and files that are not this POS's
  const day = n => E.dayKey(Date.now() - n * 864e5), old = ['2021-01-01', '2021-01-15', '2021-01-28', '2021-02-03', '2021-02-27'];
  fs.mkdirSync(into); for (let n = 1; n <= 40; n++) fs.writeFileSync(path.join(into, `kaaya-backup-${day(n)}.json.gz`), 'x');
  for (const d of old) fs.writeFileSync(path.join(into, `kaaya-backup-${d}.json.gz`), 'x'); fs.writeFileSync(path.join(into, 'notes.txt'), 'mine'); fs.writeFileSync(path.join(into, 'kaaya-backup-2021-01-01.json'), 'mine');
  assert.ok((await cmd(owner, 'copy.set', { dir: into })).ok);
  const c1 = await wait(async () => { const c = (await live(owner)).copy; return c.last && !c.busy && c; });
  assert.equal(c1.error, ''); assert.equal(c1.dir, path.resolve(into)); assert.match(c1.last.file, new RegExp(`-backup-${E.dayKey(Date.now())}\\.json\\.gz$`));
  const files = fs.readdirSync(into), dated = files.filter(f => /-backup-\d{4}-\d\d-\d\d\.json\.gz$/.test(f));
  for (let n = 0; n < 29; n++) assert.ok(dated.some(f => f.includes(day(n))), `day ${n} is kept`);
  assert.ok(!dated.some(f => f.includes(day(39))) || day(39).slice(0, 7) !== day(29).slice(0, 7), 'older days go, unless they are the last of their month');
  assert.ok(files.includes('kaaya-backup-2021-01-28.json.gz') && files.includes('kaaya-backup-2021-02-27.json.gz'), 'the last file of each month stays');
  assert.ok(!files.includes('kaaya-backup-2021-01-01.json.gz') && !files.includes('kaaya-backup-2021-02-03.json.gz'));
  assert.ok(files.includes('notes.txt') && files.includes('kaaya-backup-2021-01-01.json'), 'other files are never touched');
  assert.ok(!files.some(f => f.endsWith('.new') || f === '.pos-check'));
  assert.ok(fs.readdirSync(path.join(dir, 'backups')).includes(c1.last.file), 'the same copy is kept on this computer');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'backup-copy.json'), 'utf8')).dir, path.resolve(into), 'the folder is remembered');
  // the file is a full backup: change something, restore the copy, and it is as it was
  const gz = fs.readFileSync(path.join(into, c1.last.file)), text = zlib.gunzipSync(gz).toString(); assert.match(text, /^\{"app":"cafe-pos","type":"backup"/);
  const was = (await live(cash)).items.i104.name; assert.ok((await cmd(owner, 'item.save', { id: 'i104', name: 'Changed after the copy', price: 1, cat: (await live(cash)).items.i104.cat })).ok);
  assert.match((await cmd(owner, 'data.restore', { gz: Buffer.from('not gzip').toString('base64'), dry: true })).error, /damaged/);
  assert.match((await cmd(cash, 'data.restore', { gz: gz.toString('base64'), dry: true })).error, /cannot do that/);
  const dry = await cmd(owner, 'data.restore', { gz: gz.toString('base64'), dry: true }); assert.equal(dry.cafe, 'Kaaya Cafe and Restaurant'); assert.ok(dry.counts.bills > 0);
  assert.ok((await cmd(owner, 'data.restore', { gz: gz.toString('base64') })).ok);
  owner = await login('1111'); cash = await login('2222'); waiter = await login('3333'); waiter2 = await login('4444'); chef = await login('5555');
  assert.equal((await live(cash)).items.i104.name, was);
  assert.equal((await live(owner)).copy.dir, path.resolve(into), 'a restore keeps the folder setting');
  // a missing folder (Drive signed out) is reported to the owner, and stopping keeps copies on this computer only
  fs.rmSync(drive, { recursive: true, force: true }); assert.ok((await cmd(owner, 'copy.now', {})).ok);
  const bad = await wait(async () => { const c = (await live(owner)).copy; return c.error && !c.busy && c; }); assert.match(bad.error, /cannot be found/);
  assert.ok((await cmd(owner, 'copy.set', { dir: '' })).ok); const off = (await live(owner)).copy; assert.equal(off.dir, ''); assert.equal(off.error, '');
});
let boss6v;
test('the owner decides what each role may do, and every device follows at once', async () => {
  const mgr = await login('6666'), it = (await live(cash)).items.i105, save = c => cmd(c, 'item.save', { id: 'i105', name: it.name, price: it.price, cat: it.cat, veg: it.veg });
  assert.ok((await save(cash)).ok, 'by default the counter keeps the menu up to date');
  assert.match((await cmd(mgr, 'settings.save', { access: { menu: { cashier: false } } })).error, /cannot do that/, 'only the owner changes access');
  assert.ok((await cmd(owner, 'settings.save', { access: { menu: { cashier: false }, stock: { waiter: true } } })).ok);
  assert.match((await save(cash)).error, /cannot do that/); assert.ok((await save(mgr)).ok, 'managers keep it');
  const v = await live(cash), w = await live(waiter); assert.equal(v.me.can.includes('item.save'), false); assert.ok(w.me.can.includes('item.stock'));
  assert.ok((await cmd(waiter, 'item.stock', { item: 'i105', out: true })).ok); assert.ok((await cmd(waiter, 'item.stock', { item: 'i105', out: false })).ok);
  assert.ok((await post(owner, '/api/ask', { q: 'audit', find: 'not allowed' })).audit.length >= 1, 'the history says who changed access');
  assert.ok((await cmd(owner, 'settings.save', { access: { menu: { cashier: true }, stock: { waiter: false } } })).ok); assert.ok((await save(cash)).ok);
});

test('with the cash drawer off, bills open a shift by themselves, one a day', () => {
  const S = require('../frontend/js/demo-seed.js').base(); let now = new Date(2026, 5, 1, 12).getTime();
  const ctx = () => ({ now, actor: { id: 'x', role: 'cashier', name: 'Meera' }, touch() {}, drop() {}, log() {} });
  const pay = () => { const c = ctx(), { order } = E.run(S, 'order.send', { type: 'take', lines: [{ item: 'i104', qty: 1 }] }, c); return E.run(S, 'bill.pay', { order, payments: [{ m: 'cash', amt: E.price(S.orders[order].lines, S.meta.settings).total }] }, c); };
  assert.ok(!S.meta.settings.drawer, 'off by default');
  const a = pay(), b = pay(); assert.equal(a.bill.shift, b.bill.shift); assert.ok(!a.rolled);
  now += 864e5; const c = pay(); assert.notEqual(c.bill.shift, a.bill.shift); assert.ok(c.rolled, 'yesterday closed, so the server keeps a backup');
  const old = S.shifts[a.bill.shift]; assert.ok(old.closedAt && old.auto); assert.equal(old.bills, 2); assert.equal(old.diff, 0);
  E.run(S, 'settings.save', { drawer: true }, { ...ctx(), actor: { id: 'o', role: 'owner', name: 'Rohan' } }); assert.ok(!E.openShift(S), 'the automatic shift closes');
  assert.throws(pay, /Open the cash drawer first/, 'switched on, the counter opens it by hand again');
});

test('the login page lists the sample staff only while they keep the guide PINs', async () => {
  const get = async () => (await (await fetch(url + '/api/testers')).json()).testers;
  const before = await get(); assert.ok(before.length >= 5, 'readable without signing in'); assert.ok(before.every(t => /^\d{4}$/.test(t.pin) && t.name && t.role));
  for (const t of before) assert.ok(await login(t.pin), t.name + ' signs in with the listed PIN');
  const divya = before.find(t => t.pin === '6666'); assert.ok(divya);
  const v = await live(owner), id = Object.values(v.staff).find(x => x.name === divya.name).id;
  assert.ok((await cmd(owner, 'staff.save', { id, name: divya.name, role: divya.role, pin: '6666' })).ok);
  const after = await get(); assert.ok(!after.some(t => t.pin === '6666'), 'a saved PIN is no longer a sample, even the same number'); assert.equal(after.length, before.length - 1);
  assert.ok(!JSON.stringify(after).includes('hash'), 'no PIN hashes leave the server');
});

const viaWeb = (pin, who) => fetch(url + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': who }, body: JSON.stringify({ pin }) });
const realPin = async (pin, newPin) => { const v = await live(owner), t = (await (await fetch(url + '/api/testers')).json()).testers.find(x => x.pin === pin), s = Object.values(v.staff).find(x => x.name === t.name); assert.ok((await cmd(owner, 'staff.save', { id: s.id, name: s.name, role: s.role, pin: newPin })).ok); };

test('from the internet, the guide sample PINs do not open the POS and are not listed', async () => {
  const web = { headers: { 'CF-Connecting-IP': '203.0.113.50' } };
  assert.deepEqual((await (await fetch(url + '/api/testers', web)).json()).testers, [], 'the live login page lists nobody');
  assert.ok((await (await fetch(url + '/api/testers')).json()).testers.length > 0, 'in the shop the list is still there');
  const r = await viaWeb('3333', '203.0.113.50'); assert.equal(r.status, 400); assert.match((await r.json()).error, /sample PIN/);
  assert.ok(await login('3333'), 'the same PIN still works on the shop Wi-Fi');
  await realPin('3333', '7319'); assert.equal((await viaWeb('7319', '203.0.113.50')).status, 200, 'once changed, it works from anywhere');
  const k = (await viaWeb('7319', '203.0.113.50')).headers.get('set-cookie').split(';')[0];
  const ap = await fetch(url + '/api/cmd', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: k, 'CF-Connecting-IP': '203.0.113.50' }, body: JSON.stringify({ cmd: 'order.send', args: { type: 'take', lines: [{ item: 'i104', qty: 1 }], approve: '1111' }, cid: 'web-approve-1' }) });
  assert.equal(ap.status, 400, 'a sample owner PIN cannot approve from the internet either'); assert.match((await ap.json()).error, /sample PIN/);
});

test('behind a Cloudflare Tunnel, wrong PINs lock out that visitor only, not every device', async () => {
  const try1 = viaWeb; await realPin('2222', '8426');
  for (let i = 0; i < 5; i++) assert.equal((await try1('9090', '203.0.113.7')).status >= 400, true);
  const locked = await try1('8426', '203.0.113.7'); assert.match((await locked.json()).error || '', /Too many wrong PINs/, 'the guessing visitor waits');
  assert.equal((await try1('8426', '198.51.100.20')).status, 200, 'another visitor still signs in');
  assert.ok(await login('8426'), 'staff on the shop Wi-Fi are not locked out either');
});

test('through the pages.dev address, visitors are told apart only with the secret key', async () => {
  await realPin('4444', '5937');
  const go = (pin, who, key) => fetch(url + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '2a06:98c0:3600::103', 'X-Kaaya-Visitor': who, 'X-Kaaya-Key': key }, body: JSON.stringify({ pin }) });
  for (let i = 0; i < 5; i++) assert.equal((await go('9191', '203.0.113.80', WEB_KEY)).status, 400);
  assert.match((await (await go('5937', '203.0.113.80', WEB_KEY)).json()).error, /Too many wrong PINs/, 'the guesser waits');
  assert.equal((await go('5937', '203.0.113.81', WEB_KEY)).status, 200, 'another visitor of the same page still signs in');
  for (let i = 0; i < 5; i++) await go('9191', '203.0.113.90', 'wrong-key');
  assert.match((await (await go('5937', '203.0.113.91', 'wrong-key')).json()).error, /Too many wrong PINs/, 'without the key the claimed visitor is ignored: it counts as the shared Cloudflare address');
  const r = await go('1111', '203.0.113.82', WEB_KEY); assert.match((await r.json()).error || '', /sample PIN/, 'still internet: sample PINs stay refused');
});

test('screens on a link that holds streams back can ask for the same data, signed in only', async () => {
  assert.equal((await fetch(url + '/api/state')).status, 401, 'nobody reads it without a PIN');
  const k = await login('5555'), r = await fetch(url + '/api/state', { headers: { Cookie: k } }); assert.equal(r.status, 200);
  const asked = await r.json(), streamed = await live(k);
  assert.deepEqual(Object.keys(asked).sort(), Object.keys(streamed).sort(), 'the same screen data as the live stream');
  assert.equal(asked.me.role, 'kitchen'); assert.deepEqual(asked.items, {}, 'the kitchen still sees no prices');
  const v = await live(owner), chef = Object.values(v.staff).find(s => s.role === 'kitchen');
  assert.equal(chef.on, true, 'a screen that asks counts as online');
});
