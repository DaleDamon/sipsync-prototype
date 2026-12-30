// Wines at the same match % run from the lowest price to the highest.
const test = require('node:test');
const assert = require('node:assert');

process.env.JWT_SECRET = 'test-secret';
const { store } = require('./support/fakeFirestore');
const app = require('../server');
let base; let server;
test.before(() => new Promise((ok) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}/api`; ok(); }); }));
test.after(() => server.close());

const wine = (producer, price, glassPrice, over) => store.set(`restaurants/r1/wines/${producer}`, {
  producer, varietal: 'X', type: 'red', price, glassPrice, acidity: 'medium', tannins: 'medium', bodyWeight: 'medium', sweetnessLevel: 'dry', flavorProfile: [], ...over,
});
store.set('restaurants/r1', { name: 'Aba' });
wine('Bottle', 60, 0);
wine('A glass', 0, 17);
wine('B glass', 0, 15);
wine('Unpriced', 0, 0);
wine('Off', 20, 0, { acidity: 'high' });

test('same match %: lowest price first, glass-only wines by their glass price', async () => {
  const res = await fetch(`${base}/pairings/find`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ restaurantId: 'r1', userPreferences: { acidity: 'medium', tannins: 'medium', bodyWeight: 'medium', sweetness: 'dry' } }),
  });
  assert.deepEqual((await res.json()).matches.map((w) => w.producer), ['B glass', 'A glass', 'Bottle', 'Unpriced', 'Off']);
});
