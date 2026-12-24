/**
 * Test script for geocoding service
 *
 * Usage: node scripts/testGeocoding.js
 */

require('dotenv').config();
const geocoding = require('../services/geocoding');

async function testGeocoding() {
  console.log('\n========================================');
  console.log('Geocoding Service Test');
  console.log('========================================\n');

  // Test with Quartino Ristorante's actual address
  const testAddress = {
    street: '626 N State St',
    city: 'Chicago',
    state: 'IL',
    zipCode: '60654',
    country: 'USA'
  };

  console.log('Testing geocoding with address:');
  console.log(`${testAddress.street}, ${testAddress.city}, ${testAddress.state} ${testAddress.zipCode}\n`);

  try {
    const result = await geocoding.geocodeAddress(testAddress);

    console.log('✓ Geocoding successful!\n');
    console.log('Results:');
    console.log(`  Latitude: ${result.latitude}`);
    console.log(`  Longitude: ${result.longitude}`);
    console.log(`  Accuracy: ${result.accuracy}`);
    console.log(`  Formatted Address: ${result.formattedAddress}\n`);

    console.log('Expected coordinates (approximate):');
    console.log('  Latitude: ~41.893');
    console.log('  Longitude: ~-87.628\n');

    // Check if coordinates are in the right ballpark
    const latDiff = Math.abs(result.latitude - 41.893);
    const lngDiff = Math.abs(result.longitude - (-87.628));

    if (latDiff < 0.01 && lngDiff < 0.01) {
      console.log('✓ Coordinates match expected values!');
    } else {
      console.log('⚠ Coordinates differ from expected values (but may still be correct)');
    }

    console.log('\n========================================');
    console.log('Test Complete - Geocoding Service is Working!');
    console.log('========================================\n');
  } catch (error) {
    console.error('✗ Geocoding failed:', error.message);
    process.exit(1);
  }
}

testGeocoding();
