// read only: compact dump of saved wines. node d.js "name regex" [per row]
const { db } = require('/opt/render/project/src/backend/firebase');
(async () => {
  const [, , re, n = 3] = process.argv; const rs = (await db.collection('restaurants').get()).docs.filter((r) => new RegExp(re, 'i').test(r.data().name));
  for (const r of rs) {
    const ws = (await r.ref.collection('wines').get()).docs.map((d) => { const w = d.data(); return `${d.id.slice(0, 4)} ${(w.producer || '').slice(0, 20)}/${(w.varietal || '').slice(0, 22)} ${w.year || '-'} b${w.price || 0}${w.glassPrice ? ' g' + w.glassPrice : ''} ${(w.type || '').slice(0, 2)}`; }).sort((a, b) => a.slice(5).localeCompare(b.slice(5)));
    const W = Math.floor(198 / n); console.log('##', r.data().name, r.id, ws.length, 'sync', r.data().lastMenuSyncAt ? r.data().lastMenuSyncAt.toDate().toISOString() : '');
    for (let i = 0; i < ws.length; i += +n) console.log(ws.slice(i, i + +n).map((x) => x.slice(0, W - 1).padEnd(W)).join('').trimEnd());
  }
  process.exit(0);
})();
