const express = require('express');
const router = express.Router();
const { db, auth } = require('../firebase');
const jwt = require('jsonwebtoken');
const twilio = require('twilio');
const { userAuth } = require('../middleware/userAuth');
const { rateLimit } = require('../middleware/rateLimit');

// Initialize Twilio client only if credentials are provided
let twilioClient = null;
if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_ACCOUNT_SID !== 'your_twilio_account_sid') {
  twilioClient = twilio(
    process.env.TWILIO_ACCOUNT_SID,
    process.env.TWILIO_AUTH_TOKEN
  );
}

// Verification codes live in Firestore (Phase 0 Batch 1, item 6) — the
// previous process-global object vanished on every restart and would
// have broken silently if the backend ever ran two instances. One doc
// per phone number in the 'verificationCodes' collection:
// { code, expiresAt (ms epoch), attempts, createdAt }.
const verificationCodesRef = () => db.collection('verificationCodes');

// Rate limits for the sensitive auth endpoints (Phase 0.5)
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });
const sendCodeLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 5, keyByPhone: true });
const verifyLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, keyByPhone: true });

// Quiz profiles and scoring matrix live in utils/quizData.js (shared
// with the frontend's adaptive quiz through a generated copy).
const { scoreQuizAnswers, validateQuizAnswers, currentProfileName } = require('../utils/quizData');

const quizScoreLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });

// POST /api/auth/login
// Beta login — phone + name only, no code verification
router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { phoneNumber, name } = req.body;

    if (!phoneNumber) {
      return res.status(400).json({ error: 'Phone number is required' });
    }

    const userRef = db.collection('users').doc(phoneNumber);
    const userDoc = await userRef.get();

    let resolvedName = name;
    if (!userDoc.exists) {
      if (!name) {
        return res.status(400).json({ error: 'Name is required for new users' });
      }
      await userRef.set({
        phoneNumber,
        name,
        savedPreferences: [],
        wineHistory: [],
        createdAt: new Date(),
      });
    } else {
      resolvedName = userDoc.data().name || name || '';
    }

    const userId = phoneNumber;
    const isPortalAdmin = userDoc.exists && userDoc.data().isPortalAdmin === true;
    const token = jwt.sign(
      { userId, phoneNumber },
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.json({ message: 'Logged in', token, userId, phoneNumber, name: resolvedName, isPortalAdmin });
  } catch (error) {
    console.error('Error during login:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

// POST /api/auth/send-verification
// Sends an SMS verification code to the user's phone
router.post('/send-verification', sendCodeLimiter, async (req, res) => {
  try {
    const { phoneNumber } = req.body;

    if (!phoneNumber) {
      return res.status(400).json({ error: 'Phone number is required' });
    }

    // Fail closed whenever Twilio is not configured: without a real SMS
    // channel there is no safe way to deliver a code, and a fixed fallback
    // code would work for every account. The fixed test code is available
    // only when ALLOW_DEV_VERIFICATION_CODE=true is set explicitly (local
    // development) — never by default, and never inferred from NODE_ENV.
    const devCodeAllowed = process.env.ALLOW_DEV_VERIFICATION_CODE === 'true';
    if (!twilioClient && !devCodeAllowed) {
      return res.status(500).json({ error: 'Verification is not configured' });
    }

    // Generate a 6-digit verification code
    const code = twilioClient
      ? Math.floor(100000 + Math.random() * 900000).toString()
      : '123456';

    // Store the code (expires in 10 minutes, max 5 attempts)
    await verificationCodesRef().doc(phoneNumber).set({
      code,
      expiresAt: Date.now() + 10 * 60 * 1000,
      attempts: 0,
      createdAt: new Date(),
    });

    // Send SMS via Twilio (if configured). Codes are never written to logs.
    if (twilioClient) {
      await twilioClient.messages.create({
        body: `Your SipSync verification code is: ${code}`,
        from: process.env.TWILIO_PHONE_NUMBER,
        to: phoneNumber,
      });
    }

    res.json({
      message: 'Verification code sent',
      phoneNumber,
    });
  } catch (error) {
    console.error('Error sending verification:', error);
    res.status(500).json({ error: 'Failed to send verification code' });
  }
});

// POST /api/auth/verify
// Verifies the code and creates/logs in the user
router.post('/verify', verifyLimiter, async (req, res) => {
  try {
    const { phoneNumber, code, name } = req.body;

    if (!phoneNumber || !code) {
      return res.status(400).json({ error: 'Phone number and code are required' });
    }

    // Check if code is valid and not expired. Codes are never written to logs.
    const codeDoc = await verificationCodesRef().doc(phoneNumber).get();
    const storedData = codeDoc.exists ? codeDoc.data() : null;

    if (!storedData || storedData.expiresAt < Date.now()) {
      return res.status(401).json({ error: 'Invalid or expired verification code' });
    }

    if (storedData.code !== code) {
      const attempts = (storedData.attempts || 0) + 1;
      if (attempts >= 5) {
        await codeDoc.ref.delete();
        return res.status(401).json({ error: 'Too many incorrect attempts. Please request a new code.' });
      }
      await codeDoc.ref.update({ attempts });
      return res.status(401).json({ error: 'Invalid or expired verification code' });
    }

    // Remove used code
    await codeDoc.ref.delete();

    // Check if user exists in Firestore
    const userRef = db.collection('users').doc(phoneNumber);
    const userDoc = await userRef.get();

    let userId;
    if (!userDoc.exists) {
      // Create new user
      if (!name) {
        return res.status(400).json({ error: 'Name is required for new users' });
      }

      await userRef.set({
        phoneNumber,
        name,
        savedPreferences: [],
        wineHistory: [],
        createdAt: new Date(),
      });

      userId = phoneNumber;
    } else {
      userId = phoneNumber;
    }

    // Generate JWT token
    const token = jwt.sign(
      { userId, phoneNumber },
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.json({
      message: 'User verified and logged in',
      token,
      userId,
      phoneNumber,
    });
  } catch (error) {
    console.error('Error verifying code:', error.message || error);
    console.error('Full error:', error);
    res.status(500).json({ error: 'Failed to verify code' });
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
    const { name, savedPreferences, customProfiles, quizProfile, friendSharing } = req.body;

    const userRef = db.collection('users').doc(userId);
    const updateData = {};

    if (name) updateData.name = name;
    if (savedPreferences) updateData.savedPreferences = savedPreferences;
    if (customProfiles !== undefined) updateData.customProfiles = customProfiles;
    if (quizProfile !== undefined) updateData.quizProfile = quizProfile;
    // Phase 2 Friends: one global sharing toggle, off by default.
    if (friendSharing !== undefined) updateData.friendSharing = friendSharing === true;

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
    res.status(500).json({ error: 'Failed to get pairing history' });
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
      priceRange: { min: 0, max: 1000 }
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

      console.log(`[QUIZ] Quiz submitted successfully for user: ${userId}, Profile: ${winningProfile.name}`);

      res.json({
        profile: winningProfile.name,
        profileId: winningProfile.id,
        wineType: winningProfile.wineType,
        characteristics: winningProfile.characteristics,
        preferences: preferencesData
      });
    } catch (updateError) {
      console.error(`[QUIZ] Error saving quiz to user ${userId}:`, updateError.message);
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
      priceRange: { min: 0, max: 1000 }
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
