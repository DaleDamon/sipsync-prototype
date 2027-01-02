const test = require('node:test');
const assert = require('node:assert/strict');
const { menuWineType } = require('../utils/wineTypes');

test('sherry is a dessert wine; other whites from there are not', () => {
  for (const varietal of ['Fino Sherry', 'Manzanilla Papirusa (Palomino)', 'Palo Cortado', 'Rio Viejo Oloroso', 'Amontillado']) assert.equal(menuWineType({ type: 'white', varietal }), 'dessert');
  assert.equal(menuWineType({ type: 'white', varietal: 'Palomino Fino et al.' }), 'white');
  assert.equal(menuWineType({ type: 'red', varietal: 'Rioja, sherry cask' }), 'red');
  assert.equal(menuWineType({ type: 'rose' }), 'rosé');
});
