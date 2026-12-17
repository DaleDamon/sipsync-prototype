// On-device location helpers (Phase 1, item 3 — "Restaurants near me").
// Distances are computed in the browser from the coordinates already
// stored on each restaurant record. The user's position is never sent
// to or stored on a server: these helpers are pure math plus the
// browser's own geolocation prompt, which only fires when called.

export function restaurantCoords(restaurant) {
  if (!restaurant) return null;
  const lat = restaurant.latitude ?? restaurant.coordinates?.latitude;
  const lng = restaurant.longitude ?? restaurant.coordinates?.longitude;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (lat === 0 && lng === 0) return null;
  return [lat, lng];
}

export function haversineMiles(lat1, lng1, lat2, lng2) {
  const R = 3958.8; // Earth radius, miles
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(miles) {
  if (miles < 0.1) return 'under 0.1 mi';
  return `${miles.toFixed(1)} mi`;
}

// Walking pace of roughly 3 mph. Only offered when the walk is plausible;
// longer trips just show the distance.
export function formatWalkTime(miles) {
  const minutes = Math.round(miles * 20);
  if (minutes > 45) return null;
  if (minutes < 1) return '~1 min walk';
  return `~${minutes} min walk`;
}

export function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Geolocation unavailable'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      (err) => reject(err),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  });
}
