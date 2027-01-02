const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { db } = require('../firebase');
const { FieldValue } = require('firebase-admin/firestore');
const { userAuth } = require('../middleware/userAuth');
const { rateLimit } = require('../middleware/rateLimit');
const { currentProfileName } = require('../utils/quizData');
const { friendCode, accountForCode } = require('../utils/friendIds');

// Friends / invites (Phase 2). Invite-link connections with mutual
// accept. Friends see each other's taste and saved wines; there is no
// setting for it (Dale's rule, 2026-12-30), and it is in-app only. No contact access
// of any kind exists here.
//
// PRIVACY RULES (load-bearing): user doc IDs are phone numbers, and a
// raw user doc carries the number, saved preferences, history, and
// admin flags — so a raw user doc NEVER crosses the wire. Every payload
// below is built field-by-field from the fields named here, and
// userAuth alone does not authorize reading another user: every
// endpoint derives the requester from the token and checks the
// connection doc server-side before returning anything about a friend.
// A friend or requester is named by friendCode (utils/friendIds.js), never
// by their account ID.

const inviteLookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many invite lookups. Please try again later.',
});
// Wrong invite links share one count per visitor, whichever links they try.
const inviteGuessLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 60, missesOnly: true, message: 'Too many invite links tried. Please wait 15 minutes.',
});
const requestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many connection requests. Please try again later.',
});

const usersRef = () => db.collection('users');
const userRef = (id) => usersRef().doc(String(id));
const friendsRef = (id) => userRef(id).collection('friends');
const requestsRef = (id) => userRef(id).collection('friendRequests');
const blockedRef = (id) => userRef(id).collection('blocked');
const invitesRef = () => db.collection('invites');

const firstName = (name) => (String(name || '').trim().split(/\s+/)[0] || 'A friend');

async function userData(userId) {
  const doc = await userRef(userId).get();
  return doc.exists ? doc.data() : null;
}

// Until 2026-12-30 sharing was off unless someone turned it on, and the
// Privacy Policy said so. Accounts from before then share once they have
// agreed to the terms that say friends see their wines; the app asks on
// their next visit.
const SHARING_TERMS = '2026-12-30';
const sharesWithFriends = (data) => data.friendSharing === true || String(data.termsVersion || '') >= SHARING_TERMS;

// The taste fields a friend may see (callers check sharesWithFriends).
function tasteFields(data) {
  const prefs = data && Array.isArray(data.savedPreferences) ? data.savedPreferences[0] : null;
  return {
    wineType: (prefs && prefs.wineType) || null,
    profileLabel: (data && currentProfileName(data.quizProfile)) || null,
  };
}

async function isBlocked(ownerId, otherId) {
  const doc = await blockedRef(ownerId).doc(String(otherId)).get();
  return doc.exists;
}

async function areFriends(a, b) {
  const doc = await friendsRef(a).doc(String(b)).get();
  return doc.exists;
}

// The mirrored connection pair, written in one batch; any pending
// requests between the two are consumed.
async function writeConnection(a, b, source) {
  const batch = db.batch();
  const now = new Date();
  batch.set(friendsRef(a).doc(String(b)), { friendUserId: String(b), connectedAt: now, source });
  batch.set(friendsRef(b).doc(String(a)), { friendUserId: String(a), connectedAt: now, source });
  batch.delete(requestsRef(a).doc(String(b)));
  batch.delete(requestsRef(b).doc(String(a)));
  await batch.commit();
}

// The accounts behind the codes a client sends back.
async function friendFromCode(me, code) {
  return accountForCode(me, code, (await friendsRef(me).get()).docs);
}
async function requesterFromCode(me, code) {
  return accountForCode(me, code, (await requestsRef(me).get()).docs);
}

async function blockedEitherWay(a, b) {
  return (await isBlocked(a, b)) || (await isBlocked(b, a));
}

// POST /api/friends/invite-link — get-or-create my personal invite link
router.post('/invite-link', userAuth, async (req, res) => {
  try {
    const me = req.user.userId;
    const snap = await invitesRef()
      .where('inviterUserId', '==', me)
      .where('status', '==', 'active')
      .limit(1)
      .get();
    if (!snap.empty) {
      const token = snap.docs[0].id;
      return res.json({ token, path: `/invite/${token}` });
    }
    const token = crypto.randomBytes(16).toString('hex'); // 128-bit
    await invitesRef().doc(token).set({
      token,
      inviterUserId: me,
      createdAt: new Date(),
      status: 'active',
      redeemedBy: [],
    });
    res.json({ token, path: `/invite/${token}` });
  } catch (error) {
    console.error('Error creating invite link:', error);
    res.status(500).json({ error: 'Failed to create invite link' });
  }
});

// POST /api/friends/invite-link/reset — revoke the old link, mint a new one
router.post('/invite-link/reset', userAuth, async (req, res) => {
  try {
    const me = req.user.userId;
    const snap = await invitesRef()
      .where('inviterUserId', '==', me)
      .where('status', '==', 'active')
      .get();
    const batch = db.batch();
    snap.forEach((doc) => batch.update(doc.ref, { status: 'revoked' }));
    await batch.commit();
    const token = crypto.randomBytes(16).toString('hex');
    await invitesRef().doc(token).set({
      token,
      inviterUserId: me,
      createdAt: new Date(),
      status: 'active',
      redeemedBy: [],
    });
    res.json({ token, path: `/invite/${token}` });
  } catch (error) {
    console.error('Error resetting invite link:', error);
    res.status(500).json({ error: 'Failed to reset invite link' });
  }
});

// GET /api/friends/invite/:token — PUBLIC landing data: the inviter's
// first name and nothing else.
router.get('/invite/:token', inviteGuessLimiter, inviteLookupLimiter, async (req, res) => {
  try {
    const doc = await invitesRef().doc(req.params.token).get();
    if (!doc.exists || doc.data().status !== 'active') {
      return res.status(404).json({ error: 'Invite not found' });
    }
    const inviter = await userData(doc.data().inviterUserId);
    res.json({ inviterFirstName: firstName(inviter && inviter.name) });
  } catch (error) {
    console.error('Error reading invite:', error);
    res.status(500).json({ error: 'Failed to read invite' });
  }
});

// POST /api/friends/invite/:token/request — ask the inviter to connect.
// The link is the pre-approval to ASK; the connection exists only when
// the inviter accepts.
router.post('/invite/:token/request', userAuth, inviteGuessLimiter, requestLimiter, async (req, res) => {
  try {
    const me = req.user.userId;
    const doc = await invitesRef().doc(req.params.token).get();
    if (!doc.exists || doc.data().status !== 'active') {
      return res.status(404).json({ error: 'Invite not found' });
    }
    const inviterId = doc.data().inviterUserId;
    if (inviterId === me) {
      return res.status(400).json({ error: 'That is your own invite link' });
    }
    if (await blockedEitherWay(me, inviterId)) {
      return res.status(403).json({ error: 'This connection is not available' });
    }
    if (await areFriends(me, inviterId)) {
      return res.json({ status: 'connected' });
    }
    const existing = await requestsRef(inviterId).doc(me).get();
    if (!existing.exists) {
      await requestsRef(inviterId).doc(me).set({
        requesterUserId: me,
        createdAt: new Date(),
        source: 'invite',
      });
      await doc.ref.update({
        redeemedBy: FieldValue.arrayUnion(me),
      }).catch(() => { /* redeemedBy is bookkeeping only */ });
    }
    const inviter = await userData(inviterId);
    res.json({ status: 'requested', inviterFirstName: firstName(inviter && inviter.name) });
  } catch (error) {
    console.error('Error requesting connection:', error);
    res.status(500).json({ error: 'Failed to send request' });
  }
});

// GET /api/friends/requests — connection requests waiting for me.
// Each payload is the requester's first name, source, and time — the
// requester's code is the handle the accept/decline calls take.
router.get('/requests', userAuth, async (req, res) => {
  try {
    const me = req.user.userId;
    const snap = await requestsRef(me).orderBy('createdAt', 'desc').get();
    const requests = [];
    for (const doc of snap.docs) {
      const data = await userData(doc.id);
      requests.push({
        requestId: friendCode(me, doc.id),
        firstName: firstName(data && data.name),
        source: doc.data().source || 'invite',
        createdAt: doc.data().createdAt?.toDate?.()?.toISOString?.() || null,
      });
    }
    res.json({ requests });
  } catch (error) {
    console.error('Error listing requests:', error);
    res.status(500).json({ error: 'Failed to list requests' });
  }
});

// POST /api/friends/requests/:id/accept — write the mirrored pair.
router.post('/requests/:id/accept', userAuth, async (req, res) => {
  try {
    const me = req.user.userId;
    const otherId = await requesterFromCode(me, req.params.id);
    const requestDoc = otherId && await requestsRef(me).doc(otherId).get();
    if (!requestDoc || !requestDoc.exists) {
      return res.status(404).json({ error: 'Request not found' });
    }
    if (await blockedEitherWay(me, otherId)) {
      return res.status(403).json({ error: 'This connection is not available' });
    }
    await writeConnection(me, otherId, requestDoc.data().source || 'invite');
    res.json({ status: 'connected' });
  } catch (error) {
    console.error('Error accepting request:', error);
    res.status(500).json({ error: 'Failed to accept request' });
  }
});

// POST /api/friends/requests/:id/decline
router.post('/requests/:id/decline', userAuth, async (req, res) => {
  try {
    const me = req.user.userId;
    const otherId = await requesterFromCode(me, req.params.id);
    if (otherId) await requestsRef(me).doc(otherId).delete();
    res.json({ status: 'declined' });
  } catch (error) {
    console.error('Error declining request:', error);
    res.status(500).json({ error: 'Failed to decline request' });
  }
});

// GET /api/friends — my friends. Name + connection facts always; taste
// fields once that friend shares (see sharesWithFriends).
router.get('/', userAuth, async (req, res) => {
  try {
    const me = req.user.userId;
    const snap = await friendsRef(me).orderBy('connectedAt', 'desc').get();
    const friends = [];
    for (const doc of snap.docs) {
      const data = await userData(doc.id);
      if (!data) continue; // account gone — skip the dangling connection
      const sharing = sharesWithFriends(data);
      friends.push({
        friendUserId: friendCode(me, doc.id), // a code, not the account ID
        name: data.name || 'Friend',
        connectedAt: doc.data().connectedAt?.toDate?.()?.toISOString?.() || null,
        source: doc.data().source || 'invite',
        sharing,
        ...(sharing ? tasteFields(data) : { wineType: null, profileLabel: null }),
      });
    }
    res.json({ friends });
  } catch (error) {
    console.error('Error listing friends:', error);
    res.status(500).json({ error: 'Failed to list friends' });
  }
});

// GET /api/friends/:friendId/shared — a connected friend's shared
// wines, read live from their pairing_history, so removing a friend or a
// wine takes effect immediately. Wines they passed on are left out.
router.get('/:friendId/shared', userAuth, async (req, res) => {
  try {
    const me = req.user.userId;
    const isMe = req.params.friendId === 'me'; // "See what friends see"
    const friendId = isMe ? me : await friendFromCode(me, req.params.friendId);
    if (!friendId) {
      return res.status(403).json({ error: 'You are not connected with this person' });
    }
    const data = await userData(friendId);
    if (!data) return res.status(404).json({ error: 'Friend not found' });
    if (!isMe && !sharesWithFriends(data)) {
      return res.json({ sharing: false, name: data.name || 'Friend' });
    }
    const snap = await userRef(friendId)
      .collection('pairing_history')
      .orderBy('saved_at', 'desc')
      .limit(100)
      .get();
    const saves = [];
    snap.forEach((doc) => {
      const d = doc.data();
      if (d.rating === 'pass') return; // not one they'd want bought or poured
      saves.push({
        rating: d.rating === 'cellar' || d.rating === 'pour' ? d.rating : null,
        wineName: d.wineName || '',
        restaurantName: d.restaurantName || '',
        wineType: d.wineType || '',
        savedAt: d.saved_at?.toDate?.()?.toISOString?.() || null,
      });
    });
    res.json({
      sharing: true,
      name: data.name || 'Friend',
      ...tasteFields(data),
      saves,
    });
  } catch (error) {
    console.error('Error reading shared wines:', error);
    res.status(500).json({ error: 'Failed to read shared wines' });
  }
});

// DELETE /api/friends/:friendId — remove the connection, both sides.
router.delete('/:friendId', userAuth, async (req, res) => {
  try {
    const me = req.user.userId;
    const friendId = await friendFromCode(me, req.params.friendId);
    if (!friendId) return res.status(404).json({ error: 'Friend not found' });
    const batch = db.batch();
    batch.delete(friendsRef(me).doc(friendId));
    batch.delete(friendsRef(friendId).doc(me));
    await batch.commit();
    res.json({ status: 'removed' });
  } catch (error) {
    console.error('Error removing friend:', error);
    res.status(500).json({ error: 'Failed to remove friend' });
  }
});

// POST /api/friends/:friendId/block — remove both sides, drop pending
// requests, and record the block so a fresh link tap cannot re-request.
router.post('/:friendId/block', userAuth, async (req, res) => {
  try {
    const me = req.user.userId;
    const friendId = await friendFromCode(me, req.params.friendId);
    if (!friendId) return res.status(404).json({ error: 'Friend not found' });
    const batch = db.batch();
    batch.delete(friendsRef(me).doc(friendId));
    batch.delete(friendsRef(friendId).doc(me));
    batch.delete(requestsRef(me).doc(friendId));
    batch.delete(requestsRef(friendId).doc(me));
    batch.set(blockedRef(me).doc(friendId), {
      blockedUserId: friendId,
      createdAt: new Date(),
    });
    await batch.commit();
    res.json({ status: 'blocked' });
  } catch (error) {
    console.error('Error blocking:', error);
    res.status(500).json({ error: 'Failed to block' });
  }
});

// --- Table Mode hook: "Stay connected?" -------------------------------
// Authenticated by the table participant credentials (same scheme as
// routes/tables.js), because the caller is at a table, not holding a
// friend handle. Both participants must be signed-in accounts. A tap
// sends a connection request with source 'table'; if the other person
// has already tapped, the second tap accepts — mutual tap connects.
function hashSecret(secret) {
  return crypto.createHash('sha256').update(String(secret)).digest('hex');
}
function secretMatches(storedHash, secret) {
  if (!storedHash || !secret) return false;
  const a = Buffer.from(storedHash, 'hex');
  const b = Buffer.from(hashSecret(secret), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

router.post('/table-request', requestLimiter, async (req, res) => {
  try {
    const code = String(req.body?.code || '').toUpperCase();
    const targetParticipantId = req.body?.targetParticipantId;
    const myParticipantId = req.headers['x-table-participant'];
    const mySecret = req.headers['x-table-secret'];
    if (!code || !targetParticipantId || !myParticipantId || !mySecret) {
      return res.status(400).json({ error: 'Table credentials are required' });
    }
    const sessionDoc = await db.collection('tableSessions').doc(code).get();
    if (!sessionDoc.exists) return res.status(404).json({ error: 'Table not found' });
    const partsRef = sessionDoc.ref.collection('participants');
    const [myDoc, targetDoc] = await Promise.all([
      partsRef.doc(String(myParticipantId)).get(),
      partsRef.doc(String(targetParticipantId)).get(),
    ]);
    if (!myDoc.exists || !secretMatches(myDoc.data().secretHash, mySecret)) {
      return res.status(403).json({ error: 'Not a participant at this table' });
    }
    if (!targetDoc.exists) return res.status(404).json({ error: 'That seat is empty' });
    const me = myDoc.data().userId;
    const other = targetDoc.data().userId;
    if (!me || !other) {
      return res.status(400).json({ error: 'Both people need to be signed in to connect' });
    }
    if (me === other) return res.status(400).json({ error: 'That is your own seat' });
    if (await blockedEitherWay(me, other)) {
      return res.status(403).json({ error: 'This connection is not available' });
    }
    if (await areFriends(me, other)) return res.json({ status: 'connected' });
    // The other person already tapped — this tap accepts.
    const reverse = await requestsRef(me).doc(other).get();
    if (reverse.exists) {
      await writeConnection(me, other, 'table');
      return res.json({ status: 'connected' });
    }
    const existing = await requestsRef(other).doc(me).get();
    if (!existing.exists) {
      await requestsRef(other).doc(me).set({
        requesterUserId: me,
        createdAt: new Date(),
        source: 'table',
      });
    }
    res.json({ status: 'requested' });
  } catch (error) {
    console.error('Error sending table connection request:', error);
    res.status(500).json({ error: 'Failed to send request' });
  }
});

module.exports = router;
