import { toggleFilter, filterParams, hasFilters, EMPTY_FILTERS } from './WineSearchFilters';

const place = (value) => ({ value, label: value });

test('a narrower or wider place replaces the one it belongs to', () => {
  let f = toggleFilter(EMPTY_FILTERS, 'region', place('italy'));
  f = toggleFilter(f, 'region', place('united states'));
  f = toggleFilter(f, 'region', place('united states>california'));
  expect(f.region.map(o => o.value)).toEqual(['italy', 'united states>california']);
  f = toggleFilter(f, 'region', place('united states'));
  expect(f.region.map(o => o.value)).toEqual(['italy', 'united states']);
});
test('choosing again removes it, and choices become search parameters', () => {
  let f = toggleFilter(EMPTY_FILTERS, 'year', { value: '2020', label: '2020' });
  f = toggleFilter(f, 'grape', { value: 'Syrah / Shiraz', label: 'Syrah / Shiraz' });
  expect(filterParams(f)).toBe('&grape=Syrah%20%2F%20Shiraz&year=2020');
  f = toggleFilter(toggleFilter(f, 'year', { value: '2020' }), 'grape', { value: 'Syrah / Shiraz' });
  expect(hasFilters(f)).toBe(false);
});
