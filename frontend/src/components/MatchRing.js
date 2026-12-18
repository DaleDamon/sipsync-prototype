import React from 'react';
import { matchBand } from '../utils/wineDisplay';

// Colour-coded match % ring. Sized so "100%" sits inside the stroke.
function MatchRing({ score, size = 54 }) {
  const percent = Math.round((score || 0) * 100);
  const { band, ring } = matchBand(percent);
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  const mid = size / 2;
  return (
    <svg
      className="match-ring"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`${percent}% match`}
    >
      <circle cx={mid} cy={mid} r={r} fill="none" className="match-ring-track" strokeWidth="4" />
      <circle
        cx={mid}
        cy={mid}
        r={r}
        fill="none"
        stroke={ring}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={c.toFixed(1)}
        strokeDashoffset={(c * (1 - percent / 100)).toFixed(1)}
        transform={`rotate(-90 ${mid} ${mid})`}
      />
      <text
        x={mid}
        y={mid + 4.5}
        textAnchor="middle"
        className={`match-ring-text match-ring-text--${band}`}
        style={{ fontSize: percent > 99 ? 11.5 : 13 }}
      >
        {percent}%
      </text>
    </svg>
  );
}

export default MatchRing;
