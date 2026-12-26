// read only: full records whose producer matches. node show.js rid "producer regex"
const { db } = require('/opt/render/project/src/backend/firebase');
(async () => { const s = await db.collection(`restaurants/${process.argv[2]}/wines`).get(); const r = await db.doc(`restaurants/${process.argv[2]}`).get(); console.log(r.data().name, 'wineCount', r.data().wineCount, 'actual', s.size);
  s.docs.filter((d) => new RegExp(process.argv[3], 'i').test(d.data().producer)).forEach((d) => { const w = d.data(); delete w.updatedAt; delete w.createdAt; console.log(d.id, JSON.stringify(w)); }); process.exit(0); })();
