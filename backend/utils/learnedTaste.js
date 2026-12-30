// What someone's ratings say about a wine. Wines like the ones they loved
// move up, wines like the ones they passed on move down, by at most
// MAX_SHIFT, so their own settings always lead. It starts at the third
// rating: one or two are too few to say anything.
const { getWineDisplayName, ordinalScore } = require('./wineScoring');
const { wineTypeOf } = require('./wineTypes');

const RATINGS_NEEDED = 3;
const MAX_SHIFT = 0.1;
const FEELING = { cellar: 1, pour: 0.6, pass: -1 };

const TASTES = [['acidity', 'acidity'], ['tannins', 'tannins'], ['bodyWeight', 'bodyWeight'], ['sweetnessLevel', 'sweetnessLevel']];
const isRated = (saved) => Object.hasOwn(FEELING, saved.rating || '');

// 0 (nothing alike) to 1 (tastes the same). Only wines of one type compare.
function likeness(rated, wine) {
  if (wineTypeOf(rated.wineType) !== wineTypeOf(wine.type)) return 0;
  const known = TASTES.filter(([key]) => rated[key] && wine[key]);
  if (known.length < 3) return 0;
  const same = known.reduce((sum, [key, scale]) => sum + ordinalScore(rated[key], wine[key], scale), 0) / known.length;
  return Math.max(0, (same - 0.8) / 0.2); // one slider step off still counts, two don't
}

// Returns null when there is nothing to go on, or a function giving each
// wine { shift, note }.
function learnFrom(savedWines) {
  const rated = (savedWines || []).filter(isRated);
  if (rated.length < RATINGS_NEEDED) return null;
  return (wine) => {
    const name = getWineDisplayName(wine);
    const itself = rated.find((r) => r.wineId === wine.wineId || r.wineName === name);
    if (itself) {
      return {
        shift: MAX_SHIFT * FEELING[itself.rating],
        note: { cellar: 'You loved this one', pour: "You'd order this again", pass: 'You passed on this one' }[itself.rating],
      };
    }
    let sum = 0; let weight = 0; let best = null;
    for (const r of rated) {
      const alike = likeness(r, wine);
      if (!alike) continue;
      sum += alike * FEELING[r.rating];
      weight += alike;
      if (r.rating === 'cellar' && alike > 0.99 && !best) best = r;
    }
    const shift = weight ? MAX_SHIFT * (sum / (weight + 1)) : 0;
    return { shift, note: shift > 0 && best ? `Tastes like the ${best.wineName} you loved` : null };
  };
}

module.exports = { learnFrom, isRated, RATINGS_NEEDED, MAX_SHIFT };
