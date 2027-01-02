const express = require('express');
const router = express.Router();
const { db } = require('../firebase');
const { calculateMatchScore, getWineDisplayName } = require('../utils/wineScoring');
const { getWineCache } = require('../utils/wineCache');
const { adminAuth } = require('../middleware/adminAuth');
const { userAuth } = require('../middleware/userAuth');
const { rateLimit } = require('../middleware/rateLimit');
const { FieldValue } = require('firebase-admin/firestore');
const { chicago, dayRange } = require('../utils/chicagoTime');
const { pct, activationFor, sourceTable, withoutTeam, actionTable, searchTable } = require('../utils/usageStats');
const { readUserToken } = require('../utils/userTokens');
const { hidePhones } = require('../utils/logPrivacy');
const crypto = require('crypto');

const millis = (t) => (t?.toDate ? t.toDate().getTime() : (t ? new Date(t).getTime() : null));

const rows = (snap, field = 'timestamp') => snap.docs.map((d) => ({ ...d.data(), at: millis(d.data()[field]) }));
const linksById = (snap) => Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
// Accounts whose use is ours, not a visitor's (utils/usageStats withoutTeam).
const teamIds = async () => new Set((await db.collection('users').where('excludeFromStats', '==', true).select().get()).docs.map((d) => d.id));

// Site-wide statistics read whole collections, so they are for admins only.

// ─── Trending page cache ───────────────────────────────────
const TRENDING_TTL_MS = 5 * 60 * 1000;
let trendingCache = { data: null, fetchedAt: null };

// GET /api/analytics/trending
// Combined endpoint for the Trending tab — reuses wine cache, single pairing_history scan, 5-min TTL
router.get('/trending', adminAuth, async (req, res) => {
  try {
    if (trendingCache.data && (Date.now() - trendingCache.fetchedAt) < TRENDING_TTL_MS) {
      return res.json(trendingCache.data);
    }

    // Two parallel Firestore reads: pairing_history scan + wine cache
    const [{ wines }, pairingSnap] = await Promise.all([
      getWineCache(db),
      db.collectionGroup('pairing_history').select(
        'wineName', 'restaurantName', 'acidity', 'tannins',
        'bodyWeight', 'sweetnessLevel', 'wineType'
      ).get(),
    ]);

    // Stats — derived from wine cache
    const winesByType = { red: 0, white: 0, rosé: 0, orange: 0, sparkling: 0, other: 0 };
    const restaurantIds = new Set();
    const cities = new Set();
    wines.forEach(w => {
      restaurantIds.add(w.restaurantId);
      if (w.restaurantCity) cities.add(w.restaurantCity);
      const t = (w.type || 'other').toLowerCase();
      if (t in winesByType) winesByType[t]++;
      else winesByType.other++;
    });

    const stats = {
      totalRestaurants: restaurantIds.size,
      totalWines: wines.length,
      totalWinesSaved: pairingSnap.size,
      totalCities: cities.size,
      winesByType,
    };

    // Popular-wines + preference-trends from one shared pairing_history scan
    const wineSelectionCount = {};
    const trends = {
      acidity:       { low: 0, medium: 0, high: 0 },
      tannins:       { low: 0, medium: 0, high: 0 },
      bodyWeight:    { light: 0, medium: 0, full: 0 },
      sweetnessLevel:{ dry: 0, medium: 0, sweet: 0 },
      wineTypes:     {},
    };
    let totalSelections = 0;

    pairingSnap.forEach(doc => {
      const p = doc.data();
      totalSelections++;

      const displayName = p.wineName || 'Unnamed Wine';
      if (!wineSelectionCount[displayName]) {
        wineSelectionCount[displayName] = { count: 0, displayName, restaurantName: p.restaurantName || '' };
      }
      wineSelectionCount[displayName].count++;

      if (p.acidity        && trends.acidity[p.acidity]               !== undefined) trends.acidity[p.acidity]++;
      if (p.tannins        && trends.tannins[p.tannins]               !== undefined) trends.tannins[p.tannins]++;
      if (p.bodyWeight     && trends.bodyWeight[p.bodyWeight]         !== undefined) trends.bodyWeight[p.bodyWeight]++;
      if (p.sweetnessLevel && trends.sweetnessLevel[p.sweetnessLevel] !== undefined) trends.sweetnessLevel[p.sweetnessLevel]++;
      if (p.wineType) trends.wineTypes[p.wineType] = (trends.wineTypes[p.wineType] || 0) + 1;
    });

    const popularWines = Object.values(wineSelectionCount)
      .sort((a, b) => b.count - a.count)
      .slice(0, 10)
      .map(w => ({ wineName: w.displayName, selectionCount: w.count, restaurantName: w.restaurantName }));

    const trendingData = {
      stats,
      popularWines,
      preferencesTrends: {
        trends,
        totalSelections,
        mostPopularAcidity:    Object.entries(trends.acidity).sort((a, b) => b[1] - a[1])[0],
        mostPopularTannins:    Object.entries(trends.tannins).sort((a, b) => b[1] - a[1])[0],
        mostPopularBodyWeight: Object.entries(trends.bodyWeight).sort((a, b) => b[1] - a[1])[0],
        mostPopularSweetness:  Object.entries(trends.sweetnessLevel).sort((a, b) => b[1] - a[1])[0],
        mostPopularWineType:   Object.entries(trends.wineTypes).sort((a, b) => b[1] - a[1])[0],
      },
    };

    trendingCache = { data: trendingData, fetchedAt: Date.now() };
    console.log('[Analytics] trending cache refreshed');
    res.json(trendingData);
  } catch (err) {
    console.error('[Analytics] trending error:', err);
    res.status(500).json({ error: 'Failed to fetch trending data' });
  }
});

// GET /api/analytics/popular-wines
// Get the most selected wines based on user pairing history
router.get('/popular-wines', adminAuth, async (req, res) => {
  try {
    const wineSelectionCount = {};

    // Single collectionGroup query across all users' pairing_history
    const pairingHistorySnapshot = await db.collectionGroup('pairing_history').get();

    pairingHistorySnapshot.forEach((pairingDoc) => {
      const pairing = pairingDoc.data();
      const { wineName, restaurantName } = pairing;

      const displayName = wineName || 'Unnamed Wine';
      const key = displayName;

      if (!wineSelectionCount[key]) {
        wineSelectionCount[key] = {
          count: 0,
          displayName,
          wineName,
          restaurantName: restaurantName || '',
        };
      }
      wineSelectionCount[key].count += 1;
    });

    // Sort by selection count and return top 20
    const popularWines = Object.values(wineSelectionCount)
      .sort((a, b) => b.count - a.count)
      .slice(0, 20)
      .map((wine) => {
        return {
          wineName: wine.displayName,
          selectionCount: wine.count,
          restaurantName: wine.restaurantName,
        };
      });

    res.json({
      popularWines,
      totalCount: popularWines.length,
    });
  } catch (error) {
    console.error('Error getting popular wines:', error);
    res.status(500).json({ error: 'Failed to get popular wines' });
  }
});

// GET /api/analytics/top-pairings
// Get the highest-scoring food and wine pairings
router.get('/top-pairings', adminAuth, async (req, res) => {
  try {
    const restaurantsSnapshot = await db.collection('restaurants').get();
    const allPairings = [];

    // Iterate through all restaurants and collect pairings
    for (const restaurantDoc of restaurantsSnapshot.docs) {
      const pairingsSnapshot = await db
        .collection('restaurants')
        .doc(restaurantDoc.id)
        .collection('pairings')
        .get();

      for (const pairingDoc of pairingsSnapshot.docs) {
        const pairing = pairingDoc.data();

        // Fetch wine details
        const wineDoc = await db
          .collection('restaurants')
          .doc(restaurantDoc.id)
          .collection('wines')
          .doc(pairing.wineId)
          .get();

        // Fetch food item details
        const foodDoc = await db
          .collection('restaurants')
          .doc(restaurantDoc.id)
          .collection('foodItems')
          .doc(pairing.foodItemId)
          .get();

        if (wineDoc.exists && foodDoc.exists) {
          allPairings.push({
            pairingId: pairingDoc.id,
            pairingScore: pairing.pairingScore || 0,
            pairingReason: pairing.pairingReason,
            wine: {
              name: wineDoc.data().name,
              type: wineDoc.data().type,
              price: wineDoc.data().price,
            },
            foodItem: {
              name: foodDoc.data().name,
              description: foodDoc.data().description,
            },
          });
        }
      }
    }

    // Sort by pairing score and return top 10
    const topPairings = allPairings
      .sort((a, b) => b.pairingScore - a.pairingScore)
      .slice(0, 10);

    res.json({
      topPairings,
      totalCount: topPairings.length,
    });
  } catch (error) {
    console.error('Error getting top pairings:', error);
    res.status(500).json({ error: 'Failed to get top pairings' });
  }
});

// GET /api/analytics/restaurant-stats
// Get overall restaurant and wine statistics
router.get('/restaurant-stats', adminAuth, async (req, res) => {
  try {
    const winesByType = { red: 0, white: 0, rosé: 0, orange: 0, sparkling: 0, other: 0 };

    // Run all three collection-level queries in parallel
    const [restaurantsSnapshot, winesSnapshot, foodSnapshot] = await Promise.all([
      db.collection('restaurants').get(),
      db.collectionGroup('wines').get(),
      db.collectionGroup('foodItems').get(),
    ]);

    const cities = new Set();
    restaurantsSnapshot.forEach(doc => {
      if (doc.data().city) cities.add(doc.data().city);
    });

    winesSnapshot.forEach(doc => {
      const wineType = doc.data().type || 'other';
      if (wineType in winesByType) winesByType[wineType] += 1;
      else winesByType['other'] += 1;
    });

    res.json({
      totalRestaurants: restaurantsSnapshot.size,
      totalWines: winesSnapshot.size,
      totalFoodItems: foodSnapshot.size,
      totalCities: cities.size,
      cities: Array.from(cities),
      winesByType,
    });
  } catch (error) {
    console.error('Error getting restaurant stats:', error);
    res.status(500).json({ error: 'Failed to get stats' });
  }
});

// GET /api/analytics/preference-trends
// Get preference trends based on actual wine selections (Confirm Selection clicks)
router.get('/preference-trends', adminAuth, async (req, res) => {
  try {
    const trends = {
      acidity: { low: 0, medium: 0, high: 0 },
      tannins: { low: 0, medium: 0, high: 0 },
      bodyWeight: { light: 0, medium: 0, full: 0 },
      sweetnessLevel: { dry: 0, medium: 0, sweet: 0 },
      wineTypes: {},
    };
    let totalSelections = 0;

    // Single collectionGroup query across all users' pairing_history
    const pairingHistorySnapshot = await db.collectionGroup('pairing_history').get();

    pairingHistorySnapshot.forEach((pairingDoc) => {
      const pairing = pairingDoc.data();
      totalSelections++;

      if (pairing.acidity && trends.acidity[pairing.acidity] !== undefined) {
        trends.acidity[pairing.acidity] += 1;
      }
      if (pairing.tannins && trends.tannins[pairing.tannins] !== undefined) {
        trends.tannins[pairing.tannins] += 1;
      }
      if (pairing.bodyWeight && trends.bodyWeight[pairing.bodyWeight] !== undefined) {
        trends.bodyWeight[pairing.bodyWeight] += 1;
      }
      if (pairing.sweetnessLevel && trends.sweetnessLevel[pairing.sweetnessLevel] !== undefined) {
        trends.sweetnessLevel[pairing.sweetnessLevel] += 1;
      }
      if (pairing.wineType) {
        trends.wineTypes[pairing.wineType] = (trends.wineTypes[pairing.wineType] || 0) + 1;
      }
    });

    res.json({
      trends,
      totalSelections,
      mostPopularAcidity: Object.entries(trends.acidity).sort((a, b) => b[1] - a[1])[0],
      mostPopularTannins: Object.entries(trends.tannins).sort((a, b) => b[1] - a[1])[0],
      mostPopularBodyWeight: Object.entries(trends.bodyWeight).sort((a, b) => b[1] - a[1])[0],
      mostPopularSweetness: Object.entries(trends.sweetnessLevel).sort((a, b) => b[1] - a[1])[0],
      mostPopularWineType: Object.entries(trends.wineTypes).sort((a, b) => b[1] - a[1])[0],
    });
  } catch (error) {
    console.error('Error getting preference trends:', error);
    res.status(500).json({ error: 'Failed to get preference trends' });
  }
});

// ─────────────────────────────────────────────────────────
// RESTAURANT ANALYTICS
// ─────────────────────────────────────────────────────────

// Batch E2: the B2B wine-list analytics routes (per-restaurant metrics,
// system benchmarks, wine-list CSV export) are mothballed — removed
// 2026-12-02 with the consumer-first pivot. BTG coverage lives in the
// Portfolio tab (GET /admin/portfolio-health); the engagement routes
// below remain. Full implementations are in git history (PR #29).


// ─────────────────────────────────────────────────────────
// USER ANALYTICS
// ─────────────────────────────────────────────────────────

// GET /api/analytics/user/:userId?from=&to=
router.get('/user/:userId', userAuth, async (req, res) => {
  try {
    const { userId } = req.params;
    const { from, to } = req.query;
    const fromDate = from ? new Date(from) : new Date(0);
    const toDate = to ? new Date(to) : new Date();
    toDate.setHours(23, 59, 59, 999);

    // Fetch user doc for preferences
    const userDoc = await db.collection('users').doc(userId).get();
    const userData = userDoc.exists ? userDoc.data() : {};

    // Fetch pairing history
    const histSnap = await db
      .collection('users').doc(userId).collection('pairing_history')
      .orderBy('saved_at', 'desc').limit(200).get();

    const allPairings = histSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    // Filter by date range
    const pairings = allPairings.filter(p => {
      const d = p.saved_at?.toDate ? p.saved_at.toDate() : new Date(p.saved_at);
      return d >= fromDate && d <= toDate;
    });

    const totalPairings = pairings.length;

    const avgMatchScore = totalPairings > 0
      ? Math.round((pairings.reduce((sum, p) => sum + (p.matchScore || 0), 0) / totalPairings) * 100)
      : 0;

    // Match score over time (last 20, chronological)
    const matchScoreOverTime = pairings.slice(0, 20).reverse().map(p => ({
      date: (p.saved_at?.toDate ? p.saved_at.toDate() : new Date(p.saved_at)).toLocaleDateString(),
      score: Math.round((p.matchScore || 0) * 100),
    }));

    // Top varietals from wineName (best effort — use wineType if varietal not stored)
    const varietalCounts = {};
    pairings.forEach(p => {
      const v = p.wineType || p.varietal || 'Unknown';
      varietalCounts[v] = (varietalCounts[v] || 0) + 1;
    });
    const topVarietals = Object.entries(varietalCounts)
      .sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([name, count]) => ({ name, count }));

    // Session count
    const sessionsSnap = await db
      .collection('users').doc(userId).collection('sessions').get();
    const totalSessions = sessionsSnap.size;

    // Restaurants explored (from the top-level events collection — Batch B
    // retired the per-user events subcollection; equality filters only,
    // so no composite index is needed)
    const eventsSnap = await db
      .collection('events')
      .where('userId', '==', userId)
      .where('eventType', '==', 'restaurant_view').get();
    // A wine saved from Search counts too: its restaurant was never "viewed".
    const restaurantIds = new Set([
      ...eventsSnap.docs.map(d => d.data().restaurantId),
      ...pairings.map(p => p.restaurantId),
    ].filter(Boolean));
    const restaurantsExplored = restaurantIds.size;

    // ── Wine type breakdown ──
    const wineTypeCounts = {};
    pairings.forEach(p => {
      const t = p.wineType || 'unknown';
      wineTypeCounts[t] = (wineTypeCounts[t] || 0) + 1;
    });
    const wineTypeBreakdown = Object.entries(wineTypeCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([type, count]) => ({ type, count, pct: totalPairings > 0 ? Math.round(count / totalPairings * 100) : 0 }));
    const dominantType = wineTypeBreakdown[0]?.type || null;

    // ── Comfort zone score ──
    // Only saves with a match score, and only for someone with a profile.
    const scoredSaves = userData.quizProfile ? pairings.filter(p => p.matchScore > 0) : [];
    const adventurousPct = scoredSaves.length
      ? Math.round(scoredSaves.filter(p => p.matchScore < 0.85).length / scoredSaves.length * 100) : 0;
    const comfortZoneLabel = adventurousPct >= 40 ? 'Adventurous Sipper'
      : adventurousPct >= 20 ? 'Curious Explorer'
      : 'Profile Loyalist';

    // ── Favorite restaurant ──
    const restCounts = {};
    const restNames = {};
    pairings.forEach(p => {
      if (p.restaurantId) {
        restCounts[p.restaurantId] = (restCounts[p.restaurantId] || 0) + 1;
        restNames[p.restaurantId] = p.restaurantName || p.restaurantId;
      }
    });
    const favRestId = Object.entries(restCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
    const favoriteRestaurant = favRestId
      ? { id: favRestId, name: restNames[favRestId], count: restCounts[favRestId] }
      : null;

    // ── Price tendency ──
    const pricedPairings = pairings.filter(p => p.price && p.price > 0);
    const priceTendency = pricedPairings.length > 0 ? {
      avg: Math.round(pricedPairings.reduce((s, p) => s + p.price, 0) / pricedPairings.length),
      min: Math.round(Math.min(...pricedPairings.map(p => p.price))),
      max: Math.round(Math.max(...pricedPairings.map(p => p.price))),
      count: pricedPairings.length,
    } : null;

    // ── Regions explored ──
    const regionsSet = new Set();
    pairings.forEach(p => { if (p.region) regionsSet.add(p.region); });
    const regionsExploredList = [...regionsSet];

    // ── Palate reality check ──
    const quizPrefs = userData.savedPreferences?.[0] || null;
    let palateRealityCheck = null;
    if (quizPrefs && totalPairings >= 3) {
      const dimMap = [
        { dim: 'acidity',      quizKey: 'acidity',      pairingKey: 'acidity' },
        { dim: 'tannins',      quizKey: 'tannins',      pairingKey: 'tannins' },
        { dim: 'body',         quizKey: 'bodyWeight',   pairingKey: 'bodyWeight' },
        { dim: 'sweetness',    quizKey: 'sweetness',    pairingKey: 'sweetnessLevel' },
        { dim: 'wine type',    quizKey: 'wineType',     pairingKey: 'wineType' },
      ];
      const drifts = [];
      dimMap.forEach(({ dim, quizKey, pairingKey }) => {
        const quizVal = quizPrefs[quizKey];
        if (!quizVal) return;
        const counts = {};
        pairings.forEach(p => {
          const v = p[pairingKey];
          if (v) counts[v] = (counts[v] || 0) + 1;
        });
        const mostCommon = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
        if (mostCommon && mostCommon !== quizVal) {
          drifts.push({ dimension: dim, quiz: quizVal, actual: mostCommon });
        }
      });
      palateRealityCheck = { drifts, hasDrift: drifts.length > 0 };
    }

    res.json({
      totalPairings,
      avgMatchScore,
      matchScoreOverTime,
      topVarietals,
      totalSessions,
      restaurantsExplored,
      preferenceProfile: userData.savedPreferences || null,
      wineTypeBreakdown,
      dominantType,
      comfortZone: scoredSaves.length ? { adventurousPct, label: comfortZoneLabel } : null,
      favoriteRestaurant,
      priceTendency,
      regionsExplored: regionsExploredList,
      palateRealityCheck,
    });
  } catch (err) {
    console.error('[Analytics] user analytics error:', err);
    res.status(500).json({ error: 'Failed to compute user analytics' });
  }
});

// ─────────────────────────────────────────────────────────
// EVENT + SESSION TRACKING
// ─────────────────────────────────────────────────────────

// POST /api/analytics/event
router.post('/event', userAuth, async (req, res) => {
  try {
    const { userId, eventType, restaurantId, wineId, filterState, sessionId, ...metadata } = req.body;
    if (!userId || !eventType) return res.status(400).json({ error: 'userId and eventType required' });

    const eventData = {
      userId,
      eventType,
      restaurantId: restaurantId || null,
      wineId: wineId || null,
      filterState: filterState || null,
      sessionId: sessionId || null,
      ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
      timestamp: FieldValue.serverTimestamp(),
    };

    // Batch B: single write path. Events used to be written twice — the
    // per-user subcollection and the top-level collection — doubling
    // write cost and letting the copies drift. Everything now lands in
    // the top-level collection only; per-user reads query it by userId.
    await db.collection('events').add(eventData);

    res.json({ ok: true });
  } catch (err) {
    console.error('[Analytics] event log error:', err);
    res.status(500).json({ error: 'Failed to log event' });
  }
});

// POST /api/analytics/session
router.post('/session', userAuth, async (req, res) => {
  try {
    const { userId, sessionId, platform } = req.body;
    if (!userId || !sessionId) return res.status(400).json({ error: 'userId and sessionId required' });

    await db.collection('users').doc(userId).collection('sessions').doc(sessionId).set({
      sessionId,
      platform: platform || 'web',
      startedAt: FieldValue.serverTimestamp(),
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('[Analytics] session log error:', err);
    res.status(500).json({ error: 'Failed to log session' });
  }
});

// ─────────────────────────────────────────────────────────
// GUEST (SIGNED-OUT) EVENTS — soft gate measurement
// ─────────────────────────────────────────────────────────
// Since the soft gate, signed-out visitors browse the app. To measure it
// (visitors who reach a match → of those, how many link a number) guests
// log a small, fixed set of events against a random visitor id stored on
// their device. No phone number, name or location is involved, and the
// IP address is used only by the rate limiter, never stored.

const GUEST_EVENT_TYPES = new Set([
  'visit',
  'restaurant_view',
  'pairing_result_viewed',
  'server_card_opened',
  'server_card_helpful',
  'quiz_started',
  'quiz_completed',
  'guest_wine_saved',
  'signin_prompt_shown',
  'binnys_click',
  'wine_search',
  'table_joined',
  'content_shared',
]);
const SHARE_TYPES = new Set(['restaurant', 'saved_wine', 'quiz_result', 'table', 'table_pick']);
const SIGNIN_CONTEXTS = new Set(['save', 'quiz', 'profile', 'table', 'preferences', 'report', 'signin', 'rate']);
const VISITOR_ID_RE = /^[A-Za-z0-9-]{8,64}$/;
const guestEventLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 300 });

// Where a visit came from: a tag in the link or the site's name, nothing more.
const sourceString = (v) => (typeof v === 'string' && /^[\w .+-]{1,60}$/.test(v.trim()) ? v.trim().toLowerCase() : null);
const shortString = (v, max) => (typeof v === 'string' && v.length > 0 ? v.slice(0, max) : null);

// Whether a signed-in visit is one of the team's own accounts.
const isTeamVisit = async (req) => {
  let userId;
  try { ({ userId } = readUserToken((req.headers.authorization || '').replace(/^Bearer /, ''))); } catch { return false; }
  const user = await db.collection('users').doc(userId).get();
  return user.exists && user.data().excludeFromStats === true;
};

// POST /api/analytics/guest-event
router.post('/guest-event', guestEventLimiter, async (req, res) => {
  try {
    const { visitorId, eventType, restaurantId, context, shareType, sessionId, source, medium, campaign, signedIn } = req.body || {};
    if (!visitorId || !VISITOR_ID_RE.test(visitorId)) return res.status(400).json({ error: 'visitorId required' });
    if (!GUEST_EVENT_TYPES.has(eventType)) return res.status(400).json({ error: 'Unknown event type' });

    if (eventType === 'visit' && signedIn === true && await isTeamVisit(req)) return res.json({ ok: true, team: true });

    await db.collection('guest_events').add({
      visitorId,
      eventType,
      restaurantId: shortString(restaurantId, 128),
      context: SIGNIN_CONTEXTS.has(context) ? context : null,
      sessionId: shortString(sessionId, 64),
      ...(eventType === 'content_shared' ? { shareType: SHARE_TYPES.has(shareType) ? shareType : null } : {}),
      ...(eventType === 'visit' ? {
        source: sourceString(source),
        medium: sourceString(medium),
        campaign: sourceString(campaign),
        signedIn: signedIn === true,
      } : {}),
      timestamp: FieldValue.serverTimestamp(),
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('[Analytics] guest event error:', err);
    res.status(500).json({ error: 'Failed to log event' });
  }
});

// POST /api/analytics/link-visitor
// Called once right after sign-in: ties this device's visitor id to the
// account, so the guest funnel can count who went on to link a number.
// newAccount is true when the account was created in the last 15 minutes.
router.post('/link-visitor', userAuth, async (req, res) => {
  try {
    const { userId, visitorId } = req.body || {};
    if (!userId || !visitorId || !VISITOR_ID_RE.test(visitorId)) {
      return res.status(400).json({ error: 'userId and visitorId required' });
    }
    const linkRef = db.collection('visitor_links').doc(visitorId);
    const existing = await linkRef.get();
    if (existing.exists) return res.json({ ok: true, alreadyLinked: true });

    const userDoc = await db.collection('users').doc(userId).get();
    const created = userDoc.exists ? userDoc.data().createdAt : null;
    const createdMs = created?.toDate ? created.toDate().getTime() : (created ? new Date(created).getTime() : null);
    const newAccount = !!createdMs && Date.now() - createdMs < 15 * 60 * 1000;

    await linkRef.set({ userId, newAccount, linkedAt: FieldValue.serverTimestamp() });
    res.json({ ok: true, newAccount });
  } catch (err) {
    console.error('[Analytics] link visitor error:', err);
    res.status(500).json({ error: 'Failed to link visitor' });
  }
});

// GET /api/analytics/guest-funnel
// Guest visitors → viewed a restaurant → saw matches → linked a number,
// plus how each sign-in prompt performs. All recorded guest events.
router.get('/guest-funnel', adminAuth, async (req, res) => {
  try {
    const [eventsSnap, linksSnap, team] = await Promise.all([
      db.collection('guest_events').get(),
      db.collection('visitor_links').get(),
      teamIds(),
    ]);
    const links = linksById(linksSnap);

    const visitors = {}; // visitorId -> Set(eventType)
    const promptShown = {}; // context -> Set(visitorId)
    withoutTeam(rows(eventsSnap), team, links).forEach((e) => {
      if (!e.visitorId || !e.eventType) return;
      if (e.signedIn) return; // someone who arrived with an account isn't a guest
      if (!visitors[e.visitorId]) visitors[e.visitorId] = new Set();
      visitors[e.visitorId].add(e.eventType);
      if (e.eventType === 'signin_prompt_shown' && e.context) {
        if (!promptShown[e.context]) promptShown[e.context] = new Set();
        promptShown[e.context].add(e.visitorId);
      }
    });

    const ids = Object.keys(visitors);
    const has = (id, t) => visitors[id].has(t);
    const linked = (id) => !!links[id];
    const newlyJoined = (id) => !!links[id] && links[id].newAccount === true;

    const reachedRestaurant = ids.filter((id) => has(id, 'restaurant_view') || has(id, 'pairing_result_viewed') || has(id, 'wine_search'));
    const reachedMatch = ids.filter((id) => has(id, 'pairing_result_viewed'));
    const matchThenLinked = reachedMatch.filter(linked);

    const prompts = Object.entries(promptShown)
      .map(([context, set]) => {
        const shown = [...set];
        const converted = shown.filter(linked).length;
        return { context, visitorsShown: shown.length, linked: converted, ratePct: pct(converted, shown.length) };
      })
      .sort((a, b) => b.visitorsShown - a.visitorsShown);

    res.json({
      steps: [
        { step: 'Guest visitors', visitors: ids.length },
        { step: 'Viewed a restaurant or searched', visitors: reachedRestaurant.length },
        { step: 'Saw matches', visitors: reachedMatch.length },
        { step: 'Linked a number', visitors: matchThenLinked.length },
      ],
      matchToLinkRatePct: pct(matchThenLinked.length, reachedMatch.length),
      newAccounts: ids.filter(newlyJoined).length,
      returningSignIns: ids.filter((id) => linked(id) && !newlyJoined(id)).length,
      guestSaves: ids.filter((id) => has(id, 'guest_wine_saved')).length,
      prompts,
    });
  } catch (err) {
    console.error('[Analytics] guest funnel error:', err);
    res.status(500).json({ error: 'Failed to build guest funnel' });
  }
});

// GET /api/analytics/sources?from=&to=
// Where visitors came from, and how many saw matches, saved and signed up.
router.get('/sources', adminAuth, async (req, res) => {
  try {
    const { fromDate, toDate } = dayRange(req.query);
    const inRange = (name) => db.collection(name)
      .where('timestamp', '>=', fromDate).where('timestamp', '<=', toDate).get();
    const [guestSnap, userSnap, linksSnap, team] = await Promise.all([
      inRange('guest_events'), inRange('events'), db.collection('visitor_links').get(), teamIds(),
    ]);
    const links = linksById(linksSnap);
    res.json({ sources: sourceTable({
      guestEvents: withoutTeam(rows(guestSnap), team, links), userEvents: withoutTeam(rows(userSnap), team), links,
    }) });
  } catch (err) {
    console.error('[Analytics] sources error:', err);
    res.status(500).json({ error: 'Failed to load visitor sources' });
  }
});

// GET /api/analytics/daily-uniques?from=&to=
// Unique people per Chicago day: signed-in users (events), guest visitors
// (guest_events, excluding events recorded while signed in — the same rule
// the guest funnel uses), and visitor ids linked to an account that day
// (visitor_links). The three counts stay separate: a guest who signs in the
// same day appears in both the guest and signed-in counts, and the linked
// count shows that overlap. Days are Chicago days via chicagoTime.
router.get('/daily-uniques', adminAuth, async (req, res) => {
  try {
    const { fromDate, toDate } = dayRange(req.query);
    const inRange = (name, field = 'timestamp') => db.collection(name)
      .where(field, '>=', fromDate).where(field, '<=', toDate).get();
    const [guestSnap, userSnap, linksSnap, team] = await Promise.all([
      inRange('guest_events'), inRange('events'), db.collection('visitor_links').get(), teamIds(),
    ]);
    const links = linksById(linksSnap);
    const days = {};
    const bucket = (day) => (days[day] ||= { signedInUsers: new Set(), guestVisitors: new Set(), linkedVisitors: 0 });
    withoutTeam(rows(userSnap), team).forEach((e) => {
      const { at } = e;
      if (e.userId && at) bucket(chicago(new Date(at)).day).signedInUsers.add(e.userId);
    });
    withoutTeam(rows(guestSnap), team, links).forEach((e) => {
      if (e.signedIn) return;
      const { at } = e;
      if (e.visitorId && at) bucket(chicago(new Date(at)).day).guestVisitors.add(e.visitorId);
    });
    withoutTeam(rows(linksSnap, 'linkedAt'), team).forEach(({ at }) => {
      if (at >= fromDate && at <= toDate) bucket(chicago(new Date(at)).day).linkedVisitors++;
    });
    const out = Object.entries(days)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, b]) => ({
        day,
        signedInUsers: b.signedInUsers.size,
        guestVisitors: b.guestVisitors.size,
        linkedVisitors: b.linkedVisitors,
      }));
    res.json({ days: out });
  } catch (err) {
    console.error('[Analytics] daily uniques error:', err);
    res.status(500).json({ error: 'Failed to compute daily uniques' });
  }
});

// GET /api/analytics/activation-funnel
// Phase 0 Batch 1 (item 7, plan 0.3): the activation chain, per user —
// quiz started -> quiz completed -> restaurant viewed -> first wine
// saved — over all recorded events. Headline metric: the share of quiz
// completers whose first save lands within 14 days of completing the
// quiz (the window Phase 1 is meant to move). A step counts only when
// it happens at or after the previous step in the chain.
router.get('/activation-funnel', adminAuth, async (req, res) => {
  try {
    const [eventsSnap, guestSnap, linksSnap, usersSnap] = await Promise.all([
      db.collection('events').orderBy('timestamp', 'asc').get(),
      db.collection('guest_events').get(),
      db.collection('visitor_links').get(),
      db.collection('users').get(),
    ]);

    const names = {};
    const team = new Set();
    usersSnap.forEach(d => {
      names[d.id] = d.data().name || '';
      if (d.data().excludeFromStats === true) team.add(d.id);
    });
    const links = {};
    linksSnap.forEach(d => { links[d.id] = d.data(); });

    // A quiz begun as a guest and finished signed in is one quiz, so a linked
    // visitor's guest events join the account's.
    const byUser = {};
    const add = (userId, e) => {
      const at = millis(e.timestamp);
      if (userId && !team.has(userId) && e.eventType && at) (byUser[userId] ||= []).push({ eventType: e.eventType, at });
    };
    eventsSnap.forEach(d => add(d.data().userId, d.data()));
    guestSnap.forEach(d => add(links[d.data().visitorId]?.userId, d.data()));

    const DAY_MS = 24 * 60 * 60 * 1000;
    const stepUsers = { quiz_started: 0, quiz_completed: 0, restaurant_view: 0, wine_saved: 0 };
    let savedWithin14Days = 0;
    const users = [];
    const iso = (ms) => (ms === null ? null : new Date(ms).toISOString());

    Object.entries(byUser).forEach(([userId, events]) => {
      const { started, completed, viewed, saved, firstSave } = activationFor(events);
      if (started === null) return;
      stepUsers.quiz_started++;
      if (completed !== null) stepUsers.quiz_completed++;
      if (viewed !== null) stepUsers.restaurant_view++;
      if (saved !== null) stepUsers.wine_saved++;

      const daysToSave = firstSave === null ? null : Math.round(((firstSave - completed) / DAY_MS) * 10) / 10;
      const within14Days = firstSave !== null && firstSave - completed <= 14 * DAY_MS;
      if (within14Days) savedWithin14Days++;
      users.push({
        userId,
        name: names[userId] || '',
        quizStarted: iso(started),
        quizCompleted: iso(completed),
        restaurantViewed: iso(viewed),
        firstSave: iso(firstSave),
        daysToSave,
        within14Days,
      });
    });
    const completers = stepUsers.quiz_completed;

    users.sort((a, b) => (b.quizCompleted || '').localeCompare(a.quizCompleted || ''));

    res.json({
      steps: [
        { step: 'Quiz started', users: stepUsers.quiz_started },
        { step: 'Quiz completed', users: stepUsers.quiz_completed },
        { step: 'Restaurant viewed', users: stepUsers.restaurant_view },
        { step: 'First wine saved', users: stepUsers.wine_saved },
      ],
      completers,
      savedWithin14Days,
      activationRatePct: completers > 0 ? Math.round((savedWithin14Days / completers) * 1000) / 10 : 0,
      users,
    });
  } catch (err) {
    console.error('[Analytics] activation funnel error:', err);
    res.status(500).json({ error: 'Failed to build activation funnel' });
  }
});

// ─────────────────────────────────────────────────────────
// ENGAGEMENT AGGREGATE (top-level events collection)
// ─────────────────────────────────────────────────────────

// GET /api/analytics/engagement?from=&to=
// Funnel + daily breakdown across all users
router.get('/engagement', adminAuth, async (req, res) => {
  try {
    const { from, to } = req.query;
    const { fromDate, toDate } = dayRange({ from, to });

    // Query top-level events collection by time range
    const inRange = (name, field = 'timestamp') => db.collection(name)
      .where(field, '>=', fromDate).where(field, '<=', toDate).orderBy(field, 'asc').get();
    const [snap, guestSnap, linksSnap, searchSnap, team] = await Promise.all([
      inRange('events'), inRange('guest_events'), db.collection('visitor_links').get(), inRange('searchLogs', 'createdAt'), teamIds(),
    ]);

    const links = linksById(linksSnap);
    const events = withoutTeam(rows(snap), team);
    const guestEvents = withoutTeam(rows(guestSnap), team, links);

    // Funnel counts. The former 'wine_card_open' step was removed (H10):
    // no code ever fired that event — wine cards have no open/expand
    // interaction — so the step and its conversion math only ever read
    // zero and misled every report built on them.
    const funnel = {
      restaurant_view: 0,
      filter_applied: 0,
      pairing_result_viewed: 0,
    };
    // Unique users per funnel step
    const funnelUsers = {
      restaurant_view: new Set(),
      filter_applied: new Set(),
      pairing_result_viewed: new Set(),
    };
    // Daily breakdown: { 'YYYY-MM-DD': { restaurant_view: n, ... } }
    const daily = {};
    // Top restaurants by view count
    const restaurantViews = {};
    // Unique user count
    const uniqueUsers = new Set();
    // Peak hours (0-23)
    const hourCounts = Array(24).fill(0);
    // Session depth
    const sessionEventCount = {};
    const userSessions = {};
    // Per-restaurant conversion
    const restaurantConversion = {};
    // Filter dimensions (separate breakdown per dimension)
    const filterDimensions = {
      wineType:    {},
      btgOnly:     { yes: 0, no: 0 },
      sweetness:   {},
      acidity:     {},
      tannins:     {},
      bodyWeight:  {},
      flavorNotes: {},
    };

    events.forEach(e => {
      const type = e.eventType;
      if (funnel[type] !== undefined) {
        funnel[type]++;
        if (e.userId) funnelUsers[type].add(e.userId);
      }
      if (e.userId) uniqueUsers.add(e.userId);

      // Timestamp (hoisted for reuse)
      const ts = e.timestamp?.toDate ? e.timestamp.toDate() : new Date(e.timestamp);

      // Daily breakdown
      const { day, hour } = chicago(ts);
      if (!daily[day]) daily[day] = { restaurant_view: 0, filter_applied: 0, pairing_result_viewed: 0 };
      if (daily[day][type] !== undefined) daily[day][type]++;

      // Peak hours
      hourCounts[hour]++;

      // Session depth
      if (e.sessionId) sessionEventCount[e.sessionId] = (sessionEventCount[e.sessionId] || 0) + 1;
      if (e.userId && e.sessionId) {
        if (!userSessions[e.userId]) userSessions[e.userId] = new Set();
        userSessions[e.userId].add(e.sessionId);
      }

      // Restaurant views
      if (type === 'restaurant_view' && e.restaurantId) {
        restaurantViews[e.restaurantId] = (restaurantViews[e.restaurantId] || 0) + 1;
      }

      // Per-restaurant conversion
      if (e.restaurantId) {
        if (!restaurantConversion[e.restaurantId]) {
          restaurantConversion[e.restaurantId] = { views: 0, results: 0, saves: 0, viewers: new Set(), savers: new Set() };
        }
        if (type === 'restaurant_view') {
          restaurantConversion[e.restaurantId].views++;
          if (e.userId) restaurantConversion[e.restaurantId].viewers.add(e.userId);
        }
        if (type === 'pairing_result_viewed') restaurantConversion[e.restaurantId].results++;
      }

      // Filter dimensions
      if (type === 'filter_applied' && e.filterState) {
        const fs = e.filterState;
        const cap = s => s ? (s.charAt(0).toUpperCase() + s.slice(1)) : 'Any';
        // Wine type
        const wt = cap(fs.wineType === 'any' ? 'Any' : fs.wineType);
        filterDimensions.wineType[wt] = (filterDimensions.wineType[wt] || 0) + 1;
        // BTG
        filterDimensions.btgOnly[fs.btgOnly ? 'yes' : 'no']++;
        // Sweetness
        const sw = cap(fs.sweetness);
        filterDimensions.sweetness[sw] = (filterDimensions.sweetness[sw] || 0) + 1;
        // Acidity
        const ac = cap(fs.acidity);
        filterDimensions.acidity[ac] = (filterDimensions.acidity[ac] || 0) + 1;
        // Tannins
        const ta = cap(fs.tannins);
        filterDimensions.tannins[ta] = (filterDimensions.tannins[ta] || 0) + 1;
        // Body
        const bw = cap(fs.bodyWeight);
        filterDimensions.bodyWeight[bw] = (filterDimensions.bodyWeight[bw] || 0) + 1;
        // Flavor notes (each note independently)
        if (Array.isArray(fs.flavorNotes)) {
          fs.flavorNotes.forEach(note => {
            filterDimensions.flavorNotes[note] = (filterDimensions.flavorNotes[note] || 0) + 1;
          });
        }
      }
    });

    // Guests' views count towards the most viewed restaurants. Everything else
    // here is signed-in people only.
    guestEvents.forEach((e) => {
      if (e.eventType === 'restaurant_view' && e.restaurantId) {
        restaurantViews[e.restaurantId] = (restaurantViews[e.restaurantId] || 0) + 1;
      }
    });

    // Session depth metrics
    const sessionCounts = Object.values(sessionEventCount);
    const avgEventsPerSession = sessionCounts.length > 0
      ? Math.round((sessionCounts.reduce((a, b) => a + b, 0) / sessionCounts.length) * 10) / 10
      : 0;
    const returningUsers = Object.values(userSessions).filter(s => s.size > 1).length;
    const returningUsersPct = uniqueUsers.size > 0 ? Math.round((returningUsers / uniqueUsers.size) * 100) : 0;

    // Fetch restaurant names for top restaurants + conversion table (cap 30 unique)
    const topRestaurantIds = Object.entries(restaurantViews)
      .sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id]) => id);
    const conversionRestaurantIds = Object.keys(restaurantConversion).slice(0, 30);
    const allNameIds = [...new Set([...topRestaurantIds, ...conversionRestaurantIds])];
    const restaurantNames = {};
    await Promise.all(allNameIds.map(async id => {
      const doc = await db.collection('restaurants').doc(id).get();
      restaurantNames[id] = doc.exists ? (doc.data().name || id) : id;
    }));

    const topRestaurants = topRestaurantIds.map(id => ({
      restaurantId: id,
      name: restaurantNames[id],
      views: restaurantViews[id],
    }));

    // Also count saves from pairing_history across users for funnel
    const usersSnap = await db.collection('users').get();
    let totalSaves = 0;
    const saveUsers = new Set();
    await Promise.all(usersSnap.docs.filter((d) => !team.has(d.id)).map(async (userDoc) => {
      const histSnap = await db.collection('users').doc(userDoc.id)
        .collection('pairing_history')
        .where('saved_at', '>=', fromDate)
        .where('saved_at', '<=', toDate)
        .get();
      if (histSnap.size > 0) {
        totalSaves += histSnap.size;
        saveUsers.add(userDoc.id);
        // Per-restaurant saves
        histSnap.docs.forEach(pDoc => {
          const rId = pDoc.data().restaurantId;
          if (rId && restaurantConversion[rId]) {
            restaurantConversion[rId].saves++;
            restaurantConversion[rId].savers.add(userDoc.id);
          }
        });
      }
    }));

    // Daily array sorted chronologically
    const dailyArray = Object.entries(daily)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, counts]) => ({ date, ...counts }));

    // Restaurant conversion table
    const restaurantConversionTable = Object.entries(restaurantConversion)
      .map(([id, c]) => ({
        restaurantId: id,
        name: restaurantNames[id] || id,
        views: c.views,
        results: c.results,
        saves: c.saves,
        // Of the people who viewed it, how many saved a wine there. Saves made
        // from Search have no view, so saves over views could pass 100%.
        conversionRate: pct([...c.viewers].filter((id) => c.savers.has(id)).length, c.viewers.size),
      }))
      .sort((a, b) => b.views - a.views);

    res.json({
      totalEvents: events.length,
      uniqueUsers: uniqueUsers.size,
      avgEventsPerSession,
      returningUsers,
      returningUsersPct,
      // continuedPct: the share of this step's people who also did the next one.
      funnel: [
        { step: 'Restaurant Viewed', count: funnel.restaurant_view, people: funnelUsers.restaurant_view },
        { step: 'Filters Applied', count: funnel.filter_applied, people: funnelUsers.filter_applied },
        { step: 'Results Viewed', count: funnel.pairing_result_viewed, people: funnelUsers.pairing_result_viewed },
        { step: 'Wine Saved', count: totalSaves, people: saveUsers },
      ].map(({ people, ...step }, i, all) => ({
        ...step,
        users: people.size,
        continuedPct: all[i + 1] && people.size
          ? Math.round(pct([...people].filter((id) => all[i + 1].people.has(id)).length, people.size)) : null,
      })),
      dailyActivity: dailyArray,
      topRestaurants,
      actions: actionTable([...events, ...guestEvents], links),
      searches: searchTable(rows(searchSnap, 'createdAt')),
      peakHours: hourCounts.map((count, hour) => ({ hour, count })),
      filterDimensions: (() => {
        const dimArray = obj => Object.entries(obj)
          .sort((a, b) => b[1] - a[1])
          .map(([label, count]) => ({ label, count }));
        return {
          wineType:    dimArray(filterDimensions.wineType),
          btgOnly: [
            { label: 'BTG Only',      count: filterDimensions.btgOnly.yes },
            { label: 'Show All Wines', count: filterDimensions.btgOnly.no },
          ],
          sweetness:   dimArray(filterDimensions.sweetness),
          acidity:     dimArray(filterDimensions.acidity),
          tannins:     dimArray(filterDimensions.tannins),
          bodyWeight:  dimArray(filterDimensions.bodyWeight),
          flavorNotes: dimArray(filterDimensions.flavorNotes),
          totalFilterEvents: filterDimensions.btgOnly.yes + filterDimensions.btgOnly.no,
        };
      })(),
      restaurantConversionTable,
    });
  } catch (err) {
    console.error('[Analytics] engagement error:', err);
    res.status(500).json({ error: 'Failed to compute engagement analytics' });
  }
});

// GET /api/analytics/events/export.csv?from=&to=
router.get('/events/export.csv', adminAuth, async (req, res) => {
  try {
    const { from, to } = req.query;
    const { fromDate, toDate } = dayRange({ from, to });

    // Fetch events + lookup data in parallel
    const [snap, wineCache, usersSnap, team, guestSnap, linksSnap] = await Promise.all([
      db.collection('events')
        .where('timestamp', '>=', fromDate)
        .where('timestamp', '<=', toDate)
        .orderBy('timestamp', 'desc')
        .get(),
      getWineCache(db),
      db.collection('users').select('name', 'phoneNumber').get(),
      teamIds(),
      db.collection('guest_events')
        .where('timestamp', '>=', fromDate).where('timestamp', '<=', toDate).get(),
      db.collection('visitor_links').get(),
    ]);

    // Build lookup maps
    const userMap = {};
    usersSnap.forEach(doc => {
      userMap[doc.id] = doc.data().name || '';
    });

    const restaurantMap = {};
    const wineMap = {};
    wineCache.wines.forEach(w => {
      restaurantMap[w.restaurantId] = w.restaurantName;
      wineMap[w.wineId] = [w.year, w.producer, w.varietal].filter(Boolean).join(' ') || w.name || '';
    });

    // CSV helper — quotes any value containing a comma, quote, or newline
    const cell = (v) => {
      const s = v == null ? '' : String(v);
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const EVENT_LABELS = {
      restaurant_view: 'Restaurant View',
      filter_applied: 'Filter Applied',
      pairing_result_viewed: 'Matches Viewed',
      visit: 'Visit',
      wine_search: 'Wine Search',
      server_card_opened: 'Server Card Opened',
      server_card_helpful: 'Server Card Rated',
      quiz_started: 'Quiz Started',
      quiz_completed: 'Quiz Completed',
      wine_saved: 'Wine Saved',
      guest_wine_saved: 'Save Tapped (Guest)',
      signin_prompt_shown: 'Sign-in Shown',
      binnys_click: "Binny's Click",
      table_joined: 'Table Joined',
      content_shared: 'Shared',
    };

    const headers = [
      'Date', 'Time (Chicago)', 'Event', 'User Name', 'User Phone',
      'Restaurant', 'Wine', 'Session ID', 'Filters Applied',
    ];

    // Everyone, newest first. A visit by someone signed in isn't a guest's.
    const guests = withoutTeam(rows(guestSnap), team, linksById(linksSnap))
      .filter((e) => !e.signedIn).map((e) => ({ ...e, guest: true }));
    const everyone = [...withoutTeam(rows(snap), team), ...guests].sort((a, b) => b.at - a.at);

    const lines = everyone.map(e => {
      const ts = e.timestamp?.toDate ? e.timestamp.toDate() : null;
      const date = ts ? chicago(ts).day : '';
      const time = ts ? chicago(ts).time : '';
      const eventLabel = EVENT_LABELS[e.eventType] || e.eventType || '';
      const userName = e.guest ? 'Guest' : (userMap[e.userId] || '');
      const restaurantName = restaurantMap[e.restaurantId] || e.restaurantId || '';
      const wineName = wineMap[e.wineId] || (e.wineId ? e.wineId : '');

      let filters = '';
      if (e.filterState) {
        const f = e.filterState;
        const parts = [];
        if (f.wineType && f.wineType !== 'any') parts.push(`type:${f.wineType}`);
        if (f.acidity && f.acidity !== 'any') parts.push(`acidity:${f.acidity}`);
        if (f.tannins && f.tannins !== 'any') parts.push(`tannins:${f.tannins}`);
        if (f.bodyWeight && f.bodyWeight !== 'any') parts.push(`body:${f.bodyWeight}`);
        if (f.sweetness && f.sweetness !== 'any') parts.push(`sweetness:${f.sweetness}`);
        if (f.btgOnly) parts.push('btg:yes');
        if (f.flavorNotes?.length) parts.push(`flavors:${f.flavorNotes.join('+')}`);
        filters = parts.join(' | ');
      }

      return [date, time, eventLabel, userName, e.userId || '', restaurantName, wineName, e.sessionId || '', filters]
        .map(cell).join(',');
    });

    const csv = [headers.join(','), ...lines].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="events-${from || 'all'}-to-${to || 'now'}.csv"`);
    res.send(csv);
  } catch (err) {
    console.error('[Analytics] events export error:', err);
    res.status(500).json({ error: 'Failed to export events' });
  }
});

// ─────────────────────────────────────────────────────────
// GET /api/analytics/user/:userId/recommendations
// Returns 3 randomized wines scored against quiz profile + saved-wine pattern
// ─────────────────────────────────────────────────────────

function deriveProfileFromSavedWines(pairings) {
  if (!pairings.length) return null;
  const vote = (arr) => {
    const counts = {};
    arr.forEach(v => { if (v) counts[v] = (counts[v] || 0) + 1; });
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  };
  const prices = pairings.map(p => p.price).filter(Boolean);
  const minPrice = prices.length ? Math.min(...prices) * 0.8 : 0;
  const maxPrice = prices.length ? Math.max(...prices) * 1.2 : 999;
  const flavorCounts = {};
  pairings.forEach(p => (p.flavorNotes || []).forEach(f => { flavorCounts[f] = (flavorCounts[f] || 0) + 1; }));
  const topFlavors = Object.entries(flavorCounts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([f]) => f);
  return {
    wineType:   vote(pairings.map(p => p.wineType || p.type)),
    acidity:    vote(pairings.map(p => p.acidity)),
    tannins:    vote(pairings.map(p => p.tannins)),
    bodyWeight: vote(pairings.map(p => p.bodyWeight)),
    sweetness:  vote(pairings.map(p => p.sweetnessLevel || p.sweetness)),
    flavorNotes: topFlavors,
    priceRange: { min: minPrice, max: maxPrice },
  };
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

router.get('/user/:userId/recommendations', userAuth, async (req, res) => {
  try {
    const { userId } = req.params;

    const userDoc = await db.collection('users').doc(userId).get();
    if (!userDoc.exists) return res.json([]);
    const userData = userDoc.data();
    const quizPrefs = userData.savedPreferences?.[0] || null;

    const histSnap = await db.collection('users').doc(userId)
      .collection('pairing_history').orderBy('saved_at', 'desc').limit(300).get();
    const allPairings = histSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const savedWineIds = new Set(allPairings.map(p => p.wineId).filter(Boolean));

    const savedProfile = deriveProfileFromSavedWines(allPairings.filter(p => p.rating !== 'pass'));

    // Phase 0 Batch 1 (item 3): serve from the shared wine cache rather
    // than a raw full-catalog collectionGroup scan on every request. The
    // cache projects every field used below (identity, type, region,
    // price, and the match-scoring inputs) and carries wineId +
    // restaurantId on each entry. Response shape is unchanged.
    const { wines: cachedWines } = await getWineCache(db);

    const overlapPool = [];
    const quizOnlyPool = [];

    cachedWines.forEach(wine => {
      const restaurantId = wine.restaurantId;
      if (savedWineIds.has(wine.wineId)) return;

      const quizScore  = quizPrefs    ? calculateMatchScore(quizPrefs,    wine) : 0;
      const savedScore = savedProfile ? calculateMatchScore(savedProfile,  wine) : 0;

      const entry = {
        wineId:       wine.wineId,
        wineName:     getWineDisplayName(wine),
        wineType:     wine.type || '',
        region:       wine.region || '',
        price:        wine.price || 0,
        restaurantId,
        quizMatchPct:  Math.round(quizScore  * 100),
        savedMatchPct: Math.round(savedScore * 100),
      };

      if (quizScore >= 0.93 && savedScore >= 0.93) overlapPool.push(entry);
      else if (quizScore >= 0.93)                   quizOnlyPool.push(entry);
    });

    shuffle(overlapPool);
    shuffle(quizOnlyPool);
    const combined = [...overlapPool, ...quizOnlyPool];

    // Pick up to 3 wines preferring one per restaurant
    const usedRestaurants = new Set();
    const recs = [];
    const leftovers = [];
    for (const entry of combined) {
      if (recs.length >= 3) break;
      if (!usedRestaurants.has(entry.restaurantId)) {
        recs.push(entry);
        usedRestaurants.add(entry.restaurantId);
      } else {
        leftovers.push(entry);
      }
    }
    for (const entry of leftovers) {
      if (recs.length >= 3) break;
      recs.push(entry);
    }

    const restIds = [...new Set(recs.map(r => r.restaurantId))];
    if (restIds.length > 0) {
      const restDocs = await Promise.all(restIds.map(id => db.collection('restaurants').doc(id).get()));
      const restNames = {};
      restDocs.forEach(d => { if (d.exists) restNames[d.id] = d.data().name || ''; });
      recs.forEach(r => { r.restaurantName = restNames[r.restaurantId] || ''; });
    }

    res.json(recs);
  } catch (err) {
    console.error('[Analytics] recommendations error:', err);
    res.status(500).json({ error: 'Failed to fetch recommendations' });
  }
});

// GET /api/analytics/user/:userId/wine-origins
// Returns enriched list: pairing history + region fetched live from wine docs
router.get('/user/:userId/wine-origins', userAuth, async (req, res) => {
  try {
    const { userId } = req.params;

    const histSnap = await db
      .collection('users').doc(userId).collection('pairing_history')
      .orderBy('saved_at', 'desc').limit(200).get();

    const pairings = histSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const results = [];

    for (const p of pairings) {
      let region = p.region || '';

      // If region not on pairing record, fetch live from the wine document
      if (!region && p.wineId && p.restaurantId) {
        try {
          const wineDoc = await db
            .collection('restaurants').doc(p.restaurantId)
            .collection('wines').doc(p.wineId).get();
          if (wineDoc.exists) region = wineDoc.data().region || '';
        } catch (_) {}
      }

      if (region) {
        results.push({
          wineId: p.wineId || '',
          wineName: p.wineName || '',
          wineType: p.wineType || '',
          region,
          restaurantName: p.restaurantName || '',
          matchScore: p.matchScore || 0,
        });
      }
    }

    res.json(results);
  } catch (err) {
    console.error('[Analytics] wine-origins error:', err);
    res.status(500).json({ error: 'Failed to fetch wine origins' });
  }
});

// ─────────────────────────────────────────────────────────
// CRASHES
// ─────────────────────────────────────────────────────────
// What broke on someone's device, with nothing about whose it was. The same
// error is one record with a count, so a bad day can't fill the database.
const crashLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 20 });
const crashTotalLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 300, keyBy: () => 'all' });
const browserName = (ua = '') => {
  const device = /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Android/.test(ua) ? 'Android' : 'Computer';
  const app = /Instagram|FBAN|FBAV|TikTok|musical_ly/i.test(ua) ? 'inside another app'
    : /Edg/.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'other browser';
  return `${device}, ${app}`;
};

// POST /api/analytics/crash
router.post('/crash', crashLimiter, crashTotalLimiter, async (req, res) => {
  try {
    const { message, stack, screen, kind } = req.body || {};
    if (!shortString(message, 300)) return res.status(400).json({ error: 'message required' });
    const text = hidePhones(message.slice(0, 300));
    const ref = db.collection('crash_reports').doc(crypto.createHash('sha256').update(text).digest('hex').slice(0, 32));
    const existing = await ref.get();
    const now = new Date();
    await ref.set({
      message: text,
      stack: hidePhones(shortString(stack, 1000) || ''),
      screen: /^[a-z-]{1,30}$/.test(screen) ? screen : 'other',
      browser: browserName(req.headers['user-agent']),
      // Once it has shown someone the error page, it stays marked that way.
      sawErrorPage: kind === 'screen' || (existing.exists && existing.data().sawErrorPage === true),
      count: (existing.exists ? existing.data().count : 0) + 1,
      firstAt: existing.exists ? existing.data().firstAt : now,
      lastAt: now,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('[Analytics] crash report error:', err);
    res.status(500).json({ error: 'Failed to save the report' });
  }
});

// GET /api/analytics/crashes?from=&to= (last seen in those dates)
router.get('/crashes', adminAuth, async (req, res) => {
  try {
    const { fromDate, toDate } = dayRange(req.query);
    const snap = await db.collection('crash_reports')
      .where('lastAt', '>=', fromDate).where('lastAt', '<=', toDate).orderBy('lastAt', 'desc').limit(50).get();
    res.json({ crashes: rows(snap, 'lastAt').map(({ at, firstAt, lastAt, ...c }) => ({
      ...c, firstAt: new Date(millis(firstAt)).toISOString(), lastAt: new Date(at).toISOString(),
    })) });
  } catch (err) {
    console.error('[Analytics] crashes error:', err);
    res.status(500).json({ error: 'Failed to load crashes' });
  }
});

const FEEDBACK_MAX = 500; // same as the form
const feedbackLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  keyBy: (req) => req.user.userId,
  message: "Thanks, that's plenty for now. Please send more in an hour.",
});

// POST /api/analytics/feedback — signed-in people only, under the account
// they are signed in to.
router.post('/feedback', userAuth, feedbackLimiter, async (req, res) => {
  try {
    const { rating, currentScreen, sessionId } = req.body || {};
    const { userId } = req.user;
    const text = shortString(String(req.body?.text || '').trim(), FEEDBACK_MAX) || '';
    const stars = Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : null;
    if (!text && !stars) return res.status(400).json({ error: 'Write something first' });

    await db.collection('feedback').add({
      userId,
      rating: stars,
      text,
      currentScreen: shortString(currentScreen, 64),
      sessionId: shortString(sessionId, 64),
      timestamp: FieldValue.serverTimestamp(),
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('[Analytics] feedback error:', err);
    res.status(500).json({ error: 'Failed to save feedback' });
  }
});

// GET /api/analytics/feedback (admin only)
router.get('/feedback', adminAuth, async (req, res) => {
  try {
    const snap = await db.collection('feedback')
      .orderBy('timestamp', 'desc')
      .limit(100)
      .get();

    // The name, not the account ID: that is the person's phone number.
    const ids = [...new Set(snap.docs.map((doc) => doc.data().userId).filter(Boolean))];
    const people = ids.length ? await db.getAll(...ids.map((id) => db.collection('users').doc(id))) : [];
    const names = Object.fromEntries(people.filter((doc) => doc.exists).map((doc) => [doc.id, doc.data().name || '']));
    const items = snap.docs.map((doc) => {
      const { userId, text, rating, currentScreen, timestamp } = doc.data();
      return {
        id: doc.id,
        name: names[userId] || '',
        text: text || '',
        rating: rating || null,
        currentScreen: currentScreen || null,
        timestamp: timestamp?.toDate?.()?.toISOString() || null,
      };
    });

    res.json({ feedback: items, count: items.length });
  } catch (err) {
    console.error('[Analytics] feedback fetch error:', err);
    res.status(500).json({ error: 'Failed to fetch feedback' });
  }
});

// POST /api/analytics/session-end
router.post('/session-end', userAuth, async (req, res) => {
  try {
    const { userId, sessionId, durationMs } = req.body;
    if (!userId || !sessionId) return res.status(400).json({ error: 'userId and sessionId required' });

    await db.collection('users').doc(userId).collection('sessions').doc(sessionId).update({
      durationMs: durationMs || null,
      endedAt: FieldValue.serverTimestamp(),
    });

    res.json({ ok: true });
  } catch (err) {
    // Session doc may not exist yet — not fatal
    res.json({ ok: true });
  }
});

module.exports = router;
