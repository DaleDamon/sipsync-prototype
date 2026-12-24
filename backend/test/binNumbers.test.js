const test = require('node:test');
const assert = require('node:assert');
const { mergeSameWineRows, mergeSameBinRows, cleanBin } = require('../utils/wineDedupe');

const row = (bin, year, producer, varietal, region, price, extra = {}) =>
  ({ bin, year, producer, varietal, region, price, glassPrice: null, type: 'orange', ...extra });
const dedupe = rows => mergeSameWineRows(mergeSameBinRows(rows));

// The Purple Pig, April 2026: orange wines on page 6, again by region.
const PIG = [
  row('226', '2012', 'Gravner', 'Ribolla Gialla (Orange)', 'Friuli-Venezia Giulia, Italy', 120),
  row('5176', '2015', 'Gravner', 'Ribolla Gialla (Orange)', 'Friuli-Venezia Giulia, Italy', 120),
  row('5081', '2020', 'Primosic', 'Pinot Grigio (Orange)', 'Friuli-Venezia Giulia, Italy', 70, { type: 'white' }),
  row('5030', '2020', 'American Wine Project', 'Brianna (Orange)', 'Mineral Point, Wisconsin, USA', 55),
  row('5055', '2020', 'American Wine Project', 'La Crescent (Orange)', 'Minnesota/Wisconsin, USA', 55),
  row('5081', '2020', 'Primosic', "Pinot Grigio+ (Orange 'S70')", 'Venezia Giulia, Italy', 70),
  row('226', '2012', 'Gravner', 'Ribolla Gialla (Orange) IGT', 'Friuli, Italy', 120),
  row('5176', '2015', 'Gravner', 'Ribolla Gialla (Orange) IGT', 'Friuli, Italy', 120),
  row('5055', '2020', 'American Wine Project', "La Crescent+ (Orange 'Song of Myself')", 'Minnesota & Wisconsin, USA', 55),
  row('5030', '2020', 'American Wine Project', "Brianna (Orange 'Summer Land')", 'Mineral Point, Wisconsin, USA', 55),
];

test('a wine printed in two sections under one bin is one wine, with the fuller name', () => {
  const out = dedupe(PIG);
  assert.deepEqual(out.map(w => [w.bin, w.year, w.varietal]), [
    ['226', '2012', 'Ribolla Gialla (Orange) IGT'],
    ['5176', '2015', 'Ribolla Gialla (Orange) IGT'],
    ['5081', '2020', "Pinot Grigio+ (Orange 'S70')"],
    ['5030', '2020', "Brianna (Orange 'Summer Land')"],
    ['5055', '2020', "La Crescent+ (Orange 'Song of Myself')"],
  ]);
});
test('an orange reading is kept when the other section reads white', () => {
  const [w] = dedupe([PIG[2], { ...PIG[5], type: 'white' }, ].map((x, i) => ({ ...x, type: i ? 'white' : 'orange' })));
  assert.equal(w.type, 'orange');
});
test('different bins stay separate even when a vintage is misread', () => {
  assert.equal(dedupe([PIG[0], { ...PIG[1], year: '2012' }]).length, 2);
});
test('the same bin with a different vintage or price is left alone, never guessed', () => {
  assert.equal(dedupe([PIG[0], { ...PIG[6], year: '2015' }]).length, 2);
  assert.equal(dedupe([PIG[0], { ...PIG[6], price: 130 }]).length, 2);
});
test('numbering that restarts in each section does not combine different wines', () => {
  const a = row('5', '2021', 'Favia', 'Cabernet Sauvignon', 'Napa Valley', 90);
  assert.equal(dedupe([a, { ...a, producer: 'Duckhorn' }]).length, 2);
  assert.equal(dedupe([{ ...a, producer: 'Domaine Arlaud' }, { ...a, producer: 'Domaine Faiveley' }]).length, 2);
  assert.equal(dedupe([a, { ...a, varietal: 'Merlot' }]).length, 2);
  assert.equal(dedupe([a, { ...a, varietal: 'Cabernet Sauvignon 1.5L' }]).length, 2);
});
test('glass and bottle listings still combine when their numbers differ', () => {
  const bottle = row('501', '2021', 'Favia', 'Cabernet Sauvignon', 'Napa Valley', 72);
  for (const glass of [{ ...bottle, bin: '12', price: 0, glassPrice: 18 }, { ...bottle, bin: '12', glassPrice: 18 }]) {
    const out = dedupe([glass, bottle]);
    assert.deepEqual(out.map(w => [w.price, w.glassPrice]), [[72, 18]]);
  }
});
test('menus without bins behave as before', () => {
  const a = row('', '2021', 'Favia', 'Cabernet Sauvignon', 'Napa Valley', 72);
  assert.equal(dedupe([a, { ...a }]).length, 1);
  assert.equal(dedupe([a, { ...a, varietal: 'Cabernet Sauvignon Reserve' }]).length, 2);
});
test('only a real bin number counts', () => {
  assert.equal(cleanBin('#0226'), '226');
  assert.equal(cleanBin('Bin 41A'), '41a');
  assert.equal(cleanBin(5081, '2020'), '5081');
  for (const v of [null, undefined, '', 'NV', 'Orange']) assert.equal(cleanBin(v), '');
  assert.equal(cleanBin('2020', '2020'), '');
});
