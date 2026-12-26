/* One address for everyone: https://<project>.pages.dev
 *   /dashboard/...  the owner's online sales dashboard (the static files in public/), which works even when the shop is closed
 *   everything else the POS itself (login, billing, kitchen, owner screens), fetched from the counter computer through its
 *                   Cloudflare Tunnel. Each person's PIN decides which screens they get.
 * Settings (Cloudflare Pages > kaaya-pos > Settings > Variables and secrets):
 *   POS_ORIGIN  the tunnel address of the counter computer, e.g. https://pos.example.com
 *   WEB_KEY     the same text as data/web-key.txt on the counter computer. With it the POS can tell visitors apart,
 *               so one person typing wrong PINs locks out only themselves. */

const DASH = '/dashboard';

const page = (title, text) => new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f1ede7;color:#2a1d18;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-text-size-adjust:100%;text-size-adjust:100%}
main{max-width:30rem;padding:24px;text-align:center}h1{font-size:1.5rem;margin:0 0 8px}p{margin:0 0 20px;color:#5c4a42}
a{display:inline-block;margin:4px;padding:12px 18px;border-radius:10px;background:#602737;color:#fff;text-decoration:none;font-weight:600}a.alt{background:#fff;color:#602737;border:1px solid #d8cfc6}</style></head>
<body><main><h1>${title}</h1><p>${text}</p><a href="/">Try again</a><a class="alt" href="${DASH}/">Open Kaaya Sales</a></main></body></html>`,
  { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '10', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });

const OFFLINE_TEXT = 'The counter computer is switched off or not connected to the internet, so billing and the kitchen screens cannot open from here right now. In the shop, use the POS on the shop Wi-Fi. Kaaya Sales still works.';
const offline = api => api
  ? new Response(JSON.stringify({ error: 'The counter computer is not reachable. Check that it is on and online.' }), { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } })
  : page('Kaaya POS is offline', OFFLINE_TEXT);

async function dashboard(request, env, url) {
  if (url.pathname === DASH) return Response.redirect(url.origin + DASH + '/' + url.search, 301);
  const u = new URL(url); u.pathname = url.pathname.slice(DASH.length);
  const r = await env.ASSETS.fetch(new Request(u, request));
  const loc = r.headers.get('Location');
  if (r.status >= 300 && r.status < 400 && loc) {   // Pages tidies /index.html to /: keep such redirects inside /dashboard
    const to = new URL(loc, u); if (to.origin === url.origin && !to.pathname.startsWith(DASH + '/')) to.pathname = DASH + to.pathname;
    return new Response(null, { status: r.status, headers: { Location: to.pathname + to.search } });
  }
  return r;
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  if (url.pathname === DASH || url.pathname.startsWith(DASH + '/')) return dashboard(request, env, url);

  const api = url.pathname.startsWith('/api/');
  const origin = String(env.POS_ORIGIN || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^/?#]+$/.test(origin)) return offline(api);

  const headers = new Headers(request.headers);
  for (const k of ['host', 'x-kaaya-visitor', 'x-kaaya-key', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip']) headers.delete(k);
  const key = String(env.WEB_KEY || '');
  if (key) { headers.set('x-kaaya-key', key); headers.set('x-kaaya-visitor', request.headers.get('cf-connecting-ip') || ''); }

  let r;
  try {
    r = await fetch(origin + url.pathname + url.search, {
      method: request.method, headers, redirect: 'manual',
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
    });
  } catch { return offline(api); }
  // A tunnel with nothing behind it answers with Cloudflare's own error pages (502, 521-530): show ours instead.
  if (r.status === 502 || (r.status >= 520 && r.status <= 530)) return offline(api);
  const out = new Response(r.body, { status: r.status, statusText: r.statusText, headers: r.headers });
  // Tell the POS pages where the sales dashboard is, so the login screen can link to it.
  if (r.status === 200 && /^text\/html/.test(r.headers.get('Content-Type') || '')) return new HTMLRewriter().on('head', { element: e => e.append(`<meta name="kaaya-dashboard" content="${DASH}/">`, { html: true }) }).transform(out);
  return out;
}
