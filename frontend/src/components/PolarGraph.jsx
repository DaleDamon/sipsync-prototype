import React from 'react';
import '../styles/PolarGraph.css';

function PolarGraph({ preferences, profileName }) {
  // Map preference values to numeric scales (0-100)
  const mapValue = (value) => {
    const valueMap = {
      'low': 20,
      'medium-low': 35,
      'medium': 50,
      'medium-high': 65,
      'high': 80,
      'full': 80,
      'light': 30,
      'dry': 20,
      'sweet': 80,
    };
    return valueMap[value] || 50;
  };

  // Get wine type color
  const getWineTypeColor = (wineType) => {
    const colors = {
      'red': '#8b0000',
      'white': '#4169e1',
      'orange': '#d9822b',
      'sparkling': '#d4a500',
      'dessert': '#d4a574',
    };
    return colors[wineType] || '#8b0000';
  };

  // Where each point sits, and the word for it
  const dimension = (name, level) => ({ name, value: mapValue(level), level: level.charAt(0).toUpperCase() + level.slice(1) });
  const dimensions = [
    dimension('Acidity', preferences.acidity || 'medium'),
    dimension('Tannins', preferences.tannins || 'medium'),
    dimension('Body', preferences.bodyWeight || 'medium'),
    dimension('Sweetness', preferences.sweetness || 'dry'),
  ];

  const radius = 120;
  const center = 280; // Center positioned to prevent label cutoff on left side
  const maxValue = 100;
  const numDimensions = dimensions.length;
  const svgSize = 600; // Larger SVG to accommodate all labels

  // Calculate angle for each dimension
  const angleSlice = (Math.PI * 2) / numDimensions;

  // Function to convert polar coordinates to cartesian
  const polarToCartesian = (angle, distance) => {
    return {
      x: center + distance * Math.cos(angle - Math.PI / 2),
      y: center + distance * Math.sin(angle - Math.PI / 2),
    };
  };

  // Generate points for the polygon (user profile)
  const points = dimensions.map((dim, i) => {
    const angle = angleSlice * i;
    const distance = (dim.value / maxValue) * radius;
    return polarToCartesian(angle, distance);
  });

  const polygonPoints = points.map(p => `${p.x},${p.y}`).join(' ');

  // Generate grid circles
  const gridCircles = [25, 50, 75, 100].map((value) => {
    const distance = (value / maxValue) * radius;
    return distance;
  });

  // Generate axis lines and labels
  const axisLines = dimensions.map((dim, i) => {
    const angle = angleSlice * i;
    const p = polarToCartesian(angle, radius);
    return { angle, p, dim };
  });

  const wineColor = getWineTypeColor(preferences.wineType);

  return (
    <div className="polar-graph-container">
      <div className="polar-graph-header">
        <h4>Your Wine Preference Profile</h4>
        {profileName && <p className="profile-name">{profileName}</p>}
      </div>

      <svg viewBox={`0 0 ${svgSize} ${svgSize}`} className="polar-graph-svg">
        {/* Grid circles */}
        {gridCircles.map((r, i) => (
          <circle
            key={`grid-${i}`}
            cx={center}
            cy={center}
            r={r}
            className="grid-circle"
            fill="none"
            stroke="#e0e0e0"
            strokeWidth="1"
            strokeDasharray="2,2"
          />
        ))}

        {/* Axis lines */}
        {axisLines.map((axis, i) => (
          <line
            key={`axis-${i}`}
            x1={center}
            y1={center}
            x2={axis.p.x}
            y2={axis.p.y}
            className="axis-line"
            stroke="#d0d0d0"
            strokeWidth="1"
          />
        ))}

        {/* User profile polygon */}
        <polygon
          points={polygonPoints}
          className="profile-polygon"
          fill={wineColor}
          fillOpacity="0.3"
          stroke={wineColor}
          strokeWidth="2.5"
        />

        {/* Axis labels */}
        {axisLines.map((axis, i) => {
          const labelDistance = radius + 50; // Increased from 30 to give more space for longer labels
          const labelPos = polarToCartesian(axis.angle, labelDistance);
          return (
            <text
              key={`label-${i}`}
              x={labelPos.x}
              y={labelPos.y}
              className="axis-label"
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="13"
              fill="#333"
              fontWeight="500"
            >
              {axis.dim.name}
            </text>
          );
        })}

        {/* Data points */}
        {points.map((p, i) => (
          <circle
            key={`point-${i}`}
            cx={p.x}
            cy={p.y}
            r="4"
            fill={wineColor}
            stroke="white"
            strokeWidth="2"
          />
        ))}
      </svg>

      <div className="graph-interpretation">
        <h5>Your Preferences</h5>
        <ul>
          {dimensions.map((dim, i) => (
            <li key={i}>
              <strong>{dim.name}:</strong> {dim.level}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default PolarGraph;
