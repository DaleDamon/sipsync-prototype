import { readPrice, glassColumn } from './sheetPrices';

test('reads prices the way people type them', () => {
  for (const [text, amount] of [['$85', 85], ['1,250.50', 1250.5], [' $ 1,250 ', 1250], ['60', 60], ['85 USD', 85], ['', 0], ['-', 0], ['N/A', 0], [undefined, 0]]) expect(readPrice(text)).toEqual({ amount });
  for (const text of ['market', '14/56', '12,50', '$', '-5']) expect(readPrice(text)).toEqual({ amount: 0, unread: text });
});

test('finds the glass price column', () => {
  for (const c of ['glassPrice', 'Glass Price', 'glass_price', 'BTG', 'Glass']) expect(glassColumn(['price', c])).toBe(c);
  expect(glassColumn(['price', 'producer'])).toBeNull();
});
