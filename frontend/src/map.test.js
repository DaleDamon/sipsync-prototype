import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import RestaurantMap from './components/RestaurantMap';
import { spreadApart, getNeighborhood } from './utils/neighborhoods';

const mockMap = {
  getZoom: () => 12,
  flyTo: jest.fn(),
  flyToBounds: jest.fn(),
  project: ([lat, lng]) => ({ x: lng * 1000, y: lat * 1000 }),
  unproject: ([x, y]) => [y / 1000, x / 1000],
};
jest.mock('react-leaflet', () => ({
  MapContainer: ({ children }) => <div>{children}</div>,
  TileLayer: () => null,
  Popup: () => null,
  CircleMarker: () => null,
  GeoJSON: () => null,
  Marker: ({ title, eventHandlers }) => (title
    ? <button onClick={eventHandlers.click}>{`circle ${title}`}</button>
    : <i data-testid="pin" />),
  useMap: () => mockMap,
  useMapEvents: () => null,
}));

const place = (id, name, latitude, longitude) => ({ id, restaurantId: id, name, latitude, longitude, city: 'Chicago', wineCount: 5 });
const RESTAURANTS = [
  { ...place('a', 'Rose Mary', 41.8866, -87.6515), address: { neighborhood: 'Fulton Market' } },
  place('b', 'Aba', 41.8867, -87.6483),
  place('c', 'Steak 48', 41.8926, -87.6290),
  // The city's line puts Boka in Old Town; its own record says Lincoln Park.
  { ...place('d', 'Boka', 41.9139, -87.6482), neighborhood: 'Lincoln Park' },
];

const listed = () => screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
const pressed = (name) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

beforeEach(async () => {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ restaurants: RESTAURANTS }) }));
  render(<RestaurantMap onRestaurantSelect={() => {}} />);
  await screen.findByRole('group', { name: 'Neighborhoods' });
});

test('neighborhood buttons are busiest first, and several can be picked', () => {
  const buttons = [...screen.getByRole('group', { name: 'Neighborhoods' }).children].map((b) => b.textContent);
  expect(buttons).toEqual(['West Loop / Fulton Market · 2', 'Lincoln Park · 1', 'River North · 1']);
  expect(listed()).toHaveLength(4);
  fireEvent.click(screen.getByRole('button', { name: 'West Loop / Fulton Market · 2' }));
  expect(listed()).toEqual(['Rose Mary', 'Aba']);
  expect(screen.getAllByTestId('pin')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'circle River North · 1' }));
  expect(pressed('River North · 1')).toBe('true');
  expect(listed()).toEqual(['Rose Mary', 'Aba', 'Steak 48']);
  fireEvent.click(screen.getByRole('button', { name: 'West Loop / Fulton Market · 2' }));
  expect(listed()).toEqual(['Steak 48']);
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
  expect(listed()).toHaveLength(4);
});

test('search covers every neighborhood, and clearing it brings the picks back', () => {
  fireEvent.click(screen.getByRole('button', { name: 'West Loop / Fulton Market · 2' }));
  const box = screen.getByPlaceholderText('Search restaurants by name...');
  fireEvent.change(box, { target: { value: 'boka' } });
  expect(listed()).toEqual(['Boka']);
  fireEvent.change(box, { target: { value: 'zzz' } });
  expect(screen.getByText(/No restaurants match your search/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(listed()).toEqual(['Rose Mary', 'Aba']);
  // Picking a neighborhood during a search ends the search and adds it.
  fireEvent.change(box, { target: { value: 'boka' } });
  fireEvent.click(screen.getByRole('button', { name: 'River North · 1' }));
  expect(box.value).toBe('');
  expect(listed()).toEqual(['Rose Mary', 'Aba', 'Steak 48']);
});

test('overlapping circles are moved apart', () => {
  const out = spreadApart([{ x: 0, y: 0, r: 15 }, { x: 5, y: 0, r: 15 }, { x: 0, y: 0, r: 13 }]);
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
    expect(Math.hypot(out[i].x - out[j].x, out[i].y - out[j].y)).toBeGreaterThan(out[i].r + out[j].r - 1);
  }
  expect(getNeighborhood(41.8866, -87.6515)).toBe('West Loop');
});

test('each restaurant is a real link that a plain tap opens inside the app', () => {
  const link = screen.getByRole('link', { name: /Boka/ });
  expect(link.getAttribute('href')).toBe('/restaurant/d.html');
  expect(fireEvent.click(link)).toBe(false); // the app handled it
  link.addEventListener('click', (e) => { expect(e.defaultPrevented).toBe(false); });
  expect(fireEvent.click(link, { metaKey: true })).toBe(true); // the browser opens a tab
});
