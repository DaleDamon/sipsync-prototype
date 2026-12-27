import { wineNameParts } from './wineDisplay';

// Binny's (binnys.com) search links. No partnership, no API: an ordinary
// outbound link built from the wine's own fields. Binny's search results
// live at /search/?query=<terms> (verified live 2026-12-27: "Meiomi Pinot
// Noir" and "Caymus Cabernet Sauvignon" both landed on real results).
// The label promises a search, never availability — Binny's stock, price
// and vintage are theirs to show once the user lands there.
const BINNYS_SEARCH = 'https://www.binnys.com/search/?query=';

function cleanQuery(text) {
  return String(text || '')
    .replace(/[()/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// "Caymus Cabernet Sauvignon", "Tablas Creek Patelin". Two lessons from
// live tests on binnys.com (2026-12-27): never include the vintage —
// Binny's titles often omit it, and a year in the query can zero the
// search ("Meiomi Pinot Noir 2022" found nothing; without the year, 4) —
// and when the wine has a name of its own, search producer + name only:
// the full grape list zeroed the Tablas Creek search that producer +
// name answered with 5 results.
export function binnysQueryForWine(wine) {
  if (!wine?.producer) return '';
  const { producer, name, grapes } = wineNameParts(wine);
  return cleanQuery([producer, name || grapes].filter(Boolean).join(' '));
}

export function binnysUrlForWine(wine) {
  const q = binnysQueryForWine(wine);
  return q ? BINNYS_SEARCH + encodeURIComponent(q) : null;
}

// Saved wines store only the display string "year producer varietal".
// Drop a leading year (or NV) and any parenthetical grape list, then
// search on what is left — the same producer + name shape as above.
export function binnysUrlForDisplayName(displayName) {
  const noYear = String(displayName || '').replace(/^\s*(?:\d{4}|NV)\s+/i, '');
  const q = cleanQuery(noYear.replace(/\([^)]*\)/g, ' '));
  return q ? BINNYS_SEARCH + encodeURIComponent(q) : null;
}
