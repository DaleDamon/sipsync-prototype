const CACHE_TTL_MS = 5 * 60 * 1000;

let cache = { wines: null, fetchedAt: null };

function isFresh() {
  return cache.fetchedAt && (Date.now() - cache.fetchedAt) < CACHE_TTL_MS;
}

let refreshPromise = null;

async function getWineCache(db) {
  if (isFresh()) return cache;

  // Batch A: share a single in-flight refresh across concurrent callers —
  // without this, N requests landing on an expired cache each run the
  // full-catalog Firestore read (a cold-start stampede).
  if (refreshPromise) return refreshPromise;
  refreshPromise = refreshWineCache(db);
  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

async function refreshWineCache(db) {
  const [winesSnap, restaurantsSnap, historySnap] = await Promise.all([
    db.collectionGroup('wines').select(
      'producer', 'varietal', 'region', 'year', 'name',
      'type', 'price', 'glassPrice', 'acidity', 'tannins',
      'bodyWeight', 'sweetnessLevel', 'flavorProfile', 'inventoryStatus', 'flagCount'
    ).get(),
    db.collection('restaurants').select('name', 'city', 'lastMenuSyncAt').get(),
    // The freshness stamp is the last menu sync: the latest upload OR the
    // latest verified-unchanged check (lastMenuSyncAt on the restaurant
    // doc, set by POST /restaurants/:id/menu-sync), whichever is newer.
    // Upload max is taken in memory, so no index is needed.
    db.collectionGroup('uploadHistory').select('createdAt').get(),
  ]);

  const restaurantLastUpdated = {};
  historySnap.forEach(doc => {
    const restaurantId = doc.ref.parent.parent.id;
    const ts = doc.data().createdAt;
    const iso = ts && ts.toDate ? ts.toDate().toISOString()
      : (typeof ts === 'string' ? ts : null);
    if (iso && (!restaurantLastUpdated[restaurantId] || iso > restaurantLastUpdated[restaurantId])) {
      restaurantLastUpdated[restaurantId] = iso;
    }
  });

  const restaurantMap = {};
  restaurantsSnap.forEach(doc => {
    const data = doc.data();
    restaurantMap[doc.id] = {
      name: data.name || 'Unnamed Restaurant',
      city: data.city || '',
    };
    // Fold in the last verified-unchanged sync check, if newer than the
    // latest upload — a menu confirmed unchanged is still a sync.
    const ts = data.lastMenuSyncAt;
    const iso = ts && ts.toDate ? ts.toDate().toISOString()
      : (typeof ts === 'string' ? ts : null);
    if (iso && (!restaurantLastUpdated[doc.id] || iso > restaurantLastUpdated[doc.id])) {
      restaurantLastUpdated[doc.id] = iso;
    }
  });

  const wines = [];
  winesSnap.forEach(doc => {
    const restaurantId = doc.ref.parent.parent.id;
    const restaurant = restaurantMap[restaurantId] || { name: 'Unknown', city: '' };
    wines.push({
      wineId: doc.id,
      restaurantId,
      restaurantName: restaurant.name,
      restaurantCity: restaurant.city,
      ...doc.data(),
    });
  });

  cache.wines = wines;
  cache.restaurantLastUpdated = restaurantLastUpdated;
  cache.fetchedAt = Date.now();
  console.log(`[wineCache] Refreshed — ${wines.length} wines across ${Object.keys(restaurantMap).length} restaurants`);
  if (wines.length < 1000) {
    console.warn(`[wineCache] WARNING: refresh returned only ${wines.length} wines — cross-restaurant search results may be incomplete`);
  }

  return cache;
}

function invalidateWineCache() {
  cache.fetchedAt = null;
  console.log('[wineCache] Invalidated');
}

module.exports = { getWineCache, invalidateWineCache };
