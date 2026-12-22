// What re-uploading a parse would change in the saved list (nothing is saved).
//   node scripts/reviewChanges.js <frontend utils> <report.json> <saved wines URL> [out.txt]
const fs = require('fs');
const os = require('os');
const path = require('path');
(async () => {
  const [utils, report, url, out] = process.argv.slice(2);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm-'));
  for (const f of ['wineIdentity', 'nameMatching', 'wineMatching']) {
    fs.writeFileSync(path.join(dir, `${f}.mjs`), fs.readFileSync(path.join(utils, `${f}.js`), 'utf8').replace(/from '(\.\/\w+)'/g, "from '$1.mjs'"));
  }
  const { matchWineLists, getChangedFields } = await import(path.join(dir, 'wineMatching.mjs'));
  const { bottleSize } = await import(path.join(dir, 'wineIdentity.mjs'));
  fs.rmSync(dir, { recursive: true });
  const wines = JSON.parse(fs.readFileSync(report)).results.at(-1).wines;
  const saved = (await (await fetch(url)).json()).wines;
  const r = matchWineLists(saved, wines);
  const say = w => `${w.year || 'NV'} ${w.producer} / ${w.varietal} [${String(w.region).split(',')[0]}] ${[w.price > 0 && `$${w.price}`, w.glassPrice > 0 && `$${w.glassPrice}gl`].filter(Boolean).join(' ')}`;
  const L = [];
  const changed = r.pairs.filter(p => p.existing && getChangedFields(p.existing, p.wine).length);
  L.push(`saved ${saved.length} | parsed ${wines.length} | unchanged ${r.pairs.filter(p => p.existing).length - changed.length} | changed ${changed.length} | new ${r.pairs.filter(p => !p.existing).length} | removed ${r.unmatchedExisting.length} | to decide ${r.possible.length} | parsed with a size ${wines.filter(bottleSize).length} | saved with a size ${saved.filter(bottleSize).length}`);
  L.push('== CHANGED'); changed.forEach(p => L.push(`${say(p.existing)} :: ${getChangedFields(p.existing, p.wine).map(c => `${c.field} ${c.oldVal || '-'}>${c.newVal || '-'}`).join('; ')}`));
  L.push('== NEW'); r.pairs.filter(p => !p.existing).forEach(p => L.push(say(p.wine)));
  L.push('== REMOVED'); r.unmatchedExisting.forEach(w => L.push(say(w)));
  L.push('== DECIDE'); r.possible.forEach(p => L.push(`${say(p.wine)} ?? ${p.options.map(o => `${say(o.existing)} (${o.doubts})`).join(' || ')}`));
  fs.writeFileSync(out, L.join('\n'));
  console.log(L[0]);
})().catch(e => { console.error(e); process.exit(1); });
