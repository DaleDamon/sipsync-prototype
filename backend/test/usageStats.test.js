const test = require('node:test');
const assert = require('node:assert');

process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_JWT_SECRET = 'admin-secret';
const { store } = require('./support/fakeFirestore');
const { chicago, dayRange } = require('../utils/chicagoTime');
const { activationFor, sourceTable } = require('../utils/usageStats');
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
    { source: 'direct', campaign: '', visitors: 1, visits: 1, sawMatches: 0, saved: 0, signedUp: 0 },
    { source: 'instagram', campaign: 'rw', visitors: 1, visits: 2, sawMatches: 1, saved: 1, signedUp: 1 },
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
