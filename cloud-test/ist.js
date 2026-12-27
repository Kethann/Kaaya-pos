/* Cloudflare runs on UTC. The shop runs on India time (UTC+5:30, no daylight saving), and the POS rules use the local
   clock for "today", bill numbers, the financial year and monthly reports. This makes Date behave as on a computer in
   India, so the cloud test version counts days exactly like the counter computer. Import it before anything else. */
const Real = Date, OFF = 330 * 60000, TZ = 'Asia/Kolkata';
const shifted = t => new Real(t + OFF);                    // its UTC fields are India's local fields
const LOCAL_STRING = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;   // no zone: JavaScript reads it as local time

class IstDate extends Real {
  constructor(...a) {
    if (a.length === 0) super();
    else if (a.length === 1) super(typeof a[0] === 'string' && LOCAL_STRING.test(a[0]) ? Real.parse(a[0] + 'Z') - OFF : a[0] instanceof Real ? a[0].getTime() : a[0]);
    else { const [y, m, d = 1, h = 0, mi = 0, s = 0, ms = 0] = a; super(Real.UTC(y, m, d, h, mi, s, ms) - OFF); }
  }
  getTimezoneOffset() { return -330; }
  getFullYear() { return shifted(this.getTime()).getUTCFullYear(); }
  getMonth() { return shifted(this.getTime()).getUTCMonth(); }
  getDate() { return shifted(this.getTime()).getUTCDate(); }
  getDay() { return shifted(this.getTime()).getUTCDay(); }
  getHours() { return shifted(this.getTime()).getUTCHours(); }
  getMinutes() { return shifted(this.getTime()).getUTCMinutes(); }
  getSeconds() { return shifted(this.getTime()).getUTCSeconds(); }
  getMilliseconds() { return shifted(this.getTime()).getUTCMilliseconds(); }
  toLocaleString(l, o) { return super.toLocaleString(l, { timeZone: TZ, ...o }); }
  toLocaleDateString(l, o) { return super.toLocaleDateString(l, { timeZone: TZ, ...o }); }
  toLocaleTimeString(l, o) { return super.toLocaleTimeString(l, { timeZone: TZ, ...o }); }
}
// Setters: change India's local fields, then store the matching moment
for (const [name, utc] of [['setFullYear', 'setUTCFullYear'], ['setMonth', 'setUTCMonth'], ['setDate', 'setUTCDate'], ['setHours', 'setUTCHours'], ['setMinutes', 'setUTCMinutes'], ['setSeconds', 'setUTCSeconds'], ['setMilliseconds', 'setUTCMilliseconds']]) {
  Object.defineProperty(IstDate.prototype, name, { configurable: true, writable: true, value(...a) { const d = shifted(this.getTime()); d[utc](...a); return this.setTime(d.getTime() - OFF); } });
}
IstDate.now = Real.now; IstDate.UTC = Real.UTC;
IstDate.parse = s => typeof s === 'string' && LOCAL_STRING.test(s) ? Real.parse(s + 'Z') - OFF : Real.parse(s);
globalThis.Date = IstDate;
export default IstDate;
