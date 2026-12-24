import neighborhoodsData from '../data/chicagoNeighborhoods.json';

// Chicago neighborhood lookup (City of Chicago neighborhood boundaries,
// simplified and bundled). Assignment is computed from each restaurant's
// saved neighborhood or coordinates, so one added in a new neighborhood picks
// up its button and highlight with no code or data changes.
function ringContains(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// A few of the city's tourism micro-neighborhoods are names nobody uses;
// roll them up to the neighborhood people actually say. One line per merge.
const NEIGHBORHOOD_ROLLUPS = {
  'Sheffield & DePaul': 'Lincoln Park',
  'Rush & Division': 'Gold Coast',
};

export function hoodDisplayName(rawName) {
  return NEIGHBORHOOD_ROLLUPS[rawName] || rawName;
}

export function getNeighborhood(lat, lng) {
  for (const feature of neighborhoodsData.features) {
    const geom = feature.geometry;
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    for (const poly of polys) {
      if (
        ringContains(poly[0], lng, lat) &&
        !poly.slice(1).some((hole) => ringContains(hole, lng, lat))
      ) {
        return hoodDisplayName(feature.properties.name);
      }
    }
  }
  return null;
}

// Names people use for an area the city's boundaries call something else.
// Fulton Market has no boundary of its own; it sits inside West Loop.
const NEIGHBORHOOD_ALIASES = {
  'Fulton Market': 'West Loop',
  'The Loop': 'Loop',
  Lakeview: 'Lake View',
  'Little Italy': 'Little Italy, UIC',
  'South Loop': 'Near South Side',
};
const NEIGHBORHOOD_LABELS = {
  'West Loop': 'West Loop / Fulton Market',
  'Lake View': 'Lakeview',
  'Little Italy, UIC': 'Little Italy',
  'Near South Side': 'South Loop',
};
const KNOWN_HOODS = new Set(neighborhoodsData.features.map((f) => hoodDisplayName(f.properties.name)));

// The neighborhood a restaurant is grouped under. The name saved with it
// wins, so the buttons agree with the list (Boka says Lincoln Park, though
// the city's line puts it just inside Old Town). Names that match no
// boundary, like River West, go by location.
export function hoodOf(restaurant, lat, lng) {
  const saved = restaurant.address?.neighborhood || restaurant.neighborhood;
  const name = NEIGHBORHOOD_ALIASES[saved] || saved;
  return KNOWN_HOODS.has(name) ? name : getNeighborhood(lat, lng);
}

export function hoodLabel(hood) {
  return NEIGHBORHOOD_LABELS[hood] || hood;
}

// The boundary shapes of the named neighborhoods, as one GeoJSON object.
// A rolled-up neighborhood can span several (Lincoln Park has two).
export function hoodShapes(hoods) {
  return {
    type: 'FeatureCollection',
    features: neighborhoodsData.features.filter((f) => hoods.includes(hoodDisplayName(f.properties.name))),
  };
}

// Move overlapping circles apart just enough that each can be read and
// tapped. Points are {x, y, r} in screen pixels.
export function spreadApart(points, gap = 2) {
  const out = points.map((p) => ({ ...p }));
  for (let pass = 0; pass < 60; pass++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const dx = out[j].x - out[i].x;
        const dy = out[j].y - out[i].y;
        const dist = Math.hypot(dx, dy);
        const overlap = out[i].r + out[j].r + gap - dist;
        if (overlap <= 0.1) continue;
        const ux = dist ? dx / dist : 1;
        const uy = dist ? dy / dist : 0;
        out[i].x -= (ux * overlap) / 2;
        out[i].y -= (uy * overlap) / 2;
        out[j].x += (ux * overlap) / 2;
        out[j].y += (uy * overlap) / 2;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return out;
}
