// The AI fills in how each spreadsheet wine tastes. Its prices are not the AI's
// to change, so each answer gets its own row's prices back.
const same = (a, b) => ['year', 'producer', 'varietal'].every((k) => String(a[k] ?? '').trim().toLowerCase() === String(b[k] ?? '').trim().toLowerCase());

// What the AI sees: the wine and its row number, without the glass price or the
// note about a price that couldn't be read.
const rowsForAI = (wines) => wines.map(({ glassPrice, unreadPrice, ...wine }, row) => ({ row, ...wine }));

function withSheetPrices(answers, wines) {
  return answers.map(({ row, ...answer }, i) => {
    const source = (Number.isInteger(row) && wines[row])
      || wines.find((w) => same(w, answer))
      || (answers.length === wines.length ? wines[i] : null);
    if (!source) return answer;
    return {
      ...answer,
      price: source.price,
      glassPrice: source.glassPrice > 0 ? source.glassPrice : null,
      ...(source.unreadPrice && { unreadPrice: source.unreadPrice }),
    };
  });
}

module.exports = { rowsForAI, withSheetPrices };
