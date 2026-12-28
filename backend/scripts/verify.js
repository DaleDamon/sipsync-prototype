// Runs the statistics on the live data. Prints totals only.
// node verify.js  |  node verify.js drop-test  (removes only the utm_source=claude-test device's events)
const R = '/opt/render/project/src/backend/'; const { db } = require(R + 'firebase'); const router = require(R + 'routes/analytics');
const run = (path, query = {}) => new Promise((ok) => { const l = router.stack.find((x) => x.route?.path === path && x.route.methods.get); const res = { status(c) { this.c = c; return this; }, json(b) { ok({ code: this.c || 200, ...b }); } }; l.route.stack.at(-1).handle({ query }, res); });
(async () => {
  const src = await run('/sources'); console.log('SOURCES', src.code, JSON.stringify(src.sources)); const d = await run('/daily-uniques'); console.log('DAYS', d.code, d.days.slice(-3).map((x) => JSON.stringify(x)).join(' '));
  const f = await run('/guest-funnel'); console.log('FUNNEL', f.code, f.steps.map((s) => s.step + ' ' + s.visitors).join(', ')); const a = await run('/activation-funnel'); console.log('ACTIVATION', a.code, a.steps.map((s) => s.users).join(' '));
  const e = await run('/engagement'); console.log('ENGAGEMENT', e.code, 'users', e.uniqueUsers, 'events', e.totalEvents, 'top', e.topRestaurants.slice(0, 3).map((r) => r.name + ' ' + r.views).join(', ')); console.log(e.actions.map((x) => x.action + ' ' + x.people + '/' + x.times).join(', ')); console.log('SEARCHES', e.searches.top.length, 'nothing found', e.searches.notFound.length);
  const c = await run('/crashes'); console.log('CRASHES', c.code, JSON.stringify(c.crashes?.map((x) => [x.message, x.screen, x.browser, x.count])));
  const G = (await db.collection('guest_events').get()).docs; const mine = new Set(G.filter((g) => g.data().source === 'claude-test').map((g) => g.data().visitorId)); const t = G.filter((g) => mine.has(g.data().visitorId)); console.log('TEST', t.map((g) => g.data().eventType + ' ' + (g.data().source || g.data().shareType || '')).join(', '));
  if (process.argv[2] === 'drop-test') { for (const g of t) await g.ref.delete(); console.log('dropped', t.length); }
  process.exit(0);
})().catch((e) => { console.log('STOPPED', e.message); process.exit(1); });
