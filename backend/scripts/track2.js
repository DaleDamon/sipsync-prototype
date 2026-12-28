// read only: shape of recent guest visits, and whether new accounts get linked. No names, numbers or ids are printed.
const R = '/opt/render/project/src/backend/'; const { db } = require(R + 'firebase'); const { chicago } = require(R + 'utils/chicagoTime');
const at = (t) => (t?.toDate ? t.toDate() : t ? new Date(t) : null);
(async () => {
  const G = (await db.collection('guest_events').get()).docs.map((d) => ({ ...d.data(), d: at(d.data().timestamp) })).filter((e) => e.d); const by = {}; G.forEach((e) => (by[e.visitorId] = by[e.visitorId] || []).push(e));
  const since = new Date('2026-12-28T06:00:00Z'); const T = Object.values(by).filter((v) => v.every((e) => e.d >= since)); const sig = {}; const hr = {}; const rest = {};
  T.forEach((v) => { v.sort((a, b) => a.d - b.d); const k = [...new Set(v.map((e) => e.eventType))].sort().join('+'); sig[k] = (sig[k] || 0) + 1; hr[chicago(v[0].d).time.slice(0, 5)] = (hr[chicago(v[0].d).time.slice(0, 5)] || 0) + 1; v.filter((e) => e.eventType === 'restaurant_view').forEach((e) => { rest[e.restaurantId] = (rest[e.restaurantId] || 0) + 1; }); });
  console.log('devices first seen today', T.length, JSON.stringify(sig)); console.log('start times', JSON.stringify(Object.fromEntries(Object.entries(hr).sort()))); console.log('restaurants opened', Object.keys(rest).length, 'max per restaurant', Math.max(0, ...Object.values(rest))); console.log('seconds active', T.map((v) => Math.round((v[v.length - 1].d - v[0].d) / 1000)).sort((a, b) => a - b).join(' '));
  const U = (await db.collection('users').get()).docs; const L = (await db.collection('visitor_links').get()).docs.map((d) => ({ ...d.data(), l: at(d.data().linkedAt) })); const recent = U.filter((d) => { const c = at(d.data().createdAt); return c && c >= new Date('2026-12-15'); });
  console.log('accounts since Dec 15', recent.map((d) => { const c = at(d.data().createdAt); const l = L.find((x) => x.userId === d.id); return chicago(c).day + ' linked:' + (l ? Math.round((l.l - c) / 60000) + 'min' : 'no'); }).join('; ')); console.log('links', L.map((l) => chicago(l.l).day + ' ' + l.newAccount).join('; '));
  process.exit(0);
})().catch((e) => { console.log('STOPPED', e.message); process.exit(1); });
