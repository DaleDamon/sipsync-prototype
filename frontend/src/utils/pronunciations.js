// Hand-checked pronunciations for common grape and region names
// (Phase 1 item 2, decision B: dictionary only — winery/producer names
// are never guessed, and when no entry covers a wine's grape or region
// the server card simply omits the "Say it" line).
const PRONUNCIATIONS = {
  // Grapes
  'gewürztraminer': 'geh-VERTS-trah-mee-ner',
  'grüner veltliner': 'GROO-ner FELT-lee-ner',
  'cabernet sauvignon': 'kab-er-nay soh-vin-yon',
  'sauvignon blanc': 'soh-vin-yon blahnk',
  'cabernet franc': 'kab-er-nay FRAHN',
  'petit verdot': 'peh-TEE vair-DOH',
  'chenin blanc': 'SHEN-in blahnk',
  'pinot noir': 'pee-noh nwahr',
  'pinot grigio': 'pee-noh GREE-joh',
  'pinot gris': 'pee-noh GREE',
  'tempranillo': 'tem-prah-NEE-yoh',
  'sangiovese': 'san-joh-VAY-zeh',
  'montepulciano': 'mon-teh-pool-CHAH-noh',
  "nero d'avola": 'NAIR-oh DAH-voh-lah',
  'nebbiolo': 'neb-ee-OH-loh',
  'albariño': 'al-bah-REEN-yoh',
  'assyrtiko': 'ah-SEER-tee-koh',
  'aglianico': 'ah-LYAH-nee-koh',
  'vermentino': 'ver-men-TEE-noh',
  'torrontés': 'tor-ron-TESS',
  'carmenère': 'kar-men-AIR',
  'chardonnay': 'shar-doh-nay',
  'viognier': 'vee-on-YAY',
  'sémillon': 'sem-ee-YON',
  'riesling': 'REECE-ling',
  'grenache': 'greh-NAHSH',
  'mourvèdre': 'moor-VED-ruh',
  'prosecco': 'proh-SEK-koh',
  'barbera': 'bar-BAIR-ah',
  'dolcetto': 'dol-CHET-toh',
  'moscato': 'mos-KAH-toh',
  'malbec': 'mahl-BEK',
  'zinfandel': 'ZIN-fan-del',
  'merlot': 'mair-loh',
  'syrah': 'see-RAH',
  'shiraz': 'shee-RAZ',
  'gamay': 'gam-MAY',
  'fiano': 'fee-AH-noh',
  // Regions & styles
  'pouilly-fuissé': 'poo-YEE fwee-SAY',
  'côtes du rhône': 'koht dew ROHN',
  'beaujolais': 'boh-zhuh-LAY',
  'barbaresco': 'bar-bah-RES-koh',
  'champagne': 'sham-PAYN',
  'sancerre': 'sahn-SAIR',
  'meursault': 'mur-SOH',
  'bordeaux': 'bor-DOH',
  'burgundy': 'BUR-gun-dee',
  'chablis': 'shah-BLEE',
  'chianti': 'kee-AHN-tee',
  'barolo': 'bah-ROH-loh',
  'rioja': 'ree-OH-hah',
  'rosé': 'roh-ZAY',
  'brut': 'broot',
};

// Find the best dictionary entry for a wine: check the varietal first,
// then the region; the longest matching term wins so a specific grape
// beats a generic one. Returns { term, pronunciation } or null.
export function findPronunciation(wine) {
  const fields = [wine?.varietal, wine?.region].filter(Boolean);
  let best = null;
  for (const field of fields) {
    const text = field.toLowerCase();
    for (const term of Object.keys(PRONUNCIATIONS)) {
      if (text.includes(term) && (!best || term.length > best.term.length)) {
        best = { term, pronunciation: PRONUNCIATIONS[term] };
      }
    }
    if (best) break; // varietal takes precedence over region
  }
  return best;
}
