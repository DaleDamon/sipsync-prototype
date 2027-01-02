// Deleting an account, agreeing to the Terms, and keeping numbers out of logs.
const test = require('node:test');
const assert = require('node:assert');

process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_JWT_SECRET = 'admin-secret';
const { store } = require('./support/fakeFirestore');
const { hidePhones } = require('../utils/logPrivacy');
const { signUserToken } = require('../utils/userTokens');

const lines = [];
for (const level of ['log', 'warn', 'error']) console[level] = (text) => lines.push(text);
const app = require('../server');
let base; let server;
test.before(() => new Promise((ok) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}/api`; ok(); }); }));
test.after(() => server.close());

const ANA = '3125550001'; const BEN = '3125550002'; const OLD = '(312) 555-0001';
const call = async (who, method, path, body) => {
  const res = await fetch(`${base}/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signUserToken({ userId: who, phoneNumber: who })}` },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await res.json() };
};

test.beforeEach(() => {
  store.clear();
  const put = (path, data) => store.set(path, data);
  put(`users/${ANA}`, { name: 'Ana', phoneNumber: ANA });
  put(`users/${OLD}`, { name: 'Ana', phoneNumber: OLD });
  put(`users/${BEN}`, { name: 'Ben', phoneNumber: BEN });
  for (const sub of ['pairing_history', 'quiz_history', 'sessions']) {
    put(`users/${ANA}/${sub}/x`, { a: 1 });
    put(`users/${BEN}/${sub}/x`, { a: 1 });
  }
  put(`users/${ANA}/friends/${BEN}`, { friendUserId: BEN });
  put(`users/${BEN}/friends/${ANA}`, { friendUserId: ANA });
  put(`users/${BEN}/friendRequests/${ANA}`, { requesterUserId: ANA });
  put('visitor_links/v-ana', { userId: ANA });
  put('visitor_links/v-ben', { userId: BEN });
  for (const who of ['ana', 'ben']) put(`guest_events/${who}`, { visitorId: `v-${who}` });
  for (const [who, id] of [['ana', ANA], ['ben', BEN]]) {
    put(`events/${who}`, { userId: id });
    put(`feedback/${who}`, { userId: id, text: 'hi' });
    put(`wine_flags/${who}`, { userId: id, wineId: 'w', flagType: 'wrong_price', note: 'from me' });
    put(`invites/${who}`, { inviterUserId: id, redeemedBy: [ANA, BEN].filter((x) => x !== id) });
    put(`tableSessions/${who}`, { hostUserId: id });
    put(`tableSessions/${who}/participants/host`, { userId: id });
    put(`userTables/${id}`, { code: 'ben' });
  }
  put('tableSessions/ben/participants/guest', { userId: ANA, name: 'Ana' });
});

test('deleting an account removes every trace of the person and nobody else', async () => {
  const bens = [...store].filter(([path]) => /ben/.test(path) && !path.endsWith('guest') || path.startsWith(`users/${BEN}/pairing`));
  assert.deepEqual(await call(ANA, 'DELETE', 'auth/account'), { status: 200, body: { deleted: true } });
  for (const [path, data] of store) {
    const text = path + JSON.stringify(data);
    assert.ok(!text.includes(ANA) && !text.includes(OLD) && !/Ana|v-ana/.test(text), text);
  }
  for (const [path] of bens) assert.ok(store.has(path), `${path} should still be there`);
  assert.equal(store.get(`users/${BEN}`).name, 'Ben');
  assert.deepEqual(store.get('wine_flags/ana'), { userId: null, wineId: 'w', flagType: 'wrong_price', note: '' });
  assert.equal(store.get('wine_flags/ben').note, 'from me');
  // The old sign-in stops working everywhere.
  assert.equal((await call(ANA, 'POST', 'auth/refresh')).status, 401);
});

test('a block by someone else outlives the account, and a manager account is refused', async () => {
  store.set(`users/${BEN}/blocked/${ANA}`, { blockedUserId: ANA });
  await call(ANA, 'DELETE', 'auth/account');
  assert.ok(store.has(`users/${BEN}/blocked/${ANA}`));
  store.set(`users/${BEN}`, { name: 'Ben', isPortalAdmin: true });
  assert.equal((await call(BEN, 'DELETE', 'auth/account')).status, 409);
  assert.ok(store.has(`users/${BEN}`));
});

test('"me" reads only the signed-in person, and agreement is saved with its date', async () => {
  assert.equal((await call(BEN, 'GET', 'auth/user/me')).body.name, 'Ben');
  assert.equal((await call(BEN, 'GET', `auth/user/${ANA}`)).status, 403);
  assert.equal((await call(BEN, 'POST', 'auth/accept-terms', { termsVersion: 'x' })).status, 400);
  assert.equal((await call(BEN, 'POST', 'auth/accept-terms', { termsVersion: '2026-12-24' })).status, 200);
  const ben = store.get(`users/${BEN}`);
  assert.equal(ben.termsVersion, '2026-12-24');
  assert.ok(ben.termsAgreedAt instanceof Date);
});

test('phone numbers never reach the logs', async () => {
  lines.length = 0;
  await call(BEN, 'GET', `auth/user/${BEN}`);
  await call(BEN, 'GET', `auth/user/${encodeURIComponent(OLD)}`);
  console.error('No document to update: projects/x/documents/users/3125550002/sessions/abc', new Error('users/+13125550002'));
  assert.ok(lines.some((l) => l.includes('/api/auth/user/[phone]')), lines.join('\n'));
  for (const line of lines) assert.ok(!/555.?000/.test(line), line);
  // Ordinary numbers are left alone.
  for (const text of ['1798121582590', '2026-12-24T14:58:17.432Z', 'took 3125 ms', '41.8866743, -87.648961', 'price 2047']) assert.equal(hidePhones(text), text);
});

test('a phone still signed in to a deleted account cannot bring it back', async () => {
  const save = { userId: ANA, restaurantId: 'r1', wineId: 'w1' };
  assert.equal((await call(ANA, 'POST', 'pairings/save-pairing', save)).status, 200);
  assert.equal((await call(ANA, 'DELETE', 'auth/account')).status, 200);
  for (const [method, path, body] of [
    ['POST', 'pairings/save-pairing', save],
    ['POST', 'analytics/event', { userId: ANA, eventType: 'wine_saved' }],
    ['POST', 'auth/quiz/submit', { userId: ANA, answers: [] }],
    ['GET', 'auth/user/me'],
  ]) assert.equal((await call(ANA, method, path, body)).status, 401, path);
  assert.deepEqual([...store.keys()].filter((k) => k.includes(ANA)), []);
});

test('a sign-in from before the account was made is refused', async () => {
  const NEW = '3125550077';
  store.set(`users/${NEW}`, { name: 'New owner', createdAt: new Date(Date.now() + 10 * 60 * 1000) });
  assert.equal((await call(NEW, 'GET', 'auth/user/me')).status, 401);
  const FRESH = '3125550078';
  store.set(`users/${FRESH}`, { name: 'Fresh', createdAt: new Date() });
  assert.equal((await call(FRESH, 'GET', 'auth/user/me')).status, 200);
});
