import React, { useState } from 'react';
import '../styles/AuthScreen.css';
import { API_URL } from '../config';
import { PrivacyPage } from './LegalPages';
import { takeSignedOutMessage } from '../utils/sessionExpiry';

// title/subtitle: the soft gate opens this screen in context ("Link your
// number to keep this wine"); with neither, it is the plain sign-in.
function AuthScreen({ onLogin, title, subtitle }) {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  // Item 5: if we arrived here via an expired session, say so plainly.
  const [error, setError] = useState(() => takeSignedOutMessage() || '');
  const [showPrivacy, setShowPrivacy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber, name }),
      });

      const data = await response.json();

      if (response.ok) {
        onLogin({
          userId: data.userId,
          phoneNumber: data.phoneNumber,
          isPortalAdmin: data.isPortalAdmin || false,
          token: data.token,
          name: data.name || name,
        });
      } else {
        setError(data.error || "That sign-in didn't go through — check the number and try again.");
      }
    } catch (err) {
      setError("That sign-in didn't go through — check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  if (showPrivacy) {
    return (
      <div className="auth-container">
        <PrivacyPage onBack={() => setShowPrivacy(false)} />
      </div>
    );
  }

  return (
    <div className="auth-container">
      <div className="auth-card">
        <h2>{title || 'Welcome to SipSync'}</h2>
        <p className="subtitle">{subtitle || 'Find your perfect wine pairing'}</p>

        {error && <div className="error-message">{error}</div>}

        <form onSubmit={handleSubmit}>
          <input
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            placeholder="Phone number (e.g., 3125550123)"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            required
          />
          <p className="auth-explainer">
            Used only to sign you in and save your wines. No marketing texts, ever.
          </p>
          <input
            type="text"
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" disabled={loading}>
            {loading ? 'Signing in...' : 'Get Started'}
          </button>
        </form>

        <p className="auth-disclosure">
          Wine lists are compiled from restaurants' published menus and checked
          periodically. Prices may vary at the restaurant. SipSync isn't affiliated
          with the restaurants listed.
        </p>
        <button type="button" className="auth-privacy-link" onClick={() => setShowPrivacy(true)}>
          Privacy Policy
        </button>
      </div>
    </div>
  );
}

export default AuthScreen;
