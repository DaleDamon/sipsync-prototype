const test = require('node:test');
const assert = require('node:assert/strict');
const { store } = require('./support/fakeFirestore');
const { menuWineType } = require('../utils/wineTypes');
const { fixDrySherryType } = require('../scripts/drySherryType');

test('sherry is a dessert wine; other whites from there are not', () => {
  for (const varietal of ['Fino Sherry', 'Manzanilla Papirusa (Palomino)', 'Palo Cortado', 'Rio Viejo Oloroso', 'Amontillado']) assert.equal(menuWineType({ type: 'white', varietal }), 'dessert');
  assert.equal(menuWineType({ type: 'white', varietal: 'Palomino Fino et al.' }), 'white');
  assert.equal(menuWineType({ type: 'red', varietal: 'Rioja, sherry cask' }), 'red');
  assert.equal(menuWineType({ type: 'rose' }), 'rosé');
});

test('the one-time correction moves only the four named, once', async () => {
  const at = (r, w) => `restaurants/${r}/wines/${w}`;
  const boka = 'lzP0oR2UPMjg9idFu6P3';
  store.set(`restaurants/${boka}`, { name: 'Boka' });
  store.set('restaurants/gicmB3If7xBZsMT57RX3', { name: 'MJ' });
  store.set(at(boka, 'KyzAqTNauBGEnRalBM9B'), { type: 'white', varietal: 'Palo Cortado Peninsula (Palomino)', glassPrice: 10 });
  store.set(at(boka, 'other'), { type: 'white', varietal: 'Chablis' });
  store.set(at('gicmB3If7xBZsMT57RX3', 'g1HMmbLTtg3VTPsZumQv'), { type: 'white', varietal: 'Fino Sherry Vina Corrales (Palomino)' });
  assert.equal(await fixDrySherryType(), 2);
  assert.equal(store.get(at(boka, 'KyzAqTNauBGEnRalBM9B')).type, 'dessert');
  assert.equal(store.get(at(boka, 'KyzAqTNauBGEnRalBM9B')).glassPrice, 10);
  assert.equal(store.get(at(boka, 'other')).type, 'white');
  assert.equal(await fixDrySherryType(), 0);
});
