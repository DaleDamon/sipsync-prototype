import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TERMS_VERSION } from './LegalPages';
import AuthScreen from './AuthScreen';

const reply = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body });
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const sent = () => global.fetch.mock.calls.map(([url, o]) => [url.split('/auth/')[1], JSON.parse(o.body)]);

const toCodeStep = async () => {
  global.fetch.mockReturnValueOnce(reply(200, { sent: true }));
  type('Mobile number', '312 555 0123');
  fireEvent.click(screen.getByText('Text me a code'));
  await screen.findByLabelText('Code');
};

beforeEach(() => { global.fetch = jest.fn(); });

test('a member signs in as soon as the sixth digit is in', async () => {
  const onLogin = jest.fn();
  render(<AuthScreen onLogin={onLogin} />);
  await toCodeStep();
  expect(screen.getByText(/\(312\)\s555.0123/)).toBeInTheDocument();
  global.fetch.mockReturnValueOnce(reply(200, { token: 't', userId: 'u', phoneNumber: '3125550123', name: 'Ana' }));
  type('Code', '424242');
  await waitFor(() => expect(onLogin).toHaveBeenCalledWith(expect.objectContaining({ token: 't', userId: 'u', name: 'Ana' })));
  expect(sent()[1]).toEqual(['verify', { phoneNumber: '312 555 0123', code: '424242', termsVersion: TERMS_VERSION }]);
  expect(global.fetch).toHaveBeenCalledTimes(2);
});

test('a new person is asked for a name after the code', async () => {
  const onLogin = jest.fn();
  render(<AuthScreen onLogin={onLogin} />);
  await toCodeStep();
  global.fetch.mockReturnValueOnce(reply(200, { needsName: true, signupToken: 's' }));
  type('Code', '424242');
  await screen.findByLabelText('Name');
  expect(onLogin).not.toHaveBeenCalled();
  global.fetch.mockReturnValueOnce(reply(200, { token: 't', userId: 'u', name: 'Ben' }));
  type('Name', 'Ben');
  fireEvent.click(screen.getByText('Continue'));
  await waitFor(() => expect(onLogin).toHaveBeenCalled());
  expect(sent()[2]).toEqual(['complete-signup', { signupToken: 's', name: 'Ben', termsVersion: TERMS_VERSION }]);
});

test('a wrong code clears the box and says why', async () => {
  render(<AuthScreen onLogin={jest.fn()} />);
  await toCodeStep();
  global.fetch.mockReturnValueOnce(reply(401, { error: "That code isn't right." }));
  type('Code', '111111');
  expect(await screen.findByRole('alert')).toHaveTextContent("That code isn't right.");
  expect(screen.getByLabelText('Code')).toHaveValue('');
});

test('a number that cannot be texted stays on the first step', async () => {
  render(<AuthScreen onLogin={jest.fn()} />);
  global.fetch.mockReturnValueOnce(reply(400, { error: 'Enter a 10-digit US phone number.' }));
  type('Mobile number', '123');
  fireEvent.click(screen.getByText('Text me a code'));
  expect(await screen.findByRole('alert')).toHaveTextContent('10-digit');
  expect(screen.getByLabelText('Mobile number')).toBeInTheDocument();
});
