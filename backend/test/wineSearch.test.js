const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { facetsOf, regionNode } = require('../utils/wineFacets');
const { readQuery, hasFilters, matches, facetOptions, didYouMean } = require('../utils/wineSearch');

const w = (producer, varietal, region, x = {}) => ({ producer, varietal, region, year: '2020', type: 'red', price: 80, ...x });
const grapes = (varietal, region = '', type = 'red') => facetsOf(w('P', varietal, region, { type })).grape;
const places = (region) => facetsOf(w('P', 'Syrah', region)).region.map(id => regionNode(id).label);

test('grapes: spellings share one filter, blends list each grape', () => {
  assert.deepEqual(grapes('Shiraz'), grapes('Syrah "La Chavaroche"'));
  assert.deepEqual(grapes('Estate (Grenache/Syrah/Mourvèdre)'), ['Grenache / Garnacha', 'Syrah / Shiraz', 'Mourvèdre / Monastrell']);
  assert.deepEqual(grapes('Cabernet Franc'), ['Cabernet Franc']);
  assert.deepEqual(grapes("Montepulciano d'Abruzzo"), ['Montepulciano']);
});
test('grapes: a place implies the grape only when none is named', () => {
  assert.deepEqual(grapes('Barolo', 'Piedmont, Italy'), ['Nebbiolo']);
  assert.deepEqual(grapes('Vino Nobile di Montepulciano', 'Tuscany'), ['Sangiovese']);
  assert.deepEqual(grapes('Les Clos', 'Chablis, Burgundy', 'white'), ['Chardonnay']);
  assert.deepEqual(grapes('Aligoté', 'Burgundy', 'white'), ['Aligoté']);
  assert.deepEqual(grapes('Rosé', 'Provence', 'rosé'), []);
});
test('regions roll up to area and country however the menu words them', () => {
  assert.deepEqual(places('Oakville, California'), ['United States', 'California', 'Napa Valley', 'Oakville']);
  assert.deepEqual(places('Sta. Rita Hills'), places('Santa Rita Hills, California, USA'));
  assert.deepEqual(places('Chablis Premier Cru, France'), ['France', 'Burgundy', 'Chablis']);
  assert.deepEqual(places('Lytton Springs, Dry Creek Valley'), ['United States', 'California', 'Sonoma County', 'Dry Creek Valley', 'Lytton Springs']);
  assert.deepEqual(places(''), []);
});

const wines = [
  w('Ridge', 'Zinfandel', 'Sonoma County, California', { glassPrice: 20 }),
  w('Ridge Vineyards', 'Cabernet Sauvignon', 'Santa Cruz Mountains, California', { year: '2021' }),
  w('Gaja', 'Barolo Sperss', 'Piedmont, Italy', { year: '2016' }),
  w('Bérêche', 'Brut', 'Champagne, France', { year: '', type: 'sparkling' }),
];
const found = (query) => { const q = readQuery(query); return wines.filter(x => matches(x, q)).map(x => x.producer); };

test('filters combine with each other, the text and by the glass', () => {
  assert.deepEqual(found({ producer: 'ridge' }), ['Ridge', 'Ridge Vineyards']);
  assert.deepEqual(found({ producer: 'ridge', year: '2021' }), ['Ridge Vineyards']);
  assert.deepEqual(found({ year: ['2016', 'NV'] }), ['Gaja', 'Bérêche']);
  assert.deepEqual(found({ region: 'united states>california', btgOnly: 'true' }), ['Ridge']);
  assert.deepEqual(found({ keyword: 'bereche', grape: 'Champagne Blend' }), ['Bérêche']);
  assert.deepEqual(found({ keyword: 'gaja', region: 'france' }), []);
  assert.equal(hasFilters(readQuery({ keyword: 'x' })), false);
  assert.equal(hasFilters(readQuery({ grape: { a: 1 } })), false);
});
test('options count what a tap would show and ignore their own filter', () => {
  const opts = (query, field, text) => facetOptions(wines, readQuery(query), field, { text }).options.map(o => `${o.label} ${o.count}`);
  assert.deepEqual(opts({}, 'producer', 'rid'), ['Ridge Vineyards 2']);
  assert.deepEqual(opts({ producer: 'ridge', year: '2020' }, 'year'), ['2021 1', '2020 1']);
  assert.deepEqual(opts({}, 'year'), ['2021 1', '2020 1', '2016 1', 'NV or not listed 1']);
  assert.deepEqual(opts({}, 'region'), ['United States 2', 'France 1', 'Italy 1']);
  assert.ok(opts({ region: 'united states' }, 'region').includes('California 2'));
  assert.deepEqual(opts({}, 'region', 'santa cruz'), ['Santa Cruz Mountains 1']);
});
test('the grape list matches the one the wine cards use', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../frontend/src/utils/wineLabels.js'), 'utf8');
  const block = source.slice(source.indexOf('const GRAPES = ['), source.indexOf('].sort('));
  require('../data/grapeNames.json').forEach(n => assert.ok(block.includes(n.replace(/'/g, "\\'")) || block.includes(`"${n}"`), n));
});

test('spelling: offers the nearest word that finds wines, written as menus do', () => {
  const mean = (keyword, more) => didYouMean(wines, readQuery({ keyword, ...more }));
  assert.equal(mean('zinfandle'), 'Zinfandel');
  assert.equal(mean('berreche'), 'Bérêche');
  assert.equal(mean('gaja borolo'), 'Gaja Barolo');
  assert.equal(mean('ridge zinfandal'), 'Ridge Zinfandel');
  assert.equal(mean('xylophone'), null);
  assert.equal(mean('barolo ridge'), null); // both spelled right, just no such wine
  assert.equal(mean('gaja zinfandle'), null); // the fix would find nothing either
  assert.equal(mean('borolo', { btgOnly: 'true' }), null);
});
