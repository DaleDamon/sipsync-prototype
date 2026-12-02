// Shared wine identity (Batch A): ONE definition of "same wine" for the
// whole frontend — the portal's append filter, the diff review's matcher,
// and post-save verification all use this key.
//
// Identity = vintage + producer + varietal, each normalized (accent- and
// punctuation-insensitive, case-insensitive). VINTAGE RULE (Dale,
// 2026-11-29): different vintages are different wines, so the year is
// always part of the key. Region is deliberately NOT part of identity —
// menus print it with wildly different verbosity for the same wine, and
// a region-inclusive key measurably shatters price-comparison groups
// (see the backend twin for the catalog measurements).
//
// The backend twin lives at backend/utils/wineIdentity.js — the two
// implementations must stay in sync.
export function normalizeIdentityText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function wineIdentityKey(wine) {
  return [
    normalizeIdentityText(wine && wine.year),
    normalizeIdentityText(wine && wine.producer),
    normalizeIdentityText(wine && wine.varietal),
  ].join('|');
}
