const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { db } = require('../firebase');
const { userAuth } = require('../middleware/userAuth');
const { rateLimit } = require('../middleware/rateLimit');
const { readUserToken } = require('../utils/userTokens');
const { getWineCache } = require('../utils/wineCache');
const { calculateMatchScoreDetailed, getWineDisplayName, effectivePrice } = require('../utils/wineScoring');

// Table Mode (Phase 2): a host opens a table at a restaurant, tablemates
// join by link/code with a snapshot of their own preferences, and the
// group lanes are computed on read from the shared wine cache. There is
// no real-time layer (the Dec 2 audit's F7 re-scope): clients poll.
//
// Identity: the host creates with a normal user JWT. Every participant
// (host included) receives a participantId + random secret at join; the
// secret is the read/write credential for the session, stored only as a
// SHA-256 hash. A session code alone is never a read key.

const SESSION_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours, lazy expiry on read
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L
const WINE_TYPES = ['red', 'white', 'rosé', 'sparkling', 'dessert', 'orange'];
const FLOOR = 0.6; // the same per-person floor /find uses

const createLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20 });
const joinLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 60 });
const infoLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 60 });

const sessionsRef = () => db.collection('tableSessions');
const sessionRef = (code) => sessionsRef().doc(code);
const participantsRef = (code) => sessionRef(code).collection('participants');

// "My active table" pointer: one doc per signed-in user naming the
// table they most recently created or joined. localStorage credentials
// are a device cache; this pointer is what lets a signed-in user
// recover their seat from the server after a sign-out/sign-in cycle
// or on a new device. It is written at create/join/resume, cleared at
// leave/close, and validated (self-healed) on every /mine read.
const userTableRef = (userId) => db.collection('userTables').doc(String(userId));

async function setUserTablePointer(userId, entry) {
  if (!userId) return;
  try {
    await userTableRef(userId).set({ ...entry, updatedAt: Date.now() });
  } catch (e) { /* recovery aid only — never fail the request over it */ }
}

async function clearUserTablePointer(userId, code) {
  if (!userId) return;
  try {
    const doc = await userTableRef(userId).get();
    if (doc.exists && doc.data().code === code) await userTableRef(userId).delete();
  } catch (e) { /* a stale pointer self-heals on the next /mine read */ }
}

function generateCode() {
  let code = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return code;
}

function newSecret() {
  return crypto.randomBytes(24).toString('hex');
}

function hashSecret(secret) {
  return crypto.createHash('sha256').update(String(secret)).digest('hex');
}

function secretMatches(storedHash, secret) {
  if (!storedHash || !secret) return false;
  const a = Buffer.from(storedHash, 'hex');
  const b = Buffer.from(hashSecret(secret), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const normType = (t) => {
  const s = String(t || '').toLowerCase();
  return s === 'rose' ? 'rosé' : s;
};

// Whitelist a preference snapshot before it is stored or scored. Values
// outside the categorical vocabulary are dropped rather than trusted.
function sanitizePreferences(p) {
  if (!p || typeof p !== 'object') return null;
  const out = {};
  if (WINE_TYPES.includes(normType(p.wineType)) || p.wineType === 'any') out.wineType = p.wineType === 'any' ? 'any' : normType(p.wineType);
  if (['low', 'medium', 'high'].includes(p.acidity)) out.acidity = p.acidity;
  if (['low', 'medium', 'high'].includes(p.tannins)) out.tannins = p.tannins;
  if (['light', 'medium', 'full'].includes(p.bodyWeight)) out.bodyWeight = p.bodyWeight;
  if (['dry', 'medium', 'sweet'].includes(p.sweetness)) out.sweetness = p.sweetness;
  if (Array.isArray(p.flavorNotes)) {
    out.flavorNotes = p.flavorNotes.filter((f) => typeof f === 'string').slice(0, 10);
  }
  if (p.priceRange && typeof p.priceRange === 'object') {
    const min = Number(p.priceRange.min);
    const max = Number(p.priceRange.max);
    out.priceRange = {
      min: Number.isFinite(min) && min >= 0 ? min : 0,
      max: Number.isFinite(max) && max > 0 ? max : 1000,
    };
  }
  return Object.keys(out).length > 0 ? out : null;
}

function sanitizeDealBreakers(d) {
  const excluded = d && Array.isArray(d.excludedTypes)
    ? [...new Set(d.excludedTypes.map(normType).filter((t) => WINE_TYPES.includes(t)))]
    : [];
  return { excludedTypes: excluded };
}

function sanitizeName(name) {
  const s = typeof name === 'string' ? name.trim().slice(0, 40) : '';
  return s || 'Guest';
}

function sanitizeCeiling(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

function isExpired(session) {
  return typeof session.expiresAt === 'number' && Date.now() > session.expiresAt;
}

function publicStatus(session) {
  if (session.status === 'closed' || isExpired(session)) return 'closed';
  return 'open';
}

async function loadSession(code) {
  const doc = await sessionRef(code).get();
  if (!doc.exists) return null;
  return { code, ...doc.data() };
}

async function loadParticipants(code) {
  const snap = await participantsRef(code).orderBy('joinedAt', 'asc').get();
  const out = [];
  snap.forEach((doc) => out.push({ participantId: doc.id, ...doc.data() }));
  return out;
}

// The participant seat a signed-in account already holds at a table,
// if any. A userId owns at most one seat per table — join and resume
// both key off this lookup so a seat is resumed, never duplicated.
async function findParticipantByUserId(code, userId) {
  if (!userId) return null;
  const snap = await participantsRef(code).where('userId', '==', userId).limit(1).get();
  if (snap.empty) return null;
  const doc = snap.docs[0];
  return { participantId: doc.id, ...doc.data() };
}

// Resolve the caller to a participant: participant headers first, then a
// user JWT matched against participant userIds (the host's fallback).
async function resolveParticipant(req, code) {
  const pid = req.headers['x-table-participant'];
  const secret = req.headers['x-table-secret'];
  if (pid && secret) {
    const doc = await participantsRef(code).doc(String(pid)).get();
    if (doc.exists && secretMatches(doc.data().secretHash, secret)) {
      return { participantId: doc.id, ...doc.data() };
    }
    return null;
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const decoded = readUserToken(authHeader.split(' ')[1]);
      if (decoded && decoded.userId) {
        const found = await findParticipantByUserId(code, decoded.userId);
        if (found) return found;
      }
    } catch (e) { /* fall through to null */ }
  }
  return null;
}

async function requireParticipant(req, res, next) {
  const session = await loadSession(req.params.code);
  if (!session) return res.status(404).json({ error: 'Table not found' });
  const me = await resolveParticipant(req, session.code);
  if (!me) return res.status(403).json({ error: 'Not a participant at this table' });
  req.tableSession = session;
  req.tableParticipant = me;
  next();
}

function requireOpen(req, res, next) {
  if (publicStatus(req.tableSession) !== 'open') {
    return res.status(410).json({ error: 'This table has ended' });
  }
  next();
}

// The fields a lane card (and the server card) needs — nothing more.
function wineForClient(wine) {
  return {
    wineId: wine.wineId,
    year: wine.year || '',
    producer: wine.producer || '',
    varietal: wine.varietal || '',
    name: wine.name || '',
    type: wine.type || '',
    region: wine.region || '',
    price: wine.price || 0,
    glassPrice: wine.glassPrice || 0,
    acidity: wine.acidity || '',
    tannins: wine.tannins || '',
    bodyWeight: wine.bodyWeight || '',
    sweetnessLevel: wine.sweetnessLevel || '',
    flavorProfile: wine.flavorProfile || [],
    displayName: getWineDisplayName(wine),
  };
}

// Group scoring: score every wine for every participant separately with
// the shared scorer (wineScoring.js is NOT modified and its type match
// is exact — /find's "red admits rosé" filter is deliberately not
// reused, so a veto means the type never appears). Hard filters first
// (any participant's vetoed type, the table ceiling), then rank by the
// lowest score at the table (maximin), group average, effective price.
// Someone with no strong preference is happy with anything, so they get no
// score and don't pull the ranking; their deal-breakers still count.
function computeLanes(wines, participants, ceiling) {
  const withPrefs = participants.filter((p) => p.preferences && p.source !== 'none');
  const lanes = { greatForEveryone: [], goodCompromise: [], btgPicks: [] };
  if (withPrefs.length === 0) return lanes;

  const vetoed = new Set();
  participants.forEach((p) => {
    (p.dealBreakers?.excludedTypes || []).forEach((t) => vetoed.add(normType(t)));
  });

  const scored = [];
  for (const wine of wines) {
    if (vetoed.has(normType(wine.type))) continue;
    if (ceiling !== null && ceiling !== undefined) {
      const bottle = typeof wine.price === 'number' && wine.price > 0 ? wine.price : Infinity;
      if (bottle > ceiling) continue;
    }
    const perPerson = withPrefs.map((p) => ({
      participantId: p.participantId,
      displayName: p.displayName,
      score: calculateMatchScoreDetailed(p.preferences, wine).score,
    }));
    const minScore = Math.min(...perPerson.map((x) => x.score));
    const avgScore = perPerson.reduce((s, x) => s + x.score, 0) / perPerson.length;
    scored.push({ wine: wineForClient(wine), perPerson, minScore, avgScore, _price: effectivePrice({}, wine), _name: getWineDisplayName(wine) });
  }
  scored.sort((a, b) =>
    (b.minScore - a.minScore) ||
    (b.avgScore - a.avgScore) ||
    (a._price - b._price) ||
    a._name.localeCompare(b._name)
  );
  const pub = ({ _price, _name, ...rest }) => rest;
  lanes.greatForEveryone = scored.filter((s) => s.minScore >= FLOOR).slice(0, 8).map(pub);
  lanes.goodCompromise = scored.filter((s) => s.minScore < FLOOR).slice(0, 8).map(pub);

  // One by-the-glass pick per person: their own top BTG match, scored
  // with btgOnly semantics and their own vetoes only.
  for (const p of withPrefs) {
    const ownVetoes = new Set((p.dealBreakers?.excludedTypes || []).map(normType));
    const prefs = { ...p.preferences, btgOnly: true };
    let best = null;
    for (const wine of wines) {
      if (!(wine.glassPrice > 0)) continue;
      if (ownVetoes.has(normType(wine.type))) continue;
      const score = calculateMatchScoreDetailed(prefs, wine).score;
      if (!best || score > best.score ||
          (score === best.score && effectivePrice(prefs, wine) < effectivePrice(prefs, best.wine))) {
        best = { wine, score };
      }
    }
    if (best) {
      lanes.btgPicks.push({
        participantId: p.participantId,
        displayName: p.displayName,
        wine: wineForClient(best.wine),
        score: best.score,
      });
    }
  }
  return lanes;
}

async function sessionPayload(session, participants) {
  const { wines: allWines } = await getWineCache(db);
  const wines = allWines.filter((w) => w.restaurantId === session.restaurantId);
  return {
    code: session.code,
    restaurantId: session.restaurantId,
    restaurantName: session.restaurantName || '',
    status: publicStatus(session),
    ceiling: session.ceiling ?? null,
    expiresAt: session.expiresAt,
    hostParticipantId: session.hostParticipantId || null,
    pick: session.pick || null,
    participants: participants.map((p) => ({
      participantId: p.participantId,
      displayName: p.displayName,
      isHost: !!p.isHost,
      source: p.source || 'none',
      hasPreferences: !!p.preferences,
      canConnect: !!p.userId,
      excludedTypes: p.dealBreakers?.excludedTypes || [],
      joinedAt: p.joinedAt,
    })),
    lanes: publicStatus(session) === 'open'
      ? computeLanes(wines, participants, session.ceiling)
      : { greatForEveryone: [], goodCompromise: [], btgPicks: [] },
  };
}

// POST /api/tables — host creates a table (user JWT required)
router.post('/', userAuth, createLimiter, async (req, res) => {
  try {
    const { restaurantId, ceiling, host } = req.body || {};
    if (!restaurantId) return res.status(400).json({ error: 'Restaurant ID is required' });

    const restaurantDoc = await db.collection('restaurants').doc(restaurantId).get();
    if (!restaurantDoc.exists) return res.status(404).json({ error: 'Restaurant not found' });
    const restaurantName = restaurantDoc.data().name || '';

    let code = null;
    for (let attempt = 0; attempt < 5 && !code; attempt++) {
      const candidate = generateCode();
      const existing = await sessionRef(candidate).get();
      if (!existing.exists) code = candidate;
    }
    if (!code) return res.status(500).json({ error: 'Could not create a table code' });

    const secret = newSecret();
    const hostRef = participantsRef(code).doc();
    const now = Date.now();
    const session = {
      code,
      restaurantId,
      restaurantName,
      hostUserId: req.user.userId,
      hostParticipantId: hostRef.id,
      createdAt: new Date(),
      expiresAt: now + SESSION_TTL_MS,
      status: 'open',
      ceiling: sanitizeCeiling(ceiling),
      pick: null,
    };
    await sessionRef(code).set(session);
    await hostRef.set({
      displayName: sanitizeName(host?.displayName),
      isHost: true,
      userId: req.user.userId,
      joinedAt: now,
      secretHash: hashSecret(secret),
      preferences: sanitizePreferences(host?.preferences),
      dealBreakers: sanitizeDealBreakers(host?.dealBreakers),
      source: host?.source === 'quickpick' || host?.source === 'none' ? host.source : 'profile',
    });
    await setUserTablePointer(req.user.userId, {
      code, participantId: hostRef.id, isHost: true, restaurantId, restaurantName,
    });

    res.json({ code, participantId: hostRef.id, secret, expiresAt: session.expiresAt });
  } catch (error) {
    console.error('Error creating table:', error);
    res.status(500).json({ error: 'Failed to create table' });
  }
});

// GET /api/tables/mine — the signed-in caller's active table, if any.
// Server-side source of truth for "am I at a table": the userTables
// pointer, validated against the live session and the caller's own
// participant record on every read; a stale pointer is deleted
// (self-healed) and reported as no table. Registered before /:code so
// "mine" is never captured as a table code.
router.get('/mine', userAuth, async (req, res) => {
  try {
    const userId = req.user.userId;
    const doc = await userTableRef(userId).get();
    if (!doc.exists) return res.json({ table: null });
    const pointer = doc.data();
    const session = pointer.code ? await loadSession(pointer.code) : null;
    const participant = session ? await findParticipantByUserId(session.code, userId) : null;
    if (!session || publicStatus(session) !== 'open' || !participant) {
      await userTableRef(userId).delete().catch(() => {});
      return res.json({ table: null });
    }
    res.json({
      table: {
        code: session.code,
        participantId: participant.participantId,
        isHost: !!participant.isHost,
        restaurantId: session.restaurantId,
        restaurantName: session.restaurantName || '',
        expiresAt: session.expiresAt,
      },
    });
  } catch (error) {
    console.error('Error reading my table:', error);
    res.status(500).json({ error: 'Failed to read your table' });
  }
});

// POST /api/tables/:code/resume — a signed-in participant whose stored
// credentials are gone (signed out and back in, or a new device)
// recovers their OWN existing seat: the participant secret rotates and
// fresh credentials come back for the same participantId. This never
// creates a seat — a non-participant gets a 403.
router.post('/:code/resume', userAuth, joinLimiter, async (req, res) => {
  try {
    const session = await loadSession(req.params.code.toUpperCase());
    if (!session) return res.status(404).json({ error: 'Table not found' });
    if (publicStatus(session) !== 'open') return res.status(410).json({ error: 'This table has ended' });
    const existing = await findParticipantByUserId(session.code, req.user.userId);
    if (!existing) return res.status(403).json({ error: 'Not a participant at this table' });
    const secret = newSecret();
    await participantsRef(session.code).doc(existing.participantId).update({ secretHash: hashSecret(secret) });
    await setUserTablePointer(req.user.userId, {
      code: session.code,
      participantId: existing.participantId,
      isHost: !!existing.isHost,
      restaurantId: session.restaurantId,
      restaurantName: session.restaurantName || '',
    });
    res.json({ participantId: existing.participantId, secret, isHost: !!existing.isHost });
  } catch (error) {
    console.error('Error resuming table:', error);
    res.status(500).json({ error: 'Failed to resume table' });
  }
});

// GET /api/tables/:code/info — public landing facts for the join screen
// (restaurant + headcount only; the code alone is never a read key for
// the session itself).
router.get('/:code/info', infoLimiter, async (req, res) => {
  try {
    const session = await loadSession(req.params.code.toUpperCase());
    if (!session) return res.status(404).json({ error: 'Table not found' });
    const participants = await loadParticipants(session.code);
    res.json({
      code: session.code,
      restaurantId: session.restaurantId,
      restaurantName: session.restaurantName || '',
      status: publicStatus(session),
      participantCount: participants.length,
      expiresAt: session.expiresAt,
    });
  } catch (error) {
    console.error('Error reading table info:', error);
    res.status(500).json({ error: 'Failed to read table' });
  }
});

// POST /api/tables/:code/join — submit my own preference snapshot
router.post('/:code/join', joinLimiter, async (req, res) => {
  try {
    const session = await loadSession(req.params.code.toUpperCase());
    if (!session) return res.status(404).json({ error: 'Table not found' });
    if (publicStatus(session) !== 'open') return res.status(410).json({ error: 'This table has ended' });

    const { displayName, preferences, dealBreakers, source } = req.body || {};
    // Optional identity: if a valid user JWT came along, tie the
    // participant to the account (used for saving the pick later).
    let userId = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = readUserToken(authHeader.split(' ')[1]);
        if (decoded && decoded.userId) userId = decoded.userId;
      } catch (e) { /* anonymous participant */ }
    }

    // Idempotent per account: a signed-in caller who already holds a
    // seat at this table resumes THAT participant — the secret rotates
    // so the returning client gets working credentials, and any
    // snapshot fields the form actually submitted are applied. A
    // second seat is never minted for the same account (the host
    // re-opening their own join link included).
    const existing = await findParticipantByUserId(session.code, userId);
    if (existing) {
      const secret = newSecret();
      const update = { secretHash: hashSecret(secret) };
      if (displayName !== undefined) update.displayName = sanitizeName(displayName);
      if (preferences !== undefined) update.preferences = sanitizePreferences(preferences);
      if (dealBreakers !== undefined) update.dealBreakers = sanitizeDealBreakers(dealBreakers);
      if (source === 'quickpick' || source === 'none' || source === 'profile') update.source = source;
      await participantsRef(session.code).doc(existing.participantId).update(update);
      await setUserTablePointer(userId, {
        code: session.code,
        participantId: existing.participantId,
        isHost: !!existing.isHost,
        restaurantId: session.restaurantId,
        restaurantName: session.restaurantName || '',
      });
      return res.json({
        participantId: existing.participantId,
        secret,
        resumed: true,
        isHost: !!existing.isHost,
      });
    }

    const secret = newSecret();
    const ref = participantsRef(session.code).doc();
    await ref.set({
      displayName: sanitizeName(displayName),
      isHost: false,
      userId,
      joinedAt: Date.now(),
      secretHash: hashSecret(secret),
      preferences: sanitizePreferences(preferences),
      dealBreakers: sanitizeDealBreakers(dealBreakers),
      source: source === 'quickpick' || source === 'none' ? source : 'profile',
    });
    await setUserTablePointer(userId, {
      code: session.code,
      participantId: ref.id,
      isHost: false,
      restaurantId: session.restaurantId,
      restaurantName: session.restaurantName || '',
    });
    res.json({ participantId: ref.id, secret });
  } catch (error) {
    console.error('Error joining table:', error);
    res.status(500).json({ error: 'Failed to join table' });
  }
});

// GET /api/tables/:code — the poll target: session + lanes
router.get('/:code', requireParticipant, async (req, res) => {
  try {
    const participants = await loadParticipants(req.tableSession.code);
    res.json(await sessionPayload(req.tableSession, participants));
  } catch (error) {
    console.error('Error reading table:', error);
    res.status(500).json({ error: 'Failed to read table' });
  }
});

// PATCH /api/tables/:code/me — change my pick / deal-breakers / name
router.patch('/:code/me', requireParticipant, requireOpen, async (req, res) => {
  try {
    const { preferences, dealBreakers, displayName, source } = req.body || {};
    const update = {};
    if (preferences !== undefined) update.preferences = sanitizePreferences(preferences);
    if (dealBreakers !== undefined) update.dealBreakers = sanitizeDealBreakers(dealBreakers);
    if (displayName !== undefined) update.displayName = sanitizeName(displayName);
    if (source === 'quickpick' || source === 'none' || source === 'profile') update.source = source;
    if (Object.keys(update).length > 0) {
      await participantsRef(req.tableSession.code).doc(req.tableParticipant.participantId).update(update);
    }
    const participants = await loadParticipants(req.tableSession.code);
    res.json(await sessionPayload(req.tableSession, participants));
  } catch (error) {
    console.error('Error updating table participant:', error);
    res.status(500).json({ error: 'Failed to update' });
  }
});

// DELETE /api/tables/:code/me — leave the table
router.delete('/:code/me', requireParticipant, async (req, res) => {
  try {
    await participantsRef(req.tableSession.code).doc(req.tableParticipant.participantId).delete();
    await clearUserTablePointer(req.tableParticipant.userId, req.tableSession.code);
    res.json({ message: 'Left table' });
  } catch (error) {
    console.error('Error leaving table:', error);
    res.status(500).json({ error: 'Failed to leave table' });
  }
});

// POST /api/tables/:code/pick — record the table's chosen wine
router.post('/:code/pick', requireParticipant, requireOpen, async (req, res) => {
  try {
    const { wineId } = req.body || {};
    if (!wineId) return res.status(400).json({ error: 'wineId is required' });
    const { wines: allWines } = await getWineCache(db);
    const wine = allWines.find((w) => w.wineId === wineId && w.restaurantId === req.tableSession.restaurantId);
    if (!wine) return res.status(404).json({ error: 'Wine not found at this restaurant' });
    const pick = {
      ...wineForClient(wine),
      pickedBy: req.tableParticipant.displayName,
      pickedByParticipantId: req.tableParticipant.participantId,
      pickedAt: Date.now(),
    };
    await sessionRef(req.tableSession.code).update({ pick });
    const participants = await loadParticipants(req.tableSession.code);
    res.json(await sessionPayload({ ...req.tableSession, pick }, participants));
  } catch (error) {
    console.error('Error recording table pick:', error);
    res.status(500).json({ error: 'Failed to record pick' });
  }
});

// POST /api/tables/:code/ceiling — host sets/clears the bottle ceiling
router.post('/:code/ceiling', requireParticipant, requireOpen, async (req, res) => {
  try {
    if (!req.tableParticipant.isHost) return res.status(403).json({ error: 'Only the host can set the ceiling' });
    const ceiling = sanitizeCeiling(req.body?.ceiling);
    await sessionRef(req.tableSession.code).update({ ceiling });
    const participants = await loadParticipants(req.tableSession.code);
    res.json(await sessionPayload({ ...req.tableSession, ceiling }, participants));
  } catch (error) {
    console.error('Error setting ceiling:', error);
    res.status(500).json({ error: 'Failed to set ceiling' });
  }
});

// POST /api/tables/:code/close — host ends the table
router.post('/:code/close', requireParticipant, async (req, res) => {
  try {
    if (!req.tableParticipant.isHost) return res.status(403).json({ error: 'Only the host can end the table' });
    await sessionRef(req.tableSession.code).update({ status: 'closed' });
    await clearUserTablePointer(req.tableParticipant.userId, req.tableSession.code);
    const participants = await loadParticipants(req.tableSession.code);
    res.json(await sessionPayload({ ...req.tableSession, status: 'closed' }, participants));
  } catch (error) {
    console.error('Error closing table:', error);
    res.status(500).json({ error: 'Failed to end table' });
  }
});

module.exports = router;
