/* The public /menu page: loads the menu from the counter computer and keeps the section bar in step with the scroll. */
'use strict';
{
  let spy;
  const mark = id => document.querySelectorAll('.gm nav button').forEach(b => { const on = b.dataset.sec === id; b.classList.toggle('on', on); if (on) b.scrollIntoView({ block: 'nearest', inline: 'center' }); });
  const watch = () => {                                     // the section bar follows the scroll
    if (spy) spy.disconnect(); if (!('IntersectionObserver' in window)) return;
    spy = new IntersectionObserver(es => { const top = es.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (top) mark(top.target.id.slice(3)); }, { rootMargin: '-70px 0px -65% 0px' });
    document.querySelectorAll('.gm section').forEach(s => spy.observe(s));
  };
  const load = async () => { try { const r = await fetch('/api/menu'); if (r.ok) { const m = await r.json(); document.title = m.restaurant + ' menu'; paint(document.getElementById('app'), GuestMenu(m)); watch(); } } catch { /* keep the last menu on screen */ } };
  document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (!b) return; const id = b.dataset.do.split(':')[1], s = document.getElementById('gm-' + id); if (s) { s.scrollIntoView({ block: 'start', behavior: 'smooth' }); mark(id); } });
  load(); setInterval(load, 15000);
}
