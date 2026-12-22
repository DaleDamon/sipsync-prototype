import { matchWineLists, winesNotInList } from './wineMatching';

const w = (price, region = 'Napa Valley', extra = {}) =>
  ({ year: '2021', producer: 'Favia', varietal: 'Cabernet Sauvignon', region, price, ...extra });
const saved = (id, ...args) => ({ ...w(...args), wineId: id });
const summary = (existing, incoming) => {
  const r = matchWineLists(existing, incoming);
  return { pairs: r.pairs.map(p => p.existing && p.existing.wineId), gone: r.unmatchedExisting.map(e => e.wineId) };
};

test('same-named wines at different prices each match their own saved row', () => {
  expect(summary([saved('a', 561), saved('b', 420)], [w(420), w(561)])).toEqual({ pairs: ['b', 'a'], gone: [] });
});
test('a second same-named wine is new and does not disturb the first', () => {
  expect(summary([saved('a', 561)], [w(420), w(561)])).toEqual({ pairs: [null, 'a'], gone: [] });
});
test('a price change is still a change, matched by region when two share a name', () => {
  expect(summary([saved('a', 561)], [w(580)])).toEqual({ pairs: ['a'], gone: [] });
  expect(summary([saved('a', 100, 'Oakville'), saved('b', 110, 'Coombsville')], [w(112, 'Oakville'), w(99, 'Coombsville')])).toEqual({ pairs: ['a', 'b'], gone: [] });
});
test('a wine dropped from the menu is proposed for removal; exact repeats are not', () => {
  expect(summary([saved('a', 561), saved('b', 420)], [w(561)])).toEqual({ pairs: ['a'], gone: ['b'] });
  expect(summary([saved('a', 561), saved('b', 561)], [w(561)])).toEqual({ pairs: ['a'], gone: [] });
  expect(summary([saved('a', 561)], [])).toEqual({ pairs: [], gone: ['a'] });
});
test('append offers a same-named wine at a new price and skips saved ones', () => {
  expect(winesNotInList([saved('a', 561)], [w(561), w(420), w(0)]).map(x => x.price)).toEqual([420]);
});
