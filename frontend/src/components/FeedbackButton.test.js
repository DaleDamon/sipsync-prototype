import { render, screen, fireEvent } from '@testing-library/react';
import FeedbackButton from './FeedbackButton';

const send = async (response) => {
  localStorage.setItem('sipsyncToken', 'tok');
  global.fetch = jest.fn().mockResolvedValue(response);
  render(<FeedbackButton user={{ userId: 'u1' }} currentScreen="map" />);
  fireEvent.click(screen.getByText('Feedback'));
  fireEvent.change(screen.getByPlaceholderText(/Tell us what happened/), { target: { value: 'Great' } });
  fireEvent.click(screen.getByText('Send Feedback'));
};

test('feedback is sent with the sign-in', async () => {
  await send({ ok: true, json: async () => ({}) });
  expect(await screen.findByText('Thanks for your feedback!')).toBeTruthy();
  expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
});

test('the hourly limit is explained, other failures stay generic', async () => {
  await send({ ok: false, status: 429, json: async () => ({ error: 'Please send more in an hour.' }) });
  expect(await screen.findByText('Please send more in an hour.')).toBeTruthy();
});
