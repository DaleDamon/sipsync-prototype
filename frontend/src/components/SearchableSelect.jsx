import React, { useState, useRef, useEffect, useMemo } from 'react';
import '../styles/SearchableSelect.css';

// Accents don't matter: "lyra" finds LÝRA.
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Options: { value, label, note (shown under the label), search (other words that find it) }
function SearchableSelect({ options, value, onChange, placeholder = 'Select...', searchPlaceholder = 'Type to search...', disabled = false, openSignal = 0, loadingText = '' }) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const dropdownRef = useRef(null);

  // Filter options based on search term
  const filteredOptions = useMemo(() => {
    if (!searchTerm.trim()) return options;
    const query = fold(searchTerm.trim());
    return options.filter(opt => fold(`${opt.label} ${opt.note || ''} ${opt.search || ''}`).includes(query));
  }, [options, searchTerm]);

  // Get selected option label
  const selectedOption = options.find(opt => opt.value === value);
  const displayLabel = selectedOption ? selectedOption.label : placeholder;

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
        setSearchTerm('');
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.body.style.overflow = 'hidden'; // Prevent body scroll when modal open
    } else {
      document.body.style.overflow = '';
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // The parent can open the list (e.g. from a "See all restaurants" button)
  useEffect(() => {
    if (openSignal > 0) setIsOpen(true);
  }, [openSignal]);

  // Focus input when dropdown opens
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  // Reset highlighted index when filtered options change
  useEffect(() => {
    setHighlightedIndex(0);
  }, [filteredOptions]);

  const handleToggle = () => {
    if (!disabled) {
      setIsOpen(!isOpen);
      if (!isOpen) {
        setSearchTerm('');
      }
    }
  };

  const handleSelect = (option) => {
    onChange(option.value);
    setIsOpen(false);
    setSearchTerm('');
  };

  const handleKeyDown = (e) => {
    if (!isOpen) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlightedIndex(prev =>
          prev < filteredOptions.length - 1 ? prev + 1 : prev
        );
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlightedIndex(prev => prev > 0 ? prev - 1 : 0);
        break;
      case 'Enter':
        e.preventDefault();
        if (filteredOptions[highlightedIndex]) {
          handleSelect(filteredOptions[highlightedIndex]);
        }
        break;
      case 'Escape':
        e.preventDefault();
        setIsOpen(false);
        setSearchTerm('');
        break;
      case 'Tab':
        setIsOpen(false);
        setSearchTerm('');
        break;
      default:
        break;
    }
  };

  // Scroll highlighted option into view
  useEffect(() => {
    if (isOpen && dropdownRef.current) {
      const highlightedElement = dropdownRef.current.children[highlightedIndex];
      if (highlightedElement) {
        highlightedElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }, [highlightedIndex, isOpen]);

  return (
    <div
      className={`searchable-select ${disabled ? 'disabled' : ''}`}
      ref={containerRef}
      onKeyDown={handleKeyDown}
    >
      {/* Trigger Button */}
      <button
        type="button"
        className={`searchable-select-trigger ${isOpen ? 'open' : ''}`}
        onClick={handleToggle}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <span className={`select-label ${!selectedOption ? 'placeholder' : ''}`}>
          {displayLabel}
        </span>
        <span className="select-arrow">{isOpen ? '▲' : '▼'}</span>
      </button>

      {/* Dropdown/Modal */}
      {isOpen && (
        <div className="searchable-select-dropdown-wrapper">
          {/* Mobile backdrop */}
          <div className="searchable-select-backdrop" onClick={() => setIsOpen(false)} />

          <div className="searchable-select-dropdown">
            {/* Search Input */}
            <div className="searchable-select-search">
              <input
                ref={inputRef}
                type="text"
                className="searchable-select-input"
                placeholder={searchPlaceholder}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={handleKeyDown}
              />
              {searchTerm && (
                <button
                  type="button"
                  className="searchable-select-clear"
                  onClick={() => setSearchTerm('')}
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Options List */}
            <div
              className="searchable-select-options"
              ref={dropdownRef}
              role="listbox"
            >
              {filteredOptions.length > 0 ? (
                filteredOptions.map((option, index) => (
                  <button
                    type="button"
                    key={option.value}
                    className={`searchable-select-option ${
                      option.value === value ? 'selected' : ''
                    } ${index === highlightedIndex ? 'highlighted' : ''}`}
                    onClick={() => handleSelect(option)}
                    role="option"
                    aria-selected={option.value === value}
                  >
                    {option.label}
                    {option.note && <span className="searchable-select-note">{option.note}</span>}
                  </button>
                ))
              ) : (
                <div className="searchable-select-no-results">
                  {options.length === 0 && loadingText ? loadingText : 'No matches found'}
                </div>
              )}
            </div>

            {/* Mobile close button */}
            <button
              type="button"
              className="searchable-select-mobile-close"
              onClick={() => {
                setIsOpen(false);
                setSearchTerm('');
              }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default SearchableSelect;
