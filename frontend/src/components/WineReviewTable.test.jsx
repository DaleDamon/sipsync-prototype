import { render, screen, fireEvent } from '@testing-library/react';
import WineReviewTable from './WineReviewTable';

const wine = (producer, price, glassPrice = null) => ({ producer, varietal: 'Palomino', region: 'Jerez', type: 'white', price, glassPrice, flavorProfile: [] });

test('a bottle price that looks like a pour can be moved to the glass', () => {
  const onConfirm = vi.fn();
  render(<WineReviewTable onConfirm={onConfirm} wines={[wine('Lustau', 10), wine('Peay', 90, 22), wine('Kumeu', 70, 18), wine('Ridge', 64, 16)]} />);
  expect(screen.getByText('1 bottle price looks like the price of a glass. Check the menu.')).toBeTruthy();
  expect(screen.getByText('Lustau Palomino, $10 bottle')).toBeTruthy();
  fireEvent.click(screen.getByText("It's a glass"));
  expect(screen.queryByText(/like the price of a glass/)).toBeNull();
  fireEvent.click(screen.getByText('Confirm 4 Wines'));
  expect(onConfirm.mock.calls[0][0][0]).toMatchObject({ producer: 'Lustau', price: 0, glassPrice: 10 });
  expect(onConfirm.mock.calls[0][0][1]).toMatchObject({ price: 90, glassPrice: 22 });
});
