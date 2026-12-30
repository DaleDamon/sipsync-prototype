// Ratings nudge the matches of the person who made them, and nobody else's.
const test = require('node:test');
const assert = require('node:assert');

process.env.JWT_SECRET = 'test-secret';
const { store } = require('./support/fakeFirestore');
const { signUserToken } = require('../utils/userTokens');
const { learnFrom, MAX_SHIFT } = require('../utils/learnedTaste');
const app = require('../server');
let base; let server;
test.before(() => new Promise((ok) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}/api`; ok(); }); }));
test.after(() => server.close());

const taste = (type, acidity, tannins, bodyWeight) => ({ type, acidity, tannins, bodyWeight, sweetnessLevel: 'dry', flavorProfile: [] });
const saved = (wineName, rating, t) => ({ wineId: wineName, wineName, rating, wineType: t.type, ...t });
const big = taste('red', 'medium', 'high', 'full'); const light = taste('red', 'medium', 'low', 'light');
const ratings = [saved('Titan', 'cellar', big), saved('Titan 2', 'pour', big), saved('Thin', 'pass', light)];

test('nothing before three ratings; then loved styles rise and passed ones fall, within the limit', () => {
  assert.equal(learnFrom(ratings.slice(0, 2)), null);
  assert.equal(learnFrom([...ratings.slice(0, 2), saved('x', '', big)]), null);
  const learned = learnFrom(ratings);
  const up = learned({ wineId: 'n', producer: 'New', ...big }); const down = learned({ wineId: 'm', producer: 'M', ...light });
  assert.ok(up.shift > 0.04 && up.shift <= MAX_SHIFT, String(up.shift));
  assert.equal(up.note, 'Tastes like the Titan you loved');
  assert.ok(down.shift < 0 && down.shift >= -MAX_SHIFT);
  assert.deepEqual(learned({ wineId: 'w', producer: 'W', ...taste('white', 'medium', 'high', 'full') }), { shift: 0, note: null });
  assert.equal(learned({ wineId: 'Thin', producer: 'Thin', ...light }).note, 'You passed on this one');
});

test('matches use the ratings of whoever is signed in, and a new rating counts at once', async () => {
  const ANA = '3125550001';
  store.set('restaurants/r1', { name: 'Aba' });
  store.set('restaurants/r1/wines/big', { producer: 'Big', varietal: 'X', price: 60, ...big });
  store.set('restaurants/r1/wines/light', { producer: 'Light', varietal: 'X', price: 50, ...light });
  store.set(`users/${ANA}`, { name: 'Ana' });
  ratings.slice(0, 2).forEach((r) => store.set(`users/${ANA}/pairing_history/${r.wineId}`, r));
  store.set(`users/${ANA}/pairing_history/Thin`, { ...ratings[2], rating: '' });
  const auth = { Authorization: `Bearer ${signUserToken({ userId: ANA, phoneNumber: ANA })}` };
  const send = (method, path, body, headers) => fetch(`${base}/${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }).then((r) => r.json());
  const find = (headers) => send('POST', 'pairings/find', { restaurantId: 'r1', userPreferences: { acidity: 'medium', bodyWeight: 'medium', tannins: 'medium' } }, headers);
  const names = (d) => d.matches.map((w) => w.producer);
  assert.deepEqual(names(await find()), ['Light', 'Big']); // a tie: cheaper first
  assert.equal((await find(auth)).ratingsUsed, 0);
  await send('PATCH', 'pairings/rating', { userId: ANA, pairingHistoryId: 'Thin', rating: 'pass' }, auth);
  const hers = await find(auth);
  assert.deepEqual([names(hers), hers.ratingsUsed], [['Big', 'Light'], 3]);
  assert.equal('baseScore' in hers.matches[0], false);
  assert.deepEqual(names(await find({ Authorization: 'Bearer nonsense' })), ['Light', 'Big']);
});
