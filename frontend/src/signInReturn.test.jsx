import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
vi.mock('./components/RestaurantMap', () => ({ default: () => null }));
vi.mock('./components/AdminPortal', () => ({ default: () => null }));
vi.mock('./components/UserProfile', () => ({ default: () => null }));
vi.mock('./components/PolarGraph', () => ({ default: () => null }));
vi.mock('./components/WineOriginMap', () => ({ default: () => null }));
import App from './App';
import TableMode from './components/TableMode';
import { TERMS_VERSION } from './components/LegalPages';

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
const LIST = [{ restaurantId: 'r1', name: 'Aba', city: 'Chicago' }, { restaurantId: 'r2', name: 'Boka', city: 'Chicago' }];
const SAVED = { wineType: 'red', acidity: 'low', tannins: 'high', bodyWeight: 'full', sweetness: 'dry', flavorNotes: [], priceRange: { min: 0, max: 1000 } };
let calls; let routes;
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); calls = [];
  Element.prototype.scrollIntoView = () => {};
  routes = {};
  global.fetch = vi.fn(async (url, options = {}) => {
    const path = String(url).replace(/^.*\/api/, '');
    calls.push(path);
    const hit = Object.keys(routes).find((k) => path.startsWith(k));
    if (hit) return routes[hit](options);
    if (path === '/restaurants') return reply(200, { restaurants: [...LIST] });
    if (path === '/auth/send-verification') return reply(200, { sent: true });
    if (path === '/auth/verify') return reply(200, { token: 't', userId: 'u', phoneNumber: '3125550123', name: 'Ana' });
    if (path === '/auth/user/me') return reply(200, { name: 'Ana', termsVersion: TERMS_VERSION, savedPreferences: [SAVED] });
    return reply(200, { matches: [], moreMatches: [], results: [] });
  });
});
const open = (path) => { window.history.replaceState({}, '', path); return render(<App />); };
const acidity = async () => (await screen.findByLabelText('Acidity')).value;
const signIn = async () => {
  fireEvent.change(await screen.findByLabelText('Mobile number'), { target: { value: '312 555 0123' } });
  fireEvent.click(screen.getByText('Text me a code'));
  fireEvent.change(await screen.findByLabelText(/code/i), { target: { value: '424242' } });
  const button = screen.queryByRole('button', { name: /^(sign in|continue|verify)$/i, hidden: false });
  await act(async () => { if (button) fireEvent.click(screen.getAllByRole('button', { name: button.textContent }).pop()); });
  await waitFor(() => expect(localStorage.getItem('sipsyncToken')).toBe('t'));
};

test('a guest who goes back from sign-in finds the settings they chose', async () => {
  open('/restaurant/r1');
  fireEvent.change(await screen.findByLabelText('Acidity'), { target: { value: '3' } });
  fireEvent.click(screen.getByText('Save as Custom Profile'));
  fireEvent.click(await screen.findByText('← Back'));
  expect(await acidity()).toBe('3');
  expect(screen.queryByPlaceholderText(/Name your profile/)).toBeNull();
});

test('signing in to save settings keeps them and carries on to the name box', async () => {
  open('/restaurant/r1');
  fireEvent.change(await screen.findByLabelText('Acidity'), { target: { value: '3' } });
  fireEvent.click(screen.getByText('Save as Custom Profile'));
  await signIn();
  expect(await screen.findByPlaceholderText(/Name your profile/)).toBeTruthy();
  expect(await acidity()).toBe('3');
});

test('signing in without touching anything loads the settings saved in the account', async () => {
  open('/restaurant/r1');
  await screen.findByLabelText('Acidity');
  fireEvent.click(screen.getByText('Sign in'));
  await signIn();
  await waitFor(async () => expect(await acidity()).toBe('1'));
});

test('a search is still there after the sign-in screen, and runs again', async () => {
  open('/');
  fireEvent.click(await screen.findByText('Search Wines'));
  fireEvent.change(screen.getByPlaceholderText('Search all restaurants...'), { target: { value: 'caymus' } });
  fireEvent.click(screen.getByText('Sign in'));
  await screen.findByText('← Back');
  calls = [];
  fireEvent.click(screen.getByText('← Back'));
  expect((await screen.findByPlaceholderText('Search all restaurants...')).value).toBe('caymus');
  await waitFor(() => expect(calls.some((c) => c.startsWith('/wines/search?keyword=caymus'))).toBe(true));
});

test('moving on to the map drops the kept search', async () => {
  open('/');
  fireEvent.click(await screen.findByText('Search Wines'));
  fireEvent.change(screen.getByPlaceholderText('Search all restaurants...'), { target: { value: 'caymus' } });
  fireEvent.click(screen.getByText('Sign in'));
  await screen.findByText('← Back');
  fireEvent.click(screen.getByText('Map'));
  fireEvent.click(screen.getByText('Find Wines'));
  await screen.findByLabelText('Acidity');
  expect(screen.queryByPlaceholderText('Search all restaurants...')).toBeNull();
});

test('a server fault on the restaurant list says so and can be retried', async () => {
  routes['/restaurants'] = () => reply(500, { error: 'x' });
  open('/');
  const retry = await screen.findByText('Tap to retry');
  routes = {};
  fireEvent.click(retry);
  await screen.findByRole('button', { name: /Choose a restaurant/ });
});

test('a table opened on a second device can be brought back, without signing anyone out', async () => {
  localStorage.setItem('sipsyncToken', 't');
  let moved = true;
  routes['/tables/ABC123/resume'] = () => { moved = false; return reply(200, { participantId: 'p', secret: 'new' }); };
  routes['/tables/ABC123'] = () => (moved ? reply(403, { error: 'Not a participant at this table' })
    : reply(200, { code: 'ABC123', restaurantName: 'Aba', status: 'open', participants: [{ participantId: 'p', displayName: 'Ana', isHost: true, excludedTypes: [] }], lanes: null }));
  render(<TableMode user={{ userId: 'u', name: 'Ana' }} myPreferences={{}} hasTaste={false} onExit={() => {}}
    initial={{ kind: 'session', creds: { code: 'ABC123', participantId: 'p', secret: 'old', userId: 'u' } }} />);
  fireEvent.click(await screen.findByText('Use it here'));
  expect(await screen.findByText('Aba')).toBeTruthy();
  expect(localStorage.getItem('sipsyncToken')).toBe('t');
});

test('By the glass tapped right after typing is not undone by the typed search', async () => {
  open('/');
  fireEvent.click(await screen.findByText('Search Wines'));
  fireEvent.change(screen.getByPlaceholderText('Search all restaurants...'), { target: { value: 'opus one' } });
  fireEvent.click(screen.getByText(/By the glass/));
  await act(async () => { await new Promise((r) => setTimeout(r, 900)); });
  const searches = calls.filter((c) => c.startsWith('/wines/search?keyword=opus'));
  expect(searches.length).toBeGreaterThan(0);
  expect(searches.filter((c) => !c.includes('btgOnly=true'))).toEqual([]);
});

test('a guest who taps the heart signs in, and the wine is saved with nothing in the way', async () => {
  const bodies = [];
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 80)); }); // the browser's own Back
  routes['/pairings/find'] = () => reply(200, { matches: [{ wineId: 'w', producer: 'Ridge', varietal: 'Zinfandel', type: 'red', price: 60, matchScore: 1, flavorProfile: [] }], moreMatches: [] });
  routes['/pairings/save-pairing'] = (o) => { bodies.push(JSON.parse(o.body)); return reply(200, { pairingHistoryId: 'h' }); };
  const events = [];
  routes['/analytics/event'] = (o) => { events.push(JSON.parse(o.body)); return reply(200, { ok: true }); };
  routes['/auth/user/me'] = () => reply(200, { name: 'Ana', termsVersion: TERMS_VERSION, savedPreferences: [] });
  open('/restaurant/r1');
  fireEvent.click(await screen.findByLabelText('Save this wine', {}, { timeout: 4000 }));
  fireEvent.click(screen.getByText('← Back'));
  await settle();
  expect(localStorage.getItem('sipsync_guest_saves')).toBeNull();
  fireEvent.click(await screen.findByLabelText('Save this wine', {}, { timeout: 4000 }));
  await signIn();
  await waitFor(() => expect(bodies).toHaveLength(1));
  expect(bodies[0]).toMatchObject({ wineId: 'w', restaurantId: 'r1', userId: 'u' });
  expect(await screen.findByText(/Saved in your Profile/)).toBeTruthy();
  // It counts as one save, and only now that it is kept.
  expect(events.filter((e) => e.eventType === 'wine_saved')).toEqual([expect.objectContaining({ userId: 'u', wineId: 'w', restaurantId: 'r1' })]);
  expect(screen.queryByText('Skip for Now')).toBeNull();
});
