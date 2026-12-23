// Table Mode scoring, through the real app.
const test = require('node:test');
const assert = require('node:assert');

process.env.JWT_SECRET = 'test-secret';
const { store } = require('./support/fakeFirestore');
const { signUserToken } = require('../utils/userTokens');
const app = require('../server');
let base; let server;
test.before(() => new Promise((ok) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}/api/tables`; ok(); }); }));
test.after(() => server.close());

const wine = (over) => ({ producer: 'P', varietal: 'V', price: 60, glassPrice: 12, acidity: 'medium', tannins: 'medium', bodyWeight: 'medium', sweetnessLevel: 'dry', flavorProfile: [], ...over });
store.set('restaurants/r1', { name: 'Aba' });
store.set('restaurants/r1/wines/middle', wine({ type: 'white' }));
store.set('restaurants/r1/wines/bold', wine({ type: 'red', acidity: 'high', tannins: 'high', bodyWeight: 'full' }));
store.set('restaurants/r1/wines/fizz', wine({ type: 'sparkling' }));

const BOLD = { wineType: 'any', acidity: 'high', tannins: 'high', bodyWeight: 'full', sweetness: 'dry', flavorNotes: [], priceRange: { min: 0, max: 1000 } };
const NEUTRAL = { ...BOLD, acidity: 'medium', tannins: 'medium', bodyWeight: 'medium', sweetness: 'medium' };
const post = async (path, body, headers = {}) => (await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })).json();
const start = (host) => post('', { restaurantId: 'r1', host }, { Authorization: `Bearer ${signUserToken({ userId: '3125550009', phoneNumber: '3125550009' })}` });
const look = async (t) => (await fetch(`${base}/${t.code}`, { headers: { 'X-Table-Participant': t.participantId, 'X-Table-Secret': t.secret } })).json();

test('someone with no preference gets no score, but their deal-breakers count', async () => {
  const table = await start({ displayName: 'Dee', preferences: NEUTRAL, source: 'none', dealBreakers: { excludedTypes: ['sparkling'] } });
  const alone = await look(table);
  assert.deepEqual(alone.lanes, { greatForEveryone: [], goodCompromise: [], btgPicks: [] });

  await post(`/${table.code}/join`, { displayName: 'Bo', preferences: BOLD, source: 'quickpick' });
  const { lanes } = await look(table);
  const all = [...lanes.greatForEveryone, ...lanes.goodCompromise];
  assert.equal(all[0].wine.wineId, 'bold');
  assert.equal(all[0].minScore, 1);
  assert.deepEqual(all[0].perPerson.map((p) => p.displayName), ['Bo']);
  assert.ok(!all.some((e) => e.wine.wineId === 'fizz'));
  assert.deepEqual(lanes.btgPicks.map((p) => p.displayName), ['Bo']);
});

test('two people with tastes are both scored, as before', async () => {
  const table = await start({ displayName: 'Dee', preferences: NEUTRAL, source: 'profile' });
  await post(`/${table.code}/join`, { displayName: 'Bo', preferences: BOLD, source: 'quickpick' });
  const { lanes } = await look(table);
  assert.deepEqual(lanes.greatForEveryone[0].perPerson.map((p) => p.displayName), ['Dee', 'Bo']);
});
