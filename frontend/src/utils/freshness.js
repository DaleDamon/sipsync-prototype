// Shared freshness helpers (Phase 1.3 trust layer).
// The stamp is the last menu sync: the latest upload, or the latest check
// that found the published menu unchanged, whichever is newer. A list
// counts as stale when its last sync is more than STALE_DAYS old —
// threshold chosen by Dale, 2026-12-02.
export const STALE_DAYS = 30;

export function formatListDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function isStaleList(iso) {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  if (isNaN(t)) return false;
  return Date.now() - t > STALE_DAYS * 24 * 60 * 60 * 1000;
}
