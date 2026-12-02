const CACHE_TTL_MS = 5 * 60 * 1000;

let cache = { wines: null, fetchedAt: null };

function isFresh() {
  return cache.fetchedAt && (Date.now() - cache.fetchedAt) < CACHE_TTL_MS;
}

async function getWineCache(db) {
  if (isFresh()) return cache;

  const [winesSnap, restaurantsSnap, historySnap] = await Promise.all([
    db.collectionGroup('wines').select(
      'producer', 'varietal', 'region', 'year', 'name',
      'type', 'price', 'glassPrice', 'acidity', 'tannins',
      'bodyWeight', 'sweetnessLevel', 'flavorProfile', 'inventoryStatus', 'flagCount'
    ).get(),
    db.collection('restaurants').select('name', 'city').get(),
    // Latest upload per restaurant = the list's last-updated stamp (1.3).
    // Same source the /restaurants/:id/last-updated endpoint treats as
    // authoritative; max is taken in memory, so no index is needed.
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
    restaurantMap[doc.id] = {
      name: doc.data().name || 'Unnamed Restaurant',
      city: doc.data().city || '',
    };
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
