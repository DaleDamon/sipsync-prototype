// read only: totals of what the statistics collections hold. No names, numbers or ids are printed.
const R = '/opt/render/project/src/backend/'; const { db } = require(R + 'firebase'); const { chicago } = require(R + 'utils/chicagoTime');
const at = (t) => (t?.toDate ? t.toDate() : t ? new Date(t) : null); const day = (t) => { const d = at(t); return d ? chicago(d).day : '?'; };
const top = (o, n = 40) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map((e) => e.join(' ')).join(', ');
(async () => {
  const cols = (await db.listCollections()).map((c) => c.id); const sz = {}; for (const c of cols) sz[c] = (await db.collection(c).count().get()).data().count; console.log('COLLECTIONS', top(sz));
  const G = (await db.collection('guest_events').get()).docs.map((d) => d.data()); const E = (await db.collection('events').get()).docs.map((d) => d.data()); const L = (await db.collection('visitor_links').get()).docs; const U = (await db.collection('users').get()).docs;
  const count = (a, f) => a.reduce((o, x) => { const k = f(x); if (k != null) o[k] = (o[k] || 0) + 1; return o; }, {});
  console.log('GUEST', top(count(G, (e) => e.eventType)), '| first', G.map((e) => day(e.timestamp)).sort()[0], 'ids', new Set(G.map((e) => e.visitorId)).size);
  const recent = (e) => day(e.timestamp) >= '2026-11-28'; console.log('USER all', top(count(E, (e) => e.eventType))); console.log('USER 30d', top(count(E.filter(recent), (e) => e.eventType)), '| people', new Set(E.filter(recent).map((e) => e.userId)).size);
  const V = G.filter((e) => e.eventType === 'visit'); console.log('VISITS', V.length, 'devices', new Set(V.map((e) => e.visitorId)).size, 'signedIn', V.filter((e) => e.signedIn).length); console.log(' source', top(count(V, (e) => (e.source || 'direct') + (e.campaign ? '/' + e.campaign : '')))); console.log(' per day', JSON.stringify(count(V, (e) => day(e.timestamp))));
  const per = Object.values(count(V, (e) => e.visitorId)).sort((a, b) => b - a); console.log(' visits per device', per.slice(0, 15).join(' '));
  const mine = Object.values(count(E.filter(recent), (e) => e.userId)).sort((a, b) => b - a); console.log(' events per account 30d', mine.join(' '));
  console.log('PROMPTS', top(count(G.filter((e) => e.eventType === 'signin_prompt_shown'), (e) => e.context))); console.log('LINKS', L.length, 'new', L.filter((d) => d.data().newAccount).length, '| USERS', U.length, 'by month', JSON.stringify(count(U, (d) => day(d.data().createdAt).slice(0, 7))));
  console.log('restaurant views 30d: guest', G.filter((e) => e.eventType === 'restaurant_view' && recent(e)).length, 'signed in', E.filter((e) => e.eventType === 'restaurant_view' && recent(e)).length);
  for (const c of cols.filter((c) => /search|error|table|feedback|sms|verif/i.test(c))) { const s = await db.collection(c).limit(300).get(); console.log(c, s.size, 'fields', [...new Set(s.docs.flatMap((d) => Object.keys(d.data())))].join(',')); if (/search/i.test(c)) { const f = Object.keys(s.docs[0]?.data() || {}).find((k) => /time|at$/i.test(k)); console.log('  days', JSON.stringify(count(s.docs, (d) => day(d.data()[f])))); } }
  process.exit(0);
})().catch((e) => { console.log('STOPPED', e.message); process.exit(1); });
