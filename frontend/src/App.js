import React, { useState, useEffect } from 'react';
import './App.css';
import AuthScreen from './components/AuthScreen';
import PairingDiscovery from './components/PairingDiscovery';
import Analytics from './components/Analytics';
import RestaurantMap from './components/RestaurantMap';
import QRScanner from './components/QRScanner';
import UserProfile from './components/UserProfile';
import WineQuiz from './components/WineQuiz';
import AdminPortal from './components/AdminPortal';
import FeedbackButton from './components/FeedbackButton';
import { AboutPage, PrivacyPage, TermsPage } from './components/LegalPages';
import { API_URL } from './config';
import { logSession } from './hooks/useEventTracker';

function App() {
  const [user, setUser] = useState(null);
  const [currentScreen, setCurrentScreen] = useState('auth');
  const [showQRScanner, setShowQRScanner] = useState(false);
  const [preSelectedRestaurant, setPreSelectedRestaurant] = useState(null);
  const [showQuizPrompt, setShowQuizPrompt] = useState(false);
  const [showQuiz, setShowQuiz] = useState(false);
  const [userHasPreferences, setUserHasPreferences] = useState(true);
  const [unratedCount, setUnratedCount] = useState(0);
  const [focusUnrated, setFocusUnrated] = useState(false);

  // Check if user is logged in on mount and handle URL routing
  useEffect(() => {
    const token = localStorage.getItem('sipsyncToken');
    const userId = localStorage.getItem('sipsyncUserId');
    if (token && userId) {
      const userData = { userId, token, name: localStorage.getItem('sipsyncUserName') || '', isPortalAdmin: localStorage.getItem('sipsyncIsPortalAdmin') === 'true' };
      setUser(userData);

      // Log session start
      logSession(userId);

      // Check if user has preferences
      checkUserPreferences(userId);

      // Check if there's a restaurant ID in the URL
      const pathParts = window.location.pathname.split('/');
      if (pathParts[1] === 'restaurant' && pathParts[2]) {
        setPreSelectedRestaurant(pathParts[2]);
        setCurrentScreen('discovery');
        // Clean up the URL
        window.history.replaceState({}, document.title, '/');
      } else {
        setCurrentScreen('discovery');
      }
    }
  }, []);

  // Check if user has saved preferences
  const checkUserPreferences = async (userId) => {
    try {
      const response = await fetch(`${API_URL}/auth/user/${userId}`, {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
      });
      if (response.ok) {
        const userData = await response.json();
        if (userData.isPortalAdmin === true) {
          localStorage.setItem('sipsyncIsPortalAdmin', 'true');
          setUser(prev => (prev && !prev.isPortalAdmin ? { ...prev, isPortalAdmin: true } : prev));
        }
        if (!userData.savedPreferences || userData.savedPreferences.length === 0) {
          setUserHasPreferences(false);
          setShowQuizPrompt(true);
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
    checkUserPreferences(userData.userId);
    setCurrentScreen('discovery');
  };

  const handleQuizPromptAccept = () => {
    setShowQuizPrompt(false);
    setShowQuiz(true);
  };

  const handleQuizPromptSkip = () => {
    setShowQuizPrompt(false);
  };

  const handleQuizComplete = () => {
    setShowQuiz(false);
    setUserHasPreferences(true);
    setCurrentScreen('discovery');
    if (user?.userId) localStorage.removeItem(`sipsync_banner_dismissed_${user.userId}`);
  };

  const handleLogout = () => {
    setUser(null);
    localStorage.removeItem('sipsyncToken');
    localStorage.removeItem('sipsyncUserId');
    localStorage.removeItem('sipsyncUserName');
    localStorage.removeItem('sipsyncIsPortalAdmin');
    setCurrentScreen('auth');
  };

  const handleQRScan = (restaurantId) => {
    setPreSelectedRestaurant(restaurantId);
    setShowQRScanner(false);
    setCurrentScreen('discovery');
  };

  const handleMapRestaurantSelect = (restaurantId) => {
    setPreSelectedRestaurant(restaurantId);
    setCurrentScreen('discovery');
  };

  const handleCloseScanner = () => {
    setShowQRScanner(false);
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
              onClick={() => {
                setShowQuiz(false);
                setCurrentScreen('discovery');
                setPreSelectedRestaurant(null);
              }}
            >
              Find Wines
            </button>
            <button
              className={`nav-btn ${!showQuiz && currentScreen === 'map' ? 'active' : ''}`}
              onClick={() => { setShowQuiz(false); setCurrentScreen('map'); }}
            >
              Map
            </button>
            <button
              className={`nav-btn ${!showQuiz && currentScreen === 'analytics' ? 'active' : ''}`}
              onClick={() => { setShowQuiz(false); setCurrentScreen('analytics'); }}
            >
              Community
            </button>
            <button
              className={`nav-btn ${!showQuiz && currentScreen === 'profile' ? 'active' : ''}`}
              onClick={() => { setShowQuiz(false); setCurrentScreen('profile'); }}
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
          <AuthScreen onLogin={handleLogin} />
        ) : showQuiz ? (
          <WineQuiz user={user} onComplete={handleQuizComplete} />
        ) : currentScreen === 'discovery' ? (
          <PairingDiscovery user={user} preSelectedRestaurant={preSelectedRestaurant} onStartQuiz={() => setShowQuiz(true)} />
        ) : currentScreen === 'map' ? (
          <RestaurantMap onRestaurantSelect={handleMapRestaurantSelect} />
        ) : currentScreen === 'analytics' ? (
          <Analytics user={user} />
        ) : currentScreen === 'profile' ? (
          <UserProfile
            user={user}
            onRetakeQuiz={() => setShowQuiz(true)}
            onUnratedCount={setUnratedCount}
            focusUnrated={focusUnrated}
            onFocusHandled={() => setFocusUnrated(false)}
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
            <p>Take a quick 15-question quiz to find wines tailored to your preferences. It takes about 2-3 minutes!</p>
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

      {showQRScanner && user && (
        <QRScanner onScan={handleQRScan} onClose={handleCloseScanner} />
      )}

      {user && (
        <FeedbackButton
          user={user}
          currentScreen={showQuiz ? 'quiz' : currentScreen}
        />
      )}
    </div>
  );
}

export default App;
