// The catalog in memory, page caps and browser protections.
const test = require('node:test');
const assert = require('node:assert');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_JWT_SECRET = 'admin-secret';
const { store, count } = require('./support/fakeFirestore');
const { db } = require('../firebase');
const cache = require('../utils/wineCache');
console.log = () => {};
const app = require('../server');
const admin = { Authorization: `Bearer ${jwt.sign({ adminId: 'a', email: 'a', role: 'superadmin' }, 'admin-secret')}` };

let server; let base;
test.before(() => { server = app.listen(0); base = `http://127.0.0.1:${server.address().port}/api`; });
test.after(() => server.close());
test.beforeEach(() => {
  store.clear(); cache.forgetWineCache();
  store.set('restaurants/r1', { name: 'Aba', city: 'Chicago' });
  store.set('restaurants/r2', { name: 'Boka', city: 'Chicago' });
  store.set('restaurants/r1/wines/w1', { producer: 'Ridge', price: 50, type: 'red', secretNote: 'x' });
  store.set('restaurants/r2/wines/w2', { producer: 'Gaja', price: 90, type: 'red' });
});
const get = async (path, headers) => (await fetch(base + path, { headers })).json();
const send = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('the catalog is read once, then only the restaurant that changed', async () => {
  const first = await get('/restaurants');
  assert.deepEqual(first.restaurants.map((r) => [r.restaurantId, r.name, r.wineCount]), [['r1', 'Aba', 1], ['r2', 'Boka', 1]]);
  count.reads = 0;
  await get('/restaurants');
  await get('/wines/search?keyword=ridge');
  await get('/wines/restaurant/r1');
  assert.equal(count.reads, 0);

  // Not marked, so not noticed: proves Boka is left alone below.
  store.set('restaurants/r2/wines/w2', { producer: 'Quiet', price: 1, type: 'red' });
  const res = await send('/wines/restaurant/r1/batch', { operations: [{ action: 'update', wineId: 'w1', wine: { price: 61 } }, { action: 'add', wine: { producer: 'New', price: 5 } }] }, admin);
  assert.equal(res.status, 200);
  const { wines } = await cache.getWineCache(db);
  assert.deepEqual(wines.map((w) => [w.producer, w.price]).sort(), [['Gaja', 90], ['New', 5], ['Ridge', 61]]);
  assert.equal((await get('/restaurants')).restaurants[0].wineCount, 2);
});

test('a change made by a script or another server shows within a minute', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1e12 });
  await cache.getWineCache(db);
  store.set('restaurants/r2/wines/w2', { producer: 'Gaja', price: 95, type: 'red' });
  store.set('system/catalogMarks', { restaurants: { r2: 'elsewhere' } });
  await cache.getWineCache(db);
  t.mock.timers.tick(cache.CHECK_EVERY_MS);
  await cache.getWineCache(db); // starts the look, answers at once
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await cache.getWineCache(db)).wines[1].price, 95);

  store.set('restaurants/r1/wines/w1', { producer: 'Unmarked', price: 1 });
  t.mock.timers.tick(cache.FULL_READ_EVERY_MS);
  await cache.getWineCache(db);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await cache.getWineCache(db)).wines[0].producer, 'Unmarked');
});

test('a removed restaurant goes, and many visitors at once share one read', async () => {
  count.reads = 0;
  await Promise.all(Array.from({ length: 10 }, () => cache.getWineCache(db)));
  assert.equal(count.reads, 4);
  store.delete('restaurants/r1'); store.delete('restaurants/r1/wines/w1');
  await cache.markChanged(db, 'r1');
  const view = await cache.getWineCache(db);
  assert.deepEqual([view.restaurants.length, view.wines.length], [1, 1]);
});

test('a page of search is at most 100 wines, and the portal alone sees every field', async () => {
  for (let i = 0; i < 250; i++) store.set(`restaurants/r1/wines/x${i}`, { producer: `Ridge ${i}`, price: 5, type: 'red' });
  const size = async (q) => { const d = await get(`/wines/search?keyword=ridge${q}`); return [d.results.flatMap((r) => r.wines).length, d.totalWines]; };
  assert.deepEqual(await size(''), [100, 251]);
  assert.deepEqual(await size('&limit=5000'), [100, 251]);
  assert.deepEqual(await size('&limit=100&offset=200'), [51, 251]);
  assert.deepEqual(await size('&limit=5&offset=-9'), [5, 251]);
  const wine = (d) => d.wines.find((w) => w.wineId === 'w1');
  assert.equal(wine(await get('/wines/restaurant/r1', admin)).secretNote, 'x');
  for (let i = 0; i < 62; i++) assert.ok((await fetch(`${base}/wines/restaurant/r1`, { headers: admin })).ok);
  const statuses = [];
  for (let i = 0; i < 62; i++) statuses.push((await fetch(`${base}/wines/restaurant/r1`)).status);
  assert.equal(statuses[0], 200); assert.equal(statuses.at(-1), 429);
});

test('other sites, big requests and frames are refused', async () => {
  const from = async (origin) => (await fetch(`${base}/health`, { headers: { Origin: origin } })).headers;
  assert.equal((await from('https://sipsync.tech')).get('access-control-allow-origin'), 'https://sipsync.tech');
  assert.equal((await from('https://sipsync.onrender.com')).get('access-control-allow-origin'), 'https://sipsync.onrender.com');
  assert.equal((await from('https://evil.example')).get('access-control-allow-origin'), null);
  const h = await from('https://sipsync.tech');
  assert.equal(h.get('x-frame-options'), 'DENY'); assert.equal(h.get('x-powered-by'), null);
  const big = 'x'.repeat(200 * 1024);
  const refused = await send('/pairings/find', { big });
  assert.deepEqual([refused.status, await refused.json()], [413, { error: 'That is too large to send.' }]);
  assert.equal((await send('/ai/parse-menu', { big })).status, 401);
  assert.equal((await send('/wines/restaurant/r1/batch', { operations: [], big }, admin)).status, 200);
  const bad = await send('/pairings/find', '{oops');
  assert.deepEqual([bad.status, await bad.json()], [400, { error: 'The request could not be read.' }]);
});
