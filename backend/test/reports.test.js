// Wine reports clear when resolved, and feedback reaches the portal.
const test = require('node:test');
const assert = require('node:assert');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_JWT_SECRET = 'admin-secret';
const { store } = require('./support/fakeFirestore');
const { signUserToken } = require('../utils/userTokens');
const app = require('../server');
let base; let server;
test.before(() => new Promise((ok) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}/api`; ok(); }); }));
test.after(() => server.close());

const admin = jwt.sign({ adminId: 'a1', email: 'a@b.co', role: 'superadmin' }, 'admin-secret');
const call = async (token, method, path, body) => {
  const res = await fetch(`${base}/${path}`, {
    method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await res.json() };
};
const PEOPLE = ['3125550101', '3125550102', '3125550103'];
const as = (id) => signUserToken({ userId: id, phoneNumber: id });
const WINE = 'restaurants/r1/wines/w1';

test.beforeEach(() => {
  store.clear();
  store.set('admins/a1', { email: 'a@b.co', role: 'superadmin' });
  store.set('restaurants/r1', { name: 'Aba' });
  store.set(WINE, { producer: 'P', varietal: 'V', price: 60 });
  PEOPLE.forEach((id, i) => store.set(`users/${id}`, { name: `Person ${i + 1}` }));
});
const report = (id, more) => call(as(id), 'POST', 'wines/flag', { restaurantId: 'r1', wineId: 'w1', flagType: 'wrong_price', ...more });

test('the mark on a wine goes away as its reports are resolved, and it can be reported again', async () => {
  for (const id of PEOPLE) assert.equal((await report(id)).status, 200);
  assert.equal(store.get(WINE).flagCount, 3);
  assert.equal((await report(PEOPLE[0])).status, 409);

  const { flags } = (await call(admin, 'GET', 'wines/flags')).body;
  for (const [i, flag] of flags.entries()) {
    assert.equal((await call(admin, 'POST', `wines/flags/${flag.flagId}/resolve`)).status, 200);
    assert.equal(store.get(WINE).flagCount, 2 - i);
  }
  assert.equal((await report(PEOPLE[0])).status, 200);
  assert.equal(store.get(WINE).flagCount, 1);
});

test('a report on a wine that has left the list is kept, and can be resolved', async () => {
  store.delete(WINE);
  assert.equal((await report(PEOPLE[0])).status, 200);
  const { flags } = (await call(admin, 'GET', 'wines/flags')).body;
  assert.equal((await call(admin, 'POST', `wines/flags/${flags[0].flagId}/resolve`)).status, 200);
  assert.ok(!store.has(WINE));
  assert.equal((await call(admin, 'POST', 'wines/flags/none/resolve')).status, 404);
});

test('feedback is listed with a name and never a phone number', async () => {
  assert.equal((await call(as(PEOPLE[1]), 'POST', 'analytics/feedback', { text: 'Love it', currentScreen: 'map' })).status, 200);
  const { status, body } = await call(admin, 'GET', 'analytics/feedback');
  assert.equal(status, 200);
  assert.deepEqual([body.feedback[0].name, body.feedback[0].text, body.feedback[0].currentScreen], ['Person 2', 'Love it', 'map']);
  assert.ok(!JSON.stringify(body).includes(PEOPLE[1]));
  assert.equal((await call(as(PEOPLE[1]), 'GET', 'analytics/feedback')).status, 403);
});
