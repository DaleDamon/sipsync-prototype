import React, { useState, useEffect, useMemo } from 'react';
import '../styles/WineMatchCard.css';
import '../styles/ServerCard.css';
import { useEventTracker } from '../hooks/useEventTracker';
import { useBackCloses } from '../utils/backCloses';
import TasteRanges from './TasteRanges';
import { wineNameParts, wineMeta, wineTypeLabel, sameWineType, matchBand, tellsTaste } from '../utils/wineDisplay';
import { pronunciationsFor } from '../utils/pronunciations';
import { isAlcoholFree } from '../utils/alcoholFree';

// How far a backup's price may be from the chosen wine's, at the same
// size (glass vs glass, bottle vs bottle).
export const BACKUP_RANGE = 10;
const DIM_KEY = 'sipsyncServerCardDim';

// The ways a wine can be ordered, from how the list sells it.
function orderOptions(wine) {
  const opts = [];
  if (wine.glassPrice > 0) {
    opts.push({ key: 'g1', label: '1 glass', total: wine.glassPrice * 1, size: 'glass' });
    opts.push({ key: 'g2', label: '2 glasses', total: wine.glassPrice * 2, size: 'glass' });
  }
  if (wine.price > 0) {
    opts.push({ key: 'b', label: 'Bottle', total: wine.price * 1, size: 'bottle' });
  }
  return opts;
}

const priceAt = (wine, size) => Number((size === 'glass' ? wine.glassPrice : wine.price) || 0);

// The best other match (the pool is already in score order) of the same
// type, sold at the same size, within BACKUP_RANGE of the chosen price.
export function pickBackup(wine, pool, size) {
  const mine = priceAt(wine, size);
  if (!pool || !mine) return null;
  const find = (type) => pool.find((other) =>
    other.wineId !== wine.wineId
    && sameWineType(other.type, type)
    && priceAt(other, size) > 0
    && Math.abs(priceAt(other, size) - mine) <= BACKUP_RANGE
  ) || null;
  // Most lists have only one or two orange wines, so a white is next.
  return find(wine.type) || (sameWineType(wine.type, 'orange') ? find('white') : null);
}

const money = (n) => `$${Number.isInteger(n) ? n : Number(n).toFixed(2)}`;

function TypeTag({ type }) {
  const t = wineTypeLabel(type);
  if (!t) return null;
  return (
    <p className="sc-type">
      <i style={{ background: t.swatch }} aria-hidden="true" />
      {t.label}
    </p>
  );
}

function BackupRow({ wine, size }) {
  const { producer, line } = wineNameParts(wine);
  const pct = typeof wine.matchScore === 'number' ? Math.round(wine.matchScore * 100) : null;
  const band = pct !== null ? matchBand(pct) : null;
  return (
    <div className="sc-row">
      <div>
        <b>{producer}</b>
        <span>{[line, `${money(priceAt(wine, size))} a ${size}`].filter(Boolean).join(' · ')}</span>
      </div>
      {band && (
        <span className={`sc-row-side sc-pct sc-pct--${band.band}`}>
          <i style={{ background: band.ring }} aria-hidden="true" />
          {pct}%
        </span>
      )}
    </div>
  );
}

// "Show the server": the wine's type and name in large type, how much to
// bring with the total, one backup within $10 if it's out, and an "Ask
// the staff instead" view with the diner's taste and budget. The screen
// is kept awake while it's open.
function ServerCard({ wine, restaurantName, preferences, backupPool, userId, onClose }) {
  const { trackEvent } = useEventTracker(userId);
  const options = useMemo(() => (wine ? orderOptions(wine) : []), [wine]);
  // null until the diner taps a size; the default is worked out each
  // render because a saved wine's live prices can arrive after opening.
  const [choice, setChoice] = useState(null);
  const [asking, setAsking] = useState(false);
  const [dim, setDim] = useState(() => {
    const stored = localStorage.getItem(DIM_KEY);
    if (stored !== null) return stored === '1';
    return document.documentElement.getAttribute('data-theme') === 'dark';
  });

  useEffect(() => {
    trackEvent('server_card_opened', { wineName: wine?.displayName || '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the screen on while the phone is held up for the server.
  useEffect(() => {
    let lock = null;
    let cancelled = false;
    const request = async () => {
      try {
        if (navigator.wakeLock && document.visibilityState === 'visible') {
          const l = await navigator.wakeLock.request('screen');
          if (cancelled) l.release().catch(() => {});
          else lock = l;
        }
      } catch (e) { /* unsupported or refused: the card still works */ }
    };
    request();
    const onVisible = () => { if (document.visibilityState === 'visible') request(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      if (lock) lock.release().catch(() => {});
    };
  }, []);

  useBackCloses(true, onClose);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!wine) return null;

  const toggleDim = () => {
    const next = !dim;
    localStorage.setItem(DIM_KEY, next ? '1' : '0');
    setDim(next);
  };

  const { producer, name, grapes, line } = wineNameParts(wine);
  const meta = wineMeta(wine);
  const sayings = pronunciationsFor(wine);
  const defaultKey = (preferences?.btgOnly && wine.glassPrice > 0) ? 'g1' : (wine.price > 0 ? 'b' : 'g1');
  const chosen = options.find((o) => o.key === choice)
    || options.find((o) => o.key === defaultKey)
    || options[0]
    || null;
  const size = chosen ? chosen.size : null;
  const unitPrice = size ? priceAt(wine, size) : 0;
  const backup = backupPool && size ? pickBackup(wine, backupPool, size) : null;
  const flavors = preferences?.flavorNotes || [];

  let body;
  if (asking) {
    body = (
      <>
        <p className="sc-label sc-label--first">Can you recommend something like this?</p>
        <TypeTag type={wine.type} />
        {unitPrice > 0 && (
          <p className="sc-budget">
            {money(Math.max(0, unitPrice - BACKUP_RANGE))} to {money(unitPrice + BACKUP_RANGE)} a {size}
          </p>
        )}
        {tellsTaste(preferences) && <TasteRanges wine={null} preferences={preferences} />}
        {flavors.length > 0 && (
          <div className="match-card-flavors sc-flavors">
            {flavors.map((f) => (
              <span key={f} className="match-flavor match-flavor--yours">{f}</span>
            ))}
          </div>
        )}
        <div className="sc-section">
          <p className="sc-label sc-label--first">I was looking at</p>
          <div className="sc-row">
            <div>
              <b>{producer}</b>
              {line && <span>{line}</span>}
            </div>
            {unitPrice > 0 && <span className="sc-row-side">{money(unitPrice)}</span>}
          </div>
        </div>
        <button type="button" className="sc-ask" onClick={() => setAsking(false)}>
          Back to my wine
        </button>
      </>
    );
  } else {
    body = (
      <>
        <TypeTag type={wine.type} />
        <div className="sc-name">
          <h2 className="sc-producer">
            {producer}
            {name && <span className="sc-wine-name"> {name}</span>}
          </h2>
          {grapes && <p className="sc-line">{grapes}</p>}
          {meta && <p className="sc-meta">{meta}</p>}
          {isAlcoholFree(wine) && <p className="match-card-na">Alcohol-free</p>}
        </div>
        {sayings.length > 0 && (
          <div className="sc-say">
            <p className="sc-label">Say it</p>
            <ul>
              {sayings.map(({ term, say }) => (
                <li key={term}><b>{term}</b> {say}</li>
              ))}
            </ul>
          </div>
        )}
        {options.length === 1 && (
          <div className="sc-total sc-total--one">
            <span>{chosen.label}</span>
            <b>{money(chosen.total)}</b>
          </div>
        )}
        {options.length > 1 && (
          <div className="sc-order">
            <p className="sc-label">How much</p>
            <div className="sc-qty" role="group" aria-label="How much">
              {options.map((o) => (
                <button
                  type="button"
                  key={o.key}
                  aria-pressed={o.key === chosen.key}
                  onClick={() => setChoice(o.key)}
                >
                  <b>{o.label}</b>
                  <span>{money(o.total)}</span>
                </button>
              ))}
            </div>
            <div className="sc-total">
              <span>{chosen.label}</span>
              <b>{money(chosen.total)}</b>
            </div>
          </div>
        )}
        {backupPool && size && (
          <div className="sc-section sc-backup">
            <p className="sc-label sc-label--first">If it's out</p>
            {backup ? (
              <BackupRow wine={backup} size={size} />
            ) : (
              <p className="sc-none">
                No other match within ${BACKUP_RANGE} a {size}. Ask the staff for something similar.
              </p>
            )}
          </div>
        )}
        <button type="button" className="sc-ask" onClick={() => setAsking(true)}>
          Ask the staff instead
        </button>
      </>
    );
  }

  return (
    <div className="sc-overlay" onClick={onClose}>
      <div
        className={`sc${dim ? ' sc--dim' : ''}${asking ? ' sc--asking' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Show the server"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sc-top">
          <p className="sc-for">For your server{restaurantName ? ` · ${restaurantName}` : ''}</p>
          <button
            type="button"
            className="sc-icon"
            onClick={toggleDim}
            aria-pressed={dim}
            aria-label="Dim screen"
            title={dim ? 'Bright screen' : 'Dim screen'}
          >
            {dim ? '☀' : '☾'}
          </button>
          <button type="button" className="sc-icon" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {body}
      </div>
    </div>
  );
}

export default ServerCard;
