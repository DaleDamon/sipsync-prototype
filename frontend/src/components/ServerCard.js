import React, { useState, useEffect } from 'react';
import '../styles/ServerCard.css';
import { useEventTracker } from '../hooks/useEventTracker';
import { findPronunciation } from '../utils/pronunciations';

// Phase 1 item 2: the "Show the server" card — a large, high-contrast
// card the user can hold up at the table. After it closes, a one-tap
// "Did this help?" prompt logs an analytics event either way.
function ServerCard({ wine, restaurantName, userId, onClose }) {
  const [phase, setPhase] = useState('card'); // 'card' | 'feedback'
  const { trackEvent } = useEventTracker(userId);

  useEffect(() => {
    trackEvent('server_card_opened', { wineName: wine.displayName || '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!wine) return null;

  const nameParts = [wine.year, wine.producer, wine.varietal].filter(Boolean).join(' ');
  const headline = nameParts || wine.displayName || 'Your wine';
  const serving = wine.glassPrice ? 'by the glass' : 'by the bottle';
  const orderingLine = `Could I get the ${headline}, ${serving}?`;
  const typeLabel = wine.type
    ? `${wine.type.charAt(0).toUpperCase() + wine.type.slice(1)} wines`
    : null;
  const pronunciation = findPronunciation(wine);

  const answerHelpful = (helpful) => {
    trackEvent('server_card_helpful', { helpful, wineName: wine.displayName || '' });
    onClose();
  };

  if (phase === 'feedback') {
    return (
      <div className="server-card-overlay" onClick={onClose}>
        <div className="server-card server-card--feedback" onClick={(e) => e.stopPropagation()}>
          <h3>Did this help?</h3>
          <div className="server-card-feedback-actions">
            <button className="server-card-btn primary" onClick={() => answerHelpful(true)}>
              👍 Yes
            </button>
            <button className="server-card-btn" onClick={() => answerHelpful(false)}>
              Not really
            </button>
          </div>
          <button className="server-card-dismiss" onClick={onClose}>
            Skip
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="server-card-overlay" onClick={() => setPhase('feedback')}>
      <div className="server-card" onClick={(e) => e.stopPropagation()}>
        <button
          className="server-card-close"
          onClick={() => setPhase('feedback')}
          aria-label="Close"
        >
          ✕
        </button>
        <p className="server-card-eyebrow">Show this to your server</p>
        <h2 className="server-card-name">{headline}</h2>
        {wine.displayName && nameParts && wine.displayName !== nameParts && (
          <p className="server-card-sub">{wine.displayName}</p>
        )}
        {restaurantName && <p className="server-card-restaurant">{restaurantName}</p>}
        <p className="server-card-order">“{orderingLine}”</p>
        <div className="server-card-prices">
          {wine.glassPrice > 0 && (
            <span className="server-card-price">${wine.glassPrice} <small>/ glass</small></span>
          )}
          {wine.price > 0 && (
            <span className="server-card-price">${wine.price} <small>/ bottle</small></span>
          )}
        </div>
        {typeLabel && (
          <p className="server-card-find">
            On the printed list, look under <strong>{typeLabel}</strong>
            {wine.region ? <> — {wine.region}</> : null}.
          </p>
        )}
        {pronunciation && (
          <p className="server-card-say">
            Say it: <strong>{pronunciation.term}</strong> — {pronunciation.pronunciation}
          </p>
        )}
      </div>
    </div>
  );
}

export default ServerCard;
