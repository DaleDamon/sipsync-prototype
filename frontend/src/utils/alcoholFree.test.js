import fs from 'fs';
import path from 'path';
import { isAlcoholFree } from './alcoholFree';
import { currentPreferences } from './quizProfiles';
import { keepTablePick, tablePickToRate, dropTablePick } from './ratings';

test('matches the server on what counts as alcohol-free', () => {
  const words = (f) => fs.readFileSync(path.resolve(process.cwd(), f), 'utf8').match(/WORDS = (.*);/)[1];
  expect(words('src/utils/alcoholFree.js')).toBe(words('../backend/utils/alcoholFree.js'));
  expect(isAlcoholFree({ displayName: 'Oddbird Blanc de Blancs — Liberated from Alcohol' })).toBe(true);
  expect(isAlcoholFree({ varietal: 'Brut Zero' })).toBe(false);
});

test('a saved $1,000 starting maximum is dropped; a chosen one stays', () => {
  const max = (n) => currentPreferences('Tannin Titan', { priceRange: { min: 0, max: n } }).priceRange.max;
  expect(max(1000)).toBeNull();
  expect(max(80)).toBe(80);
});

test("only the person who was signed in is asked about the table's bottle", () => {
  const tomorrow = Date.now() + 15 * 3600e3;
  keepTablePick({ wineId: 'w', wineName: 'Barolo' }, 'ana');
  expect(tablePickToRate('ben', tomorrow)).toBeNull();
  expect(tablePickToRate(undefined, tomorrow)).toBeNull();
  expect(tablePickToRate('ana', tomorrow).wineName).toBe('Barolo');
  dropTablePick();
});
