// One-time correction, approved 2027-01-01: three sherries at Boka are sold by
// the pour (Wine Book of December 17, 2026, page 34) but were saved with that
// price as the bottle's. Changes a wine only while it still has the wrong price.
const { db, admin } = require('../firebase');
const { markChanged } = require('../utils/wineCache');
const { HISTORY_COLLECTION, buildEntry } = require('../utils/wineHistory');

const BOKA = 'lzP0oR2UPMjg9idFu6P3';
const POURS = { KyzAqTNauBGEnRalBM9B: 10, fKvPss1DRD2SsyRSt97x: 10, gzwMc3WBl5zC8swThFSb: 12 };

async function fixBokaSherryPrices() {
  const wines = db.collection('restaurants').doc(BOKA).collection('wines');
  const batch = db.batch();
  const batchId = db.collection(HISTORY_COLLECTION).doc().id;
  let fixed = 0;
  for (const [wineId, pour] of Object.entries(POURS)) {
    const doc = await wines.doc(wineId).get();
    if (!doc.exists || doc.data().price !== pour || doc.data().glassPrice > 0) continue;
    const before = doc.data();
    const change = { price: 0, glassPrice: pour };
    batch.update(doc.ref, { ...change, updatedAt: new Date() });
    batch.set(db.collection(HISTORY_COLLECTION).doc(), buildEntry({
      action: 'changed', restaurantId: BOKA, wineId, before, after: { ...before, ...change },
      context: { source: 'correction', batchId, by: 'price audit 2027-01-01', at: admin.firestore.FieldValue.serverTimestamp() },
    }));
    fixed++;
  }
  if (fixed) {
    await batch.commit();
    await markChanged(db, BOKA);
  }
  console.log(`[CORRECTION] Boka sherry prices: ${fixed} changed`);
  return fixed;
}

module.exports = { fixBokaSherryPrices };
