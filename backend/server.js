const express = require('express');
require('dotenv').config();
require('./utils/logPrivacy').protectLogs();

const app = express();
// Behind Render's proxy: use the forwarded client IP (needed for per-IP rate limits)
app.set('trust proxy', 1);
const PORT = process.env.PORT || 5000;

// Middleware
const { applyProtections, answerErrors } = require('./middleware/protections');
applyProtections(app);

// Request logging middleware
app.use((req, res, next) => {
  console.log(`[REQUEST] ${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// Pages anyone can open that read the database. Generous enough for a full
// restaurant sharing one Wi-Fi address; a stop for scripts. Requests that hand
// out many wines at once get less, so the catalog can't be copied quickly.
const { rateLimit, clientAddress } = require('./middleware/rateLimit');
const { isAdminRequest } = require('./middleware/adminAuth');
const QUARTER_HOUR = 15 * 60 * 1000;
app.use(
  ['/api/restaurants', '/api/wines', '/api/pairings', '/api/food-items'],
  rateLimit({ windowMs: QUARTER_HOUR, max: 1500, keyBy: clientAddress })
);
app.get(
  '/api/wines/restaurant/:restaurantId',
  rateLimit({ windowMs: QUARTER_HOUR, max: 60, keyBy: clientAddress, skip: isAdminRequest })
);
// "Show more" in search, 100 wines at a time.
app.get(
  '/api/wines/search',
  rateLimit({ windowMs: QUARTER_HOUR, max: 60, keyBy: clientAddress, skip: (req) => !(parseInt(req.query.offset, 10) > 0) })
);

// Import routes
console.log('[SERVER.JS] Starting to import routes');
const authRoutes = require('./routes/auth');
console.log('[SERVER.JS] Auth routes imported');
const winesRoutes = require('./routes/wines');
console.log('[SERVER.JS] Wines routes imported');
const restaurantsRoutes = require('./routes/restaurants');
console.log('[SERVER.JS] Restaurants routes imported');
const pairingsRoutes = require('./routes/pairings');
console.log('[SERVER.JS] Pairings routes imported');
const foodItemsRoutes = require('./routes/foodItems');
console.log('[SERVER.JS] Food items routes imported');
const analyticsRoutes = require('./routes/analytics');
console.log('[SERVER.JS] Analytics routes imported');
const adminRoutes = require('./routes/admin');
console.log('[SERVER.JS] Admin routes imported');
const aiRoutes = require('./routes/ai');
console.log('[SERVER.JS] AI routes imported');
const tablesRoutes = require('./routes/tables');
console.log('[SERVER.JS] Tables routes imported');
const friendsRoutes = require('./routes/friends');
console.log('[SERVER.JS] Friends routes imported');

// Authentication routes
console.log('[SERVER.JS] Registering auth routes at /api/auth');
app.use('/api/auth', authRoutes);

// Wine routes
console.log('[SERVER.JS] Registering wines routes at /api/wines');
app.use('/api/wines', winesRoutes);

// Restaurant routes
console.log('[SERVER.JS] Registering restaurants routes at /api/restaurants');
app.use('/api/restaurants', restaurantsRoutes);

// Pairing routes
console.log('[SERVER.JS] Registering pairings routes at /api/pairings');
app.use('/api/pairings', pairingsRoutes);

// Food items routes
console.log('[SERVER.JS] Registering food-items routes at /api/food-items');
app.use('/api/food-items', foodItemsRoutes);

// Analytics routes
console.log('[SERVER.JS] Registering analytics routes at /api/analytics');
app.use('/api/analytics', analyticsRoutes);

// Admin routes
console.log('[SERVER.JS] Registering admin routes at /api/admin');
app.use('/api/admin', adminRoutes);

// AI routes
console.log('[SERVER.JS] Registering AI routes at /api/ai');
app.use('/api/ai', aiRoutes);

// Table Mode routes (Phase 2)
console.log('[SERVER.JS] Registering tables routes at /api/tables');
app.use('/api/tables', tablesRoutes);

// Friends routes (Phase 2)
console.log('[SERVER.JS] Registering friends routes at /api/friends');
app.use('/api/friends', friendsRoutes);

// Test route after routers
app.get('/api/health', (req, res) => {
  res.json({
    status: 'SipSync backend is running!',
    release: (process.env.RENDER_GIT_COMMIT || 'local').slice(0, 7), // which version is live
  });
});

app.get('/api/test', (req, res) => {
  res.json({ message: 'Test endpoint working' });
});

app.use(answerErrors);

// Start server (tests load the app without starting it)
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`SipSync backend running on port ${PORT}`);
    require('./utils/tableCleanup').startTableCleanup();
    require('./utils/wineCache').warmWineCache(require('./firebase').db);
    require('./scripts/drySherryType').fixDrySherryType()
      .catch((error) => console.error('[CORRECTION] Dry sherries:', error.message));
  });
}

module.exports = app;
