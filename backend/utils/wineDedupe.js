const { wineIdentityKey, samePlace, couldBeSamePlace } = require('./wineIdentity');

const amount = (value) => {
  const n = parseFloat(value);
  return n > 0 ? n : 0;
};

// Exact-name pass of the parser dedupe. Dale's rules:
//   - a wine poured by the glass AND sold by the bottle is ONE row
//   - two rows with different bottle prices are NEVER merged, even when
//     vintage, producer and varietal all match (another vineyard,
//     appellation or bottle size often prints under the same name)
//   - at the same bottle price, rows from different places stay separate
// A glass-only row that could belong to more than one bottle row goes to
// the one printed with the same region, or stays separate — never guessed.
function mergeSameWineRows(wines) {
  const groups = new Map();
  for (const wine of wines) {
    const key = wineIdentityKey(wine);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(wine);
  }

  const removed = new Set();
  const merged = new Map(); // source row -> output row
  for (const rows of groups.values()) {
    const bottles = [];
    const glassOnly = [];
    const keptGlass = [];
    const absorb = (target, row) => {
      const out = merged.get(target);
      if (!amount(out.glassPrice) && amount(row.glassPrice)) out.glassPrice = row.glassPrice;
      removed.add(row);
    };
    const onlyMatch = (list, row) => {
      const exact = list.filter(b => samePlace(b.region, row.region));
      if (exact.length > 0) return exact.length === 1 ? exact[0] : null;
      const loose = list.filter(b => couldBeSamePlace(b.region, row.region));
      return loose.length === 1 ? loose[0] : null;
    };

    for (const row of rows) {
      merged.set(row, { ...row });
      if (!amount(row.price)) {
        glassOnly.push(row);
        continue;
      }
      const samePrice = bottles.filter(b => amount(b.price) === amount(row.price));
      let same = samePrice.find(b => samePlace(b.region, row.region));
      if (!same) {
        // One row with a glass price and one without is the glass/bottle
        // pair of a single wine, whose two pages word the region differently.
        same = onlyMatch(
          samePrice.filter(b => !amount(merged.get(b).glassPrice) !== !amount(row.glassPrice)),
          row
        );
      }
      if (same) absorb(same, row);
      else bottles.push(row);
    }

    for (const row of glassOnly) {
      const target = bottles.length === 1 ? bottles[0] : onlyMatch(bottles, row);
      const targetGlass = target ? amount(merged.get(target).glassPrice) : 0;
      if (target && (!targetGlass || targetGlass === amount(row.glassPrice))) {
        absorb(target, row);
        continue;
      }
      const repeat = keptGlass.find(g =>
        amount(g.glassPrice) === amount(row.glassPrice) && samePlace(g.region, row.region));
      if (repeat) absorb(repeat, row);
      else keptGlass.push(row);
    }
  }

  return wines.filter(w => !removed.has(w)).map(w => merged.get(w));
}

// The glass page and the bottle page can split one name differently:
// "Decoy / Limited (Pinot Noir)", "Decoy Limited / Pinot Noir" or
// "Duckhorn / Decoy Limited (Pinot Noir)". Every word must be the same, apart
// from a parent company printed as the producer, and regions must not disagree.
function sameWordsMoved(a, b) {
  const set = (...parts) => [...new Set(parts.join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))].sort().join(' ');
  if (!a.producer || !b.producer || !couldBeSamePlace(a.region, b.region)) return false;
  const [wa, wb] = [set(a.producer, a.varietal || ''), set(b.producer, b.varietal || '')];
  return wa === wb || wa === set(b.varietal || '') || wb === set(a.varietal || '');
}

module.exports = { sameWordsMoved, mergeSameWineRows };
