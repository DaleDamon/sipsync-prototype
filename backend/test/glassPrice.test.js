// The admin portal's save turns glass prices sent as text into numbers.
const test = require('node:test');
const assert = require('node:assert');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_JWT_SECRET = 'admin-secret';
const { store } = require('./support/fakeFirestore');
console.log = () => {};
const app = require('../server');

test('glass prices are saved as numbers, and untouched ones stay', async () => {
  const server = app.listen(0);
  store.set('restaurants/r1', { name: 'TAO' });
  store.set('restaurants/r1/wines/w1', { producer: 'A', price: 50, glassPrice: 12 });
  store.set('restaurants/r1/wines/w2', { producer: 'B', price: 50, glassPrice: 12 });
  const token = jwt.sign({ adminId: 'a', email: 'a', role: 'superadmin' }, 'admin-secret');
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/wines/restaurant/r1/batch`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ operations: [
      { action: 'add', wine: { producer: 'New', price: '77', glassPrice: '21' } },
      { action: 'add', wine: { producer: 'None', price: 60, glassPrice: '' } },
      { action: 'update', wineId: 'w1', wine: { price: 50, glassPrice: '13.5' } },
      { action: 'update', wineId: 'w2', wine: { price: 55 } },
    ] }),
  });
  server.close();
  assert.equal(res.status, 200, JSON.stringify(await res.json()));
  const wines = Object.fromEntries([...store].filter(([k]) => k.startsWith('restaurants/r1/wines/')).map(([, w]) => [w.producer, w.glassPrice]));
  assert.deepEqual(wines, { A: 13.5, B: 12, New: 21, None: null });
});
