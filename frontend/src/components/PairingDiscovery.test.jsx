import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import PairingDiscovery from './PairingDiscovery';

const wine = (id, over = {}) => ({
  wineId: id, producer: `Maker ${id}`, varietal: 'Merlot', type: 'red', year: '2020', price: 60, glassPrice: 0,
  acidity: 'medium', tannins: 'medium', bodyWeight: 'medium', sweetnessLevel: 'dry', flavorProfile: ['oak'], ...over,
});
let saved;
const respond = (url) => {
  if (url.endsWith('/restaurants')) return { restaurants: [{ restaurantId: 'r1', name: 'Aba', city: 'Chicago' }] };
  if (url.includes('/pairings/find')) return { matches: [{ ...wine('a'), matchScore: 1 }], moreMatches: [{ ...wine('b', { price: 62 }), matchScore: 0.9 }] };
  if (url.includes('/wines/search')) {
    const offer = (id, price) => ({ ...wine(id, { price, producer: 'Caymus' }), wineKey: 'k', matchKey: 'k', region: 'Napa' });
    return {
      totalWines: 2,
      results: [
        { restaurantId: 'r1', restaurantName: 'Aba', restaurantCity: 'Chicago', wines: [offer('x', 90)] },
        { restaurantId: 'r2', restaurantName: 'Boka', restaurantCity: 'Chicago', wines: [offer('y', 120)] },
      ],
    };
  }
  return {};
};
const open = (props) => render(<PairingDiscovery user={null} preSelectedRestaurant="r1" onStartQuiz={() => {}} {...props} />);
const card = async () => (await screen.findByText(/Maker a/)).closest('article');

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  saved = null;
  global.fetch = vi.fn(async (url, options) => {
    if (url.includes('save-pairing')) saved = JSON.parse(options.body);
    return { ok: true, status: 200, json: async () => respond(url) };
  });
});

test('no score, and no claim about taste, until the visitor gives one', async () => {
  const onStartQuiz = vi.fn();
  open({ onStartQuiz });
  const c = await card();
  expect(screen.queryByLabelText(/% match/)).toBeNull();
  expect(within(c).queryByText('Your taste')).toBeNull();
  expect(within(c).queryByLabelText(/matches your taste/)).toBeNull();
  expect(within(c).getByLabelText('Acidity: in the middle')).toBeTruthy();
  fireEvent.click(screen.getAllByText('Take the quiz')[0]);
  expect(onStartQuiz).toHaveBeenCalled();
});

test('wine type and price filter the list but are not a taste', async () => {
  open();
  await card();
  fireEvent.click(screen.getByText('Red'));
  fireEvent.change(screen.getByPlaceholderText('No max'), { target: { value: '80' } });
  await waitFor(() => expect(global.fetch.mock.calls.filter(([u]) => u.includes('/pairings/find')).length).toBe(2));
  await card();
  expect(screen.queryByLabelText(/% match/)).toBeNull();
});

test('a slider or a flavor brings the scores in, and Reset takes them away', async () => {
  open();
  await card();
  fireEvent.change(screen.getAllByRole('slider')[0], { target: { value: '3' } });
  expect(await screen.findByLabelText('100% match')).toBeTruthy();
  expect(screen.queryByText('Take the quiz')).toBeNull();
  fireEvent.click(screen.getByText('Reset All'));
  await card();
  expect(screen.queryByLabelText(/% match/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'cherry' }));
  expect(await screen.findByLabelText('100% match')).toBeTruthy();
});

test('an unearned score is neither saved nor shown to the server', async () => {
  const onRequestSignIn = vi.fn();
  open({ onRequestSignIn });
  const c = await card();
  fireEvent.click(within(c).getByLabelText('Save this wine'));
  const [context, going] = onRequestSignIn.mock.calls[0];
  expect(context).toBe('save');
  expect(going).toMatchObject({ wineId: 'a', restaurantId: 'r1' });
  expect(going).not.toHaveProperty('matchScore');
  expect(within(c).getByLabelText('Save this wine')).toBeTruthy(); // not saved yet
  expect(saved).toBeNull();
  fireEvent.click(within(c).getByText('Show the server'));
  const card2 = screen.getByRole('dialog');
  expect(within(card2).getByText('Maker b')).toBeTruthy();
  expect(within(card2).queryByText(/%/)).toBeNull();
  fireEvent.click(within(card2).getByText('Ask the staff instead'));
  expect(within(card2).queryByLabelText(/your taste/)).toBeNull();
});

test('a member with a saved taste sees scores straight away', async () => {
  const prefs = { wineType: 'any', acidity: 'medium', tannins: 'medium', bodyWeight: 'medium', sweetness: 'dry', flavorNotes: [], priceRange: { min: 0, max: 1000 } };
  const base = global.fetch;
  global.fetch = vi.fn(async (url, o) => (url.includes('/auth/user/')
    ? { ok: true, status: 200, json: async () => ({ savedPreferences: [prefs] }) } : base(url, o)));
  open({ user: { userId: 'u1' } });
  expect(await screen.findByLabelText('100% match')).toBeTruthy();
});

test('search lists every price for a wine and calls none the lowest', async () => {
  open();
  fireEvent.click(screen.getByText('Search Wines'));
  fireEvent.change(screen.getByPlaceholderText('Search all restaurants...'), { target: { value: 'caymus' } });
  expect((await screen.findAllByText(/Boka: \$120/)).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/Aba: \$90/).length).toBeGreaterThan(0);
  expect(screen.queryByText('Lowest')).toBeNull();
  expect(screen.queryByLabelText('Matches your preference')).toBeNull();
});

test('Orange is always offered, and a list without one says so', async () => {
  open();
  await card();
  global.fetch.mockImplementation(async (url) => ({ ok: true, status: 200, json: async () => (url.includes('/pairings/find') ? { matches: [], moreMatches: [], typeOnList: false } : respond(url)) }));
  fireEvent.click(screen.getByText('Orange'));
  expect(await screen.findByText('No orange wines on this list')).toBeTruthy();
});

test('a friend holding only a table code can enter it before picking a restaurant', async () => {
  const base = global.fetch;
  global.fetch = vi.fn(async (url, options) => (url.endsWith('/restaurants')
    ? { ok: true, status: 200, json: async () => ({ restaurants: [{ restaurantId: 'r1', name: 'Aba' }, { restaurantId: 'r2', name: 'Boka' }] }) }
    : base(url, options)));
  render(<PairingDiscovery user={null} onStartQuiz={() => {}} />);
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  const join = await screen.findByText('Join table with code');
  expect(screen.queryByText(/Ordering for the table/)).toBeNull();
  fireEvent.click(join);
  expect(await screen.findByLabelText('Table code')).toBeTruthy();
});

test('the tips follow what the visitor does, with nothing to click through', async () => {
  Element.prototype.scrollIntoView = vi.fn();
  open({ preSelectedRestaurant: null });
  // One restaurant on the list opens by itself, so the first tip gives way.
  expect(await screen.findByText(/tell us what you like/)).toBeTruthy();
  await card();
  fireEvent.change(screen.getAllByRole('slider')[0], { target: { value: '3' } });
  expect(await screen.findByText(/Your matches are ready/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  fireEvent.click(screen.getByText('See my matches'));
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  expect(screen.queryByRole('note')).toBeNull();
  expect(localStorage.getItem('sipsync_tour_seen')).toBe('1');
});

test('only the first save explains itself; the next is a short note', async () => {
  open({ user: { userId: 'u1' } });
  const c = await card();
  fireEvent.click(within(c).getByLabelText('Save this wine'));
  fireEvent.click(await screen.findByText('Got it!'));
  fireEvent.click(within(c).getByLabelText('Saved'));
  expect(await screen.findByText(/Saved in your Profile/)).toBeTruthy();
  expect(screen.queryByText('Got it!')).toBeNull();
});

test("a restaurant's name in Search opens it in Find Wines", async () => {
  const onRestaurantChange = vi.fn();
  open({ preSelectedRestaurant: null, onRestaurantChange });
  window.scrollTo = () => {};
  fireEvent.click(screen.getByText('Search Wines'));
  fireEvent.change(screen.getByPlaceholderText('Search all restaurants...'), { target: { value: 'caymus' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Aba' }));
  expect(await screen.findByText('STEP 1')).toBeTruthy();
  expect(onRestaurantChange).toHaveBeenLastCalledWith('r1');
});

test('the cards say when their ratings moved a wine', async () => {
  const prefs = { wineType: 'any', acidity: 'medium', tannins: 'medium', bodyWeight: 'medium', sweetness: 'dry', flavorNotes: [], priceRange: { min: 0, max: 1000 } };
  global.fetch = vi.fn(async (url) => ({ ok: true, status: 200, json: async () => {
    if (url.includes('/auth/user/')) return { savedPreferences: [prefs] };
    if (url.includes('/pairings/find')) return { matches: [{ ...wine('a'), matchScore: 1, ratingNote: 'You loved this one' }], moreMatches: [], ratingsUsed: 4 };
    return respond(url);
  } }));
  localStorage.setItem('sipsyncToken', 't');
  open({ user: { userId: 'u1' } });
  expect(await screen.findByText('You loved this one')).toBeTruthy();
  expect(screen.getByText(/Shaped by your 4 ratings/)).toBeTruthy();
  expect(global.fetch.mock.calls.find(([u]) => u.includes('/pairings/find'))[1].headers.Authorization).toBe('Bearer t');
});

test('search uses the same card, and a wine saved earlier keeps its heart', async () => {
  open({ user: { userId: 'u1' }, accountSavedIds: new Set(['x']) });
  fireEvent.click(screen.getByText('Search Wines'));
  fireEvent.change(screen.getByPlaceholderText('Search all restaurants...'), { target: { value: 'caymus' } });
  await screen.findAllByText(/Boka: \$120/);
  const [aba, boka] = screen.getAllByRole('article');
  expect(within(aba).getByLabelText('Saved')).toBeTruthy();
  expect(within(boka).getByLabelText('Save this wine')).toBeTruthy();
  expect(within(aba).getByText('Acidity')).toBeTruthy();
});

test('the picker shows and finds neighborhoods', async () => {
  const base = global.fetch;
  global.fetch = vi.fn(async (url, o) => (url.endsWith('/restaurants')
    ? { ok: true, status: 200, json: async () => ({ restaurants: [
      { restaurantId: 'r1', name: 'Aba', city: 'Chicago', neighborhood: 'Fulton Market' },
      { restaurantId: 'r2', name: 'LÝRA', city: 'Chicago', neighborhood: 'Gold Coast' }] }) } : base(url, o)));
  open({ preSelectedRestaurant: null });
  fireEvent.click(await screen.findByRole('button', { name: /Choose a restaurant/ }));
  await screen.findByText('Gold Coast');
  const box = screen.getByPlaceholderText('Restaurant or neighborhood');
  fireEvent.change(box, { target: { value: 'fulton' } });
  expect(within(screen.getByRole('listbox')).getAllByRole('option').map((x) => x.textContent)).toEqual(['AbaWest Loop / Fulton Market']);
  fireEvent.change(box, { target: { value: 'lyra' } });
  expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(1);
});

test('stepping out of a table offers the way back at once', async () => {
  const seat = { code: 'ABC123', participantId: 'p', secret: 's', userId: null };
  const base = global.fetch;
  global.fetch = vi.fn(async (url, o) => (url.includes('/tables/ABC123')
    ? { ok: true, status: 200, json: async () => ({ code: 'ABC123', restaurantId: 'r1', restaurantName: 'Aba', status: 'open', participants: [{ participantId: 'p', displayName: 'Ana', excludedTypes: [] }], lanes: null }) } : base(url, o)));
  open({ tableJoinCode: 'ABC123' });
  localStorage.setItem('sipsync_table', JSON.stringify(seat));
  fireEvent.click((await screen.findAllByText('← Back to Find Wines'))[0]);
  fireEvent.click(await screen.findByText('Rejoin'));
  expect(await screen.findByText(/Leave table|Leave the table/i)).toBeTruthy();
});

test('a list not checked for a month says so where people order', async () => {
  const base = global.fetch;
  const synced = (days) => {
    global.fetch = vi.fn(async (url, o) => (url.endsWith('/last-updated')
      ? { ok: true, status: 200, json: async () => ({ lastUpdated: new Date(Date.now() - days * 86400000).toISOString() }) } : base(url, o)));
  };
  synced(31);
  const { unmount } = open();
  expect(await screen.findByText(/Menu last synced/)).toBeTruthy();
  expect(screen.getByText(/Not synced recently/)).toBeTruthy();
  unmount();
  synced(29);
  open();
  expect(await screen.findByText(/Menu last synced/)).toBeTruthy();
  expect(screen.queryByText(/Not synced recently/)).toBeNull();
});
