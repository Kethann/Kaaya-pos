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
  // Live updates come as a stream (/api/live). Some links hold a stream back and deliver nothing: a temporary Cloudflare
  // link, some office networks. Then the screen asks for the same data every few seconds instead (/api/state).
  // Once a link is found to hold streams back, this tab keeps asking from the start (until it is closed).
  const KEY = 'pos-poll', remembered = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; } };
  let heard = 0, wanted = false, polling = remembered(), pollT = null, quietT = null, asking = false, again = false;
  function stopPoll() { clearInterval(pollT); pollT = null; clearTimeout(quietT); }
  const signedOut = () => { wanted = false; stopPoll(); if (es) es.close(); onState(null); };
  async function poll() {
    if (!wanted) return; if (asking) { again = true; return; } asking = true;
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
    try {
      const r = await fetch('/api/state', { cache: 'no-store', signal: stop.signal });
      if (r.status === 401) { signedOut(); return; }
      if (!r.ok) throw new Error(String(r.status));
      const v = await r.json(); if (!wanted) return; heard = Date.now(); onLink(true); onState(v);
    } catch { if (wanted) onLink(false); } finally { clearTimeout(t); asking = false; if (again) { again = false; poll(); } }
  }
  function startPoll() { polling = true; try { sessionStorage.setItem(KEY, '1'); } catch { /* private mode */ } if (es) { es.close(); es = null; } clearInterval(pollT); pollT = setInterval(poll, 2500); poll(); }
  function connect() {
    wanted = true; heard = Date.now(); clearTimeout(quietT);
    if (polling) { startPoll(); return; }
    if (es) es.close(); const me = es = new EventSource('/api/live'); let got = false;
    me.onmessage = m => { got = true; heard = Date.now(); onLink(true); onState(JSON.parse(m.data)); };
    me.addEventListener('ping', () => { got = true; heard = Date.now(); });
    // Draw the screen straight away, without waiting on the stream (held back on some links), then let the stream take over.
    fetch('/api/state', { cache: 'no-store' }).then(async r => { if (es !== me || got || !wanted) return; if (r.status === 401) { signedOut(); return; } if (!r.ok) return; const v = await r.json(); if (es === me && !got && wanted) { heard = Date.now(); onLink(true); onState(v); } }).catch(() => {});
    me.onerror = () => { if (es !== me) return; onLink(false); if (me.readyState === 2) fetch('/api/live', { method: 'GET', headers: { Accept: 'text/event-stream' } }).then(r => { r.body && r.body.cancel(); if (r.status === 401) signedOut(); else setTimeout(connect, 1500); }).catch(() => setTimeout(connect, 2000)); };
    // The counter computer sends the screen at once. Nothing after 7 seconds while it answers ordinary requests: the link
    // holds streams back, so switch to asking. If it does not answer at all, it is off or restarting: keep the stream.
    quietT = setTimeout(async () => {
      if (got || !wanted || polling || es !== me) return;
      try { const r = await fetch('/api/state', { cache: 'no-store' }); if (r.status === 401) { signedOut(); return; } if (r.ok && !got && wanted && es === me) startPoll(); } catch { /* offline: the stream keeps retrying */ }
    }, 7000);
  }
  // The counter computer speaks at least every 15 seconds. A tablet that slept, or lost the Wi-Fi, can keep a dead link
  // that never reports an error (iPads especially): after 40 quiet seconds, or when the screen wakes, connect again.
  const recheck = () => { if (wanted && !polling && document.visibilityState !== 'hidden' && Date.now() - heard > 40000) { onLink(false); connect(); } };
  setInterval(recheck, 10000);
  document.addEventListener('visibilitychange', () => { if (!wanted || document.visibilityState !== 'visible') return; if (polling) poll(); else if (Date.now() - heard > 20000) connect(); });
  window.addEventListener('online', () => { if (!wanted) return; if (polling) poll(); else connect(); });
  window.addEventListener('pageshow', e => { if (wanted && e.persisted) connect(); });
  const after = r => { if (polling) poll(); return r; };   // when asking: show the result of a tap at once, not at the next ask
  return {
    demo: false, photos: i => `/photo/${i.id}?v=${i.photo}`,
    start(state, link) { onState = state; onLink = link; connect(); },
    async login(pin) { await post('/api/login', { pin }); connect(); },
    async logout() { wanted = false; stopPoll(); if (es) es.close(); await post('/api/logout', {}).catch(() => {}); onState(null); },
    cmd: (cmd, args, cid) => post('/api/cmd', { cmd, args, cid }, /^data\./.test(cmd) ? 180000 : 8000).then(after),   // files can take a while
    ask: q => post('/api/ask', q, q.q === 'export' ? 180000 : 8000),
    testers: () => fetch('/api/testers', { cache: 'no-store' }).then(r => r.ok ? r.json() : { testers: [] }).then(j => j.testers || [], () => []),
    print() { window.print(); }
  };
})();
