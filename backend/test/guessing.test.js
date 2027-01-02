// Names are plain text, codes can't be guessed, and downloads can't run formulas.
const test = require('node:test');
const assert = require('node:assert');

process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_JWT_SECRET = 'admin-secret';
const { store } = require('./support/fakeFirestore');
const { signUserToken } = require('../utils/userTokens');
const { csvCell } = require('../utils/csvCell');
const app = require('../server');
let base; let server;
test.before(() => new Promise((ok) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}/api`; ok(); }); }));
test.after(() => server.close());
const ME = '3125550101';
const call = async (method, path, body, from = '9.9.9.9') => {
  const res = await fetch(`${base}/${path}`, {
    method, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': from, Authorization: `Bearer ${signUserToken({ userId: ME, phoneNumber: ME })}` },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await res.json() };
};
test.beforeEach(() => { store.clear(); store.set(`users/${ME}`, { name: 'Ana', phoneNumber: ME }); });

test('a changed name is one line of text, up to 40 characters', async () => {
  const put = (body) => call('PUT', 'auth/user/me', body);
  for (const name of ['', '   ', 5, { a: 1 }, ['x']]) assert.equal((await put({ name })).status, 400);
  assert.equal(store.get(`users/${ME}`).name, 'Ana');
  await put({ name: `  Ana\nRay ${'x'.repeat(60)}` });
  assert.equal(store.get(`users/${ME}`).name, `Ana Ray ${'x'.repeat(32)}`);
});

test('profile names follow the same rule, and the one in use still matches', async () => {
  const put = (body) => call('PUT', 'auth/user/me', body);
  const long = 'Steak '.repeat(12);
  assert.equal((await put({ customProfiles: [{ id: '1', name: long, preferences: { acidity: 'low' } }], quizProfile: long })).status, 200);
  const user = store.get(`users/${ME}`);
  assert.equal(user.customProfiles[0].name.length <= 40, true);
  assert.equal(user.customProfiles[0].name, user.quizProfile);
  assert.deepEqual(user.customProfiles[0].preferences, { acidity: 'low' });
  for (const customProfiles of ['x', [{ id: '1', name: { a: 1 } }], [null]]) assert.equal((await put({ customProfiles })).status, 400);
  assert.equal((await put({ customProfiles: [], quizProfile: null })).status, 200);
  assert.equal(store.get(`users/${ME}`).quizProfile, null);
});

test('wrong table codes stop at 60 per visitor, across codes and routes; right ones are not counted', async () => {
  store.set('tableSessions/GOOD22', { restaurantId: 'r1', status: 'open', expiresAt: new Date(Date.now() + 3600e3).toISOString() });
  for (let i = 0; i < 50; i += 1) assert.equal((await call('GET', 'tables/GOOD22/info')).status, 200);
  for (let i = 0; i < 60; i += 1) {
    const path = ['info', 'join', 'resume'][i % 3];
    assert.equal((await call(i % 3 ? 'POST' : 'GET', `tables/BAD${100 + i}/${path}`, i % 3 ? {} : null)).status, 404);
  }
  assert.equal((await call('GET', 'tables/BAD999/info')).status, 429);
  assert.equal((await call('GET', 'tables/GOOD22/info', null, '8.8.8.8')).status, 200);
});

test('wrong invite links stop at 60 per visitor', async () => {
  for (let i = 0; i < 60; i += 1) assert.equal((await call('GET', `friends/invite/t${i}`, null, '7.7.7.7')).status, 404);
  assert.equal((await call('GET', 'friends/invite/t99', null, '7.7.7.7')).status, 429);
  assert.equal((await call('GET', 'friends/invite/t99', null, '6.6.6.6')).status, 404);
});

test('a cell that looks like a formula is saved as text', () => {
  assert.equal(csvCell('=HYPERLINK("http://x","hi")'), `"'=HYPERLINK(""http://x"",""hi"")"`);
  for (const s of ['+1', '-1', '@x', ' =1', '\t=1']) assert.equal(csvCell(s), `'${s}`);
  for (const s of ['Ana', '2021 Syrah', 'type:red | body:full', '']) assert.equal(csvCell(s), s);
  assert.equal(csvCell(null), '');
  assert.equal(csvCell('Napa, CA'), '"Napa, CA"');
});
