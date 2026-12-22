// Cross-restaurant wine search: text, filters, and the options each filter
// offers. Pure functions over the cached catalog.
const { facetsOf, plain, regionNode, FIELDS } = require('./wineFacets');

const MAX_VALUES = 12;
const list = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v])
  .filter(x => typeof x === 'string' && x.trim() && x.length <= 200).slice(0, MAX_VALUES);

function readQuery(query) {
  const keyword = typeof query.keyword === 'string' ? query.keyword : '';
  const tokens = keyword.trim().length >= 2 ? plain(keyword).split(' ').filter(Boolean) : [];
  const maxGlass = parseFloat(query.maxGlassPrice);
  return {
    keyword,
    tokens,
    phrase: tokens.join(' '),
    btgOnly: query.btgOnly === 'true',
    maxGlass: Number.isFinite(maxGlass) && maxGlass > 0 ? maxGlass : null,
    filters: Object.fromEntries(FIELDS.map(f => [f, list(query[f])])),
  };
}

const hasFilters = (q) => FIELDS.some(f => q.filters[f].length > 0);

// Every word must appear somewhere, and every used filter must match.
// Values inside one filter are alternatives (2019 or 2020).
function matches(wine, q, except) {
  const f = facetsOf(wine);
  if (!q.tokens.every(t => f.text.some(h => h.includes(t)))) return false;
  const glass = typeof wine.glassPrice === 'number' ? wine.glassPrice : 0;
  if (q.btgOnly && !(glass > 0)) return false;
  if (q.maxGlass && !(glass > 0 && glass <= q.maxGlass)) return false;
  return FIELDS.every(name => name === except || q.filters[name].length === 0
    || q.filters[name].some(v => f[name].includes(v)));
}

function rankOf(wine, q) {
  if (!q.tokens.length) return 3;
  const [producer, varietal, region] = facetsOf(wine).text;
  if (producer.includes(q.phrase) || varietal.includes(q.phrase) || region.includes(q.phrase)) return 0;
  if (q.tokens.every(t => producer.includes(t))) return 1;
  if (q.tokens.every(t => varietal.includes(t))) return 2;
  return 3;
}

// Options for one filter, counted with every other filter applied, so a tap
// never leads to an empty page.
function facetOptions(wines, q, field, { text = '', limit = 60 } = {}) {
  const counts = new Map();
  const spellings = new Map();
  for (const wine of wines) {
    if (!matches(wine, q, field)) continue;
    for (const v of facetsOf(wine)[field]) {
      counts.set(v, (counts.get(v) || 0) + 1);
      if (field === 'producer') {
        if (!spellings.has(v)) spellings.set(v, new Map());
        const s = spellings.get(v);
        const name = String(wine.producer).trim();
        s.set(name, (s.get(name) || 0) + 1);
      }
    }
  }
  const labelOf = (v) => {
    if (field === 'region') return regionNode(v) ? regionNode(v).label : v;
    if (field === 'producer') return [...(spellings.get(v) || [[v, 0]])].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0][0];
    return field === 'year' && v === 'NV' ? 'NV or not listed' : v;
  };
  const words = plain(text).split(' ').filter(Boolean);
  let options = [...counts].map(([value, count]) => ({ value, label: labelOf(value), count }));

  if (field === 'region') {
    options.forEach(o => {
      const node = regionNode(o.value);
      o.within = node && node.parent ? regionNode(node.parent).label : '';
      o.parent = node ? node.parent : null;
    });
    if (!words.length) {
      // Countries first; under a chosen place, what's inside it.
      const open = new Set([null]);
      q.filters.region.forEach(id => { for (let n = regionNode(id); n; n = regionNode(n.parent)) open.add(n.id); });
      options = options.filter(o => open.has(o.parent));
    }
  }
  if (words.length) {
    const starts = (o) => (plain(o.label).startsWith(words.join(' ')) ? 0 : 1);
    options = options.filter(o => words.every(w => plain(o.label).includes(w) || o.value.includes(w)));
    options.sort((a, b) => starts(a) - starts(b) || b.count - a.count || a.label.localeCompare(b.label));
  } else if (field === 'year') {
    options.sort((a, b) => (a.value === 'NV') - (b.value === 'NV') || b.value.localeCompare(a.value));
  } else {
    options.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }
  return { options: options.slice(0, limit), more: Math.max(0, options.length - limit) };
}

module.exports = { readQuery, hasFilters, matches, rankOf, facetOptions };
