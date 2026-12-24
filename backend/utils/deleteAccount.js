const { FieldValue } = require('firebase-admin/firestore');
const { normalizePhone, accountIdsFor } = require('./phone');

// Deletes a person's account and everything kept about them. Safe to run
// again if it stops part-way: the account itself goes last, so the person
// can still sign in and retry.
//
// Two things stay, on purpose:
// - someone else's block on this person, so deleting and signing up again
//   isn't a way around it
// - reports about a wine, with the person and their note removed
const deleteAll = async (snap) => { for (const doc of snap.docs) await doc.ref.delete(); };

async function deleteOne(db, me) {
  const user = db.collection('users').doc(me);

  // My usage records, and what this device recorded before I signed in.
  const links = await db.collection('visitor_links').where('userId', '==', me).get();
  for (const link of links.docs) {
    await deleteAll(await db.collection('guest_events').where('visitorId', '==', link.id).get());
    await link.ref.delete();
  }
  await deleteAll(await db.collection('events').where('userId', '==', me).get());
  await deleteAll(await db.collection('feedback').where('userId', '==', me).get());
  const flags = await db.collection('wine_flags').where('userId', '==', me).get();
  for (const flag of flags.docs) await flag.ref.update({ userId: null, note: '' });

  // Invite links: mine go, and I come off the ones I used.
  await deleteAll(await db.collection('invites').where('inviterUserId', '==', me).get());
  const used = await db.collection('invites').where('redeemedBy', 'array-contains', me).get();
  for (const invite of used.docs) await invite.ref.update({ redeemedBy: FieldValue.arrayRemove(me) });

  // Tables: one I host closes; at anyone else's I only leave my seat.
  const hosted = await db.collection('tableSessions').where('hostUserId', '==', me).get();
  for (const table of hosted.docs) {
    await deleteAll(await db.collection('userTables').where('code', '==', table.id).get());
    await db.recursiveDelete(table.ref);
  }
  const seat = await db.collection('userTables').doc(me).get();
  if (seat.exists) {
    const seats = db.collection('tableSessions').doc(seat.data().code).collection('participants');
    await deleteAll(await seats.where('userId', '==', me).get());
    await seat.ref.delete();
  }

  // Other people's friend lists and requests. A request leaves no record on
  // my side, so every account is checked; fine for thousands of accounts.
  const others = await db.collection('users').select().get();
  for (const other of others.docs) {
    if (other.id === me) continue;
    for (const list of ['friends', 'friendRequests']) {
      const entry = await other.ref.collection(list).doc(me).get();
      if (entry.exists) await entry.ref.delete();
    }
  }

  // The account, with its saved wines, quizzes, visits, friends and blocks.
  await db.recursiveDelete(user);
}

async function deleteAccount(db, userId) {
  // One phone could have an older account under another way of writing it.
  const ten = normalizePhone(userId);
  const ids = new Set([userId]);
  if (ten) {
    for (const id of accountIdsFor(ten)) {
      if ((await db.collection('users').doc(id).get()).exists) ids.add(id);
    }
  }
  for (const id of ids) if (id !== userId) await deleteOne(db, id);
  await deleteOne(db, userId);
}

module.exports = { deleteAccount };
