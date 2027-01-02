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

// A long list, 90 wines that match and 40 that don't, and one over budget.
store.set('restaurants/big', { name: 'Big' });
for (let i = 0; i < 130; i++) {
  store.set(`restaurants/big/wines/w${i}`, {
    producer: `P${String(i).padStart(3, '0')}`, varietal: 'X', type: 'red', price: 30 + i, glassPrice: 0,
    acidity: i < 90 ? 'low' : 'high', tannins: i < 90 ? 'low' : 'high', bodyWeight: i < 90 ? 'light' : 'full', sweetnessLevel: i < 90 ? 'dry' : 'sweet', flavorProfile: [],
  });
}
store.set('restaurants/big/wines/dear', { producer: 'Dear', varietal: 'X', type: 'red', price: 5000, flavorProfile: [] });

test('same match %: lowest price first, glass-only wines by their glass price', async () => {
  const res = await fetch(`${base}/pairings/find`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ restaurantId: 'r1', userPreferences: { acidity: 'medium', tannins: 'medium', bodyWeight: 'medium', sweetness: 'dry' } }),
  });
  assert.deepEqual((await res.json()).matches.map((w) => w.producer), ['B glass', 'A glass', 'Bottle', 'Unpriced', 'Off']);
});

test('the whole list can be reached: every match, then the rest', async () => {
  const find = async (body) => (await fetch(`${base}/pairings/find`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ restaurantId: 'big', userPreferences: { acidity: 'low', tannins: 'low', bodyWeight: 'light', sweetness: 'dry', priceRange: { min: 0, max: 1000 } }, ...body }),
  })).json();
  const everything = async (extra) => {
    const first = await find(extra);
    const seen = [...first.matches, ...first.moreMatches];
    for (let page = ['go']; page.length;) {
      page = (await find({ ...extra, offset: seen.length })).wines;
      seen.push(...page);
    }
    return { first, seen };
  };

  const { first, seen } = await everything({});
  assert.deepEqual([first.matchCount, first.listCount, first.outsideBudget], [90, 130, 1]);
  assert.equal(first.matches.length + first.moreMatches.length, 48);
  assert.equal(new Set(seen.map((w) => w.wineId)).size, 130);
  assert.ok(seen.slice(0, 90).every((w) => w.matchScore >= 0.6) && seen.slice(90).every((w) => w.matchScore < 0.6));

  // No tastes chosen: the list itself, lowest price first.
  const browse = await everything({ browse: true });
  assert.deepEqual(browse.seen.map((w) => w.price), Array.from({ length: 130 }, (_, i) => 30 + i));
  assert.equal(browse.first.matchCount, 130);
});
