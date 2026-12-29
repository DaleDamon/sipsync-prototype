// read only: how each wine profile scores on the live lists, and gaps in restaurant details
const R = '/opt/render/project/src/backend/'; const { db } = require(R + 'firebase'); const { calculateMatchScore } = require(R + 'utils/wineScoring'); const { getWineCache } = require(R + 'utils/wineCache'); const quiz = require(R + 'utils/quizData');
(async () => {
  const { wines, restaurants, winesByRestaurant } = await getWineCache(db); const pct = (a, b) => Math.round(100 * a / b);
  const by = {}; wines.forEach((w) => { const k = w.type; by[k] = by[k] || { n: 0, dry: 0, medium: 0, sweet: 0 }; by[k].n++; by[k][w.sweetnessLevel] = (by[k][w.sweetnessLevel] || 0) + 1; }); console.log(JSON.stringify(by));
  const P = Object.values(quiz).find((v) => Array.isArray(v) && v[0]?.preferences) || Object.values(Object.values(quiz).find((v) => v && typeof v === 'object' && Object.values(v)[0]?.preferences) || {});
  for (const p of P) { const pr = { ...p.preferences, priceRange: { min: 0, max: 1000 } }; const tops = []; let none = 0; const med = [];
    for (const r of restaurants) { const s = (winesByRestaurant.get(r.id) || []).filter((w) => w.type === pr.wineType).map((w) => [calculateMatchScore(pr, w), w.price || 0]).sort((a, b) => b[0] - a[0] || a[1] - b[1]); if (!s.length) none++; else { tops.push(s[0][0]); med.push(s[0][1]); } }
    tops.sort((a, b) => a - b); console.log(p.name || p.id, 'median top', pct(tops[tops.length >> 1], 1), 'lists with 95+', tops.filter((t) => t >= 0.95).length, 'under 85', tops.filter((t) => t < 0.85).length, 'none of type', none); }
  const c = (f) => restaurants.filter(f).length; console.log('restaurants', restaurants.length, 'website', c((r) => r.contact?.website), 'phone', c((r) => r.contact?.phone), 'street', c((r) => r.address?.street), 'keys', Object.keys(restaurants[0]).join(','));
  console.log('over 1000', wines.filter((w) => w.price > 1000).length, 'no price', wines.filter((w) => !(w.price > 0) && !(w.glassPrice > 0)).length, 'of', wines.length); process.exit(0);
})().catch((e) => { console.log('STOPPED', e.message); process.exit(1); });
