import { wineNameSplit } from './wineLabels';

// Shared presentation helpers for the Find Wines result card and the
// Server Card. Display only: stored values and the matching math are
// unchanged.

// The producer (headline), the wine's own name, and its grapes, each for
// its own line: "Far Niente" / "Post & Beam" / "Cabernet Sauvignon".
// Lists store name and grapes together in either order, so wineNameSplit
// pulls them apart. line joins them for one-line spots (backup row).
export function wineNameParts(wine) {
  const { producer, name, grapes } = wineNameSplit(wine);
  return { producer, name, grapes, line: [name, grapes].filter(Boolean).join(' · ') };
}

// "2023 · Paso Robles, California"
export function wineMeta(wine) {
  return [wine.year, wine.region].map((v) => (v || '').toString().trim()).filter(Boolean).join(' · ');
}

// Lets a one-word name like "(Syrah/Grenache/Mourvèdre)" break after each
// slash rather than mid-letter.
export function breakAtSlashes(text) {
  return (text || '').replace(/\//g, '/\u200B');
}

// Bottle and glass prices, with the size the user searched for first.
// alt is the other size, if the wine is sold both ways.
export function priceParts(wine, glassFirst) {
  const bottle = wine.price > 0 ? Number(wine.price) : 0;
  const glass = wine.glassPrice > 0 ? Number(wine.glassPrice) : 0;
  if (glassFirst && glass) return { main: glass, unit: 'glass', alt: bottle ? { price: bottle, unit: 'bottle' } : null };
  if (bottle) return { main: bottle, unit: 'bottle', alt: glass ? { price: glass, unit: 'glass' } : null };
  if (glass) return { main: glass, unit: 'glass', alt: null };
  return null;
}

// Match % colours: the thresholds and ring colours the app already uses
// (green above 87%, yellow 70-87%, red below 70%). The band name lets CSS
// give the number a darker shade so yellow stays readable on white.
export function matchBand(percent) {
  if (percent > 87) return { band: 'green', ring: '#4CAF50' };
  if (percent >= 70) return { band: 'yellow', ring: '#FFC107' };
  return { band: 'red', ring: '#FF6B6B' };
}

// The four taste ranges. prefKey is the preference field, wineKey the
// wine field; both use the same three-step words.
export const TASTE_RANGES = [
  { name: 'Acidity', low: 'Soft', high: 'Zesty', prefKey: 'acidity', wineKey: 'acidity' },
  { name: 'Tannins', low: 'Smooth', high: 'Grippy', prefKey: 'tannins', wineKey: 'tannins' },
  { name: 'Body', low: 'Light', high: 'Full', prefKey: 'bodyWeight', wineKey: 'bodyWeight' },
  { name: 'Sweetness', low: 'Dry', high: 'Sweet', prefKey: 'sweetness', wineKey: 'sweetnessLevel' },
];

// The word for one taste value, the same everywhere: sliders, quiz result, Profile.
const TASTE_WORDS = {
  acidity: { low: 'Soft', medium: 'Balanced', high: 'Zesty' },
  tannins: { low: 'Smooth', medium: 'Balanced', high: 'Grippy' },
  body: { light: 'Light', medium: 'Medium-bodied', full: 'Full' },
  sweetness: { dry: 'Dry', medium: 'A touch sweet', sweet: 'Sweet' },
};
export const tasteWord = (dimension, value) => TASTE_WORDS[dimension]?.[value] || value;

const POSITIONS = { low: 0, light: 0, dry: 0, medium: 1, high: 2, full: 2, sweet: 2 };

export function tastePosition(value) {
  const pos = POSITIONS[String(value || '').toLowerCase()];
  return pos === undefined ? null : pos;
}

// Whether these preferences say anything about taste, not only price or size.
export const tellsTaste = (preferences) =>
  TASTE_RANGES.some((range) => tastePosition(preferences?.[range.prefKey]) !== null);

const TYPE_LABELS = {
  red: { label: 'Red wine', swatch: '#8b0000' },
  white: { label: 'White wine', swatch: '#e2cf8c' },
  rose: { label: 'Rosé', swatch: '#f0a3b1' },
  'rosé': { label: 'Rosé', swatch: '#f0a3b1' },
  orange: { label: 'Orange wine', swatch: '#e08a2e' },
  sparkling: { label: 'Sparkling', swatch: '#cfdcea' },
  dessert: { label: 'Dessert wine', swatch: '#c98a2b' },
};

export function wineTypeLabel(type) {
  const key = String(type || '').toLowerCase();
  return TYPE_LABELS[key] || (key ? { label: key.charAt(0).toUpperCase() + key.slice(1), swatch: '#999999' } : null);
}

export function sameWineType(a, b) {
  const norm = (t) => (String(t || '').toLowerCase() === 'rosé' ? 'rose' : String(t || '').toLowerCase());
  return norm(a) === norm(b);
}
