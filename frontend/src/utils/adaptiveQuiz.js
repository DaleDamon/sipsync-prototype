// Adaptive wine quiz (2026-12-18).
//
// The wine-type question comes first and acts as a filter: Red or White
// narrows the result to that type's four profiles, Sparkling or Dessert
// decides it outright, "Not sure" keeps all ten. After that the quiz asks
// whichever remaining question carries the most points for the profiles
// that can still win, and stops as soon as no other profile can catch the
// leader, or after MAX_QUESTIONS.
//
// Without the cap the stop is exact: the result is always what the server
// would give for all 16 answers with the same wine-type filter. The cap
// trades about one point of accuracy for never asking more than 12
// (simulated on 20,000 answer sets, see the PR description).
//
// Answers are kept by original question index (0-15), with undefined for
// questions not asked, so the server scores them with the same matrix.

import { QUIZ_PROFILES, SCORING_MATRIX } from './quizMatrix';

export const WINE_TYPE_Q = 15;
export const MAX_QUESTIONS = 12;
// If the top two are still level on points at the cap, ask up to this
// many tiebreaker questions rather than let the list order decide.
export const TIEBREAK_EXTRA = 2;

const TYPE_BY_ANSWER = { 0: 'red', 1: 'white', 2: 'sparkling', 3: 'dessert' };
const IDS = QUIZ_PROFILES.map(p => p.id);
const TYPE_OF = Object.fromEntries(QUIZ_PROFILES.map(p => [p.id, p.wineType]));

// maxGain[q][id]: the most points profile `id` can get from question q.
const maxGain = SCORING_MATRIX.map(question => {
  const gain = Object.fromEntries(IDS.map(id => [id, 0]));
  Object.values(question).forEach(entries =>
    entries.forEach(({ id, points }) => { gain[id] = Math.max(gain[id], points); })
  );
  return gain;
});

const isAnswered = a => a !== undefined && a !== null;

function candidatesFor(answers) {
  const type = TYPE_BY_ANSWER[answers[WINE_TYPE_Q]];
  return type ? IDS.filter(id => TYPE_OF[id] === type) : IDS;
}

function tally(answers) {
  const s = {}, strong = {}, mid = {};
  IDS.forEach(id => { s[id] = 0; strong[id] = 0; mid[id] = 0; });
  answers.forEach((a, q) => {
    if (!isAnswered(a)) return;
    (SCORING_MATRIX[q][a] || []).forEach(({ id, points }) => {
      s[id] += points;
      if (points === 3) strong[id] += 1;
      else if (points === 2) mid[id] += 1;
    });
  });
  return { s, strong, mid };
}

// Same tie-break as the server: points, then 3-point hits, then 2-point
// hits, then profile order.
function leader(t, cands) {
  let best = null, bestKey = null;
  for (const id of cands) {
    const k = [t.s[id], t.strong[id], t.mid[id]];
    if (!bestKey || k[0] > bestKey[0] ||
        (k[0] === bestKey[0] && (k[1] > bestKey[1] || (k[1] === bestKey[1] && k[2] > bestKey[2])))) {
      bestKey = k; best = id;
    }
  }
  return best;
}

// Profiles that could still reach (or tie) the leader's current score.
function contenders(t, remaining, cands) {
  const lead = Math.max(...cands.map(id => t.s[id]));
  return cands.filter(id => t.s[id] + remaining.reduce((sum, q) => sum + maxGain[q][id], 0) >= lead);
}

// Decide what happens after the current answers.
// Returns { done: true, profileId, asked } or
//         { done: false, next, asked, maxLeft } where maxLeft counts the
// next question and is an upper bound (the quiz often ends sooner).
export function nextStep(answers) {
  if (!isAnswered(answers[WINE_TYPE_Q])) {
    return { done: false, next: WINE_TYPE_Q, asked: 0, maxLeft: MAX_QUESTIONS };
  }
  const asked = answers.filter(isAnswered).length;
  const cands = candidatesFor(answers);
  const t = tally(answers);
  const remaining = SCORING_MATRIX.map((_, q) => q).filter(q => !isAnswered(answers[q]));

  if (cands.length === 1) return { done: true, profileId: cands[0], asked };
  const C = contenders(t, remaining, cands);
  if (C.length === 1) return { done: true, profileId: C[0], asked };
  if (remaining.length === 0) {
    return { done: true, profileId: leader(t, cands), asked };
  }
  if (asked >= MAX_QUESTIONS) {
    // Tiebreaker (2026-12-20): most points ties at the cap were settled
    // by list order alone (so Tannin Titan won every exact red tie). When
    // the leaders are level, ask the question that best separates just
    // them, up to TIEBREAK_EXTRA times. Ties that survive are shown to the
    // guest as a split on the result card, not as a win.
    const top = Math.max(...cands.map(id => t.s[id]));
    const tied = cands.filter(id => t.s[id] === top);
    const separating = remaining.filter(q => tied.some(id => maxGain[q][id] > 0));
    if (tied.length < 2 || asked >= MAX_QUESTIONS + TIEBREAK_EXTRA || separating.length === 0) {
      return { done: true, profileId: leader(t, cands), asked };
    }
    let next = separating[0], bestValue = -1;
    for (const q of separating) {
      const gains = tied.map(id => maxGain[q][id]);
      // Prefer questions that give the tied profiles different amounts.
      const value = Math.max(...gains) - Math.min(...gains) + gains.reduce((a, b) => a + b, 0) / 10;
      if (value > bestValue) { bestValue = value; next = q; }
    }
    return { done: false, next, asked, maxLeft: MAX_QUESTIONS + TIEBREAK_EXTRA - asked, tiebreaker: true };
  }

  let next = remaining[0], bestValue = -1;
  for (const q of remaining) {
    const value = C.reduce((sum, id) => sum + maxGain[q][id], 0);
    if (value > bestValue) { bestValue = value; next = q; }
  }
  // Questions that give any points to a remaining contender, capped.
  const useful = remaining.filter(q => C.some(id => maxGain[q][id] > 0)).length;
  return { done: false, next, asked, maxLeft: Math.max(1, Math.min(MAX_QUESTIONS - asked, useful)) };
}

// The 16-slot array the server expects: unasked questions are null.
export function toSubmission(answers) {
  return Array.from({ length: SCORING_MATRIX.length }, (_, q) => (isAnswered(answers[q]) ? answers[q] : null));
}

// Result-card "Your top 3" (2026-12-20). Ranks the profiles that were in
// the running (the stated wine type's, or all ten for "Not sure") by the
// points the asked questions gave them, with the server's tie-break.
// `pct` is each profile's points as a share of the winner's. Runner-ups
// are scored only on the questions actually asked, because the quiz
// stops once the winner can't be caught, so this reads as "how close
// they got", not a full score. `winnerId` (the server's answer) is kept
// first even if a stale client copy ever disagreed.
export function rankProfiles(answers, winnerId, limit = 3) {
  const cands = candidatesFor(answers);
  const t = tally(answers);
  const better = (a, b) => (t.s[a] - t.s[b]) || (t.strong[a] - t.strong[b]) || (t.mid[a] - t.mid[b]) || (IDS.indexOf(b) - IDS.indexOf(a));
  const order = [...cands].sort((a, b) => better(b, a));
  if (winnerId && order.includes(winnerId)) {
    order.splice(order.indexOf(winnerId), 1);
    order.unshift(winnerId);
  }
  const top = t.s[order[0]] || 0;
  return order.slice(0, limit).map((id, i) => ({
    id,
    points: t.s[id],
    pct: top > 0 ? Math.round((100 * t.s[id]) / top) : 0,
    closeSecond: i === 1 && top - t.s[id] <= 2,
    // Level with the winner on points, 3-point and 2-point answers: the
    // server's choice between them came down to list order.
    exactTie: i > 0 && t.s[id] === t.s[order[0]] && t.strong[id] === t.strong[order[0]] && t.mid[id] === t.mid[order[0]],
  }));
}

// For one-tap results (Sparkling, Dessert) there is nothing to rank, so
// the card shows the profiles closest in taste instead: smallest
// distance across acidity, tannins, body and sweetness (0-100 scales).
export function closestProfiles(profileId, limit = 2) {
  const dims = p => p.dimensions || {};
  const me = QUIZ_PROFILES.find(p => p.id === profileId);
  if (!me) return [];
  const keys = ['acidity', 'tannins', 'body', 'sweetness'];
  return QUIZ_PROFILES
    .filter(p => p.id !== profileId)
    .map(p => ({ id: p.id, d: Math.sqrt(keys.reduce((sum, k) => sum + ((dims(p)[k] || 0) - (dims(me)[k] || 0)) ** 2, 0)) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, limit)
    .map(({ id }) => ({ id }));
}
