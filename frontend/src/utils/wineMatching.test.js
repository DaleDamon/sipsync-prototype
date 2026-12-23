import { matchWineLists, winesNotInList, getChangedFields } from './wineMatching';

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
test('same price in different places: each keeps its own row, and a dropped one is removed', () => {
  const list = [saved('a', 68, 'Oakville'), saved('b', 68, 'Coombsville')];
  expect(summary(list, [w(68, 'Coombsville, Napa Valley'), w(68, 'Oakville')])).toEqual({ pairs: ['b', 'a'], gone: [] });
  expect(summary(list, [w(68, 'Oakville')])).toEqual({ pairs: ['a'], gone: ['b'] });
  expect(winesNotInList([list[0]], [w(68, 'Coombsville'), w(68, 'Oakville, Napa Valley')]).map(x => x.region)).toEqual(['Coombsville']);
});
test('glass price changes are reported; equal or empty values are not', () => {
  const g = (a, b) => getChangedFields(w(72, 'Napa', { glassPrice: a }), w(72, 'Napa', { glassPrice: b }));
  expect(g(18, 20)).toEqual([{ field: 'glassPrice', oldVal: '18', newVal: '20' }]);
  expect(g(null, 18)).toEqual([{ field: 'glassPrice', oldVal: '', newVal: '18' }]);
  expect(g(18, null)).toEqual([{ field: 'glassPrice', oldVal: '18', newVal: '' }]);
  expect(g(0, null)).toEqual([]);
  expect(g(undefined, '')).toEqual([]);
  expect(g(18, '18.00')).toEqual([]);
});

test('a wine saved as orange stays orange when a new menu reads as white; other changes still count', () => {
  const o = { ...saved('a', 60), type: 'orange' };
  const [pair] = matchWineLists([o], [w(60, 'Napa Valley', { type: 'white', glassPrice: 15 })]).pairs;
  expect(pair.wine.type).toBe('orange');
  expect(getChangedFields(pair.existing, pair.wine).map(c => c.field)).toEqual(['glassPrice']);
  const [back] = matchWineLists([{ ...o, type: 'white' }], [w(60, 'Napa Valley', { type: 'orange' })]).pairs;
  expect(getChangedFields(back.existing, back.wine)).toEqual([{ field: 'type', oldVal: 'white', newVal: 'orange' }]);
});
