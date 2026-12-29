/* Kaaya POS, cloud test version: the same POS as backend/server.js, running on Cloudflare instead of the counter computer,
   so the team and clients can try it from anywhere while the laptop is off. It holds sample data only: the shop's real
   data stays on the counter computer. The website (kaaya-pos.pages.dev) reaches it through a service binding; it has no
   public address of its own (workers_dev = false in wrangler.toml).
   Left out on purpose, because they belong to the real shop computer: daily backup files and sending the menu to a website. Read docs/ONLINE.md. */
import './ist.js';                                         // first: Date runs on India time, like the counter computer
import crypto from 'node:crypto';
import { DurableObject } from 'cloudflare:workers';
import E from '../frontend/js/engine.js';
import Data from '../frontend/js/import-export.js';
import Seed from '../frontend/js/demo-seed.js';

const KINDS = ['meta', 'cats', 'items', 'tables', 'staff', 'orders', 'customers', 'shifts', 'photos', 'bills'];
const DAY = 864e5;
const SAFE = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" };
const json = (code, obj, extra) => new Response(JSON.stringify(obj), { status: code, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SAFE, ...extra } });
const COOKIE = 'HttpOnly; Secure; SameSite=Strict; Path=/';

// PINs: a salted SHA-256. A 4-digit PIN is guarded by the lockout after wrong tries, not by a slow hash, and a slow hash
// would use up the free plan's processing time.
// Marked c1: so a backup from the counter computer (whose PINs use another method) is never taken for one made here.
const MINE = /^c1:[0-9a-f]{32}:[0-9a-f]{64}$/;
const hash = pin => { const salt = crypto.randomBytes(16).toString('hex'); return 'c1:' + salt + ':' + crypto.createHash('sha256').update(salt + ':' + pin).digest('hex'); };
const match = (pin, h) => { if (!MINE.test(String(h))) return false; const [, s, k] = h.split(':'); return crypto.timingSafeEqual(Buffer.from(crypto.createHash('sha256').update(s + ':' + pin).digest('hex')), Buffer.from(k)); };
const sha = t => crypto.createHash('sha256').update(String(t)).digest();
const IPISH = /^[0-9a-fA-F.:]{3,45}$/;
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return +d; };
const canSell = w => ['cashier', 'manager', 'owner'].includes(w.role), owner = w => w.role === 'owner';

export class PosRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql; this.env = env;
    this.tries = new Map(); this.screens = new Set(); this.polled = new Map(); this.custVer = 1; this.pending = false;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`CREATE TABLE IF NOT EXISTS docs(kind TEXT, id TEXT, at INTEGER, json TEXT NOT NULL, PRIMARY KEY(kind,id));
        CREATE INDEX IF NOT EXISTS docs_at ON docs(kind, at);
        CREATE TABLE IF NOT EXISTS audit(n INTEGER PRIMARY KEY, at INTEGER, who TEXT, what TEXT, kind TEXT);
        CREATE TABLE IF NOT EXISTS done(cid TEXT PRIMARY KEY, at INTEGER, json TEXT);
        CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, staff TEXT, at INTEGER);`);
      this.sql.exec('DELETE FROM done WHERE at<?', Date.now() - 2 * DAY);
      this.sql.exec('DELETE FROM sessions WHERE at<?', Date.now() - DAY);
      if (this.one('SELECT count(*) AS n FROM docs').n) this.load(); else { this.firstRun(); this.load(); }
    });
  }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  one(q, ...a) { return this.all(q, ...a)[0]; }
  tx(f) { return this.ctx.storage.transactionSync(f); }
  put(kind, id, doc) { this.sql.exec('INSERT INTO docs(kind,id,at,json) VALUES(?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET at=excluded.at,json=excluded.json', kind, id, doc.at || 0, JSON.stringify(doc)); }
  audit(at, who, what, kind) { this.sql.exec('INSERT INTO audit(at,who,what,kind) VALUES(?,?,?,?)', at, who, what, kind == null ? null : kind); }

  load() {
    const S = this.S = Object.fromEntries(KINDS.map(k => [k, {}]));
    const recent = Date.now() - 3 * DAY;
    for (const r of this.all("SELECT kind,id,json FROM docs WHERE kind NOT IN ('bills','shifts')")) S[r.kind][r.id] = JSON.parse(r.json);
    for (const r of this.all("SELECT id,json FROM docs WHERE kind='shifts' ORDER BY at DESC LIMIT 60")) S.shifts[r.id] = JSON.parse(r.json);
    const sh = E.openShift(S);                             // keep every bill of the open drawer, however long it stays open
    for (const r of this.all("SELECT id,json FROM docs WHERE kind='bills' AND at>=?", Math.min(recent, sh ? sh.at : recent))) S.bills[r.id] = JSON.parse(r.json);
  }
  // A new test shop: the sample menu, tables and team, with a week of sample sales so the reports have something to show
  firstRun() {
    const S = Seed.base();
    Seed.team.forEach(([name, role, pin], i) => { S.staff['s' + i] = { id: 's' + i, name, role, hash: hash(pin), sample: true }; });
    const log = [];
    Seed.busy(S, E, Date.now(), (now, actor, cmd) => ({ now, actor, touch() {}, drop() {}, log: w => log.push([now, actor.name, w, E.KIND(cmd)]) }));
    this.tx(() => { for (const k of KINDS) for (const id in S[k]) this.put(k, id, S[k][id]); log.forEach(l => this.audit(...l)); });
  }

  testers() { return Seed.team.map(([, , pin], i) => ({ s: this.S.staff['s' + i], pin })).filter(t => t.s && t.s.sample === true && !t.s.off).map(t => ({ name: t.s.name, role: t.s.role, pin: t.pin })); }
  whoHas(pin, ip) {
    const t = this.tries.get(ip) || { n: 0, until: 0 };
    if (t.until > Date.now()) throw new E.Refused(`Too many wrong PINs. Wait ${Math.ceil((t.until - Date.now()) / 1000)} seconds.`);
    const s = /^\d{4,6}$/.test(String(pin)) ? Object.values(this.S.staff).find(x => !x.off && match(String(pin), x.hash)) : null;
    if (s) { this.tries.delete(ip); return s; }
    t.n++; if (t.n % 5 === 0) t.until = Date.now() + Math.min(600, 30 * 2 ** (t.n / 5 - 1)) * 1000; this.tries.set(ip, t);
    throw new E.Refused('Wrong PIN. Try again.');
  }

  /* ---------- what each screen is told ---------- */
  snapshot(who) {
    const w = who.role === 'owner' ? { url: '', key: '', ...this.S.meta.web, ok: 0, error: '' } : who.role === 'manager' ? { url: this.S.meta.web && this.S.meta.web.url ? 'on' : '', ok: 0, error: '' } : null;
    const on = new Set([...[...this.screens].map(c => c.staff), ...[...this.polled].filter(([, t]) => Date.now() - t < 10000).map(([id]) => id)]);
    return E.view(this.S, who, { web: w, on, custVer: this.custVer });
  }
  write(c, text) { c.w.write(c.enc.encode(text)).catch(() => this.drop(c)); }
  drop(c) { if (!this.screens.delete(c)) return; try { c.w.close().catch(() => {}); } catch { /* already closed */ } this.tell(); }
  tell() {
    if (this.pending) return; this.pending = true;
    queueMicrotask(() => { this.pending = false; for (const c of this.screens) { const who = this.S.staff[c.staff]; if (!who || who.off) { this.drop(c); continue; } this.write(c, `data: ${JSON.stringify(this.snapshot(who))}\n\n`); } });
  }
  live(who) {
    const { readable, writable } = new TransformStream(), c = { w: writable.getWriter(), enc: new TextEncoder(), staff: who.id };
    this.screens.add(c); this.write(c, `retry: 1500\ndata: ${JSON.stringify(this.snapshot(who))}\n\n`); this.tell();
    if (!this.ping) this.ping = setInterval(() => { if (!this.screens.size) { clearInterval(this.ping); this.ping = null; return; } for (const s of this.screens) this.write(s, 'event: ping\ndata: 1\n\n'); }, 15000);
    return new Response(readable, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', ...SAFE } });
  }

  /* ---------- commands ---------- */
  command(who, body, ip) {
    const S = this.S, cid = String(body.cid || ''); if (!/^[\w-]{8,64}$/.test(cid)) throw new E.Refused('Missing request id.');
    const key = who.id + ':' + cid, before = this.one('SELECT json FROM done WHERE cid=?', key); if (before) return JSON.parse(before.json);
    if (body.cmd === 'data.restore') return this.restore(who, body.args || {});
    const args = Object.assign({}, body.args), dirty = new Map(), logs = [];
    const approver = args.approve ? this.whoHas(args.approve, ip) : null; delete args.approve;
    if (approver && !E.isBoss(approver)) throw new E.Refused('That PIN is not a manager or owner.');
    if (body.cmd === 'staff.save') {
      delete args.hash;
      if (args.pin) {
        if (!E.CAN[who.role].includes('staff.save')) throw new E.Refused('Your login cannot do that.');
        if (!/^\d{4}$/.test(args.pin)) throw new E.Refused('The PIN must be 4 digits.');
        if (Object.values(S.staff).some(s => !s.off && s.id !== args.id && match(args.pin, s.hash))) throw new E.Refused('Choose a different PIN.');
        args.hash = hash(args.pin); delete args.pin;
      }
    }
    if (body.cmd === 'web.save') args.key = crypto.randomBytes(24).toString('hex');
    const now = Date.now(), ctx = { now, actor: who, approver, billNos: body.cmd === 'data.import' && args.kind === 'bills' ? new Set(this.all("SELECT json_extract(json,'$.no') AS no FROM docs WHERE kind='bills'").map(r => r.no)) : null, touch: (k, id) => dirty.set(k + '\n' + id, 1), drop: (k, id) => dirty.set(k + '\n' + id, 0), log: w => logs.push(w) };
    try {
      const out = E.run(S, body.cmd, args, ctx) || {};
      this.tx(() => {
        for (const [k, keep] of dirty) { const [kind, id] = k.split('\n'); if (keep && S[kind][id]) this.put(kind, id, S[kind][id]); else this.sql.exec('DELETE FROM docs WHERE kind=? AND id=?', kind, id); }
        logs.forEach(w => this.audit(now, who.name, w, E.KIND(body.cmd))); this.sql.exec('INSERT INTO done VALUES(?,?,?)', key, now, JSON.stringify(out));
        if (body.cmd === 'staff.save' && (args.hash || args.off) && args.id) this.sql.exec('DELETE FROM sessions WHERE staff=? AND staff<>?', args.id, who.id);
      });
      if ([...dirty.keys()].some(k => k.startsWith('customers\n'))) this.custVer++;
      this.tell(); return out;
    } catch (e) { this.load(); throw e; }                  // memory always matches storage
  }
  // Replace everything with a backup file; everyone signs in again
  restore(who, a) {
    if (who.role !== 'owner') throw new E.Refused('Your login cannot do that.');
    const b = Data.readBackup(a.text);
    for (const s of Object.values(b.data.staff)) {
      if (typeof s.hash === 'string' && MINE.test(s.hash)) continue;
      if (/^\d{4}$/.test(String(s.pin || ''))) { s.hash = hash(String(s.pin)); delete s.pin; }
      else if (s.off) s.hash = hash(crypto.randomInt(1e4).toString().padStart(4, '0'));
      else throw new E.Refused(`${s.name || 'Someone'} in this backup has a PIN from the counter computer, which the test version cannot read. Use a backup made in the test version.`);
    }
    const sum = { cafe: b.cafe, made: b.made, counts: b.counts };
    if (a.dry) return sum;
    this.tx(() => {
      this.sql.exec('DELETE FROM docs'); this.sql.exec('DELETE FROM audit'); this.sql.exec('DELETE FROM sessions'); this.sql.exec('DELETE FROM done');
      for (const k of Data.KINDS) for (const id in b.data[k]) this.put(k, id, b.data[k][id]);
      b.history.forEach(h => this.audit(...h)); this.audit(Date.now(), who.name, `Restored the backup of ${b.cafe} made on ${b.made ? new Date(b.made).toLocaleString('en-IN') : 'an unknown date'}`, 'setup');
    });
    this.load(); this.custVer++;
    for (const c of [...this.screens]) this.drop(c);
    return sum;
  }
  billsBetween(from, to) { return this.all("SELECT json FROM docs WHERE kind='bills' AND at>=? AND at<? ORDER BY at DESC", from, to).map(r => JSON.parse(r.json)); }
  exportFile(q) {
    const S = this.S, s = S.meta.settings, now = Date.now(), csv = (what, text, stamp = now) => ({ name: Data.fileName(s, what, 'csv', stamp), text });
    if (q.what === 'menu') return csv('menu', Data.menuCsv(S));
    if (q.what === 'guests') return csv('customers', Data.guestsCsv(S));
    if (q.what === 'bills') { if (q.ym) { const sp = Data.monthSpan(q.ym); return csv(`bills-${q.ym}`, Data.billsCsv(this.billsBetween(sp.from, sp.to)), 0); } return csv('bills', Data.billsCsv(this.billsBetween(Number(q.from) || 0, Number(q.to) || now + 1))); }
    if (q.what === 'month' || q.what === 'monthitems') { const sp = Data.monthSpan(q.ym), rep = Data.monthly(this.billsBetween(sp.from, sp.to), S, q.ym); return csv(`sales-${q.ym}${q.what === 'monthitems' ? '-items' : ''}`, q.what === 'month' ? Data.monthCsv(rep) : Data.monthItemsCsv(rep), 0); }
    if (q.what === 'backup') {
      const data = Object.fromEntries(Data.KINDS.map(k => [k, {}]));
      for (const r of this.all('SELECT kind,id,json FROM docs')) if (data[r.kind]) data[r.kind][r.id] = JSON.parse(r.json);
      const history = this.all('SELECT at,who,what,kind FROM audit ORDER BY n').map(r => [r.at, r.who, r.what, r.kind]);
      return { name: Data.fileName(s, 'backup', 'json', now), text: Data.backupText(data, history, now) };
    }
    throw new E.Refused('Choose what to download.');
  }
  monthReport(ym) { const sp = Data.monthSpan(ym), p = new Date(sp.from); p.setMonth(p.getMonth() - 1); const pb = this.billsBetween(+p, sp.from).filter(b => !b.cancelled); return Data.monthly(this.billsBetween(sp.from, sp.to), this.S, ym, { total: pb.reduce((t, b) => t + b.total, 0), bills: pb.length }); }
  ask(who, q) {
    const S = this.S;
    if (q.q === 'customer' && canSell(who)) { const c = /^\d{10}$/.test(q.phone) && S.customers[q.phone]; return { customer: c ? E.custView(c, S.meta.settings, Date.now()) : null }; }
    if (q.q === 'bills' && canSell(who)) {                  // the counter sees today, a manager the last 7 days, the owner everything
      const floor = owner(who) ? 0 : E.isBoss(who) ? today() - 6 * DAY : today(), to = Number(q.to) || Date.now() + 1; let from = q.from == null || q.from === '' ? today() : Number(q.from) || 0;
      if (from < floor) { if (to <= floor) throw new E.Refused(E.isBoss(who) ? 'Managers can see the last 7 days. Ask the owner for older bills.' : 'The counter can see today’s bills.'); from = floor; }
      return { bills: this.billsBetween(from, to).slice(0, 2000) };
    }
    if (q.q === 'mine') return { mine: E.team(this.billsBetween(today(), Date.now() + 1), S.orders).find(t => t.id === who.id) || { orders: 0, items: 0, amt: 0, dishes: [] } };
    if (!E.isBoss(who)) throw new E.Refused('Your login cannot see that.');
    if (q.q === 'customers') return { customers: Object.values(S.customers).map(c => E.custView(c, S.meta.settings, Date.now())).sort((a, b) => b.last - a.last || a.phone.localeCompare(b.phone)) };
    if (q.q === 'custbills') {
      const ph = String(q.phone || ''); if (!/^\d{10}$/.test(ph)) throw new E.Refused('Enter a 10-digit mobile number.');
      return { bills: this.all("SELECT json FROM docs WHERE kind='bills' AND at>=? AND json LIKE ? ORDER BY at DESC LIMIT 200", owner(who) ? 0 : today() - 6 * DAY, `%"phone":"${ph}"%`).map(r => JSON.parse(r.json)).filter(b => b.phone === ph) };
    }
    if (q.q === 'report') {
      const from = Number(q.from) || 0, to = Number(q.to) || Date.now(); if (!owner(who) && from < today()) throw new E.Refused('Only the owner can see past sales.');
      return { report: E.report(this.billsBetween(from, to), to >= Date.now() - 6e4 ? S.orders : {}), before: owner(who) && q.before ? this.billsBetween(Number(q.before), Number(q.until)).reduce((t, b) => t + (b.cancelled ? 0 : b.total), 0) : null };
    }
    if (q.q === 'audit') {
      const kind = typeof q.kind === 'string' ? q.kind.slice(0, 12) : '', find = String(q.find || '').trim().slice(0, 60), like = '%' + find.replace(/[%_\\]/g, '\\$&') + '%', before = Number(q.before) > 0 ? Number(q.before) : Number.MAX_SAFE_INTEGER;
      const rows = this.all("SELECT n,at,who,what,kind FROM audit WHERE n<? AND (?='' OR kind=?) AND (?='' OR what LIKE ? ESCAPE '\\' OR who LIKE ? ESCAPE '\\') ORDER BY n DESC LIMIT 101", before, kind, kind, find, like, like);
      return { audit: rows.slice(0, 100), more: rows.length > 100 };
    }
    if (!owner(who)) throw new E.Refused('Only the owner can see that.');
    if (q.q === 'month') return { month: this.monthReport(q.ym) };
    if (q.q === 'export') return this.exportFile(q);
    if (q.q === 'shifts') return { shifts: Object.values(S.shifts).filter(s => s.closedAt).sort((a, b) => b.at - a.at).slice(0, 31) };
    throw new E.Refused('Unknown question.');
  }

  /* ---------- requests ---------- */
  session(req) {
    const m = /(?:^|;\s*)pos=([a-f0-9]{64})/.exec(req.headers.get('cookie') || ''); if (!m) return null;
    const token = crypto.createHash('sha256').update(m[1]).digest('hex'), r = this.one('SELECT staff,at FROM sessions WHERE token=?', token);
    const w = r && Date.now() - r.at < DAY && this.S.staff[r.staff]; return w && !w.off ? { who: w, token } : null;
  }
  async fetch(req) {
    try {
      const url = new URL(req.url), p = url.pathname, ip = req.headers.get('x-pos-ip') || '';
      if (p === '/api/menu' && req.method === 'GET') return json(200, E.menu(this.S, i => `/photo/${i.id}?v=${i.photo}`), { 'Access-Control-Allow-Origin': '*' });
      if (p.startsWith('/photo/') && req.method === 'GET') {
        const id = p.slice(7), ph = Object.prototype.hasOwnProperty.call(this.S.photos, id) && this.S.photos[id];
        if (!ph) return new Response('Not found', { status: 404, headers: SAFE });
        return new Response(Buffer.from(ph.data.split(',')[1], 'base64'), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=31536000', ...SAFE } });
      }
      const ses = this.session(req);
      if (req.method === 'POST') {
        if (!/^application\/json/.test(req.headers.get('content-type') || '')) return json(415, { error: 'Bad request.' });
        const max = ses && ses.who.role === 'owner' && p === '/api/cmd' ? 60e6 : 3e5, text = await req.text();
        if (text.length > max) throw new E.Refused(max > 3e5 ? 'The file is too big.' : 'Too much data.');
        let body; try { body = JSON.parse(text || '{}'); } catch { throw new E.Refused('Bad request.'); } if (!body || typeof body !== 'object') throw new E.Refused('Bad request.');
        if (p === '/api/login') {
          const w = this.whoHas(body.pin, ip), key = crypto.randomBytes(32).toString('hex');
          this.sql.exec('INSERT INTO sessions VALUES(?,?,?)', crypto.createHash('sha256').update(key).digest('hex'), w.id, Date.now());
          return json(200, { ok: true }, { 'Set-Cookie': `pos=${key}; ${COOKIE}; Max-Age=86400` });
        }
        if (p === '/api/logout') { if (ses) this.sql.exec('DELETE FROM sessions WHERE token=?', ses.token); return json(200, {}, { 'Set-Cookie': `pos=; ${COOKIE}; Max-Age=0` }); }
        if (!ses) return json(401, { error: 'Enter your PIN.' });
        // A squeezed backup (.json.gz, as the counter computer keeps them) arrives as base64: the owner's alone is unpacked
        if (p === '/api/cmd' && body.cmd === 'data.restore' && body.args && body.args.gz) {
          if (ses.who.role !== 'owner') throw new E.Refused('Your login cannot do that.');
          body.args = { ...body.args, text: await gunzip(body.args.gz) }; delete body.args.gz;
        }
        if (p === '/api/cmd') return json(200, this.command(ses.who, body, ip));
        if (p === '/api/ask') return json(200, this.ask(ses.who, body));
      } else if (req.method === 'GET') {
        if (p === '/api/testers') return json(200, { testers: this.testers() });   // a test version: the login page lists the sample team
        if (!ses) return json(401, { error: 'Enter your PIN.' });
        if (p === '/api/state') { this.polled.set(ses.who.id, Date.now()); return json(200, this.snapshot(ses.who)); }
        if (p === '/api/live') return this.live(ses.who);
      }
      return json(404, { error: 'Not found.' });
    } catch (e) {
      if (e instanceof E.Refused) return json(400, { error: e.message });
      console.error(e); return json(500, { error: 'Something failed in the cloud test version. Nothing was saved. Try again.' });
    }
  }
}

async function gunzip(b64) {
  try { return await new Response(new Blob([Buffer.from(String(b64), 'base64')]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }
  catch { throw new E.Refused('This backup file is damaged or not a backup from this POS.'); }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname;
    if (p.startsWith('/api/') || p.startsWith('/photo/')) {
      // Who is asking: the website names the visitor together with the shared secret (WEB_KEY); only then is it believed,
      // so one person typing wrong PINs locks out only themselves.
      const key = String(env.WEB_KEY || ''), given = req.headers.get('x-kaaya-key'), v = String(req.headers.get('x-kaaya-visitor') || ''), cf = String(req.headers.get('cf-connecting-ip') || '');
      const trusted = key.length >= 32 && typeof given === 'string' && crypto.timingSafeEqual(sha(given), sha(key));
      const headers = new Headers(req.headers); headers.set('x-pos-ip', trusted && IPISH.test(v) ? v : IPISH.test(cf) ? cf : 'unknown');
      const room = env.POS_ROOM.get(env.POS_ROOM.idFromName('kaaya-test'));
      return room.fetch(new Request(req, { headers }));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, { error: 'Not allowed.' });
    const r = await env.ASSETS.fetch(req), out = new Response(r.body, r);
    for (const [k, v] of Object.entries(SAFE)) out.headers.set(k, v);
    if (!out.headers.has('Cache-Control') || /html|javascript|css/.test(out.headers.get('Content-Type') || '')) out.headers.set('Cache-Control', 'no-cache');
    return out;
  }
};
