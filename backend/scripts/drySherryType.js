// One-time correction, approved 2027-01-01: four dry sherries were filed under
// White; the rest are under Dessert. Changes a wine only while it is still White.
const { FieldValue } = require('firebase-admin/firestore');
const { db } = require('../firebase');
const { markChanged } = require('../utils/wineCache');
const { menuWineType } = require('../utils/wineTypes');
const { HISTORY_COLLECTION, buildEntry } = require('../utils/wineHistory');

const SHERRIES = {
  lzP0oR2UPMjg9idFu6P3: ['KyzAqTNauBGEnRalBM9B', 'fKvPss1DRD2SsyRSt97x', 'gzwMc3WBl5zC8swThFSb'], // Boka
  gicmB3If7xBZsMT57RX3: ['g1HMmbLTtg3VTPsZumQv'], // Michael Jordan's Steak House
};

async function fixDrySherryType() {
  let fixed = 0;
  for (const [restaurantId, ids] of Object.entries(SHERRIES)) {
    const batch = db.batch();
    const batchId = db.collection(HISTORY_COLLECTION).doc().id;
    let here = 0;
    for (const wineId of ids) {
      const doc = await db.collection('restaurants').doc(restaurantId).collection('wines').doc(wineId).get();
      if (!doc.exists || doc.data().type !== 'white' || menuWineType(doc.data()) !== 'dessert') continue;
      const before = doc.data();
      batch.update(doc.ref, { type: 'dessert', updatedAt: new Date() });
      batch.set(db.collection(HISTORY_COLLECTION).doc(), buildEntry({
        action: 'changed', restaurantId, wineId, before, after: { ...before, type: 'dessert' },
        context: { source: 'correction', batchId, by: 'sherry type 2027-01-01', at: FieldValue.serverTimestamp() },
      }));
      here += 1;
    }
    if (here) {
      await batch.commit();
      await markChanged(db, restaurantId);
      fixed += here;
    }
  }
  console.log(`[CORRECTION] Dry sherries moved to dessert: ${fixed}`);
  return fixed;
}

module.exports = { fixDrySherryType };
