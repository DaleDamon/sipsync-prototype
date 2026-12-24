const axios = require('axios');

// Turns a street address into map coordinates. Runs only when a restaurant
// is added or its address changes; the result is saved on the restaurant.
// OpenStreetMap is asked first. If it refuses, times out or doesn't know the
// address, the US Census Bureau's free lookup is asked instead. Neither
// needs a key. `source` says which one answered, and is saved with the
// coordinates: OpenStreetMap needs credit on the map, the Census doesn't.

async function fromOpenStreetMap(fullAddress) {
  const { data } = await axios.get('https://nominatim.openstreetmap.org/search', {
    params: { q: fullAddress, format: 'json', limit: 1 },
    headers: { 'User-Agent': 'SipSync/1.0 (contact@sipsync.tech)' }, // Required by its usage policy
    timeout: 10000
  });
  const hit = data[0];
  return hit && {
    latitude: parseFloat(hit.lat),
    longitude: parseFloat(hit.lon),
    accuracy: 'APPROXIMATE',
    source: 'openstreetmap',
    formattedAddress: hit.display_name
  };
}

async function fromCensus(fullAddress) {
  const { data } = await axios.get('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress', {
    params: { address: fullAddress, benchmark: 'Public_AR_Current', format: 'json' },
    timeout: 10000
  });
  const hit = data.result.addressMatches[0];
  return hit && {
    latitude: hit.coordinates.y,
    longitude: hit.coordinates.x,
    accuracy: 'ADDRESS',
    source: 'census',
    formattedAddress: hit.matchedAddress
  };
}

/**
 * @param {Object} address - Address object with street, city, state, zipCode, country
 * @returns {Promise<Object>} - { latitude, longitude, accuracy, source, formattedAddress }
 */
async function geocodeAddress(address) {
  const usAddress = `${address.street}, ${address.city}, ${address.state} ${address.zipCode}`;
  const lookups = [
    ['OpenStreetMap', () => fromOpenStreetMap(`${usAddress}, ${address.country || 'USA'}`)],
    ['Census', () => fromCensus(usAddress)]
  ];
  let failed = 0;

  for (const [name, lookup] of lookups) {
    try {
      const found = await lookup();
      if (found) return found;
      console.log(`[GEOCODING] ${name} doesn't know this address`);
    } catch (error) {
      failed += 1;
      console.error(`[GEOCODING] ${name} lookup failed:`, error.message);
    }
  }

  // Only blame the address if both services actually looked for it.
  throw new Error(failed
    ? "The address lookup isn't answering. Please try again in a few minutes."
    : 'Address not found. Please verify the address is correct.');
}

module.exports = {
  geocodeAddress
};
