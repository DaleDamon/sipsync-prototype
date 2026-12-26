// Corrections checked against the restaurants' own menu pages, 26 Dec 2026. Dry run unless "save".
const R = '/opt/render/project/src/backend/'; const { db, admin } = require(R + 'firebase');
const { HISTORY_COLLECTION, buildEntry } = require(R + 'utils/wineHistory'); const { markChanged } = require(R + 'utils/wineCache');
const SH = 'ILAhF8UU59iuB4MMorH1'; const ST = 'Xs6wLOVazKCSW1EIK8bz'; const EMA = 'kkX9CkpsduN0Ecu6rSCy'; const GONE = Symbol('gone');
const FIX = [
  [SH, /^Bonanno$/, '2021', { price: 88, glassPrice: 24 }, { price: 97 }],
  [SH, /^Hampton Water$/, '2023', { price: 73, glassPrice: 14 }, { price: 57 }],
  [SH, /^Summer House$/, '2023', { price: 57, glassPrice: 12, type: 'rosé' }, { price: 49 }],
  [SH, /^Quintessa$/, '2010', { price: 601, varietal: 'Cabernet Sauvignon Blend' }, { varietal: 'Cabernet Sauvignon Blend 1.5L' }],
  [SH, /^Adami$/, '', { price: 32, varietal: 'Prosecco' }, { varietal: 'Prosecco 375ml' }],
  [ST, /^Berlucchi$/, 'NV', { price: 84, glassPrice: 21.99 }, { glassPrice: 19.99 }],
  [ST, /^Canard Duchene$/, 'NV', { price: 140, glassPrice: 34.99 }, { glassPrice: GONE }],
  [EMA, /^Chateau Musar$/, '2010', { price: 272, varietal: 'Obaideh/Merwah' }, { varietal: 'Obaideh/Merwah 1.5L' }],
  [EMA, /^Landron$/, '2022', { price: 125, varietal: 'Melon B (Muscadet)' }, { varietal: 'Melon B (Muscadet) 1.5L' }],
];
// copied from a sister wine on the same list: [restaurant, sister producer, sister year, new values]
const ADD = [
  [SH, /^Bonanno$/, '2021', { year: '2019', price: 88 }],
  [SH, /^Hampton Water$/, '2023', { year: '2021', price: 73 }],
  [SH, /^Summer House$/, '2023', { year: '2024', price: 57, region: 'Sonoma County, California' }],
  [SH, /^Mādi Sun$/, '2023', { producer: 'Tohu', year: '2023', price: 60, region: 'New Zealand' }],
  [ST, /^Perrier Jouet$/, '', { year: 'NV', varietal: 'Champagne', price: 0, glassPrice: 24.99, flavorProfile: ['citrus', 'biscuit', 'pear', 'floral'] }],
];
(async () => {
  const save = process.argv[2] === 'save'; const lists = {}; const batch = db.batch(); const batchId = db.collection(HISTORY_COLLECTION).doc().id;
  for (const rid of [SH, ST, EMA]) lists[rid] = (await db.collection(`restaurants/${rid}/wines`).get()).docs;
  const one = (rid, p, y) => { const f = lists[rid].filter((d) => p.test(d.data().producer) && (d.data().year || '') === y); if (f.length !== 1) throw new Error(`${p} ${y}: ${f.length} matches`); return f[0]; };
  const ctx = () => ({ source: 'script', batchId, by: 'claude (menu check)', at: admin.firestore.FieldValue.serverTimestamp() });
  for (const [rid, p, y, was, now] of FIX) {
    const d = one(rid, p, y); const before = d.data(); for (const k in was) if (before[k] !== was[k]) throw new Error(`${p} ${k} is ${before[k]}`);
    const after = { ...before, ...now }; const upd = { ...now, updatedAt: new Date() }; for (const k in now) if (now[k] === GONE) { delete after[k]; upd[k] = admin.firestore.FieldValue.delete(); }
    const e = buildEntry({ action: 'changed', restaurantId: rid, wineId: d.id, before, after, context: ctx() }); console.log('FIX', before.producer, y, JSON.stringify(e.changes));
    batch.update(d.ref, upd); batch.set(db.collection(HISTORY_COLLECTION).doc(), e);
  }
  const added = {};
  for (const [rid, p, y, v] of ADD) {
    const w = { ...one(rid, p, y).data() }; if (!('glassPrice' in v)) delete w.glassPrice; for (const k of Object.keys(w)) if (/flag|createdAt|updatedAt/i.test(k)) delete w[k]; Object.assign(w, v);
    if (lists[rid].some((d) => { const x = d.data(); return x.producer === w.producer && x.varietal === w.varietal && (x.year || '') === w.year; })) throw new Error('already there ' + w.producer);
    const ref = db.collection(`restaurants/${rid}/wines`).doc(); console.log('ADD', JSON.stringify(w)); added[rid] = (added[rid] || 0) + 1;
    batch.set(ref, { ...w, createdAt: new Date(), updatedAt: new Date() }); batch.set(db.collection(HISTORY_COLLECTION).doc(), buildEntry({ action: 'added', restaurantId: rid, wineId: ref.id, before: null, after: w, context: ctx() }));
  }
  for (const rid in added) { batch.update(db.doc(`restaurants/${rid}`), { wineCount: lists[rid].length + added[rid] }); console.log(rid, 'count', lists[rid].length, '->', lists[rid].length + added[rid]); }
  if (save) { await batch.commit(); for (const rid in lists) await markChanged(db, rid); console.log('SAVED'); } else console.log('dry run');
  process.exit(0);
})().catch((e) => { console.log('STOPPED', e.message); process.exit(1); });
