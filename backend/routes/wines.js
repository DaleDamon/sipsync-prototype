const express = require('express');
const router = express.Router();
const { db, admin } = require('../firebase');
const { adminAuth, superAdminAuth } = require('../middleware/adminAuth');
const { userAuth } = require('../middleware/userAuth');
const { getWineCache, invalidateWineCache } = require('../utils/wineCache');
const { wineIdentityKey } = require('../utils/wineIdentity');
const { HISTORY_COLLECTION, buildEntry, cleanSource } = require('../utils/wineHistory');

// POST /api/wines/restaurant/:restaurantId/add
// Add a wine to a restaurant's wine list
router.post('/restaurant/:restaurantId/add', adminAuth, superAdminAuth, async (req, res) => {
  try {
    const { restaurantId } = req.params;
    const {
      year,
      producer,
      varietal,
      region,
      name,
      type,
      acidity,
      tannins,
      bodyWeight,
      flavorProfile,
      sweetnessLevel,
      price,
      glassPrice,
    } = req.body;

    // Support both new format (producer/varietal) and old format (name)
    const hasNewFormat = producer || varietal;
    const hasOldFormat = name;

    if (!type) {
      return res.status(400).json({ error: 'Wine type is required' });
    }

    // Validate new format fields if provided
    if (hasNewFormat) {
      if (!producer || !producer.trim()) {
        return res.status(400).json({ error: 'Producer is required' });
      }

      if (!varietal || !varietal.trim()) {
        return res.status(400).json({ error: 'Varietal is required' });
      }

      if (!region || !region.trim()) {
        return res.status(400).json({ error: 'Region is required' });
      }
    } else if (!hasOldFormat) {
      // If neither new nor old format provided, error
      return res.status(400).json({
        error: 'Either provide (producer, varietal, region) or (name) field'
      });
    }

    // Validate wine type
    const validTypes = ['red', 'white', 'rosé', 'sparkling', 'dessert'];
    if (!validTypes.includes(type)) {
      return res.status(400).json({
        error: `Invalid wine type "${type}". Must be one of: ${validTypes.join(', ')}`
      });
    }

    // Validate acidity if provided
    const validAcidity = ['low', 'medium', 'high'];
    if (acidity && !validAcidity.includes(acidity)) {
      return res.status(400).json({
        error: `Invalid acidity "${acidity}". Must be one of: ${validAcidity.join(', ')}`
      });
    }

    // Validate tannins if provided
    const validTannins = ['low', 'medium', 'high'];
    if (tannins && !validTannins.includes(tannins)) {
      return res.status(400).json({
        error: `Invalid tannins "${tannins}". Must be one of: ${validTannins.join(', ')}`
      });
    }

    // Validate bodyWeight if provided
    const validBodyWeight = ['light', 'medium', 'full'];
    if (bodyWeight && !validBodyWeight.includes(bodyWeight)) {
      return res.status(400).json({
        error: `Invalid bodyWeight "${bodyWeight}". Must be one of: ${validBodyWeight.join(', ')}`
      });
    }

    // Validate sweetnessLevel if provided
    const validSweetness = ['dry', 'medium', 'sweet'];
    if (sweetnessLevel && !validSweetness.includes(sweetnessLevel)) {
      return res.status(400).json({
        error: `Invalid sweetnessLevel "${sweetnessLevel}". Must be one of: ${validSweetness.join(', ')}`
      });
    }

    // Validate price
    if (typeof price !== 'undefined' && (typeof price !== 'number' || price < 0)) {
      return res.status(400).json({ error: 'Price must be a non-negative number' });
    }

    // Validate flavorProfile is an array
    if (flavorProfile && !Array.isArray(flavorProfile)) {
      return res.status(400).json({ error: 'flavorProfile must be an array of flavor strings' });
    }

    const wine = {
      // New format fields (if provided)
      ...(hasNewFormat && {
        year: year || '',
        producer: producer.trim(),
        varietal: varietal.trim(),
        region: region.trim(),
      }),
      // Old format field (if provided, for backward compatibility)
      ...(hasOldFormat && { name }),
      // Common fields
      type,
      acidity: acidity || 'medium',
      tannins: tannins || 'medium',
      bodyWeight: bodyWeight || 'medium',
      flavorProfile: flavorProfile || [],
      sweetnessLevel: sweetnessLevel || 'dry',
      price: price || 0,
      glassPrice: (glassPrice && parseFloat(glassPrice) > 0) ? parseFloat(glassPrice) : null,
      inventoryStatus: 'normal',
      createdAt: new Date(),
    };

    const wineRef = db
      .collection('restaurants')
      .doc(restaurantId)
      .collection('wines')
      .doc();
    const batch = db.batch();
    batch.set(wineRef, wine);
    const historyEntry = buildEntry({
      action: 'added',
      restaurantId,
      wineId: wineRef.id,
      after: wine,
      context: {
        source: 'single-add',
        batchId: db.collection(HISTORY_COLLECTION).doc().id,
        by: req.admin && req.admin.email,
        at: admin.firestore.FieldValue.serverTimestamp(),
      },
    });
    batch.set(db.collection(HISTORY_COLLECTION).doc(), historyEntry);
    await batch.commit();

    invalidateWineCache();

    res.json({
      message: 'Wine added successfully',
      wineId: wineRef.id,
      wine,
    });
  } catch (error) {
    console.error('Error adding wine:', error);
    res.status(500).json({ error: 'Failed to add wine' });
  }
});

// GET /api/wines/restaurant/:restaurantId
// Get all wines for a restaurant
router.get('/restaurant/:restaurantId', async (req, res) => {
  try {
    const { restaurantId } = req.params;

    const winesSnapshot = await db
      .collection('restaurants')
      .doc(restaurantId)
      .collection('wines')
      .get();

    const wines = [];
    winesSnapshot.forEach((doc) => {
      wines.push({
        wineId: doc.id,
        ...doc.data(),
      });
    });

    res.json({
      restaurantId,
      wines,
      count: wines.length,
    });
  } catch (error) {
    console.error('Error getting wines:', error);
    res.status(500).json({ error: 'Failed to get wines' });
  }
});

// GET /api/wines/search
// Search for wines across all restaurants by keyword
router.get('/search', async (req, res) => {
  try {
    const { keyword } = req.query;

    if (!keyword || keyword.trim().length < 2) {
      return res.status(400).json({
        error: 'Keyword is required and must be at least 2 characters'
      });
    }

    // Normalize for matching: lowercase, strip accents, collapse
    // punctuation to spaces — "cote" finds "Côte", and parenthetical
    // varietal forms like "Barolo (Nebbiolo)" tokenize cleanly.
    const normalize = (s) => String(s ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

    const tokens = normalize(keyword).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      return res.status(400).json({
        error: 'Keyword is required and must be at least 2 characters'
      });
    }
    const phrase = tokens.join(' ');

    // C5 filters/sort (2026-12-02): btgOnly keeps wines with a glass price;
    // maxGlassPrice keeps glass pours at or under the ceiling (implies
    // by-the-glass); sort=price_asc|price_desc orders by effective price
    // (glass price in a by-the-glass context, else bottle price).
    const btgOnly = req.query.btgOnly === 'true';
    const maxGlass = parseFloat(req.query.maxGlassPrice);
    const hasMaxGlass = Number.isFinite(maxGlass) && maxGlass > 0;
    const sort = ['price_asc', 'price_desc'].includes(req.query.sort) ? req.query.sort : null;
    const btgContext = btgOnly || hasMaxGlass;

    const { wines, restaurantLastUpdated } = await getWineCache(db);

    // A wine matches if EVERY token appears in at least one searchable
    // field — tokens may live in different fields, so "barolo 2016" and
    // "campillo tempranillo" match. Rank: exact-phrase field match first,
    // then all-tokens-in-producer, then all-tokens-in-varietal, then rest.
    const matched = [];
    for (const wine of wines) {
      const fields = {
        producer: normalize(wine.producer),
        varietal: normalize(wine.varietal),
        region: normalize(wine.region),
        year: normalize(wine.year),
      };
      const haystacks = [fields.producer, fields.varietal, fields.region, fields.year];
      if (!tokens.every(t => haystacks.some(h => h.includes(t)))) continue;

      const glass = typeof wine.glassPrice === 'number' ? wine.glassPrice : 0;
      if (btgOnly && !(glass > 0)) continue;
      if (hasMaxGlass && !(glass > 0 && glass <= maxGlass)) continue;

      let rank = 3;
      if (fields.producer.includes(phrase) || fields.varietal.includes(phrase) || fields.region.includes(phrase)) {
        rank = 0;
      } else if (tokens.every(t => fields.producer.includes(t))) {
        rank = 1;
      } else if (tokens.every(t => fields.varietal.includes(t))) {
        rank = 2;
      }
      matched.push({ wine, rank });
    }
    if (sort) {
      const dir = sort === 'price_asc' ? 1 : -1;
      const effPrice = (w) => {
        const p = btgContext ? w.glassPrice : w.price;
        return typeof p === 'number' && p > 0 ? p : null;
      };
      matched.sort((a, b) => {
        const pa = effPrice(a.wine);
        const pb = effPrice(b.wine);
        if (pa === null && pb === null) return (a.rank - b.rank) || (a.wine.producer || '').localeCompare(b.wine.producer || '');
        if (pa === null) return 1; // missing price always last, either direction
        if (pb === null) return -1;
        return ((pa - pb) * dir) || (a.rank - b.rank);
      });
    } else {
      matched.sort((a, b) => a.rank - b.rank);
    }

    const totalMatched = matched.length;

    // Search instrumentation (audit H3): term + result count, no user
    // identity attached. Fire-and-forget — never blocks or fails a search.
    db.collection('searchLogs').add({
      term: keyword,
      resultCount: totalMatched,
      createdAt: new Date(),
    }).catch(() => {});
    console.log(`[SEARCH] term="${keyword}" results=${totalMatched}`);

    // Optional pagination over the ranked flat list. When limit/offset
    // are absent the historical unbounded response is preserved.
    const limit = parseInt(req.query.limit, 10);
    const offset = parseInt(req.query.offset, 10) || 0;
    const page = Number.isInteger(limit) && limit > 0
      ? matched.slice(offset, offset + limit)
      : matched.slice(offset);

    // Group by restaurant; groups are ordered by their best wine's rank,
    // then name. Wines keep rank order within a group.
    const byRestaurant = {};
    for (const { wine, rank } of page) {
      if (!byRestaurant[wine.restaurantId]) {
        byRestaurant[wine.restaurantId] = {
          restaurantId: wine.restaurantId,
          restaurantName: wine.restaurantName,
          restaurantCity: wine.restaurantCity,
          lastUpdated: (restaurantLastUpdated && restaurantLastUpdated[wine.restaurantId]) || null,
          bestRank: rank,
          wines: [],
        };
      }
      // Shared wine identity (Batch A): same key the parser dedupe and
      // the portal use — see backend/utils/wineIdentity.js.
      const matchKey = wineIdentityKey(wine);
      byRestaurant[wine.restaurantId].wines.push({
        wineId: wine.wineId,
        year: wine.year || '',
        producer: wine.producer || '',
        varietal: wine.varietal || '',
        region: wine.region || '',
        type: wine.type || '',
        price: wine.price || 0,
        glassPrice: wine.glassPrice || 0,
        acidity: wine.acidity || '',
        tannins: wine.tannins || '',
        bodyWeight: wine.bodyWeight || '',
        sweetnessLevel: wine.sweetnessLevel || '',
        flavorProfile: wine.flavorProfile || [],
        flagCount: wine.flagCount || 0,
        matchKey,
      });
    }

    // With a price sort, groups keep the flat list's order (a group leads
    // with its cheapest/priciest wine); otherwise groups are ordered by
    // their best wine's rank, then name, as before.
    const grouped = Object.values(byRestaurant);
    const results = (sort ? grouped : grouped.sort((a, b) => (a.bestRank - b.bestRank) || a.restaurantName.localeCompare(b.restaurantName)))
      .map(({ bestRank, ...rest }) => rest);

    res.json({ results, totalWines: totalMatched, searchTerm: keyword });

  } catch (error) {
    console.error('Error searching wines:', error);
    res.status(500).json({ error: 'Wine search failed' });
  }
});

// POST /api/wines/flag
// User flags a wine as having an issue
router.post('/flag', userAuth, async (req, res) => {
  try {
    const { restaurantId, restaurantName, wineId, wineName, flagType, note } = req.body;
    const userId = req.user.userId;

    if (!restaurantId || !wineId || !flagType) {
      return res.status(400).json({ error: 'restaurantId, wineId, and flagType are required' });
    }

    const validFlagTypes = ['unavailable', 'wrong_price', 'wrong_details'];
    if (!validFlagTypes.includes(flagType)) {
      return res.status(400).json({ error: 'Invalid flagType' });
    }

    // Prevent duplicate flags from the same user on the same wine
    const existing = await db.collection('wine_flags')
      .where('userId', '==', userId)
      .where('wineId', '==', wineId)
      .get();

    if (!existing.empty) {
      return res.status(409).json({ error: 'You have already reported this wine' });
    }

    await db.collection('wine_flags').add({
      restaurantId,
      restaurantName: restaurantName || '',
      wineId,
      wineName: wineName || '',
      userId,
      flagType,
      note: note || '',
      timestamp: new Date(),
      resolved: false,
    });

    // Increment flagCount on the wine document
    const wineRef = db.collection('restaurants').doc(restaurantId).collection('wines').doc(wineId);
    await wineRef.update({ flagCount: admin.firestore.FieldValue.increment(1) });

    res.json({ success: true });
  } catch (error) {
    console.error('Error flagging wine:', error);
    res.status(500).json({ error: 'Failed to submit report' });
  }
});

// GET /api/wines/flags
// Admin: get all unresolved flags
router.get('/flags', adminAuth, async (req, res) => {
  try {
    const snapshot = await db.collection('wine_flags')
      .where('resolved', '==', false)
      .get();

    const flags = [];
    snapshot.forEach(doc => {
      flags.push({ flagId: doc.id, ...doc.data() });
    });

    flags.sort((a, b) => {
      const ta = a.timestamp?.toDate?.() || new Date(a.timestamp);
      const tb = b.timestamp?.toDate?.() || new Date(b.timestamp);
      return tb - ta;
    });

    res.json({ flags });
  } catch (error) {
    console.error('Error fetching flags:', error);
    res.status(500).json({ error: 'Failed to fetch flags' });
  }
});

// POST /api/wines/flags/:flagId/resolve
// Admin: mark a flag as resolved
router.post('/flags/:flagId/resolve', adminAuth, async (req, res) => {
  try {
    const { flagId } = req.params;
    await db.collection('wine_flags').doc(flagId).update({
      resolved: true,
      resolvedAt: new Date(),
    });
    res.json({ success: true });
  } catch (error) {
    console.error('Error resolving flag:', error);
    res.status(500).json({ error: 'Failed to resolve flag' });
  }
});

// GET /api/wines/:wineId
// Get a specific wine
router.get('/:wineId', async (req, res) => {
  try {
    const { wineId } = req.params;

    // This would need restaurant context in production
    // For now, returning a placeholder
    res.json({
      message: 'Get specific wine - needs restaurant context',
    });
  } catch (error) {
    console.error('Error getting wine:', error);
    res.status(500).json({ error: 'Failed to get wine' });
  }
});

// POST /api/wines/restaurant/:restaurantId/batch
// Batch add/update/delete wines (admin only)
router.post('/restaurant/:restaurantId/batch', adminAuth, superAdminAuth, async (req, res) => {
  try {
    const { restaurantId } = req.params;
    const { operations } = req.body;

    if (!operations || !Array.isArray(operations)) {
      return res.status(400).json({ error: 'operations array is required' });
    }

    const winesRef = db.collection('restaurants').doc(restaurantId).collection('wines');
    const historyRef = db.collection(HISTORY_COLLECTION);
    let added = 0, updated = 0, deleted = 0, historyEntries = 0;

    // Every save gets one batchId so its history entries can be read as a
    // unit ("what changed in this upload").
    const historyContext = {
      source: cleanSource(req.body.source),
      batchId: historyRef.doc().id,
      by: req.admin && req.admin.email,
      at: admin.firestore.FieldValue.serverTimestamp(),
    };

    // Firestore batches cap at 500 writes. Commit the operations in chunks
    // so large saves (e.g. a manual edit touching a 2,000-wine list) succeed
    // instead of failing the whole batch. Each operation can write a history
    // entry next to the wine write, so a chunk of 200 stays at 400 writes or
    // fewer. Counts accumulate across chunks; if a later chunk fails, earlier
    // chunks stay committed (history included) and the error is logged.
    const CHUNK_SIZE = 200;
    for (let start = 0; start < operations.length; start += CHUNK_SIZE) {
      const chunk = operations.slice(start, start + CHUNK_SIZE);

      // Read the current version of every wine this chunk updates or
      // deletes, so history records what it was before.
      const existingIds = [...new Set(chunk
        .filter((op) => (op.action === 'update' && op.wineId && op.wine) ||
          (op.action === 'delete' && op.wineId))
        .map((op) => op.wineId))];
      const before = new Map();
      if (existingIds.length > 0) {
        const docs = await db.getAll(...existingIds.map((id) => winesRef.doc(id)));
        docs.forEach((doc) => { if (doc.exists) before.set(doc.id, doc.data()); });
      }

      const batch = db.batch();
      const record = (entry) => {
        if (!entry) return;
        batch.set(historyRef.doc(), entry);
        historyEntries++;
      };

      for (const op of chunk) {
        if (op.action === 'add' && op.wine) {
          const docRef = winesRef.doc();
          const wine = {
            ...op.wine,
            price: parseFloat(op.wine.price) || 0,
            flavorProfile: op.wine.flavorProfile || [],
            inventoryStatus: op.wine.inventoryStatus || 'available',
            createdAt: new Date()
          };
          batch.set(docRef, wine);
          record(buildEntry({ action: 'added', restaurantId, wineId: docRef.id, after: wine, context: historyContext }));
          added++;
        } else if (op.action === 'update' && op.wineId && op.wine) {
          const docRef = winesRef.doc(op.wineId);
          const changes = {
            ...op.wine,
            price: parseFloat(op.wine.price) || 0,
            updatedAt: new Date()
          };
          batch.update(docRef, changes);
          const prev = before.get(op.wineId);
          record(buildEntry({
            action: 'changed', restaurantId, wineId: op.wineId,
            before: prev, after: prev ? { ...prev, ...changes } : null, context: historyContext,
          }));
          updated++;
        } else if (op.action === 'delete' && op.wineId) {
          const docRef = winesRef.doc(op.wineId);
          batch.delete(docRef);
          record(buildEntry({
            action: 'removed', restaurantId, wineId: op.wineId,
            before: before.get(op.wineId), context: historyContext,
          }));
          deleted++;
        }
      }
      await batch.commit();
    }
    invalidateWineCache();

    // Keep wineCount on the restaurant document current so GET /restaurants skips subcollection queries
    const currentWines = await db.collection('restaurants').doc(restaurantId).collection('wines').get();
    await db.collection('restaurants').doc(restaurantId).update({ wineCount: currentWines.size });

    res.json({
      message: 'Batch operation completed',
      added,
      updated,
      deleted,
      total: added + updated + deleted,
      historyEntries,
      historyBatchId: historyContext.batchId
    });
  } catch (error) {
    console.error('Error in batch operation:', error);
    res.status(500).json({ error: 'Batch operation failed' });
  }
});

module.exports = router;
