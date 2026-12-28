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
  fireEvent.click(screen.getByText('Take the quiz'));
  expect(onStartQuiz).toHaveBeenCalled();
});

test('wine type and price filter the list but are not a taste', async () => {
  open();
  await card();
  fireEvent.click(screen.getByText('Red'));
  fireEvent.change(screen.getByPlaceholderText('Max'), { target: { value: '80' } });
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
  open();
  const c = await card();
  fireEvent.click(within(c).getByLabelText('Save this wine'));
  const stored = Object.values(localStorage).join('') || JSON.stringify({ ...localStorage });
  expect(stored).toContain('Maker a');
  expect(stored).not.toContain('matchScore');
  expect(saved).toBeNull();
  fireEvent.click(screen.getByText('Not now'));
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
  expect(await screen.findByText("This restaurant's list has no orange wine. Try another type.")).toBeTruthy();
});

test('a friend holding only a table code can enter it before picking a restaurant', async () => {
  const base = global.fetch;
  global.fetch = vi.fn(async (url, options) => (url.endsWith('/restaurants')
    ? { ok: true, status: 200, json: async () => ({ restaurants: [{ restaurantId: 'r1', name: 'Aba' }, { restaurantId: 'r2', name: 'Boka' }] }) }
    : base(url, options)));
  render(<PairingDiscovery user={null} onStartQuiz={() => {}} />);
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  const join = await screen.findByText('Join with a code');
  expect(screen.queryByText(/Ordering for the table/)).toBeNull();
  fireEvent.click(join);
  expect(await screen.findByLabelText('Table code')).toBeTruthy();
});
