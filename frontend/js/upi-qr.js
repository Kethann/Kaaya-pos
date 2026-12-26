/* QR code maker for UPI payments: text in, SVG out. Byte mode, error level M, versions 1 to 10. Works offline. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.QR = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SPEC = [0, [10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27], [18, 4, 31], [22, 2, 38, 2], [22, 3, 36, 2], [26, 4, 43, 1]];   // [check bytes, blocks, data bytes, longer blocks]
  const ALIGN = [0, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const exp = [], log = []; for (let i = 0, x = 1; i < 255; i++) { exp[i] = x; log[x] = i; x <<= 1; if (x > 255) x ^= 285; }
  const mul = (a, b) => a && b ? exp[(log[a] + log[b]) % 255] : 0;
  function check(data, n) {
    let g = [1]; for (let i = 0; i < n; i++) { const h = Array(g.length + 1).fill(0); g.forEach((c, j) => { h[j] ^= c; h[j + 1] ^= mul(c, exp[i]); }); g = h; }
    const r = data.concat(Array(n).fill(0)); for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) g.forEach((c, j) => { r[i + j] ^= mul(c, f); }); } return r.slice(data.length);
  }
  const bch = (v, poly, n) => { let r = v << n; const top = Math.floor(Math.log2(poly)); while (r && Math.floor(Math.log2(r)) >= top) r ^= poly << (Math.floor(Math.log2(r)) - top); return v << n | r; };
  const MASK = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2, (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];
  function matrix(str) {
    const bytes = [...new TextEncoder().encode(str)]; let v = 1, cap;
    for (; v <= 10; v++) { const [, b, d, l = 0] = SPEC[v]; cap = b * d + l * (d + 1); if (bytes.length + (v > 9 ? 3 : 2) <= cap) break; } if (v > 10) throw new Error('Too long for a QR code');
    let bits = '0100' + bytes.length.toString(2).padStart(v > 9 ? 16 : 8, '0') + bytes.map(b => b.toString(2).padStart(8, '0')).join(''); bits += '0'.repeat(Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits += '0';
    const data = bits.match(/.{8}/g).map(b => parseInt(b, 2)); for (let i = 0; data.length < cap; i++) data.push(i % 2 ? 17 : 236);
    const [ec, b, d, l = 0] = SPEC[v], blocks = []; let at = 0; for (let i = 0; i < b + l; i++) { const n = i < b ? d : d + 1; blocks.push(data.slice(at, at += n)); }
    const checks = blocks.map(x => check(x, ec)), out = []; for (let i = 0; i <= d; i++) blocks.forEach(x => { if (i < x.length) out.push(x[i]); }); for (let i = 0; i < ec; i++) checks.forEach(x => out.push(x[i]));
    const n = 17 + 4 * v, M = Array.from({ length: n }, () => Array(n).fill(null)), box = (r, c, s, f) => { for (let i = 0; i < s; i++) for (let j = 0; j < s; j++) if (M[r + i] && r + i >= 0 && c + j >= 0 && c + j < n) M[r + i][c + j] = f(i, j); };
    for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) box(r - 1, c - 1, 9, (i, j) => { const k = Math.max(Math.abs(i - 4), Math.abs(j - 4)); return k === 3 || k < 2 ? 1 : 0; });
    for (const r of ALIGN[v]) for (const c of ALIGN[v]) if (M[r][c] === null) box(r - 2, c - 2, 5, (i, j) => Math.max(Math.abs(i - 2), Math.abs(j - 2)) === 1 ? 0 : 1);
    for (let i = 8; i < n - 8; i++) { M[6][i] = M[i][6] = i % 2 ? 0 : 1; }
    M[n - 8][8] = 1; const fmt = (T, bits) => { for (let i = 0; i < 15; i++) { const x = bits >> i & 1; if (i < 6) T[i][8] = x; else if (i < 8) T[i + 1][8] = x; else T[n - 15 + i][8] = x; if (i < 8) T[8][n - 1 - i] = x; else if (i < 9) T[8][7] = x; else T[8][14 - i] = x; } T[n - 8][8] = 1; }; fmt(M, 0);
    if (v > 6) { const w = bch(v, 7973, 12); for (let i = 0; i < 18; i++) { const x = w >> i & 1; M[Math.floor(i / 3)][i % 3 + n - 11] = x; M[i % 3 + n - 11][Math.floor(i / 3)] = x; } }
    const free = M.map(r => r.map(x => x === null)), stream = out.map(x => x.toString(2).padStart(8, '0')).join(''); let k = 0, up = true;
    for (let c = n - 1; c > 0; c -= 2) { if (c === 6) c--; for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (const x of [c, c - 1]) if (free[r][x]) M[r][x] = Number(stream[k++] || 0); } up = !up; }
    let best = null, low = Infinity;
    MASK.forEach((f, m) => { const T = M.map((r, i) => r.map((x, j) => free[i][j] && f(i, j) === 0 ? x ^ 1 : x)); fmt(T, bch(m, 1335, 10) ^ 21522); const s = score(T, n); if (s < low) { low = s; best = T; } }); return best;
  }
  function score(T, n) {
    let s = 0, dark = 0; const lines = [...T, ...T[0].map((_, c) => T.map(r => r[c]))].map(r => r.join(''));
    for (const l of lines) { for (const m of l.match(/0{5,}|1{5,}/g) || []) s += m.length - 2; for (const p of ['10111010000', '00001011101']) { let i = -1; while ((i = l.indexOf(p, i + 1)) >= 0) s += 40; } }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { dark += T[r][c]; if (r && c && T[r][c] === T[r - 1][c] && T[r][c] === T[r][c - 1] && T[r][c] === T[r - 1][c - 1]) s += 3; } return s + Math.floor(Math.abs(dark / n / n * 100 - 50) / 5) * 10;
  }
  function svg(str) { const m = matrix(str), n = m.length + 8; let d = ''; m.forEach((r, i) => r.forEach((x, j) => { if (x) d += `M${j + 4} ${i + 4}h1v1h-1z`; })); return `<svg class="qr" viewBox="0 0 ${n} ${n}" role="img" aria-label="UPI payment QR code" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path fill="#000" d="${d}"/></svg>`; }
  const upi = (s, paise, ref) => 'upi://pay?' + Object.entries({ pa: s.upi, pn: s.name.slice(0, 40), am: (paise / 100).toFixed(2), cu: 'INR', tn: ref }).map(([k, v]) => k + '=' + encodeURIComponent(v).replace(/%40/g, '@')).join('&');
  return { matrix, svg, upi };
});
