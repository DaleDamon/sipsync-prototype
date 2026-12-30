import React, { useState } from 'react';
import '../styles/AuthScreen.css';
import { API_URL } from '../config';
import { PrivacyPage, TermsPage, TERMS_VERSION } from './LegalPages';

// Shown once to people who were already signed in when the Terms changed.
// New sign-ins agree on the sign-in screen instead.
export default function TermsPrompt({ onAgreed, onSignOut }) {
  const [page, setPage] = useState(null); // 'terms' | 'privacy'
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const agree = async () => {
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`${API_URL}/auth/accept-terms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('sipsyncToken')}` },
        body: JSON.stringify({ termsVersion: TERMS_VERSION }),
      });
      if (!response.ok) throw new Error('not saved');
      onAgreed();
    } catch (err) {
      setError("We couldn't save that. Check your connection and try again.");
      setSaving(false);
    }
  };

  const Page = page === 'terms' ? TermsPage : PrivacyPage;
  return (
    <div className="modal-overlay">
      <div className="modal-dialog terms-dialog" role="dialog" aria-modal="true" aria-label="Updated terms">
        {page ? <Page onBack={() => setPage(null)} /> : (
          <>
            <h2>We've updated our terms</h2>
            <p>
              Friends you connect with now see your taste profile and the wines you save,
              including the ones you love. You can remove a friend, or a wine, any time in
              Profile.
            </p>
            <p className="auth-agree">
              By tapping “I agree,” you agree to
              our <button type="button" onClick={() => setPage('terms')}>Terms of Use</button> and
              confirm you're 21 or older. See our <button type="button" onClick={() => setPage('privacy')}>Privacy Policy</button>.
            </p>
            {error && <div className="error-message" role="alert">{error}</div>}
            <div className="modal-actions">
              <button className="modal-btn primary" disabled={saving} onClick={agree}>{saving ? 'Saving...' : 'I agree'}</button>
              <button className="modal-btn secondary" disabled={saving} onClick={onSignOut}>Sign out</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
