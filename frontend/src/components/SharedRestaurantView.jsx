import React, { useState, useEffect } from 'react';
import '../styles/SharedRestaurantView.css';
import { API_URL } from '../config';
import { formatListDate, isStaleList } from '../utils/freshness';

// Phase 1 item 5 (thin H9 slice, Dale's decision D): what a signed-out
// visitor sees when they arrive from a shared link. It shows ONLY the
// linked restaurant and its wine list — no directory, no map, no other
// restaurants. Saving anything (a wine, a quiz profile) requires an
// account: those buttons hand off to the normal sign-in, and App keeps
// the destination so the user lands back here, signed in.
function SharedRestaurantView({ restaurantId, onTakeQuiz, onSignIn }) {
  const [restaurant, setRestaurant] = useState(null);
  const [wines, setWines] = useState([]);
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'missing'

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch(`${API_URL}/restaurants`).then((r) => r.json()),
      fetch(`${API_URL}/wines/restaurant/${restaurantId}`).then((r) => r.json()),
    ])
      .then(([restData, wineData]) => {
        if (cancelled) return;
        const match = (restData.restaurants || []).find((r) => r.restaurantId === restaurantId);
        if (!match) {
          setStatus('missing');
          return;
        }
        setRestaurant(match);
        setWines(wineData.wines || []);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('missing');
      });
    return () => {
      cancelled = true;
    };
  }, [restaurantId]);

  if (status === 'loading') {
    return (
      <div className="shared-view">
        <p className="shared-loading">Loading the wine list…</p>
      </div>
    );
  }

  if (status === 'missing') {
    return (
      <div className="shared-view">
        <h2>That link doesn't look right</h2>
        <p>The restaurant in that link couldn't be found. Sign in to explore SipSync's wine lists.</p>
        <button className="shared-btn primary" onClick={onSignIn}>
          Sign in
        </button>
      </div>
    );
  }

  return (
    <div className="shared-view">
      <p className="shared-eyebrow">Someone shared this wine list with you</p>
      <h2>{restaurant.name}</h2>
      <p className="shared-meta">
        {restaurant.address?.neighborhood || restaurant.city}
        {wines.length > 0 ? ` · ${wines.length} wines` : ''}
        {restaurant.lastUpdated && formatListDate(restaurant.lastUpdated) && (
          <>
            {' '}· Menu synced {formatListDate(restaurant.lastUpdated)}
            {isStaleList(restaurant.lastUpdated) && ' · Not synced recently'}
          </>
        )}
      </p>

      <div className="shared-cta-row">
        <button className="shared-btn primary" onClick={onTakeQuiz}>
          🎯 Take the taste quiz
        </button>
        <button className="shared-btn" onClick={onSignIn}>
          Sign in to save wines
        </button>
      </div>

      <div className="shared-wine-list">
        {wines.map((wine) => (
          <div key={wine.wineId} className="shared-wine">
            <div className="shared-wine-main">
              <h4>
                {wine.year && `${wine.year} `}
                {wine.producer} {wine.varietal}
              </h4>
              <p className="shared-wine-meta">
                {wine.type}
                {wine.region ? ` · ${wine.region}` : ''}
              </p>
              <p className="shared-wine-price">
                {wine.price > 0 && <>${wine.price} <span>/ bottle</span></>}
                {wine.price > 0 && wine.glassPrice > 0 && ' · '}
                {wine.glassPrice > 0 && <>${wine.glassPrice} <span>/ glass</span></>}
              </p>
            </div>
            <button className="shared-save-btn" onClick={onSignIn} aria-label="Save this wine (sign in)">
              ♥ Save
            </button>
          </div>
        ))}
      </div>

      <p className="shared-footnote">
        Prices may vary at the restaurant. Create a free account to save wines and get matches for your taste.
      </p>
    </div>
  );
}

export default SharedRestaurantView;
