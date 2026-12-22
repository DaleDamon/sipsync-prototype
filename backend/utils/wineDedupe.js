const { wineIdentityKey, normalizeIdentityText } = require('./wineIdentity');

const amount = (value) => {
  const n = parseFloat(value);
  return n > 0 ? n : 0;
};

// Exact-name pass of the parser dedupe. Dale's rules:
//   - a wine poured by the glass AND sold by the bottle is ONE row
//   - two rows with different bottle prices are NEVER merged, even when
//     vintage, producer and varietal all match (another vineyard,
//     appellation or bottle size often prints under the same name)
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
    const absorb = (target, row) => {
      const out = merged.get(target);
      if (!amount(out.glassPrice) && amount(row.glassPrice)) out.glassPrice = row.glassPrice;
      removed.add(row);
    };

    for (const row of rows) {
      merged.set(row, { ...row });
      if (!amount(row.price)) {
        glassOnly.push(row);
        continue;
      }
      const same = bottles.find(b => amount(b.price) === amount(row.price));
      if (same) absorb(same, row);
      else bottles.push(row);
    }

    let glassTarget = null;
    for (const row of glassOnly) {
      if (bottles.length === 0) {
        if (glassTarget) absorb(glassTarget, row);
        else glassTarget = row;
        continue;
      }
      let candidates = bottles;
      if (bottles.length > 1) {
        const region = normalizeIdentityText(row.region);
        candidates = region ? bottles.filter(b => normalizeIdentityText(b.region) === region) : [];
      }
      if (candidates.length === 1) absorb(candidates[0], row);
    }
  }

  return wines.filter(w => !removed.has(w)).map(w => merged.get(w));
}

module.exports = { mergeSameWineRows };
