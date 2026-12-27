// The cloud test version (cloud-test/) runs on Cloudflare's UTC clock; cloud-test/ist.js makes dates behave as in India.
// This checks it against the time zone database for thousands of moments, whatever time zone this computer is in.
'use strict';
const test = require('node:test'), assert = require('node:assert');
const path = require('node:path'), { pathToFileURL } = require('node:url');

test('cloud test version: dates follow India time, like the counter computer', async () => {
  const Real = Date;
  await import(pathToFileURL(path.join(__dirname, '..', 'cloud-test', 'ist.js')).href);
  const D = globalThis.Date;
  try {
    assert.notStrictEqual(D, Real, 'ist.js replaces Date');
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short', hourCycle: 'h23' });
    const DAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    let r = 99991; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 5000; i++) {
      const t = Real.UTC(2023, 0, 1) + Math.floor(rnd() * 6 * 365 * 864e5), d = new D(t);
      const p = Object.fromEntries(parts.formatToParts(new Real(t)).map(x => [x.type, x.value]));
      assert.deepStrictEqual([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getDay()],
        [+p.year, +p.month, +p.day, +p.hour, +p.minute, +p.second, DAYS[p.weekday]], new Real(t).toISOString());
      const m = new D(t); m.setHours(0, 0, 0, 0);          // midnight in India
      assert.strictEqual(new D(+m).getHours(), 0); assert.strictEqual(new D(+m).getDate(), d.getDate()); assert.ok(+m <= t && t - m < 864e5);
    }
    assert.strictEqual(new D(2025, 2, 31).getTime(), Real.UTC(2025, 2, 30, 18, 30), 'a date built from parts is India midnight');
    assert.strictEqual(new D('2025-03-31T00:00').getTime(), Real.UTC(2025, 2, 30, 18, 30), 'a date string without a zone is India time');
    assert.strictEqual(new D('2025-03-31T00:00:00Z').getTime(), Real.UTC(2025, 2, 31), 'a date string with a zone is unchanged');
    assert.strictEqual(new D(2025, 3, 0).getDate(), 31, 'last day of March');
    const n = new D(Real.UTC(2025, 2, 31, 20)); n.setDate(n.getDate() + 1); assert.strictEqual(n.getDate(), 2, 'adding a day after 1:30 am India time');
    assert.strictEqual(new D(0).getTimezoneOffset(), -330);
    assert.match(new D(Real.UTC(2025, 0, 1, 20)).toLocaleDateString('en-IN'), /^2\/1\/2025$/, 'dates print in India time');
    assert.ok(Math.abs(D.now() - Real.now()) < 50 && new D() instanceof Real);
  } finally { globalThis.Date = Real; }
});
