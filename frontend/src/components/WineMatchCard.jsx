import React from 'react';
import '../styles/WineMatchCard.css';
import MatchRing from './MatchRing';
import TasteRanges from './TasteRanges';
import { wineNameParts, wineMeta, priceParts } from '../utils/wineDisplay';
import { binnysUrlForWine } from '../utils/binnys';

// A Find Wines result: who made it and what it is, the price, the colour-
// coded match %, the four taste ranges against the user's taste, and the
// flavour notes (the user's own in green). One main action, Show the
// server; Save is the heart and Report an issue is the flag.
function WineMatchCard({
  wine,
  preferences,
  saved,
  onSave,
  onShowServer,
  onBinnysClick,
  flagged,
  flagOpen,
  onToggleFlag,
  flagForm,
  followUp,
}) {
  const { producer, name, grapes } = wineNameParts(wine);
  const meta = wineMeta(wine);
  const price = priceParts(wine, !!preferences?.btgOnly);
  const binnysUrl = binnysUrlForWine(wine);
  const yourFlavors = new Set((preferences?.flavorNotes || []).map((f) => String(f).toLowerCase()));

  return (
    <article className="match-card">
      <div className="match-card-top">
        <div className="match-card-id">
          <h4 className="match-card-producer">
            {producer}
            {name && <span className="match-card-name"> {name}</span>}
            {wine.flagCount >= 3 && (
              <span className="flag-indicator" title="Multiple users reported an issue with this wine"> ⚑</span>
            )}
          </h4>
          {grapes && <p className="match-card-wine">{grapes}</p>}
          {meta && <p className="match-card-meta">{meta}</p>}
        </div>
        {typeof wine.matchScore === 'number' && <MatchRing score={wine.matchScore} />}
      </div>

      {price && (
        <p className="match-card-price">
          <b>${price.main}</b> <span>{price.unit}</span>
          {price.alt && (
            <>
              <span className="match-card-price-sep"> · </span>
              <b>${price.alt.price}</b> <span>{price.alt.unit}</span>
            </>
          )}
        </p>
      )}

      <TasteRanges wine={wine} preferences={preferences} />

      {wine.flavorProfile && wine.flavorProfile.length > 0 && (
        <div className="match-card-flavors">
          {wine.flavorProfile.map((flavor) => {
            const yours = yourFlavors.has(String(flavor).toLowerCase());
            return (
              <span key={flavor} className={`match-flavor${yours ? ' match-flavor--yours' : ''}`}>
                {flavor}
              </span>
            );
          })}
        </div>
      )}

      {followUp}

      <div className="match-card-actions">
        <button type="button" className="match-card-server" onClick={onShowServer}>
          Show the server
        </button>
        {binnysUrl && (
          <a
            className="match-card-binnys"
            href={binnysUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onBinnysClick}
          >
            Search Binny's
          </a>
        )}
        <button
          type="button"
          className={`match-card-icon${saved ? ' match-card-icon--on' : ''}`}
          onClick={onSave}
          aria-pressed={!!saved}
          aria-label={saved ? 'Saved' : 'Save this wine'}
          title={saved ? 'Saved' : 'Save this wine'}
        >
          {saved ? '♥' : '♡'}
        </button>
        {flagged ? (
          <span className="match-card-reported" title="Reported">✓ Reported</span>
        ) : (
          <button
            type="button"
            className={`match-card-icon match-card-icon--flag${flagOpen ? ' match-card-icon--on' : ''}`}
            onClick={onToggleFlag}
            aria-expanded={!!flagOpen}
            aria-label="Report an issue with this wine"
            title="Report an issue"
          >
            ⚑
          </button>
        )}
      </div>
      {flagOpen && !flagged && flagForm}
    </article>
  );
}

export default WineMatchCard;
