import { useCallback } from 'react';
import { API_URL } from '../config';

function getSessionId() {
  let id = sessionStorage.getItem('sipsync_session');
  if (!id) {
    id = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
    sessionStorage.setItem('sipsync_session', id);
  }
  return id;
}

// Phase 0 Batch 1 (item 2): the analytics write endpoints now require a
// valid user token (backend userAuth also checks the token owner matches
// the userId in the body). Every sender attaches the stored token.
function authHeaders() {
  const token = localStorage.getItem('sipsyncToken');
  return token
    ? { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

export function useEventTracker(userId) {
  const trackEvent = useCallback((eventType, extra = {}) => {
    if (!userId) return;
    fetch(`${API_URL}/analytics/event`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ userId, eventType, sessionId: getSessionId(), ...extra }),
      // Batch B: failures are logged, not silently swallowed — a broken
      // analytics pipeline should be visible in the console, not read as
      // zero engagement.
    }).catch(err => console.warn(`[analytics] failed to log ${eventType}:`, err));
  }, [userId]);

  return { trackEvent };
}

// Batch B: logSession used to stack one visibilitychange listener per
// call (App calls it on restore and on login), so session_end beacons
// multiplied across repeat logins. The listener now registers exactly
// once and reads the CURRENT session from this holder at fire time.
let currentSession = null;
let sessionEndListenerRegistered = false;

export function logSession(userId) {
  if (!userId) return;
  const sessionId = getSessionId();
  const startTime = Date.now();
  sessionStorage.setItem('sipsync_session_start', startTime);
  currentSession = { userId, sessionId, startTime };

  fetch(`${API_URL}/analytics/session`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      userId,
      sessionId,
      platform: /Mobi|Android/i.test(navigator.userAgent) ? 'mobile-web' : 'web',
    }),
  }).catch(err => console.warn('[analytics] failed to log session:', err));

  if (sessionEndListenerRegistered) return;
  sessionEndListenerRegistered = true;

  // Fire session_end with duration when user leaves or tabs away.
  // Phase 0 Batch 1 (item 2): this used navigator.sendBeacon, which cannot
  // set an Authorization header; the endpoint now requires one, so it
  // switches to fetch with keepalive — same payload, still delivered
  // while the page is unloading.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && currentSession) {
      const durationMs = Date.now() - currentSession.startTime;
      fetch(`${API_URL}/analytics/session-end`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ userId: currentSession.userId, sessionId: currentSession.sessionId, durationMs }),
        keepalive: true,
      }).catch(err => console.warn('[analytics] failed to log session end:', err));
    }
  });
}
