import React, { useState, useEffect, useRef, useMemo } from 'react';
import { fold } from '../utils/fold';
import { restaurantLinkProps } from '../utils/links';
import { MapContainer, TileLayer, Marker, Popup, GeoJSON, CircleMarker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '../styles/RestaurantMap.css';
import { API_URL } from '../config';
import { formatListDate, isStaleList } from '../utils/freshness';
import { OFFLINE } from '../utils/messages';
import { RESTAURANT_COUNT } from '../utils/restaurantCount';
import { hoodOf, hoodDisplayName, hoodLabel, hoodShapes, spreadApart } from '../utils/neighborhoods';
import { getCurrentPosition, haversineMiles, formatDistance, formatWalkTime, restaurantCoords } from '../utils/geo';

// Opens on the whole restaurant area, downtown to Wrigleyville, on a phone.
const HOME_CENTER = [41.899, -87.655];
const HOME_ZOOM = 12;

// Support both the old and new coordinate formats.
const hasCoords = (r) => Boolean((r.coordinates?.latitude && r.coordinates?.longitude) || (r.latitude && r.longitude));
const getCoords = (r) => (r.coordinates ? [r.coordinates.latitude, r.coordinates.longitude] : [r.latitude, r.longitude]);

// Phase 1 item 3: the user's own position, computed and kept on the
// device only. Flies the map to them once when it first appears.
function UserPositionMarker({ userPos, stay }) {
  const map = useMap();
  const flownRef = useRef(false);
  useEffect(() => {
    if (userPos && !flownRef.current) {
      flownRef.current = true;
      // With neighborhoods picked, the map stays on them.
      if (stay) return;
      map.flyTo([userPos.latitude, userPos.longitude], Math.max(map.getZoom(), 15));
    }
  }, [userPos, stay, map]);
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

// Moves the map to fit the picked neighborhoods or the search matches, and
// back to the starting view once there is neither.
function FitView({ hoods, matches, shown }) {
  const map = useMap();
  const key = matches ? `search:${matches.map((r) => r.id).join()}` : hoods.join('|');
  const lastKey = useRef('');
  useEffect(() => {
    if (key === lastKey.current) return undefined;
    // A short wait, so the map doesn't jump at every letter typed.
    const timer = setTimeout(() => {
      lastKey.current = key;
      if (!key) {
        map.flyTo(HOME_CENTER, HOME_ZOOM, { duration: 0.6 });
        return;
      }
      // Fit the restaurants, not the whole area: some areas are far bigger
      // than the corner with the restaurants, which would bunch the pins.
      if (shown.length === 0) return;
      map.flyToBounds(L.latLngBounds(shown.map(getCoords)), {
        paddingTopLeft: [25, 50], // pins stand above their point
        paddingBottomRight: [25, 20],
        maxZoom: shown.length === 1 ? 14 : 15,
        duration: 0.6,
      });
    }, matches ? 400 : 0);
    return () => clearTimeout(timer);
  });
  return null;
}

// What the map draws:
// - a search: a pin for every match, in any neighborhood
// - picked neighborhoods: their areas highlighted, with pins; every other
//   neighborhood keeps its count circle, so it can be added
// - neither: a count circle per neighborhood, or pins at street level
function RestaurantMarkers({ restaurants, hoodById, onRestaurantSelect, selectedHoods, onHoodToggle, searching }) {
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
      icon={wineIcon}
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
          <a className="popup-button" {...restaurantLinkProps(restaurant.restaurantId, onRestaurantSelect)}>
            Find Matches
          </a>
        </div>
      </Popup>
    </Marker>
  );

  const picking = selectedHoods.length > 0;
  // Street-level pins start at 15 (Dale, 2026-12-04): at 14 the densest
  // neighborhoods were still a pile of pins.
  const allPins = searching || (!picking && zoom >= 15);

  const circles = useMemo(() => {
    if (allPins) return [];
    const byHood = new Map();
    restaurants.forEach((r) => {
      const hood = hoodById.get(r.id);
      if (!hood || selectedHoods.includes(hood)) return;
      if (!byHood.has(hood)) byHood.set(hood, []);
      byHood.get(hood).push(map.project(getCoords(r), zoom));
    });
    const points = [...byHood].map(([hood, at]) => ({
      hood,
      count: at.length,
      r: at.length === 1 ? 13 : at.length < 10 ? 15 : 18,
      x: at.reduce((sum, p) => sum + p.x, 0) / at.length,
      y: at.reduce((sum, p) => sum + p.y, 0) / at.length,
    }));
    return spreadApart(points).map((p) => ({ ...p, position: map.unproject([p.x, p.y], zoom) }));
  }, [allPins, restaurants, hoodById, selectedHoods, map, zoom]);

  if (allPins) return <>{restaurants.map(renderMarker)}</>;

  // Restaurants outside every neighborhood boundary (none today) keep a pin
  // until neighborhoods are picked.
  const pins = restaurants.filter((r) => {
    const hood = hoodById.get(r.id);
    return hood ? selectedHoods.includes(hood) : !picking;
  });
  const otherHoods = circles.map((c) => c.hood).sort();

  return (
    <>
      {otherHoods.length > 0 && (
        <GeoJSON
          key={`others-${otherHoods.join('|')}`}
          data={hoodShapes(otherHoods)}
          style={() => ({ color: '#8b0000', weight: 1, opacity: 0.4, fillColor: '#8b0000', fillOpacity: 0.05 })}
          onEachFeature={(feature, layer) => {
            layer.on({
              mouseover: () => layer.setStyle({ fillOpacity: 0.15 }),
              mouseout: () => layer.setStyle({ fillOpacity: 0.05 }),
              click: () => onHoodToggle(hoodDisplayName(feature.properties.name)),
            });
          }}
        />
      )}
      {picking && (
        <GeoJSON
          key={`picked-${selectedHoods.join('|')}`}
          data={hoodShapes(selectedHoods)}
          interactive={false}
          style={() => ({ color: '#8b0000', weight: 2.5, opacity: 0.85, fillColor: '#8b0000', fillOpacity: 0.2 })}
        />
      )}
      {circles.map(({ hood, count, r, position }) => (
        <Marker
          key={`hood-${hood}-${count}`}
          position={position}
          title={`${hoodLabel(hood)} · ${count}`}
          icon={L.divIcon({
            className: 'map-hood-circle',
            html: String(count),
            iconSize: [r * 2, r * 2],
          })}
          eventHandlers={{ click: () => onHoodToggle(hood) }}
        />
      ))}
      {pins.map(renderMarker)}
    </>
  );
}

// Traditional wine-glass marker
const wineIcon = new L.Icon({
  iconUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="32" height="44" viewBox="0 0 32 44"><g fill="%238b0000"><path d="M 7 4 L 25 4 L 22 18 Q 21 24 16 26 Q 11 24 10 18 L 7 4 Z" fill="%238b0000"/><rect x="14" y="26" width="4" height="10" fill="%238b0000"/><ellipse cx="16" cy="37" rx="6" ry="3" fill="%238b0000"/></g></svg>',
  iconSize: [32, 44],
  iconAnchor: [16, 44],
  popupAnchor: [0, -44],
});

function RestaurantMap({ onRestaurantSelect }) {
  const [restaurants, setRestaurants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeMatch, setActiveMatch] = useState(-1); // the suggestion the arrow keys are on
  const [selectedHoods, setSelectedHoods] = useState([]);
  // Phase 1 item 3: near-me state (position kept on device only).
  const [userPos, setUserPos] = useState(null);
  const [nearMeStatus, setNearMeStatus] = useState('idle'); // 'idle' | 'locating' | 'denied'
  const [atPrompt, setAtPrompt] = useState(null); // restaurant object when very close to one
  const searchContainerRef = useRef(null);
  const hoodRowRef = useRef(null);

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

  const hoodById = useMemo(
    () => new Map(restaurants.filter(hasCoords).map((r) => [r.id, hoodOf(r, ...getCoords(r))])),
    [restaurants]
  );
  // The buttons: every neighborhood with a restaurant, busiest first.
  const hoods = useMemo(() => {
    const counts = {};
    hoodById.forEach((hood) => { if (hood) counts[hood] = (counts[hood] || 0) + 1; });
    return Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [hoodById]);

  const searching = searchQuery.trim().length > 0;

  // One toggle for the buttons, the circles and the areas on the map. A
  // search covers every neighborhood, so picking one ends the search.
  const toggleHood = (hood) => {
    if (searching) {
      setSearchQuery('');
      setDropdownOpen(false);
      setSelectedHoods((prev) => (prev.includes(hood) ? prev : [...prev, hood]));
    } else {
      setSelectedHoods((prev) => (prev.includes(hood) ? prev.filter((h) => h !== hood) : [...prev, hood]));
    }
  };

  // Picked on the map: slide its button into view, without moving the page.
  const newestHood = selectedHoods[selectedHoods.length - 1];
  useEffect(() => {
    const row = hoodRowRef.current;
    const button = newestHood && row && [...row.children].find((el) => el.dataset.hood === newestHood);
    if (!button) return;
    const left = button.offsetLeft - row.offsetLeft;
    if (left < row.scrollLeft || left + button.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollLeft = left - 16;
    }
  }, [newestHood]);

  if (loading) {
    return <div className="map-container"><p className="loading">Loading restaurants...</p></div>;
  }

  const restaurantsWithCoords = restaurants.filter(hasCoords);

  // A search looks at every restaurant; otherwise the picked neighborhoods
  // decide, and with none picked everything shows.
  const query = fold(searchQuery.trim());
  const matches = searching ? restaurantsWithCoords.filter((r) => fold(r.name).includes(query)) : null;

  // Arrow keys move through the suggestions and Enter opens one. Enter with
  // none chosen opens the only match, or just shows the pins.
  const handleSearchKey = (e) => {
    if (!searching || !matches?.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = !dropdownOpen ? 0
        : e.key === 'ArrowDown' ? Math.min(activeMatch + 1, matches.length - 1) : Math.max(activeMatch - 1, 0);
      setDropdownOpen(true);
      setActiveMatch(next);
      document.getElementById(`map-match-${next}`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      const chosen = (dropdownOpen && matches[activeMatch]) || (matches.length === 1 && matches[0]);
      if (chosen) handleDropdownSelect(chosen);
      else setDropdownOpen(false);
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
    }
  };
  const visibleRestaurants = matches
    || (selectedHoods.length > 0
      ? restaurantsWithCoords.filter((r) => selectedHoods.includes(hoodById.get(r.id)))
      : restaurantsWithCoords);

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
    || hoodLabel(hoodById.get(restaurant.id)) || restaurant.address?.city || restaurant.city;

  return (
    <div className="map-container">
      <h1>🗺️ Restaurants Across Chicago</h1>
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
            aria-label="Search restaurants by name"
            placeholder="Search restaurants by name..."
            value={searchQuery}
            role="combobox"
            aria-expanded={dropdownOpen && matches?.length > 0}
            aria-controls="map-search-list"
            aria-autocomplete="list"
            aria-activedescendant={dropdownOpen && matches?.[activeMatch] ? `map-match-${activeMatch}` : undefined}
            onKeyDown={handleSearchKey}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setActiveMatch(-1);
              setDropdownOpen(e.target.value.trim().length > 0);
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

          {dropdownOpen && matches?.length > 0 && (
            <ul className="map-search-dropdown" id="map-search-list" role="listbox" aria-label="Restaurants">
              {matches.map((restaurant, i) => (
                <li
                  key={restaurant.id}
                  id={`map-match-${i}`}
                  role="option"
                  aria-selected={i === activeMatch}
                  className={`map-search-dropdown-item${i === activeMatch ? ' active' : ''}`}
                  onMouseDown={() => handleDropdownSelect(restaurant)}
                >
                  <span className="dropdown-name">{restaurant.name}</span>
                  <span className="dropdown-meta">
                    {areaOf(restaurant)} · {restaurant.wineCount || 0} wines
                  </span>
                </li>
              ))}
            </ul>
          )}

          {dropdownOpen && matches?.length === 0 && (
            <div className="map-search-dropdown map-search-dropdown-empty">
              No restaurants match "{searchQuery}"
            </div>
          )}

          {(searching || selectedHoods.length === 0) && (
            <div className="map-search-count">
              Showing {searching ? visibleRestaurants.length : RESTAURANT_COUNT} {searching && visibleRestaurants.length === 1 ? 'restaurant' : 'restaurants'}
              {searching && selectedHoods.length > 0 && ' · all neighborhoods'}
            </div>
          )}
        </div>
      )}

      {hoods.length > 0 && (
        <div className="hood-row" role="group" aria-label="Neighborhoods" ref={hoodRowRef}>
          {hoods.map(([hood, count]) => (
            <button
              key={hood}
              type="button"
              data-hood={hood}
              className="hood-button"
              aria-pressed={selectedHoods.includes(hood)}
              onClick={() => toggleHood(hood)}
            >
              {hoodLabel(hood)} · {count}
            </button>
          ))}
        </div>
      )}

      {restaurantsWithCoords.length === 0 ? (
        <div className="no-restaurants">
          <p>No restaurants with location data available yet.</p>
        </div>
      ) : visibleRestaurants.length === 0 ? (
        <div className="no-restaurants">
          <p>No restaurants match your search "{searchQuery}"</p>
          <button onClick={() => setSearchQuery('')} className="clear-search-btn">
            Clear Search
          </button>
        </div>
      ) : (
        <>
          {selectedHoods.length > 0 && !searching && (
            <div className="hood-filter-chip" role="status">
              <span>
                Showing{' '}
                <strong>
                  {selectedHoods.length > 2
                    ? `${selectedHoods.length} neighborhoods`
                    : selectedHoods.map(hoodLabel).join(' and ')}
                </strong>{' '}
                · {visibleRestaurants.length} {visibleRestaurants.length === 1 ? 'restaurant' : 'restaurants'}
              </span>
              <button type="button" className="hood-filter-clear" onClick={() => setSelectedHoods([])}>
                Clear
              </button>
            </div>
          )}
          <div className="map-wrapper">
            <MapContainer
              center={HOME_CENTER}
              zoom={HOME_ZOOM}
              scrollWheelZoom={true}
              className="leaflet-map"
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <UserPositionMarker userPos={userPos} stay={searching || selectedHoods.length > 0} />
              <FitView hoods={selectedHoods} matches={matches} shown={visibleRestaurants} />
              <RestaurantMarkers
                restaurants={matches || restaurantsWithCoords}
                hoodById={hoodById}
                onRestaurantSelect={onRestaurantSelect}
                selectedHoods={selectedHoods}
                onHoodToggle={toggleHood}
                searching={searching}
              />
            </MapContainer>
          </div>

          <div className="restaurants-list-sidebar">
            <h3>Restaurants ({searching || selectedHoods.length > 0 ? visibleRestaurants.length : RESTAURANT_COUNT})</h3>
            <div className="restaurants-list">
              {listRestaurants.map((restaurant) => (
                <a
                  key={restaurant.id}
                  className="restaurant-list-item"
                  {...restaurantLinkProps(restaurant.restaurantId, onRestaurantSelect)}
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
                  <span className="view-btn" aria-hidden="true">→</span>
                </a>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default RestaurantMap;
