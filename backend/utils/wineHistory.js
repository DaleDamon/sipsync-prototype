// Item-level history of every restaurant wine list.
//
// Each add, removal and tracked change to a wine is written to the top-level
// `wine_history` collection in the same Firestore batch as the wine write, so
// the log and the live list can't disagree. The collection is top-level on
// purpose: removing a restaurant (recursiveDelete) keeps its history.
//
// Entry shape:
//   restaurantId, wineId
//   action   'added' | 'removed' | 'changed'
//   wine     snapshot of the tracked fields (after the change; before it for
//            'removed')
//   changes  { field: { from, to } } for 'changed' entries
//   source   what caused it: the upload method ('pdf', 'photo', 'csv'),
//            'append-<method>', 'manual-edit' or 'single-add'
//   batchId  ties together every entry from one save
//   by       admin email that made the save
//   at       server time of the save

const HISTORY_COLLECTION = 'wine_history';

// Fields that describe what a restaurant pours and charges, plus the taste
// tags. Bookkeeping fields (createdAt, updatedAt, flagCount) are left out.
const TRACKED_FIELDS = [
  'name',
  'year',
  'producer',
  'varietal',
  'region',
  'type',
  'price',
  'glassPrice',
  'inventoryStatus',
  'acidity',
  'tannins',
  'bodyWeight',
  'sweetnessLevel',
  'flavorProfile',
];

function normalize(value) {
  if (value === undefined || value === '') return null;
  if (Array.isArray(value)) return [...value].map(String).sort();
  return value;
}

function sameValue(a, b) {
  const na = normalize(a);
  const nb = normalize(b);
  if (Array.isArray(na) || Array.isArray(nb)) {
    return JSON.stringify(na) === JSON.stringify(nb);
  }
  return na === nb;
}

function snapshot(wine) {
  const out = {};
  for (const field of TRACKED_FIELDS) {
    const v = normalize(wine ? wine[field] : undefined);
    if (v !== null) out[field] = v;
  }
  return out;
}

function diffWine(before, after) {
  const changes = {};
  for (const field of TRACKED_FIELDS) {
    const from = before ? before[field] : undefined;
    const to = after ? after[field] : undefined;
    if (!sameValue(from, to)) {
      changes[field] = { from: normalize(from), to: normalize(to) };
    }
  }
  return changes;
}

// Returns the history entry for one wine write, or null when nothing tracked
// changed (e.g. a save that rewrote identical values).
function buildEntry({ action, restaurantId, wineId, before, after, context }) {
  const base = {
    restaurantId,
    wineId,
    source: context.source || 'unknown',
    batchId: context.batchId || null,
    by: context.by || null,
    at: context.at,
  };
  if (action === 'added') {
    return { ...base, action: 'added', wine: snapshot(after) };
  }
  if (action === 'removed') {
    // A delete of a wine that was already gone leaves nothing to record.
    if (!before) return null;
    return { ...base, action: 'removed', wine: snapshot(before) };
  }
  if (action === 'changed') {
    if (!before) return null;
    const changes = diffWine(before, after);
    if (Object.keys(changes).length === 0) return null;
    return { ...base, action: 'changed', wine: snapshot(after), changes };
  }
  return null;
}

// Labels a client may send as the source of a save. Anything else is stored
// as 'other' so the field stays a clean category for reports.
const KNOWN_SOURCES = new Set([
  'csv', 'pdf', 'photo',
  'append-csv', 'append-pdf', 'append-photo',
  'manual-edit', 'single-add',
]);

function cleanSource(source) {
  if (typeof source !== 'string' || !source) return 'unknown';
  return KNOWN_SOURCES.has(source) ? source : 'other';
}

module.exports = {
  HISTORY_COLLECTION,
  TRACKED_FIELDS,
  diffWine,
  snapshot,
  buildEntry,
  cleanSource,
};
