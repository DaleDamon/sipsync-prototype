import React, { useState, useMemo } from 'react';
import '../styles/MenuDiff.css';
import { matchWineLists, getChangedFields } from '../utils/wineMatching';
import { keepSavedName } from '../utils/nameMatching';

// A glass price typed on the review screen arrives as text.
const withNumericGlass = (wine) => ({
  ...wine,
  glassPrice: parseFloat(wine.glassPrice) > 0 ? parseFloat(wine.glassPrice) : null,
});

function MenuDiff({ newWines, existingWines, onApply, loading }) {
  const diff = useMemo(() => {
    const added = [];
    const changed = [];
    const unchanged = [];

    // One-to-one: same-named wines at different bottle prices each match
    // their own saved row. See frontend/src/utils/wineMatching.js.
    const { pairs, possible, unmatchedExisting } = matchWineLists(existingWines, newWines);
    pairs.forEach(({ wine, existing, newName }) => {
      if (!existing) {
        added.push({ wine, included: true });
        return;
      }
      const changes = getChangedFields(existing, wine);
      if (changes.length > 0) {
        changed.push({ wine, existing, changes, newName, included: true });
      } else {
        unchanged.push({ wine, existing, newName });
      }
    });
    const removed = unmatchedExisting.map(wine => ({ wine, included: true }));

    return { added, removed, changed, unchanged, possible };
  }, [newWines, existingWines]);

  const [sections, setSections] = useState({
    added: true, removed: true, changed: true, unchanged: false, possible: true
  });

  const [selections, setSelections] = useState(() => ({
    added: diff.added.map(() => true),
    removed: diff.removed.map(() => true),
    changed: diff.changed.map(() => true)
  }));

  // One answer per possible match: '' undecided, 'new', or the index of the
  // saved wine it is. Undecided wines are left exactly as saved.
  const [answers, setAnswers] = useState(() => diff.possible.map(() => ''));
  const answer = (index, value) => setAnswers(prev => prev.map((v, i) => (i === index ? value : v)));
  const chosen = diff.possible.map((p, i) => (answers[i] === '' || answers[i] === 'new' ? null : p.options[answers[i]].existing));
  const undecided = answers.filter(a => a === '').length;

  const possibleOperations = () => {
    const operations = [];
    const keep = new Set(chosen.filter(Boolean));
    diff.possible.forEach((p, i) => {
      if (answers[i] === '') p.options.forEach(o => keep.add(o.existing));
      if (answers[i] === 'new') operations.push({ action: 'add', wine: withNumericGlass(p.wine) });
      if (chosen[i]) {
        const wine = keepSavedName(chosen[i], p.wine);
        if (getChangedFields(chosen[i], wine).length > 0) {
          operations.push({ action: 'update', wineId: chosen[i].wineId, wine: withNumericGlass(wine) });
        }
      }
    });
    // A saved wine goes only when every wine it might have been is answered.
    new Set(diff.possible.flatMap(p => p.options.map(o => o.existing))).forEach(e => {
      if (!keep.has(e)) operations.push({ action: 'delete', wineId: e.wineId });
    });
    return operations;
  };

  const toggleSection = (section) => {
    setSections(prev => ({ ...prev, [section]: !prev[section] }));
  };

  const toggleSelection = (category, index) => {
    setSelections(prev => ({
      ...prev,
      [category]: prev[category].map((v, i) => i === index ? !v : v)
    }));
  };

  const hasNoChanges = diff.added.length === 0 && diff.removed.length === 0 && diff.changed.length === 0 && diff.possible.length === 0;

  const selectedCount = {
    added: selections.added.filter(Boolean).length,
    removed: selections.removed.filter(Boolean).length,
    changed: selections.changed.filter(Boolean).length
  };

  const totalSelected = selectedCount.added + selectedCount.removed + selectedCount.changed + possibleOperations().length;

  const handleApply = () => {
    const operations = [];

    // Add selected new wines
    diff.added.forEach((item, i) => {
      if (selections.added[i]) {
        operations.push({ action: 'add', wine: withNumericGlass(item.wine) });
      }
    });

    // Update selected changed wines
    diff.changed.forEach((item, i) => {
      if (selections.changed[i]) {
        operations.push({
          action: 'update',
          wineId: item.existing.wineId,
          wine: withNumericGlass(item.wine)
        });
      }
    });

    // Delete selected removed wines
    diff.removed.forEach((item, i) => {
      if (selections.removed[i]) {
        operations.push({
          action: 'delete',
          wineId: item.wine.wineId
        });
      }
    });

    onApply([...operations, ...possibleOperations()]);
  };

  if (loading) {
    return (
      <div className="menu-diff">
        <div className="diff-loading">
          <div className="processing-spinner"></div>
          <p>Applying changes...</p>
        </div>
      </div>
    );
  }

  if (hasNoChanges) {
    return (
      <div className="menu-diff">
        <div className="no-changes">
          <h4>No Changes Detected</h4>
          <p>The uploaded menu matches your current wine list exactly.</p>
        </div>
      </div>
    );
  }

  const renderWineLabel = (wine) => (
    <div className="wine-info">
      <span className="wine-main">{wine.producer} — {wine.varietal}</span>
      <span className="wine-detail">{wine.region} | {wine.type} | ${wine.price}</span>
    </div>
  );

  const renderFieldDiff = (changes) => (
    changes.map(c => {
      if (c.field === 'flavorProfile') {
        const oldSet = new Set(c.oldVal);
        const newSet = new Set(c.newVal);
        const allFlavors = [...new Set([...c.oldVal, ...c.newVal])];
        return (
          <div key={c.field} style={{ marginBottom: 4 }}>
            <span style={{ fontSize: '0.75rem', color: '#888' }}>flavors: </span>
            <div className="diff-flavors">
              {allFlavors.map(f => {
                const wasIn = oldSet.has(f);
                const isIn = newSet.has(f);
                if (wasIn && isIn) return <span key={f} className="diff-flavor">{f}</span>;
                if (!wasIn && isIn) return <span key={f} className="diff-flavor flavor-added">+{f}</span>;
                return <span key={f} className="diff-flavor flavor-removed">{f}</span>;
              })}
            </div>
          </div>
        );
      }
      return (
        <div key={c.field} style={{ marginBottom: 2 }}>
          <span style={{ fontSize: '0.75rem', color: '#888' }}>{({ glassPrice: 'glass price', size: 'bottle size' })[c.field] || c.field}: </span>
          <span className="field-old">{c.oldVal || '—'}</span>
          <span className="field-arrow">→</span>
          <span className="field-new">{c.newVal || '—'}</span>
        </div>
      );
    })
  );

  return (
    <div className="menu-diff">
      <div className="diff-header">
        <h3>Menu Changes</h3>
        <div className="diff-actions">
          <button
            className="apply-btn"
            disabled={totalSelected === 0}
            onClick={handleApply}
          >
            Apply {totalSelected} Change{totalSelected !== 1 ? 's' : ''}
          </button>
        </div>
      </div>

      {/* Summary */}
      <div className="diff-summary">
        {diff.added.length > 0 && (
          <span className="diff-summary-item added">{diff.added.length} to add</span>
        )}
        {diff.removed.length > 0 && (
          <span className="diff-summary-item removed">{diff.removed.length} to remove</span>
        )}
        {diff.changed.length > 0 && (
          <span className="diff-summary-item changed">{diff.changed.length} changed</span>
        )}
        {diff.possible.length > 0 && (
          <span className="diff-summary-item changed">{undecided} of {diff.possible.length} possible matches to decide</span>
        )}
        <span className="diff-summary-item unchanged">{diff.unchanged.length} unchanged</span>
      </div>

      {/* Possible matches */}
      {diff.possible.length > 0 && (
        <div className="diff-section">
          <div className="diff-section-header changed" onClick={() => toggleSection('possible')}>
            <h4>Possible Matches ({diff.possible.length})</h4>
            <span className="diff-section-toggle">{sections.possible ? '▼' : '▶'}</span>
          </div>
          {sections.possible && (
            <div className="diff-table-container">
              <p className="possible-note">
                Is this a wine you already have, worded differently? &quot;Same wine&quot; keeps your saved name.
                Anything left undecided stays as saved and is not added.
              </p>
              <table className="diff-table">
                <thead>
                  <tr>
                    <th>On this menu</th>
                    <th>Already saved</th>
                  </tr>
                </thead>
                <tbody>
                  {diff.possible.map((p, i) => (
                    <tr key={i} className="changed-row">
                      <td>{renderWineLabel(p.wine)}</td>
                      <td>
                        <select
                          className="possible-select"
                          aria-label={`Match for ${p.wine.producer} ${p.wine.varietal}`}
                          value={answers[i]}
                          onChange={e => answer(i, e.target.value)}
                        >
                          <option value="">Decide…</option>
                          {p.options.map((o, n) => (
                            <option key={n} value={n} disabled={chosen.some((c, j) => j !== i && c === o.existing)}>
                              Same wine: {o.existing.producer} — {o.existing.varietal} ({o.existing.region || 'no region'})
                            </option>
                          ))}
                          <option value="new">Different wine: add it as new</option>
                        </select>
                        {p.options.map((o, n) => (
                          <div key={n} className="possible-saved">
                            {o.existing.producer} — {o.existing.varietal} | {o.existing.region || 'no region'}
                            {o.doubts.length > 0 ? ` (${o.doubts.join(', ')})` : ''}
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Added wines */}
      {diff.added.length > 0 && (
        <div className="diff-section">
          <div className="diff-section-header added" onClick={() => toggleSection('added')}>
            <h4>New Wines ({diff.added.length})</h4>
            <span className="diff-section-toggle">{sections.added ? '▼' : '▶'}</span>
          </div>
          {sections.added && (
            <div className="diff-table-container">
              <table className="diff-table">
                <thead>
                  <tr>
                    <th style={{ width: 40 }}></th>
                    <th>Wine</th>
                    <th>Type</th>
                    <th>Price</th>
                    <th>Sensory Profile</th>
                  </tr>
                </thead>
                <tbody>
                  {diff.added.map((item, i) => (
                    <tr key={i} className="added-row">
                      <td>
                        <input
                          type="checkbox"
                          className="diff-checkbox"
                          checked={selections.added[i]}
                          onChange={() => toggleSelection('added', i)}
                        />
                      </td>
                      <td>{renderWineLabel(item.wine)}</td>
                      <td>{item.wine.type}</td>
                      <td>${item.wine.price}</td>
                      <td>
                        <span style={{ fontSize: '0.8rem', color: '#666' }}>
                          {item.wine.acidity}/{item.wine.tannins}/{item.wine.bodyWeight}/{item.wine.sweetnessLevel}
                        </span>
                        <div className="diff-flavors" style={{ marginTop: 2 }}>
                          {(item.wine.flavorProfile || []).map(f => (
                            <span key={f} className="diff-flavor">{f}</span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Removed wines */}
      {diff.removed.length > 0 && (
        <div className="diff-section">
          <div className="diff-section-header removed" onClick={() => toggleSection('removed')}>
            <h4>Removed Wines ({diff.removed.length})</h4>
            <span className="diff-section-toggle">{sections.removed ? '▼' : '▶'}</span>
          </div>
          {sections.removed && (
            <div className="diff-table-container">
              <table className="diff-table">
                <thead>
                  <tr>
                    <th style={{ width: 40 }}></th>
                    <th>Wine</th>
                    <th>Type</th>
                    <th>Price</th>
                  </tr>
                </thead>
                <tbody>
                  {diff.removed.map((item, i) => (
                    <tr key={i} className="removed-row">
                      <td>
                        <input
                          type="checkbox"
                          className="diff-checkbox"
                          checked={selections.removed[i]}
                          onChange={() => toggleSelection('removed', i)}
                        />
                      </td>
                      <td>{renderWineLabel(item.wine)}</td>
                      <td>{item.wine.type}</td>
                      <td>${item.wine.price}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Changed wines */}
      {diff.changed.length > 0 && (
        <div className="diff-section">
          <div className="diff-section-header changed" onClick={() => toggleSection('changed')}>
            <h4>Changed Wines ({diff.changed.length})</h4>
            <span className="diff-section-toggle">{sections.changed ? '▼' : '▶'}</span>
          </div>
          {sections.changed && (
            <div className="diff-table-container">
              <table className="diff-table">
                <thead>
                  <tr>
                    <th style={{ width: 40 }}></th>
                    <th>Wine</th>
                    <th>Changes</th>
                  </tr>
                </thead>
                <tbody>
                  {diff.changed.map((item, i) => (
                    <tr key={i} className="changed-row">
                      <td>
                        <input
                          type="checkbox"
                          className="diff-checkbox"
                          checked={selections.changed[i]}
                          onChange={() => toggleSelection('changed', i)}
                        />
                      </td>
                      <td>{renderWineLabel(item.wine)}{item.newName && <div className="possible-saved">Menu wording: {item.newName}</div>}</td>
                      <td>{renderFieldDiff(item.changes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Unchanged wines */}
      {diff.unchanged.length > 0 && (
        <div className="diff-section">
          <div className="diff-section-header unchanged" onClick={() => toggleSection('unchanged')}>
            <h4>Unchanged ({diff.unchanged.length})</h4>
            <span className="diff-section-toggle">{sections.unchanged ? '▼' : '▶'}</span>
          </div>
          {sections.unchanged && (
            <div className="diff-table-container">
              <table className="diff-table">
                <thead>
                  <tr>
                    <th>Wine</th>
                    <th>Type</th>
                    <th>Price</th>
                  </tr>
                </thead>
                <tbody>
                  {diff.unchanged.map((item, i) => (
                    <tr key={i}>
                      <td>{renderWineLabel(item.wine)}{item.newName && <div className="possible-saved">Menu wording: {item.newName}</div>}</td>
                      <td>{item.wine.type}</td>
                      <td>${item.wine.price}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default MenuDiff;
