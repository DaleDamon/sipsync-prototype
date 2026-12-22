import { wineIdentityKey, samePlace, bottleSize } from './wineIdentity';

// One card per wine, with its vintages listed on it. Different vintages are
// different wines, so each keeps its own price. Two bottles of the SAME
// vintage at different prices are different wines too and never share a card.
const yearOf = (wine) => String(wine.year || '').trim();
const nameKey = (wine) => wine.wineKey || wineIdentityKey({ ...wine, year: '' });

// A blank year usually means the menu left it out, not that the wine is a
// true non-vintage blend, so only call it NV when the menu does.
export const vintageLabel = (wine) => yearOf(wine) || 'Vintage not listed';

export const sameWineAnyYear = (a, b) => nameKey(a) === nameKey(b) && bottleSize(a) === bottleSize(b) && samePlace(a.region, b.region);

export function groupVintages(wines) {
  const cards = [];
  const byKey = new Map();
  wines.forEach(wine => {
    const key = nameKey(wine);
    if (!byKey.has(key)) byKey.set(key, []);
    const card = byKey.get(key).find(c =>
      c.every(w => yearOf(w) !== yearOf(wine) && bottleSize(w) === bottleSize(wine) && samePlace(w.region, wine.region)));
    if (card) { card.push(wine); return; }
    const fresh = [wine];
    byKey.get(key).push(fresh);
    cards.push(fresh);
  });
  return cards.map(card => ({
    first: card[0], // what put the card in this position (best match, lowest price)
    vintages: [...card].sort((a, b) => yearOf(b).localeCompare(yearOf(a))),
  }));
}

// Where else this wine is sold: its own vintage first, then the others.
export function priceComparison(wine, offers) {
  const same = offers.filter(o => sameWineAnyYear(o, wine));
  const price = (o) => (o.price > 0 ? o.price : Number.POSITIVE_INFINITY);
  const byPrice = (a, b) => (price(a) - price(b) || 0) || (a.glassPrice || 0) - (b.glassPrice || 0);
  const thisYear = same.filter(o => yearOf(o) === yearOf(wine)).sort(byPrice);
  const otherYears = same.filter(o => yearOf(o) !== yearOf(wine))
    .sort((a, b) => yearOf(b).localeCompare(yearOf(a)) || byPrice(a, b));
  const restaurants = (list) => new Set(list.map(o => o.restaurantId)).size;
  return { thisYear, otherYears, thisYearRestaurants: restaurants(thisYear), restaurants: restaurants(same) };
}
