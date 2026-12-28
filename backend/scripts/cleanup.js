// Deletes the guest events a bot left on Dec 28, and marks the owner's own use. Prints counts only.
// node cleanup.js <last 4 digits of the owner's number> [apply]
const R = '/opt/render/project/src/backend/'; const { db } = require(R + 'firebase'); const { chicago } = require(R + 'utils/chicagoTime');
const at = (t) => (t?.toDate ? t.toDate() : t ? new Date(t) : null); const [last4, mode] = process.argv.slice(2);
(async () => {
  const G = (await db.collection('guest_events').get()).docs.map((d) => ({ ref: d.ref, ...d.data(), d: at(d.data().timestamp) })).filter((e) => e.d);
  const E = (await db.collection('events').get()).docs.map((d) => d.data()); const L = Object.fromEntries((await db.collection('visitor_links').get()).docs.map((d) => [d.id, d.data().userId]));
  const by = {}; G.forEach((e) => (by[e.visitorId] = by[e.visitorId] || []).push(e));
  const day = (d) => chicago(d).day; const hm = (d) => chicago(d).time.slice(0, 5);
  const bots = Object.entries(by).filter(([id, v]) => { const t = v.map((e) => +e.d);
    return !L[id] && v.every((e) => day(e.d) === '2026-12-28' && hm(e.d) >= '07:50' && hm(e.d) <= '08:50' && !e.source && !e.signedIn)
      && Math.max(...t) - Math.min(...t) <= 5000 && v.map((e) => e.eventType).sort().join() === 'pairing_result_viewed,restaurant_view,visit' && new Set(v.map((e) => e.restaurantId).filter(Boolean)).size === 1; });
  const botEvents = bots.flatMap(([, v]) => v); const botIds = new Set(bots.map(([id]) => id));
  console.log('BOT devices', bots.length, 'events', botEvents.length, 'restaurants', new Set(botEvents.map((e) => e.restaurantId).filter(Boolean)).size);
  const near = Object.entries(by).filter(([id, v]) => !botIds.has(id) && v.some((e) => day(e.d) === '2026-12-28')); console.log('other devices today, kept', near.length);
  const botRest = new Set(botEvents.map((e) => e.restaurantId).filter(Boolean));
  near.forEach(([id, v]) => { v.sort((a, b) => a.d - b.d); console.log('  ', chicago(v[0].d).day.slice(5), chicago(v[0].d).time, 'secs', Math.round((v[v.length - 1].d - v[0].d) / 1000), v.slice(0, 4).map((e) => e.eventType.slice(0, 12)).join('+'), 'n', v.length, 'linked', !!L[id], 'signedIn', v.some((e) => e.signedIn), 'restaurants not opened by the bot', new Set(v.map((e) => e.restaurantId).filter((r) => r && !botRest.has(r))).size); });
  const recent = E.filter((e) => at(e.timestamp) >= new Date('2026-11-28')); const n = {}; recent.forEach((e) => { n[e.userId] = (n[e.userId] || 0) + 1; }); const [topId, topN] = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  const me = (await db.collection('users').get()).docs.filter((d) => d.id.endsWith(last4)); console.log('OWNER accounts found', me.length, '| is the busiest account', me[0]?.id === topId, topN + '/' + recent.length);
  const lead = near.filter(([id, v]) => !L[id] && v.length === 1 && v[0].eventType === 'visit' && !v[0].source && !v[0].signedIn && hm(v[0].d) >= '07:56' && hm(v[0].d) <= '07:57').flatMap(([, v]) => v);
  console.log('bot opening hits, excluded not deleted', lead.length);
  if (bots.length !== 119 || lead.length !== 4) throw new Error('counts are not the approved ones');
  if (me.length !== 1) throw new Error('owner not unique');
  const mine = new Set(E.filter((e) => e.userId === me[0].id).map((e) => e.sessionId).filter(Boolean));
  const myDev = new Set(G.filter((e) => L[e.visitorId] === me[0].id || mine.has(e.sessionId)).map((e) => e.visitorId)); const toMark = G.filter((e) => myDev.has(e.visitorId) && !botIds.has(e.visitorId));
  console.log('OWNER devices', myDev.size, 'events to mark', toMark.length, 'visits', toMark.filter((e) => e.eventType === 'visit').length);
  const rest = G.filter((e) => !botIds.has(e.visitorId) && !lead.includes(e) && !myDev.has(e.visitorId) && e.eventType === 'visit'); console.log('LEFT visits', rest.length, 'devices', new Set(rest.map((e) => e.visitorId)).size);
  if (mode === 'apply') {
    const run = async (list, f) => { for (let i = 0; i < list.length; i += 400) { const b = db.batch(); list.slice(i, i + 400).forEach((e) => f(b, e)); await b.commit(); } };
    await run(botEvents, (b, e) => b.delete(e.ref)); await run([...toMark, ...lead], (b, e) => b.update(e.ref, { team: true })); await me[0].ref.update({ excludeFromStats: true });
    console.log('APPLIED. guest events now', (await db.collection('guest_events').count().get()).data().count, 'was', G.length);
  } else console.log('dry run');
  process.exit(0);
})().catch((e) => { console.log('STOPPED', e.message); process.exit(1); });
