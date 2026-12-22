const test = require('node:test');
const assert = require('node:assert');
const { readLines, score } = require('../scripts/scoreAgainstText');

test('scores prices, vintages, invented rows, merged glass rows and grapes', () => {
  const lines = readLines(['List (part 1 of 1)\nRiesling\nTatomer - Vandenberg - Santa Barbara | 2016 | Bin 1 | BOTTLE $91\nLieu Dit - Estate - Santa Ynez | 2024 | Bin 2 | BOTTLE $1,064\n',
    'Hilt - Bench - Sta. Rita Hills | 2023 | Bin 3 | BOTTLE $98\nBy the Glass\nLieu Dit - Estate - Santa Ynez | 2024 | GLASS 6oz $16 / GLASS 9oz $24\n']);
  assert.strictEqual(lines.length, 4);
  const w = (producer, varietal, year, price, glassPrice = null) => ({ producer, varietal, year, price, glassPrice });
  const s = score(lines, [w('Tatomer', 'Vandenberg (Riesling)', '2016', 91), w('Lieu Dit', 'Estate (Riesling)', '2024', 1064, 16), w('Hilt', 'Bench (Pinot Noir)', '2023', 98), w('Opus One', 'Red Blend', '2018', 400)]);
  assert.strictEqual(s.correct, 3);
  assert.strictEqual(s.missing.length, 0);
  assert.strictEqual(s.invented.length, 1);
  assert.strictEqual(s.grape.length, 1);
  assert.match(s.grape[0], /Hilt/);
  const bad = score(lines, [w('Tatomer', 'Vandenberg (Riesling)', '2016', 19), w('Hilt', 'Bench (Riesling)', '2022', 98)]);
  assert.strictEqual(bad.price.length, 1);
  assert.strictEqual(bad.year.length, 1);
});
