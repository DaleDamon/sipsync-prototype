import React, { useState, useEffect, useRef, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, GeoJSON, CircleMarker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '../styles/RestaurantMap.css';
import { API_URL } from '../config';
import { formatListDate, isStaleList } from '../utils/freshness';
import { OFFLINE } from '../utils/messages';
import neighborhoodsData from '../data/chicagoNeighborhoods.json';
import { getCurrentPosition, haversineMiles, formatDistance, formatWalkTime, restaurantCoords } from '../utils/geo';

// Chicago neighborhood lookup (City of Chicago neighborhood boundaries,
// simplified and bundled). Assignment is computed from each restaurant's
// coordinates at runtime, so a restaurant added in a new neighborhood picks
// up its pill and highlight with no code or data changes.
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

function hoodDisplayName(rawName) {
  return NEIGHBORHOOD_ROLLUPS[rawName] || rawName;
}

function getNeighborhood(lat, lng) {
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

// Zoom-aware markers: below street level, restaurants are grouped by
// Chicago neighborhood into named pills over a soft highlight of each
// active neighborhood; tapping a pill (or the highlight) selects that
// neighborhood, filtering the map and list to just its restaurants.
// At street level and above, every restaurant gets its own wine-glass
// marker, as before.
// Phase 1 item 3: the user's own position, computed and kept on the
// device only. Flies the map to them once when it first appears.
function UserPositionMarker({ userPos }) {
  const map = useMap();
  const flownRef = useRef(false);
  useEffect(() => {
    if (userPos && !flownRef.current) {
      flownRef.current = true;
      map.flyTo([userPos.latitude, userPos.longitude], Math.max(map.getZoom(), 15));
    }
  }, [userPos, map]);
  if (!userPos) return null;
  return (
    <CircleMarker
      center={[userPos.latitude, userPos.longitude]}
      radius={9}
      pathOptions={{ color: '#5C0000', weight: 2, fillColor: '#c9a227', fillOpacity: 0.9 }}
    >
      <Popup>You are here</Popup>
    </CircleMarker>
  );
}

function RestaurantMarkers({ restaurants, icon, getCoords, onRestaurantSelect, hoodFilter, onHoodSelect }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({
    zoomend: () => setZoom(map.getZoom()),
  });

  // No mouseover-open handler on these pins, on purpose: on touch devices
  // a tap synthesizes a mouseover just before its click, so the popup opened
  // and the following click closed it again — pins needed two taps. The
  // bound <Popup> opens on click/tap by itself; that is the one open path.
  const renderMarker = (restaurant) => (
    <Marker
      key={restaurant.id}
      position={getCoords(restaurant)}
      icon={icon}
    >
      <Popup>
        <div className="restaurant-popup">
          <h4>{restaurant.name}</h4>
          {restaurant.address?.street ? (
            <>
              <p className="location">
                {restaurant.address.street}<br />
                {restaurant.address.city}, {restaurant.address.state} {restaurant.address.zipCode}
              </p>
            </>
          ) : (
            <p className="location">{restaurant.city}</p>
          )}
          {restaurant.contact?.phone && (
            <p className="contact-info">📞 {restaurant.contact.phone}</p>
          )}
          {restaurant.contact?.website && (
            <p className="contact-info">
              🌐 <a href={restaurant.contact.website} target="_blank" rel="noopener noreferrer">
                Website
              </a>
            </p>
          )}
          <p className="wine-count">
            {restaurant.wineCount || 0} wines available
          </p>
          {restaurant.lastUpdated && formatListDate(restaurant.lastUpdated) && (
            <p className="list-updated">
              Menu synced {formatListDate(restaurant.lastUpdated)}
              {isStaleList(restaurant.lastUpdated) && <span className="stale-note"> · Not synced recently</span>}
            </p>
          )}
          <button
            className="popup-button"
            onClick={() => onRestaurantSelect(restaurant.restaurantId)}
          >
            Find Matches
          </button>
        </div>
      </Popup>
    </Marker>
  );

  // Group by neighborhood. Restaurants outside every Chicago neighborhood
  // polygon (none today) fall back to their own pin.
  const { groups, unassigned } = useMemo(() => {
    const byHood = new Map();
    const outside = [];
    restaurants.forEach((restaurant) => {
      const [lat, lng] = getCoords(restaurant);
      const hood = getNeighborhood(lat, lng);
      if (!hood) {
        outside.push(restaurant);
        return;
      }
      if (!byHood.has(hood)) byHood.set(hood, []);
      byHood.get(hood).push(restaurant);
    });
    return { groups: byHood, unassigned: outside };
  }, [restaurants, getCoords]);

  // A selected neighborhood takes over the map: only its restaurants, as
  // pins, over its deepened highlight — at any zoom.
  if (hoodFilter) {
    const members = groups.get(hoodFilter) || [];
    // A rolled-up neighborhood can span several raw polygons (e.g. Lincoln
    // Park includes the Sheffield & DePaul polygon); draw them all.
    const features = neighborhoodsData.features.filter(
      (f) => hoodDisplayName(f.properties.name) === hoodFilter
    );
    return (
      <>
        {features.length > 0 && (
          <GeoJSON
            key={`selected-${hoodFilter}`}
            data={{ type: 'FeatureCollection', features }}
            style={() => ({
              color: '#8b0000',
              weight: 1.5,
              opacity: 0.7,
              fillColor: '#8b0000',
              fillOpacity: 0.15,
            })}
          />
        )}
        {members.map(renderMarker)}
      </>
    );
  }

  // Neighborhood pills + wash stay until this zoom; past it, individual
  // pins take over. Raised from 14 to 15 (Dale, 2026-12-04): at 14 the
  // densest neighborhoods (River North, West Loop) were still a pile of
  // pins the moment the pills let go.
  if (zoom >= 15) {
    return <>{restaurants.map(renderMarker)}</>;
  }

  const activeHoods = [...groups.keys()].sort();
  const hoodFeatures = neighborhoodsData.features.filter((f) =>
    activeHoods.includes(hoodDisplayName(f.properties.name))
  );

  return (
    <>
      {hoodFeatures.length > 0 && (
        <GeoJSON
          key={activeHoods.join('|')}
          data={{ type: 'FeatureCollection', features: hoodFeatures }}
          style={() => ({
            color: '#8b0000',
            weight: 1,
            opacity: 0.5,
            fillColor: '#8b0000',
            fillOpacity: 0.07,
          })}
          onEachFeature={(feature, layer) => {
            layer.on({
              mouseover: () => layer.setStyle({ fillOpacity: 0.2 }),
              mouseout: () => layer.setStyle({ fillOpacity: 0.07 }),
              click: () => {
                onHoodSelect(hoodDisplayName(feature.properties.name));
                map.flyToBounds(layer.getBounds(), { padding: [30, 30] });
              },
            });
          }}
        />
      )}
      {[...groups.entries()].map(([hood, members]) => {
        const center = members.reduce(
          (acc, r) => {
            const [lat, lng] = getCoords(r);
            return [acc[0] + lat / members.length, acc[1] + lng / members.length];
          },
          [0, 0]
        );
        const label =
          members.length === 1
            ? hood.replace(/&/g, '&amp;')
            : `${hood.replace(/&/g, '&amp;')} · ${members.length}`;
        const pillIcon = L.divIcon({
          className: 'map-neighborhood-icon',
          html: `<div class="map-pill-wrap"><div class="map-neighborhood-pill">${label}</div></div>`,
          iconSize: [0, 0],
        });
        return (
          <Marker
            key={`hood-${hood}`}
            position={center}
            icon={pillIcon}
            eventHandlers={{
              click: () => {
                onHoodSelect(hood);
                if (members.length === 1) {
                  map.flyTo(getCoords(members[0]), 15);
                } else {
                  map.flyToBounds(L.latLngBounds(members.map(getCoords)), { padding: [50, 50] });
                }
              },
            }}
          />
        );
      })}
      {unassigned.map(renderMarker)}
    </>
  );
}

function RestaurantMap({ onRestaurantSelect }) {
  const [restaurants, setRestaurants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [hoodFilter, setHoodFilter] = useState(null);
  // Phase 1 item 3: near-me state (position kept on device only).
  const [userPos, setUserPos] = useState(null);
  const [nearMeStatus, setNearMeStatus] = useState('idle'); // 'idle' | 'locating' | 'denied'
  const [atPrompt, setAtPrompt] = useState(null); // restaurant object when very close to one
  const searchContainerRef = useRef(null);

  // Custom marker icon (traditional wine glass shaped)
  const customIcon = new L.Icon({
    iconUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="32" height="44" viewBox="0 0 32 44"><g fill="%238b0000"><path d="M 7 4 L 25 4 L 22 18 Q 21 24 16 26 Q 11 24 10 18 L 7 4 Z" fill="%238b0000"/><rect x="14" y="26" width="4" height="10" fill="%238b0000"/><ellipse cx="16" cy="37" rx="6" ry="3" fill="%238b0000"/></g></svg>',
    iconSize: [32, 44],
    iconAnchor: [16, 44],
    popupAnchor: [0, -44],
  });

  useEffect(() => {
    fetchRestaurants();
  }, []);

  // Close dropdown when clicking outside the search container
  useEffect(() => {
    const handleMouseDown = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, []);

  const handleDropdownSelect = (restaurant) => {
    setSearchQuery('');
    setDropdownOpen(false);
    onRestaurantSelect(restaurant.restaurantId);
  };

  // Phase 1 item 3: location requested only on tap, never on load.
  const handleNearMe = async () => {
    setNearMeStatus('locating');
    try {
      const pos = await getCurrentPosition();
      setUserPos(pos);
      setNearMeStatus('idle');
      let best = null;
      let bestDistance = Infinity;
      restaurants.forEach((r) => {
        const coords = restaurantCoords(r);
        if (!coords) return;
        const d = haversineMiles(pos.latitude, pos.longitude, coords[0], coords[1]);
        if (d < bestDistance) { bestDistance = d; best = r; }
      });
      // ~0.075 mi ≈ 120 m: ask, never auto-select.
      if (best && bestDistance <= 0.075) setAtPrompt(best);
      else setAtPrompt(null);
    } catch (err) {
      setNearMeStatus('denied');
    }
  };

  const fetchRestaurants = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await fetch(`${API_URL}/restaurants`);
      if (response.ok) {
        const data = await response.json();
        setRestaurants(data.restaurants || []);
      } else {
        setError("We couldn't load the restaurants.");
      }
    } catch (err) {
      setError(OFFLINE);
    } finally {
      setLoading(false);
    }
  };

  // Phase 1 item 3: distance from the user to every restaurant, keyed by
  // restaurant id. Declared before any early return (rules of hooks).
  const distanceById = useMemo(() => {
    if (!userPos) return null;
    const byId = new Map();
    restaurants.forEach((r) => {
      const coords = restaurantCoords(r);
      if (coords) byId.set(r.id, haversineMiles(userPos.latitude, userPos.longitude, coords[0], coords[1]));
    });
    return byId;
  }, [userPos, restaurants]);

  if (loading) {
    return <div className="map-container"><p className="loading">Loading restaurants...</p></div>;
  }

  // Filter restaurants that have coordinates (support both old and new formats)
  const restaurantsWithCoords = restaurants.filter(r => {
    // New format
    if (r.coordinates?.latitude && r.coordinates?.longitude) return true;
    // Old format (backward compatibility)
    if (r.latitude && r.longitude) return true;
    return false;
  });

  // Filter by search query
  const filteredRestaurants = restaurantsWithCoords.filter(restaurant => {
    if (!searchQuery.trim()) return true;
    const query = searchQuery.toLowerCase();
    return restaurant.name.toLowerCase().includes(query);
  });

  // Helper function to get coordinates from either format
  const getCoords = (restaurant) => {
    if (restaurant.coordinates) {
      return [restaurant.coordinates.latitude, restaurant.coordinates.longitude];
    }
    return [restaurant.latitude, restaurant.longitude];
  };

  // When a neighborhood is selected on the map, the list below shows only
  // that neighborhood's restaurants.
  const visibleRestaurants = hoodFilter
    ? filteredRestaurants.filter((restaurant) => {
        const [lat, lng] = getCoords(restaurant);
        return getNeighborhood(lat, lng) === hoodFilter;
      })
    : filteredRestaurants;

  // Phase 1 item 3: with a position, the list below sorts closest-first
  // and each row carries a distance / walk-time label. (distanceById is
  // computed above the loading early-return — hooks must not be called
  // after a conditional return.)
  const listRestaurants = distanceById
    ? [...visibleRestaurants].sort((a, b) => (distanceById.get(a.id) ?? Infinity) - (distanceById.get(b.id) ?? Infinity))
    : visibleRestaurants;

  // Older records keep the neighborhood beside the address, not in it, and a
  // few have none saved: those take the one their location falls in.
  const areaOf = (restaurant) => restaurant.address?.neighborhood || restaurant.neighborhood
    || getNeighborhood(...getCoords(restaurant)) || restaurant.address?.city || restaurant.city;

  return (
    <div className="map-container">
      <h2>🗺️ Restaurants Across Chicago</h2>
      <p className="map-subtitle">Tap a restaurant to see details and find matches</p>

      {/* Phase 1 item 3: Near me — location requested only on tap */}
      <div className="map-near-me-row">
        <button
          type="button"
          className="map-near-me-btn"
          onClick={handleNearMe}
          disabled={nearMeStatus === 'locating'}
        >
          📍 {nearMeStatus === 'locating' ? 'Finding you…' : userPos ? 'Update my location' : 'Near me'}
        </button>
        {userPos && (
          <>
            <span className="map-near-me-note">List sorted by distance — closest first</span>
            <button type="button" className="map-near-me-clear" onClick={() => { setUserPos(null); setAtPrompt(null); }}>
              Clear
            </button>
          </>
        )}
        {nearMeStatus === 'denied' && (
          <span className="map-near-me-note">Location unavailable — list unchanged</span>
        )}
      </div>
      {atPrompt && (
        <div className="map-at-prompt">
          <span>Looks like you're at <strong>{atPrompt.name}</strong>?</span>
          <button
            type="button"
            className="map-at-prompt-yes"
            onClick={() => { onRestaurantSelect(atPrompt.restaurantId); setAtPrompt(null); }}
          >
            Find matches there
          </button>
          <button type="button" className="map-at-prompt-no" onClick={() => setAtPrompt(null)}>
            Not now
          </button>
        </div>
      )}

      {error && (
        <div className="error-message" role="alert">
          {error} <button type="button" className="error-retry" onClick={fetchRestaurants}>Try again</button>
        </div>
      )}

      {/* Search Bar */}
      {restaurantsWithCoords.length > 0 && (
        <div className="map-search-container" ref={searchContainerRef}>
          <input
            type="text"
            className="map-search-input"
            placeholder="Search restaurants by name..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setDropdownOpen(e.target.value.trim().length > 0);
              setHoodFilter(null);
            }}
            onFocus={() => {
              if (searchQuery.trim()) setDropdownOpen(true);
            }}
          />
          {searchQuery && (
            <button
              className="map-search-clear"
              onClick={() => { setSearchQuery(''); setDropdownOpen(false); }}
              aria-label="Clear search"
            >
              ✕
            </button>
          )}

          {dropdownOpen && filteredRestaurants.length > 0 && (
            <ul className="map-search-dropdown">
              {filteredRestaurants.map((restaurant) => (
                <li
                  key={restaurant.id}
                  className="map-search-dropdown-item"
                  onMouseDown={() => handleDropdownSelect(restaurant)}
                >
                  <span className="dropdown-name">{restaurant.name}</span>
                  <span className="dropdown-meta">
                    {restaurant.address?.city || restaurant.city} · {restaurant.wineCount || 0} wines
                  </span>
                </li>
              ))}
            </ul>
          )}

          {dropdownOpen && filteredRestaurants.length === 0 && (
            <div className="map-search-dropdown map-search-dropdown-empty">
              No restaurants match "{searchQuery}"
            </div>
          )}

          <div className="map-search-count">
            Showing {filteredRestaurants.length} of {restaurantsWithCoords.length} restaurants
          </div>
        </div>
      )}

      {restaurantsWithCoords.length === 0 ? (
        <div className="no-restaurants">
          <p>No restaurants with location data available yet.</p>
        </div>
      ) : filteredRestaurants.length === 0 ? (
        <div className="no-restaurants">
          <p>No restaurants match your search "{searchQuery}"</p>
          <button onClick={() => setSearchQuery('')} className="clear-search-btn">
            Clear Search
          </button>
        </div>
      ) : (
        <>
          {hoodFilter && (
            <div className="hood-filter-chip">
              <span>
                Showing <strong>{hoodFilter}</strong> · {visibleRestaurants.length}{' '}
                {visibleRestaurants.length === 1 ? 'restaurant' : 'restaurants'}
              </span>
              <button className="hood-filter-clear" onClick={() => setHoodFilter(null)}>
                Show all ✕
              </button>
            </div>
          )}
          <div className="map-wrapper">
            <MapContainer
              center={[41.8781, -87.6298]} // Chicago center
              zoom={12}
              scrollWheelZoom={true}
              className="leaflet-map"
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <UserPositionMarker userPos={userPos} />
              <RestaurantMarkers
                restaurants={filteredRestaurants}
                icon={customIcon}
                getCoords={getCoords}
                onRestaurantSelect={onRestaurantSelect}
                hoodFilter={hoodFilter}
                onHoodSelect={setHoodFilter}
              />
            </MapContainer>
          </div>

          <div className="restaurants-list-sidebar">
            <h3>Restaurants ({visibleRestaurants.length})</h3>
            <div className="restaurants-list">
              {listRestaurants.map((restaurant) => (
                <div
                  key={restaurant.id}
                  className="restaurant-list-item"
                  onClick={() => onRestaurantSelect(restaurant.restaurantId)}
                >
                  <div className="restaurant-info">
                    <h4>{restaurant.name}</h4>
                    <p className="city">{areaOf(restaurant)}</p>
                    <p className="wine-count">
                      {restaurant.wineCount || 0} wines
                    </p>
                    {distanceById && distanceById.get(restaurant.id) !== undefined && (
                      <p className="distance-label">
                        {formatDistance(distanceById.get(restaurant.id))}
                        {formatWalkTime(distanceById.get(restaurant.id)) ? ` · ${formatWalkTime(distanceById.get(restaurant.id))}` : ''}
                      </p>
                    )}
                    {restaurant.lastUpdated && formatListDate(restaurant.lastUpdated) && (
                      <p className="list-updated">
                        Menu synced {formatListDate(restaurant.lastUpdated)}
                        {isStaleList(restaurant.lastUpdated) && <span className="stale-note"> · Not synced recently</span>}
                      </p>
                    )}
                  </div>
                  <button className="view-btn">→</button>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default RestaurantMap;
