import { winesToRate } from './ratings';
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
