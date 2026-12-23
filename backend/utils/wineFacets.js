// What a wine can be filtered by in search: grapes, region, year, producer.
// Worked out from the saved text on the fly; nothing is written back.
const GRAPE_NAMES = require('../data/grapeNames.json');
const REGION_TREE = require('../data/wineRegions');

// Same length as the input for accented Latin letters, lower case, plain quotes.
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘`]/g, "'").toLowerCase();
const plain = (s) => fold(s).replace(/[^a-z0-9]+/g, ' ').trim();
const titleCase = (s) => String(s).toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

// --- Grapes ----------------------------------------------------------------
// Filter label: every name that means the same thing on a menu.
const GRAPE_ALIASES = {
  'Cabernet Sauvignon': ['cabernet', 'cabernet blend'],
  'Pinot Noir': ['pinot nero', 'blauburgunder', 'spatburgunder'],
  'Pinot Meunier': ['meunier'],
  'Pinot Grigio / Pinot Gris': ['pinot grigio', 'pinot gris'],
  'Pinot Blanc': ['pinot bianco'],
  'Syrah / Shiraz': ['syrah', 'shiraz'],
  'Petite Sirah': ['petite syrah', 'durif'],
  'Grenache / Garnacha': ['grenache noir', 'grenache', 'garnacha tinta', 'garnacha', 'garnatxa', 'cannonau'],
  'Grenache Blanc': ['garnacha blanca'],
  'Mourvèdre / Monastrell': ['mourvedre', 'monastrell', 'mataro'],
  Carignan: ['carignane', 'carignano', 'carinena', 'mazuelo'],
  Cinsault: ['cinsaut'],
  Carménère: ['carmenere'],
  Malbec: ['cot'],
  'Zinfandel / Primitivo': ['zinfandel', 'primitivo', 'tribidrag', 'crljenak kastelanski', 'crljenak'],
  Tempranillo: ['tinta de toro', 'tinto fino', 'tinta roriz', 'tinto del pais'],
  Sangiovese: ['sangiovese grosso'],
  Nebbiolo: ['spanna'],
  Mencía: ['mencia', 'jaen'],
  Trousseau: ['bastardo'],
  Poulsard: ['ploussard'],
  Blaufränkisch: ['blaufrankisch', 'lemberger'],
  Refosco: ['refosk', 'teran'],
  Schiava: ['trollinger'],
  País: ['pais', 'mission', 'criolla chica', 'listan prieto'],
  'St. Laurent': ['saint laurent'],
  'Sauvignon Blanc': ['sauvignon'],
  Sémillon: ['semillon'],
  Gewürztraminer: ['gewurztraminer', 'traminer'],
  'Grüner Veltliner': ['gruner veltliner'],
  'Chenin Blanc': ['chenin'],
  'Vermentino / Rolle': ['vermentino', 'rolle', 'vermentinu', 'pigato'],
  'Melon de Bourgogne (Muscadet)': ['muscadet', 'melon de bourgogne'],
  Picpoul: ['piquepoul'],
  Friulano: ['tocai friulano'],
  'Ribolla Gialla': ['ribolla'],
  Trebbiano: ['procanico'],
  Verdicchio: ['turbiana'],
  Muscat: ['moscato', 'moscatel', 'zibibbo', 'muscat of alexandria'],
  Malvasia: ['malvazija istarska', 'malvazija', 'malmsey'],
  Albariño: ['albarino', 'alvarinho'],
  'Viura / Macabeo': ['viura', 'macabeo', 'macabeu'],
  'Xarel-lo': ['xarello', 'xarel·lo', 'pansa blanca'],
  Boal: ['bual'],
  Moschofilero: ['moscophilero', 'moscofilero'],
  Malagousia: ['malagouzia'],
  Savatiano: ['savvatiano'],
  Torrontés: ['torrontes'],
  Sylvaner: ['silvaner'],
  'Müller-Thurgau': ['muller-thurgau'],
  Inzolia: ['ansonica'],
  Aligoté: ['aligote'],
  'Touriga Nacional': ['touriga-nacional'],
  'Red Blend': ['proprietary red blend', 'proprietary red', 'super tuscan blend', 'field blend'],
  'White Blend': ['proprietary white blend', 'proprietary white'],
  'Rosé Blend': ['rose blend'],
  'Bordeaux Blend': ['meritage'],
  'Rhône Blend': ['rhone blend', 'gsm blend', 'gsm'],
  'Champagne Blend': ['sparkling blend'],
};
const grapeLabels = new Map();
Object.entries(GRAPE_ALIASES).forEach(([label, names]) => [label, ...names].forEach(n => grapeLabels.set(fold(n), label)));
GRAPE_NAMES.forEach(n => { if (!grapeLabels.has(fold(n))) grapeLabels.set(fold(n), titleCase(n).replace(/\bD'(\p{L})/gu, (m, c) => `d'${c.toUpperCase()}`).replace(/\b(De|Di|Du)\b/g, m => m.toLowerCase())); });

const GRAPE_PATTERN = new RegExp(
  // A grape name right after "di" or "d'" is a place: Vino Nobile di Montepulciano.
  `(?<![\\p{L}'])(?<!\\b(?:di|del|della|dei|de|du|des) )(?<!\\bd')(${[...grapeLabels.keys()]
    .filter(n => /^[a-z]/.test(n) && !n.includes(' / '))
    .sort((a, b) => b.length - a.length)
    .map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}])`, 'gu');

// Wines named for a place whose rules fix the grape. Only used when the menu
// names no grape. [words in the name or region, wine type or null, grape]
const PLACE_GRAPES = [
  [/\b(barolo|barbaresco|gattinara|ghemme|valtellina|langhe rosso)\b/, 'red', 'Nebbiolo'],
  [/\b(chianti|brunello|montalcino|vino nobile|morellino|carmignano)\b/, 'red', 'Sangiovese'],
  [/\b(amarone|valpolicella|ripasso|recioto|bardolino)\b/, 'red', 'Corvina'],
  [/\bsoave\b/, 'white', 'Garganega'], [/\bgavi\b/, 'white', 'Cortese'],
  [/\bprosecco\b/, null, 'Glera'], [/\blugana\b/, 'white', 'Verdicchio'],
  [/\betna\b/, 'red', 'Nerello Mascalese'], [/\betna\b/, 'white', 'Carricante'],
  [/\btaurasi\b/, 'red', 'Aglianico'],
  [/\b(beaujolais|morgon|fleurie|moulin a vent|brouilly|chiroubles|julienas|chenas|regnie|saint amour)\b/, 'red', 'Gamay'],
  [/\b(burgundy|bourgogne|chablis|macon|maconnais|pouilly fuisse|saint veran|meursault)\b/, 'white', 'Chardonnay'],
  [/\b(burgundy|bourgogne)\b/, 'red', 'Pinot Noir'],
  [/\b(sancerre|pouilly fume|menetou salon|quincy)\b/, 'white', 'Sauvignon Blanc'], [/\bsancerre\b/, 'red', 'Pinot Noir'],
  [/\b(vouvray|savennieres|montlouis)\b/, 'white', 'Chenin Blanc'],
  [/\b(chinon|bourgueil|saumur champigny)\b/, 'red', 'Cabernet Franc'],
  [/\b(hermitage|cote rotie|cornas|saint joseph|st joseph)\b/, 'red', 'Syrah / Shiraz'],
  [/\bcondrieu\b/, 'white', 'Viognier'],
  [/\b(chateauneuf|gigondas|vacqueyras|cotes du rhone|rasteau|cairanne)\b/, 'red', 'Rhône Blend'],
  [/\bbandol\b/, 'red', 'Mourvèdre / Monastrell'], [/\bcahors\b/, 'red', 'Malbec'], [/\bmadiran\b/, 'red', 'Tannat'],
  [/\bbordeaux\b/, 'red', 'Bordeaux Blend'], [/\bsauternes\b/, null, 'Sémillon'],
  [/\bblanc de blancs\b.*\bchampagne\b/, null, 'Chardonnay'], [/\bchampagne\b/, 'sparkling', 'Champagne Blend'],
  [/\b(rioja|ribera del duero|toro)\b/, 'red', 'Tempranillo'], [/\brias baixas\b/, 'white', 'Albariño'],
  [/\brueda\b/, 'white', 'Verdejo'], [/\bbierzo\b/, 'red', 'Mencía'], [/\b(jerez|sherry|manzanilla)\b/, null, 'Palomino'],
];

const memo = (fn) => { const seen = new Map(); return (key) => { if (!seen.has(key)) { if (seen.size > 60000) seen.clear(); seen.set(key, fn(key)); } return seen.get(key); }; };
const namedGrapes = memo((varietal) => {
  const found = new Set();
  for (const m of fold(varietal).matchAll(GRAPE_PATTERN)) found.add(grapeLabels.get(m[1]));
  return [...found];
});
const impliedGrapes = memo((key) => {
  const [text, type] = key.split('\n');
  const rule = PLACE_GRAPES.find(([words, only]) => (!only || only === type || (only === 'white' && type === 'orange')) && words.test(text));
  return rule ? [rule[2]] : [];
});
function grapesOf(wine) {
  const named = namedGrapes(String(wine.varietal || ''));
  return named.length ? named : impliedGrapes(`${plain(wine.varietal)} ${plain(wine.region)}\n${fold(wine.type)}`);
}

// --- Regions ---------------------------------------------------------------
const SHORT = { sta: 'santa', ste: 'sainte', st: 'saint', mt: 'mount', mtn: 'mountain' };
const placeName = (s) => plain(String(s).replace(/\b(\p{Lu})\.(?=\p{Lu}\.)/gu, '$1')).split(' ')
  .filter(t => !/^(ava|aoc|aop|doc|docg|doca|igt|igp|dop)$/.test(t)).map(t => SHORT[t] || t).join(' ');
const nodes = new Map(); // id -> { id, label, parent, depth }
const places = new Map(); // name -> id
(function readTree() {
  const stack = [];
  REGION_TREE.split('\n').filter(l => l.trim()).forEach(line => {
    const depth = (line.length - line.trimStart().length) / 2;
    const [label, others = ''] = line.trim().split(' = ');
    const parent = depth ? stack[depth - 1] : null;
    const id = [parent, placeName(label)].filter(Boolean).join('>');
    nodes.set(id, { id, label, parent, depth });
    stack[depth] = id;
    [label, ...others.split(',')].map(placeName).filter(Boolean).forEach(n => { if (!places.has(n)) places.set(n, id); });
  });
})();
// "Chablis Premier Cru" is in Chablis; "Douro Valley" is Douro.
const findPlace = (text) => {
  const name = placeName(text);
  if (places.has(name)) return places.get(name);
  const short = name.replace(/\b(1er|premier|grand) cru\b.*$/, '').replace(/^igp /, '').trim();
  const variants = [short, short.replace(/ (valley|county|region|district|river valley)$/, ''), `${short} valley`, `${short} county`];
  return places.get(variants.find(v => v && places.has(v)));
};
const chainOf = (id) => { const out = []; for (let n = nodes.get(id); n; n = nodes.get(n.parent)) out.unshift(n.id); return out; };
const longestFirst = [...places.keys()].filter(n => n.length > 3).sort((a, b) => b.length - a.length);

const regionIdsOf = memo((region) => {
  const parts = String(region || '').split(/[,;|/()·]|\s[-–—]\s/).map(p => p.trim()).filter(p => placeName(p));
  const ids = new Set();
  const unknown = [];
  let anchor = null;
  parts.forEach(p => {
    const id = findPlace(p);
    if (!id) { unknown.push(p); return; }
    chainOf(id).forEach(x => ids.add(x));
    if (!anchor || nodes.get(id).depth > nodes.get(anchor).depth) anchor = id;
  });
  if (!anchor) {
    // "Napa Valley California" with no comma, or "Rutherford Bench".
    const text = ` ${placeName(region)} `;
    const hits = longestFirst.filter(n => text.includes(` ${n} `));
    if (hits.length === 0) return [];
    hits.forEach(n => chainOf(places.get(n)).forEach(x => ids.add(x)));
    return [...ids];
  }
  // An area the tree doesn't list goes under the closest place it does.
  unknown.forEach(p => {
    const id = `${anchor}>${placeName(p)}`;
    if (!nodes.has(id)) nodes.set(id, { id, label: p, parent: anchor, depth: nodes.get(anchor).depth + 1, listed: false });
    ids.add(id);
  });
  return [...ids];
});

// --- Year and producer -------------------------------------------------------
const yearOf = (wine) => {
  const y = String(wine.year ?? '').trim();
  return /^\d{4}$/.test(y) ? y : 'NV';
};
const PRODUCER_FILLER = new Set(['the', 'and', 'winery', 'wines', 'wine', 'vineyard', 'vineyards', 'cellars', 'cellar', 'co', 'company']);
const producerKeyOf = memo((producer) => {
  const all = plain(producer).split(' ').filter(Boolean);
  return (all.filter(w => !PRODUCER_FILLER.has(w)).join(' ')) || all.join(' ');
});

const cached = new WeakMap();
function facetsOf(wine) {
  let f = cached.get(wine);
  if (!f) {
    f = {
      grape: grapesOf(wine),
      region: regionIdsOf(String(wine.region || '')),
      year: [yearOf(wine)],
      producer: [producerKeyOf(String(wine.producer || ''))].filter(Boolean),
      text: [plain(wine.producer), plain(wine.varietal), plain(wine.region), plain(wine.year),
        // So a search for "orange" finds one the menu doesn't call orange.
        ...(wine.type === 'orange' ? ['orange wine skin contact'] : [])],
    };
    cached.set(wine, f);
  }
  return f;
}

module.exports = { facetsOf, plain, fold, regionNode: (id) => nodes.get(id), FIELDS: ['grape', 'region', 'year', 'producer'] };
