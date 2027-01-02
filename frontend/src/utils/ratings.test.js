import { winesToRate, ratingsNote, keepTablePick, dropTablePick, tablePickToRate } from './ratings';
import { currentPreferences, getProfileByName } from './quizProfiles';

test('asks about yesterday\'s wine, not tonight\'s, and gives up after two weeks', () => {
  const now = Date.parse('2026-12-31T12:00:00Z');
  const at = (hours, over = {}) => ({ saved_at: new Date(now - hours * 3600e3).toISOString(), ...over });
  const list = [at(2), at(15), at(15, { rating: 'pour' }), at(24 * 20)];
  expect(winesToRate(list, now)).toEqual([list[1]]);
});

test('an old Mellow Merlot copy becomes dry; settings someone changed stay', () => {
  const old = { ...getProfileByName('Mellow Merlot').preferences, sweetness: 'medium' };
  expect(currentPreferences('Mellow Merlot', old).sweetness).toBe('dry');
  expect(currentPreferences('Mellow Merlot', { ...old, acidity: 'high' }).sweetness).toBe('medium');
  expect(currentPreferences('Tannic Titan', old).sweetness).toBe('medium');
});

test('the two whites are corrected too, and a budget is kept', () => {
  const chenin = getProfileByName('Chenin Charmer').preferences;
  const old = { ...chenin, flavorNotes: ['citrus'], priceRange: { min: 0, max: 80 } };
  expect(currentPreferences('Chenin Charmer', old)).toEqual({ ...chenin, priceRange: { min: 0, max: 80 } });
});

test('ratings count down to three, then say they are in use', () => {
  const n = (k) => [...Array(5)].map((_, i) => ({ rating: i < k ? 'pour' : '' }));
  expect(ratingsNote(n(0))).toMatch(/^Rate 3 wines/);
  expect(ratingsNote(n(2))).toMatch(/^Rate 1 more wine and/);
  expect(ratingsNote(n(4))).toMatch(/use your 4 ratings/);
});

test("the table's bottle is asked about the next day, once", () => {
  keepTablePick({ wineId: 'w', wineName: 'Barolo' });
  expect(tablePickToRate()).toBeNull();
  const tomorrow = Date.now() + 15 * 3600e3;
  expect(tablePickToRate(null, tomorrow).wineName).toBe('Barolo');
  dropTablePick();
  expect(tablePickToRate(null, tomorrow)).toBeNull();
});
