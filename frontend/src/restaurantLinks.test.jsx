import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

vi.mock('./components/RestaurantMap', () => ({ default: ({ onRestaurantSelect }) => (
  <button onClick={() => onRestaurantSelect('r2')}>map pick Boka</button>
) }));
vi.mock('./components/AdminPortal', () => ({ default: () => null }));
vi.mock('./components/UserProfile', () => ({ default: () => null }));
vi.mock('./components/PolarGraph', () => ({ default: () => null }));
vi.mock('./components/WineOriginMap', () => ({ default: () => null }));
import App from './App';

const LIST = [{ restaurantId: 'r1', name: 'Aba', city: 'Chicago' }, { restaurantId: 'r2', name: 'Boka', city: 'Chicago' }];
let failList;
const openAt = (path) => { window.history.replaceState({}, '', path); return render(<App />); };
const path = () => window.location.pathname;
const pick = async (from, to) => {
  fireEvent.click(await screen.findByRole('button', { name: from }));
  fireEvent.click(await screen.findByRole('option', { name: to }));
};

// Events wait for a touch (see useEventTracker); this file isn't about that.
beforeAll(() => { fireEvent.pointerDown(document.body); });
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  failList = false;
  document.title = 'SipSync';
  Element.prototype.scrollIntoView = () => {};
  delete navigator.share;
  global.fetch = vi.fn(async (url) => {
    if (String(url).endsWith('/restaurants')) {
      if (failList) throw new Error('offline');
      return { ok: true, status: 200, json: async () => ({ restaurants: [...LIST] }) };
    }
    return { ok: true, status: 200, json: async () => ({ matches: [], moreMatches: [] }) };
  });
});

test('a restaurant link opens it and stays in the address', async () => {
  openAt('/restaurant/r1');
  expect(await screen.findByRole('button', { name: 'Share Aba' })).toBeTruthy();
  expect(path()).toBe('/restaurant/r1');
  expect(document.title).toBe('Aba wine list | SipSync');
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a trailing slash or full stop on the link is harmless', async () => {
  const { unmount } = openAt('/restaurant/r1/');
  await screen.findByRole('button', { name: 'Share Aba' });
  unmount();
  openAt('/restaurant/r1.');
  await screen.findByRole('button', { name: 'Share Aba' });
});

test('a shared .html link opens the restaurant at its plain address, with no extra Back step', async () => {
  const before = window.history.length;
  openAt('/restaurant/r1.html');
  await screen.findByRole('button', { name: 'Share Aba' });
  expect(path()).toBe('/restaurant/r1');
  expect(window.history.length).toBe(before);
});

test('choosing and changing restaurants moves the address, and Back follows', async () => {
  openAt('/find');
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  await pick(/Choose a restaurant/, /Aba/);
  await waitFor(() => expect(path()).toBe('/restaurant/r1'));
  await pick(/^Aba/, /Boka/);
  await waitFor(() => expect(path()).toBe('/restaurant/r2'));
  await act(async () => { window.history.back(); await new Promise(r => setTimeout(r, 50)); });
  await screen.findByRole('button', { name: 'Share Aba' });
  expect(path()).toBe('/restaurant/r1');
  await act(async () => { window.history.back(); await new Promise(r => setTimeout(r, 50)); });
  expect(path()).toBe('/find');
  expect(document.title).toBe('SipSync - Chicago Restaurant Wine Lists');
  expect(screen.queryByRole('button', { name: /^Share / })).toBeNull();
});

test('Back to the home address does not trap the visitor', async () => {
  openAt('/');
  await pick(/Choose a restaurant/, /Aba/);
  await waitFor(() => expect(path()).toBe('/restaurant/r1'));
  await act(async () => { window.history.back(); await new Promise(r => setTimeout(r, 50)); });
  expect(path()).toBe('/');
});

test('a restaurant picked on the map gets its address', async () => {
  openAt('/map');
  fireEvent.click(await screen.findByText('map pick Boka'));
  await screen.findByRole('button', { name: 'Share Boka' });
  expect(path()).toBe('/restaurant/r2');
});

test('an unknown restaurant says so and offers the list', async () => {
  openAt('/restaurant/gone');
  expect((await screen.findByRole('alert')).textContent).toMatch(/couldn't find that restaurant/);
  await waitFor(() => expect(path()).toBe('/find'));
  fireEvent.click(screen.getByRole('button', { name: 'See all restaurants' }));
  fireEvent.click(await screen.findByRole('option', { name: /Aba/ }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(path()).toBe('/restaurant/r1');
});

test('late results for a missing restaurant are dropped', async () => {
  const base = global.fetch;
  let finish;
  global.fetch = vi.fn((url, opts) => (String(url).endsWith('/pairings/find')
    ? new Promise(r => { finish = () => r({ ok: true, status: 200, json: async () => ({ matches: [], moreMatches: [] }) }); })
    : new Promise(r => setTimeout(() => r(base(url, opts)), String(url).endsWith('/restaurants') ? 1200 : 0))));
  openAt('/restaurant/gone');
  await waitFor(() => expect(finish).toBeTruthy(), { timeout: 1100 });
  await screen.findByRole('alert', {}, { timeout: 3000 });
  await act(async () => { finish(); await new Promise(r => setTimeout(r, 50)); });
  expect(screen.queryByText(/No wines match/)).toBeNull();
});

test('a failed load is not called a missing restaurant', async () => {
  failList = true;
  openAt('/restaurant/r1');
  expect(await screen.findByText(/Couldn't load restaurants/)).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(path()).toBe('/restaurant/r1');
});

test('Share hands over the restaurant link, or copies it', async () => {
  openAt('/restaurant/r1');
  const button = await screen.findByRole('button', { name: 'Share Aba' });
  navigator.clipboard = { writeText: vi.fn(async () => {}) };
  fireEvent.click(button);
  expect(await screen.findByText('Link copied')).toBeTruthy();
  expect(navigator.clipboard.writeText.mock.calls[0][0]).toContain('https://sipsync.tech/restaurant/r1.html');
  navigator.share = vi.fn(async () => {});
  fireEvent.click(button);
  await waitFor(() => expect(navigator.share).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://sipsync.tech/restaurant/r1.html?utm_source=shared&utm_campaign=restaurant' })));
});

const views = () => global.fetch.mock.calls
  .filter(([url]) => String(url).endsWith('/analytics/guest-event')).map(([, o]) => JSON.parse(o.body))
  .filter((e) => e.eventType === 'restaurant_view').map((e) => e.restaurantId);

test('a view counts once from a link, the map or the list', async () => {
  const { unmount } = openAt('/restaurant/r1');
  await screen.findByRole('button', { name: 'Share Aba' });
  await waitFor(() => expect(views()).toEqual(['r1']));
  await pick(/^Aba/, /Boka/);
  await waitFor(() => expect(views()).toEqual(['r1', 'r2']));
  unmount();
  openAt('/map');
  fireEvent.click(await screen.findByText('map pick Boka'));
  await screen.findByRole('button', { name: 'Share Boka' });
  expect(views()).toEqual(['r1', 'r2']);
});

test('a missing restaurant is not a view, and one visit is recorded', async () => {
  openAt('/restaurant/gone');
  await screen.findByRole('alert');
  expect(views()).toEqual([]);
  const visits = global.fetch.mock.calls.filter(([, o]) => o?.body && JSON.parse(o.body).eventType === 'visit');
  expect(visits).toHaveLength(1);
});

test('the page says what SipSync is', async () => {
  openAt('/find');
  expect(await screen.findByText(/Real wine lists from 100\+ Chicago restaurants, prices included/)).toBeTruthy();
});
