// Scoring for scripts/compareParserModels.js. No API calls in here.
const { normalizeIdentityText, wineIdentityKey } = require('../utils/wineIdentity');

const money = value => parseFloat(value) || 0;
const samePrices = (a, b) =>
  money(a.price) === money(b.price) && money(a.glassPrice) === money(b.glassPrice);

// Pair up rows from two lists: exact identity first, then near matches (small
// spelling differences). Each row is used once; equal prices win ties.
function matchWines(listA, listB, { producerNearMatch, varietalNearMatch, isNonVintage }) {
  const freeB = new Set(listB);
  const pairs = new Map();
  const near = (a, b) => {
    const yearA = normalizeIdentityText(a.year);
    const yearB = normalizeIdentityText(b.year);
    const yearsFit = yearA === yearB || isNonVintage(a.year) || isNonVintage(b.year);
    return yearsFit && producerNearMatch(a.producer, b.producer) && varietalNearMatch(a.varietal, b.varietal);
  };
  const passes = [
    (a, b) => wineIdentityKey(a) === wineIdentityKey(b),
    (a, b) => near(a, b) && samePrices(a, b),
    near,
  ];
  for (const fits of passes) {
    for (const a of listA) {
      if (pairs.has(a)) continue;
      const options = [...freeB].filter(b => fits(a, b));
      const b = options.find(o => samePrices(a, o)) || options[0];
      if (b) { pairs.set(a, b); freeB.delete(b); }
    }
  }
  return {
    pairs: [...pairs],
    onlyA: listA.filter(a => !pairs.has(a)),
    onlyB: [...freeB],
  };
}

// Compare a model's rows with a hand-checked answer key.
function scoreAgainstKey(wines, key, matchers) {
  const { pairs, onlyA, onlyB } = matchWines(key, wines, matchers);
  return {
    correct: pairs.filter(([k, w]) => samePrices(k, w)).length,
    wrongPrice: pairs.filter(([k, w]) => !samePrices(k, w)).map(([k, w]) => ({ key: k, wine: w })),
    missed: onlyA,
    extra: onlyB,
  };
}

// Is this row's producer and price printed in the page's text? Only a signal
// for what to check by eye: a producer spelled out in full by the model, or a
// price split up by the PDF, can be flagged although the row is right.
function pageEvidence(wine, pageText) {
  const plain = String(pageText).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const squashed = plain.replace(/[^a-z0-9]/g, '');
  const words = String(wine.producer || wine.varietal || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .split(/[^a-z0-9]+/).filter(word => word.length >= 3);
  const found = words.filter(word => squashed.includes(word)).length;
  const numbers = new Set((plain.replace(/(\d),(?=\d{3}\b)/g, '$1').match(/\d+(?:\.\d+)?/g) || []).map(Number));
  const prices = [money(wine.price), money(wine.glassPrice)].filter(price => price > 0);
  return {
    nameOnPage: words.length === 0 || found >= words.length / 2,
    pricesOnPage: prices.every(price => numbers.has(price)),
  };
}

// Small CSV reader (quoted fields, "" escapes) for answer keys.
function parseCsv(text) {
  const rows = [[]];
  let field = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { rows.at(-1).push(field); field = ''; }
    else if (ch === '\n') { rows.at(-1).push(field); field = ''; rows.push([]); }
    else if (ch !== '\r') field += ch;
  }
  rows.at(-1).push(field);
  const [header, ...body] = rows.filter(row => row.some(cell => cell.trim()));
  if (!header) return [];
  const names = header.map(name => name.trim());
  for (const needed of ['producer', 'varietal', 'price']) {
    if (!names.includes(needed)) throw new Error(`answer key needs a "${needed}" column`);
  }
  return body.map(row => Object.fromEntries(names.map((name, i) => [name, (row[i] || '').trim().replace(/^\$/, '')])));
}

module.exports = { matchWines, scoreAgainstKey, pageEvidence, parseCsv, samePrices };
