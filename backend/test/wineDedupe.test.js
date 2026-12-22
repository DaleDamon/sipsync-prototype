const test = require('node:test');
const assert = require('node:assert');
const { mergeSameWineRows } = require('../utils/wineDedupe');

const w = (price, glassPrice, region = 'Napa Valley', extra = {}) =>
  ({ year: '2021', producer: 'Favia', varietal: 'Cabernet Sauvignon', region, price, glassPrice, ...extra });
const prices = rows => rows.map(r => [r.price, r.glassPrice]);

test('different bottle prices never merge', () => {
  assert.deepEqual(prices(mergeSameWineRows([w(561, null, 'Coombsville'), w(420, null, 'Oakville')])), [[561, null], [420, null]]);
  assert.equal(mergeSameWineRows([w(561, null), w(420, null), w(300, null)]).length, 3);
});
test('glass and bottle listings still combine, in either order', () => {
  assert.deepEqual(prices(mergeSameWineRows([w(0, 18), w(72, null, 'Napa Valley, California')])), [[72, 18]]);
  assert.deepEqual(prices(mergeSameWineRows([w(72, null), w(null, 18)])), [[72, 18]]);
});
test('the same bottle price is one wine and keeps the glass price', () => {
  assert.deepEqual(prices(mergeSameWineRows([w(72, null), w('72', 18)])), [[72, 18]]);
});
test('a glass row between two bottles goes by region, otherwise stays separate', () => {
  assert.deepEqual(prices(mergeSameWineRows([w(0, 18, 'Oakville'), w(90, null, 'Coombsville'), w(60, null, 'Oakville')])), [[90, null], [60, 18]]);
  assert.equal(mergeSameWineRows([w(0, 18, ''), w(90, null, 'Coombsville'), w(60, null, 'Oakville')]).length, 3);
});
test('different vintages stay separate and inputs are not changed', () => {
  const rows = [w(72, null), w(0, 18), w(72, null, 'Napa Valley', { year: '2020' })];
  const before = JSON.stringify(rows);
  assert.equal(mergeSameWineRows(rows).length, 2);
  assert.equal(JSON.stringify(rows), before);
});
