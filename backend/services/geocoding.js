const axios = require('axios');

// Batch E10 (2026-12-02): geocoding is Nominatim-only. This module used to
// switch between Google, OpenCage, and Nominatim behind a GEOCODING_PROVIDER
// env var (defaulting to Google, with two API-key dependencies). It runs
// only when a restaurant is added or its address changes — a handful of
// calls a month — and coordinates are stored on the restaurant afterward,
// so one free provider with no key is the right amount of machinery.
// The return contract is unchanged: { latitude, longitude, accuracy,
// formattedAddress }.

/**
 * Geocode an address to get coordinates (Nominatim / OpenStreetMap)
 * @param {Object} address - Address object with street, city, state, zipCode, country
 * @returns {Promise<Object>} - { latitude, longitude, accuracy, formattedAddress }
 */
async function geocodeAddress(address) {
  const fullAddress = `${address.street}, ${address.city}, ${address.state} ${address.zipCode}, ${address.country}`;

  try {
    const response = await axios.get('https://nominatim.openstreetmap.org/search', {
      params: {
        q: fullAddress,
        format: 'json',
        limit: 1
      },
      headers: {
        'User-Agent': 'SipSync/1.0' // Required by Nominatim usage policy
      },
      timeout: 10000
    });

    if (response.data.length === 0) {
      throw new Error('Address not found. Please verify the address is correct.');
    }

    const result = response.data[0];

    return {
      latitude: parseFloat(result.lat),
      longitude: parseFloat(result.lon),
      accuracy: 'APPROXIMATE',
      formattedAddress: result.display_name
    };
  } catch (error) {
    if (error.response) {
      throw new Error(`Nominatim API error: ${error.response.status}`);
    } else if (error.request) {
      throw new Error('Network error connecting to geocoding service');
    } else {
      throw error;
    }
  }
}

module.exports = {
  geocodeAddress
};
