import { groupVintages, priceComparison } from './vintages';

const w = (year, price, x = {}) => ({ producer: 'Caymus', varietal: 'Cabernet Sauvignon', region: 'Napa Valley', year, price, ...x });

test('vintages share a card, newest first, each with its own price', () => {
  const cards = groupVintages([w('2021', 180), w('2022', 165)]);
  expect(cards.map(c => c.vintages.map(v => [v.year, v.price]))).toEqual([[['2022', 165], ['2021', 180]]]);
  expect(cards[0].first.year).toBe('2021');
});
test('the same vintage at two prices, another place, or another wine stays on its own card', () => {
  expect(groupVintages([w('2021', 180), w('2021', 400)]).length).toBe(2);
  expect(groupVintages([w('2021', 180), w('2022', 165, { region: 'Oakville, Napa Valley' })]).length).toBe(2);
  expect(groupVintages([w('2021', 180), w('2022', 165, { varietal: 'Special Selection (Cabernet Sauvignon)' })]).length).toBe(2);
});
test('price comparison keeps vintages apart', () => {
  const at = (id, year, price, x) => ({ ...w(year, price, x), restaurantId: id, restaurantName: id });
  const r = priceComparison(w('2021', 180), [at('A', '2021', 180), at('B', '2021', 150), at('C', '2022', 90), at('D', '2021', 0, { glassPrice: 30 })]);
  expect(r.thisYear.map(o => o.restaurantId)).toEqual(['B', 'A', 'D']);
  expect(r.otherYears.map(o => o.restaurantId)).toEqual(['C']);
  expect([r.thisYearRestaurants, r.restaurants]).toEqual([3, 4]);
});
