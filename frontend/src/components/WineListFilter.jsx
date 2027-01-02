import React, { useState, useEffect } from 'react';
import '../styles/WineListFilter.css';

// `startWith`: show only this wine until someone searches, filters or clears.
function WineListFilter({ wines, onFilterChange, startWith = null }) {
  const [onlyWine, setOnlyWine] = useState(startWith);
  const [searchText, setSearchText] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [filteredWines, setFilteredWines] = useState(wines);

  useEffect(() => {
    applyFilters();
  }, [wines, searchText, typeFilter, onlyWine]);

  const applyFilters = () => {
    let filtered = onlyWine ? wines.filter(wine => wine.wineId === onlyWine) : wines;

    // Search filter (case-insensitive, matches producer, varietal, or region)
    if (searchText.trim()) {
      const search = searchText.toLowerCase();
      filtered = filtered.filter(wine =>
        (wine.producer && wine.producer.toLowerCase().includes(search)) ||
        (wine.varietal && wine.varietal.toLowerCase().includes(search)) ||
        (wine.region && wine.region.toLowerCase().includes(search))
      );
    }

    // Type filter (exact match)
    if (typeFilter) {
      filtered = filtered.filter(wine => wine.type === typeFilter);
    }

    setFilteredWines(filtered);
    onFilterChange(filtered);
  };

  const handleSearch = (e) => {
    setOnlyWine(null);
    setSearchText(e.target.value);
  };

  const handleTypeFilter = (e) => {
    setOnlyWine(null);
    setTypeFilter(e.target.value);
  };

  const handleClearFilters = () => {
    setOnlyWine(null);
    setSearchText('');
    setTypeFilter('');
  };

  const hasActiveFilters = onlyWine || searchText.trim() || typeFilter;

  return (
    <div className="wine-list-filter">
      <input
        type="text"
        className="filter-search"
        placeholder="Search wines by producer, varietal, or region..."
        value={searchText}
        onChange={handleSearch}
      />

      <select
        className="filter-type"
        value={typeFilter}
        onChange={handleTypeFilter}
      >
        <option value="">All Types</option>
        <option value="red">Red</option>
        <option value="white">White</option>
        <option value="rosé">Rosé</option>
        <option value="orange">Orange</option>
        <option value="sparkling">Sparkling</option>
        <option value="dessert">Dessert</option>
      </select>

      {hasActiveFilters && (
        <button className="clear-filters-btn" onClick={handleClearFilters}>
          {onlyWine ? 'Show the whole list' : 'Clear Filters'}
        </button>
      )}

      <span className="filter-results">
        Showing {filteredWines.length} of {wines.length} wines
      </span>
    </div>
  );
}

export default WineListFilter;
