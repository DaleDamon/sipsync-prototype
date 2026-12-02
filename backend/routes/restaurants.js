const express = require('express');
const router = express.Router();
const { db } = require('../firebase');
const QRCode = require('qrcode');
const { adminAuth, superAdminAuth } = require('../middleware/adminAuth');
const { FieldValue } = require('firebase-admin/firestore');
const geocoding = require('../services/geocoding');
const { invalidateWineCache, getWineCache } = require('../utils/wineCache');

console.log('[RESTAURANTS.JS] Module loaded');

// First: GET /api/restaurants - Get all restaurants with wine count
router.get('/', async (req, res) => {
  console.log('[RESTAURANTS GET /] Route called');
  try {
    const restaurantsSnapshot = await db.collection('restaurants').get();
    console.log(`[RESTAURANTS GET /] Found ${restaurantsSnapshot.size} restaurants`);

    // Per-restaurant last-updated stamps from the wine cache (1.3)
    const { restaurantLastUpdated } = await getWineCache(db);

    const restaurants = await Promise.all(restaurantsSnapshot.docs.map(async (doc) => {
      const rest = doc.data();
      rest.id = doc.id;
      rest.restaurantId = doc.id;
      rest.lastUpdated = (restaurantLastUpdated && restaurantLastUpdated[doc.id]) || null;

      // Use stored wineCount if available; otherwise fall back to subcollection query
      if (typeof rest.wineCount !== 'number') {
        const winesSnapshot = await db.collection('restaurants').doc(doc.id).collection('wines').get();
        rest.wineCount = winesSnapshot.size;
      }

      return rest;
    }));

    console.log(`[RESTAURANTS GET /] Sending response with ${restaurants.length} restaurants`);
    res.json({ restaurants, count: restaurants.length });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: 'Failed to get restaurants' });
  }
});

// GET /api/restaurants/:restaurantId/last-updated - Get the last menu sync
// timestamp: the latest upload OR the latest verified-unchanged sync check
// (lastMenuSyncAt), whichever is newer.
router.get('/:restaurantId/last-updated', async (req, res) => {
  console.log('[RESTAURANTS GET /:restaurantId/last-updated] Route called');
  try {
    const { restaurantId } = req.params;
    const toIso = (ts) => ts && ts.toDate ? ts.toDate().toISOString()
      : (typeof ts === 'string' ? ts : null);

    const restDoc = await db.collection('restaurants').doc(restaurantId).get();
    const syncIso = restDoc.exists ? toIso(restDoc.data().lastMenuSyncAt) : null;

    // Latest upload, if any
    const historySnapshot = await db
      .collection('restaurants')
      .doc(restaurantId)
      .collection('uploadHistory')
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get();

    let uploadIso = null;
    let uploadCount;
    if (!historySnapshot.empty) {
      const lastUpload = historySnapshot.docs[0].data();
      uploadIso = toIso(lastUpload.createdAt) ||
        (lastUpload.createdAt ? new Date(lastUpload.createdAt).toISOString() : null);
      uploadCount = lastUpload.wineCount;
    }

    if (uploadIso || syncIso) {
      const syncWins = syncIso && (!uploadIso || syncIso > uploadIso);
      return res.json({
        lastUpdated: syncWins ? syncIso : uploadIso,
        source: syncWins ? 'menuSync' : 'uploadHistory',
        wineCount: uploadCount
      });
    }

    // Fallback: query wines collection
    const winesSnapshot = await db
      .collection('restaurants')
      .doc(restaurantId)
      .collection('wines')
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get();

    if (!winesSnapshot.empty) {
      const lastWine = winesSnapshot.docs[0].data();
      console.log(`[RESTAURANTS GET /:restaurantId/last-updated] Found wine createdAt: ${lastWine.createdAt}`);
      return res.json({
        lastUpdated: lastWine.createdAt,
        source: 'wines'
      });
    }

    console.log(`[RESTAURANTS GET /:restaurantId/last-updated] No timestamp found`);
    res.json({ lastUpdated: null, source: null });
  } catch (error) {
    console.error('[RESTAURANTS GET /:restaurantId/last-updated] Error:', error);
    res.status(500).json({ error: 'Failed to fetch last updated date' });
  }
});

// POST /api/restaurants/:restaurantId/menu-sync - Record that the restaurant's
// published menu was checked and matches SipSync (no upload needed). Moves
// the freshness stamp shown to users as "Menu synced". Superadmin only.
router.post('/:restaurantId/menu-sync', adminAuth, superAdminAuth, async (req, res) => {
  try {
    const { restaurantId } = req.params;
    const ref = db.collection('restaurants').doc(restaurantId);
    const doc = await ref.get();
    if (!doc.exists) {
      return res.status(404).json({ error: 'Restaurant not found' });
    }
    await ref.update({ lastMenuSyncAt: FieldValue.serverTimestamp() });
    invalidateWineCache();
    const after = await ref.get();
    const ts = after.data().lastMenuSyncAt;
    res.json({
      success: true,
      lastMenuSyncAt: ts && ts.toDate ? ts.toDate().toISOString() : null
    });
  } catch (error) {
    console.error('[RESTAURANTS POST /:restaurantId/menu-sync] Error:', error);
    res.status(500).json({ error: 'Failed to record menu sync' });
  }
});

// NEW: POST /api/restaurants - Create restaurant with address and geocoding
router.post('/', adminAuth, superAdminAuth, async (req, res) => {
  try {
    const { name, address, contact } = req.body;

    // Validate required fields
    if (!name) {
      return res.status(400).json({ error: 'Restaurant name is required' });
    }

    if (!address || !address.street || !address.city || !address.state || !address.zipCode) {
      return res.status(400).json({ error: 'Complete address required (street, city, state, zipCode)' });
    }

    // Geocode address to get coordinates
    let coordinates;
    try {
      const coords = await geocoding.geocodeAddress(address);
      coordinates = {
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
        source: process.env.GEOCODING_PROVIDER || 'google',
        lastUpdated: new Date().toISOString()
      };
    } catch (geocodeError) {
      console.error('Geocoding error:', geocodeError);
      return res.status(400).json({
        error: 'Geocoding failed',
        message: geocodeError.message,
        suggestion: 'Please verify the address is correct'
      });
    }

    // Create restaurant document
    const restaurantData = {
      name,
      city: address.city,
      address: {
        street: address.street,
        city: address.city,
        state: address.state,
        zipCode: address.zipCode,
        country: address.country || 'USA',
        neighborhood: address.neighborhood || ''
      },
      coordinates,
      contact: contact || {},
      // Backward compatibility - keep old latitude/longitude fields
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
      location: {},
      wineList: [],
      menu: [],
      createdAt: new Date()
    };

    const restaurantRef = await db.collection('restaurants').add(restaurantData);
    const restaurantId = restaurantRef.id;

    // Generate QR code
    const baseUrl = process.env.SIPSYNC_BASE_URL || 'http://localhost:3000';
    const qrUrl = `${baseUrl}/restaurant/${restaurantId}`;
    const qrCode = await QRCode.toDataURL(qrUrl);

    await restaurantRef.update({ qrCodeUrl: qrUrl });

    res.json({
      message: 'Restaurant created successfully',
      restaurantId,
      restaurant: { ...restaurantData, id: restaurantId, qrCodeUrl: qrUrl, qrCodeImage: qrCode }
    });
  } catch (error) {
    console.error('Error creating restaurant:', error);
    res.status(500).json({ error: 'Failed to create restaurant', message: error.message });
  }
});

// Third: GET /api/restaurants/:restaurantId
router.get('/:restaurantId', async (req, res) => {
  try {
    const { restaurantId } = req.params;
    const restaurantDoc = await db.collection('restaurants').doc(restaurantId).get();

    if (!restaurantDoc.exists) {
      return res.status(404).json({ error: 'Restaurant not found' });
    }

    res.json({ restaurantId, ...restaurantDoc.data() });
  } catch (error) {
    console.error('Error getting restaurant:', error);
    res.status(500).json({ error: 'Failed to get restaurant' });
  }
});

// Fourth: PUT /api/restaurants/:restaurantId - Update restaurant (address triggers re-geocoding)
router.put('/:restaurantId', adminAuth, superAdminAuth, async (req, res) => {
  try {
    const { restaurantId } = req.params;
    const { name, address, contact } = req.body;

    const restaurantDoc = await db.collection('restaurants').doc(restaurantId).get();
    if (!restaurantDoc.exists) {
      return res.status(404).json({ error: 'Restaurant not found' });
    }

    const updates = {};

    // Update name if provided
    if (name) {
      updates.name = name;
    }

    // Update address and re-geocode if address is provided
    if (address) {
      // Validate address fields
      if (!address.street || !address.city || !address.state || !address.zipCode) {
        return res.status(400).json({ error: 'Complete address required (street, city, state, zipCode)' });
      }

      // Re-geocode address
      try {
        const coords = await geocoding.geocodeAddress(address);

        updates.address = {
          street: address.street,
          city: address.city,
          state: address.state,
          zipCode: address.zipCode,
          country: address.country || 'USA',
          neighborhood: address.neighborhood || ''
        };

        updates.coordinates = {
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
          source: process.env.GEOCODING_PROVIDER || 'google',
          lastUpdated: new Date().toISOString()
        };

        updates.city = address.city;

        // Backward compatibility
        updates.latitude = coords.latitude;
        updates.longitude = coords.longitude;
      } catch (geocodeError) {
        console.error('Geocoding error:', geocodeError);
        return res.status(400).json({
          error: 'Geocoding failed',
          message: geocodeError.message,
          suggestion: 'Please verify the address is correct'
        });
      }
    }

    // Update contact if provided
    if (contact) {
      updates.contact = contact;
    }

    // Perform update
    await db.collection('restaurants').doc(restaurantId).update(updates);

    res.json({
      message: 'Restaurant updated successfully',
      restaurantId,
      updates
    });
  } catch (error) {
    console.error('Error updating restaurant:', error);
    res.status(500).json({ error: 'Failed to update restaurant', message: error.message });
  }
});

// DELETE /api/restaurants/:restaurantId - Remove restaurant and all its data (admin only)
router.delete('/:restaurantId', adminAuth, superAdminAuth, async (req, res) => {
  try {
    const { restaurantId } = req.params;
    const restaurantRef = db.collection('restaurants').doc(restaurantId);
    const restaurantDoc = await restaurantRef.get();

    if (!restaurantDoc.exists) {
      return res.status(404).json({ error: 'Restaurant not found' });
    }

    const { name } = restaurantDoc.data();

    // recursiveDelete removes the document and everything under it
    // (wines, uploadHistory, and any other subcollections)
    await db.recursiveDelete(restaurantRef);
    invalidateWineCache();

    res.json({
      message: 'Restaurant removed successfully',
      restaurantId,
      name
    });
  } catch (error) {
    console.error('Error removing restaurant:', error);
    res.status(500).json({ error: 'Failed to remove restaurant', message: error.message });
  }
});

module.exports = router;
