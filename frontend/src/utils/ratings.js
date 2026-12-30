// Saved wines worth asking about. Most are saved while still choosing, so the
// question waits until the next day, and stops after two weeks.
const HOUR = 60 * 60 * 1000;
export const winesToRate = (history, now = Date.now()) => (history || []).filter((p) => {
  const age = now - new Date(p.saved_at).getTime();
  return !p.rating && age >= 10 * HOUR && age <= 14 * 24 * HOUR;
});
