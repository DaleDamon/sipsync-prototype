import { fireEvent } from '@testing-library/react';

// A fresh copy each time: whether someone is there is remembered per page.
const load = async () => { vi.resetModules(); return import('./hooks/useEventTracker'); };
const sent = () => global.fetch.mock.calls.map(([, o]) => JSON.parse(o.body).eventType);

beforeEach(() => {
  sessionStorage.clear(); localStorage.clear();
  global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true }) }));
});

test('nothing is counted until someone touches the page, then it all is', async () => {
  const { trackGuestEvent, logVisit } = await load();
  logVisit();
  trackGuestEvent('restaurant_view', { restaurantId: 'r1' });
  fireEvent.scroll(window); // the app scrolls by itself
  expect(sent()).toEqual([]);
  fireEvent.pointerDown(document.body);
  expect(sent()).toEqual(['visit', 'restaurant_view']);
  trackGuestEvent('table_joined');
  expect(sent()).toHaveLength(3);
});

test('reloading before the first touch still counts one visit', async () => {
  (await load()).logVisit();
  const { logVisit } = await load(); // the page again, same tab
  logVisit();
  logVisit();
  fireEvent.pointerDown(document.body);
  expect(sent().length).toBeGreaterThan(0);
  global.fetch.mockClear();
  (await load()).logVisit();
  fireEvent.pointerDown(document.body);
  expect(sent()).toEqual([]);
});

test('a device that has opened the admin portal is never counted, even after signing out of it', async () => {
  localStorage.setItem('sipsyncAdminToken', 't');
  const { trackGuestEvent } = await load();
  fireEvent.keyDown(document.body);
  trackGuestEvent('restaurant_view');
  localStorage.removeItem('sipsyncAdminToken');
  trackGuestEvent('restaurant_view');
  expect(sent()).toEqual([]);
});

test('a crash is reported once, and lost connections are not crashes', async () => {
  vi.resetModules();
  const { reportCrash } = await import('./utils/crashes');
  reportCrash(new TypeError('Failed to fetch'), 'background');
  reportCrash(new Error('Script error.'), 'background');
  expect(global.fetch).not.toHaveBeenCalled();
  reportCrash(new Error('x is undefined'), 'screen');
  reportCrash(new Error('x is undefined'), 'screen');
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toMatchObject({ kind: 'screen', message: 'x is undefined', screen: 'home' });
});
