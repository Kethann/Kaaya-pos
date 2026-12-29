/* One address for everyone: https://<project>.pages.dev
 *   /_site/...      the few static files of the "counter computer is off" page (public/)
 *   everything else the POS itself (login, billing, kitchen, owner screens), fetched from the counter computer through its
 *                   Cloudflare Tunnel. Each person's PIN decides which screens they get.
 * Settings (Cloudflare Pages > kaaya-pos > Settings > Variables and secrets):
 *   POS_ORIGIN  "cloud": the cloud test version (../cloud-test, reached through the POS service binding in wrangler.toml),
 *               which works while the laptop is off and holds sample data only.
 *               Or the tunnel address of the counter computer, e.g. https://pos.example.com, for the real shop.
 *   WEB_KEY     the same text as data/web-key.txt on the counter computer. With it the POS can tell visitors apart,
 *               so one person typing wrong PINs locks out only themselves. */

const OWN = '/_site';   // this website's own files, so the "off" page shows the logo while the POS is away

const SAFE = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' };

/* When the counter computer is off, people still land on a Kaaya POS screen, never a dead end:
 *   it says why billing and the kitchen are closed, and the PIN screen opens by itself once the computer is back. */
const OFFLINE_PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex"><meta name="theme-color" content="#3b2218"><title>Kaaya POS</title><link rel="icon" href="${OWN}/kaaya-icon-512.png">
<style>
*{box-sizing:border-box}html,body{margin:0;height:100%}body{background:#f1ede7;color:#2a1d18;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%;text-size-adjust:100%}
.wrap{min-height:100%;display:grid;grid-template-columns:1fr 1fr}
.a{display:grid;grid-template-rows:auto auto;place-content:center;justify-items:center;text-align:center;gap:30px;padding:clamp(24px,3.5vw,48px);color:#fff;background:radial-gradient(circle at 50% 42%,#5a3527 0,#3b2218 62%)}
.mark{display:grid;place-content:center;justify-items:center;gap:18px}.mark img{width:clamp(160px,23vw,300px);height:auto;aspect-ratio:1;border-radius:22%;box-shadow:0 28px 60px -24px #000c,0 0 0 1px #ffffff1f}
.mark span{font-size:clamp(13px,1.15vw,16px);font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:#ecdcc8;text-align:center}
.a h1{font-size:clamp(34px,5vw,62px);line-height:.98;margin:0 0 8px;font-weight:800;letter-spacing:-.01em}.a p{margin:0;color:#ecdcc8}
.b{display:flex;flex-direction:column;justify-content:center;align-items:center;padding:clamp(24px,4vw,56px) clamp(20px,4vw,56px)}.card{width:100%;max-width:26rem}
.st{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:99px;background:#fbeed6;color:#7a4a06;font-weight:650;font-size:14px;border:1px solid #efd6a8}
.st i{width:9px;height:9px;border-radius:50%;background:#d98a0b;animation:p 1.6s ease-in-out infinite}@keyframes p{50%{opacity:.35}}
h2{font-size:24px;margin:20px 0 6px;line-height:1.2}h3{font-size:17px;margin:0 0 4px}.dim{color:#5c4a42;margin:0}
.btn{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:52px;margin:18px 0 0;padding:12px 18px;border-radius:12px;font:inherit;font-weight:700;font-size:17px;text-decoration:none;cursor:pointer;border:1.5px solid transparent}
.pri{background:#602737;color:#fff}.pri:hover{background:#4e1f2c}.alt{background:#fff;color:#602737;border-color:#d8cfc6;min-height:46px;font-size:15px;margin-top:14px}
.btn:focus-visible{outline:3px solid #d98a0b;outline-offset:2px}
.staff{margin-top:28px;padding-top:22px;border-top:1.5px dashed #d8cfc6}.chk{margin:10px 0 0;font-size:14px;color:#7a6a62}
@media(max-width:900px){.wrap{grid-template-columns:1fr;grid-template-rows:auto 1fr}.a{gap:18px;padding:26px 22px 28px}.mark{gap:12px}.mark img{width:clamp(72px,16vw,104px);border-radius:24%}.mark span{letter-spacing:.14em;font-size:13px}.b{justify-content:flex-start;padding-top:28px}}
@media(prefers-reduced-motion:reduce){.st i{animation:none}}
</style></head><body><div class="wrap">
<div class="a"><div class="mark"><img src="${OWN}/kaaya-icon-512.png" alt="" width="512" height="512"><span>Kaaya Cafe and Restaurant</span></div><div><h1>Kaaya POS</h1><p>Billing, orders and kitchen.</p></div></div>
<main class="b"><div class="card">
<span class="st" role="status"><i aria-hidden="true"></i>Counter computer is off</span>
<h2>Back soon</h2><p class="dim">Billing, orders and the kitchen open here with your PIN as soon as the counter computer is switched on and online. This page opens the PIN screen by itself.</p>
<button class="btn alt" id="again" type="button">Check now</button><p class="chk" id="chk" aria-live="polite">Checking every 10 seconds.</p></div>
</div></main></div>
<script>(()=>{const chk=document.getElementById('chk'),btn=document.getElementById('again');let busy=false;
async function look(){if(busy)return;busy=true;btn.disabled=true;chk.textContent='Checking...';
try{const r=await fetch('/api/testers',{cache:'no-store'});if(r.status!==503){location.reload();return;}}catch(e){}
busy=false;btn.disabled=false;chk.textContent='Still off. Last checked '+new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit',second:'2-digit'})+'. Checking every 10 seconds.';}
btn.addEventListener('click',look);setInterval(()=>{if(document.visibilityState==='visible')look();},10000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')look();});})();</script>
</body></html>`;

const offline = api => api
  ? new Response(JSON.stringify({ error: 'The counter computer is off or not online. Billing opens again when it is back.' }), { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': '10', ...SAFE } })
  : new Response(OFFLINE_PAGE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': '10', ...SAFE } });

// The "off" page's own files: public/<name>, at /_site/<name>
function own(request, env, url) { const u = new URL(url); u.pathname = url.pathname.slice(OWN.length); return env.ASSETS.fetch(new Request(u, request)); }

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  if (url.pathname.startsWith(OWN + '/')) return own(request, env, url);

  const api = url.pathname.startsWith('/api/');
  const origin = String(env.POS_ORIGIN || '').trim().replace(/\/+$/, ''), cloud = origin === 'cloud' && env.POS && typeof env.POS.fetch === 'function';
  if (!cloud && !/^https?:\/\/[^/?#]+$/.test(origin)) return offline(api);

  const headers = new Headers(request.headers);
  for (const k of ['host', 'x-kaaya-visitor', 'x-kaaya-key', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip']) headers.delete(k);
  const key = String(env.WEB_KEY || '');
  if (key) { headers.set('x-kaaya-key', key); headers.set('x-kaaya-visitor', request.headers.get('cf-connecting-ip') || ''); }

  let r;
  try {
    r = await (cloud ? env.POS.fetch.bind(env.POS) : fetch)((cloud ? 'https://pos' : origin) + url.pathname + url.search, {
      method: request.method, headers, redirect: 'manual',
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
    });
  } catch { return offline(api); }
  // A tunnel with nothing behind it answers with Cloudflare's own error pages (502, 521-530): show ours instead.
  if (r.status === 502 || (r.status >= 520 && r.status <= 530)) return offline(api);
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: r.headers });
}
