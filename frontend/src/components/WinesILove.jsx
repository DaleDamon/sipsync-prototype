import React from 'react';
import { binnysUrlForDisplayName } from '../utils/binnys';

const GROUPS = [
  { rating: 'cellar', title: 'Loves', mine: 'Wines I love' },
  { rating: 'pour', title: 'Would order again', mine: "I'd order again" },
  { rating: null, title: 'Saved, not rated yet', mine: 'Saved, not rated yet' },
];

// What a friend sees: the wines someone loves first, so it's easy to buy a
// gift or pick a bottle for dinner. `data` is GET /friends/:id/shared.
export default function WinesILove({ data, mine, onClose, onBinnys }) {
  const first = (data.name || 'Your friend').split(' ')[0];
  const saves = data.saves || [];
  return (
    <div className="rating-sheet-overlay" onClick={onClose}>
      <div className="rating-sheet loves-sheet" role="dialog" aria-modal="true" aria-label={mine ? 'What friends see' : `Wines ${first} loves`} onClick={(e) => e.stopPropagation()}>
        <h3 className="loves-title">{mine ? 'Wines I love' : `Wines ${first} loves`}</h3>
        {!data.sharing ? (
          <p className="loves-note">{first}'s wines will show here after their next visit to SipSync.</p>
        ) : (
          <>
            <p className="loves-note">
              {data.profileLabel ? `${mine ? 'My' : `${first}'s`} taste: ${data.profileLabel}. ` : ''}
              {mine ? 'This is what your friends see. Wines you rated Pass are left out.' : 'Handy for a gift, or a bottle to share at dinner.'}
            </p>
            {saves.length === 0 && <p className="loves-note">No wines yet.</p>}
            {GROUPS.map(({ rating, title, mine: mineTitle }) => {
              const wines = saves.filter((s) => (s.rating || null) === rating);
              if (!wines.length) return null;
              return (
                <section key={title} className="loves-group">
                  <h4>{mine ? mineTitle : title}</h4>
                  {wines.map((s, i) => {
                    const url = binnysUrlForDisplayName(s.wineName);
                    return (
                      <div key={i} className="loves-row">
                        <div>
                          <p className="loves-wine">{s.wineName}</p>
                          {s.restaurantName && <p className="loves-where">{s.restaurantName}</p>}
                        </div>
                        {url && !mine && (
                          <a href={url} target="_blank" rel="noopener noreferrer" onClick={() => onBinnys(s)}>Search Binny's</a>
                        )}
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </>
        )}
        <button type="button" className="rating-skip" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
