// Shared wine identity (Batch A): ONE definition of "same wine" for the
// whole backend — search price comparison (wines.js matchKey) and parser
// dedupe (ai.js) both use this key.
//
// Identity = vintage + producer + varietal, each normalized (accent- and
// punctuation-insensitive, case-insensitive). VINTAGE RULE (Dale,
// 2026-11-29): different vintages are different wines, so the year is
// always part of the key.
//
// Region is deliberately NOT part of identity: menus print region text
// with wildly different verbosity for the same wine ("Russian River
// Valley, California" vs "Russian River, California" vs "Russian River
// Valley, Sonoma County, California"). Measured on the live catalog
// (16,595 wines, 2026-12-02), a region-inclusive key would have split
// 460 existing comparison groups and cut multi-restaurant groups from
// 821 to 593; this key splits none and merges 135 accent/punctuation
// variants, raising multi-restaurant groups to 923. Region remains a
// compared attribute (the portal diff flags region changes as updates
// to the same wine), never an identity component.
//
// The frontend twin lives at frontend/src/utils/wineIdentity.js — the
// two implementations must stay in sync.
function normalizeIdentityText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function wineIdentityKey(wine) {
  return [
    normalizeIdentityText(wine && wine.year),
    normalizeIdentityText(wine && wine.producer),
    normalizeIdentityText(wine && wine.varietal),
  ].join('|');
}

module.exports = { normalizeIdentityText, wineIdentityKey };
