// read only: today's scripted changes per restaurant and batch, checked against the saved wines
const R = '/opt/render/project/src/backend/'; const { db } = require(R + 'firebase'); const { bottleSize } = require(R + 'utils/wineIdentity');
(async () => { const N = {}, C = {}; (await db.collection('restaurants').get()).docs.forEach((d) => { N[d.id] = d.data().name; C[d.id] = d.data().wineCount; });
  const H = (await db.collection('wine_history').where('at', '>=', new Date('2026-12-27T15:00:00Z')).get()).docs.map((d) => d.data()); const B = {}; const by = {};
  H.forEach((h) => { const k = h.batchId; B[k] = B[k] || { src: h.source, by: h.by, n: 0, first: h.at.toDate().toISOString().slice(11, 19), T: {} }; B[k].n++; const t = B[k].T[N[h.restaurantId]] = B[k].T[N[h.restaurantId]] || { added: 0, removed: 0, changed: 0 }; t[h.action]++; by[h.restaurantId] = 1; });
  for (const k in B) console.log(B[k].src, B[k].by, B[k].first, B[k].n, Object.entries(B[k].T).map(([n, t]) => `${n} +${t.added} -${t.removed} ~${t.changed}`).join('; '));
  let bad = 0; for (const id in by) { const w = await db.collection(`restaurants/${id}/wines`).get(); if (w.size !== C[id]) { bad++; console.log('COUNT', N[id], C[id], w.size); } } console.log('count mismatches', bad);
  process.exit(0); })();
