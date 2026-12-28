import { API_URL } from '../config';

// Tells us when the app breaks on someone's phone: the error, the kind of
// screen and the browser. No account, visitor ID or full address is sent.
// Lost connections, browser add-ons and harmless browser notices are skipped.
const NOT_OURS = /^(failed to fetch|load failed|networkerror.*|network error|the network connection was lost\.?|cancelled|script error\.?|resizeobserver loop.*)$/i;
const MAX_PER_VISIT = 5;
const sent = new Set();

export function reportCrash(error, kind) {
  try {
    const message = String(error?.message || error || '').slice(0, 300);
    const stack = String(error?.stack || '');
    if (!message || NOT_OURS.test(message.trim()) || error?.name === 'AbortError') return;
    if (/-extension:\/\//.test(stack) || navigator.webdriver) return;
    if (sent.has(message) || sent.size >= MAX_PER_VISIT) return;
    sent.add(message);
    fetch(`${API_URL}/analytics/crash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        kind,
        message,
        stack: stack.split('\n').slice(0, 5).join('\n').slice(0, 1000),
        screen: window.location.pathname.split('/')[1] || 'home',
      }),
    }).catch(() => {});
  } catch (e) { /* reporting a crash must never cause one */ }
}

export function watchForCrashes() {
  window.addEventListener('error', (e) => { if (e.error || e.message) reportCrash(e.error || e.message, 'background'); });
  window.addEventListener('unhandledrejection', (e) => reportCrash(e.reason, 'background'));
}
