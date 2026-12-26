import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

vi.mock('./components/RestaurantMap', () => ({ default: () => <p>the map</p> }));
vi.mock('./components/AdminPortal', () => ({ default: () => null }));
vi.mock('./components/UserProfile', () => ({ default: () => null }));
vi.mock('./components/PolarGraph', () => ({ default: () => null }));
vi.mock('./components/WineOriginMap', () => ({ default: () => null }));
import App from './App';
import ServerCard from './components/ServerCard';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 80)); });
const back = async () => { await act(async () => { window.history.back(); }); await settle(); };
const path = () => window.location.pathname;
// Starts on the map, reached from Find Wines, so a skipped screen would show.
const openMap = async () => {
  window.history.replaceState({}, '', '/find');
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Map' }));
  await screen.findByText('the map');
  expect(path()).toBe('/map');
};

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  Element.prototype.scrollIntoView = () => {};
  window.scrollTo = () => {};
  global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ restaurants: ['Aba', 'Boka'].map((name, i) => ({ restaurantId: `r${i + 1}`, name, city: 'Chicago' })), matches: [], moreMatches: [] }) }));
});

test('Back on sign-in returns to the screen underneath, then works as before', async () => {
  await openMap();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(screen.queryByText('the map')).toBeNull();
  await back();
  expect(screen.getByText('the map')).toBeTruthy();
  expect(path()).toBe('/map');
  await back();
  expect(path()).toBe('/find');
});

test('closing sign-in with its own button leaves no extra Back step', async () => {
  await openMap();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  fireEvent.click(screen.getByText('← Back'));
  await settle();
  expect(screen.getByText('the map')).toBeTruthy();
  await back();
  expect(path()).toBe('/find');
});

test('leaving sign-in for another screen takes its place in the history', async () => {
  await openMap();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  fireEvent.click(screen.getByRole('button', { name: 'Find Wines' }));
  await settle();
  expect(path()).toBe('/find');
  await back();
  expect(path()).toBe('/map');
  expect(screen.getByText('the map')).toBeTruthy();
});

test('Back on the quiz closes it, and asks first once there are answers', async () => {
  window.history.replaceState({}, '', '/quiz');
  render(<App />);
  const answers = async () => { await screen.findByText(/^Question 1/); return document.querySelectorAll('.answer-button'); };
  fireEvent.click((await answers())[0]);
  await settle();
  await back();
  expect(screen.getByText(/Discard your 1 answer/)).toBeTruthy();
  expect(screen.getByText(/^Question/)).toBeTruthy();
  fireEvent.click(screen.getByText('Keep going'));
  await back();
  fireEvent.click(screen.getByText('Discard answers'));
  await settle();
  expect(screen.queryByText(/^Question/)).toBeNull();
  await waitFor(() => expect(path()).toBe('/find'));
});

test('Back closes Show the Server and nothing else', async () => {
  window.history.replaceState({}, '', '/find');
  const onClose = vi.fn();
  const wine = { wineId: 'w', producer: 'Ridge', varietal: 'Zinfandel', type: 'red', price: 60 };
  const { rerender } = render(<ServerCard wine={wine} onClose={onClose} />);
  const depth = window.history.length;
  await back();
  expect(onClose).toHaveBeenCalledTimes(1);
  rerender(<p>closed</p>);
  await settle();
  expect(path()).toBe('/find');
  expect(window.history.length).toBe(depth);
});

test('the logo goes home from an open restaurant', async () => {
  window.history.replaceState({}, '', '/restaurant/r1');
  render(<App />);
  await screen.findByRole('button', { name: 'Share Aba' });
  fireEvent.click(screen.getByRole('link', { name: 'SipSync home' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Share Aba' })).toBeNull());
  expect(path()).toBe('/find');
});
