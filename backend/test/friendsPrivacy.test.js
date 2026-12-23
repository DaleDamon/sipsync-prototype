// Friends and the open pages, through the real app with an in-memory
// stand-in for Firestore.
const test = require('node:test');
const assert = require('node:assert');

process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_JWT_SECRET = 'admin-secret';

const store = new Map(); // full path -> data
let reads = 0;
const snapOf = (path) => ({ id: path.split('/').pop(), exists: store.has(path), data: () => store.get(path), ref: docAt(path) });
const listed = (paths) => {
  const docs = paths.map(snapOf);
  return { docs, size: docs.length, empty: !docs.length, forEach: (f) => docs.forEach(f) };
};
function query(paths) {
  const q = {
    where: (f, op, v) => query(() => paths().filter((p) => store.get(p)[f] === v)),
    orderBy: () => q, limit: () => q, select: () => q,
    get: async () => { reads++; return listed(paths()); },
  };
  return q;
}
function colAt(path) {
  const inCol = () => [...store.keys()].filter((k) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/'));
  return {
    ...query(inCol),
    doc: (id) => docAt(`${path}/${id}`),
    add: async (d) => { store.set(`${path}/auto${store.size}`, d); },
  };
}
function docAt(path) {
  return {
    path,
    id: path.split('/').pop(),
    collection: (name) => colAt(`${path}/${name}`),
    get: async () => { reads++; return snapOf(path); },
    set: async (d) => { store.set(path, d); },
    update: async (d) => { store.set(path, { ...store.get(path), ...d }); },
    delete: async () => { store.delete(path); },
  };
}
const db = {
  collection: colAt,
  collectionGroup: (name) => query(() => [...store.keys()].filter((k) => k.split('/').at(-2) === name)),
  batch: () => {
    const ops = [];
    return {
      set: (r, d) => ops.push(() => r.set(d)), delete: (r) => ops.push(() => r.delete()),
      update: (r, d) => ops.push(() => r.update(d)), commit: async () => { for (const op of ops) await op(); },
    };
  },
};
const id = require.resolve('../firebase');
require.cache[id] = { id, filename: id, loaded: true, exports: { db, admin: {}, bucket: {} } };

const jwt = require('jsonwebtoken');
const { signUserToken } = require('../utils/userTokens');
const app = require('../server');
let base; let server;
test.before(() => new Promise((ok) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}/api`; ok(); }); }));
test.after(() => server.close());

const ANA = '3125550001'; const BEN = '3125550002'; const CAM = '3125550003';
test.beforeEach(() => {
  store.clear();
  for (const [phone, name] of [[ANA, 'Ana Ruiz'], [BEN, 'Ben Ito'], [CAM, 'Cam Lee']]) store.set(`users/${phone}`, { name });
});

const seen = [];
const call = async (who, method, path, body, headers = {}) => {
  const res = await fetch(`${base}/${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(who ? { Authorization: `Bearer ${signUserToken({ userId: who, phoneNumber: who })}` } : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  seen.push(text);
  return { status: res.status, body: JSON.parse(text) };
};
const connect = async () => {
  const { body: link } = await call(ANA, 'POST', 'friends/invite-link');
  assert.equal((await call(BEN, 'POST', `friends/invite/${link.token}/request`)).body.status, 'requested');
  const { body } = await call(ANA, 'GET', 'friends/requests');
  return body.requests[0].requestId;
};
const noPhones = () => {
  for (const text of seen) for (const phone of [ANA, BEN, CAM]) assert.ok(!text.includes(phone), text);
};

test('no friends response carries a phone number, and everything still works', async () => {
  const requestId = await connect();
  assert.equal((await call(ANA, 'POST', `friends/requests/${requestId}/accept`)).body.status, 'connected');
  const ana = (await call(ANA, 'GET', 'friends')).body.friends;
  const ben = (await call(BEN, 'GET', 'friends')).body.friends;
  assert.equal(ana[0].name, 'Ben Ito');
  assert.equal(ben[0].name, 'Ana Ruiz');
  assert.notEqual(ana[0].friendUserId, ben[0].friendUserId);

  store.set(`users/${BEN}`, { name: 'Ben Ito', friendSharing: true });
  store.set(`users/${BEN}/pairing_history/x`, { wineName: 'Barolo' });
  const shared = await call(ANA, 'GET', `friends/${ana[0].friendUserId}/shared`);
  assert.equal(shared.body.saves[0].wineName, 'Barolo');

  assert.equal((await call(ANA, 'DELETE', `friends/${ana[0].friendUserId}`)).status, 200);
  assert.equal((await call(BEN, 'GET', 'friends')).body.friends.length, 0);
  noPhones();
});

test('declining a request and blocking a friend work by code', async () => {
  let requestId = await connect();
  await call(ANA, 'POST', `friends/requests/${requestId}/decline`);
  assert.equal((await call(ANA, 'GET', 'friends/requests')).body.requests.length, 0);
  requestId = await connect();
  await call(ANA, 'POST', `friends/requests/${requestId}/accept`);
  const [ben] = (await call(ANA, 'GET', 'friends')).body.friends;
  assert.equal((await call(ANA, 'POST', `friends/${ben.friendUserId}/block`)).body.status, 'blocked');
  assert.ok(store.has(`users/${ANA}/blocked/${BEN}`));
  noPhones();
});

test("a phone number, or someone else's code, opens nothing", async () => {
  const requestId = await connect();
  assert.equal((await call(ANA, 'POST', `friends/requests/${BEN}/accept`)).status, 404);
  await call(ANA, 'POST', `friends/requests/${requestId}/accept`);
  const [ben] = (await call(ANA, 'GET', 'friends')).body.friends;
  assert.equal((await call(ANA, 'GET', `friends/${BEN}/shared`)).status, 403);
  assert.equal((await call(ANA, 'DELETE', `friends/${BEN}`)).status, 404);
  assert.equal((await call(CAM, 'GET', `friends/${ben.friendUserId}/shared`)).status, 403);
  assert.equal((await call(ANA, 'POST', `friends/${CAM}/block`)).status, 404);
});

test('site-wide statistics need an admin and cost nothing without one', async () => {
  reads = 0;
  for (const page of ['trending', 'popular-wines', 'top-pairings', 'restaurant-stats', 'preference-trends']) {
    assert.equal((await call(null, 'GET', `analytics/${page}`)).status, 401);
    assert.equal((await call(ANA, 'GET', `analytics/${page}`)).status, 403);
  }
  assert.equal(reads, 0);
  const admin = `Bearer ${jwt.sign({ adminId: 'a', role: 'superadmin' }, 'admin-secret')}`;
  assert.equal((await call(null, 'GET', 'analytics/popular-wines', null, { Authorization: admin })).status, 200);
});

test('feedback needs a sign-in, uses that account, and stops at ten an hour', async () => {
  const saved = () => [...store.entries()].filter(([k]) => k.startsWith('feedback/')).map(([, v]) => v);
  assert.equal((await call(null, 'POST', 'analytics/feedback', { userId: ANA, text: 'hi' })).status, 401);
  assert.equal((await call(BEN, 'POST', 'analytics/feedback', { userId: ANA, text: 'hi' })).status, 403);
  assert.equal((await call(ANA, 'POST', 'analytics/feedback', { text: '  ' })).status, 400);
  assert.equal((await call(ANA, 'POST', 'analytics/feedback', { userId: ANA, text: 'x'.repeat(900) })).status, 200);
  assert.equal(saved()[0].userId, ANA);
  assert.equal(saved()[0].text.length, 500);
  for (let i = 0; i < 8; i++) await call(ANA, 'POST', 'analytics/feedback', { text: `n${i}` });
  assert.equal((await call(ANA, 'POST', 'analytics/feedback', { text: 'more' })).status, 429);
  assert.equal((await call(CAM, 'POST', 'analytics/feedback', { text: 'mine' })).status, 200);
});

test("limits count each visitor by their own address, not the proxy's", async () => {
  const from = (ip) => call(null, 'GET', 'wines/restaurant/r1', null, { 'CF-Connecting-IP': ip });
  for (let i = 0; i < 200; i++) assert.equal((await from('203.0.113.7')).status, 200);
  assert.equal((await from('203.0.113.7')).status, 429);
  assert.equal((await from('203.0.113.8')).status, 200);
  const { clientAddress } = require('../middleware/rateLimit');
  const at = (ip) => clientAddress({ headers: { 'cf-connecting-ip': ip } });
  assert.equal(at('2001:db8:1:2:aaaa::1'), at('2001:0db8:1:2:bbbb:0:0:9'));
  assert.equal(at('2001:db8::1'), '2001:db8:0:0');
  assert.equal(at('::ffff:10.0.0.1'), '::ffff:10.0.0.1');
});
