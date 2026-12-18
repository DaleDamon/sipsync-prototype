import React from 'react';
import { wineDetails } from '../utils/wineLabels';

// The wine's own name, its grapes and where it's from, each with a small
// label, so an unfamiliar word like "Ruchè" or "Timorasso" reads as a
// grape and "Patelin" as the wine's name.
function WineFacts({ wine, large = false }) {
  const { name, grapes, region, year } = wineDetails(wine);
  const grapeLabel = grapes.length > 1 || /blend/i.test(grapes[0] || '') ? 'Grapes' : 'Grape';
  const rows = [];
  if (name) rows.push(['Wine', name, 'wine-facts-name']);
  if (grapes.length) rows.push([grapeLabel, grapes.join(', ')]);
  if (region) {
    rows.push(['Region', <>{region}{year && <span className="wine-facts-year"> · {year}</span>}</>]);
  } else if (year) {
    rows.push(['Vintage', year]);
  }
  if (!rows.length) return null;
  return (
    <dl className={`wine-facts${large ? ' wine-facts--lg' : ''}`}>
      {rows.map(([label, value, cls]) => (
        <div key={label} className="wine-facts-row">
          <dt>{label}</dt>
          <dd className={cls}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default WineFacts;
