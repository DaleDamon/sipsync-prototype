import { wineIdentityKey, samePlace, couldBeSamePlace } from './wineIdentity';

// Matching an uploaded list against the saved list. The identity key says
// two rows share a name and vintage; Dale's rule is that different bottle
// prices (or different places) are still different wines, so rows sharing a key are paired one
// to one instead of all collapsing onto a single saved row.

const bottlePrice = (wine) => {
  const n = parseFloat(wine && wine.price);
  return n > 0 ? n : 0;
};

function groupByKey(wines) {
  const groups = new Map();
  wines.forEach(w => {
    const key = wineIdentityKey(w);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(w);
  });
  return groups;
}

// Returns { pairs, unmatchedExisting }. pairs follows incoming order, with
// existing null for a wine that is new. Within a shared name the order is:
// same bottle price (same region first), then same region (a price change),
// then the closest price.
export function matchWineLists(existingWines, incomingWines) {
  const existingGroups = groupByKey(existingWines);
  const matched = new Map();
  const unmatchedExisting = new Set(existingWines);

  groupByKey(incomingWines).forEach((incoming, key) => {
    const saved = existingGroups.get(key) || [];
    const open = [...saved];
    const pairWhere = (test) => {
      incoming.forEach(w => {
        if (matched.has(w)) return;
        const i = open.findIndex(e => test(e, w));
        if (i === -1) return;
        matched.set(w, open[i]);
        unmatchedExisting.delete(open[i]);
        open.splice(i, 1);
      });
    };
    const samePrice = (e, w) => bottlePrice(e) === bottlePrice(w);
    const sameRegion = (e, w) => samePlace(e.region, w.region);

    pairWhere((e, w) => samePrice(e, w) && sameRegion(e, w));
    pairWhere((e, w) => samePrice(e, w) && couldBeSamePlace(e.region, w.region));
    pairWhere(samePrice);
    pairWhere(sameRegion);

    while (open.length > 0) {
      let best = null;
      incoming.forEach(w => {
        if (matched.has(w)) return;
        open.forEach(e => {
          const gap = Math.abs(bottlePrice(e) - bottlePrice(w));
          if (!best || gap < best.gap) best = { e, w, gap };
        });
      });
      if (!best) break;
      matched.set(best.w, best.e);
      unmatchedExisting.delete(best.e);
      open.splice(open.indexOf(best.e), 1);
    }

    // A leftover saved row is only proposed for removal when its bottle
    // price and place are no longer on the menu. Exact repeats and glass-only rows
    // are left alone, as they always have been.
    open.forEach(e => {
      if (!bottlePrice(e) || incoming.some(w => samePrice(e, w) && couldBeSamePlace(e.region, w.region))) unmatchedExisting.delete(e);
    });
  });

  return {
    pairs: incomingWines.map(wine => ({ wine, existing: matched.get(wine) || null })),
    unmatchedExisting: existingWines.filter(w => unmatchedExisting.has(w)),
  };
}

// "Add to existing list": uploaded wines that are not saved yet. A row
// with only a glass price still counts as already saved when the name is.
export function winesNotInList(existingWines, incomingWines) {
  const existingGroups = groupByKey(existingWines);
  return incomingWines.filter(w => {
    const saved = existingGroups.get(wineIdentityKey(w)) || [];
    return !saved.some(e =>
      !bottlePrice(e) || !bottlePrice(w) ||
      (bottlePrice(e) === bottlePrice(w) && couldBeSamePlace(e.region, w.region))
    );
  });
}

// Factual fields the restaurant controls. AI-estimated sensory fields
// (acidity, tannins, bodyWeight, sweetnessLevel, flavorProfile) vary between
// runs and would show false "changes" when the same menu is uploaded again.
export function getChangedFields(existing, incoming) {
  const changes = [];
  for (const f of ['year', 'region', 'price', 'glassPrice', 'type']) {
    // No glass price is stored as null, 0 or blank depending on the route.
    const show = (wine) => (f === 'glassPrice'
      ? (parseFloat(wine[f]) > 0 ? String(parseFloat(wine[f])) : '')
      : String(wine[f] || ''));
    const oldVal = show(existing);
    const newVal = show(incoming);
    if (oldVal !== newVal) changes.push({ field: f, oldVal, newVal });
  }
  return changes;
}
