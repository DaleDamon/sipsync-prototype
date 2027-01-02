import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import App from './App';
import WineReviewTable from './components/WineReviewTable';
import SearchableSelect from './components/SearchableSelect';
import UserProfile from './components/UserProfile';
import PairingDiscovery from './components/PairingDiscovery';

vi.mock('./components/PolarGraph', () => ({ default: () => null }));
vi.mock('./components/WineOriginMap', () => ({ default: () => null }));

const reply = (body, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); Element.prototype.scrollIntoView = () => {}; });

test('admin filter hides rows but saving keeps every wine', () => {
  const wines = ['Gaja', 'Ridge', 'Krug'].map((producer, i) => ({ wineId: `w${i}`, producer, varietal: 'X', type: 'red', price: 10 }));
  const onConfirm = vi.fn();
  const { rerender } = render(<WineReviewTable wines={wines} shown={null} onConfirm={onConfirm} />);
  rerender(<WineReviewTable wines={wines} shown={[wines[1]]} onConfirm={onConfirm} />);
  expect(screen.queryByDisplayValue('Gaja')).toBeNull();
  expect(screen.getAllByDisplayValue('Ridge').length).toBeGreaterThan(0);
  fireEvent.change(screen.getAllByDisplayValue('Ridge')[0], { target: { value: 'Ridge Vineyards' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm 3 Wines' }));
  expect(onConfirm.mock.calls[0][0].map((w) => w.producer)).toEqual(['Gaja', 'Ridge Vineyards', 'Krug']);
});

test('the picker tells loading from nothing found', () => {
  const props = { value: '', onChange: () => {}, placeholder: 'Pick', loadingText: 'Loading restaurants…' };
  const { rerender } = render(<SearchableSelect {...props} options={[]} />);
  fireEvent.click(screen.getByRole('button', { name: /Pick/ }));
  expect(screen.getByText('Loading restaurants…')).toBeTruthy();
  rerender(<SearchableSelect {...props} options={[{ value: 'a', label: 'Aba' }]} />);
  fireEvent.change(screen.getByPlaceholderText('Type to search...'), { target: { value: 'zzz' } });
  expect(screen.getByText('No matches found')).toBeTruthy();
});

test('friends: the link shows, and reset, remove and block all ask first', async () => {
  const calls = [];
  global.fetch = vi.fn(async (url, o = {}) => {
    const path = String(url).replace(/^.*\/api/, '');
    calls.push(`${o.method || 'GET'} ${path}`);
    if (path === '/friends') return reply({ friends: [{ friendUserId: 'f1', name: 'Ben' }] });
    if (path === '/friends/invite-link') return reply({ path: '/invite/abc' });
    if (path === '/friends/f1/block') return reply({}, false);
    if (/recommend/.test(path)) return reply([]);
    return reply({});
  });
  render(<UserProfile user={{ userId: 'u1', name: 'Ana' }} onRetakeQuiz={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: /Friends/ }));
  expect(await screen.findByText(/\/invite\/abc$/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Reset link' }));
  expect(calls).not.toContain('POST /friends/invite-link/reset');
  fireEvent.click(screen.getByRole('button', { name: 'Keep this one' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
  expect(calls).not.toContain('DELETE /friends/f1');
  fireEvent.click(screen.getByRole('button', { name: 'Remove Ben' }));
  await waitFor(() => expect(calls).toContain('DELETE /friends/f1'));
  fireEvent.click(await screen.findByRole('button', { name: 'Block' }));
  expect(screen.getByText(/can't undo this in the app/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Block Ben' }));
  expect(await screen.findByText("We couldn't block Ben. Please try again.")).toBeTruthy();
});

test('a long list opens up as far as its end, and sliders have names', async () => {
  const wine = (i) => ({ wineId: `w${i}`, producer: `Maker ${i}`, varietal: 'Merlot', type: 'red', price: 50, matchScore: 0.9, flavorProfile: [] });
  global.fetch = vi.fn(async (url, options) => {
    if (String(url).endsWith('/restaurants')) return reply({ restaurants: [{ restaurantId: 'r1', name: 'Aba', city: 'Chicago' }] });
    if (String(url).endsWith('/pairings/find')) {
      const { offset, browse } = JSON.parse(options.body);
      const counts = { matchCount: browse ? 90 : 60, listCount: 90, outsideBudget: 2 };
      const some = (from, to) => [...Array(Math.max(0, to - from))].map((_, i) => wine(from + i));
      if (offset !== undefined) return reply({ wines: some(offset, Math.min(offset + 48, 90)), ...counts });
      return reply({ matches: some(0, 8), moreMatches: some(8, 48), ...counts });
    }
    return reply({});
  });
  render(<PairingDiscovery user={null} preSelectedRestaurant="r1" onStartQuiz={() => {}} />);
  const tap = async (name, count) => {
    fireEvent.click(await screen.findByRole('button', { name }, { timeout: 4000 }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(count));
  };
  // No taste yet: the whole list, cheapest first.
  await tap('Show more wines — 8 of 90 shown', 32);
  expect(screen.getByText('90 wines, lowest price first.')).toBeTruthy();
  await tap('Show more wines — 32 of 90 shown', 56);
  await tap('Show more wines — 56 of 90 shown', 80);
  await tap('Show more wines — 80 of 90 shown', 90);
  expect(screen.getByText('2 more wines are outside your price range.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Show (more|the other)/ })).toBeNull();

  // With a taste: the matches, and then the rest for those who want it.
  fireEvent.change(screen.getByRole('slider', { name: 'Acidity' }), { target: { value: '3' } });
  await tap('Show more matches — 8 of 60 shown', 32);
  await tap('Show more matches — 32 of 60 shown', 56);
  await tap('Show more matches — 56 of 60 shown', 60);
  expect(screen.getByText(/That's every match/)).toBeTruthy();
  await tap('Show the other 30 wines', 84);
  await tap('Show more wines — 84 of 90 shown', 90);
  expect(screen.queryByText(/That's every match/)).toBeNull();
  for (const name of ['Acidity', 'Tannins', 'Body Weight', 'Sweetness']) expect(screen.getByRole('slider', { name })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Learn about acidity' })).toBeTruthy();
});

test('search offers a spelling and a plain message when offline', async () => {
  let offline = false;
  global.fetch = vi.fn(async (url) => {
    if (String(url).includes('/wines/search?')) {
      if (offline) throw new TypeError('Failed to fetch');
      return reply(String(url).includes('Gravner') ? { results: [], totalWines: 0 } : { results: [], totalWines: 0, didYouMean: 'Gravner' });
    }
    return reply({ restaurants: [] });
  });
  render(<PairingDiscovery user={null} onStartQuiz={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Search Wines' }));
  const box = screen.getByPlaceholderText('Search all restaurants...');
  fireEvent.change(box, { target: { value: 'gravnar' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Did you mean Gravner?' }));
  expect(box.value).toBe('Gravner');
  offline = true;
  fireEvent.change(box, { target: { value: 'krug' } });
  expect(await screen.findByText(/We couldn't reach SipSync/)).toBeTruthy();
  expect(screen.queryByText(/Failed to fetch/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});

describe('an address that names no page', () => {
  it('says so, and offers Find Wines', async () => {
    window.history.replaceState({}, '', '/wines/nothing-here');
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: "We couldn't find that page" })).toBeTruthy();
    expect(document.title).toBe('Page not found | SipSync');
    fireEvent.click(within(document.querySelector('.not-found-page')).getByRole('button', { name: 'Find Wines' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Find Your Perfect Wine' })).toBeTruthy();
    expect(window.location.pathname).toBe('/find');
  });
});
