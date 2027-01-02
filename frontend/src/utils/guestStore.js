// Soft gate: what a signed-out visitor does is kept on this device only,
// and moves into the account the moment they link a phone number.
// Nothing here is ever sent to the server while the visitor is a guest.
import { API_URL } from '../config';
import { logUserEvent } from '../hooks/useEventTracker';

const SAVES_KEY = 'sipsync_guest_saves';
const QUIZ_KEY = 'sipsync_guest_quiz';

const read = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
};

const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full or blocked */ }
};

// Saved wines: the same payload /pairings/save-pairing takes, minus userId.
export const getGuestSaves = () => read(SAVES_KEY, []);

// Returns true when the wine was already saved on this device.
export const addGuestSave = (payload) => {
  const saves = getGuestSaves();
  const exists = saves.some(
    (s) => s.wineId === payload.wineId && s.restaurantId === payload.restaurantId
  );
  if (!exists) write(SAVES_KEY, [...saves, { ...payload, savedAt: Date.now() }]);
  return exists;
};

// Quiz: the 16 answers (to submit after sign-in) and the scored result
// (to apply the taste profile right away while browsing as a guest).
export const getGuestQuiz = () => read(QUIZ_KEY, null);
export const setGuestQuiz = (answers, result) => write(QUIZ_KEY, { answers, result, takenAt: Date.now() });

export const hasGuestData = () => getGuestSaves().length > 0 || !!getGuestQuiz();

// Called once right after sign-in. Each item is removed only after the
// server accepts it, so a failed request leaves it on the device for the
// next sign-in instead of losing it.
export const migrateGuestData = async ({ userId, token }) => {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const result = { savesMoved: 0, quizMoved: false };

  const quiz = getGuestQuiz();
  if (quiz && Array.isArray(quiz.answers)) {
    try {
      const res = await fetch(`${API_URL}/auth/quiz/submit`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ userId, answers: quiz.answers }),
      });
      if (res.ok) {
        localStorage.removeItem(QUIZ_KEY);
        result.quizMoved = true;
      }
    } catch (e) { /* keep it for next time */ }
  }

  const remaining = [];
  for (const save of getGuestSaves()) {
    try {
      const { savedAt, ...payload } = save;
      const res = await fetch(`${API_URL}/pairings/save-pairing`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...payload, userId }),
      });
      if (res.ok) {
        result.savesMoved += 1;
        // Now it is a save, so now it counts as one.
        const { alreadySaved } = await res.json().catch(() => ({}));
        if (!alreadySaved) logUserEvent(userId, 'wine_saved', { wineId: payload.wineId, restaurantId: payload.restaurantId, wineName: payload.wineName }, headers);
      } else remaining.push(save);
    } catch (e) {
      remaining.push(save);
    }
  }
  if (remaining.length) write(SAVES_KEY, remaining);
  else localStorage.removeItem(SAVES_KEY);

  return result;
};
