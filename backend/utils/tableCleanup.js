const { db } = require('../firebase');

// Table Mode sessions hold guests' names and tastes, and nobody needs them
// after the meal. Each one is deleted, guest list included, a day after it
// expires. The day lets people reopen the table to see what they picked.
const DAY = 24 * 60 * 60 * 1000;
const EVERY = 60 * 60 * 1000;

async function deleteOldTables(now = Date.now()) {
  const old = await db.collection('tableSessions').where('expiresAt', '<', now - DAY).get();
  let deleted = 0;
  for (const table of old.docs) {
    try {
      const seats = await db.collection('userTables').where('code', '==', table.id).get();
      for (const seat of seats.docs) await seat.ref.delete();
      await db.recursiveDelete(table.ref); // the table and its participants
      deleted += 1;
    } catch (error) {
      console.error('[TABLES] Could not delete an old table, will retry:', error.message);
    }
  }
  if (deleted) console.log(`[TABLES] Deleted ${deleted} old tables`);
  return deleted;
}

function startTableCleanup() {
  const run = () => deleteOldTables().catch((error) => console.error('[TABLES] Cleanup failed:', error.message));
  run();
  setInterval(run, EVERY).unref();
}

module.exports = { deleteOldTables, startTableCleanup };
