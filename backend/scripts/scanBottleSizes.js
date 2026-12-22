// Find saved wines that a stored menu lists under a large-format or
// half-bottle heading, but that were saved without a size. Read-only.
//   node scripts/scanBottleSizes.js <pdfjs path> <wineIdentity.js> <out.txt>
const fs = require('fs');
const { db, bucket } = require('../firebase');
const SIZE = /(large[ -]?formats?|magnums?|jeroboams?|half[ -]bottles?|\b(1\.5|3|5|6|9|12) ?l(iters?)?\b|\b(375|500) ?ml\b)/i;
// Letter-spaced headings: "M A G N U M S - 1 . 5 L".
const unspace = l => { const t = l.split(' '); return t.length > 4 && t.filter(x => x.length === 1).length / t.length > 0.7 ? t.join('') : l; };
const FILLER = /\b(and|the|by|of|list|reserve|selections?|celebration|bottles?|wines?|sparkling|champagne|white|red|rose|formats?|our|cellar|page|continued|large|big|small|half|ml|l)\b|[^a-z]/gi;
const isHeading = l => SIZE.test(l) && l.length < 60 && !/(19|20)\d\d/.test(l) && !l.replace(new RegExp(SIZE, 'gi'), '').replace(FILLER, '').trim();
const OTHER = /^(other |interesting |new world |old world )?(sparkling|champagne|whites?|reds?|ros[eé]|cabernet( sauvignon| franc)?|merlot|pinot (noir|gris|grigio)|chardonnay|sauvignon blanc|riesling|syrah|zinfandel|malbec|bordeaux|burgundy|france|italy|spain|california|dessert|port|beer|cocktails|spirits|by the glass|rh[oô]ne|tuscany|piedmont|napa)( wines?| blends?| varietals?)?$/i;
const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const words = s => fold(s).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !['the', 'and', 'vineyards', 'winery', 'cellars', 'chateau', 'domaine'].includes(w));
(async () => {
  const [pdfjsPath, idPath, out] = process.argv.slice(2);
  const { bottleSize } = require(require('path').resolve(idPath));
  const pdfjs = await import(pdfjsPath);
  const L = [];
  let noPdf = 0; let read = 0; let failed = 0;
  const restaurants = await db.collection('restaurants').select('name').get();
  for (const doc of restaurants.docs) {
    const name = doc.data().name;
    const history = (await doc.ref.collection('uploadHistory').select('createdAt', 'storedPaths').get()).docs.map(d => d.data())
      .filter(h => (h.storedPaths || []).length)
      .map(h => ({ ...h, at: h.createdAt && h.createdAt.toDate ? h.createdAt.toDate().getTime() : new Date(h.createdAt || 0).getTime() }))
      .sort((a, b) => b.at - a.at);
    const paths = history.length ? [...new Set(history.filter(h => history[0].at - h.at < 36e5 * 24).flatMap(h => h.storedPaths))] : [];
    if (!paths.length) { noPdf++; continue; }
    const saved = (await doc.ref.collection('wines').select('producer', 'varietal', 'year', 'price').get()).docs.map(d => d.data());
    const found = new Map(); const heads = new Set(); let text = 0;
    for (const p of paths) {
      try {
        const [bytes] = await bucket.file(p).download();
        if (bytes.slice(0, 5).toString() !== '%PDF-') continue;
        const pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
        for (let n = 1; n <= pdf.numPages; n++) {
          const page = await pdf.getPage(n);
          const rows = new Map();
          (await page.getTextContent()).items.forEach(i => { const y = Math.round(i.transform[5] / 3); rows.set(y, [...(rows.get(y) || []), i]); });
          const lines = [...rows].sort((a, b) => b[0] - a[0]).map(([, it]) => it.sort((a, b) => a.transform[4] - b.transform[4]).map(i => i.str).join(' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
          text += lines.length;
          let head = '';
          lines.map(unspace).forEach((l, i, all) => {
            if (isHeading(l)) { head = l; heads.add(l); return; }
            if (OTHER.test(l.trim())) { head = ''; return; }
            const own = SIZE.test(l) ? l.match(SIZE)[0] : '';
            if (!head && !own) return;
            const near = fold(`${all[i - 1] || ''} ${l} ${head ? all[i + 1] || '' : ''}`);
            const nums = new Set((`${l} ${all[i + 1] || ''}`.replace(/(\d),(\d{3})/g, '$1$2').match(/\d+/g) || []).map(Number));
            saved.forEach(w => {
              const pw = words(w.producer);
              if (bottleSize(w) || !(w.price > 0) || !nums.has(Math.round(w.price)) || !pw.length || !pw.every(x => near.includes(x))) return;
              if (/^\d{4}$/.test(w.year) && !near.includes(w.year) && !near.includes(`'${w.year.slice(2)}`) && !near.includes(`’${w.year.slice(2)}`)) return;
              found.set(w, own || head);
            });
          });
          page.cleanup();
        }
        await pdf.destroy();
      } catch (e) { failed++; }
    }
    if (text) read++; else noPdf++;
    if (heads.size || found.size) L.push(`# ${name}: ${found.size} unlabeled | already sized ${saved.filter(bottleSize).length} | headings: ${[...heads].slice(0, 5).join(' / ')}`, ...[...found].slice(0, 60).map(([w, h]) => `  ${w.year} ${w.producer} / ${w.varietal} $${w.price} <${h}>`));
  }
  fs.writeFileSync(out, L.join('\n'));
  console.log(`menus with readable text ${read}, photos or none ${noPdf}, files failed ${failed}`);
  L.filter(l => l.startsWith('#')).forEach(l => console.log(l));
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
