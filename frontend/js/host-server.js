/* Talks to the counter computer: commands, live updates, photos. The demo (--demo) uses this too, with sample data on the server. */
'use strict';
const Host = (() => {
  let es, onState = () => {}, onLink = () => {};
  async function post(url, body, wait = 8000) {
    let r; const stop = new AbortController(), t = setTimeout(() => stop.abort(), wait);
    try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: stop.signal }); }
    catch { const e = new Error('No connection to the counter computer. Your order is still here. Check the Wi-Fi and tap again.'); e.offline = true; throw e; } finally { clearTimeout(t); }
    const j = await r.json().catch(() => ({ error: 'Unexpected reply.' })); if (r.ok) return j;
    const e = new Error(j.error || 'Something failed.'); e.code = r.status; throw e;
  }
  let heard = 0, wanted = false;
  function connect() {
    if (es) es.close(); es = new EventSource('/api/live'); wanted = true; heard = Date.now();
    es.onmessage = m => { heard = Date.now(); onLink(true); onState(JSON.parse(m.data)); };
    es.addEventListener('ping', () => { heard = Date.now(); });
    es.onerror = () => { onLink(false); if (es.readyState === 2) fetch('/api/live', { method: 'GET', headers: { Accept: 'text/event-stream' } }).then(r => { r.body && r.body.cancel(); if (r.status === 401) { wanted = false; onState(null); } else setTimeout(connect, 1500); }).catch(() => setTimeout(connect, 2000)); };
  }
  // The counter computer speaks at least every 15 seconds. A tablet that slept, or lost the Wi-Fi, can keep a dead link
  // that never reports an error (iPads especially): after 40 quiet seconds, or when the screen wakes, connect again.
  const recheck = () => { if (wanted && document.visibilityState !== 'hidden' && Date.now() - heard > 40000) { onLink(false); connect(); } };
  setInterval(recheck, 10000);
  document.addEventListener('visibilitychange', () => { if (wanted && document.visibilityState === 'visible' && Date.now() - heard > 20000) connect(); });
  window.addEventListener('online', () => { if (wanted) connect(); });
  window.addEventListener('pageshow', e => { if (wanted && e.persisted) connect(); });
  return {
    demo: false, photos: i => `/photo/${i.id}?v=${i.photo}`,
    start(state, link) { onState = state; onLink = link; connect(); },
    async login(pin) { await post('/api/login', { pin }); connect(); },
    async logout() { wanted = false; if (es) es.close(); await post('/api/logout', {}).catch(() => {}); onState(null); },
    cmd: (cmd, args, cid) => post('/api/cmd', { cmd, args, cid }, /^data\./.test(cmd) ? 180000 : 8000),   // files can take a while
    ask: q => post('/api/ask', q, q.q === 'export' ? 180000 : 8000),
    testers: () => fetch('/api/testers', { cache: 'no-store' }).then(r => r.ok ? r.json() : { testers: [] }).then(j => j.testers || [], () => []),
    print() { window.print(); }
  };
})();
