function getWineDisplayName(wine) {
  const parts = [];
  if (wine.year && wine.year.trim()) parts.push(wine.year);
  if (wine.producer && wine.producer.trim()) parts.push(wine.producer);
  if (wine.varietal && wine.varietal.trim()) parts.push(wine.varietal);
  return parts.join(' ') || wine.name || 'Unnamed Wine';
}

// Ordinal palate scales (C4 fix, 2026-12-02). The four slider categories are
// 3-point scales in the data; scoring used to give 0.5 for ANY miss, so a
// one-step miss (medium vs high) scored the same as opposite ends (low vs
// high) and results tied in clusters. Now: exact = 1, one step = 0.65,
// two steps = 0.25. Price stays a scored category (Dale's decision).
const ORDINAL_RANKS = {
  acidity: { low: 0, medium: 1, high: 2 },
  tannins: { low: 0, medium: 1, high: 2 },
  bodyWeight: { light: 0, medium: 1, full: 2 },
  sweetnessLevel: { dry: 0, medium: 1, sweet: 2 },
};
const DISTANCE_SCORES = [1, 0.65, 0.25];

function ordinalScore(prefVal, wineVal, scale) {
  const ranks = ORDINAL_RANKS[scale];
  const p = ranks[String(prefVal).toLowerCase()];
  const w = ranks[String(wineVal).toLowerCase()];
  if (p === undefined || w === undefined) {
    // Unranked or missing data: fall back to the legacy exact/0.5 behavior.
    return prefVal === wineVal ? 1 : 0.5;
  }
  return DISTANCE_SCORES[Math.min(Math.abs(p - w), 2)];
}

function effectivePrice(userPreferences, wine) {
  const p = userPreferences.btgOnly && wine.glassPrice ? wine.glassPrice : wine.price;
  return typeof p === 'number' && p > 0 ? p : Infinity;
}

function calculateMatchScoreDetailed(userPreferences, wine) {
  const contributions = [];
  const add = (category, score, pref, wineVal) => {
    contributions.push({ category, score, pref, wine: wineVal });
  };

  if (userPreferences.acidity) {
    add('acidity', ordinalScore(userPreferences.acidity, wine.acidity, 'acidity'),
      userPreferences.acidity, wine.acidity);
  }

  if (userPreferences.tannins) {
    add('tannins', ordinalScore(userPreferences.tannins, wine.tannins, 'tannins'),
      userPreferences.tannins, wine.tannins);
  }

  if (userPreferences.bodyWeight) {
    add('body', ordinalScore(userPreferences.bodyWeight, wine.bodyWeight, 'bodyWeight'),
      userPreferences.bodyWeight, wine.bodyWeight);
  }

  if (userPreferences.flavorNotes && userPreferences.flavorNotes.length > 0) {
    const flavorProfile = wine.flavorProfile || [];
    const matchedFlavors = userPreferences.flavorNotes.filter(f => flavorProfile.includes(f));
    add('flavor', matchedFlavors.length / userPreferences.flavorNotes.length,
      userPreferences.flavorNotes, flavorProfile);
  }

  if (userPreferences.sweetness) {
    add('sweetness', ordinalScore(userPreferences.sweetness, wine.sweetnessLevel, 'sweetnessLevel'),
      userPreferences.sweetness, wine.sweetnessLevel);
  }

  if (userPreferences.priceRange) {
    const { min, max } = userPreferences.priceRange;
    const priceToCheck = userPreferences.btgOnly && wine.glassPrice ? wine.glassPrice : wine.price;
    // A blank bound means no limit.
    const fits = (!Number.isFinite(min) || priceToCheck >= min) && (!Number.isFinite(max) || priceToCheck <= max);
    add('price', fits ? 1 : 0.5,
      userPreferences.priceRange, priceToCheck);
  }

  if (userPreferences.wineType && userPreferences.wineType !== 'any') {
    add('type', userPreferences.wineType === wine.type ? 1 : 0,
      userPreferences.wineType, wine.type);
  }

  const total = contributions.reduce((sum, c) => sum + c.score, 0);
  const score = contributions.length > 0 ? total / contributions.length : 0;
  return { score, contributions };
}

function calculateMatchScore(userPreferences, wine) {
  return calculateMatchScoreDetailed(userPreferences, wine).score;
}

module.exports = { ordinalScore, getWineDisplayName, calculateMatchScore, calculateMatchScoreDetailed, effectivePrice };
