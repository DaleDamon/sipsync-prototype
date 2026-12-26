// The whole catalog, held in memory. It is read from the database once when
// the server starts. After that only the restaurants that changed are read
// again, so visitors never wait for it and a quiet day costs almost nothing.
//
// How a change is noticed: every save in the portal calls markChanged, which
// writes a new mark for that restaurant to system/catalogMarks. Other running
// copies of the server look at that one document at most every 30 seconds. A
// script that writes to the database directly must call markChanged too;
// without it, its change appears at the next full read (every 6 hours).
const MARKS = ['system', 'catalogMarks'];
const CHECK_EVERY_MS = 30 * 1000;
const FULL_READ_EVERY_MS = 6 * 60 * 60 * 1000;

const WINE_FIELDS = [
  'producer', 'varietal', 'region', 'year', 'name',
  'type', 'price', 'glassPrice', 'acidity', 'tannins',
  'bodyWeight', 'sweetnessLevel', 'flavorProfile', 'inventoryStatus', 'flagCount',
];

// parts: restaurantId -> { doc, wines, lastUpdated }; view: what callers get.
let state = null; // { parts, view, readAt, checkedAt, marks }
let work = null; // the read in progress, shared by everyone who waits
const changed = new Set(); // restaurants to read again before answering

const isoOf = (ts) => (ts && ts.toDate ? ts.toDate().toISOString() : (typeof ts === 'string' ? ts : null));
const marksRef = (db) => db.collection(MARKS[0]).doc(MARKS[1]);
const readMarks = async (db) => {
  const doc = await marksRef(db).get();
  return (doc.exists && doc.data().restaurants) || {};
};

function buildPart(id, doc, wineDocs, uploads) {
  const name = doc ? doc.name || 'Unnamed Restaurant' : 'Unknown';
  const city = (doc && doc.city) || '';
  // The freshness stamp is the latest upload or the latest check that found
  // the menu unchanged (lastMenuSyncAt), whichever is newer.
  const stamps = [...uploads.map((u) => isoOf(u.createdAt)), doc && isoOf(doc.lastMenuSyncAt)].filter(Boolean);
  return {
    doc,
    wines: wineDocs.map((w) => ({
      wineId: w.id, restaurantId: id, restaurantName: name, restaurantCity: city, ...w.data(),
    })),
    lastUpdated: stamps.sort().at(-1) || null,
  };
}

function buildView(parts) {
  const ids = [...parts.keys()].sort();
  const view = { wines: [], restaurants: [], restaurantLastUpdated: {}, winesByRestaurant: new Map() };
  for (const id of ids) {
    const part = parts.get(id);
    for (const wine of part.wines) view.wines.push(wine);
    view.winesByRestaurant.set(id, part.wines);
    if (part.lastUpdated) view.restaurantLastUpdated[id] = part.lastUpdated;
    if (part.doc) view.restaurants.push({ ...part.doc, id, restaurantId: id, wineCount: part.wines.length, lastUpdated: part.lastUpdated });
  }
  return view;
}

async function readEverything(db) {
  // Marks first: a change made during the read is then noticed later.
  const marks = await readMarks(db);
  const [wines, restaurants, uploads] = await Promise.all([
    db.collectionGroup('wines').select(...WINE_FIELDS).get(),
    db.collection('restaurants').get(),
    db.collectionGroup('uploadHistory').select('createdAt').get(),
  ]);
  const byRestaurant = (snap) => {
    const groups = new Map();
    snap.forEach((doc) => {
      const id = doc.ref.parent.parent.id;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(doc);
    });
    return groups;
  };
  const wineGroups = byRestaurant(wines);
  const uploadGroups = byRestaurant(uploads);
  const docs = new Map();
  restaurants.forEach((doc) => docs.set(doc.id, doc.data()));
  const parts = new Map();
  for (const id of new Set([...docs.keys(), ...wineGroups.keys()])) {
    parts.set(id, buildPart(id, docs.get(id) || null, wineGroups.get(id) || [], (uploadGroups.get(id) || []).map((d) => d.data())));
  }
  const now = Date.now();
  state = { parts, view: buildView(parts), readAt: now, checkedAt: now, marks };
  console.log(`[wineCache] Read everything: ${state.view.wines.length} wines, ${docs.size} restaurants`);
}

async function readRestaurants(db, ids) {
  const fresh = await Promise.all(ids.map(async (id) => {
    const ref = db.collection('restaurants').doc(id);
    const [doc, wines, uploads] = await Promise.all([
      ref.get(),
      ref.collection('wines').select(...WINE_FIELDS).get(),
      ref.collection('uploadHistory').select('createdAt').get(),
    ]);
    return [id, buildPart(id, doc.exists ? doc.data() : null, wines.docs, uploads.docs.map((d) => d.data()))];
  }));
  for (const [id, part] of fresh) {
    if (part.doc || part.wines.length) state.parts.set(id, part);
    else state.parts.delete(id);
  }
  state.view = buildView(state.parts);
  console.log(`[wineCache] Read again: ${ids.join(', ')}`);
}

async function catchUp(db) {
  if (!state) {
    changed.clear();
    await readEverything(db);
  }
  while (changed.size) {
    const ids = [...changed];
    changed.clear();
    try {
      await readRestaurants(db, ids);
    } catch (error) {
      ids.forEach((id) => changed.add(id));
      throw error;
    }
  }
}

// One read at a time; everyone who needs it waits for the same one.
function run(task) {
  if (!work) work = task().finally(() => { work = null; });
  return work;
}

// Behind the visitor's back: has another copy of the server, or a script,
// changed something? The answer is used from the next request on.
function checkForChanges(db) {
  const now = Date.now();
  if (work || now - state.checkedAt < CHECK_EVERY_MS) return;
  state.checkedAt = now;
  run(async () => {
    if (now - state.readAt >= FULL_READ_EVERY_MS) {
      await readEverything(db);
      return;
    }
    const marks = await readMarks(db);
    for (const [id, mark] of Object.entries(marks)) if (state.marks[id] !== mark) changed.add(id);
    await catchUp(db);
    state.marks = marks;
  }).catch((error) => console.error('[wineCache] Could not check for changes:', error.message));
}

async function getWineCache(db) {
  // A read in progress may have started before a save, so look again after it.
  while (!state || changed.size) {
    try {
      await run(() => catchUp(db));
    } catch (error) {
      if (!state) throw error;
      console.error('[wineCache] Kept the last copy:', error.message);
      break;
    }
  }
  const { view } = state;
  checkForChanges(db);
  return view;
}

// Call after every write to a restaurant, its wines or its uploads. This
// server reads that restaurant again before its next answer.
async function markChanged(db, restaurantId) {
  changed.add(restaurantId);
  const mark = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  if (state) state.marks = { ...state.marks, [restaurantId]: mark };
  try {
    await marksRef(db).set({ restaurants: { [restaurantId]: mark } }, { merge: true });
  } catch (error) {
    // The save itself went through; only other running copies are told late.
    console.error('[wineCache] Could not record the change:', error.message);
  }
}

// Read the catalog when the server starts, so no visitor waits for it.
const warmWineCache = (db) => getWineCache(db)
  .catch((error) => console.error('[wineCache] Could not read the catalog at startup:', error.message));

// Tests only.
const forgetWineCache = () => { state = null; changed.clear(); };

module.exports = { getWineCache, markChanged, warmWineCache, forgetWineCache, CHECK_EVERY_MS, FULL_READ_EVERY_MS };
