// Address lookup: OpenStreetMap first, the Census as backup.
const test = require('node:test');
const assert = require('node:assert');
const axios = require('axios');
const { geocodeAddress } = require('../services/geocoding');

const BOKA = { street: '1729 N Halsted St', city: 'Chicago', state: 'IL', zipCode: '60614' };
const osmHit = [{ lat: '41.9137', lon: '-87.6483', display_name: 'Boka' }];
const censusHit = { result: { addressMatches: [{ coordinates: { x: -87.6482, y: 41.9136 }, matchedAddress: '1729 N HALSTED ST' }] } };
const refuse = () => { throw new Error('Request failed with status code 429'); };
const real = axios.get;
let asked;
const answer = (osm, census) => {
  asked = [];
  axios.get = async (url, options) => {
    const isOsm = url.includes('openstreetmap');
    asked.push(isOsm ? 'osm' : 'census');
    assert.ok(options.timeout);
    const reply = isOsm ? osm : census;
    return { data: typeof reply === 'function' ? reply() : reply };
  };
};
test.before(() => { console.log = () => {}; console.error = () => {}; });
test.after(() => { axios.get = real; });

test('uses OpenStreetMap when it answers, and says so', async () => {
  answer(osmHit, refuse);
  const found = await geocodeAddress(BOKA);
  assert.deepEqual([found.latitude, found.longitude, found.source], [41.9137, -87.6483, 'openstreetmap']);
  assert.deepEqual(asked, ['osm']);
});

test('falls back to the Census when OpenStreetMap refuses or finds nothing', async () => {
  for (const osm of [refuse, []]) {
    answer(osm, censusHit);
    const found = await geocodeAddress(BOKA);
    assert.deepEqual([found.latitude, found.longitude, found.source], [41.9136, -87.6482, 'census']);
  }
});

test('blames the address only when both looked and neither found it', async () => {
  const nothing = { result: { addressMatches: [] } };
  answer([], nothing);
  await assert.rejects(geocodeAddress(BOKA), /Address not found/);
  for (const [osm, census] of [[refuse, nothing], [[], refuse], [refuse, refuse]]) {
    answer(osm, census);
    await assert.rejects(geocodeAddress(BOKA), /isn't answering/);
  }
});
