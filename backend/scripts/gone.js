// read only, offline: menu lines with a price where no saved wine has both a matching word and that price nearby
const fsx = require('fs'); const { layouts } = require('/tmp/lcs.js');
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ø/g, 'o').replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl');
const nums = (s) => (fold(s).match(/\d[\d,]*(?:\.\d\d)?/g) || []).map((x) => parseFloat(x.replace(/,/g, '')));
const D = {}; for (const f of fsx.readdirSync('/tmp/tx')) { const d = JSON.parse(fsx.readFileSync('/tmp/tx/' + f)); D[d.name] = d; }
let cur = null; const out = []; const tally = {};
for (const ln of fsx.readFileSync('/tmp/fin.txt', 'utf8').split('\n')) { const h = ln.match(/^## (.*?) \| s/); if (h) { cur = D[h[1]]; continue; } const m = ln.match(/^ X (.{5}) (.*) \/\/ (.*)$/); if (!m || !cur || /^(Rose Mary|Siena|Kinzie|Ema|Cira|Summer|Ocean|Cafe Ba)/.test(cur.name)) continue;
  let win = null; for (const F of cur.files) { if (String(F.at).slice(5, 10) !== m[1]) continue; for (const pg of F.pages) { const L = layouts(pg)[0].lines.concat(layouts(pg)[1].lines); const i = L.findIndex((t) => t.startsWith(m[3].slice(0, 60))); if (i >= 0 && !win) win = [L[i - 1] || '', L[i], L[i + 1] || '', L[i + 2] || '']; } }
  const L = win || [m[2], m[3], '', '']; const z = fold(L.slice(0, 3).join(' ')); const j = z.replace(/[^a-z]/g, ''); const own = nums(L[1]).filter((x) => x > 9 && !(x > 1899 && x < 2031)); const pr = own.length ? [...own, ...nums(L[2])] : [...nums(L[2]), ...nums(L[3]), ...nums(L[0])];
  const tok = (w) => fold(w.producer + ' ' + w.varietal).split(/[^a-z0-9]+/).filter((x) => x.length > 3 && !/^(blend|chateau|domaine|estate|vineyards?|cellars?|wines?|family|pinot|noir|chardonnay|cabernet|sauvignon|blanc|rouge|brut|white|proprietary|champagne)$/.test(x));
  const hit = cur.wines.filter((w) => tok(w).some((x) => j.includes(x))); const ok = hit.filter((w) => pr.includes(w.price) || pr.includes(w.glassPrice)); if (ok.length) continue;
  const near = cur.wines.filter((w) => fold(w.producer).split(/[^a-z0-9]+/).some((x) => x.length > 3 && !/^(blend|chateau|domaine|estate|vineyards?|cellars?|wines?|family)$/.test(x) && fold(L[1]).replace(/[^a-z]/g, '').includes(x)));
  tally[cur.name] = (tally[cur.name] || 0) + 1; out.push(`${cur.name.slice(0, 9)} ${L[1].slice(0, 95)}${own.length ? '' : ' / ' + L[2].slice(0, 40)} <> ${near.slice(0, 5).map((w) => `${w.varietal.slice(0, 12)} ${w.year} ${w.price}${w.glassPrice ? 'g' + w.glassPrice : ''}`).join('; ')}`); }
fsx.writeFileSync('/tmp/gone.txt', out.join('\n')); console.log(out.length, JSON.stringify(tally));
