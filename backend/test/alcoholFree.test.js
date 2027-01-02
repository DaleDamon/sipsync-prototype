const test = require('node:test');
const assert = require('node:assert/strict');
const { isAlcoholFree } = require('../utils/alcoholFree');
const { calculateMatchScore } = require('../utils/wineScoring');

test('the ways Chicago menus say alcohol-free', () => {
  for (const varietal of ['Dealcoholized Sparkling', 'Alsatian Blend (Alcohol Free)', 'Premium Red Zero (Alcohol-Removed)',
    'Blanc de Blancs (Chardonnay) — Liberated from Alcohol', 'Non-Alcoholic Sparkling Brut Rosé', 'Le Blanc (Nonalcoholic)',
    'Grenache/Cinsault (Zero Alcohol)', 'Zero Point Five (Pinot Noir)']) assert.ok(isAlcoholFree({ varietal }), varietal);
  for (const varietal of ['Crémant Brut Zéro', 'Dosage Zéro', 'Pinot Noir (Zero Dosage)', 'Alzero', 'Sauvignon Blanc']) assert.ok(!isAlcoholFree({ varietal }), varietal);
  assert.ok(!isAlcoholFree({ producer: '00 (Zero Zero)', varietal: 'Pinot Noir VGR' }));
});

test('a blank price bound is no limit, so it costs nothing', () => {
  const wine = { price: 2400, acidity: 'high' };
  const at = (priceRange) => calculateMatchScore({ acidity: 'high', priceRange }, wine);
  assert.equal(at({ min: 0, max: null }), 1);
  assert.equal(at({ min: 0, max: 1000 }), 0.75);
});
