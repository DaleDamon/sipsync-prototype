// Sign-in, end to end through the real routes, with Firebase and Twilio
// replaced by stand-ins.
const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-secret';
const KEYS = { TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_AUTH_TOKEN: 'token', TWILIO_VERIFY_SERVICE_SID: 'VAtest' };

const stub = (path, exports) => {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
};

const users = new Map();
const docFor = (id) => ({
  id,
  get: async () => ({ id, exists: users.has(id), data: () => users.get(id) }),
  set: async (data) => { users.set(id, data); },
  update: async (data) => { users.set(id, { ...users.get(id), ...data }); },
});
stub('../firebase', {
  db: { collection: () => ({ doc: docFor }), getAll: (...refs) => Promise.all(refs.map(r => r.get())) },
});

const texts = [];
let twilioError = null;
stub('twilio', () => ({ verify: { v2: { services: () => ({
  verifications: { create: async ({ to, channel }) => { if (twilioError) throw twilioError; texts.push({ to, channel }); } },
  verificationChecks: { create: async ({ to, code }) => {
    if (twilioError) throw twilioError;
    return { status: texts.some(t => t.to === to) && code === '424242' ? 'approved' : 'pending' };
  } },
}) } } }));

const app = express();
app.use(express.json());
app.use('/auth', require('../routes/auth'));
let base;
let server;
test.before(() => new Promise(resolve => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}/auth`; resolve(); }); }));
test.after(() => server.close());
test.beforeEach(() => { users.clear(); texts.length = 0; twilioError = null; Object.assign(process.env, KEYS); });

const call = async (path, body, token, method = 'POST') => {
  const res = await fetch(`${base}/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await res.json() };
};
let next = 1000;
const newPhone = () => `312555${next++}`; // limits are per phone, so each test uses its own

test('a phone number alone no longer signs anyone in', async () => {
  const phone = newPhone();
  users.set(phone, { name: 'Ana' });
  const res = await call('login', { phoneNumber: phone, name: 'Mallory' });
  assert.equal(res.status, 410);
  assert.equal(res.body.token, undefined);
});

test('an existing member signs in with the texted code', async () => {
  const phone = newPhone();
  users.set(phone, { name: 'Ana', isPortalAdmin: true });
  assert.equal((await call('send-verification', { phoneNumber: phone })).status, 200);
  assert.deepEqual(texts, [{ to: `+1${phone}`, channel: 'sms' }]);
  const wrong = await call('verify', { phoneNumber: phone, code: '111111' });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.token, undefined);
  assert.equal(wrong.body.name, undefined);
  const ok = await call('verify', { phoneNumber: phone, code: '424242' });
  assert.equal(ok.body.name, 'Ana');
  assert.equal(ok.body.isPortalAdmin, true);
  assert.equal((await call(`user/${phone}`, null, ok.body.token, 'GET')).status, 200);
});

test('an account saved under a differently typed number is found, not duplicated', async () => {
  for (const [stored, typed] of [
    ['(312) 555-2001', '3125552001'], ['+13125552002', '(312) 555-2002'],
    ['1-312-555-2003', '312.555.2003'], ['312 555 2004', '+1 312 555 2004'],
  ]) {
    users.set(stored, { name: 'Kept' });
    await call('send-verification', { phoneNumber: typed });
    const res = await call('verify', { phoneNumber: typed, code: '424242' });
    assert.equal(res.body.userId, stored);
  }
  assert.equal(users.size, 4);
});

test('a new member gives a name only after proving the number', async () => {
  const phone = newPhone();
  await call('send-verification', { phoneNumber: phone });
  const proved = await call('verify', { phoneNumber: phone, code: '424242' });
  assert.equal(proved.body.needsName, true);
  assert.equal(proved.body.token, undefined);
  assert.equal(users.size, 0);
  assert.equal((await call('complete-signup', { signupToken: proved.body.signupToken, name: '  ' })).status, 400);
  // The sign-up token is not a sign-in
  assert.equal((await call(`user/${phone}`, null, proved.body.signupToken, 'GET')).status, 403);
  const done = await call('complete-signup', { signupToken: proved.body.signupToken, name: ' Ben ' });
  assert.equal(done.body.userId, phone);
  assert.equal(users.get(phone).name, 'Ben');
  // Tapping twice keeps the first account
  await call('complete-signup', { signupToken: proved.body.signupToken, name: 'Other' });
  assert.equal(users.get(phone).name, 'Ben');
});

test('a sign-in or a forged token cannot stand in for the sign-up proof', async () => {
  const signIn = require('../utils/userTokens').signUserToken({ userId: 'x', phoneNumber: 'x' });
  for (const signupToken of [signIn, jwt.sign({ signupPhone: '3125559999' }, 'other'), 'junk', undefined]) {
    assert.equal((await call('complete-signup', { signupToken, name: 'M' })).status, 401);
  }
  assert.equal(users.size, 0);
});

test('sending says the same thing whether or not the number has an account', async () => {
  const member = newPhone();
  users.set(member, { name: 'Ana' });
  assert.deepEqual(await call('send-verification', { phoneNumber: member }), await call('send-verification', { phoneNumber: newPhone() }));
});

test('sign-ins from before codes were required are ended', async () => {
  const phone = newPhone();
  users.set(phone, { name: 'Ana' });
  const old = jwt.sign({ userId: phone, phoneNumber: phone }, 'test-secret', { expiresIn: '30d' });
  assert.equal((await call(`user/${phone}`, null, old, 'GET')).status, 401);
  assert.equal((await call('refresh', null, old)).status, 401);
});

test('opening the app renews the sign-in at most daily, for six months, and not after deletion', async () => {
  const phone = newPhone();
  users.set(phone, { name: 'Ana' });
  const at = (daysAgo) => jwt.sign({ userId: phone, phoneNumber: phone, pv: 1, iat: Math.floor(Date.now() / 1000) - daysAgo * 86400 }, 'test-secret', { expiresIn: '180d' });
  assert.equal((await call('refresh', null, at(0))).body.token, null);
  const renewed = jwt.decode((await call('refresh', null, at(170))).body.token);
  assert.equal(renewed.exp - renewed.iat, 180 * 86400);
  assert.equal(renewed.userId, phone);
  assert.equal((await call('refresh', null, at(181))).status, 401);
  users.clear();
  assert.equal((await call('refresh', null, at(5))).status, 401);
});

test('numbers that are not US-style are refused before any text is sent', async () => {
  for (const phoneNumber of ['', '12345', '+44 20 7946 0958', '0125550123', '312555012x', null, { a: 1 }]) {
    assert.equal((await call('send-verification', { phoneNumber })).status, 400);
  }
  assert.equal(texts.length, 0);
});

test('one phone gets five codes an hour, however it is typed', async () => {
  const p = newPhone();
  const ways = [p, `1${p}`, `+1${p}`, `(${p.slice(0, 3)}) ${p.slice(3, 6)}-${p.slice(6)}`, p, p];
  const results = [];
  for (const phoneNumber of ways) results.push((await call('send-verification', { phoneNumber })).status);
  assert.deepEqual(results, [200, 200, 200, 200, 200, 429]);
});

test('Twilio problems give a clear message and never sign anyone in', async () => {
  const phone = newPhone();
  users.set(phone, { name: 'Ana' });
  twilioError = Object.assign(new Error('x'), { code: 20003, status: 401 });
  assert.equal((await call('send-verification', { phoneNumber: phone })).status, 503);
  assert.equal((await call('verify', { phoneNumber: phone, code: '424242' })).status, 503);
  twilioError = Object.assign(new Error('x'), { code: 20404, status: 404 });
  const expired = await call('verify', { phoneNumber: phone, code: '424242' });
  assert.deepEqual([expired.status, expired.body.expired], [401, true]);
});

test('missing or broken keys switch sign-in off without stopping the server', () => {
  const load = () => { delete require.cache[require.resolve('../utils/phoneVerify')]; return require('../utils/phoneVerify'); };
  delete process.env.TWILIO_VERIFY_SERVICE_SID;
  assert.equal(load().isConfigured(), false);
});

test('signing in or up records which Terms the person agreed to', async () => {
  const known = newPhone(); const fresh = newPhone();
  users.set(known, { name: 'Ana' });
  for (const phoneNumber of [known, fresh]) await call('send-verification', { phoneNumber });
  await call('verify', { phoneNumber: known, code: '424242', termsVersion: '2026-12-24' });
  assert.equal(users.get(known).termsVersion, '2026-12-24');
  const { body } = await call('verify', { phoneNumber: fresh, code: '424242', termsVersion: '2026-12-24' });
  assert.equal(users.has(fresh), false);
  await call('complete-signup', { signupToken: body.signupToken, name: 'Bo', termsVersion: '2026-12-24' });
  assert.equal(users.get(fresh).termsVersion, '2026-12-24');
  assert.ok(users.get(fresh).termsAgreedAt instanceof Date);
});
