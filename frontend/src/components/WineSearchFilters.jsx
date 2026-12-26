import React, { useState, useEffect, useRef } from 'react';
import '../styles/WineSearchFilters.css';
import { API_URL } from '../config';

export const EMPTY_FILTERS = { grape: [], region: [], year: [], producer: [] };
const FIELDS = [
  { name: 'grape', label: 'Grape', find: 'Find a grape' },
  { name: 'region', label: 'Region', find: 'Find a country, region or area' },
  { name: 'year', label: 'Year' },
  { name: 'producer', label: 'Producer', find: 'Find a producer' },
];

export const hasFilters = (filters) => FIELDS.some(f => filters[f.name].length > 0);

export const filterParams = (filters) => FIELDS
  .flatMap(f => filters[f.name].map(o => `&${f.name}=${encodeURIComponent(o.value)}`)).join('');

// Choosing Napa Valley after California narrows the search, so a place
// replaces anything it sits inside, and anything that sits inside it.
export function toggleFilter(filters, field, option) {
  const current = filters[field];
  if (current.some(o => o.value === option.value)) {
    return { ...filters, [field]: current.filter(o => o.value !== option.value) };
  }
  const related = (a, b) => a.startsWith(`${b}>`) || b.startsWith(`${a}>`);
  const kept = field === 'region' ? current.filter(o => !related(o.value, option.value)) : current;
  return { ...filters, [field]: [...kept, { value: option.value, label: option.label }] };
}

// Grape, region, year and producer filters for searching every restaurant.
// context is the rest of the search (text, by the glass) as a query string,
// so each choice shows how many wines it would really give.
function WineSearchFilters({ filters, onChange, context }) {
  const [open, setOpen] = useState(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState({ options: [], more: 0 });
  const [status, setStatus] = useState('idle');
  const lastField = useRef(null);
  const params = filterParams(filters);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    if (lastField.current !== open) setResult({ options: [], more: 0 });
    lastField.current = open;
    setStatus('loading');
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `${API_URL}/wines/facets?field=${open}&q=${encodeURIComponent(text)}${context}${params}`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error('failed');
        const data = await res.json();
        setResult({ options: data.options || [], more: data.more || 0 });
        setStatus('ready');
      } catch (err) {
        if (err.name !== 'AbortError') setStatus('error');
      }
    }, text ? 200 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, text, context, params]);

  const toggleOpen = (name) => {
    setText('');
    setOpen(open === name ? null : name);
  };
  const field = FIELDS.find(f => f.name === open);
  const isChosen = (option) => filters[open].some(o => o.value === option.value);
  // Nested places sit under the place that contains them.
  const ordered = open === 'region' && !text ? nest(result.options) : result.options;

  return (
    <div className="search-filters">
      <div className="search-filter-row">
        {FIELDS.map(f => (
          <button
            key={f.name}
            type="button"
            className={`search-filter-btn${filters[f.name].length ? ' active' : ''}`}
            aria-expanded={open === f.name}
            onClick={() => toggleOpen(f.name)}
          >
            {f.label}{filters[f.name].length > 0 && ` (${filters[f.name].length})`} <span aria-hidden="true">{open === f.name ? '▴' : '▾'}</span>
          </button>
        ))}
      </div>

      {field && (
        <div className="search-filter-panel">
          {field.find && (
            <input
              type="text"
              className="search-filter-input"
              placeholder={field.find}
              aria-label={field.find}
              value={text}
              onChange={e => setText(e.target.value)}
            />
          )}
          <div className="search-filter-options" aria-busy={status === 'loading'}>
            {ordered.map(o => (
              <button
                key={o.value}
                type="button"
                className={`search-filter-option${isChosen(o) ? ' chosen' : ''}`}
                style={o.level ? { paddingLeft: 12 + o.level * 18 } : undefined}
                aria-pressed={isChosen(o)}
                onClick={() => onChange(toggleFilter(filters, open, o))}
              >
                <span className="search-filter-check" aria-hidden="true">{isChosen(o) ? '✓' : ''}</span>
                <span className="search-filter-label">
                  {o.label}
                  {text && o.within && <span className="search-filter-within"> in {o.within}</span>}
                </span>
                <span className="search-filter-count">{o.count.toLocaleString()}</span>
              </button>
            ))}
            {status === 'loading' && ordered.length === 0 && <p className="search-filter-note">Loading…</p>}
            {status === 'ready' && ordered.length === 0 && <p className="search-filter-note">Nothing matches. Try another spelling or remove a filter.</p>}
            {status === 'error' && <p className="search-filter-note">Couldn't load choices. Check your connection and try again.</p>}
            {result.more > 0 && field.find && <p className="search-filter-note">{result.more.toLocaleString()} more. Type above to find one.</p>}
          </div>
          <button type="button" className="search-filter-done" onClick={() => toggleOpen(open)}>Done</button>
        </div>
      )}

      {hasFilters(filters) && (
        <div className="search-filter-chosen">
          {FIELDS.flatMap(f => filters[f.name].map(o => (
            <button
              key={`${f.name}-${o.value}`}
              type="button"
              className="search-filter-chip"
              aria-label={`Remove ${o.label}`}
              onClick={() => onChange(toggleFilter(filters, f.name, o))}
            >
              {o.label} <span aria-hidden="true">✕</span>
            </button>
          )))}
          <button type="button" className="search-filter-clear" onClick={() => onChange(EMPTY_FILTERS)}>Clear filters</button>
        </div>
      )}
    </div>
  );
}

function nest(options) {
  const out = [];
  const add = (parent, level) => options.filter(o => (o.parent || null) === parent).forEach(o => {
    out.push({ ...o, level });
    add(o.value, level + 1);
  });
  add(null, 0);
  return out;
}

export default WineSearchFilters;
