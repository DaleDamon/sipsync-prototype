const express = require('express');
const router = express.Router();
const { db } = require('../firebase');
const { isAlcoholFree } = require('../utils/alcoholFree');
const { getWineDisplayName, calculateMatchScore, calculateMatchScoreDetailed, effectivePrice } = require('../utils/wineScoring');
const { getWineCache } = require('../utils/wineCache');
const { wineTypeOf } = require('../utils/wineTypes');
const { userAuth } = require('../middleware/userAuth');
const { readUserToken } = require('../utils/userTokens');
const { learnFrom } = require('../utils/learnedTaste');
const { adminAuth, superAdminAuth } = require('../middleware/adminAuth');

// The price a tie is settled by: the usual one, or the glass price for a wine
// sold only by the glass. A wine with no price goes last.
const menuPrice = (prefs, wine) => {
  const price = effectivePrice(prefs, wine);
  return Number.isFinite(price) ? price : (wine.glassPrice > 0 ? wine.glassPrice : Number.MAX_SAFE_INTEGER);
};

// Whose ratings to use, if any. Matching works without an account, so a
// missing or expired sign-in just means no ratings.
const signedInAs = (req) => {
  try { return readUserToken((req.headers.authorization || '').replace(/^Bearer /, '')).userId || null; } catch { return null; }
};

// How many wines one "Show more" request returns.
const PAGE = 48;

// Someone's saved wines that carry a rating. Every slider move searches
// again, so they're kept for a few minutes and dropped when a rating changes.
const RATED_FOR = 5 * 60 * 1000;
const ratedCache = new Map(); // userId -> { at, wines }
const forgetRated = (userId) => ratedCache.delete(String(userId));
async function ratedWines(userId) {
  if (!userId) return [];
  const kept = ratedCache.get(userId);
  if (kept && Date.now() - kept.at < RATED_FOR) return kept.wines;
  const snap = await db.collection('users').doc(userId).collection('pairing_history')
    .where('rating', 'in', ['pass', 'pour', 'cellar']).limit(200).get();
  const wines = snap.docs.map((doc) => doc.data());
  if (ratedCache.size > 2000) ratedCache.clear();
  ratedCache.set(userId, { at: Date.now(), wines });
  return wines;
}

// POST /api/pairings/find
// Find wine matches based on user preferences
router.post('/find', async (req, res) => {
  try {
    const { restaurantId, userPreferences } = req.body;

    if (!restaurantId || !userPreferences) {
      return res.status(400).json({ error: 'Restaurant ID and preferences are required' });
    }

    // Serve from the shared wine cache (H6): the direct subcollection read
    // cost ~2,000 Firestore reads per search on big lists; the cache holds
    // every field scoring needs and is invalidated on every wine write.
    const { winesByRestaurant } = await getWineCache(db);
    const wines = winesByRestaurant.get(restaurantId) || [];

    // A failed read costs the ratings, never the matches.
    const rated = await ratedWines(signedInAs(req)).catch(() => []);
    const learned = learnFrom(rated);

    // Calculate match scores (detailed form also carries the per-category
    // contributions, exposed as scoreBreakdown for a future reason line)
    const scoredWines = wines.map((wine) => {
      const { score, contributions } = calculateMatchScoreDetailed(userPreferences, wine);
      if (!learned) return { ...wine, matchScore: score, baseScore: score, scoreBreakdown: contributions };
      const { shift, note } = learned(wine);
      return {
        ...wine,
        matchScore: Math.min(1, Math.max(0, score + shift)),
        baseScore: score,
        ...(note ? { ratingNote: note } : {}),
        scoreBreakdown: contributions,
      };
    });

    // The wine type and by-the-glass choices.
    const rightKind = scoredWines.filter((wine) => {
      if (userPreferences.btgOnly && !wine.glassPrice) return false;
      if (userPreferences.wineType && userPreferences.wineType !== 'any') {
        return wineTypeOf(wine.type) === wineTypeOf(userPreferences.wineType);
      }
      return true;
    });
    // Budget hard filter (Dale's rule, 2026-12-18): a wine outside the
    // price range is never shown, the same as a wrong wine type. A
    // blank bound (null/NaN from an emptied input) means no limit.
    // Checks the same price the scorer checks, so a glass-only wine
    // (bottle price 0) still passes a bottle budget, as before.
    const inBudget = rightKind.filter((wine) => {
      const { min, max } = userPreferences.priceRange || {};
      const p = userPreferences.btgOnly && wine.glassPrice ? wine.glassPrice : (wine.price || 0);
      return !(Number.isFinite(min) && p < min) && !(Number.isFinite(max) && p > max);
    });

    // Best match % first, as shown on the card (82.7 and 83.3 are both
    // "83%"); ties go to the lowest effective price (Dale's rule,
    // 2026-12-02), then name, so ordering is fully deterministic.
    const byPrice = (a, b) =>
      (menuPrice(userPreferences, a) - menuPrice(userPreferences, b)) ||
      getWineDisplayName(a).localeCompare(getWineDisplayName(b));
    // At the same score, wines without alcohol follow the ones with it.
    const byMatch = (a, b) =>
      (Math.round(b.matchScore * 100) - Math.round(a.matchScore * 100))
      || (isAlcoholFree(a) - isAlcoholFree(b)) || byPrice(a, b);

    // With tastes: every wine that matches 60% or more, then the rest of the
    // list. Without any ("browse"): the whole list, lowest price first.
    const browse = req.body.browse === true;
    const isMatch = (wine) => browse || wine.baseScore >= 0.6;
    const matching = inBudget.filter(isMatch).sort(browse ? byPrice : byMatch);
    const ranked = [...matching, ...inBudget.filter((wine) => !isMatch(wine)).sort(byMatch)]
      .map(({ baseScore, ...wine }) => wine);
    const plain = ({ scoreBreakdown, ...wine }) => wine;
    const counts = {
      matchCount: matching.length,
      listCount: ranked.length,
      outsideBudget: rightKind.length - inBudget.length,
    };

    // "Show more" asks for the next stretch of the same ranking.
    const from = req.body.offset;
    if (Number.isInteger(from) && from >= 0) {
      return res.json({ restaurantId, wines: ranked.slice(from, from + PAGE).map(plain), ...counts });
    }

    // The next matches after the top 8, for the Server Card's "If it's out"
    // backup (a match within $10 of the chosen wine). Up to 40, without the
    // score breakdown, so the response stays small.
    const moreMatches = ranked.slice(8, Math.min(48, matching.length)).map(plain);
    const matchedWines = ranked.slice(0, Math.min(8, matching.length));
    console.log(`[PAIRINGS] restaurant=${restaurantId} matched=${matchedWines.length}`);

    res.json({
      restaurantId,
      userPreferences,
      matches: matchedWines,
      totalMatches: matchedWines.length,
      // Tells an empty result apart: none of this type on the list, or none
      // that fit the other choices.
      typeOnList: wines.some((w) => wineTypeOf(w.type) === wineTypeOf(userPreferences.wineType)),
      moreMatches,
      ...counts,
      ratingsUsed: learned ? rated.length : 0,
    });
  } catch (error) {
    console.error('Error finding pairings:', error);
    res.status(500).json({ error: 'Failed to find matching wines' });
  }
});

// POST /api/pairings/add-food-pairing
// Add a food pairing for a wine
router.post('/add-food-pairing', adminAuth, superAdminAuth, async (req, res) => {
  try {
    const { restaurantId, wineId, foodItemId, pairingScore, pairingReason } = req.body;

    if (!restaurantId || !wineId || !foodItemId) {
      return res.status(400).json({
        error: 'Restaurant ID, wine ID, and food item ID are required',
      });
    }

    const pairing = {
      wineId,
      foodItemId,
      pairingScore: pairingScore || 8,
      pairingReason: pairingReason || '',
      createdAt: new Date(),
    };

    const pairingRef = await db
      .collection('restaurants')
      .doc(restaurantId)
      .collection('pairings')
      .add(pairing);

    res.json({
      message: 'Food pairing added successfully',
      pairingId: pairingRef.id,
      pairing,
    });
  } catch (error) {
    console.error('Error adding pairing:', error);
    res.status(500).json({ error: 'Failed to add pairing' });
  }
});

// GET /api/pairings/restaurant/:restaurantId/wine/:wineId
// Get food pairings for a specific wine
router.get('/restaurant/:restaurantId/wine/:wineId', async (req, res) => {
  try {
    const { restaurantId, wineId } = req.params;

    const pairingsSnapshot = await db
      .collection('restaurants')
      .doc(restaurantId)
      .collection('pairings')
      .where('wineId', '==', wineId)
      .orderBy('pairingScore', 'desc')
      .get();

    const pairings = [];
    pairingsSnapshot.forEach((doc) => {
      pairings.push({
        pairingId: doc.id,
        ...doc.data(),
      });
    });

    res.json({
      restaurantId,
      wineId,
      pairings,
      count: pairings.length,
    });
  } catch (error) {
    console.error('Error getting pairings:', error);
    res.status(500).json({ error: 'Failed to get pairings' });
  }
});

// POST /api/pairings/save-pairing
// Save a pairing to user's history
router.post('/save-pairing', userAuth, async (req, res) => {
  try {
    const { userId, restaurantId, wineId, foodItemId, matchScore, wineName, restaurantName,
            wineType, acidity, tannins, bodyWeight, sweetnessLevel, price, glassPrice, region } = req.body;

    if (!userId || !restaurantId || !wineId) {
      return res.status(400).json({ error: 'userId, restaurantId, and wineId are required' });
    }

    // Dedupe: if this user already saved this wine at this restaurant,
    // return the existing entry instead of creating a duplicate document.
    const historyCollection = db
      .collection('users')
      .doc(userId)
      .collection('pairing_history');
    const existingSnapshot = await historyCollection
      .where('restaurantId', '==', restaurantId)
      .where('wineId', '==', wineId)
      .limit(1)
      .get();
    if (!existingSnapshot.empty) {
      const existingDoc = existingSnapshot.docs[0];
      const existing = existingDoc.data();
      return res.json({
        message: 'Pairing already saved',
        alreadySaved: true,
        pairingHistoryId: existingDoc.id,
        saved_at: existing.saved_at && existing.saved_at.toDate
          ? existing.saved_at.toDate()
          : existing.saved_at
      });
    }

    // Create pairing history entry in user's subcollection
    const pairingHistoryRef = await historyCollection
      .add({
        restaurantId,
        restaurantName: restaurantName || '',
        wineId,
        wineName: wineName || '',
        foodItemId: foodItemId || null,
        foodName: '',
        matchScore: matchScore || 0,
        wineType: wineType || '',
        acidity: acidity || '',
        tannins: tannins || '',
        bodyWeight: bodyWeight || '',
        sweetnessLevel: sweetnessLevel || '',
        price: price || 0,
        glassPrice: Number(glassPrice) || 0,
        region: region || '',
        saved_at: new Date(),
        notes: '',
        rating: ''
      });

    res.json({
      message: 'Pairing saved successfully',
      pairingHistoryId: pairingHistoryRef.id,
      saved_at: new Date()
    });
  } catch (error) {
    console.error('Error saving pairing:', error);
    res.status(500).json({ error: 'Failed to save wine' });
  }
});

// DELETE /api/pairings/save-pairing/:pairingId
// Remove one of the authenticated user's saved pairings. The document is
// addressed inside the token owner's own pairing_history subcollection
// (req.user.userId comes from the verified JWT), so a user can never
// reach — or delete — another user's saved pairing.
router.delete('/save-pairing/:pairingId', userAuth, async (req, res) => {
  try {
    const { pairingId } = req.params;
    const pairingRef = db
      .collection('users')
      .doc(req.user.userId)
      .collection('pairing_history')
      .doc(pairingId);

    const pairingDoc = await pairingRef.get();
    if (!pairingDoc.exists) {
      return res.status(404).json({ error: 'Saved wine not found' });
    }

    await pairingRef.delete();
    forgetRated(req.user.userId);
    res.json({ message: 'Pairing removed successfully', pairingHistoryId: pairingId });
  } catch (error) {
    console.error('Error removing pairing:', error);
    res.status(500).json({ error: 'Failed to remove wine' });
  }
});

// PATCH /api/pairings/rating
// Update the Pass/Pour/Cellar rating on a saved pairing
router.patch('/rating', userAuth, async (req, res) => {
  try {
    const { userId, pairingHistoryId, rating } = req.body;
    if (!userId || !pairingHistoryId || !rating) {
      return res.status(400).json({ error: 'userId, pairingHistoryId, and rating are required' });
    }
    if (!['pass', 'pour', 'cellar'].includes(rating)) {
      return res.status(400).json({ error: 'rating must be pass, pour, or cellar' });
    }
    await db.collection('users').doc(userId)
      .collection('pairing_history').doc(pairingHistoryId)
      .update({ rating });
    forgetRated(userId);
    res.json({ message: 'Rating saved' });
  } catch (err) {
    console.error('Error saving rating:', err);
    res.status(500).json({ error: 'Failed to save rating' });
  }
});

module.exports = router;
