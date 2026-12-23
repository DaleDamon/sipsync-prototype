import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TableMode from './TableMode';

const SLIDERS = { wineType: 'any', acidity: 'medium', tannins: 'medium', bodyWeight: 'medium', sweetness: 'dry', flavorNotes: [] };
let created;
beforeEach(() => {
  localStorage.clear();
  created = null;
  global.fetch = jest.fn(async (url, options = {}) => {
    if (url.endsWith('/tables') && options.method === 'POST') {
      created = JSON.parse(options.body);
      return { ok: true, status: 200, json: async () => ({ code: 'ABC123', participantId: 'p1', secret: 's' }) };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        code: 'ABC123', restaurantId: 'r1', restaurantName: 'Aba', status: 'open',
        participants: [{ participantId: 'p1', displayName: 'Dee', isHost: true, source: created?.host.source || 'profile', excludedTypes: [] }],
        lanes: { greatForEveryone: [], goodCompromise: [], btgPicks: [] },
      }),
    };
  });
});
const setup = (props) => render(
  <TableMode user={{ userId: 'u1', name: 'Dee' }} restaurantId="r1" restaurantName="Aba" myPreferences={SLIDERS} initial={{ kind: 'create' }} onExit={() => {}} {...props} />
);

test('a host who has given no taste picks a style before starting', async () => {
  setup({ hasTaste: false, myProfileLabel: 'Tannin Titan' });
  const go = await screen.findByText('Start the table');
  expect(go.disabled).toBe(true);
  expect(screen.queryByText(/current Find Wines settings|your taste profile/)).toBeNull();
  fireEvent.click(screen.getByText('Tannin Titan'));
  fireEvent.click(go);
  await waitFor(() => expect(created).not.toBeNull());
  expect(created.host.source).toBe('quickpick');
  expect(created.host.preferences).not.toEqual(SLIDERS);
});

test('a host with a taste starts straight away with it', async () => {
  setup({ hasTaste: true, myProfileLabel: null });
  expect(screen.queryByText('Which sounds most like you?')).toBeNull();
  fireEvent.click(await screen.findByText('Start the table'));
  await waitFor(() => expect(created?.host).toMatchObject({ source: 'profile', preferences: SLIDERS }));
});

test('a table where nobody has a preference says so', async () => {
  setup({ hasTaste: false });
  fireEvent.click(await screen.findByText('No strong preference'));
  fireEvent.click(screen.getByText('Start the table'));
  expect(await screen.findByText(/Nobody has said what they like yet/)).toBeTruthy();
});
