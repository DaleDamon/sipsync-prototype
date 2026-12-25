// One-off, Dec 25 2026: bring Ocean Prime in line with ocean-prime.com/locations-menus/chicago/menus/ (Wine and Dessert tabs).
// `node opFix.js` lists and checks; `node opFix.js save` writes.
const R = '/opt/render/project/src/backend';
const { db, admin } = require(R + '/firebase');
const { buildEntry, HISTORY_COLLECTION } = require(R + '/utils/wineHistory');
const RID = 'cQJKtSc4CAWNIFEE4zOd';
const save = process.argv[2] === 'save';
const CS = 'Cabernet Sauvignon';

// id prefix: [start of producer, changes]
const FIX = {
  // glass prices: 6 oz pour
  HlPP: ['Nino', { glassPrice: 23, varietal: 'Prosecco Superiore "Rustico"' }], Sdfq: ['Piper S', { glassPrice: 15 }],
  v6pp: ['Domaine C', { glassPrice: 24 }], pFfp: ['Veuve', { glassPrice: 37, varietal: 'Brut "Reserve Cuvée"' }],
  WdIJ: ['Ethos', { glassPrice: 15 }], atIx: ['Il Pog', { glassPrice: 18 }],
  evTC: ['Alamos', { glassPrice: 19, varietal: 'Malbec "Selección"' }], m0rY: ['Rutherford', { glassPrice: 20 }],
  '7wdQ': ['Far N', { glassPrice: 44, price: 0 }], uyu2: ['Summer', { glassPrice: 50, varietal: 'Pinot Noir "Stargazing"' }],
  OITd: ['Silver Oak', { glassPrice: 75 }], ifVD: ['Walter', { glassPrice: 32, varietal: 'Pinot Noir "Cuvée Ruth"' }],
  ZfV9: ['Chimney', { glassPrice: 66 }], nJfb: ['Paul H', { glassPrice: 37 }],
  ok31: ['Justin', { glassPrice: 44 }], '4ffo': ['Chateau St', { glassPrice: 67 }],
  LopK: ['Renato', { glassPrice: 36, varietal: 'Barolo (Marcenasco - Nebbiolo)' }], AIC0: ['Celani', { glassPrice: 29 }],
  // bottle prices that had slipped a line
  hP7w: ['Barton', { price: 82 }], OWSS: ['Maison', { price: 99 }], iqbd: ['Stags', { price: 72 }], '2pYE': ['Silver Oak', { price: 110 }],
  '0q14': ['Cantina', { price: 57, varietal: 'Vermentino "Praidis"' }], aoSM: ['Gramona', { price: 69 }], jzSv: ['Valenc', { price: 78 }],
  purz: ['Gundlach', { price: 60 }], OnC5: ['Château D', { price: 89 }], TpTt: ['Donna', { price: 105 }], i1p6: ['Wolffer', { price: 65 }],
  EW9K: ['Landhaus', { price: 55 }], zQi5: ['Jermann', { price: 80 }], esds: ['Santa M', { price: 74 }],
  e5MY: ['Faust', { year: '2023' }],
  // large bottles
  KKdO: ['Silver Oak', { varietal: `${CS} 1.5L` }], JHh1: ['Faust', { varietal: `${CS} 1.5L` }], UYsm: ['Frog', { varietal: `${CS} 1.5L` }], aglv: ['Chimney', { varietal: `${CS} 3L` }],
  // names the menu prints and we had dropped
  Pkmm: ['Caymus', { varietal: `${CS} "Special Selection"` }], tH9A: ['Orin', { varietal: `${CS} "Mercury Head"` }], MMox: ['Orin', { varietal: 'Red Blend "Eight Years in the Desert"' }],
  S7Ye: ['Hundred', { varietal: `${CS} "Wraith"` }], VPp5: ['Hundred', { varietal: `${CS} "Ark"` }], XX3c: ['Fortunate', { varietal: `${CS} "The Warrior"` }],
  GU6U: ['Heitz', { varietal: `${CS} "Martha's Vineyard"` }], '9u5t': ['Hess', { varietal: `${CS} "Allomi"` }], '35BY': ['To Kalon', { varietal: `${CS} "Highest Beauty"` }],
  '0u5c': ['To Kalon', { varietal: `${CS} "Eliza's"` }], UQOq: ['Williams', { varietal: `${CS} "Soil Selection"` }], nbLA: ['DAOU', { varietal: `${CS} "Reserve"` }],
  yK3D: ['Belle', { varietal: 'Pinot Noir "Balade"' }], egDs: ['Belle', { varietal: 'Pinot Noir "Clark & Telephone Vineyard"' }], JVrM: ['Lingua', { varietal: 'Pinot Noir "AVNI"' }],
  wvoW: ['Sanford', { varietal: 'Pinot Noir "La Rinconada"' }], '24Kx': ['Miner', { varietal: 'Pinot Noir "Gary\'s Vineyard"' }],
  jN86: ['Adles', { producer: 'Adelsheim', varietal: 'Pinot Noir "Breaking Ground"' }], oOy3: ['Quilt', { varietal: 'Red Blend "Fabric of the Land"' }],
  ntVU: ['Darioush', { varietal: 'Shiraz "Signature"' }], '3ViC': ['Darioush', { varietal: 'Viognier "Signature"' }], '2NRw': ['King', { varietal: 'Pinot Gris "Artisan Series"' }],
  tmm1: ['Massican', { varietal: 'White Blend "Gemina"' }], zUQJ: ['Torres', { varietal: 'Albariño "Pazo das Bruxas"' }], a9gi: ['Domaine W', { varietal: 'Chablis "Champs Royaux" (Chardonnay)' }],
  '0foi': ['Taitt', { varietal: 'Brut Champagne "La Française"' }], Pq47: ['Chandon', { varietal: 'Brut Rosé "Library Dosage"' }], iHG3: ['Ultra', { varietal: 'Blanc de Blancs "Heintz Vineyard" (Chardonnay)' }],
  '2Yqs': ['Domaine J', { varietal: 'Pinot Noir (Volnay 1er Cru "Les Fremiets")' }], '72eA': ['E. G', { varietal: 'Syrah (Côte-Rôtie "Brune et Blonde")' }],
  c2LJ: ['Château L', { varietal: 'Bordeaux Blend "Les Cadrans"' }], '8iqK': ['Château L', { varietal: 'Bordeaux Blend "Les Cadrans" (Merlot-dominant)' }], gRv7: ['Pichon', { varietal: 'Bordeaux Blend "Reserve" (Cabernet Sauvignon-dominant)' }],
};
const DROP = {
  BoQy: 'Justin', gN4U: 'Chateau St', Hbv2: 'Celani', mMnJ: 'Renato', // glass now sits on the bottle's entry (same wine, same year)
  gGh2: 'Celani', vIkY: 'Belle', 2970: 'Waugh', LDVF: 'Paul H', MhUE: 'Silver Oak', W4uw: 'Silver Oak', fAXu: 'Darioush', oN58: 'Darioush', // repeats
  zv8L: 'Celani', STVO: 'Mount', dgLN: 'Caymus', // not on the menu
};
// producer, varietal, region, year, type, bottle, glass, acidity, tannins, body, sweetness, flavours
const cab = ['medium', 'high', 'full', 'dry', ['cherry', 'oak', 'vanilla', 'chocolate']];
const port = (f) => ['medium', 'medium', 'full', 'sweet', f];
const NAPA = 'Napa Valley, California';
const ADD = [
  ['Far Niente', 'Chardonnay', NAPA, '2024', 'white', 172, null, 'medium', 'low', 'full', 'dry', ['oak', 'butter', 'citrus', 'tropical']],
  ['Bava', 'Moscato d\'Asti "Bass Tuba"', 'Piedmont, Italy', '2025', 'sparkling', 0, 15, 'medium', 'low', 'light', 'sweet', ['floral', 'honey', 'pear']],
  ["Harper's Rest", 'Pinot Noir', 'Russian River Valley, California', '2023', 'red', 0, 28, 'medium', 'medium', 'medium', 'dry', ['cherry', 'berry', 'spice', 'earthy']],
  ["Ca' del Bosco", 'Franciacorta', 'Lombardy, Italy', '', 'sparkling', 142, null, 'high', 'low', 'medium', 'dry', ['citrus', 'biscuit', 'pear', 'floral']],
  ['Cloudy Bay', 'Sauvignon Blanc', 'Marlborough, New Zealand', '2025', 'white', 93, null, 'high', 'low', 'light', 'dry', ['citrus', 'tropical', 'herbal']],
  ['San Guido', 'Super Tuscan Blend "Guidalberto"', 'Tuscany, Italy', '2024', 'red', 140, null, 'medium', 'medium', 'full', 'dry', ['cherry', 'berry', 'spice', 'herbal']],
  ['BonAnno', CS, 'Stags Leap District, California', '2024', 'red', 132, null, ...cab],
  ['Silver Oak', CS, 'Alexander Valley, California', '2022', 'red', 235, null, ...cab],
  ['Silver Oak', CS, NAPA, '2019', 'red', 384, null, ...cab],
  ['Silver Oak', `${CS} "Timeless"`, NAPA, '2019', 'red', 380, null, ...cab],
  ['Caymus', CS, NAPA, '2023', 'red', 190, null, ...cab],
  ['Darioush', `${CS} "Darius II"`, NAPA, '2021', 'red', 600, null, ...cab],
  ['Darioush', `${CS} "Signature" 1.5L`, NAPA, '2021', 'red', 590, null, ...cab],
  ['Far Niente', 'Late Harvest "Dolce" (Sémillon/Sauvignon Blanc)', NAPA, '2012', 'dessert', 0, 29, 'medium', 'low', 'full', 'sweet', ['honey', 'tropical', 'vanilla']],
  ['Tokaji', 'Aszú', 'Hungary', '', 'dessert', 0, 14, 'high', 'low', 'full', 'sweet', ['honey', 'citrus', 'spice']],
  ['Inniskillin', 'Cabernet Franc', 'Niagara Peninsula, Canada', '2014', 'dessert', 0, 20, 'high', 'low', 'full', 'sweet', ['berry', 'honey', 'spice']],
  ["Château d'Yquem", 'Sauternes (Sémillon/Sauvignon Blanc)', 'Sauternes, France', '2014', 'dessert', 0, 39, 'high', 'low', 'full', 'sweet', ['honey', 'tropical', 'vanilla', 'floral']],
  ['Fonseca', 'Ruby Port "Bin No. 27"', 'Portugal', '', 'dessert', 0, 11, ...port(['berry', 'cherry', 'chocolate'])],
  ['Taylor', '10 Year Tawny Port', 'Portugal', '', 'dessert', 0, 12, ...port(['honey', 'spice', 'vanilla'])],
  ['Taylor', '20 Year Tawny Port', 'Portugal', '', 'dessert', 0, 18, ...port(['honey', 'spice', 'vanilla'])],
  ['Taylor', 'Late Bottled Vintage Port', 'Portugal', '', 'dessert', 0, 12, ...port(['berry', 'cherry', 'chocolate'])],
];
// Every price printed on the menu, in its order, to check the result against.
const BOTTLES = `70,90,72,240,170,153,190,192,800,130,560,157,228,142,65,237,425,420,560,700
60,282,120,65,120,140,94,180,82,120,155,172,90,136,58,150,108,100,112,89
64,69,62,90,93,82,99,72,110,57,69,78,60,89,105,65,55,55,80,74
85,80,78,144,140,150,136,380,240,550,195,180,135,82,341,140
68,55,80,90,125,150,120
90,123,195,85,98,135,160,99,160,126,146,132,138,90,96,90
138,84,55,263,105,105,105,128,146,125,146,164,116,162,216,148,150,98,180,260,180
132,289,185,138,158,285,97,210,196,130,1320
94,95,123,155,150,79,82,150,240,255,110,290,175,340,258,370,158,153,180,231,205,112,350,120,132,260,650,180,190,132,180,275,195,337,235,384,495,190,452,550,295,600,330,360,345,375,235,365,418,1300,1375,855,268,195,380,500,380,695,675,725,415
450,294,590,475,995`.split(/[\n,]/).map(Number);
const GLASSES = '44,50,75,44,32,66,37,67,36,29,40,85,53,15,23,15,24,37,16,15,17,18,16,25,21,22,15,20,21,16,19,26,20,23,28,20,19,18,15,16,25,30,18,28,20,21,29,14,20,39,11,12,18,12'.split(',').map(Number);
const diff = (a, b) => { const c = [...b]; return a.filter((x) => { const i = c.indexOf(x); if (i < 0) return true; c.splice(i, 1); return false; }); };

(async () => {
  const ref = db.collection('restaurants').doc(RID);
  const docs = (await ref.collection('wines').get()).docs;
  const find = (p, producer) => {
    const hit = docs.filter((d) => d.id.startsWith(p));
    if (hit.length !== 1 || !hit[0].data().producer.startsWith(producer)) throw new Error('no single match for ' + p + ' ' + producer);
    return hit[0];
  };
  const fix = Object.entries(FIX).map(([p, [who, ch]]) => ({ d: find(p, who), ch }));
  const drop = Object.entries(DROP).map(([p, who]) => find(p, who));
  if (fix.some((f) => drop.includes(f.d))) throw new Error('overlap');
  const add = ADD.map(([producer, varietal, region, year, type, price, glassPrice, acidity, tannins, bodyWeight, sweetnessLevel, flavorProfile]) => (
    { producer, varietal, region, year, type, price, glassPrice, acidity, tannins, bodyWeight, sweetnessLevel, flavorProfile, inventoryStatus: 'available' }));
  const after = [...docs.filter((d) => !drop.includes(d)).map((d) => ({ ...d.data(), ...((fix.find((f) => f.d === d) || {}).ch) })), ...add];
  const b = after.map((w) => w.price).filter((x) => x > 0); const g = after.map((w) => w.glassPrice).filter((x) => x > 0);
  console.log('NOW', docs.length, 'AFTER', after.length, 'fix', fix.length, 'drop', drop.length, 'add', add.length);
  console.log('bottles', b.length, 'menu', BOTTLES.length, 'extra', diff(b, BOTTLES), 'missing', diff(BOTTLES, b));
  console.log('glasses', g.length, 'menu', GLASSES.length, 'extra', diff(g, GLASSES), 'missing', diff(GLASSES, g));
  const key = (w) => [w.producer, w.varietal, w.region, w.year].join('|');
  console.log('repeats', after.map(key).filter((k, i, a) => a.indexOf(k) !== i), 'no price', after.filter((w) => !(w.price > 0) && !(w.glassPrice > 0)).length);
  console.log('dessert sample', JSON.stringify((await db.collectionGroup('wines').where('type', '==', 'dessert').limit(2).get()).docs.map((d) => d.data())).slice(0, 700));
  const ok = !diff(b, BOTTLES).length && !diff(BOTTLES, b).length && !diff(g, GLASSES).length && !diff(GLASSES, g).length;
  console.log('CHECK', ok ? 'MATCHES' : 'DIFFERS');
  if (!save || !ok) return;
  const h = db.collection(HISTORY_COLLECTION); const batch = db.batch(); const now = new Date();
  const context = { source: 'menu-check-2026-12-25', batchId: h.doc().id, by: 'script', at: admin.firestore.FieldValue.serverTimestamp() };
  const log = (e) => { if (e) batch.set(h.doc(), e); };
  for (const { d, ch } of fix) {
    batch.update(d.ref, { ...ch, updatedAt: now }, { lastUpdateTime: d.updateTime });
    log(buildEntry({ action: 'changed', restaurantId: RID, wineId: d.id, before: d.data(), after: { ...d.data(), ...ch }, context }));
  }
  for (const d of drop) { batch.delete(d.ref); log(buildEntry({ action: 'removed', restaurantId: RID, wineId: d.id, before: d.data(), context })); }
  for (const w of add) { const r = ref.collection('wines').doc(); batch.set(r, { ...w, createdAt: now }); log(buildEntry({ action: 'added', restaurantId: RID, wineId: r.id, after: w, context })); }
  batch.update(ref, { wineCount: after.length, lastMenuSyncAt: now });
  await batch.commit();
  console.log('SAVED', context.batchId);
})().then(() => { console.log('ALL' + 'DONE'); process.exit(0); }, (e) => { console.log('FAILED', e.message, 'ALL' + 'DONE'); process.exit(1); });
