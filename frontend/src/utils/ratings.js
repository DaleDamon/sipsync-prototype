// Saved wines worth asking about. Most are saved while still choosing, so the
// question waits until the next day, and stops after two weeks.
const HOUR = 60 * 60 * 1000;
export const winesToRate = (history, now = Date.now()) => (history || []).filter((p) => {
  const age = now - new Date(p.saved_at).getTime();
  return !p.rating && age >= 10 * HOUR && age <= 14 * 24 * HOUR;
});

// Matches start using someone's ratings at the third one (the server decides
// this; see backend/utils/learnedTaste.js).
export const RATINGS_NEEDED = 3;
export const ratingsNote = (history) => {
  const rated = (history || []).filter((p) => p.rating).length;
  if (rated >= RATINGS_NEEDED) return `Your matches use your ${rated} ratings. Every new one sharpens them.`;
  const left = RATINGS_NEEDED - rated;
  return `Rate ${left} ${rated ? 'more ' : ''}${left === 1 ? 'wine' : 'wines'} and your matches start learning what you like.`;
};

// The bottle a table chose. Everyone at the table is asked about it the next
// day, on their own phone, whether or not they saved it.
const PICK_KEY = 'sipsync_table_pick';
// It belongs to the account that was signed in, so the next person on a shared
// phone isn't asked. A guest's has no account, and is asked of whoever is there.
export const keepTablePick = (wine, userId = null) => {
  try {
    const kept = JSON.parse(localStorage.getItem(PICK_KEY) || 'null');
    if (kept?.wine.wineId === wine.wineId && (kept.userId || null) === userId) return;
    localStorage.setItem(PICK_KEY, JSON.stringify({ wine, userId, at: Date.now() }));
  } catch (e) { /* storage blocked: no reminder */ }
};
export const dropTablePick = () => { try { localStorage.removeItem(PICK_KEY); } catch (e) { /* ignore */ } };
export const tablePickToRate = (userId = null, now = Date.now()) => {
  try {
    const kept = JSON.parse(localStorage.getItem(PICK_KEY) || 'null');
    if (kept?.userId && kept.userId !== userId) return null;
    return kept && winesToRate([{ saved_at: kept.at }], now).length ? kept.wine : null;
  } catch (e) { return null; }
};
