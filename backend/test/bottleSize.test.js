const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { bottleSize } = require('../utils/wineIdentity');
const size = (varietal, producer = 'P') => bottleSize({ producer, varietal });

test('bottle sizes read the same however they are written', () => {
  ['Cabernet Sauvignon 1.5L', 'Brut (1.5 L)', 'Insignia Magnum', 'Merlot 1.5 Liter', 'Merlot 1500ml'].forEach(v => assert.equal(size(v), '1.5L', v));
  assert.equal(size('Cabernet Sauvignon (1 Liter)'), '1L');
  assert.equal(size('Chardonnay Half Bottle'), '375ml');
  assert.equal(size('Merlot 375 ml'), '375ml');
  assert.equal(size('Red Blend Large Format'), 'Large Format');
  assert.equal(size('Double Magnum'), '3L');
  assert.equal(size('Cabernet Sauvignon 3L and 6L'), 'Large Format');
});
test('names and standard bottles are not sizes', () => {
  ['Cabernet Sauvignon', 'Merlot 750ml', 'Lot C-91', "Paris '76", 'No. 4', '100 Year Tawny', 'Bin 128', '7 Lagers', 'Clone 337 Lytton'].forEach(v => assert.equal(size(v), '', v));
});
test('the site copy of the size reader is identical', () => {
  const block = (f) => { const s = fs.readFileSync(path.join(__dirname, f), 'utf8'); return s.slice(s.indexOf('const SIZE_WORDS'), s.indexOf("word[1] : '';")).replace('export ', ''); };
  assert.equal(block('../utils/wineIdentity.js'), block('../../frontend/src/utils/wineIdentity.js'));
});
