import React, { useState, useEffect, useRef, useCallback } from 'react';
import '../styles/TableMode.css';
import { API_URL } from '../config';
import ServerCard from './ServerCard';
import { useEventTracker } from '../hooks/useEventTracker';
import { QUIZ_PROFILES } from '../utils/quizProfiles';
import { useBackCloses } from '../utils/backCloses';
import { restaurantLink, sharedLink, shareContent, wasShared } from '../utils/share';
import { handleSessionExpired } from '../utils/sessionExpiry';
import { keepTablePick } from '../utils/ratings';

// Table Mode (Phase 2, re-scoped to REST polling per the Dec 2 audit):
// a host opens a table at a restaurant, tablemates join by link/code
// with a snapshot of their own preferences, and the group lanes come
// from the server's per-poll computation. There is no live layer — a
// join shows up on other phones within one poll (~5s).

const STORAGE_KEY = 'sipsync_table';
const POLL_MS = 5000;
const DEAL_TYPES = ['red', 'white', 'rosé', 'orange', 'sparkling', 'dessert'];
const NEUTRAL_PREFS = {
  wineType: 'any', acidity: 'medium', tannins: 'medium', bodyWeight: 'medium',
  flavorNotes: [], sweetness: 'medium', priceRange: { min: 0, max: null },
};

const NOT_SENT = "That didn't go through. Check your connection and try again.";
// A bottle ceiling as typed. The browser hands over '' for "abc", so the box
// itself is asked whether something unreadable is in it.
const ceilingFrom = (input) => {
  const n = Number(input?.value);
  if (input?.validity?.badInput || (input?.value && !(n >= 1))) return { bad: true };
  return { amount: input?.value ? Math.round(n) : null };
};

const firstName = (name) => (name || 'Guest').split(' ')[0];
const pct = (score) => `${Math.round(score * 100)}%`;
const money = (n) => (n > 0 ? `$${Number.isInteger(n) ? n : Number(n).toFixed(2)}` : null);

function authHeaders(extra = {}) {
  const token = localStorage.getItem('sipsyncToken');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

function credHeaders(creds) {
  return creds
    ? { 'X-Table-Participant': creds.participantId, 'X-Table-Secret': creds.secret }
    : {};
}

// Resolve a taste selection into the preference snapshot + source the
// backend stores. kind 'profile' = the user's own settings/profile;
// kind 'quick' = a catalog quick-pick (or its "no strong preference").
function prefsForSelection(kind, quickPickId, myPreferences) {
  if (kind === 'profile') return { preferences: myPreferences, source: 'profile' };
  if (quickPickId === 'none' || !quickPickId) return { preferences: NEUTRAL_PREFS, source: 'none' };
  const profile = QUIZ_PROFILES.find((p) => p.id === quickPickId);
  return { preferences: profile ? profile.preferences : NEUTRAL_PREFS, source: 'quickpick' };
}

// A top-down round table: seats arranged around it, one per person.
// A seat that appears after the first render pours in — a soft scale
// with a wine-fill rising inside the seat — under a second, and never
// on poll refreshes (only genuinely new participant ids animate).
function TableVisual({ participants, justJoined }) {
  const seatCount = Math.min(12, Math.max(6, participants.length));
  const seats = [];
  for (let i = 0; i < seatCount; i++) {
    const person = participants[i] || null;
    const angle = (i / seatCount) * Math.PI * 2 - Math.PI / 2;
    const x = 50 + 43 * Math.cos(angle);
    const y = 50 + 43 * Math.sin(angle);
    seats.push({ person, x, y, key: person ? person.participantId : `empty-${i}` });
  }
  return (
    <div className="table-visual" role="img" aria-label={`${participants.length} at the table`}>
      <svg className="table-visual-table" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="31" className="tv-tabletop" />
        <circle cx="50" cy="50" r="31" className="tv-rim" />
        <circle cx="50" cy="50" r="24.5" className="tv-inner-ring" />
        <g className="tv-glass">
          <path d="M44.5 37 h11 c0 5.8 -2.4 9.8 -5.5 9.8 c-3.1 0 -5.5 -4 -5.5 -9.8 z" />
          <path d="M46.3 41.5 h7.4 c-.6 2.9 -2 4.6 -3.7 4.6 c-1.7 0 -3.1 -1.7 -3.7 -4.6 z" className="tv-wine" />
          <line x1="50" y1="46.8" x2="50" y2="55" />
          <line x1="45.5" y1="56.5" x2="54.5" y2="56.5" />
        </g>
      </svg>
      {seats.map(({ person, x, y, key }) => (
        <div
          key={key}
          className={`table-seat${person ? ' filled' : ' empty'}${person && justJoined.has(person.participantId) ? ' seat-enter' : ''}`}
          style={{ left: `${x}%`, top: `${y}%` }}
        >
          <span className={`seat-circle${person?.isHost ? ' host' : ''}`}>
            {person ? (
              <>
                <span className="seat-fill" aria-hidden="true" />
                <span className="seat-initials">
                  {person.displayName.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                </span>
              </>
            ) : (
              <svg className="seat-glass" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 3 h10 c0 4.5 -2 8 -5 8 c-3 0 -5 -3.5 -5 -8 z" />
                <line x1="12" y1="11" x2="12" y2="18" />
                <line x1="8.5" y1="19.5" x2="15.5" y2="19.5" />
              </svg>
            )}
          </span>
          {person && <span className="seat-name">{firstName(person.displayName)}</span>}
        </div>
      ))}
      {participants.length > seatCount && (
        <span className="table-visual-more">+{participants.length - seatCount} more</span>
      )}
    </div>
  );
}

function DealBreakerChips({ value, onChange }) {
  const toggle = (type) => {
    onChange(value.includes(type) ? value.filter((t) => t !== type) : [...value, type]);
  };
  return (
    <div className="tm-field">
      <span className="tm-label">Deal-breakers — never show me</span>
      <div className="tm-chips">
        {DEAL_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            className={`tm-chip${value.includes(type) ? ' selected' : ''}`}
            onClick={() => toggle(type)}
            aria-pressed={value.includes(type)}
          >
            {type.charAt(0).toUpperCase() + type.slice(1)}
          </button>
        ))}
      </div>
    </div>
  );
}

function QuickPick({ value, onChange }) {
  return (
    <div className="tm-field">
      <span className="tm-label">Which sounds most like you?</span>
      <div className="tm-quickpick-grid">
        {QUIZ_PROFILES.map((profile) => (
          <button
            key={profile.id}
            type="button"
            className={`tm-quickpick-card${value === profile.id ? ' selected' : ''}`}
            onClick={() => onChange(profile.id)}
          >
            <span className="tm-quickpick-name">{profile.name}</span>
            <span className="tm-quickpick-type">{profile.preferences.wineType} wines</span>
          </button>
        ))}
        <button
          type="button"
          className={`tm-quickpick-card${value === 'none' ? ' selected' : ''}`}
          onClick={() => onChange('none')}
        >
          <span className="tm-quickpick-name">No strong preference</span>
          <span className="tm-quickpick-type">happy with anything</span>
        </button>
      </div>
    </div>
  );
}

// Phase 2 Friends hook: "Stay connected?" — one tap sends a connection
// request to a tablemate (source 'table', via /friends/table-request);
// if they tap too, the second tap accepts and both are connected on
// the spot. Only seats held by signed-in accounts (canConnect) appear.
function TableConnect({ session, creds }) {
  const [statusBySeat, setStatusBySeat] = useState({});
  const [busySeat, setBusySeat] = useState(null);
  const [note, setNote] = useState('');
  if (!session || !creds) return null;
  const others = (session.participants || []).filter(
    (p) => p.participantId !== creds.participantId && p.canConnect
  );
  if (others.length === 0) return null;

  const connect = async (participant) => {
    setBusySeat(participant.participantId);
    setNote('');
    try {
      const res = await fetch(`${API_URL}/friends/table-request`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Table-Participant': creds.participantId,
          'X-Table-Secret': creds.secret,
        },
        body: JSON.stringify({ code: creds.code, targetParticipantId: participant.participantId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not send that.');
      setStatusBySeat((prev) => ({
        ...prev,
        [participant.participantId]: data.status === 'connected' ? 'connected' : 'requested',
      }));
    } catch (e) {
      setNote(e.message);
    }
    setBusySeat(null);
  };

  return (
    <div className="tm-connect">
      <h3>Stay connected?</h3>
      <p className="tm-note">
        Connected friends see each other's saved wines and the ones they love. If they
        tap too, you're connected right away.
      </p>
      {others.map((p) => (
        <div key={p.participantId} className="tm-connect-row">
          <span>{p.displayName}</span>
          {statusBySeat[p.participantId] === 'connected' ? (
            <span className="tm-connect-done">Connected ✓</span>
          ) : statusBySeat[p.participantId] === 'requested' ? (
            <span className="tm-connect-done">Request sent</span>
          ) : (
            <button
              type="button"
              className="tm-secondary"
              disabled={busySeat === p.participantId}
              onClick={() => connect(p)}
            >
              {busySeat === p.participantId ? 'Sending…' : 'Connect'}
            </button>
          )}
        </div>
      ))}
      {note && <p className="tm-error">{note}</p>}
    </div>
  );
}

function TableMode({ user, restaurantId, restaurantName, myPreferences, hasTaste, myProfileLabel: profileLabel, initial, onExit, onStartQuiz, onRequestSignIn }) {
  const { trackEvent } = useEventTracker(user?.userId);
  // Only a taste the person actually gave can be used as theirs; the
  // untouched sliders are not one.
  const myProfileLabel = hasTaste ? profileLabel : null;
  const [phase, setPhase] = useState('boot'); // boot | setup | join | table | moved | ended | error
  const [movedCode, setMovedCode] = useState(''); // the table now open on another device
  const [creds, setCreds] = useState(null); // { code, participantId, secret }
  const [session, setSession] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Create / join form state
  const [joinInfo, setJoinInfo] = useState(null);
  const [joinCode, setJoinCode] = useState(initial?.code || '');
  const [codeInput, setCodeInput] = useState(initial?.code || '');
  const [nameInput, setNameInput] = useState(user?.name || '');
  const [joinKind, setJoinKind] = useState(myProfileLabel ? 'profile' : 'quick');
  const [joinQuickPickId, setJoinQuickPickId] = useState(null);
  const [hostQuickPickId, setHostQuickPickId] = useState(null);
  const [dealBreakers, setDealBreakers] = useState([]);
  const [ceilingInput, setCeilingInput] = useState('');

  // In-table state
  const [justJoined, setJustJoined] = useState(new Set());
  const seenIdsRef = useRef(null);
  const [showMyTastes, setShowMyTastes] = useState(false);
  const [myKind, setMyKind] = useState(hasTaste ? 'profile' : 'quick');
  const [myQuickPickId, setMyQuickPickId] = useState(null);
  const [myDealBreakers, setMyDealBreakers] = useState([]);
  const [ceilingDraft, setCeilingDraft] = useState('');
  const ceilingRef = useRef(null);
  const [pickShared, setPickShared] = useState('');
  const [failed, setFailed] = useState({}); // what didn't go through, by button
  const [serverWine, setServerWine] = useState(null); // { wine, backupPool }
  const [savedPick, setSavedPick] = useState(false);
  const [savingPick, setSavingPick] = useState(false);
  const [shareNote, setShareNote] = useState('');
  const [picking, setPicking] = useState(null); // wineId being saved as the pick
  const [pickFailed, setPickFailed] = useState(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  useBackCloses(true, onExit);
  useEffect(() => { window.scrollTo(0, 0); }, [phase]);

  const code = creds?.code || initial?.code || '';

  // Stored credentials are scoped to the account that earned them:
  // the seat pointer lives on the device, and on a shared phone a
  // different account may be signed in later. Readers (the rejoin
  // banner, the boot routing below) only honor creds whose userId
  // matches the signed-in account — an anonymous guest's creds carry
  // a null userId and are honored only while still anonymous.
  const credsBelongToMe = useCallback(
    (stored) => !!stored && (stored.userId || null) === (user?.userId || null),
    [user?.userId]
  );

  const storeCreds = useCallback((next) => {
    setCreds(next);
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...next, userId: user?.userId || null }));
    else localStorage.removeItem(STORAGE_KEY);
  }, [user?.userId]);

  const fetchSession = useCallback(async (activeCreds) => {
    try {
      const response = await fetch(`${API_URL}/tables/${activeCreds.code}`, {
        headers: authHeaders(credHeaders(activeCreds)),
      });
      // 403 is about this seat, not the sign-in: opening the table on a second
      // device moves the seat there. The same account can move it back.
      if (response.status === 403 && user?.userId) {
        storeCreds(null);
        setMovedCode(activeCreds.code);
        setPhase('moved');
        return null;
      }
      if (response.status === 403 || response.status === 404) {
        storeCreds(null);
        setError('That table is no longer available.');
        setPhase('error');
        return null;
      }
      if (!response.ok) return null;
      const data = await response.json();
      setSession(data);
      if (data.status === 'closed') {
        localStorage.removeItem(STORAGE_KEY);
        setPhase('ended');
      }
      return data;
    } catch (e) {
      return null; // transient — the next poll retries
    }
  }, [storeCreds, user?.userId]);

  // Server-side seat recovery: my stored credentials are gone (signed
  // out and back in, or a new device) but the server still holds my
  // seat. POST /resume rotates my participant secret and hands back
  // fresh credentials for the SAME participant — never a second seat.
  // Resolves true when a seat was recovered.
  const resumeFromServer = useCallback(async (resumeCode) => {
    if (!user?.userId || !resumeCode) return false;
    try {
      const response = await fetch(`${API_URL}/tables/${resumeCode}/resume`, {
        method: 'POST',
        headers: authHeaders(),
      });
      if (!response.ok) return false;
      const data = await response.json().catch(() => ({}));
      if (!data.participantId || !data.secret) return false;
      const next = { code: resumeCode, participantId: data.participantId, secret: data.secret };
      storeCreds(next);
      setPhase('table');
      await fetchSession(next);
      return true;
    } catch (e) {
      return false;
    }
  }, [user?.userId, storeCreds, fetchSession]);

  const bringBack = async () => {
    setBusy(true);
    setError('');
    const resumed = await resumeFromServer(movedCode);
    if (!resumed) setError("We couldn't open it here. The table may have ended, or you may have left it.");
    setBusy(false);
  };

  // Boot: route the initial intent.
  useEffect(() => {
    if (initial?.kind === 'session' && initial.creds && credsBelongToMe(initial.creds)) {
      setCreds(initial.creds);
      setPhase('table');
      fetchSession(initial.creds);
    } else if (initial?.kind === 'session' && initial.creds?.code) {
      // A seat pointer that belongs to a different account (shared
      // device): never resume their seat. If THIS account is itself a
      // participant at that table, the server resumes my own seat;
      // otherwise land on the join form to take a seat of my own.
      const foreignCode = initial.creds.code;
      setJoinCode(foreignCode);
      resumeFromServer(foreignCode).then((resumed) => {
        if (!resumed) setPhase('join');
      });
    } else if (initial?.kind === 'join') {
      // Already seated at this table (e.g. the join link was re-opened
      // or the page refreshed)? Go straight back to the seat instead of
      // joining a second time — but only when the stored seat is this
      // account's. Another account's stored seat (shared device) must
      // not seat the visitor as that participant: they join afresh.
      let stored = null;
      try { stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { /* ignore */ }
      if (stored && stored.code === initial.code && credsBelongToMe(stored)) {
        setCreds(stored);
        setPhase('table');
        fetchSession(stored);
      } else if (user?.userId && initial.code) {
        // No stored seat on this device (the sign-out/sign-in cycle
        // dropped it): ask the server whether this account already
        // holds a seat at this table before offering the join form —
        // a re-opened link must never seat the same account twice.
        resumeFromServer(initial.code).then((resumed) => {
          if (!resumed) setPhase('join');
        });
      } else {
        setPhase('join');
      }
    } else {
      setPhase('setup');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Join animation bookkeeping: only ids that appear after the first
  // payload count as "just joined"; the first render never animates.
  useEffect(() => {
    if (!session) return undefined;
    const ids = session.participants.map((p) => p.participantId);
    if (seenIdsRef.current === null) {
      seenIdsRef.current = new Set(ids);
      return undefined;
    }
    const fresh = ids.filter((id) => !seenIdsRef.current.has(id));
    if (fresh.length === 0) return undefined;
    fresh.forEach((id) => seenIdsRef.current.add(id));
    setJustJoined((prev) => new Set([...prev, ...fresh]));
    const timer = setTimeout(() => {
      setJustJoined((prev) => {
        const next = new Set(prev);
        fresh.forEach((id) => next.delete(id));
        return next;
      });
    }, 1500);
    return () => clearTimeout(timer);
  }, [session]);

  // Poll while the table is live and the tab is visible.
  useEffect(() => {
    if (phase !== 'table' || !creds) return undefined;
    let stopped = false;
    const tick = () => {
      if (!stopped && document.visibilityState === 'visible') fetchSession(creds);
    };
    const interval = setInterval(tick, POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [phase, creds, fetchSession]);

  // Join landing: look up the table's public facts for a code.
  const lookupJoin = useCallback(async (lookupCode) => {
    const clean = (lookupCode || '').trim().toUpperCase();
    if (!clean) return;
    setBusy(true);
    setError('');
    // Typing the code of a table you're already at takes you back to your
    // seat, never to a second one.
    let mine = null;
    try { mine = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { /* ignore */ }
    if (mine?.code === clean && credsBelongToMe(mine)) {
      setCreds(mine);
      setPhase('table');
      fetchSession(mine);
      setBusy(false);
      return;
    }
    if (await resumeFromServer(clean)) { setBusy(false); return; }
    try {
      const response = await fetch(`${API_URL}/tables/${clean}/info`, { headers: authHeaders() });
      if (handleSessionExpired(response)) return;
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setJoinInfo(null);
        setError(data.error || 'No table with that code.');
        return;
      }
      setJoinInfo(data);
      setCodeInput(clean);
    } catch (e) {
      setError('Network error — check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }, [credsBelongToMe, fetchSession, resumeFromServer]);

  useEffect(() => {
    if (phase === 'join' && joinCode) lookupJoin(joinCode);
  }, [phase, joinCode, lookupJoin]);

  const handleCreate = async () => {
    if (!restaurantId) return;
    const { amount: ceiling, bad } = ceilingFrom(ceilingRef.current);
    if (bad) { setError('Enter a dollar amount for the bottle ceiling, or leave it blank.'); return; }
    setBusy(true);
    setError('');
    try {
      const { preferences, source } = prefsForSelection(hasTaste ? 'profile' : 'quick', hostQuickPickId, myPreferences);
      const response = await fetch(`${API_URL}/tables`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          restaurantId,
          ceiling,
          host: {
            displayName: nameInput,
            preferences,
            dealBreakers: { excludedTypes: dealBreakers },
            source,
          },
        }),
      });
      if (handleSessionExpired(response)) return;
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || 'Could not start the table.');
        return;
      }
      const next = { code: data.code, participantId: data.participantId, secret: data.secret };
      storeCreds(next);
      trackEvent('table_created', { restaurantId });
      setPhase('table');
      await fetchSession(next);
    } catch (e) {
      setError('Network error — check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    if (!joinInfo) return;
    setBusy(true);
    setError('');
    try {
      const { preferences, source } = prefsForSelection(joinKind, joinQuickPickId, myPreferences);
      const response = await fetch(`${API_URL}/tables/${joinInfo.code}/join`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          displayName: nameInput,
          preferences,
          dealBreakers: { excludedTypes: dealBreakers },
          source,
        }),
      });
      if (handleSessionExpired(response)) return;
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || 'Could not join that table.');
        return;
      }
      const next = { code: joinInfo.code, participantId: data.participantId, secret: data.secret };
      storeCreds(next);
      trackEvent('table_joined', { restaurantId: joinInfo.restaurantId });
      setPhase('table');
      await fetchSession(next);
    } catch (e) {
      setError('Network error — check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const me = session?.participants.find((p) => p.participantId === creds?.participantId) || null;
  const isHost = !!me?.isHost;

  // Seed the "my tastes" editor from my participant record, once.
  const seededForRef = useRef(null);
  useEffect(() => {
    if (!me || seededForRef.current === me.participantId) return;
    seededForRef.current = me.participantId;
    setMyDealBreakers(me.excludedTypes || []);
    if (me.source === 'profile') {
      setMyKind('profile');
    } else if (me.source === 'none') {
      setMyKind('quick');
      setMyQuickPickId('none');
    } else {
      setMyKind('quick');
      setMyQuickPickId(null);
    }
  }, [me]);

  const applyMyTastes = async () => {
    if (!creds) return;
    setBusy(true);
    setFailed({});
    try {
      const { preferences, source } = prefsForSelection(myKind, myQuickPickId, myPreferences);
      const response = await fetch(`${API_URL}/tables/${creds.code}/me`, {
        method: 'PATCH',
        headers: authHeaders(credHeaders(creds)),
        body: JSON.stringify({
          preferences,
          dealBreakers: { excludedTypes: myDealBreakers },
          source,
        }),
      });
      if (response.ok) {
        setSession(await response.json());
        setShowMyTastes(false);
      } else {
        setFailed({ tastes: NOT_SENT });
      }
    } catch (e) {
      setFailed({ tastes: NOT_SENT });
    } finally {
      setBusy(false);
    }
  };

  const applyCeiling = async (ceiling) => {
    if (!creds) return;
    setBusy(true);
    setFailed({});
    try {
      const response = await fetch(`${API_URL}/tables/${creds.code}/ceiling`, {
        method: 'POST',
        headers: authHeaders(credHeaders(creds)),
        body: JSON.stringify({ ceiling }),
      });
      if (!response.ok) throw new Error('not saved');
      setSession(await response.json());
      setCeilingDraft('');
    } catch (e) {
      setFailed({ ceiling: NOT_SENT });
    } finally {
      setBusy(false);
    }
  };
  // Removing the ceiling has its own button, so a blank or unreadable amount
  // never removes it.
  const setCeiling = () => {
    const { amount } = ceilingFrom(ceilingRef.current);
    if (amount) applyCeiling(amount);
    else setFailed({ ceiling: 'Enter a dollar amount.' });
  };

  // Reading about a wine (openCard) and choosing it for everyone are two
  // separate taps.
  const recordPick = async (wine) => {
    if (!creds) return;
    setPicking(wine.wineId);
    setPickFailed(null);
    try {
      const response = await fetch(`${API_URL}/tables/${creds.code}/pick`, {
        method: 'POST',
        headers: authHeaders(credHeaders(creds)),
        body: JSON.stringify({ wineId: wine.wineId }),
      });
      if (!response.ok) throw new Error('not saved');
      setSession(await response.json());
      trackEvent('table_pick_shown', { restaurantId: session?.restaurantId, wineId: wine.wineId });
    } catch (e) {
      setPickFailed(wine.wineId);
    } finally {
      setPicking(null);
    }
  };

  const openCard = (wine, pool) => setServerWine({ wine, backupPool: pool });

  const handleLeave = async () => {
    if (creds) {
      try {
        await fetch(`${API_URL}/tables/${creds.code}/me`, {
          method: 'DELETE',
          headers: authHeaders(credHeaders(creds)),
        });
      } catch (e) { /* leaving locally regardless */ }
    }
    storeCreds(null);
    onExit();
  };

  const handleEndTable = async () => {
    if (!creds) return;
    setBusy(true);
    setFailed({});
    try {
      const response = await fetch(`${API_URL}/tables/${creds.code}/close`, {
        method: 'POST',
        headers: authHeaders(credHeaders(creds)),
      });
      if (response.ok) {
        const data = await response.json();
        setSession(data);
        localStorage.removeItem(STORAGE_KEY);
        setPhase('ended');
      } else {
        setFailed({ end: NOT_SENT });
      }
    } catch (e) {
      setFailed({ end: NOT_SENT });
    } finally {
      setBusy(false);
    }
  };

  // The pick, as the save endpoint takes it.
  const pickToSave = session?.pick && {
    restaurantId: session.restaurantId,
    wineId: session.pick.wineId,
    wineName: session.pick.displayName,
    restaurantName: session.restaurantName,
    wineType: session.pick.type || '',
    acidity: session.pick.acidity || '',
    tannins: session.pick.tannins || '',
    bodyWeight: session.pick.bodyWeight || '',
    sweetnessLevel: session.pick.sweetnessLevel || '',
    price: session.pick.price || 0,
    glassPrice: session.pick.glassPrice || 0,
    region: session.pick.region || '',
  };
  // Kept so tomorrow can ask how it was.
  useEffect(() => {
    if (pickToSave) keepTablePick(pickToSave, user?.userId || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickToSave?.wineId]);

  const handleSavePick = async () => {
    const pick = session?.pick;
    if (!pick || savingPick) return;
    if (!user?.userId) {
      if (onRequestSignIn) onRequestSignIn('save', pickToSave);
      return;
    }
    setSavingPick(true);
    setFailed({});
    try {
      const response = await fetch(`${API_URL}/pairings/save-pairing`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          userId: user.userId,
          ...pickToSave,
        }),
      });
      if (response.ok) {
        setSavedPick(true);
        trackEvent('table_pick_saved', { restaurantId: session.restaurantId, wineId: pick.wineId });
      } else if (!handleSessionExpired(response)) {
        setFailed({ save: NOT_SENT });
      }
    } catch (e) {
      setFailed({ save: NOT_SENT });
    } finally {
      setSavingPick(false);
    }
  };

  const shareTable = async () => {
    const url = sharedLink(`${window.location.origin}/table/${code}`, 'table');
    const result = await shareContent({
      title: 'Join my table on SipSync',
      text: `Join my table at ${session?.restaurantName || restaurantName} on SipSync — code ${code}`,
      url,
    });
    if (wasShared(result)) trackEvent('content_shared', { shareType: 'table', restaurantId: session?.restaurantId });
    setShareNote(result === 'copied' ? 'Link copied' : result === 'failed' ? 'Could not share the link' : '');
    if (result === 'copied' || result === 'failed') setTimeout(() => setShareNote(''), 3000);
  };

  const sharePick = async () => {
    const pick = session?.pick;
    if (!pick) return;
    const result = await shareContent({
      title: 'Our table pick on SipSync',
      text: `We picked the ${pick.displayName} at ${session.restaurantName}${pick.price ? ` — $${pick.price} a bottle` : ''}.`,
      url: restaurantLink(session.restaurantId, 'table-pick'),
    });
    setPickShared({ shared: 'Sent ✓', copied: 'Link copied. Paste it in a message.', failed: "Couldn't share it. Please try again." }[result] || '');
    if (wasShared(result)) trackEvent('content_shared', { shareType: 'table_pick', restaurantId: session.restaurantId });
  };

  const lanePool = () => {
    const lanes = session?.lanes;
    if (!lanes) return [];
    return [...lanes.greatForEveryone, ...lanes.goodCompromise]
      .map((entry) => ({ ...entry.wine, matchScore: entry.avgScore }));
  };

  const renderLaneWine = (entry, lane) => {
    const wine = entry.wine;
    const isPick = session?.pick?.wineId === wine.wineId;
    const priceBits = [
      money(wine.price) ? `${money(wine.price)} bottle` : null,
      money(wine.glassPrice) ? `${money(wine.glassPrice)} glass` : null,
    ].filter(Boolean).join(' · ');
    return (
      <div key={`${lane}-${wine.wineId}`} className={`tm-wine${isPick ? ' is-pick' : ''}`}>
        <button type="button" className="tm-wine-main" onClick={() => openCard(wine, lanePool())}>
          <span className="tm-wine-name">{wine.displayName}</span>
          <span className="tm-wine-meta">
            {[wine.type, wine.region].filter(Boolean).join(' · ')}{priceBits ? ` · ${priceBits}` : ''}
          </span>
          <span className="tm-wine-scores">
            {entry.perPerson.map((person) => (
              <span key={person.participantId} className="tm-score-chip">
                {firstName(person.displayName)} {pct(person.score)}
              </span>
            ))}
          </span>
        </button>
        {isPick ? <span className="tm-pick-tag">The table's pick</span> : (
          <div className="tm-pick-row">
            {pickFailed === wine.wineId && <span className="tm-pick-failed" role="alert">That didn't save. Try again.</span>}
            <button
              type="button"
              className="tm-secondary"
              aria-label={`Pick ${wine.displayName} for the table`}
              disabled={!!picking}
              onClick={() => recordPick(wine)}
            >
              {picking === wine.wineId ? 'Picking…' : 'Pick for the table'}
            </button>
          </div>
        )}
      </div>
    );
  };

  if (phase === 'boot') {
    return <div className="table-mode"><p className="tm-note">Opening your table…</p></div>;
  }

  if (phase === 'moved') {
    return (
      <div className="table-mode">
        <button type="button" className="tm-back" onClick={onExit}>← Back to Find Wines</button>
        <h1 className="tm-title">Your table is open somewhere else</h1>
        <p className="tm-note">You opened it on another device or browser. You can bring it back here.</p>
        {error && <p className="tm-error">{error}</p>}
        <button type="button" className="tm-primary" disabled={busy} onClick={bringBack}>
          {busy ? 'Opening…' : 'Use it here'}
        </button>
      </div>
    );
  }

  if (phase === 'error') {
    return (
      <div className="table-mode">
        <button type="button" className="tm-back" onClick={onExit}>← Back to Find Wines</button>
        <p className="tm-error">{error || 'Something went wrong with that table.'}</p>
      </div>
    );
  }

  if (phase === 'setup') {
    return (
      <div className="table-mode">
        <button type="button" className="tm-back" onClick={onExit}>← Back to Find Wines</button>
        <h1 className="tm-title">Ordering for the table?</h1>
        <p className="tm-note">
          Start a table at <strong>{restaurantName}</strong>. Everyone joins with a link or
          code, adds their tastes, and SipSync finds the bottle that works for the whole table.
        </p>
        <div className="tm-field">
          <label className="tm-label" htmlFor="tm-host-name">Your name at the table</label>
          <input
            id="tm-host-name"
            className="tm-input"
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            maxLength={40}
          />
        </div>
        {!hasTaste && <QuickPick value={hostQuickPickId} onChange={setHostQuickPickId} />}
        {hasTaste && <p className="tm-note">
          You'll join with {myProfileLabel ? <>your taste profile (<strong>{myProfileLabel}</strong>)</> : <>your current Find Wines settings</>}.
          You can change them at the table.
        </p>}
        <DealBreakerChips value={dealBreakers} onChange={setDealBreakers} />
        <div className="tm-field">
          <label className="tm-label" htmlFor="tm-ceiling">Bottle ceiling (optional)</label>
          <input
            id="tm-ceiling"
            ref={ceilingRef}
            className="tm-input tm-input-short"
            type="number"
            inputMode="numeric"
            min="1"
            placeholder="No ceiling"
            value={ceilingInput}
            onChange={(e) => setCeilingInput(e.target.value)}
          />
        </div>
        {error && <p className="tm-error">{error}</p>}
        <button type="button" className="tm-primary" onClick={handleCreate} disabled={busy || (!hasTaste && !hostQuickPickId)}>
          {busy ? 'Starting…' : 'Start the table'}
        </button>
      </div>
    );
  }

  if (phase === 'join') {
    const showCodeRow = !joinCode || (!joinInfo && !busy);
    return (
      <div className="table-mode">
        <button type="button" className="tm-back" onClick={onExit}>← Back to Find Wines</button>
        <h1 className="tm-title">Join a table</h1>
        {showCodeRow && (
          <div className="tm-field">
            <label className="tm-label" htmlFor="tm-code">Table code</label>
            <div className="tm-code-row">
              <input
                id="tm-code"
                className="tm-input tm-code-input"
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="ABC123"
                autoCapitalize="characters"
              />
              <button type="button" className="tm-secondary" onClick={() => lookupJoin(codeInput)} disabled={busy}>
                Find table
              </button>
            </div>
          </div>
        )}
        {busy && !joinInfo && <p className="tm-note">Finding your table…</p>}
        {error && <p className="tm-error">{error}</p>}
        {joinInfo && joinInfo.status === 'closed' && (
          <p className="tm-error">That table has already ended.</p>
        )}
        {joinInfo && joinInfo.status === 'open' && (
          <>
            <p className="tm-note">
              <strong>{joinInfo.restaurantName}</strong> — {joinInfo.participantCount} already at the table.
            </p>
            <div className="tm-field">
              <label className="tm-label" htmlFor="tm-guest-name">Your name at the table</label>
              <input
                id="tm-guest-name"
                className="tm-input"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={40}
              />
            </div>
            <div className="tm-field">
              <span className="tm-label">Your tastes</span>
              <div className="tm-chips">
                {myProfileLabel && (
                  <button
                    type="button"
                    className={`tm-chip${joinKind === 'profile' ? ' selected' : ''}`}
                    onClick={() => setJoinKind('profile')}
                  >
                    My profile ({myProfileLabel})
                  </button>
                )}
                <button
                  type="button"
                  className={`tm-chip${joinKind === 'quick' ? ' selected' : ''}`}
                  onClick={() => setJoinKind('quick')}
                >
                  Quick pick
                </button>
              </div>
            </div>
            {joinKind === 'quick' && (
              <QuickPick value={joinQuickPickId} onChange={setJoinQuickPickId} />
            )}
            <DealBreakerChips value={dealBreakers} onChange={setDealBreakers} />
            <button
              type="button"
              className="tm-primary"
              onClick={handleJoin}
              disabled={busy || (joinKind === 'quick' && !joinQuickPickId)}
            >
              {busy ? 'Joining…' : 'Join the table'}
            </button>
          </>
        )}
      </div>
    );
  }

  if (phase === 'ended') {
    const pick = session?.pick;
    return (
      <div className="table-mode">
        <button type="button" className="tm-back" onClick={onExit}>← Back to Find Wines</button>
        <h1 className="tm-title">Table's over</h1>
        <p className="tm-note">{session?.restaurantName}</p>
        {pick ? (
          <div className="tm-end-pick">
            <span className="tm-label">The table picked</span>
            <p className="tm-end-wine">{pick.displayName}</p>
            <p className="tm-wine-meta">
              {[money(pick.price) ? `${money(pick.price)} bottle` : null, money(pick.glassPrice) ? `${money(pick.glassPrice)} glass` : null]
                .filter(Boolean).join(' · ')}
            </p>
            <div className="tm-actions">
              <button type="button" className="tm-primary" onClick={() => openCard(pick, [])}>
                Show the server
              </button>
              <button type="button" className="tm-secondary" onClick={handleSavePick} disabled={savingPick || savedPick}>
                {savedPick ? 'Saved ✓' : savingPick ? 'Saving…' : 'Save this pick'}
              </button>
              <button type="button" className="tm-secondary" onClick={sharePick}>
                Send this pick
              </button>
            </div>
            {pickShared && <p className="tm-note" role="status">{pickShared}</p>}
            {failed.save && <p className="tm-error" role="alert">{failed.save}</p>}
          </div>
        ) : (
          <p className="tm-note">No pick was recorded at this table.</p>
        )}
        <TableConnect session={session} creds={creds} />
        {me && me.source !== 'profile' && onStartQuiz && (
          <p className="tm-note">
            Liked your quick pick?{' '}
            <button type="button" className="tm-link" onClick={onStartQuiz}>
              Keep your wine type — take the quiz (about 12 quick questions)
            </button>
          </p>
        )}
        {serverWine && (
          <ServerCard
            wine={serverWine.wine}
            restaurantName={session?.restaurantName || ''}
            preferences={hasTaste ? myPreferences : null}
            backupPool={serverWine.backupPool}
            userId={user?.userId}
            onClose={() => setServerWine(null)}
          />
        )}
      </div>
    );
  }

  // phase === 'table'
  if (!session) {
    return <div className="table-mode"><p className="tm-note">Loading your table…</p></div>;
  }
  const participants = session.participants || [];
  const lanes = session.lanes || { greatForEveryone: [], goodCompromise: [], btgPicks: [] };
  return (
    <div className="table-mode">
      <button type="button" className="tm-back" onClick={onExit}>← Back to Find Wines</button>
      <div className="tm-table-head">
        <div>
          <h1 className="tm-title">{session.restaurantName || restaurantName}</h1>
          <p className="tm-code-display">Code <strong>{code}</strong></p>
          <p className="tm-code-hint">Friends can enter this under “Join table with code” on Find Wines.</p>
        </div>
        <button type="button" className="tm-secondary" onClick={shareTable}>
          Share link
        </button>
      </div>
      {shareNote && <p className="tm-note">{shareNote}</p>}

      <TableVisual participants={participants} justJoined={justJoined} />
      <p className="tm-note tm-center">
        {participants.length} at the table — seats fill as people join.
        New joins appear within a few seconds.
      </p>

      <TableConnect session={session} creds={creds} />

      {session.pick && (
        <div className="tm-pick-banner">
          <span>The table picked <strong>{session.pick.displayName}</strong></span>
          <button type="button" className="tm-secondary" onClick={() => openCard(session.pick, lanePool())}>
            Show the server
          </button>
        </div>
      )}

      {lanes.greatForEveryone.length > 0 && (
        <div className="tm-lane">
          <h3>Great for everyone</h3>
          {lanes.greatForEveryone.map((entry) => renderLaneWine(entry, 'great'))}
        </div>
      )}
      {lanes.goodCompromise.length > 0 && (
        <div className="tm-lane">
          <h3>Good compromise</h3>
          {lanes.goodCompromise.map((entry) => renderLaneWine(entry, 'compromise'))}
        </div>
      )}
      {lanes.greatForEveryone.length === 0 && lanes.goodCompromise.length === 0 && (
        <p className="tm-note">
          {participants.every((p) => p.source === 'none')
            ? "Nobody has said what they like yet. Tap Change my tastes and pick a style, and the table's matches will show here."
            : <>No bottle clears the table's filters yet — loosen a deal-breaker or the ceiling and the picks will land here.</>}
        </p>
      )}
      {lanes.btgPicks.length > 0 && (
        <div className="tm-lane">
          <h3>By the glass, one each</h3>
          {lanes.btgPicks.map((pickEntry) => (
            <div key={pickEntry.participantId} className="tm-wine">
              <button type="button" className="tm-wine-main" onClick={() => openCard(pickEntry.wine, [])}>
                <span className="tm-wine-name">{pickEntry.wine.displayName}</span>
                <span className="tm-wine-meta">
                  For {firstName(pickEntry.displayName)} · {money(pickEntry.wine.glassPrice)} a glass · {pct(pickEntry.score)} match
                </span>
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="tm-my-tastes">
        <button type="button" className="tm-link" onClick={() => setShowMyTastes((v) => !v)}>
          {showMyTastes ? 'Hide my tastes' : 'Change my tastes'}
        </button>
        {showMyTastes && (
          <div>
            <div className="tm-chips">
              {myProfileLabel && (
                <button
                  type="button"
                  className={`tm-chip${myKind === 'profile' ? ' selected' : ''}`}
                  onClick={() => setMyKind('profile')}
                >
                  My profile ({myProfileLabel})
                </button>
              )}
              <button
                type="button"
                className={`tm-chip${myKind === 'quick' ? ' selected' : ''}`}
                onClick={() => setMyKind('quick')}
              >
                Quick pick
              </button>
            </div>
            {myKind === 'quick' && (
              <QuickPick value={myQuickPickId} onChange={setMyQuickPickId} />
            )}
            <DealBreakerChips value={myDealBreakers} onChange={setMyDealBreakers} />
            <button
              type="button"
              className="tm-primary"
              onClick={applyMyTastes}
              disabled={busy || (myKind === 'quick' && !myQuickPickId)}
            >
              Update my tastes
            </button>
            {failed.tastes && <p className="tm-error" role="alert">{failed.tastes}</p>}
          </div>
        )}
      </div>

      {isHost && (
        <div className="tm-host-row">
          <span className="tm-label">Bottle ceiling {session.ceiling ? `— $${session.ceiling}` : '— none'}</span>
          <input
            className="tm-input tm-input-short"
            type="number"
            inputMode="numeric"
            min="1"
            placeholder="Amount"
            aria-label="New bottle ceiling in dollars"
            ref={ceilingRef}
            value={ceilingDraft}
            onChange={(e) => setCeilingDraft(e.target.value)}
          />
          <button type="button" className="tm-secondary" onClick={setCeiling} disabled={busy}>
            Set
          </button>
          {session.ceiling > 0 && (
            <button type="button" className="tm-link" onClick={() => applyCeiling(null)} disabled={busy}>
              Remove ceiling
            </button>
          )}
          {failed.ceiling && <p className="tm-error" role="alert">{failed.ceiling}</p>}
        </div>
      )}

      <div className="tm-actions tm-footer-actions">
        {isHost && confirmEnd ? (
          <div className="tm-confirm" role="alertdialog" aria-label="End the table?">
            <p>End the table for everyone? It can't be reopened.</p>
            <button type="button" className="tm-secondary" onClick={() => setConfirmEnd(false)} disabled={busy}>
              Keep it open
            </button>
            <button type="button" className="tm-danger" onClick={handleEndTable} disabled={busy}>
              {busy ? 'Ending…' : 'Yes, end it'}
            </button>
            {failed.end && <p className="tm-error" role="alert">{failed.end}</p>}
          </div>
        ) : isHost ? (
          <button type="button" className="tm-danger" onClick={() => setConfirmEnd(true)}>
            End table
          </button>
        ) : (
          <button type="button" className="tm-danger" onClick={handleLeave}>
            Leave table
          </button>
        )}
      </div>

      {serverWine && (
        <ServerCard
          wine={serverWine.wine}
          restaurantName={session.restaurantName || ''}
          preferences={hasTaste ? myPreferences : null}
          backupPool={serverWine.backupPool}
          userId={user?.userId}
          onClose={() => setServerWine(null)}
        />
      )}
    </div>
  );
}

export default TableMode;
