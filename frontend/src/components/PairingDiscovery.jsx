import WineSearchFilters, { EMPTY_FILTERS, hasFilters, filterParams } from './WineSearchFilters';
import { bottleSize } from '../utils/wineIdentity';
import { groupVintages, priceComparison, vintageLabel } from '../utils/vintages';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import '../styles/PairingDiscovery.css';
import { API_URL } from '../config';
import SearchableSelect from './SearchableSelect';
import { getGuestSaves, addGuestSave, getGuestQuiz } from '../utils/guestStore';
import ServerCard from './ServerCard';
import TableMode from './TableMode';
import WineMatchCard from './WineMatchCard';
import { wineNameParts } from '../utils/wineDisplay';
import { OFFLINE } from '../utils/messages';
import { RESTAURANT_COUNT } from '../utils/restaurantCount';
import { restaurantLink, shareContent, wasShared } from '../utils/share';
import { useEventTracker } from '../hooks/useEventTracker';
import { formatListDate, isStaleList } from '../utils/freshness';
import { QUIZ_PROFILES, getProfileById, getProfileByName, currentProfileName } from '../utils/quizProfiles';
import { handleSessionExpired } from '../utils/sessionExpiry';
import { getCurrentPosition, haversineMiles, formatDistance, restaurantCoords } from '../utils/geo';

// onRequestSignIn(context): soft gate — a guest reached for something that
// needs an account (keeping a wine, hosting a table…); App shows the
// in-context sign-in screen.
// kept / current: refs App uses to hand a guest's settings and search back
// after the sign-in screen.
// onRestaurantChange(id | null): App keeps the address on the open restaurant.
function PairingDiscovery({ user, preSelectedRestaurant, onRestaurantChange, onStartQuiz, onRequestSignIn, tableJoinCode, onTableJoinHandled, initialProfileId, onInitialProfileHandled, kept, current }) {
  const [restaurants, setRestaurants] = useState([]);
  const [selectedRestaurant, setSelectedRestaurant] = useState(preSelectedRestaurant || null);
  const [restaurantNotFound, setRestaurantNotFound] = useState(false);
  const [pickerOpenSignal, setPickerOpenSignal] = useState(0);
  const [shareNote, setShareNote] = useState('');

  const defaultPreferences = {
    wineType: 'any',
    acidity: 'medium',
    tannins: 'medium',
    bodyWeight: 'medium',
    flavorNotes: [],
    sweetness: 'dry',
    priceRange: { min: 0, max: 1000 },
    btgOnly: false,
  };


  const [preferences, setPreferences] = useState(defaultPreferences);
  // The sliders start in the middle, which is not a taste anyone chose.
  // Until a quiz, a profile, a slider or a flavor says something real there
  // is nothing to match, so no score is shown or saved. Wine type and price
  // only filter the list.
  const [tasteChosen, setTasteChosen] = useState(false);
  const hasTaste = tasteChosen || preferences.flavorNotes?.length > 0;
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [restaurantError, setRestaurantError] = useState(false);
  const [saveStatus, setSaveStatus] = useState(''); // 'saving', 'saved', or ''
  const [quizProfile, setQuizProfile] = useState(null); // User's quiz profile name
  const [hasQuiz, setHasQuiz] = useState(false); // Whether user has taken quiz
  const [showQuizBanner, setShowQuizBanner] = useState(false); // Whether to show quiz prompt banner
  const [activeProfileName, setActiveProfileName] = useState(null); // Currently applied profile name
  const [customProfiles, setCustomProfiles] = useState([]);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');
  const [replaceTargetId, setReplaceTargetId] = useState('');
  const [activeInfoModal, setActiveInfoModal] = useState(null); // 'acidity', 'tannins', 'body', 'sweetness', or null
  // Phase 1 item 3: near-me state. userPos lives only in memory on the
  // device — it is never sent to or stored on the server.
  const [userPos, setUserPos] = useState(null);
  const [nearMeStatus, setNearMeStatus] = useState('idle'); // 'idle' | 'locating' | 'denied'
  const [atPrompt, setAtPrompt] = useState(null); // { restaurant, distance } when very close to one
  const [confirmationModal, setConfirmationModal] = useState(null); // {wineName, show} for wine selection confirmation
  // Phase 1 item 2: the wine currently shown on the server card.
  const [serverWine, setServerWine] = useState(null); // { wine, restaurantName }
  // Phase 2 Table Mode: the open table view (create / join / live
  // session) and the rejoin banner for a table stored on this device.
  // Table state also lives in localStorage (TableMode owns the key) —
  // this component unmounts on top-level nav switches, so the table
  // cannot live only in here.
  const [tableState, setTableState] = useState(null); // { kind, code?, creds? }
  const [tableBanner, setTableBanner] = useState(null); // { creds, restaurantName }
  const tableBannerCheckedRef = useRef(false);
  // Phase 1 item 4: one-time Add to Home Screen tip after the first save.
  const [showInstallTip, setShowInstallTip] = useState(false);
  const installPromptRef = useRef(null); // deferred beforeinstallprompt event (Chrome/Android)

  // Flag / report state
  const [flaggingWineId, setFlaggingWineId] = useState(null);
  const [flaggedWineIds, setFlaggedWineIds] = useState(new Set());
  const [flagType, setFlagType] = useState('');
  const [flagNote, setFlagNote] = useState('');

  // Search mode state
  const [searchMode, setSearchMode] = useState('matching'); // 'matching' or 'search'
  const [searchKeyword, setSearchKeyword] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [didYouMean, setDidYouMean] = useState('');
  const [searchPending, setSearchPending] = useState(false);
  const searchRequestId = useRef(0);
  // Pagination (Phase 1.2): first page of 100 wines, then "Show more"
  const SEARCH_PAGE_SIZE = 100;
  const [searchTotal, setSearchTotal] = useState(0);
  const [searchShown, setSearchShown] = useState(0);
  const [searchLoadingMore, setSearchLoadingMore] = useState(false);
  const [searchMoreError, setSearchMoreError] = useState('');
  const searchFetchedTerm = useRef('');
  const searchCountedAt = useRef(0);
  // C5 (2026-12-02): by-the-glass filter + glass-price ceiling + price sort
  // for cross-restaurant search. searchFetchedParams holds the exact query
  // suffix page 1 was fetched with, so "Show more" pages the same result set.
  const [searchBtgOnly, setSearchBtgOnly] = useState(false);
  const [searchMaxGlass, setSearchMaxGlass] = useState('');
  const [searchSort, setSearchSort] = useState('relevance');
  const searchFetchedParams = useRef('');
  // Grape, region, year and producer filters; they work with or without text.
  const [searchFilters, setSearchFilters] = useState(EMPTY_FILTERS);
  // Which vintage each search card is showing, by the card's first wine.
  const [shownVintage, setShownVintage] = useState({});

  // Timestamp state
  const [lastUpdated, setLastUpdated] = useState(null);
  // Matches after the top 8, used only for the Server Card's backup pick.
  const [moreMatches, setMoreMatches] = useState([]);
  const [moreShown, setMoreShown] = useState(0); // how many of those are on screen
  // Wines saved this session, so the heart stays filled.
  const [savedWineIds, setSavedWineIds] = useState(new Set());
  // After the Server Card closes, its result card asks "Did you get it?"
  const [servedWine, setServedWine] = useState(null); // { wineId, wineName }
  // Phase 1 item 1: one-time three-step tour for first-time users.
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [tourDismissed, setTourDismissed] = useState(() => !!localStorage.getItem('sipsync_tour_seen'));
  const [loadingTimestamp, setLoadingTimestamp] = useState(false);

  const debounceTimer = useRef(null);
  const lastFilterFiredRef = useRef(null);
  const searchDebounceTimer = useRef(null);
  const searchAbortController = useRef(null);
  const { trackEvent } = useEventTracker(user?.userId);

  // Back from the sign-in screen: pick up where the guest left off. Settings
  // they changed win over the account's saved ones; those stay saved, and
  // "Apply my profile" brings them back.
  const resume = useRef(kept ? kept.current : null);
  const loadedPreferences = useRef(null);
  useEffect(() => {
    if (kept) kept.current = null;
    const was = resume.current;
    if (!was || was.searchMode !== 'search') return;
    setSearchMode('search');
    setSearchKeyword(was.searchKeyword);
    setSearchFilters(was.searchFilters);
    setSearchBtgOnly(was.searchBtgOnly);
    setSearchMaxGlass(was.searchMaxGlass);
    setSearchSort(was.searchSort);
    if (was.searchKeyword.trim().length >= 2 || hasFilters(was.searchFilters)) {
      performCrossRestaurantSearch(was.searchKeyword,
        buildSearchSuffix(was.searchBtgOnly, was.searchMaxGlass, was.searchSort, was.searchFilters));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!current) return undefined;
    current.current = user ? null : {
      changed: prefsLoaded && JSON.stringify(preferences) !== loadedPreferences.current,
      preferences, tasteChosen, activeProfileName,
      searchMode, searchKeyword, searchFilters, searchBtgOnly, searchMaxGlass, searchSort,
    };
  });
  useEffect(() => () => { if (current) current.current = null; }, [current]);

  // Every load ends here: the settings to show, unless the guest had changed them.
  const showLoaded = (loaded, chosen) => {
    loadedPreferences.current = JSON.stringify(loaded);
    const was = resume.current;
    resume.current = null;
    if (was && was.changed) {
      setPreferences(was.preferences);
      setTasteChosen(was.tasteChosen);
      setActiveProfileName(was.activeProfileName);
    } else {
      setPreferences(loaded);
      setTasteChosen(chosen);
    }
    // They signed in to save these settings, so carry on with that.
    if (was && user && was.context === 'preferences') setShowSaveModal(true);
  };

  // Helper function to get display name for wines
  const getWineDisplayName = (wine) => {
    const parts = [];
    if (wine.year && wine.year.trim()) parts.push(wine.year);
    if (wine.producer && wine.producer.trim()) parts.push(wine.producer);
    if (wine.varietal && wine.varietal.trim()) parts.push(wine.varietal);
    return parts.join(' ') || wine.name || 'Unnamed Wine';
  };

  // Helper function to format timestamp
  const formatDate = (timestamp) => {
    if (!timestamp) return '';
    const date = timestamp._seconds
      ? new Date(timestamp._seconds * 1000)
      : timestamp.toDate
      ? timestamp.toDate()
      : new Date(timestamp);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  // Helper to render a small dot indicating if a wine attribute matches the user's preference
  const getMatchDot = (wineVal, prefVal) => {
    const isMatch = wineVal === prefVal;
    // Batch C accessibility: the shape carries the meaning too (filled vs
    // hollow ring), not color alone, and the label names it for screen
    // readers and hover.
    return (
      <span
        className={`attr-dot ${isMatch ? 'attr-dot--match' : 'attr-dot--no-match'}`}
        role="img"
        aria-label={isMatch ? 'Matches your preference' : 'Differs from your preference'}
        title={isMatch ? 'Matches your preference' : 'Differs from your preference'}
      />
    );
  };

  // Phase 1 item 1: everyday two-ended scales. Stored values and the
  // matching math are unchanged — this layer only changes how a wine's
  // acidity / tannins / body / sweetness are described. Endpoint words
  // match the help pop-ups (Soft, Smooth, Light, Dry ...).
  const TASTE_SCALES = [
    { key: 'acidity', wineKey: 'acidity', lowWord: 'Soft', highWord: 'Zesty',
      words: { low: 'soft', medium: 'balanced', high: 'zesty' } },
    { key: 'tannins', wineKey: 'tannins', lowWord: 'Smooth', highWord: 'Grippy',
      words: { low: 'smooth', medium: 'balanced', high: 'grippy' } },
    { key: 'bodyWeight', wineKey: 'bodyWeight', lowWord: 'Light', highWord: 'Full',
      words: { light: 'light-bodied', medium: 'medium-bodied', full: 'full-bodied' } },
    { key: 'sweetness', wineKey: 'sweetnessLevel', lowWord: 'Dry', highWord: 'Sweet',
      words: { dry: 'dry', medium: 'lightly sweet', sweet: 'sweet' } },
  ];
  const SCALE_POSITIONS = { low: 0, light: 0, dry: 0, medium: 1, high: 2, full: 2, sweet: 2 };

  const renderTasteScales = (wine) => (
    <div className="taste-scales">
      {TASTE_SCALES.map((scale) => {
        const wineVal = wine[scale.wineKey];
        const pos = SCALE_POSITIONS[wineVal];
        return (
          <div key={scale.key} className="taste-scale-row">
            {hasTaste && getMatchDot(wineVal, preferences[scale.key])}
            <span className="taste-scale-end">{scale.lowWord}</span>
            <span className="taste-scale-track">
              {pos !== undefined && (
                <span className="taste-scale-dot" style={{ left: `${pos * 50}%` }} />
              )}
            </span>
            <span className="taste-scale-end taste-scale-end--right">{scale.highWord}</span>
          </div>
        );
      })}
    </div>
  );

  // Phase 1 item 4: capture Chrome/Android's install prompt when the
  // browser offers it, and never show the tip once the app is installed.
  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      installPromptRef.current = e;
    };
    const onInstalled = () => {
      localStorage.setItem('sipsync_install_tip_dismissed', '1');
      setShowInstallTip(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const dismissInstallTip = () => {
    localStorage.setItem('sipsync_install_tip_dismissed', '1');
    setShowInstallTip(false);
  };

  // Fetch restaurants on mount and load saved preferences
  useEffect(() => {
    fetchRestaurants();
    loadUserPreferences();
  }, [user?.userId]);

  // Update selected restaurant when pre-selected restaurant prop changes
  useEffect(() => {
    if (preSelectedRestaurant !== undefined) setSelectedRestaurant(preSelectedRestaurant || null);
  }, [preSelectedRestaurant]);

  useEffect(() => {
    setShareNote('');
    if (selectedRestaurant) setRestaurantNotFound(false);
    if (onRestaurantChange) onRestaurantChange(selectedRestaurant || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRestaurant]);

  // Results that arrive after the restaurant was changed or closed are dropped.
  const openRestaurantRef = useRef(selectedRestaurant);
  openRestaurantRef.current = selectedRestaurant;

  // A link can name a restaurant that was removed, or be cut short. Say so
  // once the list has loaded; a failed load has its own message.
  useEffect(() => {
    if (!selectedRestaurant || restaurants.length === 0) return;
    if (restaurants.some(r => r.restaurantId === selectedRestaurant)) return;
    setSelectedRestaurant(null);
    setRestaurantNotFound(true);
  }, [restaurants, selectedRestaurant]);

  const openRestaurantName = restaurants.find(r => r.restaurantId === selectedRestaurant)?.name || '';

  // Browser share menus and bookmarks use the page title.
  useEffect(() => {
    if (!openRestaurantName) return undefined;
    document.title = `${openRestaurantName} wine list | SipSync`;
    return () => { document.title = 'SipSync - Chicago Restaurant Wine Lists'; };
  }, [openRestaurantName]);

  // A view counts however the restaurant was opened: the list, the map, a link
  // or Near me. Coming back to the one already open isn't a second view.
  useEffect(() => {
    if (!openRestaurantName) return;
    const view = `${user?.userId || 'guest'}:${selectedRestaurant}`;
    try {
      if (sessionStorage.getItem('sipsync_last_view') === view) return;
      sessionStorage.setItem('sipsync_last_view', view);
    } catch (e) { /* storage blocked: count it */ }
    trackEvent('restaurant_view', { restaurantId: selectedRestaurant });
  }, [openRestaurantName, selectedRestaurant, trackEvent, user?.userId]);

  const handleShareRestaurant = async () => {
    const outcome = await shareContent({
      title: `${openRestaurantName} wine list | SipSync`,
      text: `${openRestaurantName}'s wine list on SipSync`,
      url: restaurantLink(selectedRestaurant),
    });
    if (wasShared(outcome)) trackEvent('content_shared', { shareType: 'restaurant', restaurantId: selectedRestaurant });
    if (outcome === 'copied') setShareNote('Link copied');
    else if (outcome === 'failed') setShareNote("Couldn't share. Copy the address from your browser instead.");
    else setShareNote('');
  };

  // Phase 2 Table Mode: a /table/<code> link (App holds the code across
  // sign-in) opens the join flow here.
  useEffect(() => {
    if (tableJoinCode) {
      setTableState({ kind: 'join', code: tableJoinCode });
      if (onTableJoinHandled) onTableJoinHandled();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableJoinCode]);

  // Phase 2 Table Mode: if this account is seated at a table that is
  // still open, offer the way back in. The stored credentials on this
  // device are the fast path; the server is the source of truth — a
  // sign-out/sign-in cycle drops the stored seat, and /tables/mine
  // plus /resume recover the account's real seat with fresh
  // credentials for the same participant.
  useEffect(() => {
    if (tableBannerCheckedRef.current) return;
    tableBannerCheckedRef.current = true;
    let stored = null;
    try { stored = JSON.parse(localStorage.getItem('sipsync_table') || 'null'); } catch (e) { /* ignore */ }
    // The stored seat belongs to the account that earned it. Table
    // credentials live on the device, so on a shared phone another
    // account can be signed in now — the banner must not offer (or
    // act on) someone else's seat. Foreign creds are left in place
    // for their owner; they are simply not this account's to use.
    if (stored && stored.code && stored.participantId && stored.secret
        && (stored.userId || null) === (user?.userId || null)) {
      fetch(`${API_URL}/tables/${stored.code}`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}`,
          'X-Table-Participant': stored.participantId,
          'X-Table-Secret': stored.secret,
        },
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && data.status === 'open') {
            setTableBanner({ creds: stored, restaurantName: data.restaurantName || '' });
          } else {
            localStorage.removeItem('sipsync_table');
          }
        })
        .catch(() => { /* leave the stored table alone on a network error */ });
      return;
    }
    // No usable seat stored on this device — ask the server whether
    // this account is at an open table, and recover its credentials.
    if (!user?.userId) return;
    const token = localStorage.getItem('sipsyncToken');
    if (!token) return;
    fetch(`${API_URL}/tables/mine`, {
      headers: { 'Authorization': `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((mine) => {
        if (!mine || !mine.table) return null;
        return fetch(`${API_URL}/tables/${mine.table.code}/resume`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (!data || !data.participantId || !data.secret) return;
            const creds = {
              code: mine.table.code,
              participantId: data.participantId,
              secret: data.secret,
              userId: user.userId,
            };
            try { localStorage.setItem('sipsync_table', JSON.stringify(creds)); } catch (e) { /* ignore */ }
            setTableBanner({ creds, restaurantName: mine.table.restaurantName || '' });
          });
      })
      .catch(() => { /* no banner on a network error */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-search when preferences change (with debounce)
  useEffect(() => {
    // Clear previous timer
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    // Only search if restaurant is selected
    if (!selectedRestaurant) {
      setMatches([]);
      setMoreMatches([]);
      setError('');
      return;
    }

    // Set new timer - search after 500ms of inactivity
    debounceTimer.current = setTimeout(() => {
      handleFindMatches();
      // Batch B: filter_applied means the user actually changed filters —
      // fire only when the settled preferences differ from the last ones
      // reported, not on restaurant switches or repeat searches with the
      // same state, which had inflated the step to mirror results-viewed.
      const prefsKey = JSON.stringify(preferences);
      if (lastFilterFiredRef.current !== prefsKey) {
        lastFilterFiredRef.current = prefsKey;
        trackEvent('filter_applied', { restaurantId: selectedRestaurant, filterState: preferences });
      }
    }, 500);

    // Cleanup function
    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferences, selectedRestaurant]);

  // Fetch wine list last updated timestamp when restaurant is selected
  useEffect(() => {
    if (selectedRestaurant) {
      fetchLastUpdated(selectedRestaurant);
    } else {
      setLastUpdated(null);
    }
  }, [selectedRestaurant]);

  const fetchRestaurants = async () => {
    setRestaurantError(false);
    try {
      const response = await fetch(`${API_URL}/restaurants`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const restaurantList = (data.restaurants || []).sort((a, b) => a.name.localeCompare(b.name));
      setRestaurants(restaurantList);

      if (restaurantList.length > 0 && !preSelectedRestaurant && !selectedRestaurant) {
        if (restaurantList.length === 1) {
          setSelectedRestaurant(restaurantList[0].restaurantId);
        }
      }
    } catch (err) {
      setRestaurantError(true);
    }
  };

  const sliderValues = { 1: 'low', 2: 'medium', 3: 'high' };
  const sweetnessValues = { 1: 'dry', 2: 'medium', 3: 'sweet' };
  const bodyWeightValues = { 1: 'light', 2: 'medium', 3: 'full' };
  const reverseSlider = { low: 1, medium: 2, high: 3 };
  const reverseSweetness = { dry: 1, medium: 2, sweet: 3 };
  const reverseBodyWeight = { light: 1, medium: 2, full: 3 };

  const handleSliderChange = (key, value) => {
    setActiveProfileName(null);
    setTasteChosen(true);
    setPreferences((prev) => ({
      ...prev,
      [key]: key === 'bodyWeight' ? bodyWeightValues[value] : sliderValues[value],
    }));
  };

  const handleSweetnessChange = (value) => {
    setActiveProfileName(null);
    setTasteChosen(true);
    setPreferences((prev) => ({
      ...prev,
      sweetness: sweetnessValues[value],
    }));
  };

  const handleWineTypeToggle = (type) => {
    setPreferences((prev) => ({
      ...prev,
      wineType: prev.wineType === type ? 'any' : type,
    }));
  };

  const handleFlavorToggle = (flavor) => {
    setActiveProfileName(null);
    setPreferences((prev) => {
      const flavors = prev.flavorNotes.includes(flavor)
        ? prev.flavorNotes.filter((f) => f !== flavor)
        : [...prev.flavorNotes, flavor];
      return { ...prev, flavorNotes: flavors };
    });
  };

  const handleReset = () => {
    setPreferences(defaultPreferences);
    setTasteChosen(false);
    setMatches([]);
    setMoreMatches([]);
    setError('');
    setActiveProfileName(null);
    if (hasQuiz) setShowQuizBanner(true);
  };

  const loadUserPreferences = async () => {
    if (!user || !user.userId) {
      // Soft gate: a guest's quiz result and saved wines live on this
      // device. The quiz profile is applied straight away — no extra
      // "apply" step — so matches reflect it from the first restaurant.
      const guestQuiz = getGuestQuiz();
      const budget = loadBudget();
      if (guestQuiz && guestQuiz.result && guestQuiz.result.preferences) {
        const quizPrefs = { ...defaultPreferences, ...guestQuiz.result.preferences };
        setQuizProfile(currentProfileName(guestQuiz.result.profile) || null);
        setActiveProfileName(currentProfileName(guestQuiz.result.profile) || null);
        showLoaded(budget ? { ...quizPrefs, priceRange: budget } : quizPrefs, true);
        setHasQuiz(true);
        setShowQuizBanner(false);
      } else {
        showLoaded(budget ? { ...defaultPreferences, priceRange: budget } : defaultPreferences, false);
        setHasQuiz(false);
        setShowQuizBanner(!localStorage.getItem('sipsync_banner_dismissed_guest'));
      }
      setSavedWineIds(new Set(getGuestSaves().map((g) => g.wineId)));
      setPrefsLoaded(true);
      return;
    }

    try {
      const response = await fetch(`${API_URL}/auth/user/me`, {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
      });
      if (handleSessionExpired(response)) { setPrefsLoaded(true); return; }
      if (!response.ok) { setPrefsLoaded(true); return; }

      const data = await response.json();

      // Check if user has dismissed the banner this session/profile cycle
      const dismissedKey = `sipsync_banner_dismissed_${user.userId}`;
      const wasDismissed = !!localStorage.getItem(dismissedKey);

      if (data.quizProfile) {
        setQuizProfile(currentProfileName(data.quizProfile));
        setHasQuiz(true);
        setShowQuizBanner(!wasDismissed);
      } else {
        setHasQuiz(false);
        setShowQuizBanner(!wasDismissed);
      }

      // Load custom profiles
      if (data.customProfiles) setCustomProfiles(data.customProfiles);

      // Load most recent saved preferences (manual adjustments from user)
      if (data.savedPreferences && data.savedPreferences.length > 0) {
        const savedPrefs = data.savedPreferences[0];
        const budget = loadBudget();
        showLoaded(budget ? { ...savedPrefs, priceRange: budget } : savedPrefs, true);
      } else {
        // No saved preferences, use defaults (but user may have quiz profile to apply)
        const budget = loadBudget();
        showLoaded(budget ? { ...defaultPreferences, priceRange: budget } : defaultPreferences, false);
      }
      setPrefsLoaded(true);
    } catch (err) {
      console.error('Failed to load preferences:', err);
      setPrefsLoaded(true);
    }
  };

  // The diner's last budget is remembered on this device (written on every
  // search) and survives reloads and profile switches: a profile sets taste,
  // not budget.
  const budgetKey = () => `sipsync_budget_${user?.userId || 'guest'}`;
  const loadBudget = () => {
    try {
      const b = JSON.parse(localStorage.getItem(budgetKey()));
      return b && typeof b === 'object' ? { min: b.min ?? 0, max: b.max ?? 1000 } : null;
    } catch {
      return null;
    }
  };
  const keepBudget = (next) => (prev) => ({ ...next, priceRange: prev.priceRange || next.priceRange });

  const profileOptions = QUIZ_PROFILES.map(p => ({ id: p.id, label: p.name }));

  const applyProfileById = (profileId) => {
    if (profileId.startsWith('custom-')) {
      const customId = profileId.replace('custom-', '');
      const profile = customProfiles.find(p => p.id === customId);
      if (profile) {
        setPreferences(keepBudget(profile.preferences));
        setTasteChosen(true);
        setActiveProfileName(profile.name);
        setShowQuizBanner(false);
      }
      return;
    }
    const profilePreferences = getProfileById(profileId)?.preferences;
    const option = profileOptions.find(p => p.id === profileId);
    if (profilePreferences && option) {
      setPreferences(keepBudget(profilePreferences));
      setTasteChosen(true);
      setActiveProfileName(option.label);
      setShowQuizBanner(false);
    }
  };

  // A runner-up tapped on the quiz result: apply it once the user's own
  // preferences have loaded, so the load doesn't overwrite it.
  useEffect(() => {
    if (!prefsLoaded || !initialProfileId) return;
    applyProfileById(initialProfileId);
    if (onInitialProfileHandled) onInitialProfileHandled();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefsLoaded, initialProfileId]);

  // The user's active saved profile (the quizProfile name), resolved the
  // same way applyQuizProfile resolves it: catalog first, then custom.
  const resolveActiveProfile = () => {
    if (!quizProfile) return null;
    const catalog = getProfileByName(quizProfile);
    if (catalog) return catalog;
    return customProfiles.find(p => p.name === quizProfile) || null;
  };

  // Whether the current taste settings differ from the active profile's
  // stored ones. Compares only the taste fields a profile actually sets:
  // priceRange is excluded (applying a profile preserves the current
  // budget — see keepBudget) and btgOnly is excluded (a results filter,
  // not a taste setting; catalog profiles don't carry it). flavorNotes
  // are compared as a set. This differ-check — NOT the old banner's
  // localStorage dismissal flag — decides whether the small "Apply my
  // profile" button in Step 2 is shown.
  const TASTE_FIELDS = ['wineType', 'acidity', 'tannins', 'bodyWeight', 'sweetness'];
  const activeProfile = resolveActiveProfile();
  const profileDiffers = !!activeProfile && (
    TASTE_FIELDS.some(f => preferences[f] !== activeProfile.preferences[f]) ||
    [...(preferences.flavorNotes || [])].sort().join('|') !==
      [...(activeProfile.preferences.flavorNotes || [])].sort().join('|')
  );
  const showApplyProfileButton = !!user && profileDiffers;

  const applyQuizProfile = () => {
    if (!quizProfile) return;
    const profile = getProfileByName(quizProfile);
    if (profile) {
      applyProfileById(profile.id);
    } else {
      // The active profile can be a custom profile (the Profile page's
      // switcher stores its name in the same quizProfile field). This
      // must check custom profiles too — previously it looked only in
      // the standard catalog and silently did nothing.
      const custom = customProfiles.find(p => p.name === quizProfile);
      if (custom) applyProfileById(`custom-${custom.id}`);
      else setShowQuizBanner(false);
    }
  };

  const toggleInfoModal = (modalName) => {
    setActiveInfoModal(activeInfoModal === modalName ? null : modalName);
  };

  const fetchLastUpdated = async (restaurantId) => {
    setLoadingTimestamp(true);
    try {
      const response = await fetch(`${API_URL}/restaurants/${restaurantId}/last-updated`);
      if (response.ok) {
        const data = await response.json();
        setLastUpdated(data.lastUpdated);
      }
    } catch (error) {
      console.error('Error fetching last updated:', error);
    } finally {
      setLoadingTimestamp(false);
    }
  };

  const savePreferences = async () => {
    if (!user || !user.userId) {
      if (onRequestSignIn) onRequestSignIn('preferences');
      return;
    }

    try {
      setSaveStatus('saving');
      const response = await fetch(`${API_URL}/auth/user/me`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
        body: JSON.stringify({
          savedPreferences: [preferences],
        }),
      });

      if (!response.ok) throw new Error('Failed to save');

      setSaveStatus('saved');
      setTimeout(() => setSaveStatus(''), 2000); // Clear status after 2 seconds
    } catch (err) {
      setError("We couldn't save your preferences. Please try again.");
      setSaveStatus('');
    }
  };

  const saveCustomProfile = async () => {
    if (!newProfileName.trim()) return;
    if (!user || !user.userId) return;

    const newProfile = {
      id: Date.now().toString(),
      name: newProfileName.trim(),
      preferences: { ...preferences },
    };

    let updatedProfiles;
    if (customProfiles.length < 3) {
      updatedProfiles = [...customProfiles, newProfile];
    } else {
      updatedProfiles = customProfiles.map(p =>
        p.id === replaceTargetId ? { ...newProfile, id: p.id } : p
      );
    }

    try {
      const response = await fetch(`${API_URL}/auth/user/me`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
        body: JSON.stringify({ customProfiles: updatedProfiles }),
      });
      if (!response.ok) throw new Error('Failed to save');
      setCustomProfiles(updatedProfiles);
      setShowSaveModal(false);
      setNewProfileName('');
      setReplaceTargetId('');
    } catch (err) {
      setError("We couldn't save that profile. Please try again.");
    }
  };

  // Search mode functions
  const clearSearchResults = () => {
    if (searchDebounceTimer.current) clearTimeout(searchDebounceTimer.current);
    if (searchAbortController.current) searchAbortController.current.abort();
    searchRequestId.current++; // a request still in flight must not fill the page again
    setSearchResults([]);
    setSearchError('');
    setSearchLoading(false);
    setSearchPending(false);
    setSearchTotal(0);
    setSearchShown(0);
    setSearchMoreError('');
    searchFetchedTerm.current = '';
    searchFetchedParams.current = '';
  };

  const handleSearchKeywordChange = (keyword) => {
    setSearchKeyword(keyword);

    // Clear previous timer
    if (searchDebounceTimer.current) {
      clearTimeout(searchDebounceTimer.current);
    }

    // Nothing to search for: under 2 characters and no filter chosen
    if (keyword.trim().length < 2 && !hasFilters(searchFilters)) {
      clearSearchResults();
      return;
    }

    // A search is now pending — the UI must not claim "no wines found" until it settles
    setSearchPending(true);

    // Debounce for 300ms
    searchDebounceTimer.current = setTimeout(() => {
      performCrossRestaurantSearch(keyword);
    }, 300);
  };

  const buildSearchSuffix = (btg = searchBtgOnly, maxGlass = searchMaxGlass, sort = searchSort, filters = searchFilters) => {
    let s = filterParams(filters);
    if (btg) s += '&btgOnly=true';
    if (maxGlass) s += `&maxGlassPrice=${maxGlass}`;
    if (sort && sort !== 'relevance') s += `&sort=${sort}`;
    return s;
  };

  // C5: changing any search control re-runs page 1 with the new filter/sort
  // combination (state setters are async, so pass the new values explicitly).
  const handleSearchControlsChange = (btg, maxGlass, sort) => {
    if (!btg) maxGlass = ''; // the ceiling only exists in by-the-glass mode
    setSearchBtgOnly(btg);
    setSearchMaxGlass(maxGlass);
    setSearchSort(sort);
    // A search still waiting from typing would run later without these controls.
    if (searchDebounceTimer.current) clearTimeout(searchDebounceTimer.current);
    if (searchKeyword.trim().length >= 2 || hasFilters(searchFilters)) {
      performCrossRestaurantSearch(searchKeyword, buildSearchSuffix(btg, maxGlass, sort));
    }
  };

  const handleSearchFiltersChange = (filters) => {
    setSearchFilters(filters);
    if (searchKeyword.trim().length < 2 && !hasFilters(filters)) {
      clearSearchResults();
      return;
    }
    if (searchDebounceTimer.current) clearTimeout(searchDebounceTimer.current);
    performCrossRestaurantSearch(searchKeyword, buildSearchSuffix(searchBtgOnly, searchMaxGlass, searchSort, filters));
  };

  const performCrossRestaurantSearch = async (keyword, suffix = buildSearchSuffix()) => {
    // Cancel any in-flight request before starting a new one
    if (searchAbortController.current) {
      searchAbortController.current.abort();
    }
    searchAbortController.current = new AbortController();
    const requestId = ++searchRequestId.current;

    setSearchLoading(true);
    setSearchError('');
    setSearchLoadingMore(false);
    setSearchMoreError('');

    try {
      const response = await fetch(
        `${API_URL}/wines/search?keyword=${encodeURIComponent(keyword)}&limit=${SEARCH_PAGE_SIZE}&offset=0${suffix}`,
        { signal: searchAbortController.current.signal }
      );
      const data = await response.json();

      if (response.ok) {
        const groups = data.results || [];
        setSearchResults(groups);
        setSearchTotal(data.totalWines || 0);
        setDidYouMean(data.didYouMean || '');
        setSearchShown(groups.reduce((n, g) => n + g.wines.length, 0));
        searchFetchedTerm.current = keyword;
        searchFetchedParams.current = suffix;
        // That someone searched, not what for. Typing one search fetches
        // several times, so it counts at most once a minute.
        if (Date.now() - searchCountedAt.current > 60000) {
          searchCountedAt.current = Date.now();
          trackEvent('wine_search');
        }
      } else {
        setSearchError('Something went wrong with that search.');
        setSearchResults([]);
        setSearchTotal(0);
        setSearchShown(0);
      }
    } catch (err) {
      if (err.name === 'AbortError') return; // superseded by newer search — ignore
      setSearchError(OFFLINE);
      setSearchResults([]);
    } finally {
      // Only the latest request may clear the loading/pending flags — a
      // superseded request settling must not flash the empty state
      if (requestId === searchRequestId.current) {
        setSearchLoading(false);
        setSearchPending(false);
      }
    }
  };

  // Fetch the next page of search results and merge it into the groups
  // already on screen (a restaurant can span pages — append its wines to
  // the existing group rather than rendering the restaurant twice).
  const loadMoreSearchResults = async () => {
    const keyword = searchFetchedTerm.current;
    if ((!keyword && !searchFetchedParams.current) || searchLoadingMore || searchShown >= searchTotal) return;

    if (searchAbortController.current) {
      searchAbortController.current.abort();
    }
    searchAbortController.current = new AbortController();
    const requestId = ++searchRequestId.current;

    setSearchLoadingMore(true);
    setSearchMoreError('');

    try {
      const response = await fetch(
        `${API_URL}/wines/search?keyword=${encodeURIComponent(keyword)}&limit=${SEARCH_PAGE_SIZE}&offset=${searchShown}${searchFetchedParams.current}`,
        { signal: searchAbortController.current.signal }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Search failed');
      if (requestId !== searchRequestId.current) return; // superseded by a newer search

      const incoming = data.results || [];
      const added = incoming.reduce((n, g) => n + g.wines.length, 0);
      setSearchResults(prev => {
        const merged = [...prev];
        const indexById = {};
        merged.forEach((g, i) => { indexById[g.restaurantId] = i; });
        for (const group of incoming) {
          if (indexById[group.restaurantId] !== undefined) {
            const i = indexById[group.restaurantId];
            merged[i] = { ...merged[i], wines: [...merged[i].wines, ...group.wines] };
          } else {
            indexById[group.restaurantId] = merged.length;
            merged.push(group);
          }
        }
        return merged;
      });
      setSearchShown(prev => prev + added);
      if (data.totalWines) setSearchTotal(data.totalWines);
    } catch (err) {
      if (err.name === 'AbortError') return;
      setSearchMoreError('Could not load more results — check your connection and try again.');
    } finally {
      if (requestId === searchRequestId.current) {
        setSearchLoadingMore(false);
      }
    }
  };

  // Phase 1 item 3: location is requested only when the user taps
  // "Near me" — never on load. Distances are computed on the device.
  const handleNearMe = async () => {
    setNearMeStatus('locating');
    try {
      const pos = await getCurrentPosition();
      setUserPos(pos);
      setNearMeStatus('idle');
      // If they are standing in (or right next to) one restaurant, ask —
      // never auto-select. ~0.075 mi ≈ 120 m.
      let best = null;
      let bestDistance = Infinity;
      restaurants.forEach((r) => {
        const coords = restaurantCoords(r);
        if (!coords) return;
        const d = haversineMiles(pos.latitude, pos.longitude, coords[0], coords[1]);
        if (d < bestDistance) { bestDistance = d; best = r; }
      });
      if (best && bestDistance <= 0.075 && best.restaurantId !== selectedRestaurant) {
        setAtPrompt({ restaurant: best, distance: bestDistance });
      } else {
        setAtPrompt(null);
      }
    } catch (err) {
      // Denied or unavailable: fall back to exactly today's behavior.
      setNearMeStatus('denied');
    }
  };

  const handleFindMatches = useCallback(async () => {
    if (!selectedRestaurant) {
      setError('Please select a restaurant');
      return;
    }

    setLoading(true);
    setError('');

    console.log('[PAIRING] Searching with preferences:', preferences);
    try {
      localStorage.setItem(`sipsync_budget_${user?.userId || 'guest'}`, JSON.stringify(preferences.priceRange));
    } catch { /* storage full or blocked: budget just isn't remembered */ }

    try {
      const response = await fetch(`${API_URL}/pairings/find`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurantId: selectedRestaurant,
          userPreferences: preferences,
        }),
      });

      const data = await response.json();
      if (openRestaurantRef.current !== selectedRestaurant) return;

      if (response.ok) {
        console.log('[PAIRING] Received', data.matches?.length, 'matches');
        if (data.matches?.length > 0) {
          console.log('[PAIRING] Top matches with EXACT scores:');
          data.matches.slice(0, 5).forEach((wine, i) => {
            const exactScore = wine.matchScore.toFixed(4);
            const roundedPercent = Math.round(wine.matchScore * 100);
            console.log(`  ${i + 1}. ${wine.producer} ${wine.varietal}`);
            console.log(`     Score: ${exactScore} → ${roundedPercent}% (body: ${wine.bodyWeight})`);
          });
        }
        const scored = (wines) => (hasTaste
          ? wines || []
          : (wines || []).map(({ matchScore, scoreBreakdown, ...wine }) => wine));
        setMatches(scored(data.matches));
        setMoreMatches(scored(data.moreMatches));
        setMoreShown(0);
        if (data.matches.length === 0) {
          const type = preferences.wineType;
          setError(type !== 'any' && data.typeOnList === false
            ? `This restaurant's list has no ${type} wine. Try another type.`
            : 'No wines match your current preferences. Try loosening your filters — expand your price range, remove a flavor note, or adjust a slider.');
        } else {
          trackEvent('pairing_result_viewed', { restaurantId: selectedRestaurant });
        }
      } else {
        setError("We couldn't find matches just now. Please try again.");
      }
    } catch (err) {
      if (openRestaurantRef.current === selectedRestaurant) setError(OFFLINE);
    } finally {
      setLoading(false);
    }
  }, [selectedRestaurant, preferences, hasTaste, trackEvent, user?.userId]);

  const savePairing = async (wine, restaurantIdOverride = null, restaurantNameOverride = null) => {
    const effectiveRestaurantId = restaurantIdOverride || selectedRestaurant;
    const effectiveRestaurantName = restaurantNameOverride || restaurants.find(r => r.restaurantId === selectedRestaurant)?.name || '';

    if (!user || !user.userId) {
      // Soft gate: a guest's save stays on this phone (no account needed
      // to try it) and moves into their account when they link a number.
      const alreadySaved = addGuestSave({
        restaurantId: effectiveRestaurantId,
        wineId: wine.wineId,
        ...(typeof wine.matchScore === 'number' ? { matchScore: wine.matchScore } : {}),
        wineName: getWineDisplayName(wine),
        restaurantName: effectiveRestaurantName,
        wineType: wine.type || '',
        acidity: wine.acidity || '',
        tannins: wine.tannins || '',
        bodyWeight: wine.bodyWeight || '',
        sweetnessLevel: wine.sweetnessLevel || '',
        price: wine.price || 0,
        region: wine.region || '',
      });
      if (!alreadySaved) trackEvent('guest_wine_saved', { restaurantId: effectiveRestaurantId });
      setSavedWineIds(prev => new Set([...prev, wine.wineId]));
      setConfirmationModal({ wineName: getWineDisplayName(wine), alreadySaved, guest: true, guestCount: getGuestSaves().length });
      return;
    }

    try {
      const response = await fetch(`${API_URL}/pairings/save-pairing`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}`,
        },
        body: JSON.stringify({
          userId: user.userId,
          restaurantId: effectiveRestaurantId,
          wineId: wine.wineId,
          // Batch 1 item 4: send a score only when the wine actually has
          // one (Find Matches results do; Search results don't). The
          // backend accepts an omitted matchScore, and Profile treats a
          // stored 0/missing score as "no score", never "0% match".
          ...(typeof wine.matchScore === 'number' ? { matchScore: wine.matchScore } : {}),
          wineName: getWineDisplayName(wine),
          restaurantName: effectiveRestaurantName,
          wineType: wine.type || '',
          acidity: wine.acidity || '',
          tannins: wine.tannins || '',
          bodyWeight: wine.bodyWeight || '',
          sweetnessLevel: wine.sweetnessLevel || '',
          price: wine.price || 0,
          region: wine.region || ''
        }),
      });

      if (response.ok) {
        const data = await response.json().catch(() => ({}));
        // Dedupe: the backend returns alreadySaved when this wine is
        // already in the user's saved pairings — no new save happened,
        // so don't count it as one and say so in the modal.
        if (!data.alreadySaved) {
          trackEvent('wine_saved', { wineId: wine.wineId, restaurantId: effectiveRestaurantId, wineName: getWineDisplayName(wine) });
          // Phase 1 item 4: after the FIRST saved wine on this device,
          // show the one-time Add to Home Screen tip — unless it was
          // already dismissed or the app is already running installed.
          const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
          if (isStandalone) {
            localStorage.setItem('sipsync_install_tip_dismissed', '1');
          } else if (!localStorage.getItem('sipsync_install_tip_dismissed') && !localStorage.getItem('sipsync_has_saved_wine')) {
            setShowInstallTip(true);
          }
          localStorage.setItem('sipsync_has_saved_wine', '1');
        }
        setSavedWineIds(prev => new Set([...prev, wine.wineId]));
        setConfirmationModal({ wineName: getWineDisplayName(wine), alreadySaved: !!data.alreadySaved });
        setTimeout(() => setConfirmationModal(null), 4000);
      } else {
        setError("Couldn't save that wine. Please try again.");
      }
    } catch (err) {
      setError("Couldn't save that wine. Check your connection and try again.");
    }
  };

  const submitFlag = async (wine, restaurantId, restaurantName) => {
    if (!flagType) return;
    try {
      const response = await fetch(`${API_URL}/wines/flag`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}`,
        },
        body: JSON.stringify({
          userId: user.userId,
          restaurantId,
          restaurantName: restaurantName || '',
          wineId: wine.wineId,
          wineName: getWineDisplayName(wine),
          flagType,
          note: flagNote,
        }),
      });

      if (response.ok || response.status === 409) {
        setFlaggedWineIds(prev => new Set([...prev, wine.wineId]));
        setFlaggingWineId(null);
        setFlagType('');
        setFlagNote('');
      } else {
        const data = await response.json();
        setError(data.error || "We couldn't send that report. Please try again.");
      }
    } catch (err) {
      setError(OFFLINE);
    }
  };

  // Phase 1 item 2: open the server card for a wine. backupPool is the
  // list of other matches the card may offer as "If it's out"; search
  // results have no match scores, so they pass none.
  const openServerCard = (wine, restaurantName, backupPool = null) => {
    setServerWine({
      wine: { ...wine, displayName: getWineDisplayName(wine) },
      restaurantName: restaurantName || '',
      backupPool,
    });
  };

  const renderFlagUI = (wine, restaurantId, restaurantName) => {
    const isOpen = flaggingWineId === wine.wineId;
    const alreadyFlagged = flaggedWineIds.has(wine.wineId);

    if (alreadyFlagged) {
      return <span className="flagged-label">✓ Reported</span>;
    }

    return (
      <>
        <button
          className="flag-btn"
          onClick={() => toggleFlag(wine)}
        >
          ⚑ Report issue
        </button>
        {isOpen && renderFlagForm(wine, restaurantId, restaurantName)}
      </>
    );
  };

  // The Report an issue form, shared by search cards and match cards.
  const renderFlagForm = (wine, restaurantId, restaurantName) => (
          <div className="flag-form">
            <p className="flag-form-title">What's the issue?</p>
            <div className="flag-form-options">
              {[
                { value: 'unavailable', label: 'Wine no longer available' },
                { value: 'wrong_price', label: 'Price is incorrect' },
                { value: 'wrong_details', label: 'Other details are wrong' },
              ].map(opt => (
                <label key={opt.value} className="flag-option">
                  <input
                    type="radio"
                    name={`flag-${wine.wineId}`}
                    value={opt.value}
                    checked={flagType === opt.value}
                    onChange={() => setFlagType(opt.value)}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
            <input
              type="text"
              className="flag-note-input"
              placeholder="Optional note..."
              value={flagNote}
              onChange={e => setFlagNote(e.target.value)}
            />
            <div className="flag-form-actions">
              <button
                className="flag-submit-btn"
                disabled={!flagType}
                onClick={() => submitFlag(wine, restaurantId, restaurantName)}
              >
                Submit
              </button>
              <button
                className="flag-cancel-btn"
                onClick={() => { setFlaggingWineId(null); setFlagType(''); setFlagNote(''); }}
              >
                Cancel
              </button>
            </div>
          </div>
  );

  const toggleFlag = (wine) => {
    // Reports are tied to an account so they can be followed up.
    if (!user || !user.userId) {
      if (onRequestSignIn) onRequestSignIn('report');
      return;
    }
    setFlaggingWineId(flaggingWineId === wine.wineId ? null : wine.wineId);
    setFlagType('');
    setFlagNote('');
  };

  const answerServed = (helpful) => {
    if (!servedWine) return;
    trackEvent('server_card_helpful', { helpful, wineName: servedWine.wineName });
    // Soft gate: "Yes, I got it" is the strongest moment to offer keeping
    // the wine — a guest's yes saves it on this phone and shows the
    // link-your-number option in the confirmation.
    if (helpful && (!user || !user.userId)) {
      const wine = [...matches, ...moreMatches].find(w => w.wineId === servedWine.wineId);
      if (wine) savePairing(wine);
    }
    setServedWine(null);
  };

  const wineTypes = ['red', 'white', 'rosé', 'orange', 'sparkling', 'dessert'];
  const flavorOptions = ['oak', 'cherry', 'citrus', 'berry', 'vanilla', 'spice', 'floral', 'chocolate', 'earthy', 'tropical', 'herbal', 'honey', 'pear', 'biscuit', 'butter'];

  // Memoized at component level so it only recomputes when search results change
  const searchOffers = useMemo(() => {
    const byWine = new Map();
    searchResults.forEach(r => r.wines.forEach(w => {
      if (!byWine.has(w.wineKey)) byWine.set(w.wineKey, []);
      byWine.get(w.wineKey).push({ ...w, restaurantId: r.restaurantId, restaurantName: r.restaurantName });
    }));
    return byWine;
  }, [searchResults]);

  const renderOffer = (offer, showYear) => (
    <div key={offer.wineId} className="price-item">
      <span>
        {offer.restaurantName}: {showYear && `${vintageLabel(offer)}, `}{offer.price > 0
          ? `$${offer.price}`
          : offer.glassPrice > 0
            ? `$${offer.glassPrice} / glass only`
            : 'price not listed'}
      </span>
    </div>
  );

  // Render search results grouped by restaurant
  const renderSearchResults = () => {
    if (searchKeyword.trim().length < 2 && !hasFilters(searchFilters)) {
      return <p className="empty-state">Type a wine, or choose a grape, region, year or producer to search every restaurant</p>;
    }

    if (searchResults.length === 0 && (searchLoading || searchPending)) {
      return <p className="empty-state">Searching across all restaurants…</p>;
    }

    if (searchError && !searchLoading) {
      return (
        <div className="search-error-state">
          <p className="empty-state">{searchError}</p>
          <button type="button" className="show-more-btn" onClick={() => performCrossRestaurantSearch(searchKeyword)}>Try again</button>
        </div>
      );
    }

    if (searchResults.length === 0 && !searchLoading) {
      return (
        <>
        <p className="empty-state">
          No wines found{searchKeyword.trim() ? ` matching "${searchKeyword}"` : ''}{hasFilters(searchFilters) ? ' with these filters. Try removing one.' : ''}
        </p>
        {didYouMean && (
          <div className="search-show-more">
            <button type="button" className="show-more-btn" onClick={() => { setSearchKeyword(didYouMean); performCrossRestaurantSearch(didYouMean); }}>
              Did you mean {didYouMean}?
            </button>
          </div>
        )}
        </>
      );
    }

    return (
      <div className={`restaurant-groups${searchLoading || searchPending ? ' results-loading' : ''}`}>
        <p className="prices-note">Prices may vary at the restaurant.</p>
        {searchResults.map(restaurant => (
          <div key={restaurant.restaurantId} className="restaurant-group">
            <div className="restaurant-header">
              <h4>{restaurant.restaurantName}</h4>
              <span className="restaurant-city">{restaurant.restaurantCity}</span>
              <span className="wine-count">{restaurant.wines.length} {restaurant.wines.length === 1 ? 'wine' : 'wines'}</span>
              {restaurant.lastUpdated && formatListDate(restaurant.lastUpdated) && (
                <span className="group-updated">
                  Menu synced {formatListDate(restaurant.lastUpdated)}
                  {isStaleList(restaurant.lastUpdated) && <span className="stale-note"> · Not synced recently</span>}
                </span>
              )}
            </div>
            <div className="wine-list">
              {groupVintages(restaurant.wines).map(({ first, vintages }) => {
                const wine = vintages.find(v => v.wineId === shownVintage[first.wineId]) || first;
                const compare = priceComparison(wine, searchOffers.get(wine.wineKey) || []);
                return (
                <div
                  key={first.wineId}
                  className={`wine-card search-result ${compare.restaurants > 1 ? 'has-duplicate' : ''}`}
                >
                  <div className="wine-header">
                    {(() => {
                      const parts = wineNameParts(wine);
                      return (
                        <div className="wine-header-name">
                          <h4>
                            {wine.year && `${wine.year} `}{parts.producer}
                            {parts.name && <span className="wine-header-wine"> {parts.name}</span>}
                            {wine.flagCount >= 3 && <span className="flag-indicator" title="Multiple users reported an issue with this wine"> ⚑</span>}
                          </h4>
                          {parts.grapes && <p className="wine-header-grapes">{parts.grapes}</p>}
                        </div>
                      );
                    })()}
                  </div>
                  {wine.region && (
                    <p className="wine-region">
                      <span className="region-icon">📍</span>
                      {wine.region}
                    </p>
                  )}
                  <p className="wine-type">{wine.type}</p>
                  {vintages.length > 1 && (
                    <div className="vintage-list" role="group" aria-label="Vintages">
                      {vintages.map(v => (
                        <button
                          key={v.wineId}
                          type="button"
                          className={`vintage-option${v.wineId === wine.wineId ? ' chosen' : ''}`}
                          aria-pressed={v.wineId === wine.wineId}
                          onClick={() => setShownVintage(prev => ({ ...prev, [first.wineId]: v.wineId }))}
                        >
                          <span>{vintageLabel(v)}</span>
                          <span className="vintage-price">
                            {[v.price > 0 && `$${v.price} ${bottleSize(v) ? `${bottleSize(v)} ` : ''}bottle`, v.glassPrice > 0 && `$${v.glassPrice} glass`].filter(Boolean).join(' · ') || 'Price not listed'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  {vintages.length > 1 ? null : wine.price > 0 ? (
                    <p className="wine-price">${wine.price} <span className="price-unit">/ {bottleSize(wine) ? `${bottleSize(wine)} bottle` : 'bottle'}</span></p>
                  ) : wine.glassPrice ? (
                    <p className="wine-price">${wine.glassPrice} <span className="price-unit">/ glass</span></p>
                  ) : null}
                  {vintages.length === 1 && wine.price > 0 && wine.glassPrice > 0 && (
                    <div className="btg-banner">🥂 By the glass: ${wine.glassPrice}</div>
                  )}

                  {compare.restaurants > 1 && (
                    <div className="price-comparison-badge">
                      <span className="badge-icon">🏷️</span>
                      <span className="badge-text">
                        {compare.thisYearRestaurants > 1
                          ? `${wine.year ? `${wine.year} available` : 'Available'} at ${compare.thisYearRestaurants} restaurants${wine.year ? '' : ' (vintage not listed)'}`
                          : 'Other vintages at other restaurants'}
                      </span>
                      {compare.thisYearRestaurants > 1 && (
                        <div className="price-list">
                          {compare.thisYear.map(offer => renderOffer(offer))}
                        </div>
                      )}
                      {compare.otherYears.length > 0 && (
                        <details className="other-vintages">
                          <summary>Show other vintages ({compare.otherYears.length})</summary>
                          <div className="price-list">
                            {compare.otherYears.map(offer => renderOffer(offer, true))}
                          </div>
                        </details>
                      )}
                    </div>
                  )}

                  {renderTasteScales(wine)}

                  {wine.flavorProfile && wine.flavorProfile.length > 0 && (
                    <div className="flavor-list">
                      {wine.flavorProfile.map((flavor) => (
                        <span key={flavor} className="flavor-badge">{flavor}</span>
                      ))}
                    </div>
                  )}
                  <button
                    className="save-pairing-btn"
                    onClick={() => savePairing(wine, restaurant.restaurantId, restaurant.restaurantName)}
                  >
                    ♥ Save this Wine
                  </button>
                  <button
                    className="server-card-btn-open"
                    onClick={() => openServerCard(wine, restaurant.restaurantName)}
                  >
                    🍷 Show the server
                  </button>
                  {renderFlagUI(wine, restaurant.restaurantId, restaurant.restaurantName)}
                </div>
                );
              })}
            </div>
          </div>
        ))}
        {searchShown < searchTotal && (
          <div className="search-show-more">
            <button
              className="show-more-btn"
              onClick={loadMoreSearchResults}
              disabled={searchLoadingMore}
            >
              {searchLoadingMore ? 'Loading…' : `Show more wines — ${searchShown} of ${searchTotal} shown`}
            </button>
            {searchMoreError && <p className="empty-state-hint">{searchMoreError}</p>}
          </div>
        )}
      </div>
    );
  };

  // Transform restaurants to options format for SearchableSelect.
  // Phase 1 item 3: once the user has shared their location (on-device
  // only), options sort closest-first and carry a distance label.
  const restaurantOptions = useMemo(() => {
    const withDistance = restaurants.map(r => {
      const coords = userPos ? restaurantCoords(r) : null;
      return {
        value: r.restaurantId,
        label: `${r.name} (${r.city})`,
        distance: coords ? haversineMiles(userPos.latitude, userPos.longitude, coords[0], coords[1]) : null,
      };
    });
    if (userPos) {
      withDistance.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
      withDistance.forEach(o => {
        if (o.distance !== null) o.label += ` · ${formatDistance(o.distance)}`;
      });
    }
    return withDistance;
  }, [restaurants, userPos]);

  const TOUR_STEPS = [
    {
      title: '1. Pick a restaurant',
      body: "Choose where you're eating. Every list in SipSync is the restaurant's real menu, prices included.",
    },
    {
      title: '2. Set your taste',
      body: 'Use the sliders — or take the quick taste quiz — and SipSync scores every wine against what you like.',
    },
    {
      title: '3. Find your wine',
      body: 'See how each wine compares to your taste, save the ones you want to remember, and order with confidence.',
    },
  ];
  const showTour = prefsLoaded && !showQuizBanner && !tourDismissed;
  const dismissTour = () => {
    localStorage.setItem('sipsync_tour_seen', '1');
    setTourDismissed(true);
  };

  // What the cards may call "your taste".
  const tasteForCards = hasTaste ? preferences : { btgOnly: preferences.btgOnly };

  // Phase 2 Table Mode takes over the screen while a table is open.
  if (tableState) {
    return (
      <div className="discovery-container">
        <TableMode
          user={user}
          restaurantId={selectedRestaurant}
          restaurantName={restaurants.find(r => r.restaurantId === selectedRestaurant)?.name || ''}
          myPreferences={preferences}
          hasTaste={hasTaste}
          myProfileLabel={activeProfileName || quizProfile || null}
          initial={tableState}
          onExit={() => setTableState(null)}
          onStartQuiz={() => { setTableState(null); if (onStartQuiz) onStartQuiz(); }}
        />
      </div>
    );
  }

  return (
    <div className="discovery-container">
      <h2>Find Your Perfect Wine</h2>
      <p className="discovery-intro">
        Real wine lists from {RESTAURANT_COUNT} Chicago restaurants, prices included.
      </p>

      {/* Phase 2 Table Mode: the way back to a table this device is
          already seated at. */}
      {tableBanner && !tableState && (
        <div className="table-rejoin-banner">
          <span>🍷 You're at a table{tableBanner.restaurantName ? <> at <strong>{tableBanner.restaurantName}</strong></> : ''}</span>
          <span>
            <button
              type="button"
              className="table-entry-btn"
              onClick={() => setTableState({ kind: 'session', creds: tableBanner.creds })}
            >
              Rejoin
            </button>{' '}
            <button type="button" className="table-join-link" onClick={() => setTableBanner(null)}>
              Not now
            </button>
          </span>
        </div>
      )}

      {/* Phase 1 item 1: one-time three-step tour */}
      {showTour && (
        <div className="tour-card">
          <button className="tour-close" onClick={dismissTour} aria-label="Dismiss tour">✕</button>
          <h3>{TOUR_STEPS[tourStep].title}</h3>
          <p>{TOUR_STEPS[tourStep].body}</p>
          <div className="tour-actions">
            <div className="tour-dots">
              {TOUR_STEPS.map((_, i) => (
                <span key={i} className={`tour-dot${i === tourStep ? ' active' : ''}`} />
              ))}
            </div>
            <div className="tour-buttons">
              {tourStep > 0 && (
                <button className="tour-btn secondary" onClick={() => setTourStep(tourStep - 1)}>Back</button>
              )}
              {tourStep < TOUR_STEPS.length - 1 ? (
                <button className="tour-btn primary" onClick={() => setTourStep(tourStep + 1)}>Next</button>
              ) : (
                <button className="tour-btn primary" onClick={dismissTour}>Start exploring</button>
              )}
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="error-message">
          {error}
          {error === OFFLINE && selectedRestaurant && searchMode === 'matching' && (
            <> <button type="button" className="error-retry" onClick={handleFindMatches}>Try again</button></>
          )}
        </div>
      )}

      {/* Wine Selection Confirmation Modal */}
      {confirmationModal && (
        <div className="modal-overlay" onClick={() => setConfirmationModal(null)}>
          <div className="confirmation-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content">
              <div className="modal-icon">🍷</div>
              <h3>
                {confirmationModal.guest
                  ? (confirmationModal.alreadySaved ? 'Already saved on this phone' : 'Saved on this phone')
                  : (confirmationModal.alreadySaved ? 'Already Saved' : 'Wine Saved!')}
              </h3>
              <p className="selected-wine">{confirmationModal.wineName}</p>
              {confirmationModal.guest ? (
                <>
                  <p className="modal-message">
                    {confirmationModal.guestCount > 1
                      ? `You have ${confirmationModal.guestCount} wines saved on this phone. Link your number so you don't lose them — they'll be there next time, on any phone.`
                      : "Link your number so you don't lose it — it'll be there next time, on any phone."}
                  </p>
                  <button
                    className="modal-close-btn"
                    onClick={() => { setConfirmationModal(null); if (onRequestSignIn) onRequestSignIn('save'); }}
                  >
                    Link my number
                  </button>
                  <button className="modal-secondary-btn" onClick={() => setConfirmationModal(null)}>
                    Not now
                  </button>
                </>
              ) : (
                <>
                  <p className="modal-message">
                    {confirmationModal.alreadySaved
                      ? "This wine is already in your saved wines. You'll find it in your Profile."
                      : "Once you've tried it, head to your Profile to give it a rating."}
                  </p>
                  <button className="modal-close-btn" onClick={() => setConfirmationModal(null)}>
                    Got it!
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Phase 1 item 4: one-time Add to Home Screen tip */}
      {showInstallTip && (
        <div className="install-tip">
          <div className="install-tip-text">
            <h3>🍷 Keep SipSync one tap away</h3>
            {/iPhone|iPad|iPod/i.test(navigator.userAgent) ? (
              <p>Tap the <strong>Share</strong> button at the bottom of Safari, then <strong>Add to Home Screen</strong> — SipSync gets its own icon, ready at the table.</p>
            ) : installPromptRef.current ? (
              <p>Add SipSync to your home screen so it's one tap away at the table.</p>
            ) : (
              <p>Open your browser menu (⋮) and choose <strong>Add to Home screen</strong> — SipSync gets its own icon, ready at the table.</p>
            )}
          </div>
          <div className="install-tip-actions">
            {installPromptRef.current && !/iPhone|iPad|iPod/i.test(navigator.userAgent) && (
              <button
                className="install-tip-add"
                onClick={async () => {
                  const promptEvent = installPromptRef.current;
                  if (!promptEvent) return;
                  promptEvent.prompt();
                  try { await promptEvent.userChoice; } catch (e) { /* dismissed */ }
                  installPromptRef.current = null;
                  dismissInstallTip();
                }}
              >
                Add to Home Screen
              </button>
            )}
            <button className="install-tip-close" onClick={dismissInstallTip} aria-label="Dismiss">
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Quiz prompt banner — only for users WITHOUT a saved profile.
          Users with a profile no longer get an apply banner; Step 2
          carries a small "Apply my profile" button that appears only
          while their settings differ from the profile. */}
      {showQuizBanner && !hasQuiz && (
        <div className="quiz-banner">
          <div className="banner-content">
            <div className="banner-text">
              <h3>🎯 Discover Your Wine Profile</h3>
              <p>Answer about 12 quick questions to get personalized wine recommendations based on your taste preferences.</p>
            </div>
            <div className="banner-actions">
              <button className="quiz-prompt-btn" onClick={onStartQuiz}>
                Take the Quiz
              </button>
              <button
                className="banner-close-btn"
                onClick={() => {
                  setShowQuizBanner(false);
                  localStorage.setItem(`sipsync_banner_dismissed_${user?.userId || 'guest'}`, '1');
                }}
                aria-label="Close banner"
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Search Mode Toggle */}
      <div className="search-mode-toggle">
        <button
          className={`mode-btn ${searchMode === 'matching' ? 'active' : ''}`}
          onClick={() => {
            setSearchMode('matching');
            setSearchKeyword('');
            setSearchFilters(EMPTY_FILTERS);
            clearSearchResults();
            setError('');
          }}
        >
          Find Matches
        </button>
        <button
          className={`mode-btn ${searchMode === 'search' ? 'active' : ''}`}
          onClick={() => {
            setSearchMode('search');
            setError('');
          }}
        >
          Search Wines
        </button>
      </div>

      {/* Conditional rendering based on search mode */}
      {searchMode === 'matching' ? (
        <>
          {/* Preferences Section at Top */}
          <div className="preferences-section">
        <div className="step-badge-divider"><span>STEP 1</span></div>
        <div className="pref-row">
          <div className="pref-item">
            <label>Select Restaurant</label>
            {restaurantNotFound && (
              <div className="restaurant-not-found" role="alert">
                <strong>We couldn't find that restaurant.</strong>{' '}
                It may have been removed, or the link may be incomplete.{' '}
                <button type="button" className="retry-link" onClick={() => setPickerOpenSignal(n => n + 1)}>
                  See all restaurants
                </button>
              </div>
            )}
            {restaurantError ? (
              <div className="restaurant-load-error">
                Couldn't load restaurants.{' '}
                <button className="retry-link" onClick={fetchRestaurants}>Tap to retry</button>
              </div>
            ) : (
              <SearchableSelect
                options={restaurantOptions}
                value={selectedRestaurant || ''}
                onChange={setSelectedRestaurant}
                placeholder="Choose a restaurant..."
                loadingText="Loading restaurants…"
                openSignal={pickerOpenSignal}
              />
            )}
            {openRestaurantName && (
              <div className="share-restaurant-row">
                <button type="button" className="share-restaurant-btn" onClick={handleShareRestaurant}>
                  Share {openRestaurantName}
                </button>
                <span className="near-me-note" role="status">{shareNote}</span>
              </div>
            )}
          </div>
        </div>

        {/* Phase 1 item 3: Near me — location requested only on tap */}
        <div className="near-me-row">
          <button
            type="button"
            className="near-me-btn"
            onClick={handleNearMe}
            disabled={nearMeStatus === 'locating'}
          >
            📍 {nearMeStatus === 'locating' ? 'Finding you…' : userPos ? 'Update my location' : 'Near me'}
          </button>
          {userPos && (
            <>
              <span className="near-me-note">Sorted by distance — closest first</span>
              <button
                type="button"
                className="near-me-clear"
                onClick={() => { setUserPos(null); setAtPrompt(null); }}
              >
                Clear
              </button>
            </>
          )}
          {nearMeStatus === 'denied' && (
            <span className="near-me-note">Location unavailable — showing restaurants A–Z</span>
          )}
        </div>
        {atPrompt && (
          <div className="at-prompt">
            <span>Looks like you're at <strong>{atPrompt.restaurant.name}</strong>?</span>
            <button
              type="button"
              className="at-prompt-yes"
              onClick={() => {
                setSelectedRestaurant(atPrompt.restaurant.restaurantId);
                setAtPrompt(null);
              }}
            >
              Yes, use this restaurant
            </button>
            <button type="button" className="at-prompt-no" onClick={() => setAtPrompt(null)}>
              Not now
            </button>
          </div>
        )}

        {/* Wine List Last Updated Timestamp */}
        {selectedRestaurant && lastUpdated && (
          <div className="wine-list-updated">
            <span className="updated-icon">📅</span>
            <span>Menu last synced: {formatDate(lastUpdated)}</span>
          </div>
        )}

        {selectedRestaurant && loadingTimestamp && (
          <div className="wine-list-updated loading">
            <span>Loading update date...</span>
          </div>
        )}

        {/* Phase 2 Table Mode: one bottle for the whole table.
            Joining needs no restaurant picked: the code finds the table. */}
        <div className="table-entry-row">
          {selectedRestaurant && (
          <button
            type="button"
            className="table-entry-btn"
            onClick={() => {
              // Hosting lives under an account; joining stays free.
              if (!user || !user.userId) {
                if (onRequestSignIn) onRequestSignIn('table');
                return;
              }
              setTableState({ kind: 'create' });
            }}
          >
            🍷 Ordering for the table?
          </button>
          )}
          <button
            type="button"
            className="table-join-link"
            onClick={() => setTableState({ kind: 'join', code: '' })}
          >
            Join with a code
          </button>
        </div>

        <div className={`step-badge-divider${!selectedRestaurant ? ' step-badge-dimmed' : ''}`}><span>STEP 2</span></div>
        <div className={!selectedRestaurant ? 'step-locked' : ''}>
        <div className="pref-row">
          <div className="pref-item">
            <label>Quick-fill from profile</label>
            <select
              className={`profile-dropdown${!activeProfileName ? ' placeholder' : ''}`}
              value={(() => {
                if (!activeProfileName) return '';
                const match = profileOptions.find(p => p.label === activeProfileName);
                if (match) return match.id;
                const custom = customProfiles.find(p => p.name === activeProfileName);
                return custom ? `custom-${custom.id}` : '';
              })()}
              onChange={(e) => e.target.value && applyProfileById(e.target.value)}
            >
              <option value="">Choose a profile to auto-fill...</option>
              {profileOptions.map(p => (
                <option key={p.id} value={p.id}>
                  {p.label}{quizProfile && p.label === quizProfile ? ' (Your Profile)' : ''}
                </option>
              ))}
              {customProfiles.length > 0 && (
                <optgroup label="My Profiles">
                  {customProfiles.map(p => (
                    <option key={p.id} value={`custom-${p.id}`}>{p.name}{quizProfile && p.name === quizProfile ? ' (Your Profile)' : ''}</option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>

        {showApplyProfileButton && (
          <div className="apply-profile-row">
            <button type="button" className="apply-profile-btn-small" onClick={applyQuizProfile}>
              Apply my profile
            </button>
          </div>
        )}

        <div className="pref-or-divider">
          <span>OR</span>
        </div>
        <p className="pref-or-hint">Adjust as many or as few fields as you'd like — there's no wrong answer.</p>

        <div className="pref-row">
          <div className="pref-item">
            <label>Wine Type</label>
            <div className="wine-type-buttons">
              {wineTypes.map((type) => (
                <button
                  key={type}
                  className={`type-btn ${preferences.wineType === type ? 'selected' : ''}`}
                  onClick={() => handleWineTypeToggle(type)}
                >
                  {type.charAt(0).toUpperCase() + type.slice(1)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pref-row sliders-row">
          <div className="pref-item slider-item">
            <div className="slider-heading">
              <label htmlFor="slider-acidity">Acidity</label>
              <button type="button" className="info-icon" onClick={() => toggleInfoModal('acidity')} aria-label="Learn about acidity" title="Learn about acidity">
                ℹ️
              </button>
            </div>
            <div className="slider-container">
              <span className="slider-label">Soft</span>
              <input
                type="range"
                min="1"
                max="3"
                id="slider-acidity"
                aria-valuetext={{ low: 'Soft', medium: 'Balanced', high: 'Zesty' }[preferences.acidity]}
                value={reverseSlider[preferences.acidity]}
                onChange={(e) => handleSliderChange('acidity', e.target.value)}
                className="slider"
              />
              <span className="slider-label">Zesty</span>
            </div>
            <p className="slider-value">{{ low: 'Soft', medium: 'Balanced', high: 'Zesty' }[preferences.acidity] || preferences.acidity}</p>
          </div>

          <div className="pref-item slider-item">
            <div className="slider-heading">
              <label htmlFor="slider-tannins">Tannins</label>
              <button type="button" className="info-icon" onClick={() => toggleInfoModal('tannins')} aria-label="Learn about tannins" title="Learn about tannins">
                ℹ️
              </button>
            </div>
            <div className="slider-container">
              <span className="slider-label">Smooth</span>
              <input
                type="range"
                min="1"
                max="3"
                id="slider-tannins"
                aria-valuetext={{ low: 'Smooth', medium: 'Balanced', high: 'Grippy' }[preferences.tannins]}
                value={reverseSlider[preferences.tannins]}
                onChange={(e) => handleSliderChange('tannins', e.target.value)}
                className="slider"
              />
              <span className="slider-label">Grippy</span>
            </div>
            <p className="slider-value">{{ low: 'Smooth', medium: 'Balanced', high: 'Grippy' }[preferences.tannins] || preferences.tannins}</p>
          </div>

          <div className="pref-item slider-item">
            <div className="slider-heading">
              <label htmlFor="slider-body">Body Weight</label>
              <button type="button" className="info-icon" onClick={() => toggleInfoModal('body')} aria-label="Learn about body weight" title="Learn about body weight">
                ℹ️
              </button>
            </div>
            <div className="slider-container">
              <span className="slider-label">Light</span>
              <input
                type="range"
                min="1"
                max="3"
                id="slider-body"
                aria-valuetext={{ light: 'Light', medium: 'Medium-bodied', full: 'Full' }[preferences.bodyWeight]}
                value={reverseBodyWeight[preferences.bodyWeight] || 2}
                onChange={(e) => handleSliderChange('bodyWeight', e.target.value)}
                className="slider"
              />
              <span className="slider-label">Full</span>
            </div>
            <p className="slider-value">{{ light: 'Light', medium: 'Medium-bodied', full: 'Full' }[preferences.bodyWeight] || preferences.bodyWeight}</p>
          </div>

          <div className="pref-item slider-item">
            <div className="slider-heading">
              <label htmlFor="slider-sweetness">Sweetness</label>
              <button type="button" className="info-icon" onClick={() => toggleInfoModal('sweetness')} aria-label="Learn about sweetness" title="Learn about sweetness">
                ℹ️
              </button>
            </div>
            <div className="slider-container">
              <span className="slider-label">Dry</span>
              <input
                type="range"
                min="1"
                max="3"
                id="slider-sweetness"
                aria-valuetext={{ dry: 'Dry', medium: 'A touch sweet', sweet: 'Sweet' }[preferences.sweetness]}
                value={reverseSweetness[preferences.sweetness]}
                onChange={(e) => handleSweetnessChange(e.target.value)}
                className="slider"
              />
              <span className="slider-label">Sweet</span>
            </div>
            <p className="slider-value">{{ dry: 'Dry', medium: 'A touch sweet', sweet: 'Sweet' }[preferences.sweetness] || preferences.sweetness}</p>
          </div>
        </div>

        <div className="pref-row">
          <div className="pref-item">
            <label>Flavor Notes</label>
            <div className="flavor-tags">
              {flavorOptions.map((flavor) => (
                <button
                  key={flavor}
                  className={`flavor-tag ${preferences.flavorNotes.includes(flavor) ? 'selected' : ''}`}
                  onClick={() => handleFlavorToggle(flavor)}
                >
                  {flavor}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pref-row">
          <div className="pref-item">
            <label>{preferences.btgOnly ? 'Glass Price Range' : 'Price Range'}</label>
            <div className="price-inputs">
              <input
                type="number"
                placeholder="Min"
                value={preferences.priceRange.min}
                onChange={(e) => {
                  setActiveProfileName(null);
                  setPreferences((prev) => ({
                    ...prev,
                    priceRange: {
                      ...prev.priceRange,
                      min: parseInt(e.target.value),
                    },
                  }));
                }}
              />
              <span>-</span>
              <input
                type="number"
                placeholder="Max"
                value={preferences.priceRange.max}
                onChange={(e) => {
                  setActiveProfileName(null);
                  setPreferences((prev) => ({
                    ...prev,
                    priceRange: {
                      ...prev.priceRange,
                      max: parseInt(e.target.value),
                    },
                  }));
                }}
              />
            </div>
          </div>
        </div>

        <div className="pref-row">
          <div className="pref-item btg-toggle-item">
            <button
              className={`btg-toggle-btn ${preferences.btgOnly ? 'active' : ''}`}
              onClick={() => {
                setActiveProfileName(null);
                setPreferences(prev => ({ ...prev, btgOnly: !prev.btgOnly }));
              }}
            >
              <span className="btg-toggle-icon">🥂</span>
              By the glass only
              <span className="btg-toggle-status">{preferences.btgOnly ? 'ON' : 'OFF'}</span>
            </button>
            {preferences.btgOnly && (
              <p className="btg-toggle-note">Showing only wines available by the glass. Price range applies to glass prices.</p>
            )}
          </div>
        </div>

        <div className="pref-row">
          <button className="reset-btn" onClick={handleReset}>
            Reset All
          </button>

          <button
            className="save-btn"
            onClick={() => {
              if (!user || !user.userId) {
                if (onRequestSignIn) onRequestSignIn('preferences');
                return;
              }
              setShowSaveModal(true);
            }}
          >
            Save as Custom Profile
          </button>

          {showSaveModal && (
            <div className="save-profile-modal">
              <input
                className="profile-name-input"
                placeholder="Name your profile (e.g. My Weekend Wines)"
                value={newProfileName}
                onChange={e => setNewProfileName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && saveCustomProfile()}
                autoFocus
              />
              {customProfiles.length >= 3 && (
                <div className="replace-profile-selector">
                  <p className="replace-profile-hint">You've reached the 3-profile limit. Select a profile to replace it.</p>
                  <select value={replaceTargetId} onChange={e => setReplaceTargetId(e.target.value)}>
                    <option value="">— Choose profile to replace —</option>
                    {customProfiles.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="save-modal-actions">
                <button
                  className="save-btn"
                  onClick={saveCustomProfile}
                  disabled={!newProfileName.trim() || (customProfiles.length >= 3 && !replaceTargetId)}
                >
                  Save
                </button>
                <button
                  className="cancel-btn"
                  onClick={() => { setShowSaveModal(false); setNewProfileName(''); setReplaceTargetId(''); }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {saveStatus === 'saved' && <p className="save-indicator">Preferences saved!</p>}
        </div>{/* end step-locked */}
      </div>
</>
      ) : (
        /* Search Mode UI */
        <div className="search-section">
          <div className="search-input-container">
            <input
              type="text"
              className="wine-search-input"
              placeholder="Search all restaurants..."
              value={searchKeyword}
              onChange={(e) => handleSearchKeywordChange(e.target.value)}
              autoFocus
            />
            {searchKeyword && (
              <button
                className="clear-search-btn"
                onClick={() => handleSearchKeywordChange('')}
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>
          <WineSearchFilters
            filters={searchFilters}
            onChange={handleSearchFiltersChange}
            context={`&keyword=${encodeURIComponent(searchKeyword.trim())}${buildSearchSuffix(searchBtgOnly, searchMaxGlass, 'relevance', EMPTY_FILTERS)}`}
          />
          <div className="search-controls">
            <button
              type="button"
              className={`btg-chip${searchBtgOnly ? ' active' : ''}`}
              onClick={() => handleSearchControlsChange(!searchBtgOnly, searchMaxGlass, searchSort)}
              aria-pressed={searchBtgOnly}
            >
              🥂 By the glass
            </button>
            {searchBtgOnly && (
              <select
                className="search-select"
                value={searchMaxGlass}
                onChange={(e) => handleSearchControlsChange(searchBtgOnly, e.target.value, searchSort)}
                aria-label="Maximum glass price"
              >
                <option value="">Any glass price</option>
                <option value="15">Up to $15</option>
                <option value="20">Up to $20</option>
                <option value="25">Up to $25</option>
                <option value="30">Up to $30</option>
              </select>
            )}
            <select
              className="search-select"
              value={searchSort}
              onChange={(e) => handleSearchControlsChange(searchBtgOnly, searchMaxGlass, e.target.value)}
              aria-label="Sort results"
            >
              <option value="relevance">Best match</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
            </select>
          </div>
          {searchLoading && <p className="loading-indicator">Searching across all restaurants...</p>}
        </div>
      )}

      {/* Results Section Below */}
      {searchMode === 'matching' && (
        <div className={`step-badge-divider${!selectedRestaurant ? ' step-badge-dimmed' : ''}`}><span>STEP 3</span></div>
      )}
      <div className={`results-panel${searchMode === 'matching' && !selectedRestaurant ? ' step-locked' : ''}`}>
        {searchMode === 'matching' ? (
          <>
            <h3>{hasTaste ? 'Matching Wines' : 'Wines on This List'}</h3>
            {hasTaste && matches.length > 0 && (
              <p className="taste-estimate-note">AI estimates how each wine tastes, so scores are a guide.</p>
            )}
            {!hasTaste && matches.length > 0 && (
              <div className="taste-hint">
                <p>These aren't matched to you yet. Move a slider, pick a flavor, or {hasQuiz ? 'use your quiz result' : 'take the quiz'} to see how well each wine fits your taste.</p>
                <button type="button" onClick={hasQuiz ? applyQuizProfile : onStartQuiz}>
                  {hasQuiz ? 'Use my quiz result' : 'Take the quiz'}
                </button>
              </div>
            )}
            {loading && <p className="loading-indicator">Searching...</p>}
            {matches.length > 0 ? (
          <>
          <div className={`wine-list${loading ? ' results-loading' : ''}`}>
            {[...matches, ...moreMatches.slice(0, moreShown)].map((wine) => {
              const restaurantName = restaurants.find(r => r.restaurantId === selectedRestaurant)?.name || '';
              return (
                <WineMatchCard
                  key={wine.wineId}
                  wine={wine}
                  preferences={tasteForCards}
                  saved={savedWineIds.has(wine.wineId)}
                  onSave={() => savePairing(wine)}
                  onShowServer={() => openServerCard(wine, restaurantName, [...matches, ...moreMatches])}
                  onBinnysClick={() => trackEvent('binnys_click', { restaurantId: selectedRestaurant, wineName: getWineDisplayName(wine) })}
                  flagged={flaggedWineIds.has(wine.wineId)}
                  flagOpen={flaggingWineId === wine.wineId}
                  onToggleFlag={() => toggleFlag(wine)}
                  flagForm={renderFlagForm(wine, selectedRestaurant, restaurantName)}
                  followUp={servedWine && servedWine.wineId === wine.wineId ? (
                    <div className="match-card-followup">
                      <span>Did you get it?</span>
                      <button type="button" onClick={() => answerServed(true)}>Yes</button>
                      <button type="button" onClick={() => answerServed(false)}>Changed my mind</button>
                    </div>
                  ) : null}
                />
              );
            })}
          </div>
          {moreShown < moreMatches.length && (
            <div className="search-show-more">
              <button type="button" className="show-more-btn" onClick={() => setMoreShown(n => n + 8)}>
                Show more {hasTaste ? 'matches' : 'wines'}
              </button>
            </div>
          )}
          </>
        ) : (
          <p className="empty-state">
            {selectedRestaurant ? 'Adjust your preferences to find wines' : 'Select a restaurant to get started'}
          </p>
        )}
          </>
        ) : (
          <>
            <h3>Search Results</h3>
            {renderSearchResults()}
          </>
        )}
      </div>

      {/* Phase 1 item 2: Show the server card */}
      {serverWine && (
        <ServerCard
          wine={serverWine.wine}
          restaurantName={serverWine.restaurantName}
          preferences={tasteForCards}
          backupPool={serverWine.backupPool}
          userId={user?.userId}
          onClose={() => {
            if (serverWine.backupPool) {
              setServedWine({ wineId: serverWine.wine.wineId, wineName: serverWine.wine.displayName || '' });
            }
            setServerWine(null);
          }}
        />
      )}

      {/* Info Modals */}
      {activeInfoModal === 'acidity' && (
        <div className="modal-overlay" onClick={() => setActiveInfoModal(null)}>
          <div className="modal-dialog info-modal" onClick={(e) => e.stopPropagation()}>
            <button
              className="info-modal-close-btn"
              onClick={() => setActiveInfoModal(null)}
              aria-label="Close modal"
            >
              ✕
            </button>
            <h2>Understanding Acidity</h2>
            <div className="characteristic-explanation">
              <div className="char-left">
                <h3>Soft</h3>
                <p>Low acidity wines feel round and smooth on your tongue, like drinking a ripe peach or honey. Think: full-bodied reds from warm climates. Won't make your mouth pucker.</p>
              </div>
              <div className="char-arrow">→</div>
              <div className="char-right">
                <h3>Zesty</h3>
                <p>High acidity wines make your mouth water—they taste bright and zippy like a fresh lemon or lime. Think: Sauvignon Blancs, Rieslings. They feel refreshing and crisp on your palate.</p>
              </div>
            </div>
            <button
              className="modal-btn primary"
              onClick={() => setActiveInfoModal(null)}
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {activeInfoModal === 'tannins' && (
        <div className="modal-overlay" onClick={() => setActiveInfoModal(null)}>
          <div className="modal-dialog info-modal" onClick={(e) => e.stopPropagation()}>
            <button
              className="info-modal-close-btn"
              onClick={() => setActiveInfoModal(null)}
              aria-label="Close modal"
            >
              ✕
            </button>
            <h2>Understanding Tannins</h2>
            <div className="characteristic-explanation">
              <div className="char-left">
                <h3>Smooth</h3>
                <p>Low tannin wines feel soft and silky in your mouth—like drinking a pinot noir or a white wine. No drying sensation. Your mouth doesn't feel dry or cottony after sipping.</p>
              </div>
              <div className="char-arrow">→</div>
              <div className="char-right">
                <h3>Grippy</h3>
                <p>High tannin wines make your mouth feel dry and slightly puckered—like biting into grape skin. Think: Cabernet, Malbec. They're bold and gripping. Good with steak and meat.</p>
              </div>
            </div>
            <button
              className="modal-btn primary"
              onClick={() => setActiveInfoModal(null)}
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {activeInfoModal === 'body' && (
        <div className="modal-overlay" onClick={() => setActiveInfoModal(null)}>
          <div className="modal-dialog info-modal" onClick={(e) => e.stopPropagation()}>
            <button
              className="info-modal-close-btn"
              onClick={() => setActiveInfoModal(null)}
              aria-label="Close modal"
            >
              ✕
            </button>
            <h2>Understanding Body Weight</h2>
            <div className="characteristic-explanation">
              <div className="char-left">
                <h3>Light</h3>
                <p>Light body wines feel thin and delicate on your tongue—like skim milk or sparkling water. Think: Pinot Grigio, Prosecco. Refreshing and easy to drink.</p>
              </div>
              <div className="char-arrow">→</div>
              <div className="char-right">
                <h3>Full</h3>
                <p>Full body wines feel rich and heavy on your tongue—like whole milk or cream. Think: Cabernet, Chardonnay. They coat your mouth with flavor and feel luxurious.</p>
              </div>
            </div>
            <button
              className="modal-btn primary"
              onClick={() => setActiveInfoModal(null)}
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {activeInfoModal === 'sweetness' && (
        <div className="modal-overlay" onClick={() => setActiveInfoModal(null)}>
          <div className="modal-dialog info-modal" onClick={(e) => e.stopPropagation()}>
            <button
              className="info-modal-close-btn"
              onClick={() => setActiveInfoModal(null)}
              aria-label="Close modal"
            >
              ✕
            </button>
            <h2>Understanding Sweetness</h2>
            <div className="characteristic-explanation">
              <div className="char-left">
                <h3>Dry</h3>
                <p>Dry wines have little to no residual sugar—they taste savory or mineral, not sweet. Think: most reds, Sauvignon Blanc. If you don't like sugary drinks, you'll prefer this.</p>
              </div>
              <div className="char-arrow">→</div>
              <div className="char-right">
                <h3>Sweet</h3>
                <p>Sweet wines taste like dessert—they leave sugar on your palate. Think: Moscato, Riesling, Port. Great with dessert or on their own if you like sweetness.</p>
              </div>
            </div>
            <button
              className="modal-btn primary"
              onClick={() => setActiveInfoModal(null)}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default PairingDiscovery;
