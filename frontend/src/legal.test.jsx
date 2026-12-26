import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('./components/RestaurantMap', () => ({ default: () => null }));
vi.mock('./components/AdminPortal', () => ({ default: () => null }));
vi.mock('./components/PolarGraph', () => ({ default: () => null }));
vi.mock('./components/WineOriginMap', () => ({ default: () => null }));
import App from './App';
import AuthScreen from './components/AuthScreen';
import { TERMS_VERSION, TermsPage } from './components/LegalPages';

let calls; let account;
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); calls = [];
  account = { name: 'Ana', savedPreferences: [{ wineType: 'red', acidity: 'medium', tannins: 'medium', bodyWeight: 'medium', sweetness: 'dry', flavorNotes: [], priceRange: { min: 0, max: 1000 } }] };
  Element.prototype.scrollIntoView = () => {};
  global.fetch = vi.fn(async (url, o = {}) => {
    const path = String(url).replace(/^.*\/api/, '');
    calls.push([`${o.method || 'GET'} ${path}`, o.body && JSON.parse(o.body)]);
    const body = path === '/auth/user/me' ? account : path === '/restaurants' ? { restaurants: [] }
      : path.includes('pairing-history') ? { pairingHistory: [] } : path.includes('visited') ? { visitedRestaurants: [] }
        : path === '/friends' ? { friends: [] } : {};
    const ok = !path.startsWith('/analytics/user');
    return { ok, status: ok ? 200 : 500, json: async () => body };
  });
});
const signIn = () => {
  localStorage.setItem('sipsyncToken', 't'); localStorage.setItem('sipsyncUserId', '3125550001'); localStorage.setItem('sipsyncUserName', 'Ana');
  localStorage.setItem('sipsync_visitor_id', 'v'); localStorage.setItem('sipsyncTheme', 'dark');
};

test('the sign-in screen asks for agreement above the button and opens both pages', async () => {
  render(<AuthScreen onLogin={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Terms of Use' }));
  expect(screen.getByRole('heading', { name: 'Terms of Use' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Back/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Privacy Policy' }));
  expect(screen.getByRole('heading', { name: 'Privacy Policy' })).toBeTruthy();
});

test('the version people agree to is the date printed on the Terms', () => {
  render(<TermsPage />);
  const date = new Date(`${TERMS_VERSION}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  expect(screen.getByText(`Last updated ${date}`)).toBeTruthy();
});

test('someone already signed in agrees once, and no address carries their number', async () => {
  signIn();
  const { unmount } = render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'I agree' }));
  await waitFor(() => expect(screen.queryByText("We've updated our terms")).toBeNull());
  expect(calls.find(([c]) => c === 'POST /auth/accept-terms')[1]).toEqual({ termsVersion: TERMS_VERSION });
  expect(calls.some(([c]) => c.includes('3125550001'))).toBe(false);
  unmount();
  account.termsVersion = TERMS_VERSION;
  render(<App />);
  await waitFor(() => expect(calls.filter(([c]) => c === 'GET /auth/user/me').length).toBeGreaterThan(1));
  expect(screen.queryByText("We've updated our terms")).toBeNull();
});

test('deleting an account asks first, then clears this device', async () => {
  signIn(); account.termsVersion = TERMS_VERSION;
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Profile' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Delete my account' }));
  expect(calls.some(([c]) => c.startsWith('DELETE'))).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Delete everything' }));
  expect(await screen.findByText('Your account is deleted')).toBeTruthy();
  expect(calls.some(([c]) => c === 'DELETE /auth/account')).toBe(true);
  expect(localStorage.getItem('sipsyncToken')).toBeNull();
  expect(localStorage.getItem('sipsyncTheme')).toBe('dark');
});
