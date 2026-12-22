// Score parsed wines against a text PDF whose lines read
// "Producer - Name - Region | year | Bin 0000 | BOTTLE $00".
//   node scripts/scoreAgainstText.js <text.json> <report.json> [saved wines URL]
const fs = require('fs');
const { wineIdentityKey } = require('../utils/wineIdentity');

const words = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const text = s => words(s).join(' ');
const GRAPES = ['riesling', 'chenin blanc', 'viognier', 'albarino', 'sauvignon blanc', 'chardonnay', 'pinot noir', 'zinfandel', 'syrah', 'grenache', 'merlot', 'cabernet franc', 'cabernet sauvignon', 'malbec', 'petite sirah'];

function readLines(pages) {
  const lines = [];
  let heading = '';
  pages.forEach((page, p) => {
    let row = '';
    for (const l of page.split('\n')) {
      if (!l.includes(' - ') && l.trim() && !row.includes(' - ') && !/\$|Source|published|part \d|Bin/.test(l)) { heading = l.trim(); continue; }
      row = l.includes(' - ') && !row.includes(' - ') ? l : `${row} ${l}`;
      if (!/\$\d/.test(l)) continue;
      const year = (row.match(/\| *(\d{4}|NV) *\|/) || [])[1];
      lines.push({ page: p + 1, heading, row: row.trim(), year: /^\d/.test(year || '') ? year : '', prices: [...row.matchAll(/\$([\d,.]+)/g)].map(m => +m[1].replace(/,/g, '')), all: new Set(words(row)) });
      row = '';
    }
  });
  return lines;
}

function score(lines, wines) {
  const free = new Set(lines);
  const left = new Set(wines);
  const matched = new Map();
  const out = { price: [], year: [] };
  const share = (list, line) => list.filter(w => line.all.has(w)).length / (list.length || 1);
  const find = (w, ok) => {
    let best; let top = 0;
    for (const l of free) {
      if (!ok(l) || share(words(w.producer), l) < 0.5) continue;
      const s = share(words(w.producer), l) + share(words(w.varietal.split('(')[0]), l) + share(words(w.varietal), l);
      if (s > top) { top = s; best = l; }
    }
    return best;
  };
  const yearOf = w => (/^\d{4}$/.test(w.year) ? w.year : '');
  const bottle = w => +w.price || 0;
  const glass = w => +w.glassPrice || 0;
  const take = (w, l) => { free.delete(l); left.delete(w); matched.set(l, w); };
  const right = (w, l, value) => l.year === yearOf(w) && l.prices.includes(value);
  // A wine sold both ways is one row built from two printed lines.
  for (const w of [...left]) {
    if (!bottle(w) || !glass(w)) continue;
    const a = find(w, l => right(w, l, bottle(w)) && /BOTTLE/.test(l.row));
    const b = find(w, l => right(w, l, glass(w)) && /GLASS/.test(l.row));
    if (a && b) { free.delete(b); take(w, a); }
  }
  for (const w of [...left]) { const l = find(w, x => right(w, x, bottle(w) || glass(w))); if (l) take(w, l); }
  const right1 = matched.size;
  for (const w of [...left]) { const l = find(w, x => x.year === yearOf(w) && share(words(w.varietal.split('(')[0]), x) > 0); if (l) { take(w, l); out.price.push(`${w.producer} / ${w.varietal} ${w.year} $${bottle(w) || glass(w)} <= ${l.row}`); } }
  for (const w of [...left]) { const l = find(w, x => x.prices.includes(bottle(w) || glass(w))); if (l) { take(w, l); out.year.push(`${w.producer} / ${w.varietal} ${w.year} <= ${l.row}`); } }
  out.invented = [...left].map(w => `${w.year} ${w.producer} / ${w.varietal} $${bottle(w) || glass(w)}`);
  out.missing = [...free].map(l => `p${l.page} [${l.heading}] ${l.row}`);
  let checked = 0;
  out.grape = [];
  for (const [l, w] of matched) {
    const grape = GRAPES.find(g => text(l.heading).includes(g));
    if (!grape || GRAPES.some(g => text(l.row).includes(g))) continue;
    checked++;
    if (!text(w.varietal).includes(grape)) out.grape.push(`[${l.heading}] ${l.row.split('|')[0]}=> ${w.varietal}`);
  }
  return { rows: wines.length, correct: right1, checked, matched, ...out };
}

module.exports = { readLines, score };

if (require.main === module) (async () => {
  const [textFile, report, url] = process.argv.slice(2);
  const lines = readLines(JSON.parse(fs.readFileSync(textFile)));
  const sets = JSON.parse(fs.readFileSync(report)).results.filter(r => !r.error).map(r => [`${r.model} run ${r.run}`, r.wines]);
  if (url) sets.push(['saved', (await (await fetch(url)).json()).wines]);
  const scored = sets.map(([name, wines]) => [name, score(lines, wines)]);
  const saved = url && scored.at(-1)[1];
  for (const [name, s] of scored) {
    console.log(`## ${name}: rows ${s.rows} of ${lines.length} lines | right ${s.correct} | wrong price ${s.price.length} | wrong year ${s.year.length} | invented ${s.invented.length} | missing ${s.missing.length} | grape off ${s.grape.length}/${s.checked}`);
    if (saved && s !== saved) {
      const shared = [...s.matched].filter(([l]) => saved.matched.has(l));
      console.log(`   same name as saved: ${shared.filter(([l, w]) => wineIdentityKey(w) === wineIdentityKey(saved.matched.get(l))).length} of ${shared.length}`);
    }
    if (name === 'saved') continue;
    for (const key of ['invented', 'price', 'year', 'missing', 'grape']) s[key].slice(0, 25).forEach(x => console.log(`${key.toUpperCase()} ${x}`));
  }
})();
