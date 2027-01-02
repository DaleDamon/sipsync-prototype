// Menus list sherry, port and after-dinner wines by the pour, and the price can
// be read as a bottle's. This finds bottle prices that look like a glass.
const SMALL_BOTTLE = /\b(187|200|250|300|330|375|500)\s?ml\b|\bsplit\b|\bhalf[- ]bottle\b|\bdemi\b|\bcarafe\b/i;
// Poured dearer than a table wine, so judged against a higher price.
const AFTER_DINNER = /\b(sherry|port|porto|madeira|marsala|malmsey|bual|sercial|manzanilla|oloroso|amontillado|palo cortado|sauternes|tokaji?|vin santo)\b/i;

const number = (v) => parseFloat(v) || 0;

// The middle glass price on the list; a usual one when it has few.
function typicalGlass(wines) {
  const prices = wines.map((w) => number(w.glassPrice)).filter((p) => p > 0).sort((a, b) => a - b);
  return prices.length >= 3 ? prices[Math.floor(prices.length / 2)] : 15;
}

export function looksLikePour(wine, wines) {
  const price = number(wine.price);
  if (!price || number(wine.glassPrice)) return false;
  const words = `${wine.producer || ''} ${wine.varietal || ''} ${wine.region || ''}`;
  if (SMALL_BOTTLE.test(words)) return false;
  const times = wine.type === 'dessert' || AFTER_DINNER.test(words) ? 2 : 1.5;
  return price <= typicalGlass(wines) * times;
}
