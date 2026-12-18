// Splits a list's free-text "varietal" into the wine's own name and its
// grapes, so cards can label them. Menus write these every which way:
// "Patelin (Syrah/Grenache)", "Chardonnay (Corton-Charlemagne)",
// 'Syrah "La Chavaroche"', "Brunello di Montalcino (Sangiovese)". Known
// grape names are found anywhere in the text; what's left is the name.

// Longest first, so "Cabernet Sauvignon" wins over "Cabernet".
const GRAPES = [
  // Blends and styles that stand in for a grape list
  'proprietary red blend', 'proprietary white blend', 'proprietary red', 'proprietary white',
  'red blend', 'white blend', 'rosé blend', 'rose blend', 'field blend', 'bordeaux blend',
  'rhône blend', 'rhone blend', 'gsm blend', 'gsm', 'champagne blend', 'sparkling blend', 'meritage',
  // Red
  'cabernet sauvignon', 'cabernet franc', 'cabernet', 'merlot', 'malbec', 'petit verdot', 'carmenère',
  'carmenere', 'pinot noir', 'pinot nero', 'pinot meunier', 'meunier', 'syrah', 'shiraz', 'petite sirah',
  'petite syrah', 'durif', 'grenache noir', 'grenache', 'garnacha tinta', 'garnacha', 'cannonau', 'mourvèdre', 'mourvedre',
  'monastrell', 'mataro', 'carignane', 'carignano', 'carignan', 'cariñena', 'mazuelo', 'cinsault', 'cinsaut', 'counoise',
  'tempranillo', 'tinta de toro', 'tinto fino', 'tinta roriz', 'graciano', 'mencía', 'mencia', 'bobal',
  'sangiovese grosso', 'sangiovese', 'nebbiolo', 'barbera', 'dolcetto', 'ruchè', 'ruche', 'freisa', 'grignolino',
  'pelaverga', 'montepulciano', 'aglianico', "nero d'avola", 'nerello mascalese', 'nerello cappuccio',
  'frappato', 'perricone', 'primitivo', 'zinfandel', 'tribidrag', 'crljenak kaštelanski', 'crljenak', 'negroamaro', 'lagrein',
  'schiava', 'teroldego', 'corvina', 'corvinone', 'rondinella', 'molinara', 'oseleta', 'refosco', 'refosk', 'lambrusco',
  'sagrantino', 'canaiolo', 'colorino', 'ciliegiolo', 'gamay', 'poulsard', 'trousseau gris', 'trousseau', 'mondeuse',
  'pinotage', 'tannat', 'négrette', 'fer servadou', 'blaufränkisch', 'blaufrankisch', 'lemberger', 'zweigelt',
  'st. laurent', 'saint laurent', 'xinomavro', 'agiorgitiko', 'mavrodaphne', 'mandilaria', 'limniona', 'saperavi', 'plavac mali',
  'teran', 'kadarka', 'touriga nacional', 'touriga franca', 'baga', 'castelão', 'alicante bouschet', 'valdiguié',
  'valdiguie', 'charbono', 'bonarda', 'país', 'pais', 'criolla chica', 'criolla grande', 'listán negro', 'listan negro',
  'mission', 'nielluccio', 'niellucciu', 'sciaccarellu', 'sciacarello', 'pineau d\'aunis', 'grolleau', 'cot', 'côt',
  'hondarrabi beltza', 'tinta negra', 'jaen', 'bastardo', 'blauburgunder', 'spätburgunder', 'spatburgunder',
  // White
  'chardonnay', 'sauvignon blanc', 'sauvignon gris', 'sauvignon', 'sémillon', 'semillon', 'semillón', 'riesling',
  'gewürztraminer', 'gewurztraminer', 'traminer', 'grüner veltliner', 'gruner veltliner', 'chenin blanc', 'chenin',
  'viognier', 'marsanne', 'roussanne', 'grenache blanc', 'grenache gris', 'garnacha blanca', 'clairette',
  'bourboulenc', 'picpoul', 'piquepoul', 'rolle', 'vermentino', 'vermentinu', 'pinot grigio', 'pinot gris',
  'pinot blanc', 'pinot bianco', 'muscadet', 'melon de bourgogne', 'aligoté', 'aligote', 'savagnin', 'jacquère',
  'altesse', 'chasselas', 'fiano', 'greco', 'falanghina', 'verdicchio', 'trebbiano', 'garganega', 'arneis', 'cortese',
  'timorasso', 'friulano', 'ribolla gialla', 'ribolla', 'pecorino', 'passerina', 'grillo', 'catarratto', 'carricante',
  'grecanico', 'inzolia', 'glera', 'moscato', 'muscat', 'moscatel', 'malvasia', 'albariño', 'albarino', 'alvarinho',
  'godello', 'verdejo', 'viura', 'macabeo', 'macabeu', 'xarel-lo', 'xarel·lo', 'xarello', 'parellada', 'palomino',
  'hondarrabi zuri', 'loureiro', 'arinto', 'encruzado', 'sercial', 'verdelho', 'boal', 'malmsey', 'furmint',
  'hárslevelű', 'harslevelu', 'assyrtiko', 'moschofilero', 'malagousia', 'vidiano', 'robola', 'athiri', 'savatiano',
  'rkatsiteli', 'pošip', 'posip', 'graševina', 'grasevina', 'žilavka', 'zilavka', 'torrontés', 'torrontes',
  'colombard', 'ugni blanc', 'gros manseng', 'petit manseng', 'mauzac', 'tocai friulano', 'kerner', 'sylvaner',
  'silvaner', 'müller-thurgau', 'muller-thurgau', 'scheurebe', 'petite arvine', 'erbaluce', 'nascetta', 'verduzzo',
  'picolit', 'albana', 'vespaiola', 'durella', 'zibibbo', 'nosiola', 'kisi', 'tsolikouri',
  'petit meslier', 'savvatiano', 'garnatxa', 'merwah', 'obaideh', 'avgoustiatis', 'terret', 'procanico',
  'super tuscan blend', 'cabernet blend',
  'xynisteri', 'koshu', 'vernaccia', 'malagouzia', 'listán blanco', 'listan blanco', 'prie blanc', 'pais blanco',
  'ansonica', 'auxerrois', 'babić', 'babic', 'bequignol', 'bianchetta genovese', 'bual', 'callet', 'caiño',
  'carcaghjolu neru', 'corinto', 'folle blanche', 'kotsifali', 'liatiko', 'limnio', 'malvazija istarska', 'malvazija',
  'manseng noir', 'mantonegro', 'manzoni bianco', 'maratheftiko', 'marselan', 'mavrotragano', 'mavro', 'moll',
  'monica', 'montonega', 'moscophilero', 'pansa blanca', 'pedro ximénez', 'pedro ximenez', 'pigato', 'ploussard',
  'promara', 'pugnitello', 'schioppettino', 'spanna', 'vespolina', 'uva rara', 'sumoll', 'susumaniello', 'tavkveri',
  'terrantez', 'tintilla', 'tintilia', 'torontel', 'trepat', 'trollinger', 'turbiana', 'durello', 'tibouren',
  'lacrima', 'brachetto', 'areni', 'mtsvane', 'airén', 'airen', 'antão vaz', 'vidal', 'vigiriega', 'pignatello',
  'tinto del país', 'muscadelle', 'premsal', 'prensal', 'welschriesling', 'garnacha tintorera', 'tintorera', 'touriga-nacional', 'muscat of alexandria', 'blauer kolner',
].sort((a, b) => b.length - a.length);

// Same-length accent and case folding, so match positions map back to
// the original text.
const fold = (s) => Array.from(s, (ch) => {
  const base = ch.normalize('NFD')[0];
  return (base === '’' || base === '‘' ? "'" : base).toLowerCase();
}).join('');

const PATTERNS = GRAPES.map((g) => {
  const esc = fold(g).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // A grape name right after "di", "d'" or "del" is a place:
  // Vino Nobile di Montepulciano, Rosso di Montalcino.
  return new RegExp(`(?<![\\p{L}'])(?<!\\b(?:di|del|della|dei|de|du|des) )(?<!\\bd')${esc}(?![\\p{L}])(\\s+blend)?`, 'gu');
});

function cleanName(text) {
  return text
    .replace(/\(\s*[,/&+\-:]*\s*\)/g, ' ')
    .replace(/(^|[\s(])['"‘“]+/g, '$1')
    .replace(/['"’”]+(?=[\s),]|$)/g, '')
    .replace(/\s*\(\s*/g, ' · ')
    .replace(/\s*\)\s*/g, ' ')
    .replace(/\s*(?:[,/&+:]|\s-\s|\band\b)\s*(?=$|·)/g, ' ')
    .replace(/(?:^|·)\s*(?:[-,/&+:]|\band\b)\s*/g, (m) => (m.includes('·') ? '· ' : ''))
    .replace(/\s+/g, ' ')
    .replace(/^[-\s·,/&+:]+|[-\s·,/&+:]+$/g, '')
    .replace(/(\s*·\s*)+/g, ' · ')
    .trim();
}

export function splitVarietal(raw) {
  const text = String(raw || '').replace(/\+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return { name: '', grapes: [] };
  const folded = fold(text);
  const taken = new Array(text.length).fill(false);
  const found = [];
  for (const re of PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(folded))) {
      const start = m.index;
      const end = start + m[0].length;
      if (taken.slice(start, end).some(Boolean)) continue;
      for (let i = start; i < end; i++) taken[i] = true;
      found.push({ start, end });
    }
  }
  // A slash list with grapes in it is all grapes, known or not:
  // "Malvasia/Procanico/Moscato". So is a bare "(blend)".
  const SEG = /[^()]+/g;
  let seg;
  while ((seg = SEG.exec(text))) {
    const segText = seg[0];
    const lead = segText.length - segText.trimStart().length;
    const trimmed = segText.trim();
    const insideParens = text[seg.index - 1] === '(';
    if (insideParens && /^blend$/i.test(trimmed)) {
      const start = seg.index + lead;
      if (!taken.slice(start, start + trimmed.length).some(Boolean)) {
        for (let i = start; i < start + trimmed.length; i++) taken[i] = true;
        found.push({ start, end: start + trimmed.length });
      }
      continue;
    }
    // Slash lists anywhere; comma lists only inside parentheses, where
    // they're a grape list ("(Premsal, Chardonnay, Parellada)").
    const sep = trimmed.includes('/') ? '/' : (insideParens && trimmed.includes(',') ? ',' : null);
    if (!sep) continue;
    const parts = trimmed.split(sep);
    let offset = seg.index + lead;
    const spans = parts.map((part) => {
      const pl = part.length - part.trimStart().length;
      const span = { start: offset + pl, end: offset + pl + part.trim().length };
      offset += part.length + 1;
      return span;
    });
    const known = spans.filter((sp) => taken.slice(sp.start, sp.end).some(Boolean)).length;
    const shortParts = parts.every((part) => part.trim().split(/\s+/).length <= 3);
    if (known * 2 >= parts.length && shortParts) {
      for (const sp of spans) {
        if (sp.end > sp.start && !taken.slice(sp.start, sp.end).some(Boolean)) {
          for (let i = sp.start; i < sp.end; i++) taken[i] = true;
          found.push(sp);
        }
      }
    }
  }
  if (found.length === 0) return { name: cleanName(text), grapes: [] };
  found.sort((a, b) => a.start - b.start);
  // A grape that names a place ("Barbera d'Alba") stays in the name, and
  // counts as a grape only when nothing else in the text is one.
  for (const f of found) f.place = /^\s+(d'|di |del |dell'|de |du |des )\p{L}/u.test(folded.slice(f.end));
  const real = found.filter((f) => !f.place);
  const grapes = [];
  for (const f of (real.length ? real : found)) {
    let g = text.slice(f.start, f.end).replace(/\s+blend$/i, ' blend');
    if (/^blend$/i.test(g)) g = 'Blend';
    if (!grapes.some((x) => fold(x) === fold(g))) grapes.push(g);
  }
  // Keep a grape that names a place ("Barbera d'Alba") in the name too.
  let name = '';
  let last = 0;
  for (const f of found) {
    if (f.place) continue;
    name += text.slice(last, f.start) + ' ';
    last = f.end;
  }
  name += text.slice(last);
  return { name: cleanName(name), grapes };
}

// Words that describe a style, quality level or bottle size rather than
// naming a wine. A "name" made only of these stays with the grape:
// "Cabernet Sauvignon Reserve", not "Reserve" on the producer's line.
const DESCRIPTORS = new Set(('reserve reserva riserva gran grand grande estate classico superiore old vine vines '
  + 'vieilles vignes late harvest blanco bianco blanc rosso rouge tinto rose rosato rosado brut nature extra dry '
  + 'sec demi-sec trocken kabinett spatlese auslese federspiel smaragd nv magnum split cuvee selection special '
  + 'doc docg igt aoc aop sparkling still orange wine red white of de the and & 1er cru premier · -').split(' '));
const isSize = (w) => /^\d+(\.\d+)?\s*(l|ml|cl)$/i.test(w);

function onlyDescriptors(name) {
  const words = fold(name).replace(/[(),"']/g, ' ').split(/\s+/).filter(Boolean);
  return words.every((w) => DESCRIPTORS.has(w) || isSize(w));
}

// The wine's own name goes on the producer's line only when the split is
// certain: grapes were recognized, the name holds no grape ("Barbera
// d'Alba"), and it's more than a style word. Otherwise the whole text
// stays together on the line below, so a grape never lands on top.
export function wineNameSplit(wine) {
  const producer = String(wine.producer || '').trim();
  const raw = String(wine.varietal || '').trim();
  const full = cleanName(raw.replace(/\+/g, ' ').replace(/\s*\/\s*/g, ', '));
  const { name, grapes } = splitVarietal(raw);
  const nameHasGrape = name && PATTERNS.some((re) => { re.lastIndex = 0; return re.test(fold(name)); });
  // A name pieced together from two parts ("·") or starting mid-phrase
  // ("of Alexandria") is likely a leftover, not a name.
  const looksLikeName = name && !name.includes('·') && /^[\p{Lu}\d]/u.test(name)
    && !/\s(of|in|de|di|del|and|&)$/i.test(name);
  const confident = looksLikeName && grapes.length > 0 && !nameHasGrape && !onlyDescriptors(name);
  if (!producer) {
    return { producer: full || wine.name || wine.displayName || 'Unnamed wine', name: '', grapes: '' };
  }
  if (confident) return { producer, name, grapes: grapes.join(', ') };
  return { producer, name: '', grapes: full };
}

// Producer, name, grapes, region and year for a wine record.
export function wineDetails(wine) {
  const producer = String(wine.producer || '').trim();
  const { name, grapes } = splitVarietal(wine.varietal);
  return {
    producer: producer || name || wine.name || wine.displayName || 'Unnamed wine',
    name: producer ? name : '',
    grapes,
    region: String(wine.region || '').trim(),
    year: String(wine.year || '').trim(),
  };
}
