const test = require('node:test');
const assert = require('node:assert');

process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_JWT_SECRET = 'admin-secret';
const { store } = require('./support/fakeFirestore');
const { chicago, dayRange } = require('../utils/chicagoTime');
const { activationFor, sourceTable, actionTable, searchTable } = require('../utils/usageStats');
const jwt = require('jsonwebtoken');
const { signUserToken } = require('../utils/userTokens');
const app = require('../server');

const ev = (eventType, at, more) => ({ eventType, at, ...more });

test('Chicago days and hours, winter and summer', () => {
  assert.deepEqual(chicago(new Date('2026-12-24T04:41:05Z')), { day: '2026-12-23', hour: 22, time: '22:41:05' });
  assert.equal(chicago(new Date('2026-07-01T04:00:00Z')).day, '2026-06-30');
  assert.equal(chicago(new Date('2026-12-24T06:00:00Z')).hour, 0);
  const winter = dayRange({ from: '2026-12-23', to: '2026-12-23' });
  assert.equal(winter.fromDate.toISOString(), '2026-12-23T06:00:00.000Z');
  assert.equal(winter.toDate.toISOString(), '2026-12-24T05:59:59.999Z');
  const change = dayRange({ from: '2026-11-01', to: '2026-11-01' }); // clocks go back: 25 hours
  assert.equal(change.toDate - change.fromDate, 25 * 3600000 - 1);
  assert.equal(dayRange({ from: 'junk' }, new Date('2026-12-24T04:00:00Z')).toDate.toISOString(), '2026-12-24T05:59:59.999Z');
});

test('a quiz finish with no recorded start is not a step', () => {
  assert.equal(activationFor([ev('quiz_completed', 5)]).completed, null);
  const retake = activationFor([ev('quiz_completed', 1), ev('quiz_started', 2), ev('quiz_completed', 3), ev('wine_saved', 4), ev('restaurant_view', 5)]);
  assert.deepEqual(retake, { started: 2, completed: 3, viewed: 5, saved: null, firstSave: 4 });
});

test('visitors are counted once, by the first source seen', () => {
  const rows = sourceTable({
    guestEvents: [
      ev('visit', 1, { visitorId: 'a', source: null }),
      ev('visit', 2, { visitorId: 'a', source: 'instagram', campaign: 'rw' }),
      ev('pairing_result_viewed', 3, { visitorId: 'a' }),
      ev('visit', 1, { visitorId: 'b', source: null }),
      ev('restaurant_view', 1, { visitorId: 'old' }),
    ],
    userEvents: [ev('wine_saved', 9, { userId: 'u' }), ev('wine_saved', 0, { userId: 'v' })],
    links: { a: { userId: 'u', newAccount: true }, b: { userId: 'v', newAccount: false } },
  });
  assert.deepEqual(rows, [
    { source: 'direct', campaign: '', visitors: 1, visits: 1, sawMatches: 0, searched: 0, saved: 0, signedUp: 0 },
    { source: 'instagram', campaign: 'rw', visitors: 1, visits: 2, sawMatches: 1, searched: 0, saved: 1, signedUp: 1 },
  ]);
});

test('a visit is saved with a clean source, and other events carry none', async (t) => {
  store.clear();
  const server = app.listen(0); t.after(() => server.close());
  const send = (body) => fetch(`http://127.0.0.1:${server.address().port}/api/analytics/guest-event`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visitorId: 'visitor-1234', ...body }),
  });
  assert.equal((await send({ eventType: 'visit', source: 'Instagram', campaign: '<script>', signedIn: true })).status, 200);
  assert.equal((await send({ eventType: 'restaurant_view', source: 'x' })).status, 200);
  const [visit, view] = [...store.values()];
  assert.equal(visit.source, 'instagram'); assert.equal(visit.campaign, null); assert.equal(visit.signedIn, true);
  assert.ok(!('source' in view));
  assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/api/analytics/sources`)).status, 401);
});

test('typing one search is one search, and shares split by kind', () => {
  const s = (term, at, resultCount = 3) => ({ term, at, resultCount });
  const { top, notFound } = searchTable([s('ca', 0), s('caym', 900), s('Caymus', 2000), s('caymus', 9000000), s('zzz', 5000, 0)]);
  assert.deepEqual(top.map((r) => [r.term, r.times]), [['caymus', 2], ['zzz', 1]]);
  assert.deepEqual(notFound.map((r) => r.term), ['zzz']);

  const acts = Object.fromEntries(actionTable([
    { eventType: 'content_shared', visitorId: 'a', shareType: 'table' },
    { eventType: 'content_shared', userId: 'u', metadata: { shareType: 'table' } },
    { eventType: 'binnys_click', visitorId: 'b' },
  ], { a: { userId: 'u' } }).map((r) => [r.action, [r.people, r.times]]));
  assert.deepEqual(acts['Shared a table link'], [1, 2]);
  assert.deepEqual(acts["Clicked through to Binny's"], [1, 1]);
});

const serve = (t) => {
  store.clear();
  const server = app.listen(0); t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api/analytics`;
  const admin = { Authorization: `Bearer ${jwt.sign({ adminId: 'a', role: 'superadmin' }, 'admin-secret')}` };
  return {
    read: async (path) => { const r = await fetch(`${base}/${path}`, { headers: admin }); assert.equal(r.status, 200, path); return r.json(); },
    post: (path, body, headers = {}) => fetch(`${base}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }),
  };
};

test("the team's own use is left out of every number", async (t) => {
  const { read, post } = serve(t);
  const timestamp = new Date();
  store.set('users/boss', { name: 'Boss', excludeFromStats: true });
  store.set('users/ann', { name: 'Ann' });
  store.set('restaurants/r1', { name: 'Aba' });
  store.set('visitor_links/v-boss', { userId: 'boss', newAccount: false, linkedAt: timestamp });
  for (const [i, who] of [{ visitorId: 'v-boss' }, { visitorId: 'v-old', team: true }, { visitorId: 'v-guest' }].entries()) {
    store.set(`guest_events/${i}v`, { ...who, eventType: 'visit', source: null, timestamp });
    store.set(`guest_events/${i}r`, { ...who, eventType: 'restaurant_view', restaurantId: 'r1', timestamp });
  }
  for (const userId of ['boss', 'ann']) {
    store.set(`events/${userId}1`, { userId, eventType: 'restaurant_view', restaurantId: 'r1', timestamp });
    store.set(`events/${userId}2`, { userId, eventType: 'quiz_started', timestamp });
    store.set(`users/${userId}/pairing_history/p`, { restaurantId: 'r1', saved_at: timestamp });
  }

  assert.equal((await read('sources')).sources[0].visitors, 1);
  const [day] = (await read('daily-uniques')).days;
  assert.deepEqual([day.signedInUsers, day.guestVisitors, day.linkedVisitors], [1, 1, 0]);
  assert.equal((await read('guest-funnel')).steps[0].visitors, 1);
  assert.equal((await read('activation-funnel')).steps[0].users, 1);
  const eng = await read('engagement');
  assert.equal(eng.uniqueUsers, 1);
  assert.equal(eng.topRestaurants[0].views, 2); // Ann and the guest
  assert.equal(eng.funnel.at(-1).count, 1);

  // A signed-in visit by the team isn't stored at all; anyone else's is.
  const visit = (userId) => post('guest-event', { visitorId: 'visitor-9999', eventType: 'visit', signedIn: true }, { Authorization: `Bearer ${signUserToken({ userId, phoneNumber: '1' })}` });
  const before = store.size;
  assert.equal((await (await visit('boss')).json()).team, true);
  assert.equal(store.size, before);
  await visit('ann');
  assert.equal(store.size, before + 1);
});

test('the same crash is one record with a count and no phone number', async (t) => {
  const { read, post } = serve(t);
  const crash = (kind) => post('crash', { message: 'x is undefined for 3125550123', stack: 'at a', screen: 'find', kind });
  assert.equal((await crash('screen')).status, 200);
  await crash('background');
  assert.equal((await post('crash', {})).status, 400);
  const { crashes } = await read('crashes');
  assert.equal(crashes.length, 1);
  assert.equal(crashes[0].count, 2); assert.equal(crashes[0].sawErrorPage, true); assert.equal(crashes[0].screen, 'find');
  assert.equal(crashes[0].message, 'x is undefined for [phone]');
});

test("a guest's tap on the heart is not a save until it is kept", () => {
  const ev = (eventType, at, more) => ({ eventType, at, ...more });
  const guest = (id, more) => [ev('visit', 1, { visitorId: id, source: 'ig' }), ev('guest_wine_saved', 2, { visitorId: id }), ...(more || [])];
  const [row] = sourceTable({
    guestEvents: [...guest('left'), ...guest('kept')],
    userEvents: [ev('wine_saved', 3, { userId: 'u' })],
    links: { kept: { userId: 'u', newAccount: true } },
  });
  assert.deepEqual([row.visitors, row.saved, row.signedUp], [2, 1, 1]);
  const quiz = [ev('quiz_started', 1), ev('quiz_completed', 2), ev('restaurant_view', 3), ev('guest_wine_saved', 4)];
  assert.equal(activationFor(quiz).saved, null);
  assert.equal(activationFor([...quiz, ev('wine_saved', 5)]).saved, 5);
});
