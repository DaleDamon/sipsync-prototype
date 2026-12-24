// Compares every restaurant's saved map location with the US Census Bureau
// and OpenStreetMap address lookups, and its saved street address with its
// own website. Reads only: it changes nothing. Run on the server:
//   node scripts/checkLocations.js
// Writes /tmp/locations.json and prints one line per restaurant.
const fs = require('fs');
const axios = require('axios');

const API = 'https://sipsync-backend-vo57.onrender.com/api/restaurants';
const AGENT = 'SipSync/1.0 (contact@sipsync.tech)';
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const get = (url, options = {}) => axios.get(url, { timeout: 15000, headers: { 'User-Agent': AGENT }, ...options });

function metres([a, b], [c, d]) {
  const rad = Math.PI / 180;
  const x = (d - b) * rad * Math.cos(((a + c) / 2) * rad);
  const y = (c - a) * rad;
  return Math.round(Math.hypot(x, y) * 6371000);
}

async function census(address) {
  const { data } = await get('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress', {
    params: { address, benchmark: 'Public_AR_Current', format: 'json' },
  });
  const hit = data.result.addressMatches[0];
  return hit ? { at: [hit.coordinates.y, hit.coordinates.x], matched: hit.matchedAddress } : null;
}

async function osm(street, zip) {
  const { data } = await get('https://nominatim.openstreetmap.org/search', {
    params: { street, city: 'Chicago', state: 'IL', postalcode: zip, format: 'jsonv2', limit: 1 },
  });
  return data[0] ? { at: [Number(data[0].lat), Number(data[0].lon)], type: `${data[0].category}/${data[0].type}`, matched: data[0].display_name } : null;
}

const STREET = /\b(\d{1,5})\s+(?:([NSEW])(?:orth|outh|ast|est)?\.?\s+)?([A-Z][A-Za-z.']+(?:\s[A-Z][A-Za-z.']+)?)\s+(Street|St|Avenue|Ave|Boulevard|Blvd|Drive|Dr|Place|Pl|Court|Ct|Parkway|Pkwy|Market)\b/g;
const textOf = (html) => html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;|\\u00a0/g, ' ').replace(/&amp;/g, '&').replace(/\\[nrt]/g, ' ').replace(/\s+/g, ' ');

// Does the restaurant's own site show the saved street number and name?
async function website(url, street) {
  if (!url) return { result: 'no website saved' };
  const [, number, name] = street.match(/^(\d+)\s+(?:[NSEW]\.?\s+)?([A-Za-z']+)/) || [];
  if (!number) return { result: 'saved address is unclear' };
  const saved = new RegExp(`\\b${number}\\s+(?:[NSEW][a-z]*\\.?\\s+)?${name}`, 'i');
  const others = new Set();
  let opened = 0;
  const look = async (page) => {
    try {
      const { data } = await get(page, { responseType: 'text' });
      opened += 1;
      const text = textOf(String(data));
      if (saved.test(text)) return { found: true, html: String(data) };
      for (const m of text.matchAll(STREET)) others.add(m[0]);
      return { found: false, html: String(data) };
    } catch (error) { return { found: false, html: '' }; }
  };
  const home = await look(url);
  if (home.found) return { result: 'matches' };
  const links = [...home.html.matchAll(/href="([^"]*(?:contact|location|visit|hours|about|info|reserv)[^"]*)"/gi)]
    .map((m) => { try { return new URL(m[1], url).href; } catch (e) { return null; } })
    .filter((link) => link && new URL(link).hostname === new URL(url).hostname);
  for (const link of [...new Set(links)].slice(0, 4)) {
    if ((await look(link)).found) return { result: 'matches' };
  }
  return { result: opened ? 'not found' : "didn't open", others: [...others].slice(0, 6) };
}

(async () => {
  const { data } = await get(API);
  const out = [];
  for (const r of data.restaurants) {
    const street = (r.address && r.address.street) || '';
    const c = r.coordinates || {};
    const here = [r.latitude ?? c.latitude, r.longitude ?? c.longitude];
    // ROOFTOP is Google's own grade. The OpenStreetMap lookup that replaced
    // it on 2026-12-02 was saved with the word "google" too, as APPROXIMATE.
    const from = c.accuracy === 'ROOFTOP' ? 'Google' : c.source === 'manual' ? 'typed' : 'OSM';
    const clean = street.replace(/\s*#.*$/, '').replace(/\./g, '');
    const fail = () => null;
    const [us, map, site] = await Promise.all([
      census(`${clean}, Chicago, IL ${r.address.zipCode || ''}`).catch(fail),
      osm(clean, r.address.zipCode).catch(fail),
      website(r.contact && r.contact.website, street).catch(() => ({ result: "didn't open" })),
      wait(1200), // OpenStreetMap asks for at most one lookup a second
    ]);
    const row = {
      id: r.id, name: r.name, street, zip: r.address.zipCode, from, saved: c.lastUpdated, here, census: us, osm: map,
      censusMoves: us && metres(here, us.at), osmMoves: map && metres(here, map.at), apart: us && map && metres(us.at, map.at), site,
    };
    out.push(row);
    const cell = (v, n) => String(v ?? '-').slice(0, n).padEnd(n);
    console.log(`${cell(r.name, 20)}|${cell(from, 6)}|${cell(row.censusMoves, 5)}|${cell(row.osmMoves, 5)}|${cell(row.apart, 5)}|${site.result}`);
  }
  fs.writeFileSync('/tmp/locations.json', JSON.stringify(out));
  console.log(`Done: ${out.length}`);
})();
