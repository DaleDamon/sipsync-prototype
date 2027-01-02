// Canonical quiz-profile catalog — the SINGLE frontend copy.
//
// Values mirror the backend quiz profiles (backend/routes/auth.js), which
// are the source of truth: the quiz is scored there, and these preference
// sets are what each resulting profile means. Do not copy this list into a
// component again — import from here.
//
// History: UserProfile and PairingDiscovery each carried their own copy
// and they drifted apart — three profiles applied different preferences
// depending on the screen, Aromatic White's sweetness was
// stale in both frontend copies, and PairingDiscovery derived profile IDs
// by slugifying the display name, producing 'crisp-&-acidic-white-
// enthusiast', which matched nothing and silently did nothing.
export const QUIZ_PROFILES = [
  { id: 'full-bodied-red-enthusiast',      name: 'Tannin Titan', style: 'Full-bodied red', preferences: { wineType: 'red',      acidity: 'medium', tannins: 'high',   bodyWeight: 'full',   flavorNotes: ['oak', 'cherry'],          sweetness: 'dry',    priceRange: { min: 0, max: null } } },
  { id: 'medium-bodied-red-aficionado',    name: 'Mellow Merlot', style: 'Medium-bodied red', preferences: { wineType: 'red',      acidity: 'medium', tannins: 'low',    bodyWeight: 'medium', flavorNotes: ['cherry', 'berry', 'vanilla'], sweetness: 'dry', priceRange: { min: 0, max: null } } },
  { id: 'spiced-red-connoisseur',          name: 'Spice and Sizzle', style: 'Spiced red', preferences: { wineType: 'red',      acidity: 'medium', tannins: 'medium', bodyWeight: 'full',   flavorNotes: ['spice', 'cherry'],         sweetness: 'dry',    priceRange: { min: 0, max: null } } },
  { id: 'light-bodied-red-devotee',        name: 'Beaujolais Breeze', style: 'Light-bodied red', preferences: { wineType: 'red',      acidity: 'medium', tannins: 'low',    bodyWeight: 'light',  flavorNotes: ['berry', 'earthy'],         sweetness: 'dry',    priceRange: { min: 0, max: null } } },
  { id: 'crisp-acidic-white-enthusiast',    name: 'Zest Blanc', style: 'Crisp & acidic white', preferences: { wineType: 'white',    acidity: 'high',   tannins: 'low',    bodyWeight: 'light',  flavorNotes: ['citrus', 'floral'],        sweetness: 'dry',    priceRange: { min: 0, max: null } } },
  { id: 'full-bodied-white-aficionado',    name: 'Oak & Butter', style: 'Full-bodied white', preferences: { wineType: 'white',    acidity: 'medium', tannins: 'low',    bodyWeight: 'full',   flavorNotes: ['oak', 'vanilla', 'butter'],  sweetness: 'dry',    priceRange: { min: 0, max: null } } },
  { id: 'aromatic-white-connoisseur',      name: 'Riesling Rhapsody', style: 'Aromatic white', preferences: { wineType: 'white',    acidity: 'high',   tannins: 'low',    bodyWeight: 'medium', flavorNotes: ['floral', 'honey'],         sweetness: 'medium', priceRange: { min: 0, max: null } } },
  { id: 'fruit-forward-white-devotee',     name: 'Chenin Charmer', style: 'Fruit-forward white', preferences: { wineType: 'white',    acidity: 'medium', tannins: 'low',    bodyWeight: 'medium', flavorNotes: ['pear', 'tropical'],        sweetness: 'dry',    priceRange: { min: 0, max: null } } },
  { id: 'sparkling-wine-enthusiast',       name: 'Brut Force', style: 'Sparkling', preferences: { wineType: 'sparkling', acidity: 'high',  tannins: 'low',    bodyWeight: 'light',  flavorNotes: ['citrus', 'floral'],        sweetness: 'dry',    priceRange: { min: 0, max: null } } },
  { id: 'dessert-wine-aficionado',         name: 'Sweet Finish', style: 'Dessert wine', preferences: { wineType: 'dessert',  acidity: 'low',    tannins: 'low',    bodyWeight: 'medium', flavorNotes: ['berry', 'vanilla'],        sweetness: 'sweet',  priceRange: { min: 0, max: null } } },
];

// Names before the 2026-12-19 rename, still stored on older accounts and
// guest quiz results. Mirrors LEGACY_PROFILE_NAMES in backend/utils/quizData.js.
export const LEGACY_PROFILE_NAMES = {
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
export const currentProfileName = (name) => (name && LEGACY_PROFILE_NAMES[name]) || name;

export const getProfileById = (id) => QUIZ_PROFILES.find(p => p.id === id) || null;
export const getProfileByName = (name) => QUIZ_PROFILES.find(p => p.name === currentProfileName(name)) || null;

// Profiles corrected on 2026-12-30, with the values they had before: Mellow
// Merlot was "a touch sweet", which hardly any restaurant red is, and the two
// whites were nearly the same profile. A copy saved before then gets the new
// values; settings someone has changed themselves are left alone.
const BEFORE = {
  'medium-bodied-red-aficionado': { sweetness: 'medium' },
  'aromatic-white-connoisseur': { acidity: 'medium', flavorNotes: ['floral', 'citrus'] },
  'fruit-forward-white-devotee': { flavorNotes: ['citrus'] },
};
// Until 2027-01-01 every price range started at a $1,000 maximum, which hid
// dearer wines. Saved copies of that start with no maximum too.
export const withoutOldCap = (range) => (range?.max === 1000 ? { ...range, max: null } : range);

export function currentPreferences(profileName, saved) {
  const prefs = saved?.priceRange ? { ...saved, priceRange: withoutOldCap(saved.priceRange) } : saved;
  const profile = getProfileByName(profileName);
  const before = profile && BEFORE[profile.id];
  if (!prefs || !before) return prefs;
  const old = { ...profile.preferences, ...before };
  const flavors = (list) => [...(list || [])].sort().join();
  const untouched = ['wineType', 'acidity', 'tannins', 'bodyWeight', 'sweetness'].every((k) => prefs[k] === old[k])
    && flavors(prefs.flavorNotes) === flavors(old.flavorNotes);
  if (!untouched) return prefs;
  return { ...prefs, ...Object.fromEntries(Object.keys(before).map((k) => [k, profile.preferences[k]])) };
}
