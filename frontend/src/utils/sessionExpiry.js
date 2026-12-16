// Phase 0 Batch 1 (item 5): shared expired-session handling.
//
// User tokens last 30 days and, until now, nothing in the frontend
// reacted to an auth rejection: an expired token left the app looking
// signed in while every personal-data load silently failed. Any 401/403
// from a user-data endpoint now clears the stored session, remembers a
// plain-language reason across the reload, and returns the app to the
// sign-in screen (App restores no user when the token keys are gone).

export const SIGNED_OUT_MESSAGE = "You've been signed out — sign in again to see your wines.";

const MESSAGE_KEY = 'sipsyncSignedOutMessage';

// Returns true when the response was an auth rejection and the
// sign-out flow has been started (callers should stop processing).
export function handleSessionExpired(response) {
  if (!response || (response.status !== 401 && response.status !== 403)) return false;
  localStorage.removeItem('sipsyncToken');
  localStorage.removeItem('sipsyncUserId');
  localStorage.removeItem('sipsyncUserName');
  localStorage.removeItem('sipsyncIsPortalAdmin');
  try {
    sessionStorage.setItem(MESSAGE_KEY, SIGNED_OUT_MESSAGE);
  } catch (_) { /* sessionStorage unavailable — the sign-out still applies */ }
  window.location.reload();
  return true;
}

// Read-and-clear the stored sign-out reason (used once by AuthScreen).
export function takeSignedOutMessage() {
  try {
    const msg = sessionStorage.getItem(MESSAGE_KEY);
    if (msg) sessionStorage.removeItem(MESSAGE_KEY);
    return msg;
  } catch (_) {
    return null;
  }
}
