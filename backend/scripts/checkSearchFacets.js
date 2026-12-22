// How well do the search filters cover the live catalog? Public API, read-only.
//   node scripts/checkSearchFacets.js
const { facetsOf, regionNode } = require('../utils/wineFacets');
const { readQuery, facetOptions } = require('../utils/wineSearch');
const API = process.env.SIPSYNC_API_URL || 'https://sipsync-backend-vo57.onrender.com/api';
const get = async u => (await fetch(API + u)).json();
const top = (list, n) => { const m = new Map(); list.forEach(x => m.set(x, (m.get(x) || 0) + 1)); return `${m.size}: ${[...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${v}`).join('; ')}`; };

(async () => {
  const wines = [];
  for (const r of (await get('/restaurants')).restaurants) {
    (await get(`/wines/restaurant/${r.id}`)).wines.forEach(w => wines.push({ ...w, restaurantName: r.name }));
  }
  let t = Date.now();
  wines.forEach(facetsOf);
  console.log(`${wines.length} wines, first pass ${Date.now() - t}ms`);
  const pct = n => `${((100 * n) / wines.length).toFixed(1)}%`;
  const noGrape = wines.filter(w => !facetsOf(w).grape.length);
  const noRegion = wines.filter(w => !facetsOf(w).region.length);
  console.log(`grape ${pct(wines.length - noGrape.length)}, region ${pct(wines.length - noRegion.length)}`);
  console.log(`NO GRAPE ${top(noGrape.map(w => `${w.varietal} [${w.type[0]}]`), 70)}`);
  console.log(`NO REGION ${top(noRegion.map(w => w.region || '(blank)'), 40)}`);
  const unlisted = wines.flatMap(w => facetsOf(w).region.map(regionNode).filter(n => n && n.listed === false).map(n => `${n.label}<${regionNode(n.parent).label}`));
  console.log(`UNLISTED AREAS ${top(unlisted, 90)}`);
  for (const [field, extra] of [['grape', {}], ['region', {}], ['year', {}], ['producer', {}], ['producer', { grape: 'Nebbiolo' }], ['region', { keyword: 'caymus' }]]) {
    t = Date.now();
    const r = facetOptions(wines, readQuery(extra), field);
    console.log(`${field} ${JSON.stringify(extra)} ${Date.now() - t}ms, ${r.options.length}+${r.more}: ${r.options.slice(0, 22).map(o => `${o.label} ${o.count}`).join('; ')}`);
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
