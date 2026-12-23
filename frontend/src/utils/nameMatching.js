import { samePlace, couldBeSamePlace, normalizeIdentityText, bottleSize } from './wineIdentity';

// The same wine can be worded differently from one upload to the next
// ("Estate (Chardonnay)" vs "Chardonnay"). Dale's rules, 2026-12-22:
//   - producer, vintage, bottle price and region agree, and only one saved
//     wine fits -> the same wine, and the saved name is kept
//   - region blank or less specific on one side, grapes that disagree, names
//     that each say something the other doesn't, or more than one fit -> ask
//   - region clearly different, or two different bottle sizes -> never matched

const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const SPELLINGS = [
  [/\bbdb\b/g, 'blanc de blancs'], [/\bbdn\b/g, 'blanc de noirs'], [/\bmtn\b/g, 'mountain'], [/\bmt\b/g, 'mount'],
];
const words = (s) => SPELLINGS.reduce((t, [from, to]) => t.replace(from, to), fold(s)).split(/[^a-z0-9]+/).filter(Boolean);
// Sizes are compared on their own, so "1L" and "(1 Liter)" are not a name.
const withoutSize = (s) => fold(s).replace(/\b\d+(\.\d+)?\s?-?(ml|cl|l|lt|liters?|litres?)\b|\b(double )?magnum\b|\bjeroboam\b|\bmethuselah\b|\b(half|demi)[ -]bottle\b|\blarge format\b/g, ' ');
const money = (v) => (parseFloat(v) > 0 ? parseFloat(v) : 0);

const GRAPES = [
  ['cabernet sauvignon'], ['cabernet franc'], ['sauvignon blanc', 'fume blanc'], ['pinot noir'],
  ['pinot grigio', 'pinot gris'], ['pinot blanc', 'pinot bianco'], ['pinot meunier', 'meunier'], ['chardonnay'], ['chenin blanc'],
  ['riesling'], ['syrah', 'shiraz'], ['petite sirah'], ['grenache blanc', 'garnacha blanca'],
  ['grenache', 'garnacha', 'cannonau'], ['mourvedre', 'monastrell'], ['merlot'], ['malbec'],
  ['zinfandel', 'primitivo'], ['tempranillo'], ['sangiovese'], ['nebbiolo'], ['barbera'],
  ['viognier'], ['albarino', 'alvarinho'], ['gewurztraminer'], ['gruner veltliner'], ['semillon'],
  ['roussanne'], ['marsanne'], ['vermentino', 'rolle'], ['gamay'], ['carignan'], ['petit verdot'],
  ['carmenere'], ['cinsault', 'cinsaut'], ['muscat', 'moscato'], ['counoise'], ['sauvignon gris'],
];
// Words that describe a wine without naming it. "Red Blend" is here rather
// than among the grapes: it does not disagree with the grapes in the blend.
const FILLER = new Set(['the', 'and', 'winery', 'wines', 'wine', 'vineyard', 'vineyards', 'vyd', 'vyds', 'cellars', 'cellar', 'blend', 'red', 'white',
  'cabernet', 'proprietary', 'dominant', 'bordeaux', 'rhone', 'style', 'sparkling']);

function grapesOf(varietal) {
  let text = ` ${words(varietal).join(' ')} `;
  const found = new Set();
  GRAPES.forEach(([main, ...others]) => [main, ...others].forEach(name => {
    if (!text.includes(` ${name} `)) return;
    found.add(main);
    text = text.replace(` ${name} `, ' ');
  }));
  return { found, rest: words(text) };
}

const nearWord = (a, b) => {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1);
};
const missingFrom = (list, other) => list.filter(w => !other.some(o => nearWord(w, o)));

const producerWords = (wine) => words(wine.producer).filter(w => !['the', 'and', 'winery', 'wines', 'vineyard', 'vineyards', 'cellars'].includes(w));

// 'same' | 'part' (one is inside the other) | null
function compareProducers(a, b) {
  const pa = producerWords(a);
  const pb = producerWords(b);
  if (!pa.length || !pb.length) return null;
  const [short, long] = pa.length <= pb.length ? [pa, pb] : [pb, pa];
  if (short.every((w, i) => nearWord(w, long[i]))) return 'same'; // extra words after it are part of the wine's name
  if (missingFrom(short, long).length === 0) return 'part';
  return null;
}

const vintage = (wine) => {
  const y = normalizeIdentityText(wine.year);
  return y === 'nv' ? '' : y;
};

const pricesAgree = (a, b) => {
  const [pa, pb] = [money(a.price), money(b.price)];
  return pa || pb ? pa === pb : money(a.glassPrice) > 0 && money(a.glassPrice) === money(b.glassPrice);
};

// Menus often don't say a wine is orange, so a new reading as white or rosé
// is no reason to change one already saved as orange.
const keepsOrange = (saved, incoming) => fold(saved.type) === 'orange' && ['white', 'rose'].includes(fold(incoming.type));
export const withSavedOrange = (saved, incoming) => (keepsOrange(saved, incoming) ? { ...incoming, type: saved.type } : incoming);

// null when the two can't be the same wine; otherwise the reasons a person
// should decide (empty means everything agrees).
export function nameMatchDoubts(saved, incoming) {
  if (vintage(saved) !== vintage(incoming) || !pricesAgree(saved, incoming)) return null;
  const [sizeA, sizeB] = [bottleSize(saved), bottleSize(incoming)];
  if (sizeA && sizeB && sizeA !== sizeB) return null;
  const producer = compareProducers(saved, incoming);
  if (!producer || !couldBeSamePlace(saved.region, incoming.region)) return null;

  const doubts = [];
  if (producer === 'part') doubts.push('producer worded differently');
  if (!words(saved.region).length || !words(incoming.region).length) doubts.push('region missing');
  else if (!samePlace(saved.region, incoming.region)) doubts.push('region less specific');

  const ga = grapesOf(withoutSize(saved.varietal));
  const gb = grapesOf(withoutSize(incoming.varietal));
  const bothKnown = ga.found.size > 0 && gb.found.size > 0;
  if (bothKnown && ![...ga.found].some(g => gb.found.has(g))) doubts.push('different grape');
  else if (saved.type && incoming.type && fold(saved.type) !== fold(incoming.type) && !keepsOrange(saved, incoming)) doubts.push('different type');

  const known = [...words(saved.region), ...words(incoming.region)];
  const ownWords = (wine, g) => [...producerWords(wine), ...g.rest].filter(w => !FILLER.has(w));
  const wa = ownWords(saved, ga);
  const wb = ownWords(incoming, gb);
  const extraA = missingFrom(wa, [...wb, ...known]);
  const extraB = missingFrom(wb, [...wa, ...known]);
  if (extraA.length && extraB.length) doubts.push('different name');
  return doubts;
}

// Every plausible pairing among wines that nothing else matched.
export function findNameMatches(savedWines, incomingWines) {
  const options = new Map();
  const fits = new Map();
  incomingWines.forEach(wine => {
    savedWines.forEach(saved => {
      const doubts = nameMatchDoubts(saved, wine);
      if (!doubts) return;
      if (!options.has(wine)) options.set(wine, []);
      options.get(wine).push({ existing: saved, doubts });
      fits.set(saved, (fits.get(saved) || 0) + 1);
    });
  });
  const sure = new Map();
  const possible = [];
  options.forEach((list, wine) => {
    const [only] = list;
    if (list.length === 1 && only.doubts.length === 0 && fits.get(only.existing) === 1) sure.set(wine, only.existing);
    else possible.push({ wine, options: list });
  });
  return { sure, possible };
}

// The saved name stays, but a bottle size it was missing is added.
const withSize = (saved, incoming) => {
  const size = bottleSize(saved) ? '' : bottleSize(incoming);
  return size ? `${saved.varietal} ${size}` : saved.varietal;
};

export const keepSavedName = (saved, incoming) => ({
  ...withSavedOrange(saved, incoming),
  year: vintage(saved) === vintage(incoming) ? saved.year : incoming.year, // blank and NV are the same
  producer: saved.producer,
  varietal: withSize(saved, incoming),
  region: saved.region || incoming.region,
});
