// Orange as its own wine type, through the real app where it matters.
const test = require('node:test');
const assert = require('node:assert');

process.env.JWT_SECRET = 'test-secret';
const { store } = require('./support/fakeFirestore');
const { wineTypeOf } = require('../utils/wineTypes');
const { facetsOf } = require('../utils/wineFacets');
const { readQuery, matches } = require('../utils/wineSearch');
const app = require('../server');
let base; let server;
test.before(() => new Promise((ok) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}/api`; ok(); }); }));
test.after(() => server.close());

const wine = (type) => ({ producer: 'P', varietal: type, type, price: 60, acidity: 'medium', tannins: 'medium', bodyWeight: 'medium', sweetnessLevel: 'dry', flavorProfile: [] });
store.set('restaurants/r1', { name: 'Aba' });
['red', 'white', 'ros\u00e9', 'orange'].forEach((t) => store.set(`restaurants/r1/wines/${t}`, wine(t)));

const find = async (wineType, more = {}) => {
  const res = await fetch(`${base}/pairings/find`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ restaurantId: 'r1', userPreferences: { wineType, acidity: 'medium', ...more } }),
  });
  const data = await res.json();
  return { types: (data.matches || []).map((w) => w.type), typeOnList: data.typeOnList };
};

test('each type finds only itself: orange is not white, and red no longer brings ros\u00e9', async () => {
  for (const t of ['red', 'white', 'ros\u00e9', 'orange']) assert.deepEqual((await find(t)).types, [t]);
  assert.equal((await find('any')).types.length, 4);
});

test('an empty result says whether the list has that type at all', async () => {
  assert.deepEqual(await find('dessert'), { types: [], typeOnList: false });
  assert.deepEqual(await find('orange', { priceRange: { min: 0, max: 20 } }), { types: [], typeOnList: true });
});

test('type words are stored one way; anything unknown is refused', () => {
  assert.deepEqual(['Orange', 'skin-contact', 'amber', 'ramato', 'rose', 'White', 'beer', undefined].map(wineTypeOf), ['orange', 'orange', 'orange', 'orange', 'ros\u00e9', 'white', '', '']);
});

test('searching "orange" finds a wine saved as orange that the menu does not call orange', () => {
  const gravner = { producer: 'Gravner', varietal: 'Ribolla Gialla', region: 'Friuli', year: '2016', type: 'orange' };
  assert.ok(matches(gravner, readQuery({ keyword: 'orange' })));
  assert.ok(!matches({ ...gravner, type: 'white' }, readQuery({ keyword: 'orange' })));
  assert.deepEqual(facetsOf({ producer: 'P', varietal: 'Riserva', region: 'Soave, Italy', type: 'orange' }).grape, ['Garganega']);
});
