import React, { useState, useEffect, useCallback, useRef } from 'react';
import './App.css';
import AuthScreen from './components/AuthScreen';
import SharedRestaurantView from './components/SharedRestaurantView';
import PairingDiscovery from './components/PairingDiscovery';
import RestaurantMap from './components/RestaurantMap';
import UserProfile from './components/UserProfile';
import InviteLanding from './components/InviteLanding';
import WineQuiz from './components/WineQuiz';
import AdminPortal from './components/AdminPortal';
import FeedbackButton from './components/FeedbackButton';
import { AboutPage, PrivacyPage, TermsPage } from './components/LegalPages';
import { API_URL } from './config';
import { logSession } from './hooks/useEventTracker';
import { handleSessionExpired } from './utils/sessionExpiry';
import { getThemePreference, storeThemePreference, applyTheme } from './utils/theme';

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
const pathForScreen = (screen) => {
  switch (screen) {
    case 'discovery': return '/find';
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
    return { restaurantId: pathParts[2] };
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

function App() {
  const [user, setUser] = useState(null);
  const [currentScreen, setCurrentScreen] = useState('auth');
  const [preSelectedRestaurant, setPreSelectedRestaurant] = useState(null);
  const [showQuizPrompt, setShowQuizPrompt] = useState(false);
  const [showQuiz, setShowQuiz] = useState(false);
  const [quizAnswerCount, setQuizAnswerCount] = useState(0);
  const [pendingNav, setPendingNav] = useState(null);
  const [userHasPreferences, setUserHasPreferences] = useState(true);
  const [unratedCount, setUnratedCount] = useState(0);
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
  const [anonRestaurantId, setAnonRestaurantId] = useState(null);
  const [anonQuizOpen, setAnonQuizOpen] = useState(false);
  const [showAnonAuth, setShowAnonAuth] = useState(false);
  const [pendingQuizAnswers, setPendingQuizAnswers] = useState(null);
  // Dark mode: 'system' | 'light' | 'dark' (Profile > Appearance).
  const [themePref, setThemePref] = useState(getThemePreference);

  // The address sync below skips its first run: on load the mount effect
  // has already put the screen and the address in step with each other.
  const addressSyncReady = useRef(false);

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
        // Clean up the URL
        window.history.replaceState({}, document.title, '/');
      } else {
        setCurrentScreen(destination?.screen || 'discovery');
      }
    } else {
      // Signed-out visitor: remember where the link was headed so the
      // sign-in below can land them there instead of plain Find Wines.
      const destination = destinationForPath(window.location.pathname);
      setPendingDestination(destination);
      if (destination) {
        try { sessionStorage.setItem(PENDING_DESTINATION_KEY, JSON.stringify(destination)); } catch (e) { /* ignore */ }
      }
      // Phase 1 item 5 (thin H9 slice): a shared-link destination opens
      // that one destination without the phone gate — the linked
      // restaurant's list, or the quiz. Nothing else changes: the full
      // directory and map stay behind sign-in.
      if (destination?.restaurantId) {
        setAnonRestaurantId(destination.restaurantId);
      } else if (destination?.quiz) {
        setAnonQuizOpen(true);
      } else if (destination?.inviteToken) {
        setAnonInviteToken(destination.inviteToken);
      }
    }
  }, []);

  // Keep the address in step with the screen as the user taps around, so
  // a refresh or a bookmark restores the screen they were on.
  useEffect(() => {
    if (!user) return;
    if (!addressSyncReady.current) {
      addressSyncReady.current = true;
      return;
    }
    if (showQuiz) return;
    const target = pathForScreen(currentScreen);
    if (target && window.location.pathname !== target) {
      window.history.pushState({}, document.title, target);
    }
  }, [currentScreen, user, showQuiz]);

  // Browser Back/Forward: reopen the screen the address names.
  useEffect(() => {
    const handlePopState = () => {
      if (!user) return;
      // Same discard protection as the top nav: with quiz answers in
      // progress, stay put and restore the quiz's address.
      if (showQuiz && quizAnswerCount > 0) {
        const current = pathForScreen(currentScreen);
        if (current && window.location.pathname !== current) {
          window.history.replaceState({}, document.title, current);
        }
        return;
      }
      const destination = destinationForPath(window.location.pathname);
      setShowQuiz(false);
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
        window.history.replaceState({}, document.title, '/find');
      } else {
        setCurrentScreen(destination?.screen || 'discovery');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [user, showQuiz, quizAnswerCount, currentScreen]);

  // Check if user has saved preferences
  const checkUserPreferences = async (userId) => {
    try {
      const response = await fetch(`${API_URL}/auth/user/${userId}`, {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
      });
      // Item 5: an expired/invalid token ends the session cleanly instead
      // of leaving the app looking signed in with nothing loading.
      if (handleSessionExpired(response)) return;
      if (response.ok) {
        const userData = await response.json();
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
          if (!tableDestinationRef.current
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
      // Same cleanup as a signed-in restaurant link: the address does
      // not keep the restaurant path once it has been applied.
      window.history.replaceState({}, document.title, '/');
    } else {
      setCurrentScreen(destination?.screen || 'discovery');
    }
    setPendingDestination(null);

    // Phase 1 item 5: if this sign-in came from the shared-link slice,
    // finish what the visitor started. Quiz answers taken while signed
    // out are submitted now so the profile actually saves, and a shared
    // restaurant they were viewing stays selected.
    if (pendingQuizAnswers) {
      const answersToSave = pendingQuizAnswers;
      setPendingQuizAnswers(null);
      fetch(`${API_URL}/auth/quiz/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${userData.token}`
        },
        body: JSON.stringify({ userId: userData.userId, answers: answersToSave })
      })
        .then((res) => {
          if (res.ok) setUserHasPreferences(true);
        })
        .catch(() => {});
    }
    if (anonRestaurantId && !destination?.restaurantId) {
      setPreSelectedRestaurant(anonRestaurantId);
      setCurrentScreen('discovery');
    }
    setAnonRestaurantId(null);
    setAnonQuizOpen(false);
    setShowAnonAuth(false);
  };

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
    if (showQuiz && quizAnswerCount > 0) {
      setPendingNav(() => action);
    } else {
      action();
    }
  };

  const confirmDiscardAndNav = () => {
    const action = pendingNav;
    setPendingNav(null);
    setQuizAnswerCount(0);
    if (action) action();
  };

  const handleQuizComplete = () => {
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
    localStorage.removeItem('sipsyncToken');
    localStorage.removeItem('sipsyncUserId');
    localStorage.removeItem('sipsyncUserName');
    localStorage.removeItem('sipsyncIsPortalAdmin');
    setCurrentScreen('auth');
  };

  const handleMapRestaurantSelect = (restaurantId) => {
    setPreSelectedRestaurant(restaurantId);
    setCurrentScreen('discovery');
  };

  return (
    <div className="App">
      <nav className="navbar">
        <div className="logo-container">
          <img src="/SipSync Logo.png" alt="SipSync" className="logo-image" />
        </div>
        {user && (
          <div className="nav-menu">
            <button
              className={`nav-btn ${!showQuiz && currentScreen === 'discovery' ? 'active' : ''}`}
              onClick={() => guardNav(() => {
                setShowQuiz(false);
                setCurrentScreen('discovery');
                setPreSelectedRestaurant(null);
              })}
            >
              Find Wines
            </button>
            <button
              className={`nav-btn ${!showQuiz && currentScreen === 'map' ? 'active' : ''}`}
              onClick={() => guardNav(() => { setShowQuiz(false); setCurrentScreen('map'); })}
            >
              Map
            </button>
            <button
              className={`nav-btn ${!showQuiz && currentScreen === 'profile' ? 'active' : ''}`}
              onClick={() => guardNav(() => { setShowQuiz(false); setCurrentScreen('profile'); })}
            >
              Profile
            </button>
            {user?.isPortalAdmin && (
              <button
                className={`nav-btn ${!showQuiz && currentScreen === 'admin' ? 'active' : ''}`}
                onClick={() => { setShowQuiz(false); setCurrentScreen('admin'); }}
              >
                Admin
              </button>
            )}
            <button className="nav-btn logout" onClick={handleLogout}>
              Logout
            </button>
          </div>
        )}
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
        {user && unratedCount > 0 && (
          <div
            className="pending-ratings-banner"
            onClick={() => { setCurrentScreen('profile'); setFocusUnrated(true); }}
          >
            {unratedCount} wine{unratedCount !== 1 ? 's' : ''} waiting to be rated — tap to rate
            <span className="pending-ratings-arrow">→</span>
          </div>
        )}
        {!user ? (
          showAnonAuth ? (
            <div>
              <button className="anon-back-btn" onClick={() => setShowAnonAuth(false)}>
                ← Back
              </button>
              <AuthScreen onLogin={handleLogin} />
            </div>
          ) : anonQuizOpen ? (
            <WineQuiz
              user={null}
              anonymous
              onAnonymousResult={(answers) => setPendingQuizAnswers(answers)}
              onSaveProfileRequest={() => setShowAnonAuth(true)}
              onComplete={() => setAnonQuizOpen(false)}
              onProgressChange={handleQuizProgress}
            />
          ) : anonRestaurantId ? (
            <SharedRestaurantView
              restaurantId={anonRestaurantId}
              onTakeQuiz={() => setAnonQuizOpen(true)}
              onSignIn={() => setShowAnonAuth(true)}
            />
          ) : anonInviteToken ? (
            <InviteLanding
              token={anonInviteToken}
              onSignIn={() => setShowAnonAuth(true)}
            />
          ) : (
            <AuthScreen onLogin={handleLogin} />
          )
        ) : showQuiz ? (
          <WineQuiz user={user} onComplete={handleQuizComplete} onProgressChange={handleQuizProgress} />
        ) : currentScreen === 'discovery' ? (
          <PairingDiscovery
            user={user}
            preSelectedRestaurant={preSelectedRestaurant}
            onStartQuiz={() => setShowQuiz(true)}
            tableJoinCode={pendingTableCode}
            onTableJoinHandled={() => setPendingTableCode(null)}
          />
        ) : currentScreen === 'map' ? (
          <RestaurantMap onRestaurantSelect={handleMapRestaurantSelect} />
        ) : currentScreen === 'profile' ? (
          <UserProfile
            user={user}
            themePref={themePref}
            onThemePrefChange={handleThemePrefChange}
            onRetakeQuiz={() => setShowQuiz(true)}
            onUnratedCount={setUnratedCount}
            focusUnrated={focusUnrated}
            onFocusHandled={() => setFocusUnrated(false)}
            inviteToken={pendingInviteToken}
            onInviteHandled={() => setPendingInviteToken(null)}
          />
        ) : currentScreen === 'admin' ? (
          <AdminPortal />
        ) : currentScreen === 'about' ? (
          <AboutPage onBack={() => setCurrentScreen('discovery')} />
        ) : currentScreen === 'privacy' ? (
          <PrivacyPage onBack={() => setCurrentScreen('discovery')} />
        ) : currentScreen === 'terms' ? (
          <TermsPage onBack={() => setCurrentScreen('discovery')} />
        ) : null}
      </main>

      {user && (
        <footer className="app-footer">
          <button className="footer-link" onClick={() => { setShowQuiz(false); setCurrentScreen('about'); }}>About</button>
          <span className="footer-sep">·</span>
          <button className="footer-link" onClick={() => { setShowQuiz(false); setCurrentScreen('privacy'); }}>Privacy</button>
          <span className="footer-sep">·</span>
          <button className="footer-link" onClick={() => { setShowQuiz(false); setCurrentScreen('terms'); }}>Terms</button>
        </footer>
      )}

      {showQuizPrompt && user && (
        <div className="modal-overlay">
          <div className="modal-dialog">
            <h2>Discover Your Wine Profile</h2>
            <p>Take a quick 16-question quiz to find wines tailored to your preferences. It takes about 2-3 minutes!</p>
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

      {/* Hidden during the quiz: on phones the floating button sat on top
          of the quiz's Next button. */}
      {user && !showQuiz && (
        <FeedbackButton
          user={user}
          currentScreen={currentScreen}
        />
      )}
    </div>
  );
}

export default App;
