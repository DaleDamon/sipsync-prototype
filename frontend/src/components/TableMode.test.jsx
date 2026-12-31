import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TableMode from './TableMode';

const SLIDERS = { wineType: 'any', acidity: 'medium', tannins: 'medium', bodyWeight: 'medium', sweetness: 'dry', flavorNotes: [] };
let created;
beforeEach(() => {
  localStorage.clear();
  created = null;
  global.fetch = vi.fn(async (url, options = {}) => {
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

const WINE = { wineId: 'w1', displayName: '2021 Ridge Zinfandel', producer: 'Ridge', varietal: 'Zinfandel', type: 'red', price: 60 };
const atTable = async ({ pickFails = false } = {}) => {
  const calls = [];
  let pick = null;
  const session = (status = 'open') => ({
    code: 'ABC123', restaurantId: 'r1', restaurantName: 'Aba', status, pick,
    participants: [{ participantId: 'p1', displayName: 'Dee', isHost: true, source: 'profile', excludedTypes: [] }],
    lanes: { greatForEveryone: [{ wine: WINE, avgScore: 0.9, perPerson: [] }], goodCompromise: [], btgPicks: [] },
  });
  const ok = (body) => ({ ok: true, status: 200, json: async () => body });
  global.fetch = vi.fn(async (url) => {
    calls.push(url.split('/').pop());
    if (url.endsWith('/tables')) return ok({ code: 'ABC123', participantId: 'p1', secret: 's' });
    if (url.endsWith('/pick')) {
      if (pickFails) return { ok: false, status: 500, json: async () => ({}) };
      pick = WINE;
    }
    return ok(session(url.endsWith('/close') ? 'closed' : 'open'));
  });
  setup({ hasTaste: true });
  fireEvent.click(await screen.findByText('Start the table'));
  await screen.findByText('2021 Ridge Zinfandel');
  return calls;
};

test('reading about a wine does not pick it; the button does', async () => {
  const calls = await atTable();
  fireEvent.click(screen.getByText('2021 Ridge Zinfandel'));
  expect(await screen.findByRole('dialog', { name: 'Show the server' })).toBeTruthy();
  expect(calls).not.toContain('pick');
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  fireEvent.click(screen.getByRole('button', { name: /^Pick 2021 Ridge/ }));
  expect(await screen.findByText("The table's pick")).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('a pick that did not save says so', async () => {
  await atTable({ pickFails: true });
  fireEvent.click(screen.getByRole('button', { name: /^Pick 2021 Ridge/ }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/didn't save/);
});

test('ending the table asks first', async () => {
  const calls = await atTable();
  fireEvent.click(screen.getByText('End table'));
  expect(calls).not.toContain('close');
  fireEvent.click(screen.getByText('Keep it open'));
  fireEvent.click(screen.getByText('End table'));
  fireEvent.click(screen.getByText('Yes, end it'));
  expect(await screen.findByText("Table's over")).toBeTruthy();
});

test('the code on the table screen says where friends enter it', async () => {
  await atTable();
  expect(screen.getByText('ABC123')).toBeTruthy();
  expect(screen.getByText(/Join table with code/)).toBeTruthy();
});
