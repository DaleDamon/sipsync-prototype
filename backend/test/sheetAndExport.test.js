// Spreadsheet prices survive the AI, and the events download covers guests.
const test = require('node:test');
const assert = require('node:assert');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_JWT_SECRET = 'admin-secret';
const { store } = require('./support/fakeFirestore');
const { rowsForAI, withSheetPrices } = require('../utils/sheetRows');
const app = require('../server');
let base; let server;
test.before(() => new Promise((ok) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}/api`; ok(); }); }));
test.after(() => server.close());

test('each answer gets its own row\'s prices, in any order', () => {
  const wines = [
    { producer: 'A', varietal: 'Syrah', price: 85, glassPrice: 21 },
    { producer: 'B', varietal: 'Gamay', price: 0, glassPrice: null, unreadPrice: { price: 'market' } },
    { producer: 'C', varietal: 'Merlot', price: 60, glassPrice: null },
  ];
  assert.deepEqual(rowsForAI(wines)[1], { row: 1, producer: 'B', varietal: 'Gamay', price: 0 });
  const out = withSheetPrices([
    { row: 2, producer: 'C', price: 6 }, { producer: 'b', varietal: 'gamay', price: 40 }, { row: 0, producer: 'A', price: 0 },
  ], wines);
  assert.deepEqual(out, [
    { producer: 'C', price: 60, glassPrice: null },
    { producer: 'b', varietal: 'gamay', price: 0, glassPrice: null, unreadPrice: { price: 'market' } },
    { producer: 'A', price: 85, glassPrice: 21 },
  ]);
});

test('the events download has guests, sweetness and flavors, and leaves our own visits out', async () => {
  store.clear();
  store.set('users/u1', { name: 'Ana' });
  store.set('users/us', { name: 'Us', excludeFromStats: true });
  store.set('restaurants/r1', { name: 'Aba' });
  store.set('restaurants/r1/wines/w1', { producer: 'P', varietal: 'V', price: 60 });
  const at = (n) => new Date(Date.UTC(2026, 11, 20, 18, n));
  store.set('events/e1', { userId: 'u1', eventType: 'filter_applied', restaurantId: 'r1', timestamp: at(1), filterState: { wineType: 'red', sweetness: 'dry', flavorNotes: ['oak', 'cherry'] } });
  store.set('guest_events/g1', { visitorId: 'v1', eventType: 'restaurant_view', restaurantId: 'r1', timestamp: at(2) });
  store.set('guest_events/g2', { visitorId: 'v2', eventType: 'visit', signedIn: true, timestamp: at(3) });
  store.set('guest_events/g3', { visitorId: 'v3', eventType: 'visit', timestamp: at(4) });
  store.set('visitor_links/v3', { userId: 'us' });
  const token = jwt.sign({ adminId: 'a1', role: 'superadmin' }, 'admin-secret');
  const res = await fetch(`${base}/analytics/events/export.csv?from=2026-12-01&to=2026-12-31`, { headers: { Authorization: `Bearer ${token}` } });
  const lines = (await res.text()).split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[1], /Restaurant View,Guest,,Aba,/);
  assert.match(lines[2], /Filter Applied,Ana,u1,Aba,.*type:red \| sweetness:dry \| flavors:oak\+cherry$/);
});
