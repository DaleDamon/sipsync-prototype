import React, { useEffect, useState } from 'react';
import { API_URL } from '../config';
import '../styles/InviteLanding.css';
import { RESTAURANT_COUNT } from '../utils/restaurantCount';

// Phase 2 Friends: the signed-out invite landing. Names the inviter
// (first name only, from the public invite endpoint) and hands off to
// the normal phone gate — connecting itself happens after sign-in, in
// Profile's Friends section.
export default function InviteLanding({ token, onSignIn, onBrowse }) {
  const [inviterName, setInviterName] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_URL}/friends/invite/${token}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('invite not found'))))
      .then((data) => { if (!cancelled) setInviterName(data.inviterFirstName || 'A friend'); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [token]);

  return (
    <div className="invite-landing">
      <div className="invite-card">
        <div className="invite-glass" aria-hidden="true">🍷</div>
        {failed ? (
          <>
            <h2>This invite link doesn't work anymore</h2>
            <p>It may have been reset by the person who sent it. Ask them for a fresh link — or just sign in and start finding wines.</p>
          </>
        ) : (
          <>
            <h2>{inviterName ? `${inviterName} invited you to SipSync` : 'You’re invited to SipSync'}</h2>
            <p>
              SipSync matches your taste to the wine lists at {RESTAURANT_COUNT} Chicago restaurants,
              so the right bottle is an easy call. Connect with {inviterName || 'your friend'} to
              pick bottles together and see each other's saved wines.
            </p>
          </>
        )}
        <button type="button" className="invite-signin-btn" onClick={onSignIn}>
          {failed ? 'Sign in' : 'Sign in to connect'}
        </button>
        <button type="button" className="invite-browse-btn" onClick={onBrowse}>Look around first</button>
        <p className="invite-note">Free — sign in with your phone number, no password.</p>
      </div>
    </div>
  );
}
