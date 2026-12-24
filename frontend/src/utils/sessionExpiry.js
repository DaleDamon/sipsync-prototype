// Phase 0 Batch 1 (item 5): shared expired-session handling.
//
// Until then, nothing in the frontend
// reacted to an auth rejection: an expired token left the app looking
// signed in while every personal-data load silently failed. Any 401/403
// from a user-data endpoint now clears the stored session, remembers a
// plain-language reason across the reload, and returns the app to the
// sign-in screen (App restores no user when the token keys are gone).

import { API_URL } from '../config';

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

// Called when the app opens. The server swaps the stored sign-in for a
// fresh one at most once a day, so people who keep using SipSync are never
// asked for another code. Offline or a server hiccup changes nothing; an
// ended sign-in, or a deleted account, signs this device out.
export async function renewSession() {
  const token = localStorage.getItem('sipsyncToken');
  if (!token) return;
  try {
    const response = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` },
    });
    // The account was deleted, perhaps from another device.
    if (response.status === 401 && localStorage.getItem('sipsyncToken') === token) {
      handleSessionExpired(response);
      return;
    }
    if (!response.ok) return;
    const data = await response.json();
    // Signed out, or in as someone else, while this was on its way: leave it.
    if (data.token && localStorage.getItem('sipsyncToken') === token) {
      localStorage.setItem('sipsyncToken', data.token);
    }
  } catch (_) { /* try again next time */ }
}
