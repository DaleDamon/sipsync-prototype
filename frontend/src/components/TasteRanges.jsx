import React from 'react';
import { TASTE_RANGES, tastePosition, tellsTaste } from '../utils/wineDisplay';

// The four labeled taste ranges. A ring marks the user's taste and a dot
// the wine's. When they differ, the dot turns amber and a bar fills the
// gap. With no wine (Server Card "Ask the staff"), only the ring shows.
// Positions are inset by the marker's radius so a marker at either end
// never covers the end words.
const at = (pos) => `calc(10px + ${pos * 50}% - ${pos * 10}px)`;

function TasteRanges({ wine, preferences, showKey = true }) {
  const known = tellsTaste(preferences);
  return (
    <div className="taste-ranges">
      {showKey && wine && known && (
        <div className="taste-key" aria-hidden="true">
          <span><i className="taste-key-you" />Your taste</span>
          <span><i className="taste-key-wine" />This wine</span>
          <span><i className="taste-key-off" />Off your taste</span>
        </div>
      )}
      {TASTE_RANGES.map((range) => {
        const you = tastePosition(preferences?.[range.prefKey]);
        const it = wine ? tastePosition(wine[range.wineKey]) : null;
        const off = you !== null && it !== null && you !== it;
        const label = wine
          ? `${range.name}: ${it === null ? 'not listed'
            : you === null ? [range.low, 'in the middle', range.high][it]
              : off ? 'differs from your taste' : 'matches your taste'}`
          : `${range.name}: your taste`;
        return (
          <div key={range.name} className="taste-range" role="img" aria-label={label}>
            <span className="taste-range-name">{range.name}</span>
            <span className="taste-range-end taste-range-end--low">{range.low}</span>
            <span className="taste-range-track">
              {off && (
                <b
                  className="taste-range-gap"
                  style={{ left: at(Math.min(you, it)), width: `calc(${Math.abs(you - it) * 50}% - ${Math.abs(you - it) * 10}px)` }}
                />
              )}
              {you !== null && <u className="taste-range-you" style={{ left: at(you) }} />}
              {it !== null && <i className={`taste-range-wine${off ? ' taste-range-wine--off' : ''}`} style={{ left: at(it) }} />}
            </span>
            <span className="taste-range-end">{range.high}</span>
          </div>
        );
      })}
    </div>
  );
}

export default TasteRanges;
