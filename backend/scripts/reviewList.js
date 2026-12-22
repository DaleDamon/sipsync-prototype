// The review of a re-upload, with old/new vintages of the same wine paired,
// and each parsed wine checked against the PDF's own text. Saves nothing.
//   node scripts/reviewList.js <frontend utils> <report.json> <saved URL> <pdfjs> <pdf> <out.txt>
const fs = require('fs'); const os = require('os'); const path = require('path');
(async () => {
  const [utils, report, url, pdfjsPath, pdfPath, out] = process.argv.slice(2);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm-'));
  for (const f of ['wineIdentity', 'nameMatching', 'wineMatching']) fs.writeFileSync(path.join(dir, `${f}.mjs`), fs.readFileSync(path.join(utils, `${f}.js`), 'utf8').replace(/from '(\.\/\w+)'/g, "from '$1.mjs'"));
  const { matchWineLists, getChangedFields } = await import(path.join(dir, 'wineMatching.mjs'));
  const { bottleSize } = await import(path.join(dir, 'wineIdentity.mjs'));
  fs.rmSync(dir, { recursive: true });
  const wines = JSON.parse(fs.readFileSync(report)).results.at(-1).wines;
  wines.forEach(w => { w.varietal = w.varietal.replace(/3L and 6L/, 'Large Format'); });
  const pdfjs = await import(pdfjsPath);
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdfPath)), verbosity: 0 }).promise;
  let text = '';
  for (let n = 1; n <= pdf.numPages; n++) text += ` ${(await (await pdf.getPage(n)).getTextContent()).items.map(i => i.str).join(' ')}`;
  const fold = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, '').replace(/(\d),(\d{3})/g, '$1$2').replace(/[^a-z0-9$]+/g, ' ');
  const T = fold(text);
  // Glass and bottle prices can be printed on different pages.
  const seen = w => (w.price > 0 && w.glassPrice > 0 ? seenOne({ ...w, glassPrice: 0 }) && seenOne({ ...w, price: 0 }) : seenOne(w));
  const seenOne = w => {
    const p = fold(w.producer).trim().split(' ').sort((a, b) => b.length - a.length)[0];
    const need = [/^\d{4}$/.test(w.year) && w.year, w.price > 0 && String(w.price), w.glassPrice > 0 && String(w.glassPrice)].filter(Boolean);
    for (let i = T.indexOf(p); i >= 0; i = T.indexOf(p, i + 1)) { const near = T.slice(Math.max(0, i - 40), i + 170); if (need.every(x => new RegExp(`(^|[^0-9])${x}([^0-9]|$)`).test(near))) return true; }
    return false;
  };
  const doubtful = wines.filter(w => !seen(w));
  const saved = (await (await fetch(url)).json()).wines;
  const r = matchWineLists(saved, wines);
  const $ = w => [w.price > 0 && `$${w.price}`, w.glassPrice > 0 && `$${w.glassPrice}gl`].filter(Boolean).join(' ');
  const say = w => `${w.year || 'NV'}|${w.producer}|${w.varietal}|${$(w)}`;
  const fresh = r.pairs.filter(p => !p.existing).map(p => p.wine); const gone = r.unmatchedExisting;
  const strip = l => l.map((w, i) => ({ ...w, year: '', price: 0, glassPrice: 0, id: String(i), at: i }));
  const v = matchWineLists(strip(gone), strip(fresh));
  const vint = v.pairs.filter(p => p.existing).map(p => [gone[p.existing.at], fresh[p.wine.at]]);
  const usedG = new Set(vint.map(x => x[0])); const usedF = new Set(vint.map(x => x[1]));
  const changed = r.pairs.filter(p => p.existing && getChangedFields(p.existing, p.wine).length);
  const S = {
    VINTAGE: vint.map(([o, n]) => `${o.year}>${n.year}|${n.producer}|${n.varietal}|${$(o)}${$(o) === $(n) ? '' : `>${$(n)}`}`),
    CHANGED: changed.map(p => `${say(p.wine)}|${getChangedFields(p.existing, p.wine).map(c => `${c.field}:${c.oldVal || '-'}>${c.newVal || '-'}`).join('; ')}`),
    NEW: fresh.filter(w => !usedF.has(w)).map(say), REMOVED: gone.filter(w => !usedG.has(w)).map(say),
    DECIDE: r.possible.map(p => `${say(p.wine)} ?? ${p.options.map(o => say(o.existing)).join(' OR ')}`),
    DOUBTFUL: doubtful.map(say),
  };
  fs.writeFileSync(out, Object.entries(S).map(([k, l]) => [`== ${k} ${l.length}`, ...l.sort((a, b) => a.split('|')[1].localeCompare(b.split('|')[1]))].join('\n')).join('\n'));
  console.log(`saved ${saved.length} parsed ${wines.length} sized ${wines.filter(bottleSize).length} same ${r.pairs.filter(p => p.existing).length - changed.length} | ${Object.entries(S).map(([k, l]) => `${k} ${l.length}`).join(' | ')}`);
})().catch(e => { console.error(e); process.exit(1); });
