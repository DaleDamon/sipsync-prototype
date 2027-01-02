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

// Soft gate measurement: signed-out visitors log a fixed set of events
// against a random id kept on their device (no phone, name or location).
// The backend rejects any event type not on its own list too.
const GUEST_EVENT_TYPES = new Set([
  'visit',
  'restaurant_view',
  'pairing_result_viewed',
  'server_card_opened',
  'server_card_helpful',
  'quiz_started',
  'quiz_completed',
  'guest_wine_saved',
  'signin_prompt_shown',
  'binnys_click',
  'wine_search',
  'table_joined',
  'content_shared',
]);
const VISITOR_KEY = 'sipsync_visitor_id';

export function getVisitorId() {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch (e) {
    return null;
  }
}

// Nothing is counted until someone touches, clicks, scrolls or types. Bots
// open page after page without doing any of that, and once made up most of a
// day's visitors. Events wait here until then; scrolling is read from the
// finger or wheel because the app also scrolls by itself.
const PRESENT_KEY = 'sipsync_person_here';
const SIGNS_OF_LIFE = ['pointerdown', 'touchstart', 'wheel', 'keydown'];
const waiting = [];
let visitWaiting = false;
let personHere = false;
try { personHere = sessionStorage.getItem(PRESENT_KEY) === '1'; } catch (e) { /* storage blocked */ }
const onSignOfLife = () => {
  personHere = true;
  try { sessionStorage.setItem(PRESENT_KEY, '1'); } catch (e) { /* storage blocked */ }
  SIGNS_OF_LIFE.forEach((type) => window.removeEventListener(type, onSignOfLife, true));
  waiting.splice(0).forEach((send) => send());
};
if (!personHere) SIGNS_OF_LIFE.forEach((type) => window.addEventListener(type, onSignOfLife, { capture: true, passive: true }));

// A device that has used the admin portal, or a team member's account, is ours
// and is left out of the visitor numbers.
const TEAM_KEY = 'sipsync_team_device';
const isTeamDevice = () => {
  if (localStorage.getItem('sipsyncAdminToken')) localStorage.setItem(TEAM_KEY, '1');
  return localStorage.getItem(TEAM_KEY) === '1';
};

export function trackGuestEvent(eventType, extra = {}) {
  if (!GUEST_EVENT_TYPES.has(eventType) || navigator.webdriver) return;
  if (personHere) sendGuestEvent(eventType, extra);
  else waiting.push(() => sendGuestEvent(eventType, extra));
}

function sendGuestEvent(eventType, extra) {
  const visitorId = getVisitorId();
  if (!visitorId || isTeamDevice()) return;
  if (eventType === 'visit') {
    visitWaiting = false;
    sessionStorage.setItem('sipsync_visit_logged', '1');
  }
  fetch(`${API_URL}/analytics/guest-event`, {
    method: 'POST',
    // A signed-in visit carries the account's token so the team's own can be left out.
    headers: eventType === 'visit' ? authHeaders() : { 'Content-Type': 'application/json' },
    keepalive: true,
    body: JSON.stringify({
      visitorId,
      eventType,
      sessionId: getSessionId(),
      restaurantId: extra.restaurantId || null,
      context: extra.context || null,
      shareType: extra.shareType || null,
      ...(eventType === 'visit' ? extra : {}),
    }),
  }).then(async (res) => {
    if (eventType === 'visit' && res.ok && (await res.json()).team) localStorage.setItem(TEAM_KEY, '1');
  }).catch(err => console.warn(`[analytics] failed to log guest ${eventType}:`, err));
}

// Where this visit came from: a tag in the link (?utm_source=instagram) or,
// without one, the site it was opened from. Only the site's name is kept.
const SITE_NAMES = { ig: 'instagram', fb: 'facebook', 't.co': 'x', 'twitter.com': 'x', twitter: 'x' };
const OWN_SITES = /(^|\.)(sipsync\.tech|sipsync\.onrender\.com|sipsync-b400e\.web\.app|localhost)$/;
const KNOWN_SITES = /^((google|bing|yahoo|duckduckgo)\..+|(instagram|facebook|linkedin|reddit|tiktok|threads|youtube)\.(com|net))$/;
export function visitSource(search, referrer) {
  const params = new URLSearchParams(search || '');
  const clean = (v) => (v || '').trim().toLowerCase().replace(/[^\w .+-]/g, '').slice(0, 60);
  let source = clean(params.get('utm_source'));
  if (!source && referrer) {
    try {
      const host = new URL(referrer).hostname.toLowerCase().replace(/^(www|l|lm|m|out)\./, '');
      if (!OWN_SITES.test(host)) source = KNOWN_SITES.test(host) ? host.split('.')[0] : host;
    } catch (e) { /* not an address */ }
  }
  return {
    source: SITE_NAMES[source] || source || null,
    medium: clean(params.get('utm_medium')) || null,
    campaign: clean(params.get('utm_campaign')) || null,
  };
}

// Read when the page opens: the app rewrites the address soon after.
const landing = { search: window.location.search, referrer: document.referrer };

// One visit per browser tab, signed in or not. The tab is marked when the
// visit is sent, so reloading before the first touch doesn't lose it.
export function logVisit() {
  try {
    if (visitWaiting || sessionStorage.getItem('sipsync_visit_logged')) return;
    visitWaiting = true;
    trackGuestEvent('visit', {
      ...visitSource(landing.search, landing.referrer),
      signedIn: !!localStorage.getItem('sipsyncToken'),
    });
  } catch (e) { /* storage blocked: the visit isn't counted */ }
}

// Right after sign-in: tie this device's visitor id to the account so the
// guest funnel can count who went on to link a number. Fire-and-forget.
export function linkVisitor(userId, token) {
  const visitorId = getVisitorId();
  if (!visitorId || !userId || !token) return;
  fetch(`${API_URL}/analytics/link-visitor`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ userId, visitorId }),
  }).catch(err => console.warn('[analytics] failed to link visitor:', err));
}

export function logUserEvent(userId, eventType, extra = {}, headers = authHeaders()) {
  fetch(`${API_URL}/analytics/event`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ userId, eventType, sessionId: getSessionId(), ...extra }),
    // Batch B: failures are logged, not silently swallowed — a broken
    // analytics pipeline should be visible in the console, not read as
    // zero engagement.
  }).catch(err => console.warn(`[analytics] failed to log ${eventType}:`, err));
}

export function useEventTracker(userId) {
  const trackEvent = useCallback((eventType, extra = {}) => {
    if (userId) logUserEvent(userId, eventType, extra);
    else trackGuestEvent(eventType, extra);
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
