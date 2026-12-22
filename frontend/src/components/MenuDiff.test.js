import { render, screen, fireEvent } from '@testing-library/react';
import MenuDiff from './MenuDiff';

const base = { year: '2021', producer: 'Peay', varietal: 'Pinot Noir', region: 'Sonoma Coast', type: 'red', price: 90, flavorProfile: [] };

test('a wine whose glass price alone changed is shown and saved', () => {
  const onApply = jest.fn();
  render(<MenuDiff existingWines={[{ ...base, wineId: 'a', glassPrice: 22 }]} newWines={[{ ...base, glassPrice: '24' }]} onApply={onApply} />);
  expect(screen.getByText('glass price:', { exact: false })).toBeTruthy();
  fireEvent.click(screen.getByText('Apply 1 Change'));
  expect(onApply).toHaveBeenCalledWith([{ action: 'update', wineId: 'a', wine: expect.objectContaining({ glassPrice: 24, price: 90 }) }]);
});
