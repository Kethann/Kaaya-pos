/* The customer menu. Used on the public /menu page and inside the POS as a preview. */
'use strict';
const GuestMenu = m => {
  const inr = n => '₹' + n.toLocaleString('en-IN'), count = m.categories.reduce((t, c) => t + c.items.length, 0);
  return h`<div class="gm"><header><small>Menu</small><h1>${m.restaurant}</h1><p>${m.gstPercent && !m.gstIncluded ? `Prices in rupees. ${m.gstPercent}% GST is added to the bill.` : 'Prices in rupees, all taxes included.'}</p></header>
<nav aria-label="Menu sections">${m.categories.map(c => h`<button data-do="jump:${c.id}" data-sec="${c.id}">${c.name}</button>`)}</nav>
${m.categories.map(c => h`<section data-k="${c.id}" id="gm-${c.id}"><h2>${c.name}</h2>${c.items.map(i => h`<article data-k="${i.id}" class="${i.soldOut ? 'so' : ''}"><div class="tx"><div class="t"><h3>${veg({ veg: 'v', nonveg: 'n', egg: 'e' }[i.type])}<span>${i.name}</span></h3><i aria-hidden="true"></i><b class="num">${i.soldOut ? 'Sold out' : inr(i.price)}</b></div>${i.description ? h`<p>${i.description}</p>` : ''}${i.choices.map(g => h`<p class="ch">${g.name}: ${g.options.map(o => o.name + (o.extra ? ` +${inr(o.extra)}` : '')).join(' · ')}</p>`)}</div>${i.photo ? h`<img src="${i.photo}" alt="" loading="lazy">` : ''}</article>`)}</section>`)}
${count ? '' : h`<p class="gm-empty">The menu is being updated. Ask your server.</p>`}<footer>Ask your server about allergies.</footer></div>`;
};
