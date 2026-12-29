/* Small helpers: safe HTML, in-place updates that keep focus and scroll, sounds, icons. */
'use strict';
class Raw { constructor(s) { this.s = s; } }
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const flat = v => v == null || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(flat).join('') : esc(v);
const h = (t, ...v) => new Raw(t.reduce((a, s, i) => a + s + (i < v.length ? flat(v[i]) : ''), ''));
const raw = s => new Raw(s);
function morph(a, b) {
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  const olds = [...a.childNodes], keyed = new Map(); olds.forEach(n => { if (n.nodeType === 1 && n.dataset.k) keyed.set(n.dataset.k, n); });
  let at = a.firstChild;
  for (const n of [...b.childNodes]) {
    const k = n.nodeType === 1 && n.dataset.k; let m = k ? keyed.get(k) : at;
    if (!k) while (m && m.nodeType === 1 && m.dataset.k) m = m.nextSibling;
    if (m && m.nodeType === n.nodeType && m.nodeName === n.nodeName && (k || !(m.dataset && m.dataset.k))) {
      if (m !== at) a.insertBefore(m, at); else at = at.nextSibling;
      if (n.nodeType === 1) morph(m, n); else if (m.data !== n.data) m.data = n.data;
    } else a.insertBefore(n, at);
  }
  while (at) { const x = at.nextSibling; at.remove(); at = x; }
}
function paint(el, html) { const s = flat(html); if (el._s === s) return; el._s = s; const t = el.cloneNode(false); t.innerHTML = s; morph(el, t); }
const P = { send: 'M4 11.5L20 4l-6 16-3-6.5zM11 13.5L20 4', cloud: 'M7 18.5h10.5a4 4 0 0 0 .4-7.98A6 6 0 0 0 6.3 9.6 4.5 4.5 0 0 0 7 18.5z', flame: 'M12 3c.5 3.5 5 5.5 5 10.5a5 5 0 01-10 0c0-2.4 1.2-3.9 2.3-5 .2 1.9 1.1 3 2.2 3 .3-3-.4-5.8.5-8.5z', doc: 'M7 3h7l5 5v13H7zM14 3v5h5M10 12.5h6M10 16.5h6', db: 'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3', down: 'M12 4v11M7 10l5 5 5-5M5 20h14', up: 'M12 16V5M7 10l5-5 5 5M5 20h14', f_cup: 'M4.5 9.5h12v4.5a5 5 0 01-5 5h-2a5 5 0 01-5-5zM16.5 11h1.3a2.6 2.6 0 010 5.2h-1.9M8.2 3.2c-.9 1 .9 2.1 0 3.2M11.8 3.2c-.9 1 .9 2.1 0 3.2M3.5 21.5h15', f_glass: 'M6.5 7.5h11l-1.6 12.2a2 2 0 01-2 1.8h-3.8a2 2 0 01-2-1.8zM7.1 12h9.8M13.5 7.5l1.6-5h2.4M10 15.5l.01 0M13.6 17.2l.01 0', f_samosa: 'M12 4.2c3.2 3.6 6.6 8.4 7.6 12.4.3 1.2-.6 2.2-1.9 2.2H6.3c-1.3 0-2.2-1-1.9-2.2C5.4 12.6 8.8 7.8 12 4.2zM12 4.2v14.6M8.6 13.4l-1 2M15.4 13.4l1 2M3 21.3h18', f_skewer: 'M3 21l3.2-3.2M17.8 6.2L21 3M8.6 11.2l4.2 4.2-2.6 2.6-4.2-4.2zM12.6 7.2l4.2 4.2-2.6 2.6-4.2-4.2zM5 4.5c1.2 1.3-.6 2.5.6 3.8M8.2 3c1.2 1.3-.6 2.5.6 3.8', f_bowl: 'M3 11.5h18a9 7 0 01-18 0zM1.6 11.5H3M21 11.5h1.4M8.5 20.5h7M9 3.5c-.9 1 .9 2.1 0 3.2M12.5 3.5c-.9 1 .9 2.1 0 3.2M16 3.5c-.9 1 .9 2.1 0 3.2', f_pot: 'M5.5 11h13l-.8 6.2a3.8 3.8 0 01-3.8 3.3h-3.8a3.8 3.8 0 01-3.8-3.3zM4 11h16M7 11a5 4.2 0 0110 0M11 6.2h2M3.5 13.5H5.4M18.6 13.5h1.9', f_naan: 'M6.2 19.6C2.8 16.3 4.4 6.2 12.6 3.6c4.6 1.9 7.7 8.6 4.2 13.4-2.6 3.5-7.8 5.1-10.6 2.6zM10 11l.01 0M13.4 8.4l.01 0M14.2 13.6l.01 0M10.6 15.8l.01 0', f_pizza: 'M12 21.2L3.4 6.8a17 17 0 0117.2 0zM5.4 10.2a13.2 13.2 0 0113.2 0M10.4 12.6a1.1 1.1 0 102.2 0 1.1 1.1 0 10-2.2 0M13.6 15.6l.01 0M14.4 11.4l.01 0', f_scoop: 'M6.8 10.2a5.2 5.2 0 0110.4 0zM6.8 10.2L12 21.4l5.2-11.2M9 13.2l5.6 3.2M15 13.2l-5.6 3.2M12 5V3.2', f_soup: 'M3 12.5h18a9 6.5 0 01-18 0zM8.5 20h7M15.5 9.5l5-6.5M9.2 4.2c-.9 1 .9 2.1 0 3.2', f_plate: 'M12 19a7 7 0 100-14 7 7 0 000 14zM12 15.2a3.2 3.2 0 100-6.4 3.2 3.2 0 000 6.4zM2 4v5.2a1.6 1.6 0 003.2 0V4M3.6 10.8V20M21.6 20V4c-1.8 1.2-2.6 3.6-2.6 7.6h2.6', guest: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 21a7.5 7.5 0 0115 0M18 8.5l1.2 1.2L21.5 7.4', wa: 'M4 20l1.3-4A8 8 0 1112 20a8 8 0 01-4-1.1zM9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.5-2-1-1 1c-1-.5-2-1.5-2.5-2.5l1-1-1-2z', sms: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5', grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3', cutlery: 'M7 3v18M4 3v5a3 3 0 006 0V3M17 21V3c-2 1-3 4-3 9h3', store: 'M4 10l1.5-6h13L20 10M4 10h16v10H4zM10 20v-5h4v5', table: 'M3 9h18M5 9v10M19 9v10M7 9V6h10v3', key: 'M15 14a5 5 0 10-4.6-3L3 18.4V21h3v-2h2v-2h2l1.4-1.4A5 5 0 0015 14zM16 8h.01', chart: 'M4 20V11M10 20V5M16 20v-6M3 20h18', clock: 'M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z', gear: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8', back: 'M15 5l-7 7 7 7', search: 'M11 4a7 7 0 105 12l5 5M11 4a7 7 0 015 12', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', x: 'M6 6l12 12M18 6L6 18', note: 'M4 20l1-4L16 5l3 3L8 19z', people: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 010 6M17 14c3 .5 4 3 4 6', lock: 'M6 11h12v9H6zM9 11V8a3 3 0 016 0v3', bell: 'M6 17V11a6 6 0 0112 0v6l2 2H4zM10 21h4', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z', bag: 'M5 8h14l1 12H4zM9 8V6a3 3 0 016 0v2', check: 'M5 13l4 4L19 7', undo: 'M8 5L4 9l4 4M4 9h10a6 6 0 010 12h-3', move: 'M4 8h15l-4-4M20 16H5l4 4', off: 'M12 4a8 8 0 100 16 8 8 0 000-16zM6.5 6.5l11 11', sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11', mute: 'M4 9v6h4l5 4V5L8 9zM17 9.5l5 5M22 9.5l-5 5', del: 'M9 5h11v14H9l-6-7zM12 9.5l5 5M17 9.5l-5 5', split: 'M8.5 11a3.2 3.2 0 100-6.4 3.2 3.2 0 000 6.4zM3 20c0-3.7 2.6-5.6 5.5-5.6s5.5 1.9 5.5 5.6M18.5 8.5v7M15 12h7' };
P.chevron = 'M9 5l7 7-7 7';
Object.assign(P, { door: 'M6 21V3h12v18M3 21h18M14.5 12h.01', out: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', leaf: 'M5 20c0-9 6-15 15-15 0 9-6 15-15 15zM5 20l8-8', wash: 'M8 7a2 2 0 100-4 2 2 0 000 4zM16 7a2 2 0 100-4 2 2 0 000 4zM6 21v-6H4.5L6 9h4l1.5 6H10v6M14 21V9h4v12', star: 'M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z', stairs: 'M3 20h5v-5h5v-5h5V5h3', rotate: 'M20 12a8 8 0 11-2.3-5.7M20 4v4h-4', map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14', wand: 'M4 20L15 9M14 4v3M19 9h-3M17.5 5.5l-2 2M9.5 4.5l.01 0M19.5 14.5l.01 0', edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4' });
const ic = n => raw(`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`);
const veg = v => raw(`<i class="veg ${v}" role="img" aria-label="${{ v: 'Vegetarian', n: 'Non-vegetarian', e: 'Contains egg' }[v]}"></i>`);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('pos.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('pos.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
let ac; const wake = () => { const p = ac.resume(); if (p && p.catch) p.catch(() => {}); };   // old Safari returns no promise
function beep(notes) {
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') wake(); notes.forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .17; o.frequency.value = f; o.type = 'triangle'; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.5, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .32); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .34); }); } catch { /* no audio */ }
}
// iPads and iPhones only allow sound that was switched on during a tap, so the kitchen chime is unlocked at the first tap
// (and again after the screen was locked). Staff screens only: the guest menu makes no sound.
for (const t of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(t, () => {
  if (typeof Host === 'undefined') return;
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'running') return;
    wake(); const s = ac.createBufferSource(); s.buffer = ac.createBuffer(1, 1, 22050); s.connect(ac.destination); s.start(0); } catch { /* no audio */ }
}, true);
let toastT; function toast(msg, kind, act) {
  const k = kind === true ? 'bad' : kind || '', mark = { ok: 'check', ready: 'check', sent: 'bell', bad: 'x' }[k];
  const el = document.getElementById('toast'); clearTimeout(toastT); el.className = ''; void el.offsetWidth;   // restart the pop when a second toast replaces the first
  el.className = 'on ' + k; paint(el, h`${mark ? h`<i class="tmark">${ic(mark)}</i>` : ''}<span>${msg}</span>${act && h`<button data-do="toastAct">${act[0]}</button>`}`); toast.act = act && act[1];
  toastT = setTimeout(() => { el.className = ''; toast.act = null; }, act ? 8000 : k === 'bad' ? 6000 : 2800);
}
