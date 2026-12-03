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

export function useEventTracker(userId) {
  const trackEvent = useCallback((eventType, extra = {}) => {
    if (!userId) return;
    fetch(`${API_URL}/analytics/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId,
      sessionId,
      platform: /Mobi|Android/i.test(navigator.userAgent) ? 'mobile-web' : 'web',
    }),
  }).catch(err => console.warn('[analytics] failed to log session:', err));

  if (sessionEndListenerRegistered) return;
  sessionEndListenerRegistered = true;

  // Fire session_end with duration when user leaves or tabs away
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && currentSession) {
      const durationMs = Date.now() - currentSession.startTime;
      navigator.sendBeacon(
        `${API_URL}/analytics/session-end`,
        new Blob(
          [JSON.stringify({ userId: currentSession.userId, sessionId: currentSession.sessionId, durationMs })],
          { type: 'application/json' }
        )
      );
    }
  });
}
