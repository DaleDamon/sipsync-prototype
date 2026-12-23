import { wineIdentityKey, samePlace, couldBeSamePlace, bottleSize } from './wineIdentity';
import { findNameMatches, keepSavedName, withSavedOrange } from './nameMatching';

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

const samePrice = (e, w) => bottlePrice(e) === bottlePrice(w);
const sameRegion = (e, w) => samePlace(e.region, w.region);

// Returns { pairs, possible, unmatchedExisting }.
//   pairs: every incoming wine in order, with existing null when it is new.
//     nameKept marks a wine worded differently whose saved name is kept.
//   possible: [{ wine, options: [{ existing, doubts }] }] for a person to
//     decide. Their saved wines are not in unmatchedExisting.
// Order: same name and price; then name matches (see nameMatching.js); then
// the same name at a new price, by region and then by closest price.
export function matchWineLists(existingWines, incomingWines) {
  const matched = new Map();
  const kept = new Set();
  const free = new Set(existingWines);
  const existingGroups = groupByKey(existingWines);
  const groups = [...groupByKey(incomingWines)].map(([key, incoming]) => ({ incoming, saved: existingGroups.get(key) || [] }));

  const pair = (w, e) => { matched.set(w, e); free.delete(e); };
  const pairWhere = (test) => groups.forEach(({ incoming, saved }) => incoming.forEach(w => {
    if (matched.has(w)) return;
    const e = saved.find(x => free.has(x) && test(x, w));
    if (e) pair(w, e);
  }));
  const isNew = () => incomingWines.filter(w => !matched.has(w));

  pairWhere((e, w) => samePrice(e, w) && sameRegion(e, w));
  pairWhere((e, w) => samePrice(e, w) && couldBeSamePlace(e.region, w.region));
  pairWhere(samePrice);

  // Exact repeats of a wine still on the menu are left alone, never matched
  // to something else or proposed for removal.
  groups.forEach(({ incoming, saved }) => saved.forEach(e => {
    if (free.has(e) && bottlePrice(e) && incoming.some(w => samePrice(e, w) && couldBeSamePlace(e.region, w.region))) free.delete(e);
  }));

  findNameMatches([...free], isNew()).sure.forEach((e, w) => { pair(w, e); kept.add(w); });

  pairWhere(sameRegion);
  groups.forEach(({ incoming, saved }) => {
    for (;;) {
      let best = null;
      incoming.filter(w => !matched.has(w)).forEach(w => saved.filter(e => free.has(e)).forEach(e => {
        const gap = Math.abs(bottlePrice(e) - bottlePrice(w));
        if (!best || gap < best.gap) best = { e, w, gap };
      }));
      if (!best) break;
      pair(best.w, best.e);
    }
    // Leftover glass-only rows of a wine still on the menu are left alone.
    saved.forEach(e => { if (!bottlePrice(e)) free.delete(e); });
  });

  const { sure, possible } = findNameMatches([...free], isNew());
  sure.forEach((e, w) => { pair(w, e); kept.add(w); });
  const open = possible
    .map(({ wine, options }) => ({ wine, options: options.filter(o => free.has(o.existing)) }))
    .filter(p => p.options.length > 0);
  open.forEach(({ options }) => options.forEach(o => free.delete(o.existing)));
  const undecided = new Set(open.map(p => p.wine));

  return {
    pairs: incomingWines.filter(w => !undecided.has(w)).map(w => {
      const existing = matched.get(w) || null;
      return kept.has(w)
        ? { wine: keepSavedName(existing, w), existing, nameKept: true, newName: `${w.producer} — ${w.varietal}` }
        : { wine: existing ? withSavedOrange(existing, w) : w, existing };
    }),
    possible: open,
    unmatchedExisting: existingWines.filter(w => free.has(w)),
  };
}

// "Add to existing list": uploaded wines that are not saved yet. A row
// with only a glass price still counts as already saved when the name is.
export function winesNotInList(existingWines, incomingWines) {
  const existingGroups = groupByKey(existingWines);
  const isSaved = (w) => (existingGroups.get(wineIdentityKey(w)) || []).some(e =>
    !bottlePrice(e) || !bottlePrice(w) ||
    (samePrice(e, w) && couldBeSamePlace(e.region, w.region)));
  const fresh = incomingWines.filter(w => !isSaved(w));
  // Worded differently but clearly a saved wine: not new either.
  const repeated = groupByKey(incomingWines);
  const others = existingWines.filter(e => !(repeated.get(wineIdentityKey(e)) || []).some(w => samePrice(e, w)));
  const { sure } = findNameMatches(others, fresh);
  return fresh.filter(w => !sure.has(w));
}

// Factual fields the restaurant controls. AI-estimated sensory fields
// (acidity, tannins, bodyWeight, sweetnessLevel, flavorProfile) vary between
// runs and would show false "changes" when the same menu is uploaded again.
export function getChangedFields(existing, incoming) {
  const changes = [];
  for (const f of ['year', 'region', 'size', 'price', 'glassPrice', 'type']) {
    // No glass price is stored as null, 0 or blank depending on the route.
    const show = (wine) => (f === 'glassPrice'
      ? (parseFloat(wine[f]) > 0 ? String(parseFloat(wine[f])) : '')
      : f === 'size' ? bottleSize(wine) : String(wine[f] || ''));
    const oldVal = show(existing);
    const newVal = show(incoming);
    if (oldVal !== newVal) changes.push({ field: f, oldVal, newVal });
  }
  return changes;
}
