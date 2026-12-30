// Quiz profiles and scoring matrix — the single source of truth.
// The frontend keeps a generated copy in frontend/src/utils/quizMatrix.js
// so the adaptive quiz can choose questions without a network round trip.
// After editing this file run: node backend/scripts/sync-quiz-matrix.js

// Quiz profiles and scoring matrix. Hoisted out of the /quiz/submit
// handler (Phase 1 item 5) so the anonymous /quiz/score route scores
// with exactly the same data — one source of truth, never a copy.
// Define the 10 profiles with their metadata
const profiles = [
  {
    id: 'full-bodied-red-enthusiast',
    name: 'Tannin Titan',
    style: 'Full-bodied red',
    wineType: 'red',
    dimensions: { acidity: 45, tannins: 90, body: 90, sweetness: 15, intensity: 75 },
    characteristics: {
      acidity: 'medium',
      tannins: 'high',
      bodyWeight: 'full',
      sweetness: 'dry',
      flavorNotes: ['oak', 'cherry']
    }
  },
  {
    id: 'medium-bodied-red-aficionado',
    name: 'Mellow Merlot',
    style: 'Medium-bodied red',
    wineType: 'red',
    dimensions: { acidity: 60, tannins: 30, body: 45, sweetness: 15, intensity: 60 },
    characteristics: {
      acidity: 'medium',
      tannins: 'low',
      bodyWeight: 'medium',
      sweetness: 'dry',
      flavorNotes: ['cherry', 'berry', 'vanilla']
    }
  },
  {
    id: 'spiced-red-connoisseur',
    name: 'Spice and Sizzle',
    style: 'Spiced red',
    wineType: 'red',
    dimensions: { acidity: 45, tannins: 75, body: 90, sweetness: 15, intensity: 75 },
    characteristics: {
      acidity: 'medium',
      tannins: 'medium',
      bodyWeight: 'full',
      sweetness: 'dry',
      flavorNotes: ['spice', 'cherry']
    }
  },
  {
    id: 'light-bodied-red-devotee',
    name: 'Beaujolais Breeze',
    style: 'Light-bodied red',
    wineType: 'red',
    dimensions: { acidity: 60, tannins: 30, body: 30, sweetness: 15, intensity: 45 },
    characteristics: {
      acidity: 'medium',
      tannins: 'low',
      bodyWeight: 'light',
      sweetness: 'dry',
      flavorNotes: ['berry', 'earthy']
    }
  },
  {
    id: 'crisp-acidic-white-enthusiast',
    name: 'Zest Blanc',
    style: 'Crisp & acidic white',
    wineType: 'white',
    dimensions: { acidity: 90, tannins: 15, body: 30, sweetness: 15, intensity: 75 },
    characteristics: {
      acidity: 'high',
      tannins: 'low',
      bodyWeight: 'light',
      sweetness: 'dry',
      flavorNotes: ['citrus', 'floral']
    }
  },
  {
    id: 'full-bodied-white-aficionado',
    name: 'Oak & Butter',
    style: 'Full-bodied white',
    wineType: 'white',
    dimensions: { acidity: 45, tannins: 15, body: 90, sweetness: 15, intensity: 75 },
    characteristics: {
      acidity: 'medium',
      tannins: 'low',
      bodyWeight: 'full',
      sweetness: 'dry',
      flavorNotes: ['oak', 'vanilla', 'butter']
    }
  },
  {
    id: 'aromatic-white-connoisseur',
    name: 'Riesling Rhapsody',
    style: 'Aromatic white',
    wineType: 'white',
    dimensions: { acidity: 75, tannins: 15, body: 45, sweetness: 60, intensity: 60 },
    characteristics: {
      acidity: 'high',
      tannins: 'low',
      bodyWeight: 'medium',
      sweetness: 'medium',
      flavorNotes: ['floral', 'honey']
    }
  },
  {
    id: 'fruit-forward-white-devotee',
    name: 'Chenin Charmer',
    style: 'Fruit-forward white',
    wineType: 'white',
    dimensions: { acidity: 45, tannins: 15, body: 45, sweetness: 15, intensity: 45 },
    characteristics: {
      acidity: 'medium',
      tannins: 'low',
      bodyWeight: 'medium',
      sweetness: 'dry',
      flavorNotes: ['pear', 'tropical']
    }
  },
  {
    id: 'sparkling-wine-enthusiast',
    name: 'Brut Force',
    style: 'Sparkling',
    wineType: 'sparkling',
    dimensions: { acidity: 75, tannins: 15, body: 30, sweetness: 15, intensity: 45 },
    characteristics: {
      acidity: 'high',
      tannins: 'low',
      bodyWeight: 'light',
      sweetness: 'dry',
      flavorNotes: ['citrus', 'floral']
    }
  },
  {
    id: 'dessert-wine-aficionado',
    name: 'Sweet Finish',
    style: 'Dessert wine',
    wineType: 'dessert',
    dimensions: { acidity: 30, tannins: 30, body: 60, sweetness: 90, intensity: 75 },
    characteristics: {
      acidity: 'low',
      tannins: 'low',
      bodyWeight: 'medium',
      sweetness: 'sweet',
      flavorNotes: ['berry', 'vanilla']
    }
  }
];

// Scoring matrix V5: Variable points (1/2/3) to reduce ties and create score differentiation
// Strong correlations get 3 points, standard get 2, weak get 1
// Core profiles: 13-14 max points | Rare profiles (SPK, DST): 10 max points
// This increases score granularity from 7 values (0-12) to 25+ possible values
const scoringMatrix = [
  // Q1: Coffee (Black/Strong → Sweet/Skip)
  { 0: [{ id: 'full-bodied-red-enthusiast', points: 3 }],
    1: [{ id: 'medium-bodied-red-aficionado', points: 2 }],
    2: [{ id: 'light-bodied-red-devotee', points: 2 }],
    3: [{ id: 'fruit-forward-white-devotee', points: 2 }] },
  // Q2: Chocolate (Dark → White)
  { 0: [{ id: 'spiced-red-connoisseur', points: 3 }],
    1: [{ id: 'full-bodied-white-aficionado', points: 2 }],
    2: [{ id: 'aromatic-white-connoisseur', points: 2 }],
    3: [{ id: 'dessert-wine-aficionado', points: 2 }] },
  // Q3: Tea (Strong → Skip)
  { 0: [{ id: 'full-bodied-red-enthusiast', points: 2 }],
    1: [{ id: 'light-bodied-red-devotee', points: 3 }],
    2: [{ id: 'fruit-forward-white-devotee', points: 2 }],
    3: [{ id: 'aromatic-white-connoisseur', points: 2 }] },
  // Q4: Acidity (Love → Prefer Mild)
  { 0: [{ id: 'crisp-acidic-white-enthusiast', points: 3 }],
    1: [{ id: 'fruit-forward-white-devotee', points: 2 }],
    2: [{ id: 'medium-bodied-red-aficionado', points: 2 }],
    3: [{ id: 'full-bodied-white-aficionado', points: 2 }] },
  // Q5: Salad Dressing (Vinaigrette → Rich Oil)
  { 0: [{ id: 'crisp-acidic-white-enthusiast', points: 2 }],
    1: [{ id: 'sparkling-wine-enthusiast', points: 2 }],
    2: [{ id: 'spiced-red-connoisseur', points: 2 }],
    3: [{ id: 'full-bodied-white-aficionado', points: 3 }] },
  // Q6: Morning Drink (Citrus → Hot Chocolate)
  { 0: [{ id: 'sparkling-wine-enthusiast', points: 2 }],
    1: [{ id: 'fruit-forward-white-devotee', points: 3 }],
    2: [{ id: 'aromatic-white-connoisseur', points: 3 }],
    3: [{ id: 'dessert-wine-aficionado', points: 2 }] },
  // Q7: Meal (Beef → Pasta Cream)
  { 0: [{ id: 'full-bodied-red-enthusiast', points: 3 }],
    1: [{ id: 'spiced-red-connoisseur', points: 2 }],
    2: [{ id: 'light-bodied-red-devotee', points: 2 }],
    3: [{ id: 'full-bodied-white-aficionado', points: 2 }] },
  // Q8: Soup (Creamy → Clear Broth) — pairs permuted 2026-12-02 so soup
  // richness tracks wine body (creamy -> medium red, tomato -> crisp
  // white). Same (profile, points) pairs, so profile ceilings unchanged.
  { 0: [{ id: 'medium-bodied-red-aficionado', points: 3 }],
    1: [{ id: 'crisp-acidic-white-enthusiast', points: 2 }],
    2: [{ id: 'light-bodied-red-devotee', points: 2 }],
    3: [{ id: 'aromatic-white-connoisseur', points: 2 }] },
  // Q9: Pasta Sauce (Meat → Light Oil)
  { 0: [{ id: 'full-bodied-red-enthusiast', points: 2 }],
    1: [{ id: 'medium-bodied-red-aficionado', points: 2 }],
    2: [{ id: 'spiced-red-connoisseur', points: 3 }],
    3: [{ id: 'crisp-acidic-white-enthusiast', points: 2 }] },
  // Q10: Dessert (Essential → Never)
  { 0: [{ id: 'dessert-wine-aficionado', points: 2 }],
    1: [{ id: 'aromatic-white-connoisseur', points: 2 }],
    2: [{ id: 'sparkling-wine-enthusiast', points: 1 }],
    3: [{ id: 'full-bodied-white-aficionado', points: 2 }] },
  // Q11: Drink Sweetness (Very Sweet → Dry)
  { 0: [{ id: 'dessert-wine-aficionado', points: 2 }],
    1: [{ id: 'fruit-forward-white-devotee', points: 2 }],
    2: [{ id: 'light-bodied-red-devotee', points: 2 }],
    3: [{ id: 'sparkling-wine-enthusiast', points: 2 }] },
  // Q12: Spice (Maximum → None)
  { 0: [{ id: 'spiced-red-connoisseur', points: 2 }],
    1: [{ id: 'medium-bodied-red-aficionado', points: 2 }],
    2: [{ id: 'crisp-acidic-white-enthusiast', points: 3 }],
    3: [{ id: 'full-bodied-red-enthusiast', points: 2 }] },
  // Q13: Flavor Profile (Herbaceous → Savory)
  { 0: [{ id: 'aromatic-white-connoisseur', points: 2 }],
    1: [{ id: 'sparkling-wine-enthusiast', points: 1 }],
    2: [{ id: 'fruit-forward-white-devotee', points: 2 }],
    3: [{ id: 'full-bodied-red-enthusiast', points: 2 }] },
  // Q14: Fruit Type (Dark Berries → Citrus)
  { 0: [{ id: 'spiced-red-connoisseur', points: 2 }],
    1: [{ id: 'dessert-wine-aficionado', points: 1 }],
    2: [{ id: 'light-bodied-red-devotee', points: 3 }],
    3: [{ id: 'crisp-acidic-white-enthusiast', points: 2 }] },
  // Q15: Dining Scenario (Celebration → Casual)
  { 0: [{ id: 'sparkling-wine-enthusiast', points: 2 }],
    1: [{ id: 'full-bodied-white-aficionado', points: 2 }],
    2: [{ id: 'medium-bodied-red-aficionado', points: 3 }],
    3: [{ id: 'dessert-wine-aficionado', points: 1 }] },
  // Q16: Wine anchor (added 2026-12-02) — a pure type vote. Each answer
  // spreads equal points across every profile of one type, so it can
  // only settle cross-type contests, never reorder profiles within a
  // type. Sparkling and Dessert have one profile each, so their votes
  // concentrate in a single profile. Answer 4 awards nothing: the
  // food questions decide, exactly as the 15-question quiz did.
  { 0: [{ id: 'full-bodied-red-enthusiast', points: 2 }, { id: 'medium-bodied-red-aficionado', points: 2 }, { id: 'spiced-red-connoisseur', points: 2 }, { id: 'light-bodied-red-devotee', points: 2 }],
    1: [{ id: 'crisp-acidic-white-enthusiast', points: 2 }, { id: 'full-bodied-white-aficionado', points: 2 }, { id: 'aromatic-white-connoisseur', points: 2 }, { id: 'fruit-forward-white-devotee', points: 2 }],
    2: [{ id: 'sparkling-wine-enthusiast', points: 3 }],
    3: [{ id: 'dessert-wine-aficionado', points: 3 }],
    4: [] }
];

// Score the answers and return the winning profile object.
// strongHits/midHits count a profile's 3-point and 2-point answers;
// they exist to break ties deterministically — most points, then most
// 3-point answers, then most 2-point answers, then definition order —
// so identical answers always produce the same profile. (Before
// 2026-12-02 the winner was picked randomly from the tied profiles.)
// Adaptive quiz (2026-12-18): the client asks the wine-type question
// first and then only the questions that can still change the result,
// so unasked questions arrive as null. The stated wine type is a hard
// filter: Red/White limit the result to that type's profiles and
// Sparkling/Dessert decide it outright. "Not sure" (4) keeps all ten.
const WINE_TYPE_Q = 15;
const TYPE_BY_ANSWER = { 0: 'red', 1: 'white', 2: 'sparkling', 3: 'dessert' };

// Returns an error string, or null when the answers are acceptable:
// 16 slots, each null or a valid answer index, wine type answered.
function validateQuizAnswers(answers) {
  if (!Array.isArray(answers) || answers.length !== 16) return '16 answer slots are required';
  for (let q = 0; q < 16; q++) {
    const a = answers[q];
    if (a === null || a === undefined) continue;
    if (!Number.isInteger(a) || !(a in scoringMatrix[q])) return `Invalid answer for question ${q + 1}`;
  }
  if (answers[WINE_TYPE_Q] === null || answers[WINE_TYPE_Q] === undefined) return 'The wine type question is required';
  return null;
}

function scoreQuizAnswers(answers) {
  const profileScores = {};
  const strongHits = {};
  const midHits = {};
  profiles.forEach(p => { profileScores[p.id] = 0; strongHits[p.id] = 0; midHits[p.id] = 0; });

  answers.forEach((answerIndex, questionIndex) => {
    if (answerIndex === null || answerIndex === undefined) return;
    const scoringForQuestion = scoringMatrix[questionIndex];
    if (scoringForQuestion && scoringForQuestion[answerIndex]) {
      scoringForQuestion[answerIndex].forEach(({ id, points }) => {
        profileScores[id] += points;
        if (points === 3) strongHits[id] += 1;
        else if (points === 2) midHits[id] += 1;
      });
    }
  });

  const statedType = TYPE_BY_ANSWER[answers[WINE_TYPE_Q]];
  const candidates = statedType ? profiles.filter(p => p.wineType === statedType) : profiles;

  let winningProfileId = null;
  let bestKey = null;
  for (const p of candidates) {
    const key = [profileScores[p.id], strongHits[p.id], midHits[p.id]];
    if (!bestKey || key[0] > bestKey[0] ||
        (key[0] === bestKey[0] && key[1] > bestKey[1]) ||
        (key[0] === bestKey[0] && key[1] === bestKey[1] && key[2] > bestKey[2])) {
      bestKey = key;
      winningProfileId = p.id;
    }
  }

  return profiles.find(p => p.id === winningProfileId);
}

// Renamed 2026-12-19 (wine-word names, e.g. "Tannin Titan"). Accounts and
// quiz history saved before then still hold the old names; map them on
// the way out so every screen shows the current one. Profile ids did
// not change.
const LEGACY_PROFILE_NAMES = {
  'Full-Bodied Red Enthusiast': 'Tannin Titan',
  'Medium-Bodied Red Aficionado': 'Mellow Merlot',
  'Spiced Red Connoisseur': 'Spice and Sizzle',
  'Light-Bodied Red Devotee': 'Beaujolais Breeze',
  'Crisp & Acidic White Enthusiast': 'Zest Blanc',
  'Full-Bodied White Aficionado': 'Oak & Butter',
  'Aromatic White Connoisseur': 'Riesling Rhapsody',
  'Fruit-Forward White Devotee': 'Chenin Charmer',
  'Sparkling Wine Enthusiast': 'Brut Force',
  'Dessert Wine Aficionado': 'Sweet Finish',
};
const currentProfileName = (name) => (name && LEGACY_PROFILE_NAMES[name]) || name;

module.exports = { currentProfileName, LEGACY_PROFILE_NAMES, profiles, scoringMatrix, scoreQuizAnswers, validateQuizAnswers, WINE_TYPE_Q };
