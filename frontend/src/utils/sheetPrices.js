// Prices as people type them in a spreadsheet: "$85", "1,250.00", "85 USD".
const PRICE = /^\$?\s*(\d+|\d{1,3}(?:,\d{3})+)(\.\d+)?\s*(?:usd)?$/i;
const NONE = /^(?:[-–—]+|n\/?a)?$/i;

// { amount } for a price, 0 for an empty cell; { unread } for anything else,
// with the words in the cell.
export function readPrice(cell) {
  const text = String(cell ?? '').trim();
  if (NONE.test(text)) return { amount: 0 };
  const m = text.match(PRICE);
  return m ? { amount: Number(m[1].replace(/,/g, '') + (m[2] || '')) } : { amount: 0, unread: text };
}

// The column with the glass price, whatever it's called.
const GLASS = new Set(['glassprice', 'glass', 'priceglass', 'priceperglass', 'pricebytheglass', 'bytheglass', 'bytheglassprice', 'btg', 'btgprice']);
export const glassColumn = (columns) => columns.find((c) => GLASS.has(c.toLowerCase().replace(/[^a-z]/g, ''))) || null;
