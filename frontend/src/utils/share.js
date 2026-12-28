import { restaurantPath } from './links';

// Phase 1 item 5: share through the phone's native share sheet when the
// browser offers one, with a clipboard fallback. Returns what happened
// ('shared' | 'copied' | 'cancelled' | 'failed') so callers can react.
// The .html address is the page that carries the restaurant's own preview
// (scripts/restaurantPages.js). The app opens it as /restaurant/<id>.
// Shared links carry a label, so the people they bring show up in "Where
// Visitors Came From" as "shared" and not as "direct".
export const sharedLink = (url, kind) => `${url}?utm_source=shared&utm_campaign=${kind}`;
export const restaurantLink = (restaurantId, kind = 'restaurant') => sharedLink(`https://sipsync.tech${restaurantPath(restaurantId)}`, kind);
export const wasShared = (outcome) => outcome === 'shared' || outcome === 'copied';

export async function shareContent({ title, text, url }) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled';
      // fall through to clipboard
    }
  }
  try {
    await navigator.clipboard.writeText(url ? `${text}\n${url}` : text);
    return 'copied';
  } catch (e) {
    return 'failed';
  }
}
