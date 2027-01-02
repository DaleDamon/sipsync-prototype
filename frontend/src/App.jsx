import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import './App.css';
import AuthScreen from './components/AuthScreen';
import PairingDiscovery from './components/PairingDiscovery';
import RestaurantMap from './components/RestaurantMap';
import TermsPrompt from './components/TermsPrompt';
import UserProfile from './components/UserProfile';
import InviteLanding from './components/InviteLanding';
import WineQuiz from './components/WineQuiz';
import AdminPortal from './components/AdminPortal';
import FeedbackButton from './components/FeedbackButton';
import { AboutPage, PrivacyPage, TermsPage, TERMS_VERSION } from './components/LegalPages';
import { API_URL } from './config';
import { logSession, logVisit, trackGuestEvent, linkVisitor } from './hooks/useEventTracker';
import { handleSessionExpired, renewSession } from './utils/sessionExpiry';
import { opensElsewhere } from './utils/links';
import { getThemePreference, storeThemePreference, applyTheme } from './utils/theme';
import { useBackCloses, onLeftoverEntry } from './utils/backCloses';
import { winesToRate, tablePickToRate } from './utils/ratings';
import { addGuestSave, setGuestQuiz, getGuestQuiz, migrateGuestData } from './utils/guestStore';

// Soft gate: signed-out visitors browse freely, and the phone number is
// asked for only when they reach for something that has to remember them.
// Each prompt says why, in context, instead of a wall at the front door.
const SIGN_IN_CONTEXTS = {
  save: {
    title: 'Keep this wine',
    subtitle: 'Sign in with your number and it\'s in your Profile, on any phone.',
  },
  quiz: {
    title: 'Keep your wine style',
    subtitle: 'Link your number so your profile is still here next time, on any phone.',
  },
  rate: {
    title: 'How was the wine?',
    subtitle: 'Sign in with your number to rate it, and your matches learn what you like.',
  },
  profile: {
    title: 'Your profile',
    subtitle: 'Link your number to keep your wine style, saved wines and history on any phone.',
  },
  table: {
    title: 'Host a table',
    subtitle: 'The table lives under the host\'s account. Guests you invite can join without one.',
  },
  preferences: {
    title: 'Save your settings',
    subtitle: 'Link your number to keep custom profiles across visits.',
  },
  report: {
    title: 'Report an issue',
    subtitle: 'Link your number so we can follow up on this wine.',
  },
  signin: {},
};

// URL routing: the app is served for every path (Render rewrite), and the
// address names the screen it should open. Admin stays out of these public
// addresses on purpose.
// The screen a path opens, or null when the path names no screen.
const screenForPath = (pathname) => {
  switch (pathname.split('/')[1]) {
    case 'map': return 'map';
    case 'profile': return 'profile';
    case 'find':
    case 'discovery': return 'discovery';
    case 'about': return 'about';
    case 'privacy': return 'privacy';
    case 'terms': return 'terms';
    default: return null;
  }
};

// The address a screen keeps while it is open, or null when the screen
// has no public address (auth, admin) and the address is left alone.
// Find Wines names the open restaurant, so the address can be shared.
const pathForScreen = (screen, restaurantId) => {
  switch (screen) {
    case 'discovery': return restaurantId ? `/restaurant/${restaurantId}` : '/find';
    case 'map': return '/map';
    case 'profile': return '/profile';
    case 'about': return '/about';
    case 'privacy': return '/privacy';
    case 'terms': return '/terms';
    default: return null;
  }
};

// Where a link was headed: a pre-selected restaurant, a screen, or null.
const destinationForPath = (pathname) => {
  const pathParts = pathname.split('/');
  if (pathParts[1] === 'restaurant' && pathParts[2]) {
    // Texting apps can pull a trailing "." or ")" into a link.
    const restaurantId = pathParts[2].replace(/[^A-Za-z0-9_-].*$/, '');
    return restaurantId ? { restaurantId } : { screen: 'discovery' };
  }
  // Phase 1 item 5: the quiz is a shareable destination too.
  if (pathParts[1] === 'quiz') {
    return { quiz: true };
  }
  // Phase 2 Table Mode: a table-join link. Tables stay behind the
  // phone gate (no signed-out slice) — the destination is held across
  // sign-in like the others.
  if (pathParts[1] === 'table' && pathParts[2]) {
    return { tableCode: pathParts[2].toUpperCase() };
  }
  // Phase 2 Friends: an invite link. Signed out it gets a small landing
  // naming the inviter; signed in it routes to Profile's Friends
  // section with the connection ready to request.
  if (pathParts[1] === 'invite' && pathParts[2]) {
    return { inviteToken: pathParts[2] };
  }
  const screen = screenForPath(pathname);
  return screen ? { screen } : null;
};

// A signed-out destination is also kept in sessionStorage: if the
// visitor detours in-tab before signing in (reopening the app root to
// find the sign-in form, say), the first mount's in-memory state is
// gone with that page — the destination must not be.
const PENDING_DESTINATION_KEY = 'sipsync_pending_destination';
const readStoredDestination = () => {
  try {
    const raw = sessionStorage.getItem(PENDING_DESTINATION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
};

// "/" and the addresses of screens that open another way. Any other address
// that names no screen was mistyped, or is gone.
const isUnknownPath = (pathname) => !destinationForPath(pathname)
  && !['', 'index', 'admin', 'auth', 'restaurant', 'table', 'invite'].includes(pathname.split('/')[1].replace(/\.html$/, ''))
  && !screenForPath(pathname.replace(/\.html$/, ''));
const screenForVisit = (destination) => destination?.screen
  || (isUnknownPath(window.location.pathname) ? 'notfound' : 'discovery');

// Browser tabs, bookmarks and history name the page. Find Wines adds the
// restaurant itself.
const DEFAULT_TITLE = 'SipSync - Chicago Restaurant Wine Lists';
const TITLES = {
  map: 'Map', about: 'About', privacy: 'Privacy Policy', terms: 'Terms of Use', profile: 'Profile', quiz: 'Wine Quiz', notfound: 'Page not found',
};

function NotFoundPage({ onFindWines, onMap }) {
  return (
    <div className="not-found-page">
      <h1>We couldn't find that page</h1>
      <p>The address may be mistyped, or the page may have moved.</p>
      <div className="modal-actions">
        <button className="modal-btn primary" onClick={onFindWines}>Find Wines</button>
        <button className="modal-btn secondary" onClick={onMap}>Open the map</button>
      </div>
    </div>
  );
}

function App() {
  const [user, setUser] = useState(null);
  const [currentScreen, setCurrentScreen] = useState('auth');
  const [preSelectedRestaurant, setPreSelectedRestaurant] = useState(null);
  const [showQuizPrompt, setShowQuizPrompt] = useState(false);
  const [showQuiz, setShowQuiz] = useState(false);
  const [quizAnswerCount, setQuizAnswerCount] = useState(0);
  const [pendingNav, setPendingNav] = useState(null);
  const [userHasPreferences, setUserHasPreferences] = useState(true);
  // The account's saved wines: hearts on the cards, and the rating reminder.
  const [savedWines, setSavedWines] = useState([]);
  const [savesMoved, setSavesMoved] = useState(0); // guest saves just added to the account
  const [justSaved, setJustSaved] = useState(false); // the wine a guest signed in to save is in
  const pendingSave = useRef(null);
  const [ratingTablePick, setRatingTablePick] = useState(null);
  const [focusUnrated, setFocusUnrated] = useState(false);
  // Where a signed-out visitor's link was headed, kept across sign-in.
  const [pendingDestination, setPendingDestination] = useState(null);
  // Phase 2 Table Mode: a join code waiting to open the table screen,
  // and a flag that keeps the quiz-prompt modal from ambushing a guest
  // who signed in to join a table (Dec 2 audit: required, not polish).
  const [pendingTableCode, setPendingTableCode] = useState(null);
  const tableDestinationRef = useRef(false);
  // Phase 2 Friends: an invite token waiting for Profile's Friends
  // section, and the signed-out landing's token.
  const [pendingInviteToken, setPendingInviteToken] = useState(null);
  const [anonInviteToken, setAnonInviteToken] = useState(null);
  // Phase 1 item 5 (thin H9 slice): shared-link state for signed-out
  // visitors. Only ever set from a /restaurant/<id> or /quiz address —
  // a cold visit to / leaves all of these unset and hits the phone gate.
  const [anonQuizOpen, setAnonQuizOpen] = useState(false);
  // Soft gate: the in-context sign-in screen, { context, title, subtitle },
  // or null while the guest is browsing.
  const [pendingProfileId, setPendingProfileId] = useState(null);
  const [signInPrompt, setSignInPrompt] = useState(null);
  // A guest who took the quiz signs in with a profile on the way: the
  // "Discover Your Wine Profile" modal must not ask them again.
  const quizPromptSuppressedRef = useRef(false);
  // Dark mode: 'system' | 'light' | 'dark' (Profile > Appearance).
  const [themePref, setThemePref] = useState(getThemePreference);

  // The address sync below skips its first run: on load the mount effect
  // has already put the screen and the address in step with each other.
  const addressSyncReady = useRef(false);

  // Every screen opens at its top, not where the last one was scrolled to.
  const screenKey = [currentScreen, !!signInPrompt, showQuiz || anonQuizOpen, !!anonInviteToken, !!user].join();
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [screenKey]);

  useEffect(() => {
    if (!user?.userId) { setSavedWines([]); return undefined; }
    let current = true;
    fetch(`${API_URL}/auth/user/me/pairing-history?limit=5000`, {
      headers: { 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (current && data?.pairingHistory) setSavedWines(data.pairingHistory); })
      .catch(() => { /* no hearts or reminder this time */ });
    return () => { current = false; };
  }, [user?.userId, savesMoved]);
  // Leaving the sign-in screen without signing in lets go of the wine.
  useEffect(() => { if (!signInPrompt) pendingSave.current = null; }, [signInPrompt]);
  const toRate = useMemo(() => winesToRate(savedWines), [savedWines]);
  const savedIds = useMemo(() => new Set(savedWines.map((w) => w.wineId)), [savedWines]);
  // Last night's table bottle, unless it's among their saved wines, which
  // have their own reminder. Read again as they move around the app.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tablePick = useMemo(() => tablePickToRate(user?.userId), [currentScreen, ratingTablePick, user?.userId]);
  const askTablePick = tablePick && !savedIds.has(tablePick.wineId) ? tablePick : null;

  // Keep <html data-theme> in step with the preference and the system
  // setting. The Admin Portal always stays on the light theme.
  useEffect(() => {
    applyTheme(themePref, currentScreen === 'admin');
    if (themePref !== 'system' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme(themePref, currentScreen === 'admin');
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else mq.removeListener(onChange);
    };
  }, [themePref, currentScreen]);

  const handleThemePrefChange = (pref) => {
    storeThemePreference(pref);
    setThemePref(pref);
  };

  // Check if user is logged in on mount and handle URL routing
  useEffect(() => {
    const token = localStorage.getItem('sipsyncToken');
    const userId = localStorage.getItem('sipsyncUserId');
    if (token && userId) {
      const userData = { userId, token, name: localStorage.getItem('sipsyncUserName') || '', isPortalAdmin: localStorage.getItem('sipsyncIsPortalAdmin') === 'true' };
      setUser(userData);

      // Log session start
      logSession(userId);
      renewSession();

      // Open the screen (or restaurant) the URL names
      const destination = destinationForPath(window.location.pathname);
      // A signed-in load consumes any stored signed-out destination.
      try { sessionStorage.removeItem(PENDING_DESTINATION_KEY); } catch (e) { /* ignore */ }
      // A table join or a friend invite suppresses the quiz prompt —
      // set the flag before the preferences check below can raise it.
      if (destination?.tableCode || destination?.inviteToken) {
        tableDestinationRef.current = true;
        // Make the suppression durable, not just in-memory: once the
        // destination is applied the address is rewritten to a plain
        // screen path, so a later reload would arrive with no
        // destination and the quiz modal could ambush a table guest.
        // The per-user skip key is the same one "Skip for Now" writes,
        // and the preferences check already honors it.
        try { localStorage.setItem(`sipsync_quiz_prompt_skipped_${userId}`, 'true'); } catch (e) { /* ignore */ }
      }

      // Check if user has preferences
      checkUserPreferences(userId);

      if (destination?.tableCode) {
        setPendingTableCode(destination.tableCode);
        setCurrentScreen('discovery');
      } else if (destination?.inviteToken) {
        setPendingInviteToken(destination.inviteToken);
        setCurrentScreen('profile');
      } else if (destination?.quiz) {
        setCurrentScreen('discovery');
        setShowQuiz(true);
      } else if (destination?.restaurantId) {
        setPreSelectedRestaurant(destination.restaurantId);
        setCurrentScreen('discovery');
      } else {
        setCurrentScreen(screenForVisit(destination));
      }
    } else {
      // Soft gate: a signed-out visitor opens the app itself — Find
      // Wines, the map, the quiz, Show the Server — with no phone gate.
      // Only destinations that still need an account after sign-in (a
      // friend invite, Profile) are remembered across it.
      const destination = destinationForPath(window.location.pathname);
      if (destination?.inviteToken || destination?.screen === 'profile') {
        setPendingDestination(destination);
        try { sessionStorage.setItem(PENDING_DESTINATION_KEY, JSON.stringify(destination)); } catch (e) { /* ignore */ }
      }
      if (destination?.restaurantId) {
        setPreSelectedRestaurant(destination.restaurantId);
        setCurrentScreen('discovery');
      } else if (destination?.quiz) {
        setAnonQuizOpen(true);
        setCurrentScreen('discovery');
      } else if (destination?.inviteToken) {
        setAnonInviteToken(destination.inviteToken);
        setCurrentScreen('discovery');
      } else if (destination?.tableCode) {
        // Joining a table is free: guests take a seat without an account.
        setPendingTableCode(destination.tableCode);
        setCurrentScreen('discovery');
      } else {
        // Profile, for a guest, is the in-context sign-in screen.
        setCurrentScreen(screenForVisit(destination));
      }
    }
  }, []);

  useEffect(() => { logVisit(); }, []);

  const titled = showQuiz || anonQuizOpen ? 'quiz' : currentScreen;
  useEffect(() => {
    if (!TITLES[titled]) return undefined;
    document.title = `${TITLES[titled]} | SipSync`;
    return () => { document.title = DEFAULT_TITLE; };
  }, [titled]);

  // Phone Back closes the quiz (asking first when there are answers) and the
  // sign-in screen, and returns to what was underneath.
  const closeQuiz = () => { setShowQuiz(false); setAnonQuizOpen(false); setQuizAnswerCount(0); };
  useBackCloses(showQuiz || anonQuizOpen, () => {
    if (quizAnswerCount > 0) {
      setPendingNav(() => closeQuiz);
      return false;
    }
    closeQuiz();
    return true;
  });
  useBackCloses(!user && !!signInPrompt, () => setSignInPrompt(null));

  // Keep the address in step with the screen as the user taps around, so
  // a refresh or a bookmark restores the screen they were on.
  useEffect(() => {
    // 'auth' is only the pre-mount placeholder now that guests browse too.
    if (currentScreen === 'auth') return;
    const target = pathForScreen(currentScreen, preSelectedRestaurant);
    const path = window.location.pathname.replace(/(.)\/$/, '$1');
    if (!addressSyncReady.current) {
      addressSyncReady.current = true;
      // A shared link, written as the plain address without adding an entry.
      if (path === `${target}.html`) window.history.replaceState({}, document.title, target);
      return;
    }
    if (showQuiz || anonQuizOpen || anonInviteToken) return;
    if (!target || path === target) return;
    // "/" is Find Wines too: Back to it must not add a new entry.
    if (target === '/find' && path === '/') return;
    if ((target === '/find' && (path.startsWith('/restaurant/') || path === '/quiz')) || onLeftoverEntry()) {
      // The restaurant was closed or never existed, or a screen on top of
      // this one just closed: Back shouldn't return to it.
      window.history.replaceState({}, document.title, target);
      return;
    }
    window.history.pushState({}, document.title, target);
  }, [currentScreen, preSelectedRestaurant, user, showQuiz, anonQuizOpen, anonInviteToken]);

  // Browser Back/Forward: reopen the screen the address names.
  useEffect(() => {
    const handlePopState = () => {
      const destination = destinationForPath(window.location.pathname);
      setShowQuiz(false);
      setAnonQuizOpen(false);
      setSignInPrompt(null);
      setAnonInviteToken(null);
      if (destination?.tableCode) {
        tableDestinationRef.current = true;
        setPendingTableCode(destination.tableCode);
        setCurrentScreen('discovery');
      } else if (destination?.inviteToken) {
        setPendingInviteToken(destination.inviteToken);
        setCurrentScreen('profile');
      } else if (destination?.restaurantId) {
        setPreSelectedRestaurant(destination.restaurantId);
        setCurrentScreen('discovery');
      } else {
        const screen = screenForVisit(destination);
        // Back to plain Find Wines closes the restaurant.
        if (screen === 'discovery') setPreSelectedRestaurant(null);
        setCurrentScreen(screen);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Asked to agree when the Terms changed while they were signed in.
  const [needsTerms, setNeedsTerms] = useState(false);
  const [accountDeleted, setAccountDeleted] = useState(false);

  // Check if user has saved preferences
  const checkUserPreferences = async (userId) => {
    try {
      const response = await fetch(`${API_URL}/auth/user/me`, {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
      });
      // Item 5: an expired/invalid token ends the session cleanly instead
      // of leaving the app looking signed in with nothing loading.
      if (handleSessionExpired(response)) return;
      if (response.ok) {
        const userData = await response.json();
        setNeedsTerms(userData.termsVersion !== TERMS_VERSION);
        if (userData.isPortalAdmin === true) {
          localStorage.setItem('sipsyncIsPortalAdmin', 'true');
          setUser(prev => (prev && !prev.isPortalAdmin ? { ...prev, isPortalAdmin: true } : prev));
        }
        if (!userData.savedPreferences || userData.savedPreferences.length === 0) {
          setUserHasPreferences(false);
          // Batch 1 item 5: a remembered "Skip for Now" keeps the invite
          // from re-popping on every launch. Phase 2: a table-join
          // destination also suppresses it — a guest who signed in to
          // join a table goes to the table, not into a quiz ambush.
          if (!tableDestinationRef.current && !quizPromptSuppressedRef.current
            && localStorage.getItem(`sipsync_quiz_prompt_skipped_${userId}`) !== 'true') {
            setShowQuizPrompt(true);
          }
        } else {
          setUserHasPreferences(true);
        }
      }
    } catch (error) {
      console.error('Error checking user preferences:', error);
    }
  };

  const handleLogin = (userData) => {
    setUser(userData);
    localStorage.setItem('sipsyncToken', userData.token);
    localStorage.setItem('sipsyncUserId', userData.userId);
    if (userData.name) localStorage.setItem('sipsyncUserName', userData.name);
    if (userData.isPortalAdmin) localStorage.setItem('sipsyncIsPortalAdmin', 'true');
    else localStorage.removeItem('sipsyncIsPortalAdmin');
    logSession(userData.userId);
    // Land on the destination a signed-out link was headed to, if
    // any: the in-memory state from the first mount, or the
    // sessionStorage copy when the visitor detoured in-tab before
    // signing in and that mount's state went with the page.
    const destination = pendingDestination || readStoredDestination();
    try { sessionStorage.removeItem(PENDING_DESTINATION_KEY); } catch (e) { /* ignore */ }
    // Soft gate: a guest who took the quiz brings the profile along, so
    // the "Discover Your Wine Profile" modal is not shown to them.
    if (getGuestQuiz()) quizPromptSuppressedRef.current = true;
    const promptContext = signInPrompt?.context || null;
    // Someone saving or rating a wine gets to finish that first.
    if (promptContext === 'save' || promptContext === 'rate') quizPromptSuppressedRef.current = true;
    // A table join or a friend invite suppresses the quiz prompt —
    // set the flag before the preferences check below can raise it.
    if (destination?.tableCode || destination?.inviteToken) {
      tableDestinationRef.current = true;
      // Durable form of the same suppression (see the mount effect):
      // the per-user skip key survives the address rewrite and any
      // later reload, which the in-memory flag does not.
      try { localStorage.setItem(`sipsync_quiz_prompt_skipped_${userData.userId}`, 'true'); } catch (e) { /* ignore */ }
    }
    checkUserPreferences(userData.userId);
    if (destination?.inviteToken) {
      setPendingInviteToken(destination.inviteToken);
      setCurrentScreen('profile');
    } else if (destination?.tableCode) {
      setPendingTableCode(destination.tableCode);
      setCurrentScreen('discovery');
    } else if (destination?.restaurantId) {
      setPreSelectedRestaurant(destination.restaurantId);
      setCurrentScreen('discovery');
    } else if (promptContext === 'rate') {
      setRatingTablePick(tablePickToRate(userData.userId));
      setCurrentScreen('profile');
    } else if (promptContext === 'profile' || destination?.screen === 'profile') {
      setCurrentScreen('profile');
    } else if (currentScreen === 'auth' || currentScreen === 'profile') {
      setCurrentScreen(destination?.screen || 'discovery');
    }
    // Otherwise the guest signed in from a prompt in the middle of
    // something: they stay on the screen they were on.
    setPendingDestination(null);

    // Soft gate: everything the visitor did as a guest — wines saved on
    // this phone, a quiz taken — moves into the account now. Nothing is
    // lost, so there is no reason to put off linking a number.
    linkVisitor(userData.userId, userData.token);
    const saving = pendingSave.current;
    if (saving) addGuestSave(saving);
    migrateGuestData({ userId: userData.userId, token: userData.token })
      .then((moved) => { if (moved.quizMoved) setUserHasPreferences(true); if (moved.savesMoved) { setSavesMoved((n) => n + 1); if (saving) setJustSaved(true); } })
      .catch(() => {});
    setAnonQuizOpen(false);
    setSignInPrompt(null);
  };

  // The sign-in screen replaces Find Wines, so what the guest had set or
  // searched for is kept here and handed back afterwards, whether they sign
  // in or go back. It is dropped once they move on to another screen.
  const findWinesNow = useRef(null); // PairingDiscovery keeps this current
  const findWinesKept = useRef(null);
  useEffect(() => {
    if (currentScreen !== 'discovery' || showQuiz || anonQuizOpen) findWinesKept.current = null;
  }, [currentScreen, showQuiz, anonQuizOpen]);

  const requestSignIn = useCallback((context, wineToSave = null) => {
    pendingSave.current = wineToSave;
    if (findWinesNow.current) findWinesKept.current = { ...findWinesNow.current, context };
    trackGuestEvent('signin_prompt_shown', { context });
    setSignInPrompt({ context, ...(SIGN_IN_CONTEXTS[context] || {}) });
  }, []);

  const handleQuizPromptAccept = () => {
    setShowQuizPrompt(false);
    setShowQuiz(true);
  };

  const handleQuizPromptSkip = () => {
    // Batch 1 item 5: persist the skip (per user) so it survives relaunch.
    if (user?.userId) localStorage.setItem(`sipsync_quiz_prompt_skipped_${user.userId}`, 'true');
    setShowQuizPrompt(false);
  };

  const handleQuizProgress = useCallback((count) => setQuizAnswerCount(count), []);

  // Batch 1 item 5: while a quiz has answers, a top-nav tap asks before
  // discarding them — the same protection as the quiz's own ✕.
  const guardNav = (action) => {
    if ((showQuiz || anonQuizOpen) && quizAnswerCount > 0) {
      setPendingNav(() => action);
    } else {
      action();
    }
  };

  // The links at the bottom of the page ask too. The question is shown at the
  // top, so the page goes up to meet it.
  useEffect(() => { if (pendingNav) window.scrollTo(0, 0); }, [pendingNav]);
  const openFooterPage = (screen) => guardNav(() => {
    closeQuiz();
    setSignInPrompt(null);
    setAnonInviteToken(null);
    setCurrentScreen(screen);
  });

  const confirmDiscardAndNav = () => {
    const action = pendingNav;
    setPendingNav(null);
    setQuizAnswerCount(0);
    if (action) action();
  };

  // A runner-up tapped on the quiz result opens Find Wines with that
  // profile applied. (The exit button passes a click event, so only a
  // real profileId string counts.)
  const takeProfileChoice = (opts) => {
    if (typeof opts?.profileId === 'string') setPendingProfileId(opts.profileId);
  };

  const handleQuizComplete = (opts) => {
    takeProfileChoice(opts);
    setShowQuiz(false);
    setQuizAnswerCount(0);
    setPendingNav(null);
    setUserHasPreferences(true);
    setCurrentScreen('discovery');
    if (user?.userId) localStorage.removeItem(`sipsync_banner_dismissed_${user.userId}`);
  };

  const handleLogout = () => {
    setPendingNav(null);
    setQuizAnswerCount(0);
    // Table credentials are scoped to the account that earned them.
    // On sign-out, drop them only when they are this user's (or a
    // legacy unscoped set): another account's seat pointer on a
    // shared device is not this user's to delete — and the rejoin
    // banner and table join checks ignore foreign creds regardless.
    try {
      const storedTable = JSON.parse(localStorage.getItem('sipsync_table') || 'null');
      if (!storedTable || !storedTable.userId || storedTable.userId === user?.userId) {
        localStorage.removeItem('sipsync_table');
      }
    } catch (e) {
      localStorage.removeItem('sipsync_table');
    }
    setUser(null);
    setNeedsTerms(false);
    setShowQuizPrompt(false);
    localStorage.removeItem('sipsyncToken');
    localStorage.removeItem('sipsyncUserId');
    localStorage.removeItem('sipsyncUserName');
    localStorage.removeItem('sipsyncIsPortalAdmin');
    // Soft gate: signing out returns to browsing as a guest.
    setCurrentScreen('discovery');
  };

  // The account is gone, so what SipSync kept on this device goes too.
  const handleAccountDeleted = () => {
    handleLogout();
    for (const store of [localStorage, sessionStorage]) {
      Object.keys(store).filter((key) => /^sipsync/i.test(key) && key !== 'sipsyncTheme')
        .forEach((key) => store.removeItem(key));
    }
    setAccountDeleted(true);
  };

  const handleMapRestaurantSelect = (restaurantId) => {
    setPreSelectedRestaurant(restaurantId);
    setCurrentScreen('discovery');
  };

  return (
    <div className="App">
      <nav className="navbar">
        <a
          href="/"
          className="logo-container"
          onClick={(e) => {
            if (opensElsewhere(e)) return;
            e.preventDefault();
            guardNav(() => {
              closeQuiz();
              setSignInPrompt(null);
              setAnonInviteToken(null);
              setPreSelectedRestaurant(null);
              setCurrentScreen('discovery');
              window.scrollTo(0, 0);
            });
          }}
        >
          <img src="/SipSync Logo.png" alt="SipSync home" className="logo-image" />
        </a>
        <div className="nav-menu">
          <button
            className={`nav-btn ${!showQuiz && !anonQuizOpen && !signInPrompt && currentScreen === 'discovery' ? 'active' : ''}`}
            onClick={() => guardNav(() => {
              setShowQuiz(false);
              setAnonQuizOpen(false);
              setSignInPrompt(null);
              setAnonInviteToken(null);
              // From another screen this starts fresh; already here, the
              // open restaurant stays open.
              if (currentScreen !== 'discovery' || showQuiz || anonQuizOpen) setPreSelectedRestaurant(null);
              setCurrentScreen('discovery');
            })}
          >
            Find Wines
          </button>
          <button
            className={`nav-btn ${!showQuiz && !anonQuizOpen && !signInPrompt && currentScreen === 'map' ? 'active' : ''}`}
            onClick={() => guardNav(() => {
              setShowQuiz(false);
              setAnonQuizOpen(false);
              setSignInPrompt(null);
              setAnonInviteToken(null);
              setCurrentScreen('map');
            })}
          >
            Map
          </button>
          {user && (
            <button
              className={`nav-btn ${!showQuiz && currentScreen === 'profile' ? 'active' : ''}`}
              onClick={() => guardNav(() => { setShowQuiz(false); setCurrentScreen('profile'); })}
            >
              Profile
            </button>
          )}
          {user?.isPortalAdmin && (
            <button
              className={`nav-btn ${!showQuiz && currentScreen === 'admin' ? 'active' : ''}`}
              onClick={() => { setShowQuiz(false); setCurrentScreen('admin'); }}
            >
              Admin
            </button>
          )}
          {user ? (
            <button className="nav-btn logout" onClick={handleLogout}>
              Logout
            </button>
          ) : (
            <button
              className={`nav-btn ${signInPrompt ? 'active' : ''}`}
              onClick={() => guardNav(() => { setAnonQuizOpen(false); if (!signInPrompt) requestSignIn('signin'); })}
            >
              Sign in
            </button>
          )}
        </div>
      </nav>

      <main className="main-content">
        {pendingNav && (
          <div className="quiz-exit-confirm">
            <span>Discard your {quizAnswerCount} answer{quizAnswerCount !== 1 ? 's' : ''} and exit?</span>
            <button className="quiz-exit-keep" onClick={() => setPendingNav(null)}>
              Keep going
            </button>
            <button className="quiz-exit-discard" onClick={confirmDiscardAndNav}>
              Discard answers
            </button>
          </div>
        )}
        {askTablePick && !ratingTablePick && !showQuiz && !anonQuizOpen && !signInPrompt && currentScreen !== 'admin' && (
          <button
            type="button"
            className="pending-ratings-banner"
            onClick={() => {
              if (!user) { requestSignIn('rate'); return; }
              setRatingTablePick(askTablePick);
              setCurrentScreen('profile');
            }}
          >
            How was the table's pick, {askTablePick.wineName}? Tap to rate
            <span className="pending-ratings-arrow" aria-hidden="true">→</span>
          </button>
        )}
        {user && !askTablePick && toRate.length > 0 && !showQuiz && currentScreen !== 'admin' && (
          <button
            type="button"
            className="pending-ratings-banner"
            onClick={() => { setCurrentScreen('profile'); setFocusUnrated(true); }}
          >
            {toRate.length === 1 ? `How was the ${toRate[0].wineName}?` : `How were your last ${toRate.length} wines?`} Tap to rate
            <span className="pending-ratings-arrow" aria-hidden="true">→</span>
          </button>
        )}
        {!user ? (
          signInPrompt || currentScreen === 'profile' ? (
            <div>
              <button
                className="anon-back-btn"
                onClick={() => {
                  setSignInPrompt(null);
                  if (currentScreen === 'profile') setCurrentScreen('discovery');
                }}
              >
                ← Back
              </button>
              <AuthScreen
                onLogin={handleLogin}
                title={(signInPrompt || SIGN_IN_CONTEXTS.profile).title}
                subtitle={(signInPrompt || SIGN_IN_CONTEXTS.profile).subtitle}
              />
            </div>
          ) : anonQuizOpen ? (
            <WineQuiz
              user={null}
              anonymous
              onAnonymousResult={(answers, scoreData) => setGuestQuiz(answers, scoreData)}
              onSaveProfileRequest={() => requestSignIn('quiz')}
              onComplete={(opts) => { takeProfileChoice(opts); setAnonQuizOpen(false); setQuizAnswerCount(0); setCurrentScreen('discovery'); }}
              onProgressChange={handleQuizProgress}
            />
          ) : anonInviteToken ? (
            <InviteLanding
              token={anonInviteToken}
              onSignIn={() => requestSignIn('signin')}
              onBrowse={() => setAnonInviteToken(null)}
            />
          ) : currentScreen === 'map' ? (
            <RestaurantMap onRestaurantSelect={handleMapRestaurantSelect} />
          ) : currentScreen === 'about' ? (
            <AboutPage onBack={() => setCurrentScreen('discovery')} />
          ) : currentScreen === 'privacy' ? (
            <PrivacyPage onBack={() => setCurrentScreen('discovery')} />
          ) : currentScreen === 'terms' ? (
            <TermsPage onBack={() => setCurrentScreen('discovery')} />
          ) : currentScreen === 'notfound' ? (
            <NotFoundPage onFindWines={() => setCurrentScreen('discovery')} onMap={() => setCurrentScreen('map')} />
          ) : currentScreen === 'auth' ? null : (
            <PairingDiscovery
              user={null}
              kept={findWinesKept}
              current={findWinesNow}
              preSelectedRestaurant={preSelectedRestaurant}
              onRestaurantChange={setPreSelectedRestaurant}
              onStartQuiz={() => setAnonQuizOpen(true)}
              onRequestSignIn={requestSignIn}
              tableJoinCode={pendingTableCode}
              onTableJoinHandled={() => setPendingTableCode(null)}
              initialProfileId={pendingProfileId}
              onInitialProfileHandled={() => setPendingProfileId(null)}
            />
          )
        ) : showQuiz ? (
          <WineQuiz user={user} onComplete={handleQuizComplete} onProgressChange={handleQuizProgress} />
        ) : currentScreen === 'discovery' ? (
          <PairingDiscovery
            user={user}
            accountSavedIds={savedIds}
            justSaved={justSaved}
            onJustSavedShown={() => setJustSaved(false)}
            onWineSaved={(saved) => setSavedWines((prev) => [saved, ...prev])}
            kept={findWinesKept}
            current={findWinesNow}
            preSelectedRestaurant={preSelectedRestaurant}
              onRestaurantChange={setPreSelectedRestaurant}
            onStartQuiz={() => setShowQuiz(true)}
            onRequestSignIn={requestSignIn}
            tableJoinCode={pendingTableCode}
            onTableJoinHandled={() => setPendingTableCode(null)}
            initialProfileId={pendingProfileId}
            onInitialProfileHandled={() => setPendingProfileId(null)}
          />
        ) : currentScreen === 'map' ? (
          <RestaurantMap onRestaurantSelect={handleMapRestaurantSelect} />
        ) : currentScreen === 'profile' ? (
          <UserProfile
            user={user}
            themePref={themePref}
            onThemePrefChange={handleThemePrefChange}
            onRetakeQuiz={() => setShowQuiz(true)}
            onSavedWines={setSavedWines}
            focusUnrated={focusUnrated}
            onFocusHandled={() => setFocusUnrated(false)}
            inviteToken={pendingInviteToken}
            onInviteHandled={() => setPendingInviteToken(null)}
            onAccountDeleted={handleAccountDeleted}
            onOpenRestaurant={handleMapRestaurantSelect}
            tablePick={ratingTablePick}
            onTablePickHandled={() => setRatingTablePick(null)}
          />
        ) : currentScreen === 'admin' ? (
          <AdminPortal />
        ) : currentScreen === 'about' ? (
          <AboutPage onBack={() => setCurrentScreen('discovery')} />
        ) : currentScreen === 'privacy' ? (
          <PrivacyPage onBack={() => setCurrentScreen('discovery')} />
        ) : currentScreen === 'terms' ? (
          <TermsPage onBack={() => setCurrentScreen('discovery')} />
        ) : currentScreen === 'notfound' ? (
          <NotFoundPage onFindWines={() => setCurrentScreen('discovery')} onMap={() => setCurrentScreen('map')} />
        ) : null}
      </main>

      {/* Soft gate: the footer (About, Privacy, Terms) is for guests too —
          the wine-list disclaimer lives behind About instead of in a form. */}
      <footer className="app-footer">
        <button className="footer-link" onClick={() => openFooterPage('about')}>About</button>
        <span className="footer-sep">·</span>
        <button className="footer-link" onClick={() => openFooterPage('privacy')}>Privacy</button>
        <span className="footer-sep">·</span>
        <button className="footer-link" onClick={() => openFooterPage('terms')}>Terms</button>
        {user && !showQuiz && (
          <>
            <span className="footer-sep">·</span>
            <FeedbackButton user={user} currentScreen={currentScreen} />
          </>
        )}
        <p className="footer-age">© {new Date().getFullYear()} SipSync™ · Chicago, IL</p>
        <p className="footer-age">For ages 21 and over. Please drink responsibly.</p>
      </footer>

      {needsTerms && user && (
        <TermsPrompt onAgreed={() => setNeedsTerms(false)} onSignOut={handleLogout} />
      )}

      {accountDeleted && (
        <div className="modal-overlay">
          <div className="modal-dialog" role="dialog" aria-modal="true" aria-label="Account deleted">
            <h2>Your account is deleted</h2>
            <p>Your data is gone from SipSync and from this device. You can still browse wine lists without an account.</p>
            <div className="modal-actions">
              <button className="modal-btn primary" onClick={() => setAccountDeleted(false)}>Done</button>
            </div>
          </div>
        </div>
      )}

      {showQuizPrompt && user && !needsTerms && (
        <div className="modal-overlay">
          <div className="modal-dialog">
            <h2>Discover Your Wine Profile</h2>
            <p>Answer about 12 quick questions to find wines tailored to your taste. It stops as soon as it knows your style.</p>
            <div className="modal-actions">
              <button className="modal-btn primary" onClick={handleQuizPromptAccept}>
                Discover My Profile
              </button>
              <button className="modal-btn secondary" onClick={handleQuizPromptSkip}>
                Skip for Now
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export default App;
