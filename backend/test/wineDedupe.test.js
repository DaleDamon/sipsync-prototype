const test = require('node:test');
const assert = require('node:assert');
const { mergeSameWineRows, sameWordsMoved } = require('../utils/wineDedupe');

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
test('same bottle price: different places stay separate, wording differences merge', () => {
  const n = (a, b) => mergeSameWineRows([w(68, null, a), w(68, null, b)]).length;
  assert.equal(n('Oakville, Napa Valley', 'Coombsville, Napa Valley'), 2);
  assert.equal(n('Napa Valley', 'Oakville, Napa Valley'), 2);
  assert.equal(n('Sonoma Coast', 'Sonoma County'), 2);
  assert.equal(n('Russian River, California', 'Russian River Valley, Sonoma County, California'), 1);
  assert.equal(n('Sta. Rita Hills', 'Santa Rita Hills, California'), 1);
  assert.equal(n('Rhône Valley', 'Rhone'), 1);
  assert.equal(n('', 'Napa Valley'), 1);
});
test('a glass/bottle pair at one bottle price combines when only the detail differs', () => {
  assert.deepEqual(prices(mergeSameWineRows([w(72, 18, 'Napa Valley'), w(72, null, 'Oakville, Napa Valley')])), [[72, 18]]);
  assert.equal(mergeSameWineRows([w(72, 18, 'Coombsville'), w(72, null, 'Oakville')]).length, 2);
});
test('different glass-only wines are not dropped', () => {
  assert.equal(mergeSameWineRows([w(0, 18, 'Oakville'), w(0, 18, 'Coombsville')]).length, 2);
  assert.equal(mergeSameWineRows([w(0, 18), w(0, 24)]).length, 2);
  assert.equal(mergeSameWineRows([w(0, 18), w(0, 18)]).length, 1);
  assert.deepEqual(prices(mergeSameWineRows([w(0, 18), w(0, 24), w(72, null)])), [[0, 24], [72, 18]]);
});

test('one name split differently between the glass and bottle pages', () => {
  const w = (producer, varietal, region = 'Sonoma Coast') => ({ producer, varietal, region });
  const glass = w('Decoy', 'Limited (Pinot Noir)');
  assert.ok(sameWordsMoved(glass, w('Decoy Limited', 'Pinot Noir')));
  assert.ok(sameWordsMoved(glass, w('Duckhorn', 'Decoy Limited (Pinot Noir)')));
  assert.ok(!sameWordsMoved(w('Decoy', 'Pinot Noir'), w('Decoy Limited', 'Pinot Noir')));
  assert.ok(!sameWordsMoved(glass, w('Decoy Limited', 'Pinot Noir', 'Napa Valley')));
  assert.ok(!sameWordsMoved(w('', 'Pinot Noir'), w('Decoy', 'Pinot Noir')));
});
