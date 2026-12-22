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

// --- Place comparison ----------------------------------------------------
// Region text is worded inconsistently, so it is not part of the identity
// key. It does separate two wines that share a name, vintage and price.
const PLACE_FILLER = new Set(['valley', 'county', 'ava', 'aoc', 'aop', 'doc', 'docg', 'doca', 'do', 'igt', 'igp', 'the', 'of', 'los']);
const PLACE_SHORT = { sta: 'santa', ste: 'sainte', st: 'saint', mt: 'mount', mtn: 'mountain' };

function placeSegments(region) {
  return String(region || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[,;|/()\u2013\u2014]|\s-\s/)
    .map(part => part
      .split(/[^a-z0-9]+/)
      .filter(t => t && !PLACE_FILLER.has(t))
      .map(t => PLACE_SHORT[t] || t))
    .filter(tokens => tokens.length > 0);
}

// Same most-specific place: "Russian River" and "Russian River Valley,
// Sonoma County" match; "Oakville, Napa Valley" and "Napa Valley" do not.
// A blank region matches anything.
function samePlace(a, b) {
  const pa = placeSegments(a);
  const pb = placeSegments(b);
  if (!pa.length || !pb.length) return true;
  if (pa[0].join(' ') === pb[0].join(' ')) return true;
  return pa.flat().sort().join(' ') === pb.flat().sort().join(' ');
}

// Looser: one region may just be a less detailed version of the other.
function couldBeSamePlace(a, b) {
  if (samePlace(a, b)) return true;
  const ta = new Set(placeSegments(a).flat());
  const tb = new Set(placeSegments(b).flat());
  return [...ta].every(t => tb.has(t)) || [...tb].every(t => ta.has(t));
}

// --- Bottle size -----------------------------------------------------------
// '' for a standard 750ml bottle or when no size is given. A magnum is not
// the same purchase as a bottle, so sizes never merge, match or compare.
const SIZE_WORDS = [
  [/\bdouble magnum\b/, '3L'], [/\bmagnum\b/, '1.5L'], [/\bjeroboam\b/, '3L'], [/\bmethuselah\b/, '6L'],
  [/\b(half|demi)[ -]bottle\b/, '375ml'], [/\blarge format\b/, 'Large Format'],
];
function bottleSize(wine) {
  const text = `${(wine && wine.producer) || ''} ${(wine && wine.varietal) || ''}`.toLowerCase();
  // "3L and 6L": the menu does not say which one, so neither is claimed.
  if (/\d\s?(?:ml|cl|l|liters?)\s*(?:and|or|&|\/)\s*\d+(?:\.\d+)?\s?(?:ml|cl|l|liters?)\b/.test(text)) return 'Large Format';
  const m = text.match(/(?:^|[^\d.])(\d+(?:\.\d+)?)\s?-?(ml|cl|l|lt|liters?|litres?)\b/);
  if (m) {
    const ml = Math.round(parseFloat(m[1]) * (m[2] === 'ml' ? 1 : m[2] === 'cl' ? 10 : 1000));
    if (ml === 750) return '';
    if (ml >= 180 && ml <= 30000) return ml < 1000 ? `${ml}ml` : `${ml / 1000}L`;
  }
  const word = SIZE_WORDS.find(([re]) => re.test(text));
  return word ? word[1] : '';
}

module.exports = { bottleSize, normalizeIdentityText, wineIdentityKey, samePlace, couldBeSamePlace };
