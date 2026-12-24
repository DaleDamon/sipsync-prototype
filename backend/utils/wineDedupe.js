const { wineIdentityKey, samePlace, couldBeSamePlace, bottleSize, normalizeIdentityText } = require('./wineIdentity');

const amount = (value) => {
  const n = parseFloat(value);
  return n > 0 ? n : 0;
};

// --- Bin numbers -------------------------------------------------------
// Many menus number each bottle ("5081 PINOT GRIGIO+ | Primosic ... 70").
// The parser copies that number into `bin`; it is used here and then dropped,
// never saved. '' when there is none, or when a vintage was copied instead.
function cleanBin(value, year) {
  const bin = String(value === null || value === undefined ? '' : value)
    .toLowerCase().replace(/^\s*(bin|no|item)\b/, '').replace(/[^a-z0-9]/g, '').replace(/^0+(?=.)/, '');
  if (!/\d/.test(bin) || bin.length > 7) return '';
  return bin === normalizeIdentityText(year) ? '' : bin;
}

// Two bottle listings with different bins are different wines. A glass list
// often has numbering of its own, so a glass/bottle pair is never held apart.
function differentBins(a, b) {
  if (!a.bin || !b.bin || a.bin === b.bin) return false;
  if (!amount(a.price) || !amount(b.price)) return false;
  return !amount(a.glassPrice) === !amount(b.glassPrice);
}

const COMMON_WORDS = new Set(['domaine', 'chateau', 'bodega', 'bodegas', 'weingut', 'cantina', 'tenuta', 'winery', 'wine', 'wines', 'estate', 'vineyard', 'vineyards', 'cellars', 'the', 'and', 'et', 'de', 'di', 'du', 'des', 'del', 'la', 'le', 'les', 'fils', 'pere']);
const nameWords = value => new Set(String(value || '')
  .normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .split(/[^a-z0-9]+/).filter(t => t && !COMMON_WORDS.has(t)));
function overlap(a, b) {
  const [wa, wb] = [nameWords(a), nameWords(b)];
  if (!wa.size || !wb.size) return 0;
  return [...wa].filter(t => wb.has(t)).length / Math.min(wa.size, wb.size);
}

// One wine printed in two sections (orange wines, then again under Italy) is
// read in two separate calls that can word it differently. The bin says it is
// one wine. Some menus restart their numbering in each section, so the maker,
// vintage, size and bottle price must agree as well.
function sameBinSameWine(a, b) {
  return Boolean(a.bin) && a.bin === b.bin
    && normalizeIdentityText(a.year) === normalizeIdentityText(b.year)
    && (!amount(a.price) || !amount(b.price) || amount(a.price) === amount(b.price))
    && (!amount(a.glassPrice) || !amount(b.glassPrice) || amount(a.glassPrice) === amount(b.glassPrice))
    && bottleSize(a) === bottleSize(b)
    && overlap(a.producer, b.producer) > 0.5
    && overlap(a.varietal, b.varietal) > 0;
}

// Keeps the listing with the fuller name, in the place of the first one.
function mergeSameBinRows(wines) {
  const out = [];
  const nameLength = w => `${w.producer || ''}${w.varietal || ''}`.length;
  for (const wine of wines) {
    const at = wine.bin ? out.findIndex(o => sameBinSameWine(o, wine)) : -1;
    if (at === -1) { out.push(wine); continue; }
    const [keep, other] = nameLength(wine) > nameLength(out[at]) ? [wine, out[at]] : [out[at], wine];
    out[at] = {
      ...keep,
      price: amount(keep.price) ? keep.price : other.price,
      glassPrice: amount(keep.glassPrice) ? keep.glassPrice : other.glassPrice,
      type: other.type === 'orange' && ['white', 'rosé'].includes(keep.type) ? 'orange' : keep.type,
    };
  }
  return out;
}

// Exact-name pass of the parser dedupe. Dale's rules:
//   - a wine poured by the glass AND sold by the bottle is ONE row
//   - two rows with different bottle prices are NEVER merged, even when
//     vintage, producer and varietal all match (another vineyard,
//     appellation or bottle size often prints under the same name)
//   - at the same bottle price, rows from different places stay separate
//   - two bottle rows with different bin numbers stay separate
// A glass-only row that could belong to more than one bottle row goes to
// the one printed with the same region, or stays separate — never guessed.
function mergeSameWineRows(wines) {
  const groups = new Map();
  for (const wine of wines) {
    const key = wineIdentityKey(wine);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(wine);
  }

  const removed = new Set();
  const merged = new Map(); // source row -> output row
  for (const rows of groups.values()) {
    const bottles = [];
    const glassOnly = [];
    const keptGlass = [];
    const absorb = (target, row) => {
      const out = merged.get(target);
      if (!amount(out.glassPrice) && amount(row.glassPrice)) out.glassPrice = row.glassPrice;
      if (!out.bin && row.bin) out.bin = row.bin;
      removed.add(row);
    };
    const onlyMatch = (list, row) => {
      const exact = list.filter(b => samePlace(b.region, row.region));
      if (exact.length > 0) return exact.length === 1 ? exact[0] : null;
      const loose = list.filter(b => couldBeSamePlace(b.region, row.region));
      return loose.length === 1 ? loose[0] : null;
    };

    for (const row of rows) {
      merged.set(row, { ...row });
      if (!amount(row.price)) {
        glassOnly.push(row);
        continue;
      }
      const samePrice = bottles.filter(b => amount(b.price) === amount(row.price) && !differentBins(merged.get(b), row));
      let same = samePrice.find(b => samePlace(b.region, row.region));
      if (!same) {
        // One row with a glass price and one without is the glass/bottle
        // pair of a single wine, whose two pages word the region differently.
        same = onlyMatch(
          samePrice.filter(b => !amount(merged.get(b).glassPrice) !== !amount(row.glassPrice)),
          row
        );
      }
      if (same) absorb(same, row);
      else bottles.push(row);
    }

    for (const row of glassOnly) {
      const target = bottles.length === 1 ? bottles[0] : onlyMatch(bottles, row);
      const targetGlass = target ? amount(merged.get(target).glassPrice) : 0;
      if (target && (!targetGlass || targetGlass === amount(row.glassPrice))) {
        absorb(target, row);
        continue;
      }
      const repeat = keptGlass.find(g =>
        amount(g.glassPrice) === amount(row.glassPrice) && samePlace(g.region, row.region));
      if (repeat) absorb(repeat, row);
      else keptGlass.push(row);
    }
  }

  return wines.filter(w => !removed.has(w)).map(w => merged.get(w));
}

// The glass page and the bottle page can split one name differently:
// "Decoy / Limited (Pinot Noir)", "Decoy Limited / Pinot Noir" or
// "Duckhorn / Decoy Limited (Pinot Noir)". Every word must be the same, apart
// from a parent company printed as the producer, and regions must not disagree.
function sameWordsMoved(a, b) {
  const set = (...parts) => [...new Set(parts.join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))].sort().join(' ');
  if (!a.producer || !b.producer || !couldBeSamePlace(a.region, b.region)) return false;
  const [wa, wb] = [set(a.producer, a.varietal || ''), set(b.producer, b.varietal || '')];
  return wa === wb || wa === set(b.varietal || '') || wb === set(a.varietal || '');
}

module.exports = { sameWordsMoved, mergeSameWineRows, mergeSameBinRows, cleanBin };
