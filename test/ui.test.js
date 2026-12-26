'use strict';
// Exercise the real screen templates and async reads without requiring a browser package.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Engine = require('../frontend/js/engine.js');
const Seed = require('../frontend/js/demo-seed.js');
const Data = require('../frontend/js/import-export.js');
const source = name => fs.readFileSync(path.join(__dirname, '../frontend/js', name), 'utf8');

function app() {
  const root = { classList: { add() {}, remove() {} } }, notices = [];
  const context = vm.createContext({
    Engine, Data, console, Date, setTimeout, clearTimeout, setInterval() {},
    localStorage: { getItem() { return null; }, setItem() {} },
    document: { querySelector: q => q === '#app' ? root : null, addEventListener() {}, documentElement: { style: {} }, activeElement: null },
    navigator: {}, window: {},
    Host: { demo: true, photos: i => `/photo/${i.id}`, start() {}, ask: async () => ({}) },
    notices
  });
  vm.runInContext(source('dom.js'), context);
  vm.runInContext('paint = (el, html) => { el.html = flat(html); }; toast = message => notices.push(message);', context);
  vm.runInContext(source('menu-view.js'), context);
  const code = source('app.js');
  vm.runInContext(code.slice(0, code.lastIndexOf('}')) + `
    globalThis.ui = { U, ACT, load, loadReport, loadLog, draw, onState, tap,
      view: s => { V = s; }, render: f => flat(f()), Dash, Floor, PAGES, SCREENS, Modal };
  }`, context);
  const state = Seed.base();
  Seed.team.forEach(([name, role], i) => { state.staff['s' + i] = { id: 's' + i, name, role }; });
  const owner = Object.values(state.staff).find(s => s.role === 'owner');
  context.ui.view(Engine.view(state, owner));
  return { ...context.ui, context, root, state, owner, notices };
}

test('dashboard separates pending items from accepted cooking items, including prepaid food', () => {
  const a = app(), stamp = Date.now();
  a.state.orders.test = { id: 'test', type: 'dine', table: 'T1', guests: 2, at: stamp, lines: [
    { st: 'new', qty: 3, acc: 0, at: stamp, price: 10000 },
    { st: 'new', qty: 2, acc: stamp, at: stamp, price: 10000, billed: 'paid-bill' },
    { st: 'ready', qty: 1, at: stamp, price: 10000 },
    { st: 'void', qty: 8, at: stamp, price: 10000 }
  ] };
  a.view(Engine.view(a.state, a.owner));
  const html = a.render(a.Dash);
  assert.match(html, /service-stat sent [\s\S]*?<b class="num">3<\/b>/);
  assert.match(html, /service-stat cook [\s\S]*?<b class="num">2<\/b>/);
  assert.match(html, /service-stat ready [\s\S]*?<b class="num">1<\/b>/);
  assert.match(html, /Open tables/);
  assert.match(html, /guests on unpaid tables/);
  assert.match(html, /Loading bills/);
  a.U.data.bills = [];
  assert.match(a.render(a.Dash), /No bills yet today/);
});

test('optional add-ons can be chosen on the first tap and charged correctly', () => {
  const a = app(), fries = a.state.items.i302;
  a.U.key = 'n:take';
  a.tap(fries, 2);
  assert.equal(a.U.modal.t, 'item');
  assert.equal(a.U.modal.opts.length, 0);
  a.ACT.opt('0', '1'); // Cheese +50
  a.ACT.addit();
  const [draft] = a.U.drafts['n:take'];
  const result = Engine.run(a.state, 'order.send', { type: 'take', lines: [draft] }, {
    now: Date.now(), actor: a.owner, touch() {}, drop() {}, log() {}
  });
  const line = a.state.orders[result.order].lines[0];
  assert.equal(line.qty, 2);
  assert.equal(line.price, fries.price + 5000);
  assert.deepEqual(line.opts, ['Cheese']);
});

test('rapid report and history filter changes keep the newest response', async () => {
  const a = app(), queue = [];
  a.context.Host.ask = () => new Promise(resolve => queue.push(resolve));
  const old = a.loadReport({ from: 1 }, 'report');
  const latest = a.loadReport({ from: 2 }, 'report');
  queue[1]({ report: { total: 200 } }); await latest;
  queue[0]({ report: { total: 100 } }); await old;
  assert.equal(a.U.data.report.total, 200);
  const oldHistory = a.load('hist', { from: 1 }, 'bills');
  const newHistory = a.load('hist', { from: 2 }, 'bills');
  queue[3]({ bills: ['new'] }); await newHistory;
  queue[2]({ bills: ['old'] }); await oldHistory;
  assert.deepEqual(a.U.data.hist, ['new']);
});

test('responses from a signed-out session cannot repopulate its cached data', async () => {
  const a = app(); let resolve;
  a.context.Host.ask = () => new Promise(done => { resolve = done; });
  const pending = a.load('custs', { q: 'customers' }, 'customers');
  a.onState(null);
  resolve({ customers: [{ name: 'Previous session' }] });
  await pending;
  assert.equal(a.U.data.custs, undefined);
});

test('an empty menu does not crash the staff screen', () => {
  const a = app();
  a.state.cats = {}; a.state.items = {};
  a.view(Engine.view(a.state, a.owner));
  a.U.screen = 'floor';
  assert.doesNotThrow(a.draw);
  a.U.key = 'n:take'; a.U.screen = 'order';
  assert.doesNotThrow(a.draw);
  assert.equal(a.U.cat, null);
});

test('management pages and operational screens render with populated demo data', () => {
  const a = app();
  Seed.busy(a.state, Engine, Date.now(), (now, actor) => ({ now, actor, touch() {}, drop() {}, log() {} }));
  a.view(Engine.view(a.state, a.owner));
  const bills = Object.values(a.state.bills), report = Engine.report(bills, a.state.orders);
  Object.assign(a.U.data, { bills, hist: bills, todayRep: report, report, prev: report, shifts: [], custs: [], audit: [] });
  for (const [name, page] of Object.entries(a.PAGES)) {
    a.U.tab = name;
    const html = a.render(page);
    assert.ok(html.length > 0, name);
    assert.doesNotMatch(html, /d="undefined"|NaN|Infinity/, name);
  }
  for (const name of ['floor', 'kitchen', 'bills', 'board', 'drawer']) {
    assert.doesNotThrow(() => a.render(a.SCREENS[name]), name);
  }
  a.U.screen = 'order'; a.U.key = 't:T1';
  assert.doesNotThrow(a.draw);
  const order = Object.values(a.state.orders).find(o => Engine.unbilled(o).length);
  a.ACT.pay(order.id);
  assert.doesNotThrow(a.draw);
  a.U.screen = 'done'; a.U.done = { bill: bills[0] };
  assert.doesNotThrow(a.draw);
});

test('table cards preserve written statuses, elapsed time, and escaped guest names', () => {
  const a = app(), at = Date.now() - 20 * 60000;
  a.state.orders.take = { id: 'take', type: 'take', token: 7, name: '<img onerror=bad>', at, lines: [
    { id: 'line', st: 'new', qty: 1, acc: at, at, price: 10000, kot: 1 }
  ] };
  a.view(Engine.view(a.state, a.owner));
  const html = a.render(a.Floor);
  assert.match(html, /Cooking/);
  assert.match(html, /late-label">Late/);
  assert.match(html, /20 min/);
  assert.doesNotMatch(html, /<img onerror/);
  assert.match(html, /&#60;img onerror=bad&#62;/);
});
