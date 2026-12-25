// One-off, read only: how each restaurant's list was loaded.
const { db } = require('/opt/render/project/src/backend/firebase');
const day = (t) => { const d = t && (t.toDate ? t.toDate() : new Date(t)); return d && !isNaN(d) ? d.toISOString().slice(2, 10) : '-'; };
(async () => {
  const rs = await db.collection('restaurants').get(); const out = [];
  for (const r of rs.docs) {
    const [w, h, l] = await Promise.all([r.ref.collection('wines').select('createdAt', 'updatedAt').get(), r.ref.collection('uploadHistory').get(),
      db.collection('wine_history').where('restaurantId', '==', r.id).select('source').get()]);
    const c = {}; w.docs.forEach((d) => { const k = day(d.data().createdAt); c[k] = (c[k] || 0) + 1; });
    const made = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => k + 'x' + n).join(',');
    const ups = h.docs.map((d) => d.data()).sort((a, b) => (day(a.createdAt) < day(b.createdAt) ? 1 : -1)).slice(0, 3).map((u) => day(u.createdAt) + ':' + (u.method || u.uploadMethod || u.type || '?') + ':' + u.wineCount).join(',');
    const s = {}; l.docs.forEach((d) => { s[d.data().source] = (s[d.data().source] || 0) + 1; });
    out.push([(r.data().name || '').slice(0, 20), w.size, 'S' + day(r.data().lastMenuSyncAt), 'W' + made, 'U' + (ups || 'none'), Object.keys(s).join('+')].join('|'));
  }
  out.sort(); const from = Number(process.argv[2] || 0); const p = out.slice(from, from + 60);
  if (process.argv[2] === 'x') { const s = (await db.collectionGroup('uploadHistory').get()).docs.map((d) => d.data()); console.log(s.length, JSON.stringify(Object.keys(s[0] || {}))); console.log(JSON.stringify(s[0]).slice(0, 600)); }
  for (let i = 0; i < p.length; i += 2) console.log(p.slice(i, i + 2).join(' ;; '));
  console.log('HOW' + 'DONE'); process.exit(0);
})().catch((e) => { console.log('ERR', e.message, 'HOW' + 'DONE'); process.exit(1); });
