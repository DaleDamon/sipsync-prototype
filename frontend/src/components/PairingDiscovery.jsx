import WineSearchFilters, { EMPTY_FILTERS, hasFilters, filterParams } from './WineSearchFilters';
import { bottleSize } from '../utils/wineIdentity';
import { groupVintages, priceComparison, vintageLabel } from '../utils/vintages';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import '../styles/PairingDiscovery.css';
import { API_URL } from '../config';
import SearchableSelect from './SearchableSelect';
import { getGuestSaves, getGuestQuiz } from '../utils/guestStore';
import ServerCard from './ServerCard';
import TableMode from './TableMode';
import WineMatchCard from './WineMatchCard';
import { tasteWord } from '../utils/wineDisplay';
import { hoodOf, hoodLabel } from '../utils/neighborhoods';
import { OFFLINE } from '../utils/messages';
import { RESTAURANT_COUNT } from '../utils/restaurantCount';
import { restaurantLink, shareContent, wasShared } from '../utils/share';
import { useEventTracker } from '../hooks/useEventTracker';
import { formatListDate, isStaleList } from '../utils/freshness';
import { QUIZ_PROFILES, getProfileById, getProfileByName, currentProfileName, currentPreferences, withoutOldCap } from '../utils/quizProfiles';
import { handleSessionExpired } from '../utils/sessionExpiry';
import { getCurrentPosition, haversineMiles, formatDistance, restaurantCoords } from '../utils/geo';

// onRequestSignIn(context): soft gate — a guest reached for something that
// needs an account (keeping a wine, hosting a table…); App shows the
// in-context sign-in screen.
// kept / current: refs App uses to hand a guest's settings and search back
// after the sign-in screen.
// onRestaurantChange(id | null): App keeps the address on the open restaurant.
// An emptied price box means no limit.
const priceTyped = (text) => { const n = parseInt(text, 10); return n >= 0 ? n : null; };

function PairingDiscovery({ user, preSelectedRestaurant, onRestaurantChange, onStartQuiz, onRequestSignIn, tableJoinCode, onTableJoinHandled, initialProfileId, onInitialProfileHandled, kept, current, accountSavedIds, onWineSaved, justSaved, onJustSavedShown }) {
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
    priceRange: { min: 0, max: null },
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
  const [tableBanner, setTableBanner] = useState(null); // { creds, restaurantId, restaurantName }: the open table they're at
  const [bannerHidden, setBannerHidden] = useState(false); // "Not now"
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
  // How long the list is: { matchCount, listCount, outsideBudget }. Wines under
  // 60% follow the matches, and show once the visitor asks for them.
  const [counts, setCounts] = useState({});
  const [restOpen, setRestOpen] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const findRequestId = useRef(0);
  // Wines saved this session, so the heart stays filled.
  const [savedWineIds, setSavedWineIds] = useState(new Set());
  // After the Server Card closes, its result card asks "Did you get it?"
  const [servedWine, setServedWine] = useState(null); // { wineId, wineName }
  // One-time guidance for first-time users: one line at a time, see guideStep.
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [guideOver, setGuideOver] = useState(() => !!localStorage.getItem('sipsync_tour_seen'));
  const resultsRef = useRef(null);
  const [emptyNote, setEmptyNote] = useState(null); // why there are no results: { title, hint }
  const [saveNote, setSaveNote] = useState(''); // the short note after a save
  const [failNote, setFailNote] = useState(''); // the same bar, when a save or report didn't go through
  const [ratingsUsed, setRatingsUsed] = useState(0); // how many of their ratings shaped these matches
  const [loadingTimestamp, setLoadingTimestamp] = useState(false);

  const debounceTimer = useRef(null);
  const lastFilterFiredRef = useRef(null);
  const searchDebounceTimer = useRef(null);
  const isSaved = (wineId) => savedWineIds.has(wineId) || !!accountSavedIds?.has(wineId);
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
    if (canSearch(was.searchKeyword, was.searchFilters, was.searchBtgOnly)) {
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

  // The seat kept on this device. Returns false when there is none to use.
  // The stored seat belongs to the account that earned it: on a shared phone
  // someone else can be signed in now, and theirs is left for its owner.
  const checkStoredSeat = () => {
    let stored = null;
    try { stored = JSON.parse(localStorage.getItem('sipsync_table') || 'null'); } catch (e) { /* ignore */ }
    if (!stored?.code || !stored.participantId || !stored.secret
        || (stored.userId || null) !== (user?.userId || null)) return false;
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
          setTableBanner({ creds: stored, restaurantId: data.restaurantId, restaurantName: data.restaurantName || '' });
        } else {
          localStorage.removeItem('sipsync_table');
          setTableBanner(null);
        }
      })
      .catch(() => { /* leave the stored table alone on a network error */ });
    return true;
  };

  // Stepping out of the table screen: the way back in shows right away.
  const leaveTableScreen = () => {
    setTableState(null);
    setBannerHidden(false);
    if (!checkStoredSeat()) setTableBanner(null);
  };

  // Phase 2 Table Mode: if this account is seated at a table that is
  // still open, offer the way back in. The stored credentials on this
  // device are the fast path; the server is the source of truth — a
  // sign-out/sign-in cycle drops the stored seat, and /tables/mine
  // plus /resume recover the account's real seat with fresh
  // credentials for the same participant.
  useEffect(() => {
    if (tableBannerCheckedRef.current) return;
    tableBannerCheckedRef.current = true;
    if (checkStoredSeat()) return;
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
            setTableBanner({ creds, restaurantId: mine.table.restaurantId, restaurantName: mine.table.restaurantName || '' });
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
        const quizPrefs = { ...defaultPreferences, ...currentPreferences(guestQuiz.result.profile, guestQuiz.result.preferences) };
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
        const savedPrefs = currentPreferences(data.quizProfile, data.savedPreferences[0]);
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
      if (!b || typeof b !== 'object') return null;
      const range = { min: b.min ?? 0, max: b.max ?? null };
      return b.own ? range : withoutOldCap(range); // saved before the $1,000 start was dropped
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
      showSaveNote(`Saved as ${newProfile.name}`, '✓');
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

    if (!canSearch(keyword, searchFilters, searchBtgOnly)) {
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

  // A search needs two letters, a filter, or By the glass.
  const canSearch = (keyword, filters, btg) => keyword.trim().length >= 2 || hasFilters(filters) || btg;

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
    if (canSearch(searchKeyword, searchFilters, btg)) {
      performCrossRestaurantSearch(searchKeyword, buildSearchSuffix(btg, maxGlass, sort));
    } else {
      clearSearchResults();
    }
  };

  const handleSearchFiltersChange = (filters) => {
    setSearchFilters(filters);
    if (!canSearch(searchKeyword, filters, searchBtgOnly)) {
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

  // Without a taste the wines carry no score.
  const scored = useCallback((wines) => (hasTaste
    ? wines || []
    : (wines || []).map(({ matchScore, scoreBreakdown, ratingNote, ...wine }) => wine)), [hasTaste]);

  const handleFindMatches = useCallback(async () => {
    if (!selectedRestaurant) {
      setError('Please select a restaurant');
      return;
    }

    setLoading(true);
    setError('');
    setEmptyNote(null);
    setMoreError('');
    setLoadingMore(false);
    findRequestId.current += 1; // a "Show more" still on its way is out of date

    console.log('[PAIRING] Searching with preferences:', preferences);
    try {
      localStorage.setItem(`sipsync_budget_${user?.userId || 'guest'}`, JSON.stringify({ ...preferences.priceRange, own: true }));
    } catch { /* storage full or blocked: budget just isn't remembered */ }

    try {
      const response = await fetch(`${API_URL}/pairings/find`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // Signed in, their ratings shape the order; matching works without.
          ...(user?.userId ? { 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` } : {}),
        },
        body: JSON.stringify({
          restaurantId: selectedRestaurant,
          userPreferences: preferences,
          browse: !hasTaste,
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
        setMatches(scored(data.matches));
        setMoreMatches(scored(data.moreMatches));
        setMoreShown(0);
        setRestOpen(false);
        const { matchCount, listCount, outsideBudget } = data;
        setCounts({ matchCount, listCount, outsideBudget });
        setRatingsUsed(hasTaste ? data.ratingsUsed || 0 : 0);
        if (data.matches.length === 0) {
          const type = preferences.wineType;
          setEmptyNote(type !== 'any' && data.typeOnList === false
            ? { title: `No ${type} wines on this list`, hint: 'Pick another wine type to see what they pour.' }
            : { title: 'No wines on this list fit these choices', hint: 'Try a wider price range, fewer flavors, or a different slider setting.' });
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
  }, [selectedRestaurant, preferences, hasTaste, scored, trackEvent, user?.userId]);

  // The list as far as it is loaded, and as much of it as is on screen.
  const loadedWines = useMemo(() => [...matches, ...moreMatches], [matches, moreMatches]);
  const matchCount = counts.matchCount ?? loadedWines.length;
  const listCount = Math.max(counts.listCount ?? 0, matchCount);
  const reach = restOpen ? listCount : matchCount;
  const shownWines = loadedWines.slice(0, Math.min(matches.length + moreShown, reach));
  const restCount = listCount - matchCount;

  // "Show more" puts the next stretch on screen, fetching it when needed.
  const MORE_STEP = 24;
  const showMore = async (toRest = false) => {
    const want = shownWines.length - matches.length + MORE_STEP;
    const goal = Math.min(matches.length + want, toRest ? listCount : reach);
    setMoreError('');
    if (loadedWines.length < goal) {
      const requestId = findRequestId.current;
      setLoadingMore(true);
      try {
        const response = await fetch(`${API_URL}/pairings/find`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(user?.userId ? { 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` } : {}),
          },
          body: JSON.stringify({
            restaurantId: selectedRestaurant, userPreferences: preferences, browse: !hasTaste, offset: loadedWines.length,
          }),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (requestId !== findRequestId.current) return; // the choices changed meanwhile
        const have = new Set(loadedWines.map((w) => w.wineId));
        setMoreMatches((prev) => [...prev, ...scored(data.wines).filter((w) => !have.has(w.wineId))]);
      } catch (err) {
        if (requestId === findRequestId.current) setMoreError("Couldn't load more wines. Check your connection and try again.");
        return;
      } finally {
        if (requestId === findRequestId.current) setLoadingMore(false);
      }
    }
    if (toRest) setRestOpen(true);
    setMoreShown(want);
  };

  // The first save explains where wines go; after that a short note is enough.
  const saveNoteTimer = useRef(null);
  useEffect(() => () => clearTimeout(saveNoteTimer.current), []);
  const confirmSave = (saved) => {
    const key = 'sipsync_save_explained';
    if (!localStorage.getItem(key)) {
      try { localStorage.setItem(key, '1'); } catch (e) { /* storage blocked: explain again next time */ }
      setConfirmationModal(saved);
      return;
    }
    showSaveNote(saved.alreadySaved ? 'Already saved in your Profile' : 'Saved in your Profile');
  };
  const showSaveNote = (text, mark = '♥') => {
    clearTimeout(saveNoteTimer.current);
    setFailNote('');
    setSaveNote(`${mark} ${text}`);
    saveNoteTimer.current = setTimeout(() => setSaveNote(''), 4000);
  };
  const showFailNote = (text) => {
    clearTimeout(saveNoteTimer.current);
    setSaveNote('');
    setFailNote(text);
    saveNoteTimer.current = setTimeout(() => setFailNote(''), 8000);
  };
  // A guest tapped the heart, signed in, and the wine is in their account now.
  useEffect(() => {
    if (!justSaved) return;
    showSaveNote('Saved in your Profile');
    if (onJustSavedShown) onJustSavedShown();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justSaved]);

  const savePairing = async (wine, restaurantIdOverride = null, restaurantNameOverride = null) => {
    const effectiveRestaurantId = restaurantIdOverride || selectedRestaurant;
    const effectiveRestaurantName = restaurantNameOverride || restaurants.find(r => r.restaurantId === selectedRestaurant)?.name || '';

    if (!user || !user.userId) {
      // Saving needs an account. The wine goes along to the sign-in screen
      // and is saved the moment they're in.
      trackEvent('guest_wine_saved', { restaurantId: effectiveRestaurantId });
      if (onRequestSignIn) {
        onRequestSignIn('save', {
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
          glassPrice: wine.glassPrice || 0,
          region: wine.region || '',
        });
      }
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
          glassPrice: wine.glassPrice || 0,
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
        if (!data.alreadySaved && onWineSaved) {
          onWineSaved({
            historyId: data.pairingHistoryId, wineId: wine.wineId, wineName: getWineDisplayName(wine),
            saved_at: new Date().toISOString(), rating: '',
          });
        }
        confirmSave({ wineName: getWineDisplayName(wine), alreadySaved: !!data.alreadySaved });
      } else if (response.status === 401) {
        handleSessionExpired(response); // this sign-in, or its account, is gone
      } else {
        showFailNote("Couldn't save that wine. Please try again.");
      }
    } catch (err) {
      showFailNote("Couldn't save that wine. Check your connection and try again.");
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
        const data = await response.json().catch(() => ({}));
        showFailNote(data.error || "We couldn't send that report. Please try again.");
      }
    } catch (err) {
      showFailNote(OFFLINE);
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
    // the wine: a guest's yes goes to sign-in, with the wine.
    if (helpful && (!user || !user.userId)) {
      const wine = loadedWines.find(w => w.wineId === servedWine.wineId);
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

  // From Search to that restaurant in Find Wines, ready for their taste.
  const openFromSearch = (restaurantId) => {
    setSearchMode('matching');
    setSearchKeyword('');
    setSearchFilters(EMPTY_FILTERS);
    setSearchBtgOnly(false);
    setSearchMaxGlass('');
    clearSearchResults();
    setError('');
    setSelectedRestaurant(restaurantId);
    window.scrollTo(0, 0);
  };

  // Render search results grouped by restaurant
  const renderSearchResults = () => {
    if (!canSearch(searchKeyword, searchFilters, searchBtgOnly)) {
      return <p className="empty-state">Type a wine, or choose a grape, region, year, producer or By the glass to search every restaurant</p>;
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
              <h4>
                <button type="button" className="group-name" onClick={() => openFromSearch(restaurant.restaurantId)}>
                  {restaurant.restaurantName}
                </button>
              </h4>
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
                <WineMatchCard
                  key={first.wineId}
                  wine={wine}
                  preferences={{ ...tasteForCards, btgOnly: searchBtgOnly }}
                  showType
                  hidePrice={vintages.length > 1}
                  saved={isSaved(wine.wineId)}
                  onSave={() => savePairing(wine, restaurant.restaurantId, restaurant.restaurantName)}
                  onShowServer={() => openServerCard(wine, restaurant.restaurantName)}
                  onBinnysClick={() => trackEvent('binnys_click', { restaurantId: restaurant.restaurantId, wineName: getWineDisplayName(wine) })}
                  flagged={flaggedWineIds.has(wine.wineId)}
                  flagOpen={flaggingWineId === wine.wineId}
                  onToggleFlag={() => toggleFlag(wine)}
                  flagForm={renderFlagForm(wine, restaurant.restaurantId, restaurant.restaurantName)}
                  extra={<>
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

                  </>}
                />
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
        label: r.name,
        note: hoodLabel(hoodOf(r, ...(restaurantCoords(r) || []))) || r.city,
        search: [r.neighborhood, r.address?.neighborhood, r.city].filter(Boolean).join(' '),
        distance: coords ? haversineMiles(userPos.latitude, userPos.longitude, coords[0], coords[1]) : null,
      };
    });
    if (userPos) {
      withDistance.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
      withDistance.forEach(o => {
        if (o.distance !== null) o.note += ` · ${formatDistance(o.distance)}`;
      });
    }
    return withDistance;
  }, [restaurants, userPos]);

  // One line of help beside the thing to do next. It moves on by itself as
  // they pick a restaurant and say what they like; there is no Next button.
  const guideStep = !prefsLoaded || guideOver || searchMode !== 'matching' ? 0
    : !selectedRestaurant ? 1
      : !hasTaste ? 2
        : matches.length > 0 ? 3 : 0;
  const endGuide = () => {
    localStorage.setItem('sipsync_tour_seen', '1');
    setGuideOver(true);
  };
  // The last tip has done its job once their matches are on screen.
  useEffect(() => {
    if (guideStep !== 3 || !resultsRef.current || typeof IntersectionObserver === 'undefined') return undefined;
    const seen = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) endGuide(); }, { rootMargin: '0px 0px -40% 0px' });
    seen.observe(resultsRef.current);
    return () => seen.disconnect();
  }, [guideStep]);
  const guide = (step, text, action) => guideStep === step && (
    <div className={`guide${step === 3 ? ' guide--float' : ''}`} role="note">
      <p>{text}</p>
      {action}
      <button type="button" className="guide-close" onClick={endGuide} aria-label="Hide these tips">✕</button>
    </div>
  );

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
          onExit={leaveTableScreen}
          onRequestSignIn={onRequestSignIn}
          onStartQuiz={() => { leaveTableScreen(); if (onStartQuiz) onStartQuiz(); }}
        />
      </div>
    );
  }

  return (
    <div className="discovery-container">
      <h1>Find Your Perfect Wine</h1>
      <p className="discovery-intro">
        Real wine lists from {RESTAURANT_COUNT} Chicago restaurants, prices included.
      </p>

      {/* Phase 2 Table Mode: the way back to a table this device is
          already seated at. */}
      {tableBanner && !bannerHidden && (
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
            <button type="button" className="table-join-link" onClick={() => setBannerHidden(true)}>
              Not now
            </button>
          </span>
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
              <h3>{confirmationModal.alreadySaved ? 'Already Saved' : 'Wine Saved!'}</h3>
              <p className="selected-wine">{confirmationModal.wineName}</p>
              <p className="modal-message">
                {confirmationModal.alreadySaved
                  ? "This wine is already in your saved wines. You'll find it in your Profile."
                  : "It's in your Profile. We'll ask how you liked it tomorrow, or you can rate it there any time."}
              </p>
              <button className="modal-close-btn" onClick={() => setConfirmationModal(null)}>
                Got it!
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floats, so it's there whichever setting they were changing */}
      {guide(3, 'Your matches are ready, closest to your taste first.',
        <button
          type="button"
          className="guide-action"
          onClick={() => { endGuide(); resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
        >
          See my matches
        </button>)}

      {saveNote && (
        <div className="save-note" role="status">
          <span>{saveNote}</span>
        </div>
      )}
      {failNote && (
        <div className="save-note save-note--failed" role="alert">
          <span>{failNote}</span>
          <button type="button" onClick={() => setFailNote('')}>OK</button>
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
      {showQuizBanner && !hasQuiz && guideOver && (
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
            setSearchBtgOnly(false);
            setSearchMaxGlass('');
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
        {guide(1, 'Start here. Which restaurant are you ordering at?')}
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
                searchPlaceholder="Restaurant or neighborhood"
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
            <span>
              Menu last synced: {formatDate(lastUpdated)}
              {isStaleList(lastUpdated) && <span className="stale-note"> · Not synced recently</span>}
            </span>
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
              // Already hosting or sitting at one here: back to it, not a second.
              const here = tableBanner?.restaurantId === selectedRestaurant;
              setTableState(here ? { kind: 'session', creds: tableBanner.creds } : { kind: 'create' });
            }}
          >
            {tableBanner?.restaurantId === selectedRestaurant ? '🍷 Back to your table' : '🍷 Ordering for the table?'}
          </button>
          )}
          <button
            type="button"
            className="table-join-link"
            onClick={() => setTableState({ kind: 'join', code: '' })}
          >
            Join table with code
          </button>
        </div>

        <div className={`step-badge-divider${!selectedRestaurant ? ' step-badge-dimmed' : ''}`}><span>STEP 2</span></div>
        <div className={!selectedRestaurant ? 'step-locked' : ''}>
        {guide(2, 'Next, tell us what you like. Move a slider, pick a profile, or let a short quiz do it.',
          <button type="button" className="guide-action" onClick={onStartQuiz}>Take the quiz</button>)}
        <div className="pref-row">
          <div className="pref-item">
            <label htmlFor="quick-fill">Quick-fill from profile</label>
            <select
              id="quick-fill"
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
                aria-valuetext={tasteWord('acidity', preferences.acidity)}
                value={reverseSlider[preferences.acidity]}
                onChange={(e) => handleSliderChange('acidity', e.target.value)}
                className="slider"
              />
              <span className="slider-label">Zesty</span>
            </div>
            <p className="slider-value">{tasteWord('acidity', preferences.acidity)}</p>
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
                aria-valuetext={tasteWord('tannins', preferences.tannins)}
                value={reverseSlider[preferences.tannins]}
                onChange={(e) => handleSliderChange('tannins', e.target.value)}
                className="slider"
              />
              <span className="slider-label">Grippy</span>
            </div>
            <p className="slider-value">{tasteWord('tannins', preferences.tannins)}</p>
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
                aria-valuetext={tasteWord('body', preferences.bodyWeight)}
                value={reverseBodyWeight[preferences.bodyWeight] || 2}
                onChange={(e) => handleSliderChange('bodyWeight', e.target.value)}
                className="slider"
              />
              <span className="slider-label">Full</span>
            </div>
            <p className="slider-value">{tasteWord('body', preferences.bodyWeight)}</p>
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
                aria-valuetext={tasteWord('sweetness', preferences.sweetness)}
                value={reverseSweetness[preferences.sweetness]}
                onChange={(e) => handleSweetnessChange(e.target.value)}
                className="slider"
              />
              <span className="slider-label">Sweet</span>
            </div>
            <p className="slider-value">{tasteWord('sweetness', preferences.sweetness)}</p>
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
                value={preferences.priceRange.min ?? ''}
                aria-label="Lowest price"
                onChange={(e) => {
                  setActiveProfileName(null);
                  setPreferences((prev) => ({
                    ...prev,
                    priceRange: {
                      ...prev.priceRange,
                      min: priceTyped(e.target.value),
                    },
                  }));
                }}
              />
              <span>-</span>
              <input
                type="number"
                placeholder="No max"
                value={preferences.priceRange.max ?? ''}
                aria-label="Highest price"
                onChange={(e) => {
                  setActiveProfileName(null);
                  setPreferences((prev) => ({
                    ...prev,
                    priceRange: {
                      ...prev.priceRange,
                      max: priceTyped(e.target.value),
                    },
                  }));
                }}
              />
            </div>
            {preferences.priceRange.min > preferences.priceRange.max && preferences.priceRange.max !== null && (
              <p className="price-note" role="alert">The lowest price is higher than the highest, so no wines can fit.</p>
            )}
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
                maxLength={40}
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
      <div ref={resultsRef} className={`results-panel${searchMode === 'matching' && !selectedRestaurant ? ' step-locked' : ''}`}>
        {searchMode === 'matching' ? (
          <>
            <h3>{hasTaste ? 'Matching Wines' : 'Wines on This List'}</h3>
            {hasTaste && matches.length > 0 && (
              <p className="taste-estimate-note">AI estimates how each wine tastes, so scores are a guide.{ratingsUsed > 0 && ` Shaped by your ${ratingsUsed} ratings.`}</p>
            )}
            {!hasTaste && matches.length > 0 && (
              <div className="taste-hint">
                <p>These aren't matched to you yet. Move a slider, pick a flavor, or {hasQuiz ? 'use your quiz result' : 'take the quiz'} to see how well each wine fits your taste.</p>
                <button type="button" onClick={hasQuiz ? applyQuizProfile : onStartQuiz}>
                  {hasQuiz ? 'Use my quiz result' : 'Take the quiz'}
                </button>
              </div>
            )}
            {!hasTaste && counts.listCount > 0 && (
              <p className="taste-estimate-note">{listCount === 1 ? '1 wine' : `${listCount.toLocaleString()} wines, lowest price first`}.</p>
            )}
            {loading && <p className="loading-indicator">Searching...</p>}
            {shownWines.length > 0 ? (
          <>
          <div className={`wine-list${loading ? ' results-loading' : ''}`}>
            {shownWines.map((wine) => {
              const restaurantName = restaurants.find(r => r.restaurantId === selectedRestaurant)?.name || '';
              return (
                <WineMatchCard
                  key={wine.wineId}
                  wine={wine}
                  preferences={tasteForCards}
                  saved={isSaved(wine.wineId)}
                  onSave={() => savePairing(wine)}
                  onShowServer={() => openServerCard(wine, restaurantName, loadedWines.slice(0, matchCount))}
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
          {shownWines.length < reach && (
            <div className="search-show-more">
              <button type="button" className="show-more-btn" onClick={() => showMore()} disabled={loadingMore}>
                {loadingMore ? 'Loading…' : `Show more ${hasTaste && !restOpen ? 'matches' : 'wines'} — ${shownWines.length.toLocaleString()} of ${reach.toLocaleString()} shown`}
              </button>
            </div>
          )}
          </>
        ) : (
          <div className="empty-state" role="status">
            {!selectedRestaurant ? 'Select a restaurant to get started'
              : emptyNote ? <><strong>{emptyNote.title}</strong><p className="empty-state-hint">{emptyNote.hint}</p></>
                : error || loading ? null : 'Finding wines…'}
          </div>
        )}
            {selectedRestaurant && !loading && !error && shownWines.length >= reach && (restCount > 0 || counts.outsideBudget > 0) && (
              <div className="list-end">
                {!restOpen && restCount > 0 && (
                  <>
                    {shownWines.length > 0 && <p>That's every match. The rest of the list is further from your taste.</p>}
                    <button type="button" className="show-more-btn" onClick={() => showMore(true)} disabled={loadingMore}>
                      {loadingMore ? 'Loading…' : `Show the other ${restCount === 1 ? 'wine' : `${restCount.toLocaleString()} wines`}`}
                    </button>
                  </>
                )}
                {counts.outsideBudget > 0 && (
                  <p>{counts.outsideBudget.toLocaleString()}{listCount > 0 ? ' more' : ''} {counts.outsideBudget === 1 ? 'wine is' : 'wines are'} outside your price range.</p>
                )}
              </div>
            )}
            {moreError && <p className="list-end" role="alert">{moreError}</p>}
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
