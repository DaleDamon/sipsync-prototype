const S = JSON.parse(require('fs').readFileSync('/tmp/sz2.json')); const o = [], n = [];
const cl = (t) => t.replace(/\s+/g, ' ').trim();
S.forEach((s, i) => { const p = s.l.split('\u23ce').map(cl); const w = s.t.replace(/Cabernet Sauvignon/g, 'CS').replace(/Pinot Noir/g, 'PN').replace(/Chardonnay/g, 'Ch').slice(-44); (s.how === 'own' ? o : n).push(`${i} ${s.N.replace('The ', '').slice(0, 7)} ${s.size}${s.how === 'own' ? '' : s.how[0].toUpperCase()} ${w} | ${(p[0] || '').slice(-28)} _ ${(p[1] || '').slice(0, 78)} _ ${(p[2] || '').slice(0, 28)}`); });
require('fs').writeFileSync('/tmp/so', o.join('\n')); require('fs').writeFileSync('/tmp/sn', n.join('\n'));
