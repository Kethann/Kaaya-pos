/* The weekly sales report for the owner: the page, its PDF and the email that carries it.
   The PDF is printed by the Edge or Chrome already on the computer. The email goes out through the cafe's own mailbox
   (Gmail with an app password, or any mail server), so there is nothing to install and no service to pay for. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), net = require('node:net'), tls = require('node:tls'), crypto = require('node:crypto'), url = require('node:url');
const { spawn } = require('node:child_process');
const E = require('../frontend/js/engine.js');

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rs = p => E.rs(Math.round(p / 100) * 100);                     // whole rupees reads better in a summary
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const dayName = d => new Date(d + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const change = (now, before) => before ? Math.round((now - before) / before * 100) : null;
const ROOT = path.join(__dirname, '..'), file = p => { try { return fs.readFileSync(path.join(ROOT, p)); } catch { return null; } };

// The numbers that open the report, each with last week beside it
function kpis(r) {
  const t = r.total, p = r.prev || null, avg = x => x && x.bills ? x.total / x.bills : 0;
  return [
    ['Net sales', rs(t.total), p && change(t.total, p.total)],
    ['Bills', String(t.bills), p && change(t.bills, p.bills)],
    ['Average bill', rs(avg(t)), p && change(avg(t), avg(p))],
    ['Guests', String(t.guests), p && change(t.guests, p.guests)],
    ['Items sold', String(t.sold), p && change(t.sold, p.sold)]
  ];
}
const trend = c => c == null ? '' : c === 0 ? 'Same as last week' : `${c > 0 ? '▲' : '▼'} ${Math.abs(c)}% on last week`;

// The full report, laid out for an A4 page
function report(r, s, team, made) {
  const t = r.total, days = r.days, top = Math.max(1, ...days.map(d => d.total)), best = r.best, logo = file('frontend/img/kaaya-mark.png'), font = path.join(ROOT, 'frontend/fonts/anek.woff2');
  const R = v => `<td class="n">${v ? rs(v) : '–'}</td>`, staff = (team || []).filter(x => x.orders || x.trips);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(s.name)}: weekly sales ${esc(r.title)}</title><style>
@font-face{font-family:Anek;src:url(${url.pathToFileURL(font).href}) format('woff2');font-weight:100 800}
@page{size:A4;margin:14mm 14mm 12mm}
*{box-sizing:border-box}body{margin:0;font:400 10pt/1.45 Anek,"Segoe UI",system-ui,sans-serif;color:#241a16}
header{display:flex;align-items:center;gap:12px;border-bottom:2px solid #5f2433;padding-bottom:9px;margin-bottom:12px}
header img{width:46px;height:46px}header .who{flex:1}header h1{margin:0;font-size:16pt;color:#5f2433}header p{margin:1px 0 0;color:#7a6d66;font-size:8.6pt}
header .rt{text-align:right}header .rt b{display:block;font-size:12.5pt}header .rt span{color:#7a6d66;font-size:9.5pt}
.k{display:grid;grid-template-columns:repeat(5,1fr);gap:7px;margin-bottom:8px}.k div{background:#f7f1ea;border-radius:8px;padding:8px 10px}
.k span{display:block;font-size:8.4pt;color:#6b5f58}.k b{display:block;font-size:14pt;color:#5f2433;line-height:1.2}.k i{font-style:normal;font-size:8pt;color:#6b5f58}.k i.up{color:#1b7f45}.k i.dn{color:#b32813}
.k2{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin-bottom:12px;font-size:9pt;color:#5d514b}.k2 div{border:1px solid #e6ddd3;border-radius:8px;padding:6px 10px}.k2 b{color:#241a16;font-weight:650;display:block}
h2{font-size:11pt;color:#5f2433;margin:12px 0 5px}
table{width:100%;border-collapse:collapse;font-size:9pt}th{text-align:left;font-weight:650;color:#5f2433;border-bottom:1.2px solid #5f2433;padding:4px 6px}
td{padding:4px 6px;border-bottom:.6px solid #ece4da}td.n,th.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
tr.best td{background:#e7f3ea}tfoot td{font-weight:650;border-top:1.2px solid #5f2433;border-bottom:0}
.bar{height:8px;border-radius:4px;background:#5f2433;min-width:2px}.bw{width:26%}
.two{display:grid;grid-template-columns:1fr 1fr;gap:14px;break-inside:avoid}.sec{break-inside:avoid}h2{break-after:avoid}
footer{margin-top:14px;padding-top:6px;border-top:.6px solid #e6ddd3;font-size:8pt;color:#8a7d75}
.empty{padding:20px;text-align:center;color:#7a6d66;background:#f7f1ea;border-radius:8px}
</style></head><body>
<header>${logo ? `<img src="data:image/png;base64,${logo.toString('base64')}" alt="">` : ''}<div class="who"><h1>${esc(s.name)}</h1><p>${esc([s.address, s.gstin && 'GSTIN ' + s.gstin].filter(Boolean).join(' · '))}</p></div><div class="rt"><b>Weekly sales report</b><span>${esc(r.title)}</span></div></header>
<div class="k">${kpis(r).map(([n, v, c]) => `<div><span>${n}</span><b>${esc(v)}</b><i class="${c > 0 ? 'up' : c < 0 ? 'dn' : ''}">${trend(c) || '&nbsp;'}</i></div>`).join('')}</div>
<div class="k2"><div>Gross sales<b>${rs(t.sub)}</b></div><div>Discounts<b>${rs(t.disc)}</b></div><div>GST (CGST + SGST)<b>${rs(t.cgst + t.sgst)}</b></div><div>Cancelled bills<b>${t.cancelled ? `${t.cancelled} · ${rs(t.cancelledAmt)}` : 'None'}</b></div></div>
${t.bills ? `<h2>Day by day</h2><table><thead><tr><th>Day</th><th class="n">Bills</th><th class="n">Net sales</th><th class="bw"></th><th class="n">Cash</th><th class="n">UPI</th><th class="n">Card</th></tr></thead><tbody>
${days.map(d => `<tr class="${d.day === best ? 'best' : ''}"><td>${dayName(d.day)}${d.day === best ? ' · best day' : ''}</td><td class="n">${d.bills || '–'}</td>${R(d.total)}<td class="bw">${d.total ? `<div class="bar" style="width:${Math.max(2, d.total / top * 100)}%"></div>` : ""}</td>${R(d.cash)}${R(d.upi)}${R(d.card)}</tr>`).join('')}</tbody>
<tfoot><tr><td>Week</td><td class="n">${t.bills}</td>${R(t.total)}<td></td>${R(t.cash)}${R(t.upi)}${R(t.card)}</tr></tfoot></table>
<div class="two"><div><h2>Payments</h2><table><tbody>${[['Cash', t.cash], ['UPI', t.upi], ['Card', t.card]].map(([n, v]) => `<tr><td>${n}</td>${R(v)}<td class="n">${pct(v, t.total)}%</td></tr>`).join('')}</tbody></table></div>
<div><h2>Order types</h2><table><tbody>${[['Dine in', r.types.dine], ['Takeaway', r.types.take], ['Delivery', r.types.deliver]].map(([n, x]) => `<tr><td>${n}</td><td class="n">${x.n} bills</td>${R(x.amt)}</tr>`).join('')}</tbody></table></div></div>
<div class="sec"><h2>Best sellers</h2><table><thead><tr><th>Item</th><th>Category</th><th class="n">Qty</th><th class="n">Sales</th><th class="n">Share</th></tr></thead><tbody>${r.items.slice(0, 12).map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.cat)}</td><td class="n">${x.qty}</td>${R(x.amt)}<td class="n">${pct(x.amt, t.sub)}%</td></tr>`).join('')}</tbody></table></div>
<div class="two"><div><h2>Categories</h2><table><tbody>${r.cats.map(c => `<tr><td>${esc(c.name)}</td><td class="n">${c.qty}</td>${R(c.amt)}</tr>`).join('')}</tbody></table></div>
<div><h2>Team</h2>${staff.length ? `<table><thead><tr><th>Name</th><th class="n">Taken</th><th class="n">Served</th><th class="n">Sales</th></tr></thead><tbody>${staff.map(x => `<tr><td>${esc(x.name)}</td><td class="n">${x.orders}</td><td class="n">${x.trips}</td>${R(x.amt)}</tr>`).join('')}</tbody></table>` : '<p>No orders this week.</p>'}</div></div>`
    : '<p class="empty">No bills this week.</p>'}
<footer>Made by the ${esc(s.name)} POS on ${new Date(made).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}. Net sales include GST and round off, after discounts. Cancelled bills are not counted. Taken: orders sent to the kitchen. Served: trips with food to the table.</footer>
</body></html>`;
}

// The email itself: the main numbers at a glance, readable in any mail app. The full report is the PDF.
function summary(r, s, note) {
  const t = r.total, cell = 'padding:6px 10px;border-bottom:1px solid #eee;font-size:14px';
  const rows = kpis(r).map(([n, v, c]) => `<tr><td style="${cell};color:#555">${n}</td><td style="${cell};text-align:right;font-weight:bold">${esc(v)}</td><td style="${cell};text-align:right;color:${c > 0 ? '#1b7f45' : c < 0 ? '#b32813' : '#888'}">${trend(c)}</td></tr>`).join('');
  const best = r.days.find(d => d.day === r.best), items = r.items.slice(0, 5).map(x => `<li>${esc(x.name)}: ${x.qty} sold, ${rs(x.amt)}</li>`).join('');
  return `<div style="font-family:Segoe UI,Arial,sans-serif;color:#241a16;max-width:560px">
<p style="font-size:18px;color:#5f2433;font-weight:bold;margin:0 0 2px">${esc(s.name)}</p><p style="margin:0 0 14px;color:#666">Weekly sales report · ${esc(r.title)}</p>
${t.bills ? `<table style="border-collapse:collapse;width:100%">${rows}</table>
${best ? `<p style="margin:14px 0 4px">Best day: <b>${dayName(best.day)}</b>, ${rs(best.total)} from ${best.bills} bills.</p>` : ''}
<p style="margin:10px 0 4px">Payments: cash ${rs(t.cash)}, UPI ${rs(t.upi)}, card ${rs(t.card)}.</p>
<p style="margin:10px 0 4px">Best sellers:</p><ul style="margin:0;padding-left:20px">${items}</ul>` : '<p>No bills this week.</p>'}
<p style="margin:16px 0 0;color:#666;font-size:13px">${note ? esc(note) : 'The full report, with every day, item, category and the team, is in the attached PDF.'}</p></div>`;
}
function text(r, s, note) {
  const t = r.total, lines = [`${s.name}: weekly sales report, ${r.title}`, ''];
  if (!t.bills) lines.push('No bills this week.'); else { for (const [n, v, c] of kpis(r)) lines.push(`${n}: ${v}${c == null ? '' : ` (${trend(c)})`}`); lines.push('', `Payments: cash ${rs(t.cash)}, UPI ${rs(t.upi)}, card ${rs(t.card)}`, '', 'Best sellers:', ...r.items.slice(0, 5).map(x => `- ${x.name}: ${x.qty} sold, ${rs(x.amt)}`)); }
  lines.push('', note || 'The full report is in the attached PDF.'); return lines.join('\r\n');
}

/* ---------- the PDF: printed by Edge or Chrome, which every Windows computer has ---------- */
function browser() {
  const env = process.env, list = [env.POS_BROWSER];
  if (process.platform === 'win32') for (const base of [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA]) if (base) list.push(path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  if (process.platform === 'darwin') list.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium');
  list.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/snap/bin/chromium');
  return list.find(p => { try { return p && fs.statSync(p).isFile(); } catch { return false; } }) || null;
}
function pdf(html, wait = 90000) {
  const exe = browser(); if (!exe) return Promise.reject(new Error('No Edge or Chrome was found on this computer to make the PDF.'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-week-')), page = path.join(dir, 'report.html'), out = path.join(dir, 'report.pdf');
  fs.writeFileSync(page, html);
  return new Promise((ok, bad) => {
    const p = spawn(exe, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', `--user-data-dir=${path.join(dir, 'profile')}`, '--no-pdf-header-footer', '--print-to-pdf-no-header', `--print-to-pdf=${out}`, url.pathToFileURL(page).href], { stdio: 'ignore', windowsHide: true });
    const t = setTimeout(() => { try { p.kill(); } catch { /* gone */ } }, wait);
    p.on('error', e => { clearTimeout(t); bad(e); });
    p.on('exit', () => {
      clearTimeout(t);
      let b = null; try { b = fs.readFileSync(out); } catch { /* not made */ }
      setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* the browser may still hold a file */ } }, 3000).unref();
      if (b && b.slice(0, 5).toString() === '%PDF-') ok(b); else bad(new Error('The browser could not make the PDF.'));
    });
  });
}

/* ---------- the email: plain SMTP, sent through the cafe's own mailbox ---------- */
const enc = s => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=`;
const wrap = b => b.toString('base64').replace(/.{76}/g, '$&\r\n');
function message(m) {
  const id = crypto.randomBytes(9).toString('hex'), mix = `mix-${id}`, alt = `alt-${id}`, host = (m.from.split('@')[1] || 'kaaya-pos').replace(/[^\w.-]/g, '');
  const head = [`From: ${enc(m.fromName || m.from)} <${m.from}>`, `To: ${m.to.join(', ')}`, `Subject: ${enc(m.subject)}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`, `Message-ID: <${id}@${host}>`, 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${mix}"`, ''];
  const body = [`--${mix}`, `Content-Type: multipart/alternative; boundary="${alt}"`, '',
    `--${alt}`, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', wrap(Buffer.from(m.text)),
    `--${alt}`, 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', wrap(Buffer.from(m.html)), `--${alt}--`, ''];
  for (const f of m.files || []) body.push(`--${mix}`, `Content-Type: ${f.type}; name="${f.name}"`, 'Content-Transfer-Encoding: base64', `Content-Disposition: attachment; filename="${f.name}"`, '', wrap(f.data));
  body.push(`--${mix}--`, '');
  return [...head, ...body].join('\r\n');
}
// cfg: { host, port, user, pass }. Port 465 is secure from the start; others must offer STARTTLS (only this computer may skip it).
function send(cfg, m) {
  return new Promise((ok, bad) => {
    const local = ['127.0.0.1', 'localhost', '::1'].includes(cfg.host); let sock, buf = '', lines = [], waiter = null, done = false; const replies = [];
    const fail = e => { if (done) return; done = true; clearTimeout(timer); try { sock.destroy(); } catch { /* closed */ } bad(e instanceof Error ? e : new Error(String(e))); };
    const timer = setTimeout(() => fail(new Error('The mail server did not answer in time.')), 60000);
    const pump = () => { let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1); lines.push(l); if (/^\d{3}(?: |$)/.test(l)) { const r = { code: +l.slice(0, 3), text: lines.join('\n') }; lines = []; if (waiter) { const w = waiter; waiter = null; w(r); } else replies.push(r); } } };
    const attach = s => { sock = s; s.on('data', d => { buf += d.toString('utf8'); pump(); }); s.on('error', fail); s.on('close', () => { if (!done) fail(new Error('The mail server closed the connection.')); }); };
    const reply = () => replies.length ? Promise.resolve(replies.shift()) : new Promise(r => { waiter = r; });
    const say = async (line, want, why) => { if (line != null) sock.write(line + '\r\n'); const r = await reply(); if (!want.includes(r.code)) { const e = new Error(why || `The mail server said: ${r.text.split('\n').pop().slice(4, 160)}`); e.code = r.code; throw e; } return r; };
    const secure = cfg.port === 465;
    attach(secure ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host }) : net.connect({ host: cfg.host, port: cfg.port }));
    (async () => {
      await say(null, [220]); let hi = await say('EHLO kaaya-pos', [250]);
      if (!secure) {
        if (/STARTTLS/i.test(hi.text)) { await say('STARTTLS', [220]); const plain = sock; plain.removeAllListeners('data'); plain.removeAllListeners('close'); await new Promise((r, x) => { const t = tls.connect({ socket: plain, servername: cfg.host }, r); t.once('error', x); attach(t); }); hi = await say('EHLO kaaya-pos', [250]); }
        else if (!local) throw new Error('The mail server does not offer a secure connection. Use port 465 or 587.');
      }
      if (cfg.user) { await say('AUTH LOGIN', [334]); await say(Buffer.from(cfg.user).toString('base64'), [334]); await say(Buffer.from(cfg.pass || '').toString('base64'), [235], 'The mailbox did not accept the email address and app password.'); }
      await say(`MAIL FROM:<${m.from}>`, [250]);
      for (const to of m.to) await say(`RCPT TO:<${to}>`, [250, 251], `The mail server would not send to ${to}.`);
      await say('DATA', [354]);
      await say(message(m).replace(/\r\n\./g, '\r\n..') + '\r\n.', [250]);
      done = true; clearTimeout(timer); try { sock.write('QUIT\r\n'); sock.end(); } catch { /* sent anyway */ } ok();
    })().catch(fail);
  });
}

module.exports = { report, summary, text, browser, pdf, message, send };
