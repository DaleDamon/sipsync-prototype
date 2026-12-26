const express = require('express');
const router = express.Router();
const { db } = require('../firebase');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const { adminAuth, superAdminAuth } = require('../middleware/adminAuth');
const { rateLimit } = require('../middleware/rateLimit');
const { getWineCache, markChanged } = require('../utils/wineCache');
const { HISTORY_COLLECTION } = require('../utils/wineHistory');
const { getAdminJwtSecret } = require('../utils/tokenSecrets');

// Rate limit for the admin login endpoint (Phase 0.5)
const adminLoginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20 });

// POST /api/admin/login
router.post('/login', adminLoginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Look up admin in Firestore
    const adminDoc = await db.collection('admins').doc(email).get();

    if (!adminDoc.exists) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const adminData = adminDoc.data();

    // Compare password
    const passwordMatch = await bcrypt.compare(password, adminData.passwordHash);
    if (!passwordMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Batch E6: scoped (restaurant) admin accounts are retired — under the
    // consumer-first strategy the portal is superadmin-only.
    if (adminData.role !== 'superadmin') {
      return res.status(403).json({ error: 'This portal is restricted to superadmin accounts' });
    }

    // Generate JWT (admin tokens sign with the admin secret — Batch A)
    const token = jwt.sign(
      {
        adminId: email,
        email: email,
        role: adminData.role,
        restaurantId: adminData.restaurantId || null
      },
      getAdminJwtSecret(),
      { expiresIn: '30d' }
    );

    res.json({
      message: 'Admin logged in successfully',
      token,
      adminId: email,
      email,
      role: adminData.role,
      restaurantId: adminData.restaurantId || null
    });
  } catch (error) {
    console.error('Error during admin login:', error);
    res.status(500).json({ error: 'Failed to log in' });
  }
});

// POST /api/admin/register (super admin only)
router.post('/register', adminAuth, superAdminAuth, async (req, res) => {
  try {
    const { email, password, role, restaurantId } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    if (!['admin', 'superadmin'].includes(role)) {
      return res.status(400).json({ error: 'Role must be "admin" or "superadmin"' });
    }

    // Check if admin already exists
    const existingAdmin = await db.collection('admins').doc(email).get();
    if (existingAdmin.exists) {
      return res.status(409).json({ error: 'Admin with this email already exists' });
    }

    // If role is admin, restaurantId is required
    if (role === 'admin' && !restaurantId) {
      return res.status(400).json({ error: 'Restaurant ID is required for admin role' });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 10);

    // Create admin document
    await db.collection('admins').doc(email).set({
      email,
      passwordHash,
      role,
      restaurantId: restaurantId || null,
      createdAt: new Date()
    });

    res.status(201).json({
      message: 'Admin created successfully',
      email,
      role,
      restaurantId: restaurantId || null
    });
  } catch (error) {
    console.error('Error registering admin:', error);
    res.status(500).json({ error: 'Failed to register admin' });
  }
});

// GET /api/admin/profile (any admin)
router.get('/profile', adminAuth, async (req, res) => {
  try {
    const adminDoc = await db.collection('admins').doc(req.admin.email).get();

    if (!adminDoc.exists) {
      return res.status(404).json({ error: 'Admin not found' });
    }

    const adminData = adminDoc.data();
    const result = {
      email: adminData.email,
      role: adminData.role,
      restaurantId: adminData.restaurantId,
      createdAt: adminData.createdAt
    };

    // If admin has a restaurant, fetch its details
    if (adminData.restaurantId) {
      const restaurantDoc = await db.collection('restaurants').doc(adminData.restaurantId).get();
      if (restaurantDoc.exists) {
        result.restaurant = {
          id: restaurantDoc.id,
          ...restaurantDoc.data()
        };
      }
    }

    res.json(result);
  } catch (error) {
    console.error('Error getting admin profile:', error);
    res.status(500).json({ error: 'Failed to get admin profile' });
  }
});

// GET /api/admin/restaurants (super admin only)
router.get('/restaurants', adminAuth, superAdminAuth, async (req, res) => {
  try {
    const snapshot = await db.collection('restaurants').get();
    const restaurants = [];

    snapshot.forEach(doc => {
      restaurants.push({
        id: doc.id,
        ...doc.data()
      });
    });

    res.json({ restaurants });
  } catch (error) {
    console.error('Error getting restaurants:', error);
    res.status(500).json({ error: 'Failed to get restaurants' });
  }
});

// GET /api/admin/portfolio-health (super admin only)
// H4: one cache-backed view of portfolio freshness and data quality —
// per-restaurant wine counts, by-the-glass coverage, menu-sync age, and
// data exception counts. Replaces the ~100 per-restaurant API calls a
// manual health sweep used to take; also feeds the weekly refresh queue.
router.get('/portfolio-health', adminAuth, superAdminAuth, async (req, res) => {
  try {
    const { wines, restaurantLastUpdated } = await getWineCache(db);

    // Seed from the restaurant list so zero-wine restaurants still appear.
    const restaurantsSnap = await db.collection('restaurants').select('name', 'city').get();
    const byRestaurant = new Map();
    restaurantsSnap.forEach(doc => {
      const data = doc.data();
      byRestaurant.set(doc.id, {
        restaurantId: doc.id,
        name: data.name || 'Unnamed Restaurant',
        city: data.city || '',
        wineCount: 0,
        glassCount: 0,
        exceptions: { nonNumericPrice: 0, missingYear: 0, noPrice: 0 },
      });
    });

    for (const wine of wines) {
      const entry = byRestaurant.get(wine.restaurantId);
      if (!entry) continue;
      entry.wineCount++;
      const bottle = typeof wine.price === 'number' ? wine.price : 0;
      const glass = typeof wine.glassPrice === 'number' ? wine.glassPrice : 0;
      if (glass > 0) entry.glassCount++;
      if (wine.price !== undefined && wine.price !== null && typeof wine.price !== 'number') {
        entry.exceptions.nonNumericPrice++;
      }
      if (!wine.year) entry.exceptions.missingYear++;
      if (!(bottle > 0) && !(glass > 0)) entry.exceptions.noPrice++;
    }

    const now = Date.now();
    const restaurants = [...byRestaurant.values()].map(entry => {
      const lastUpdated = (restaurantLastUpdated && restaurantLastUpdated[entry.restaurantId]) || null;
      return {
        ...entry,
        glassCoveragePct: entry.wineCount ? Math.round((entry.glassCount / entry.wineCount) * 1000) / 10 : 0,
        lastUpdated,
        ageDays: lastUpdated ? Math.floor((now - new Date(lastUpdated).getTime()) / 86400000) : null,
      };
    // Stalest first; never-synced (null age) counts as stalest.
    }).sort((a, b) => (b.ageDays ?? Number.MAX_SAFE_INTEGER) - (a.ageDays ?? Number.MAX_SAFE_INTEGER));

    const totals = {
      restaurants: restaurants.length,
      wines: restaurants.reduce((sum, r) => sum + r.wineCount, 0),
      glassWines: restaurants.reduce((sum, r) => sum + r.glassCount, 0),
      staleOver30Days: restaurants.filter(r => r.ageDays === null || r.ageDays > 30).length,
      exceptions: {
        nonNumericPrice: restaurants.reduce((sum, r) => sum + r.exceptions.nonNumericPrice, 0),
        missingYear: restaurants.reduce((sum, r) => sum + r.exceptions.missingYear, 0),
        noPrice: restaurants.reduce((sum, r) => sum + r.exceptions.noPrice, 0),
      },
    };
    totals.glassCoveragePct = totals.wines ? Math.round((totals.glassWines / totals.wines) * 1000) / 10 : 0;

    res.json({ generatedAt: new Date().toISOString(), totals, restaurants });
  } catch (error) {
    console.error('Error building portfolio health:', error);
    res.status(500).json({ error: 'Failed to build portfolio health' });
  }
});

// POST /api/admin/upload-history
router.post('/upload-history', adminAuth, superAdminAuth, async (req, res) => {
  try {
    const { restaurantId, uploadType, wineCount, summary } = req.body;

    if (!restaurantId || !uploadType) {
      return res.status(400).json({ error: 'Restaurant ID and upload type are required' });
    }

    const { storedPaths } = req.body;

    const historyRef = await db.collection('restaurants').doc(restaurantId)
      .collection('uploadHistory').add({
        uploadType,
        wineCount: wineCount || 0,
        summary: summary || '',
        uploadedBy: req.admin.email,
        createdAt: new Date(),
        ...(storedPaths && storedPaths.length > 0 ? { storedPaths } : {})
      });
    await markChanged(db, restaurantId);

    res.status(201).json({
      message: 'Upload history recorded',
      historyId: historyRef.id
    });
  } catch (error) {
    console.error('Error recording upload history:', error);
    res.status(500).json({ error: 'Failed to record upload history' });
  }
});

// GET /api/admin/upload-history/:restaurantId
router.get('/upload-history/:restaurantId', adminAuth, async (req, res) => {
  try {
    const { restaurantId } = req.params;

    const snapshot = await db.collection('restaurants').doc(restaurantId)
      .collection('uploadHistory')
      .orderBy('createdAt', 'desc')
      .limit(20)
      .get();

    const history = [];
    snapshot.forEach(doc => {
      history.push({
        id: doc.id,
        ...doc.data(),
        createdAt: doc.data().createdAt?.toDate?.() || doc.data().createdAt
      });
    });

    res.json({ history });
  } catch (error) {
    console.error('Error getting upload history:', error);
    res.status(500).json({ error: 'Failed to get upload history' });
  }
});

// GET /api/admin/wine-history/:restaurantId?limit=200&batchId=...
// Item-level list history (adds, removals, price and detail changes), newest
// first. Filters on restaurantId only and sorts here, so Firestore needs no
// composite index. Superadmin only.
router.get('/wine-history/:restaurantId', adminAuth, superAdminAuth, async (req, res) => {
  try {
    const { restaurantId } = req.params;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 200, 1), 2000);
    const { batchId } = req.query;

    const snapshot = await db.collection(HISTORY_COLLECTION)
      .where('restaurantId', '==', restaurantId)
      .get();

    let entries = snapshot.docs.map((doc) => {
      const data = doc.data();
      const at = data.at && data.at.toDate ? data.at.toDate().toISOString() : null;
      return { id: doc.id, ...data, at };
    });
    if (batchId) entries = entries.filter((e) => e.batchId === batchId);
    entries.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));

    res.json({ restaurantId, total: entries.length, entries: entries.slice(0, limit) });
  } catch (error) {
    console.error('Error getting wine history:', error);
    res.status(500).json({ error: 'Failed to get wine history' });
  }
});

module.exports = router;
