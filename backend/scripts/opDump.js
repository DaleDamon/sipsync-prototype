// One-off: print Ocean Prime's list, several wines a line.
const { db } = require('/opt/render/project/src/backend/firebase');
db.collection('restaurants').doc('cQJKtSc4CAWNIFEE4zOd').collection('wines').get().then((s) => {
  const from = Number(process.argv[2] || 0); const n = 125;
  const l = s.docs.map((d) => { const w = d.data(); return [w.type, w.producer, w.varietal, w.region, w.year, 'b' + w.price, w.glassPrice ? 'g' + w.glassPrice : ''].join('|') + '#' + d.id.slice(0, 4); }).sort();
  const p = l.slice(from, from + n); console.log('N' + l.length);
  for (let i = 0; i < p.length; i += 4) console.log(p.slice(i, i + 4).join(' ;; '));
  console.log('END' + 'LIST'); process.exit();
});
