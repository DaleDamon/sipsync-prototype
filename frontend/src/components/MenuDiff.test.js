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

const possible = () => {
  const onApply = jest.fn();
  render(<MenuDiff existingWines={[{ ...base, wineId: 'a', varietal: 'Ama (Pinot Noir)', glassPrice: 22 }]}
    newWines={[{ ...base, varietal: 'Scallop Shelf (Pinot Noir)', glassPrice: 24 }]} onApply={onApply} />);
  return { onApply, select: screen.getByRole('combobox') };
};

test('an undecided possible match changes nothing', () => {
  possible();
  expect(screen.getByText('Apply 0 Changes').disabled).toBe(true);
});

test('same wine keeps the saved name and takes the new price', () => {
  const { onApply, select } = possible();
  fireEvent.change(select, { target: { value: '0' } });
  fireEvent.click(screen.getByText('Apply 1 Change'));
  expect(onApply).toHaveBeenCalledWith([{ action: 'update', wineId: 'a', wine: expect.objectContaining({ varietal: 'Ama (Pinot Noir)', glassPrice: 24 }) }]);
});

test('different wine adds the new one and removes the saved one', () => {
  const { onApply, select } = possible();
  fireEvent.change(select, { target: { value: 'new' } });
  fireEvent.click(screen.getByText('Apply 2 Changes'));
  expect(onApply.mock.calls[0][0].map(o => o.action)).toEqual(['add', 'delete']);
});
