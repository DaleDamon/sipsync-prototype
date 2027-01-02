const express = require('express');
const router = express.Router();
const { cleanName } = require('../utils/names');
const { db, auth } = require('../firebase');
const { userAuth, forgetAccount } = require('../middleware/userAuth');
const { rateLimit } = require('../middleware/rateLimit');
const { normalizePhone, toE164, accountIdsFor } = require('../utils/phone');
const { sendCode, checkCode } = require('../utils/phoneVerify');
const { deleteAccount } = require('../utils/deleteAccount');
const { signUserToken, needsRenewal, signSignupToken, readSignupToken } = require('../utils/userTokens');

// Limits on the sign-in steps. Each text costs money, so sending is
// limited per phone, per address (generous: a restaurant's guests share
// one), and for the whole site per day.
const HOUR = 60 * 60 * 1000;
const byPhone = (req) => req.phone;

// Runs first, so a mistyped number never uses up a limit.
function needPhone(req, res, next) {
  req.phone = normalizePhone(req.body && req.body.phoneNumber);
  if (!req.phone) return res.status(400).json({ error: 'Enter a 10-digit US phone number.' });
  return next();
}
const sendLimits = [
  rateLimit({ windowMs: HOUR, max: 5, keyBy: byPhone, message: 'Too many codes sent to this number. Please try again in an hour.' }),
  rateLimit({ windowMs: HOUR, max: 30 }),
  rateLimit({ windowMs: 24 * HOUR, max: 500, keyBy: () => 'all', message: "We can't send more codes right now. Please try again tomorrow." }),
];
const checkLimits = [
  rateLimit({ windowMs: HOUR / 4, max: 10, keyBy: byPhone, message: 'Too many tries. Please wait 15 minutes.' }),
  rateLimit({ windowMs: HOUR / 4, max: 60 }),
];

// Quiz profiles and scoring matrix live in utils/quizData.js (shared
// with the frontend's adaptive quiz through a generated copy).
const { scoreQuizAnswers, validateQuizAnswers, currentProfileName } = require('../utils/quizData');

const quizScoreLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });

// The account for a phone, whichever way its number was first typed.
async function findAccount(ten) {
  const refs = accountIdsFor(ten).map(id => db.collection('users').doc(id));
  const found = (await db.getAll(...refs)).filter(doc => doc.exists);
  if (found.length > 1) console.warn(`[AUTH] ${found.length} accounts share one phone; using the first`);
  return found[0] || null;
}

// The Terms the person agreed to, by the date printed on them, and when.
// Null when the page sent none (one left open from before).
function termsAgreed(version) {
  return /^\d{4}-\d{2}-\d{2}$/.test(version || '') ? { termsVersion: version, termsAgreedAt: new Date() } : null;
}

function signedIn(res, userId, ten, data) {
  res.json({
    token: signUserToken({ userId, phoneNumber: ten }),
    userId,
    phoneNumber: ten,
    name: data.name || '',
    isPortalAdmin: data.isPortalAdmin === true,
  });
}

const UNAVAILABLE = "Sign-in isn't available right now. Please try again in a few minutes.";

const SEND_ERRORS = {
  bad_number: [400, "That number can't get texts. Check it, or try a mobile number."],
  too_many: [429, 'Too many codes sent to this number. Please wait 10 minutes.'],
  blocked: [400, "We can't text that number. SipSync works with US mobile numbers."],
  unavailable: [503, UNAVAILABLE],
};

const CHECK_ERRORS = {
  wrong: [401, "That code isn't right. Check the text and try again."],
  expired: [401, 'That code has expired. Send a new one.'],
  too_many: [429, 'Too many tries. Please wait 10 minutes, then send a new code.'],
  unavailable: [503, UNAVAILABLE],
};

// The old sign-in took any number without checking it. A page left open
// from before still calls this address, so tell it what to do.
router.post('/login', (req, res) => {
  res.status(410).json({ error: 'SipSync has been updated. Refresh this page to sign in.' });
});

// POST /api/auth/send-verification { phoneNumber }
// Texts a code. Says nothing about whether the number has an account.
router.post('/send-verification', needPhone, ...sendLimits, async (req, res) => {
  const outcome = await sendCode(toE164(req.phone));
  if (outcome === 'sent') return res.json({ sent: true });
  const [status, error] = SEND_ERRORS[outcome];
  return res.status(status).json({ error });
});

// POST /api/auth/verify { phoneNumber, code }
// Signs in, or for a new number returns a sign-up token and asks for a name.
router.post('/verify', needPhone, ...checkLimits, async (req, res) => {
  try {
    const ten = req.phone;
    const code = String((req.body && req.body.code) || '').replace(/\s/g, '');
    if (!/^\d{4,10}$/.test(code)) return res.status(400).json({ error: 'Enter the code from the text.' });

    const outcome = await checkCode(toE164(ten), code);
    if (outcome !== 'approved') {
      const [status, error] = CHECK_ERRORS[outcome];
      return res.status(status).json({ error, expired: outcome === 'expired' });
    }

    const account = await findAccount(ten);
    if (!account) return res.json({ needsName: true, signupToken: signSignupToken(ten) });
    const agreed = termsAgreed(req.body.termsVersion);
    if (agreed && account.data().termsVersion !== agreed.termsVersion) await db.collection('users').doc(account.id).update(agreed);
    return signedIn(res, account.id, ten, account.data());
  } catch (error) {
    console.error('Error verifying code:', error.message);
    return res.status(500).json({ error: UNAVAILABLE });
  }
});

// POST /api/auth/complete-signup { signupToken, name }
router.post('/complete-signup', rateLimit({ windowMs: HOUR / 4, max: 60 }), async (req, res) => {
  const { signupToken, name } = req.body || {};
  let ten;
  try {
    ten = readSignupToken(signupToken);
  } catch (error) {
    return res.status(401).json({ error: 'That took a while, so please start again with a new code.', expired: true });
  }
  const newName = cleanName(name);
  if (!newName) return res.status(400).json({ error: 'Enter your name.' });
  try {
    // A second tap, or a second tab, signs in to the account just made.
    const existing = await findAccount(ten);
    if (existing) return signedIn(res, existing.id, ten, existing.data());
    const data = { phoneNumber: ten, name: newName, savedPreferences: [], wineHistory: [], createdAt: new Date(), ...termsAgreed(req.body.termsVersion) };
    await db.collection('users').doc(ten).set(data);
    return signedIn(res, ten, ten, data);
  } catch (error) {
    console.error('Error completing sign-up:', error.message);
    return res.status(500).json({ error: UNAVAILABLE });
  }
});

// POST /api/auth/refresh
// Called when the app opens. Renews the sign-in at most once a day, so it
// ends only after SESSION_DAYS without a visit. A deleted account is not
// renewed.
router.post('/refresh', userAuth, async (req, res) => {
  try {
    const doc = await db.collection('users').doc(req.user.userId).get();
    if (!doc.exists) return res.status(401).json({ error: 'Account not found' });
    if (!needsRenewal(req.userToken)) return res.json({ token: null });
    return res.json({ token: signUserToken(req.user) });
  } catch (error) {
    console.error('Error renewing sign-in:', error.message);
    return res.status(500).json({ error: 'Failed to renew sign-in' });
  }
});

// POST /api/auth/accept-terms { termsVersion }
// For people already signed in when the Terms change.
router.post('/accept-terms', userAuth, async (req, res) => {
  const agreed = termsAgreed(req.body && req.body.termsVersion);
  if (!agreed) return res.status(400).json({ error: 'Which terms?' });
  try {
    await db.collection('users').doc(req.user.userId).update(agreed);
    return res.json({ ok: true });
  } catch (error) {
    console.error('Error saving agreement:', error.message);
    return res.status(500).json({ error: "We couldn't save that. Please try again." });
  }
});

// DELETE /api/auth/account
// Deletes the signed-in person's account and data, for good.
router.delete('/account', rateLimit({ windowMs: HOUR, max: 20 }), userAuth, async (req, res) => {
  try {
    const doc = await db.collection('users').doc(req.user.userId).get();
    if (doc.exists && doc.data().isPortalAdmin === true) {
      return res.status(409).json({ error: "This account manages SipSync, so it can't be deleted here." });
    }
    await deleteAccount(db, req.user.userId);
    forgetAccount(req.user.userId);
    console.log('[ACCOUNT] An account was deleted at its owner\'s request');
    return res.json({ deleted: true });
  } catch (error) {
    console.error('Error deleting account:', error.message);
    return res.status(500).json({ error: "We couldn't finish deleting your account. Please try again, or email contact@sipsync.tech." });
  }
});

// GET /api/auth/user/:userId
// Get user profile
router.get('/user/:userId', userAuth, async (req, res) => {
  try {
    const { userId } = req.params;

    const userDoc = await db.collection('users').doc(userId).get();

    if (!userDoc.exists) {
      return res.status(404).json({ error: 'User not found' });
    }

    const data = userDoc.data();
    res.json({
      userId,
      ...data,
      ...(data.quizProfile ? { quizProfile: currentProfileName(data.quizProfile) } : {}),
    });
  } catch (error) {
    console.error('Error getting user:', error);
    res.status(500).json({ error: 'Failed to get user' });
  }
});

// PUT /api/auth/user/:userId
// Update user preferences
router.put('/user/:userId', userAuth, async (req, res) => {
  try {
    const { userId } = req.params;
    const { name, savedPreferences, customProfiles, quizProfile } = req.body;

    const userRef = db.collection('users').doc(userId);
    const updateData = {};

    if (name !== undefined) {
      updateData.name = cleanName(name);
      if (!updateData.name) return res.status(400).json({ error: 'Enter your name.' });
    }
    if (savedPreferences) updateData.savedPreferences = savedPreferences;
    if (customProfiles !== undefined) {
      const named = Array.isArray(customProfiles)
        ? customProfiles.map((p) => p && typeof p === 'object' && { ...p, name: cleanName(p.name) }) : [null];
      if (named.some((p) => !p?.name)) return res.status(400).json({ error: 'Give each profile a name.' });
      updateData.customProfiles = named;
    }
    // The name of the profile in use, so it is cleaned the same way.
    if (quizProfile !== undefined) updateData.quizProfile = cleanName(quizProfile) || null;

    if (Object.keys(updateData).length === 0) {
      return res.json({ message: 'Nothing to update', user: { userId } });
    }

    await userRef.update(updateData);

    const updatedDoc = await userRef.get();

    res.json({
      message: 'User updated successfully',
      user: {
        userId,
        ...updatedDoc.data(),
      },
    });
  } catch (error) {
    console.error('Error updating user:', error);
    res.status(500).json({ error: 'Failed to update user' });
  }
});

// GET /api/auth/user/:userId/pairing-history
// Get user's pairing history
router.get('/user/:userId/pairing-history', userAuth, async (req, res) => {
  try {
    const { userId } = req.params;
    const limit = parseInt(req.query.limit) || 20;

    const pairingHistorySnapshot = await db
      .collection('users')
      .doc(userId)
      .collection('pairing_history')
      .orderBy('saved_at', 'desc')
      .limit(limit)
      .get();

    const pairingHistory = [];
    pairingHistorySnapshot.forEach((doc) => {
      pairingHistory.push({
        historyId: doc.id,
        ...doc.data(),
        saved_at: doc.data().saved_at?.toDate?.() || new Date(doc.data().saved_at)
      });
    });

    res.json({
      userId,
      pairingHistory,
      count: pairingHistory.length
    });
  } catch (error) {
    console.error('Error getting pairing history:', error);
    res.status(500).json({ error: 'Failed to get saved wines' });
  }
});

// GET /api/auth/user/:userId/visited-restaurants
// Get unique restaurants user has saved pairings from
router.get('/user/:userId/visited-restaurants', userAuth, async (req, res) => {
  try {
    const { userId } = req.params;

    const pairingHistorySnapshot = await db
      .collection('users')
      .doc(userId)
      .collection('pairing_history')
      .orderBy('saved_at', 'desc')
      .get();

    // Group by restaurantId and keep most recent entry
    const restaurantMap = new Map();
    pairingHistorySnapshot.forEach((doc) => {
      const data = doc.data();
      if (data.restaurantId && !restaurantMap.has(data.restaurantId)) {
        restaurantMap.set(data.restaurantId, {
          restaurantId: data.restaurantId,
          restaurantName: data.restaurantName,
          lastVisit: data.saved_at?.toDate?.() || new Date(data.saved_at),
          pairingCount: 0
        });
      }
    });

    // Count pairings per restaurant
    pairingHistorySnapshot.forEach((doc) => {
      const data = doc.data();
      if (restaurantMap.has(data.restaurantId)) {
        const restaurant = restaurantMap.get(data.restaurantId);
        restaurant.pairingCount++;
      }
    });

    // Convert to array and sort by lastVisit descending
    const visitedRestaurants = Array.from(restaurantMap.values())
      .sort((a, b) => b.lastVisit - a.lastVisit);

    // Fetch restaurant details from restaurants collection
    const enrichedRestaurants = await Promise.all(
      visitedRestaurants.map(async (rest) => {
        try {
          const restaurantDoc = await db.collection('restaurants').doc(rest.restaurantId).get();
          if (restaurantDoc.exists) {
            return {
              ...rest,
              city: restaurantDoc.data().city || '',
              wineCount: restaurantDoc.data().wineCount || 0
            };
          }
          return rest;
        } catch (err) {
          return rest;
        }
      })
    );

    res.json({
      userId,
      visitedRestaurants: enrichedRestaurants,
      count: enrichedRestaurants.length
    });
  } catch (error) {
    console.error('Error getting visited restaurants:', error);
    res.status(500).json({ error: 'Failed to get visited restaurants' });
  }
});

// POST /api/auth/quiz/submit
// Submit quiz answers and calculate wine preference profile
router.post('/quiz/submit', userAuth, async (req, res) => {
  try {
    const { userId, answers } = req.body;

    if (!userId) {
      return res.status(400).json({ error: 'User ID is required' });
    }
    const answersError = validateQuizAnswers(answers);
    if (answersError) {
      return res.status(400).json({ error: answersError });
    }

    // Score the answers (shared with the anonymous /quiz/score route)
    const winningProfile = scoreQuizAnswers(answers);


    // Save quiz result to user document
    const userRef = db.collection('users').doc(userId);
    const preferencesData = {
      wineType: winningProfile.wineType,
      acidity: winningProfile.characteristics.acidity,
      tannins: winningProfile.characteristics.tannins,
      bodyWeight: winningProfile.characteristics.bodyWeight,
      sweetness: winningProfile.characteristics.sweetness,
      flavorNotes: winningProfile.characteristics.flavorNotes,
      dimensions: winningProfile.dimensions,
      priceRange: { min: 0, max: null }
    };

    try {
      const completedAt = new Date();
      // Preserve history before overwriting current result
      await userRef.collection('quiz_history').add({
        profileId: winningProfile.id,
        profile: winningProfile.name,
        answers,
        preferences: preferencesData,
        completedAt,
      });

      await userRef.set({
        quizProfile: winningProfile.name,
        quizCompletedAt: completedAt,
        quizAnswers: answers,
        savedPreferences: [preferencesData]
      }, { merge: true });

      console.log(`[QUIZ] Quiz saved. Profile: ${winningProfile.name}`);

      res.json({
        profile: winningProfile.name,
        profileId: winningProfile.id,
        wineType: winningProfile.wineType,
        characteristics: winningProfile.characteristics,
        preferences: preferencesData
      });
    } catch (updateError) {
      console.error('[QUIZ] Error saving quiz:', updateError.message);
      throw updateError;
    }
  } catch (error) {
    console.error('Error submitting quiz:', error.message || error);
    res.status(500).json({
      error: 'Failed to submit quiz'
    });
  }
});


// POST /api/auth/quiz/score
// Phase 1 item 5 (thin H9 slice): score a quiz for a signed-out visitor
// who arrived from a shared link. Returns the profile only — nothing is
// saved, no account is created, no user data is touched. Saving still
// requires sign-in; the client then submits the same answers to
// /quiz/submit, which persists them under the new account.
router.post('/quiz/score', quizScoreLimiter, async (req, res) => {
  try {
    const { answers } = req.body;

    const answersError = validateQuizAnswers(answers);
    if (answersError) {
      return res.status(400).json({ error: answersError });
    }

    const winningProfile = scoreQuizAnswers(answers);
    const preferencesData = {
      wineType: winningProfile.wineType,
      acidity: winningProfile.characteristics.acidity,
      tannins: winningProfile.characteristics.tannins,
      bodyWeight: winningProfile.characteristics.bodyWeight,
      sweetness: winningProfile.characteristics.sweetness,
      flavorNotes: winningProfile.characteristics.flavorNotes,
      dimensions: winningProfile.dimensions,
      priceRange: { min: 0, max: null }
    };

    res.json({
      profile: winningProfile.name,
      profileId: winningProfile.id,
      wineType: winningProfile.wineType,
      characteristics: winningProfile.characteristics,
      preferences: preferencesData
    });
  } catch (error) {
    console.error('Error scoring quiz:', error.message || error);
    res.status(500).json({ error: 'Failed to score quiz' });
  }
});

module.exports = router;
