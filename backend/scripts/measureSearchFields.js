// How usable are producer, grape, year and region as search filters across the
// live catalog, and how often does exact-name grouping miss the same wine?
// Reads the public API only.   node scripts/measureSearchFields.js <frontend utils folder>
const fs = require('fs');
const os = require('os');
const path = require('path');
const API = 'https://sipsync-backend-vo57.onrender.com/api';
const get = async u => (await fetch(API + u)).json();

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm-'));
  for (const f of ['wineIdentity', 'nameMatching']) {
    let src = fs.readFileSync(path.join(process.argv[2], `${f}.js`), 'utf8').replace(/from '(\.\/\w+)'/g, "from '$1.mjs'");
    if (f === 'nameMatching') src += '\nexport { grapesOf, producerWords, words };';
    fs.writeFileSync(path.join(dir, `${f}.mjs`), src);
  }
  const { wineIdentityKey } = await import(path.join(dir, 'wineIdentity.mjs'));
  const { nameMatchDoubts, grapesOf, producerWords, words } = await import(path.join(dir, 'nameMatching.mjs'));
  fs.rmSync(dir, { recursive: true });

  const restaurants = (await get('/restaurants')).restaurants;
  const all = [];
  for (const r of restaurants) {
    for (const w of (await get(`/wines/restaurant/${r.id}`)).wines) all.push({ ...w, rid: r.id, rn: r.name });
  }
  const pct = n => `${n} (${(100 * n / all.length).toFixed(1)}%)`;
  const count = fn => all.filter(fn).length;
  const top = (list, n) => { const m = {}; list.forEach(x => { m[x] = (m[x] || 0) + 1; }); return [Object.keys(m).length, Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k}:${v}`).join(', ')]; };

  console.log(`wines ${all.length}, restaurants ${restaurants.length}, with wines ${new Set(all.map(w => w.rid)).size}`);
  console.log(`year 4-digit ${pct(count(w => /^\d{4}$/.test(String(w.year || '').trim())))} | NV/blank ${pct(count(w => /^(nv)?$/i.test(String(w.year || '').trim())))}`);
  console.log(`blank producer ${count(w => !w.producer)} | blank varietal ${count(w => !w.varietal)} | blank region ${pct(count(w => !w.region))} | type ${top(all.map(w => w.type), 8)[1]}`);
  const g = all.map(w => grapesOf(w.varietal));
  const none = all.filter((w, i) => !g[i].found.size);
  const blend = none.filter(w => /blend/i.test(w.varietal || ''));
  console.log(`grape recognised ${pct(all.length - none.length)} | only "blend" ${pct(blend.length)} | no grape ${pct(none.length - blend.length)}`);
  console.log(`no-grape examples: ${top(none.filter(w => !/blend/i.test(w.varietal || '')).map(w => w.varietal), 25)[1]}`);
  const p1 = top(all.map(w => w.producer), 0)[0];
  const p2 = top(all.map(w => producerWords(w).join(' ')), 0)[0];
  console.log(`producers: ${p1} spellings, ${p2} ignoring accents/case/"The"/"Winery"`);
  const seg = r => String(r || '').split(/[,|;/]/).map(x => words(x).join(' ')).filter(Boolean);
  const [r1] = top(all.map(w => w.region), 0);
  const [r3, r4] = top(all.flatMap(w => [...new Set(seg(w.region))]), 45);
  console.log(`regions: ${r1} different texts; ${r3} place names: ${r4}`);

  // Same wine at another restaurant: exact name vs worded differently.
  const byKey = new Map();
  all.forEach(w => { const k = wineIdentityKey(w); if (!byKey.has(k)) byKey.set(k, new Set()); byKey.get(k).add(w.rid); });
  const exact = new Set(all.filter(w => byKey.get(wineIdentityKey(w)).size > 1));
  const block = new Map();
  all.forEach(w => { const k = `${String(w.year || '').toLowerCase().replace('nv', '')}|${producerWords(w)[0]}`; if (!block.has(k)) block.set(k, []); block.get(k).push(w); });
  const missed = new Map(); const more = new Set(); const maybe = new Set();
  for (const list of block.values()) for (const a of list) for (const b of list) {
    if (a.rid === b.rid || wineIdentityKey(a) === wineIdentityKey(b)) continue;
    const d = nameMatchDoubts({ ...a, price: 1 }, { ...b, price: 1 });
    if (d && !d.length) { more.add(a); if (!missed.has(a)) missed.set(a, b); } else if (d) maybe.add(a);
  }
  console.log(`groups across restaurants today ${[...byKey.values()].filter(s => s.size > 1).length}; wines in one ${pct(exact.size)}`);
  console.log(`wines with a likely same wine elsewhere under another wording ${pct(more.size)}; of those not grouped at all today ${pct([...more].filter(w => !exact.has(w)).length)}; doubtful only ${pct([...maybe].filter(w => !more.has(w) && !exact.has(w)).length)}`);
  const say = w => `${w.year} ${w.producer} / ${w.varietal} [${w.region}] @${w.rn}`;
  [...missed].filter((_, i) => i % Math.ceil(missed.size / 14) === 0).forEach(([a, b]) => console.log(`  ${say(a)}  ==  ${say(b)}`));
})().catch(e => { console.error(e.message); process.exitCode = 1; });
