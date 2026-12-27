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

// "Caymus Cabernet Sauvignon 2021", "Far Niente Post & Beam Cabernet
// Sauvignon 2022". The year is included only when it is a real vintage
// year, so an NV wine searches without one.
export function binnysQueryForWine(wine) {
  if (!wine?.producer) return '';
  const { producer, name, grapes } = wineNameParts(wine);
  const year = /^\d{4}$/.test(String(wine?.year || '').trim()) ? String(wine.year).trim() : '';
  return cleanQuery([producer, name, grapes, year].filter(Boolean).join(' '));
}

export function binnysUrlForWine(wine) {
  const q = binnysQueryForWine(wine);
  return q ? BINNYS_SEARCH + encodeURIComponent(q) : null;
}

// Saved wines store only the display string "year producer varietal".
// Drop a leading year (or NV) and search on the rest.
export function binnysUrlForDisplayName(displayName) {
  const q = cleanQuery(String(displayName || '').replace(/^\s*(?:\d{4}|NV)\s+/i, ''));
  return q ? BINNYS_SEARCH + encodeURIComponent(q) : null;
}
