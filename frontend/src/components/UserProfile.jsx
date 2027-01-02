import React, { useState, useEffect, useRef } from 'react';
import '../styles/UserProfile.css';
import PolarGraph from './PolarGraph';
import ServerCard from './ServerCard';
import { useEventTracker } from '../hooks/useEventTracker';
import { restaurantLink, sharedLink, shareContent } from '../utils/share';
import WineOriginMap from './WineOriginMap';
import WinesILove from './WinesILove';
import { ratingsNote, dropTablePick } from '../utils/ratings';
import { API_URL } from '../config';
import { OFFLINE } from '../utils/messages';
import { QUIZ_PROFILES, currentProfileName, currentPreferences } from '../utils/quizProfiles';
import { handleSessionExpired } from '../utils/sessionExpiry';
import { wineIdentityKey, normalizeIdentityText } from '../utils/wineIdentity';
import { binnysUrlForDisplayName } from '../utils/binnys';
import { tasteWord } from '../utils/wineDisplay';
import {
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line,
} from 'recharts';


function UserProfile({ user, onRetakeQuiz, onSavedWines, focusUnrated, onFocusHandled, inviteToken, onInviteHandled, themePref = 'system', onThemePrefChange = () => {}, onAccountDeleted = () => {}, onOpenRestaurant = () => {}, tablePick, onTablePickHandled = () => {} }) {
  const [pairingHistory, setPairingHistory] = useState([]);
  const [visitedRestaurants, setVisitedRestaurants] = useState([]);
  const [quizProfile, setQuizProfile] = useState(null);
  const [savedPreferences, setSavedPreferences] = useState(null);
  const [customProfiles, setCustomProfiles] = useState([]);
  const [editingProfileId, setEditingProfileId] = useState(null);
  const [editingProfileName, setEditingProfileName] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [pendingProfile, setPendingProfile] = useState(null);
  const [userAnalytics, setUserAnalytics] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [recommendations, setRecommendations] = useState([]);
  const [recsLoading, setRecsLoading] = useState(true);
  const [ratingModal, setRatingModal] = useState(null);
  const [ratingError, setRatingError] = useState('');
  const [ratingSaving, setRatingSaving] = useState(false);
  const [removingPairingId, setRemovingPairingId] = useState(null);
  const [askRemove, setAskRemove] = useState(null); // the saved wine, or custom profile, about to go
  const [removeError, setRemoveError] = useState('');
  // Phase 1 item 2: the saved wine currently shown on the server card.
  const [serverWine, setServerWine] = useState(null);
  // Phase 1 item 5: "send this pick" share feedback.
  const [sharedPickId, setSharedPickId] = useState(null);
  // Phase 2 Friends: collapsed-by-default section. Friends see
  // each other's saved wines; there is no setting for it.
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [friendsLoaded, setFriendsLoaded] = useState(false);
  const [invitePath, setInvitePath] = useState(null);
  const [friendRequests, setFriendRequests] = useState([]);
  const [friendsList, setFriendsList] = useState([]);
  const [friendsBusy, setFriendsBusy] = useState(false);
  const [friendsError, setFriendsError] = useState('');
  const [askReset, setAskReset] = useState(false);
  const [askFriend, setAskFriend] = useState(null); // { id, action: 'remove' | 'block' }
  const [friendsNotice, setFriendsNotice] = useState('');
  const [sharedView, setSharedView] = useState(null);
  const [pendingInvite, setPendingInvite] = useState(null); // { token, inviterFirstName }
  const [inviteRequestState, setInviteRequestState] = useState('');
  const { trackEvent } = useEventTracker(user?.userId);
  const [showAllPairings, setShowAllPairings] = useState(false);
  const [showAllRestaurants, setShowAllRestaurants] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [askDelete, setAskDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const firstUnratedRef = useRef(null);

  useEffect(() => {
    if (user && user.userId) {
      fetchUserData();
      fetchRecommendations();
    }
  }, [user?.userId]);

  // The reminder about last night's table opens straight on the question.
  useEffect(() => {
    if (tablePick && !loading) setRatingModal({ wineName: tablePick.wineName, unsaved: tablePick });
  }, [tablePick, loading]);

  useEffect(() => {
    if (focusUnrated && !loading && firstUnratedRef.current) {
      firstUnratedRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (onFocusHandled) onFocusHandled();
    }
  }, [focusUnrated, loading]);

  const deleteAccount = async () => {
    setDeleting(true);
    setDeleteError('');
    try {
      const response = await fetch(`${API_URL}/auth/account`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
      });
      if (handleSessionExpired(response)) return;
      if (response.ok) {
        onAccountDeleted();
        return;
      }
      const data = await response.json().catch(() => ({}));
      setDeleteError(data.error || "We couldn't delete your account. Please try again.");
    } catch (err) {
      setDeleteError(OFFLINE);
    }
    setDeleting(false);
  };

  // --- Phase 2 Friends -------------------------------------------------
  const friendsHeaders = () => ({
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}`,
  });

  const loadFriends = async () => {
    try {
      const [listRes, reqRes, linkRes] = await Promise.all([
        fetch(`${API_URL}/friends`, { headers: friendsHeaders() }),
        fetch(`${API_URL}/friends/requests`, { headers: friendsHeaders() }),
        fetch(`${API_URL}/friends/invite-link`, { method: 'POST', headers: friendsHeaders() }),
      ]);
      if (listRes.ok) {
        const d = await listRes.json();
        setFriendsList(d.friends || []);
      }
      if (reqRes.ok) {
        const d = await reqRes.json();
        setFriendRequests(d.requests || []);
      }
      if (linkRes.ok) {
        const d = await linkRes.json();
        setInvitePath(d.path || null);
      }
    } catch (e) {
      setFriendsError('Could not load your friends just now.');
    }
    setFriendsLoaded(true);
  };

  // Load once when Profile opens so the collapsed header can show a
  // pending-request count; the section itself stays collapsed.
  useEffect(() => {
    if (user && user.userId && !friendsLoaded) {
      loadFriends();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.userId]);

  // An invite link landed here after sign-in: open the section and
  // fetch the inviter's first name for the connect prompt.
  useEffect(() => {
    if (inviteToken && user?.userId) {
      setFriendsOpen(true);
      setPendingInvite({ token: inviteToken, inviterFirstName: null });
      setInviteRequestState('checking');
      fetch(`${API_URL}/friends/invite/${inviteToken}`)
        .then(async (r) => {
          if (r.status === 404) { setInviteRequestState('expired'); return; }
          if (r.ok) setPendingInvite({ token: inviteToken, inviterFirstName: (await r.json()).inviterFirstName || 'A friend' });
          setInviteRequestState('');
        })
        // No answer: the connect button will surface any problem.
        .catch(() => setInviteRequestState(''));
      if (onInviteHandled) onInviteHandled();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inviteToken]);

  const sendInviteRequest = async () => {
    if (!pendingInvite) return;
    setFriendsBusy(true);
    setFriendsError('');
    try {
      const res = await fetch(`${API_URL}/friends/invite/${pendingInvite.token}/request`, {
        method: 'POST',
        headers: friendsHeaders(),
      });
      const d = await res.json().catch(() => ({}));
      if (res.status === 404) { setInviteRequestState('expired'); setFriendsBusy(false); return; }
      if (!res.ok) throw new Error(d.error || 'Could not send the request.');
      setInviteRequestState(d.status === 'connected' ? 'connected' : 'sent');
      await loadFriends();
    } catch (e) {
      setFriendsError(e.message);
    }
    setFriendsBusy(false);
  };

  const respondToRequest = async (request, action) => {
    setFriendsBusy(true);
    setFriendsError('');
    try {
      const res = await fetch(`${API_URL}/friends/requests/${request.requestId}/${action}`, {
        method: 'POST',
        headers: friendsHeaders(),
      });
      if (!res.ok) throw new Error('That did not go through — try again.');
      if (action === 'accept') trackEvent('friend_connected', { source: request.source || 'invite' });
      await loadFriends();
    } catch (e) {
      setFriendsError(e.message);
    }
    setFriendsBusy(false);
  };

  const shareInvite = async () => {
    if (!invitePath) return;
    const url = sharedLink(`${window.location.origin}${invitePath}`, 'invite');
    const outcome = await shareContent({
      title: 'SipSync',
      text: 'Join me on SipSync — it matches our taste to restaurant wine lists so we always pick a great bottle:',
      url,
    });
    if (outcome === 'shared' || outcome === 'copied') {
      trackEvent('friend_invite_shared', {});
      if (outcome === 'copied') {
        setFriendsNotice('Invite link copied');
        setTimeout(() => setFriendsNotice(''), 3000);
      }
    }
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(sharedLink(`${window.location.origin}${invitePath}`, 'invite'));
      trackEvent('friend_invite_shared', {});
      setFriendsNotice('Invite link copied');
    } catch (e) {
      setFriendsNotice("Couldn't copy it. Press and hold the link to copy it yourself.");
    }
    setTimeout(() => setFriendsNotice(''), 4000);
  };

  const resetInvite = async () => {
    setAskReset(false);
    setFriendsError('');
    setFriendsBusy(true);
    try {
      const res = await fetch(`${API_URL}/friends/invite-link/reset`, {
        method: 'POST',
        headers: friendsHeaders(),
      });
      if (!res.ok) throw new Error('reset failed');
      const d = await res.json();
      setInvitePath(d.path || null);
      setFriendsNotice('New invite link created. The old one no longer works.');
      setTimeout(() => setFriendsNotice(''), 4000);
    } catch (e) {
      setFriendsError("We couldn't make a new link. Your old one still works.");
    }
    setFriendsBusy(false);
  };

  const endFriendship = async (friend, action) => {
    setAskFriend(null);
    setFriendsError('');
    setFriendsBusy(true);
    try {
      const res = await fetch(`${API_URL}/friends/${friend.friendUserId}${action === 'block' ? '/block' : ''}`, {
        method: action === 'block' ? 'POST' : 'DELETE',
        headers: friendsHeaders(),
      });
      if (!res.ok) throw new Error('not saved');
      await loadFriends();
    } catch (e) {
      setFriendsError(`We couldn't ${action} ${friend.name}. Please try again.`);
    }
    setFriendsBusy(false);
  };

  const openShared = async (friend) => {
    try {
      const res = await fetch(`${API_URL}/friends/${friend.friendUserId}/shared`, {
        headers: friendsHeaders(),
      });
      if (!res.ok) throw new Error('not loaded');
      setSharedView({ ...(await res.json()), mine: friend.friendUserId === 'me' });
    } catch (e) {
      setFriendsError("We couldn't load those wines. Please try again.");
    }
  };

  const submitRating = async (rating) => {
    if (!ratingModal || ratingSaving) return;
    let { historyId } = ratingModal;
    setRatingError('');
    setRatingSaving(true);
    try {
      // The table's pick may not be saved yet; a rating saves it.
      if (ratingModal.unsaved) {
        const saved = await fetch(`${API_URL}/pairings/save-pairing`, {
          method: 'POST',
          headers: friendsHeaders(),
          body: JSON.stringify({ ...ratingModal.unsaved, userId: user.userId }),
        });
        if (!saved.ok) throw new Error(`Save failed (${saved.status})`);
        historyId = (await saved.json()).pairingHistoryId;
      }
      const res = await fetch(`${API_URL}/pairings/rating`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}`,
        },
        body: JSON.stringify({ userId: user.userId, pairingHistoryId: historyId, rating }),
      });
      if (!res.ok) throw new Error(`Rating request failed (${res.status})`);
      setPairingHistory(prev => {
        const updated = prev.map(p => p.historyId === historyId ? { ...p, rating } : p);
        if (onSavedWines) onSavedWines(updated);
        return updated;
      });
      if (ratingModal.unsaved) {
        dropTablePick();
        onTablePickHandled();
        fetchUserData();
      }
      setRatingModal(null);
    } catch (_) {
      // Keep the sheet open and say so — never show a failed rating as saved
      setRatingError("Couldn't save your rating — check your connection and tap your rating again.");
    } finally {
      setRatingSaving(false);
    }
  };

  const closeRating = () => {
    setRatingModal(null);
    setRatingError('');
    onTablePickHandled();
  };

  const removePairing = async (historyId) => {
    if (removingPairingId) return;
    setRemovingPairingId(historyId);
    setRemoveError('');
    try {
      const res = await fetch(`${API_URL}/pairings/save-pairing/${historyId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}`,
        },
      });
      if (!res.ok) throw new Error(`Remove request failed (${res.status})`);
      setPairingHistory(prev => {
        const updated = prev.filter(p => p.historyId !== historyId);
        if (onSavedWines) onSavedWines(updated);
        return updated;
      });
      setAskRemove(null);
      // Keep the analytics "Saved Pairings" stat in step without a reload
      setUserAnalytics(prev => (prev && typeof prev.totalPairings === 'number')
        ? { ...prev, totalPairings: Math.max(0, prev.totalPairings - 1) }
        : prev);
    } catch (_) {
      // Never drop the card locally when the delete didn't go through
      setRemoveError("Couldn't remove it. Check your connection and try again.");
    } finally {
      setRemovingPairingId(null);
    }
  };

  // Phase 1 item 2 fix: a saved pairing stores only the wine's display
  // name and bottle price — no glass price and no year/producer/varietal
  // split — so a server card opened from Profile rendered "by the
  // bottle" with no pronunciation even for by-the-glass wines. Enrich
  // the card from the restaurant's LIVE list instead: the card opens
  // instantly with the saved data (never blocked on the lookup), then,
  // when the saved wine matches a live record by the shared identity
  // key (Batch A), the live record is swapped in — glass + bottle
  // prices, vintage/producer/varietal, and the dictionary pronunciation
  // that follows from the varietal. No match, an ambiguous match, or a
  // failed fetch leaves the saved-data rendering untouched.
  const openSavedServerCard = (pairing) => {
    setServerWine({
      wine: {
        displayName: pairing.wineName,
        year: '',
        producer: '',
        varietal: '',
        type: pairing.wineType || '',
        region: pairing.region || '',
        price: pairing.price || 0,
        glassPrice: 0,
      },
      restaurantName: pairing.restaurantName || '',
      historyId: pairing.historyId,
    });
    if (!pairing.restaurantId || !pairing.wineName) return;
    // The saved wineName is the display string "year producer varietal"
    // (see getWineDisplayName in PairingDiscovery), so its normalized
    // form is the identity key with the separators removed.
    const savedKey = normalizeIdentityText(pairing.wineName);
    if (!savedKey) return;
    fetch(`${API_URL}/wines/restaurant/${pairing.restaurantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const wines = (data && data.wines) || [];
        const matches = wines.filter(
          (w) => wineIdentityKey(w).split('|').join('') === savedKey
        );
        if (matches.length === 0) return;
        const first = matches[0];
        // Duplicate live rows for the same wine are only safe to use
        // when they agree on the prices the card would show; if they
        // disagree, the match is ambiguous — keep the saved data.
        const agree = matches.every(
          (w) => (w.price || 0) === (first.price || 0)
            && (w.glassPrice || 0) === (first.glassPrice || 0)
        );
        if (!agree) return;
        const liveWine = {
          displayName: [first.year, first.producer, first.varietal].filter(Boolean).join(' ') || pairing.wineName,
          year: first.year || '',
          producer: first.producer || '',
          varietal: first.varietal || '',
          type: first.type || pairing.wineType || '',
          region: first.region || pairing.region || '',
          price: first.price || 0,
          glassPrice: first.glassPrice || 0,
        };
        // Apply only if the card is still open for this same pairing.
        setServerWine((prev) => (
          prev && prev.historyId === pairing.historyId
            ? { ...prev, wine: liveWine }
            : prev
        ));
      })
      .catch(() => { /* keep the saved-data rendering */ });
  };

  const fetchRecommendations = async () => {
    try {
      const res = await fetch(`${API_URL}/analytics/user/me/recommendations`, {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
      });
      if (handleSessionExpired(res)) return;
      setRecommendations(res.ok ? await res.json() : []);
    } catch (_) {
      setRecommendations([]);
    } finally {
      setRecsLoading(false);
    }
  };

  const fetchUserData = async () => {
    try {
      setLoading(true);
      setError('');
      setLoadFailed(false);

      const [userResponse, historyResponse, restaurantsResponse] = await Promise.all([
        fetch(`${API_URL}/auth/user/me`, {
          headers: { 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
        }),
        fetch(`${API_URL}/auth/user/me/pairing-history?limit=5000`, {
          headers: { 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
        }),
        fetch(`${API_URL}/auth/user/me/visited-restaurants`, {
          headers: { 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
        }),
      ]);

      // Item 5: expired session -> clean sign-out, not a silent empty Profile
      if (handleSessionExpired(userResponse)) return;

      const [userData, historyData, restaurantsData] = await Promise.all([
        userResponse.json(),
        historyResponse.json(),
        restaurantsResponse.json(),
      ]);

      if (userResponse.ok) {
        if (userData.quizProfile) setQuizProfile(currentProfileName(userData.quizProfile));
        if (userData.savedPreferences?.length > 0) setSavedPreferences(currentPreferences(userData.quizProfile, userData.savedPreferences[0]));
        if (userData.customProfiles) setCustomProfiles(userData.customProfiles);
      }

      if (historyResponse.ok) {
        const history = historyData.pairingHistory || [];
        setPairingHistory(history);
        if (onSavedWines) onSavedWines(history);
      }

      if (restaurantsResponse.ok) {
        setVisitedRestaurants(restaurantsData.visitedRestaurants || []);
      }

      // Analytics is non-critical — fire and forget after main data loads
      fetch(`${API_URL}/analytics/user/me`, {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
      })
        .then(r => r.ok ? r.json() : null)
        .then(data => { if (data) setUserAnalytics(data); })
        .catch(() => {});

    } catch (err) {
      setError("We couldn't load your profile.");
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const deleteCustomProfile = async (profileId) => {
    const updated = customProfiles.filter(p => p.id !== profileId);
    // The account names its profile, so that goes with it. Their taste stays.
    const inUse = customProfiles.some(p => p.id === profileId && p.name === quizProfile);
    setRemoveError('');
    try {
      const response = await fetch(`${API_URL}/auth/user/me`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
        body: JSON.stringify({ customProfiles: updated, ...(inUse && { quizProfile: null }) }),
      });
      if (!response.ok) throw new Error('Failed to delete');
      setCustomProfiles(updated);
      if (inUse) setQuizProfile(null);
      setAskRemove(null);
    } catch (err) {
      setRemoveError("Couldn't delete it. Check your connection and try again.");
    }
  };

  const renameCustomProfile = async (profileId) => {
    const name = editingProfileName.trim();
    if (!name) return;
    const updated = customProfiles.map(p => (p.id === profileId ? { ...p, name } : p));
    const inUse = customProfiles.some(p => p.id === profileId && p.name === quizProfile);
    try {
      const response = await fetch(`${API_URL}/auth/user/me`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
        body: JSON.stringify({ customProfiles: updated, ...(inUse && { quizProfile: name }) }),
      });
      if (!response.ok) throw new Error('Failed to rename');
      setCustomProfiles(updated);
      if (inUse) setQuizProfile(name);
      setEditingProfileId(null);
      setEditingProfileName('');
    } catch (err) {
      setError("We couldn't rename that profile. Please try again.");
    }
  };

  const handleProfileChange = async (value) => {
    let newName, newPreferences;
    if (value.startsWith('custom-')) {
      const customId = value.replace('custom-', '');
      const profile = customProfiles.find(p => p.id === customId);
      if (!profile) return;
      newName = profile.name;
      newPreferences = profile.preferences;
    } else {
      const profile = QUIZ_PROFILES.find(p => p.id === value);
      if (!profile) return;
      newName = profile.name;
      newPreferences = profile.preferences;
    }
    setProfileSaving(true);
    try {
      const response = await fetch(`${API_URL}/auth/user/me`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('sipsyncToken')}` },
        body: JSON.stringify({
          quizProfile: newName,
          savedPreferences: [newPreferences],
        }),
      });
      if (!response.ok) throw new Error('Failed to update profile');
      setQuizProfile(newName);
      setSavedPreferences(newPreferences);
    } catch (err) {
      setError("We couldn't switch your profile. Please try again.");
    } finally {
      setProfileSaving(false);
    }
  };

  const formatDate = (date) => {
    if (!date) return '';
    const d = new Date(date);
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    });
  };

  if (loading) {
    return (
      <div className="profile-container">
        <p className="loading">Loading your profile...</p>
      </div>
    );
  }

  return (
    <div className="profile-container">
      <div className="profile-header">
        <h1>Your Profile</h1>
        <div className="user-info">
          <p className="user-name">{user?.name || 'You'}</p>
          <div className="user-profile-selector">
            <label className="user-profile-selector-label" htmlFor="profile-in-use">🍷 Wine Profile</label>
            <select
              id="profile-in-use"
              className="user-profile-selector-select"
              value={
                (() => {
                  if (!quizProfile) return '';
                  const quiz = QUIZ_PROFILES.find(p => p.name === quizProfile);
                  if (quiz) return quiz.id;
                  const custom = customProfiles.find(p => p.name === quizProfile);
                  return custom ? `custom-${custom.id}` : '';
                })()
              }
              onChange={e => {
                const v = e.target.value;
                if (!v) return;
                // Batch C: switching profiles replaces the saved taste
                // profile — including quiz results — with no undo, so an
                // existing profile is only overwritten after a confirm.
                const targetName = v.startsWith('custom-')
                  ? (customProfiles.find(p => p.id === v.replace('custom-', '')) || {}).name
                  : (QUIZ_PROFILES.find(p => p.id === v) || {}).name;
                if (quizProfile && targetName && targetName !== quizProfile) {
                  setPendingProfile(v);
                } else {
                  handleProfileChange(v);
                }
              }}
              disabled={profileSaving}
            >
              {!QUIZ_PROFILES.some(p => p.name === quizProfile) && !customProfiles.some(p => p.name === quizProfile)
                && <option value="">Select a profile</option>}
              <optgroup label="Standard Profiles">
                {QUIZ_PROFILES.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </optgroup>
              {customProfiles.length > 0 && (
                <optgroup label="My Custom Profiles">
                  {customProfiles.map(p => (
                    <option key={p.id} value={`custom-${p.id}`}>{p.name}</option>
                  ))}
                </optgroup>
              )}
            </select>
            {profileSaving && <span className="user-profile-saving">Saving…</span>}
          </div>
          {pendingProfile && (
            <div className="profile-switch-confirm">
              <span>
                Switch to “{pendingProfile.startsWith('custom-')
                  ? (customProfiles.find(p => p.id === pendingProfile.replace('custom-', '')) || {}).name
                  : (QUIZ_PROFILES.find(p => p.id === pendingProfile) || {}).name}”? It replaces your
                current taste profile{quizProfile ? ` (“${quizProfile}”)` : ''}, including any quiz results.
              </span>
              <button
                className="profile-switch-yes"
                onClick={() => { const v = pendingProfile; setPendingProfile(null); handleProfileChange(v); }}
              >
                Switch profile
              </button>
              <button className="profile-switch-no" onClick={() => setPendingProfile(null)}>
                Cancel
              </button>
            </div>
          )}
          <p className="user-stats">
            {pairingHistory.length === 0 ? 'No saved wines yet'
              : `${pairingHistory.length} saved ${pairingHistory.length === 1 ? 'wine' : 'wines'}${visitedRestaurants.length ? ` from ${visitedRestaurants.length} ${visitedRestaurants.length === 1 ? 'restaurant' : 'restaurants'}` : ''}`}
          </p>
          <div className="appearance-setting">
            <span className="appearance-setting-label">Appearance</span>
            <div className="appearance-options" role="group" aria-label="Appearance">
              {[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`appearance-option${themePref === value ? ' active' : ''}`}
                  aria-pressed={themePref === value}
                  onClick={() => onThemePrefChange(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        {onRetakeQuiz && (
          <button className="retake-quiz-btn" onClick={onRetakeQuiz}>
            {quizProfile ? 'Retake the Quiz' : 'Take the Quiz'}
          </button>
        )}
      </div>

      {error && (
        <div className="error-message" role="alert">
          {error}
          {loadFailed && <> <button type="button" className="error-retry" onClick={fetchUserData}>Try again</button></>}
        </div>
      )}

      {quizProfile && savedPreferences && (
        <PolarGraph preferences={savedPreferences} profileName={quizProfile} />
      )}

      <WineOriginMap userId={user?.userId} />

      {/* Phase 2 Friends: collapsed by default. Invite-link connections,
          mutual accept; friends see each other's wines. */}
      <div className="section friends-section">
        <button
          type="button"
          className="friends-toggle"
          onClick={() => setFriendsOpen(!friendsOpen)}
          aria-expanded={friendsOpen}
        >
          <span>👥 Friends{friendRequests.length > 0 ? ` · ${friendRequests.length} request${friendRequests.length > 1 ? 's' : ''} waiting` : ''}</span>
          <span aria-hidden="true">{friendsOpen ? '▾' : '▸'}</span>
        </button>
        {friendsOpen && (
          <div className="friends-body">
            {pendingInvite && (
              <div className="friends-invite-banner">
                {inviteRequestState === 'connected' ? (
                  <p>🎉 You're connected with {pendingInvite.inviterFirstName || 'your friend'}!</p>
                ) : inviteRequestState === 'sent' ? (
                  <p>Request sent to {pendingInvite.inviterFirstName || 'your friend'} — you'll be connected when they accept.</p>
                ) : inviteRequestState === 'checking' ? (
                  <p>Checking your invite…</p>
                ) : inviteRequestState === 'expired' ? (
                  <p>This invite link doesn't work anymore. Ask the person who sent it for a new one.</p>
                ) : (
                  <>
                    <p><strong>{pendingInvite.inviterFirstName || 'A friend'}</strong> invited you to connect on SipSync. You'll see each other's saved wines and the ones you love.</p>
                    <button type="button" className="friends-primary" disabled={friendsBusy} onClick={sendInviteRequest}>
                      Connect with {pendingInvite.inviterFirstName || 'them'}
                    </button>
                  </>
                )}
              </div>
            )}
            {friendsError && <p className="friends-error">{friendsError}</p>}
            {friendsNotice && <p className="friends-notice">{friendsNotice}</p>}

            <div className="friends-block">
              <p className="friends-label">Your invite link</p>
              <p className="friends-note">Anyone with your link can ask to connect. Nothing is shared until you accept.</p>
              {invitePath && <p className="friends-link">{`${window.location.origin}${invitePath}`}</p>}
              <div className="friends-actions">
                <button type="button" className="friends-primary" onClick={shareInvite} disabled={!invitePath}>
                  Invite a friend
                </button>
                <button type="button" className="friends-quiet" onClick={copyInvite} disabled={!invitePath}>
                  Copy link
                </button>
                <button type="button" className="friends-quiet" onClick={() => setAskReset(true)} disabled={friendsBusy || askReset}>
                  Reset link
                </button>
              </div>
              {askReset && (
                <div className="friends-ask" role="alert">
                  <p>Make a new link? The old one will stop working for anyone you've sent it to. Friends you already have stay connected.</p>
                  <div className="friends-actions">
                    <button type="button" className="friends-quiet danger" onClick={resetInvite}>Make a new link</button>
                    <button type="button" className="friends-quiet" onClick={() => setAskReset(false)}>Keep this one</button>
                  </div>
                </div>
              )}
            </div>

            {friendRequests.length > 0 && (
              <div className="friends-block">
                <p className="friends-label">Requests</p>
                <p className="friends-note">Once you accept, you'll see each other's saved wines.</p>
                {friendRequests.map((r) => (
                  <div key={r.requestId} className="friends-row">
                    <span>{r.firstName} wants to connect{r.source === 'table' ? ' · from your table' : ''}</span>
                    <span className="friends-row-actions">
                      <button type="button" className="friends-primary small" disabled={friendsBusy} onClick={() => respondToRequest(r, 'accept')}>Accept</button>
                      <button type="button" className="friends-quiet" disabled={friendsBusy} onClick={() => respondToRequest(r, 'decline')}>Decline</button>
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="friends-block">
              <p className="friends-label">Wines I love</p>
              <p className="friends-note">Friends see the wines you save and the ones you love, so they know what to bring to dinner or wrap for your birthday.</p>
              <button type="button" className="friends-quiet" onClick={() => openShared({ friendUserId: 'me' })}>See what friends see</button>
            </div>

            {friendsList.length > 0 ? (
              <div className="friends-block">
                {friendsList.map((f) => (askFriend?.id === f.friendUserId ? (
                  <div key={f.friendUserId} className="friends-ask" role="alert">
                    <p>{askFriend.action === 'block'
                      ? `Block ${f.name}? You'll be disconnected, and they won't be able to connect with you again. You can't undo this in the app.`
                      : `Remove ${f.name}? You won't see each other's wines anymore. You can connect again later with an invite link.`}</p>
                    <div className="friends-actions">
                      <button type="button" className="friends-quiet danger" onClick={() => endFriendship(f, askFriend.action)}>
                        {askFriend.action === 'block' ? 'Block' : 'Remove'} {f.name}
                      </button>
                      <button type="button" className="friends-quiet" onClick={() => setAskFriend(null)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div key={f.friendUserId} className="friends-row">
                    <span>
                      <strong>{f.name}</strong>
                      {f.sharing
                        ? <span className="friends-meta"> · {f.profileLabel || f.wineType || 'connected'}</span>
                        : <span className="friends-meta"> · their wines show after their next visit</span>}
                    </span>
                    <span className="friends-row-actions">
                      {f.sharing && (
                        <button type="button" className="friends-quiet" onClick={() => openShared(f)}>Wines they love</button>
                      )}
                      <button type="button" className="friends-quiet" disabled={friendsBusy} onClick={() => setAskFriend({ id: f.friendUserId, action: 'remove' })}>Remove</button>
                      <button type="button" className="friends-quiet danger" disabled={friendsBusy} onClick={() => setAskFriend({ id: f.friendUserId, action: 'block' })}>Block</button>
                    </span>
                  </div>
                )))}
              </div>
            ) : (
              <p className="friends-note">No friends yet — send your invite link to someone you drink wine with.</p>
            )}
          </div>
        )}
      </div>

      {customProfiles.length > 0 && (
        <div className="section">
          <h3>My Wine Profiles</h3>
          <div className="custom-profile-list">
            {customProfiles.map(p => (
              askRemove === p.id ? (
              <div key={p.id} className="friends-ask" role="alert">
                <p>Delete “{p.name}”? You can't undo this.</p>
                {removeError && <p className="friends-error">{removeError}</p>}
                <div className="friends-actions">
                  <button type="button" className="friends-quiet danger" onClick={() => deleteCustomProfile(p.id)}>Delete profile</button>
                  <button type="button" className="friends-quiet" onClick={() => setAskRemove(null)}>Keep it</button>
                </div>
              </div>
              ) : (
              <div key={p.id} className="custom-profile-item">
                {editingProfileId === p.id ? (
                  <>
                    <input
                      className="custom-profile-rename-input"
                      value={editingProfileName}
                      maxLength={40}
                      onChange={e => setEditingProfileName(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && renameCustomProfile(p.id)}
                      autoFocus
                    />
                    <button className="custom-profile-icon-btn" onClick={() => renameCustomProfile(p.id)} title="Save">✓</button>
                    <button className="custom-profile-icon-btn" onClick={() => setEditingProfileId(null)} title="Cancel">✕</button>
                  </>
                ) : (
                  <>
                    <span className="custom-profile-name">{p.name}</span>
                    <button
                      className="custom-profile-icon-btn"
                      onClick={() => { setEditingProfileId(p.id); setEditingProfileName(p.name); }}
                      title="Rename"
                    >✏️</button>
                    <button
                      className="custom-profile-icon-btn"
                      onClick={() => { setRemoveError(''); setAskRemove(p.id); }}
                      title="Delete"
                    >🗑️</button>
                  </>
                )}
              </div>
              )
            ))}
          </div>
        </div>
      )}

      <div className="profile-content">
        {/* Saved Wines Section */}
        <div className="section">
          <div className="section-header-row">
            <h3>Saved Wines</h3>
            {pairingHistory.length > 5 && (
              <button className="see-all-btn" onClick={() => setShowAllPairings(v => !v)}>
                {showAllPairings ? 'Show less' : `See all (${pairingHistory.length})`}
              </button>
            )}
          </div>
          {pairingHistory.length > 0 && <p className="ratings-note">{ratingsNote(pairingHistory)}</p>}
          {pairingHistory.length > 0 ? (
            <div className="pairings-list">
              {(showAllPairings ? pairingHistory : pairingHistory.slice(0, 5)).map((pairing, idx) => {
                const isFirstUnrated = !pairing.rating && idx === pairingHistory.findIndex(p => !p.rating);
                const binnysUrl = binnysUrlForDisplayName(pairing.wineName);
                return (
                  <div
                    key={pairing.historyId}
                    ref={isFirstUnrated ? firstUnratedRef : null}
                    className={`pairing-card${!pairing.rating ? ' pairing-card--unrated' : ''}`}
                  >
                    <div className="pairing-header">
                      <div className="pairing-info">
                        <h4>{pairing.wineName}</h4>
                        <p className="restaurant-name"><button type="button" className="place-link" onClick={() => onOpenRestaurant(pairing.restaurantId)}>{pairing.restaurantName}</button></p>
                        {(pairing.price > 0 || pairing.glassPrice > 0) && (
                          <p className="pairing-price">
                            {[pairing.price > 0 && `$${pairing.price} bottle`, pairing.glassPrice > 0 && `$${pairing.glassPrice} glass`].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                      <div className="pairing-header-right">
                        {pairing.rating ? (
                          <button
                            type="button"
                            className={`pairing-rating pairing-rating--${pairing.rating}`}
                            title="Change your rating"
                            onClick={() => setRatingModal({ historyId: pairing.historyId, wineName: pairing.wineName })}
                          >
                            {pairing.rating === 'pass' ? 'Pass' : pairing.rating === 'pour' ? 'Pour' : 'Cellar'}
                          </button>
                        ) : (
                          <button
                            className="rate-it-btn"
                            onClick={() => setRatingModal({ historyId: pairing.historyId, wineName: pairing.wineName })}
                          >
                            Rate it
                          </button>
                        )}
                        {typeof pairing.matchScore === 'number' && pairing.matchScore > 0 && (
                          <span className="match-score">
                            {(pairing.matchScore * 100).toFixed(0)}% match
                          </span>
                        )}
                        <button
                          className="remove-pairing-btn"
                          onClick={() => { setRemoveError(''); setAskRemove(pairing.historyId); }}
                          disabled={askRemove === pairing.historyId}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                    {askRemove === pairing.historyId && (
                      <div className="friends-ask" role="alert">
                        <p>Remove this wine{pairing.rating ? ' and your rating' : ''}?</p>
                        {removeError && <p className="friends-error">{removeError}</p>}
                        <div className="friends-actions">
                          <button type="button" className="friends-quiet danger" disabled={!!removingPairingId} onClick={() => removePairing(pairing.historyId)}>
                            {removingPairingId === pairing.historyId ? 'Removing…' : 'Yes, remove it'}
                          </button>
                          <button type="button" className="friends-quiet" disabled={!!removingPairingId} onClick={() => setAskRemove(null)}>Keep it</button>
                        </div>
                      </div>
                    )}
                    <p className="saved-date">Saved {formatDate(pairing.saved_at)}</p>
                    {pairing.notes && <p className="pairing-notes">{pairing.notes}</p>}
                    <button
                      className="server-card-btn-open"
                      onClick={() => openSavedServerCard(pairing)}
                    >
                      🍷 Show the server
                    </button>
                    <button
                      className="share-pick-btn"
                      onClick={async () => {
                        const outcome = await shareContent({
                          title: 'SipSync',
                          text: `${pairing.wineName} at ${pairing.restaurantName} — a wine I found on SipSync:`,
                          url: restaurantLink(pairing.restaurantId, 'wine'),
                        });
                        if (outcome === 'shared' || outcome === 'copied') {
                          trackEvent('content_shared', { shareType: 'saved_wine', restaurantId: pairing.restaurantId });
                        }
                        if (outcome === 'copied') {
                          setSharedPickId(pairing.historyId);
                          setTimeout(() => setSharedPickId(null), 3000);
                        }
                      }}
                    >
                      ↗ Send this pick
                    </button>
                    {binnysUrl && (
                      <a
                        className="binnys-pick-btn"
                        href={binnysUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => trackEvent('binnys_click', { restaurantId: pairing.restaurantId, wineName: pairing.wineName })}
                      >
                        Search Binny's
                      </a>
                    )}
                    {sharedPickId === pairing.historyId && (
                      <span className="share-copied-note">Link copied</span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="empty-state">
              No saved wines yet. Find some wines and save your favorites!
            </p>
          )}
        </div>

        {/* Visited Restaurants Section */}
        <div className="section">
          <div className="section-header-row">
            <h3>Where You've Saved Wines</h3>
            {visitedRestaurants.length > 5 && (
              <button className="see-all-btn" onClick={() => setShowAllRestaurants(v => !v)}>
                {showAllRestaurants ? 'Show less' : `See all (${visitedRestaurants.length})`}
              </button>
            )}
          </div>
          {visitedRestaurants.length > 0 ? (
            <div className="restaurants-list">
              {(showAllRestaurants ? visitedRestaurants : visitedRestaurants.slice(0, 5)).map((restaurant) => (
                <div key={restaurant.restaurantId} className="restaurant-card">
                  <div className="restaurant-header">
                    <div className="restaurant-info">
                      <h4><button type="button" className="place-link" onClick={() => onOpenRestaurant(restaurant.restaurantId)}>{restaurant.restaurantName}</button></h4>
                      <p className="restaurant-city">{restaurant.city}</p>
                    </div>
                    <span className="pairing-count">{restaurant.pairingCount} saved {restaurant.pairingCount === 1 ? 'wine' : 'wines'}</span>
                  </div>
                  <p className="last-visit">Last saved {formatDate(restaurant.lastVisit)}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="empty-state">
              Save a wine and its restaurant shows up here.
            </p>
          )}
        </div>

        {/* My Analytics Section */}
        {(() => {
          const totalPairings = userAnalytics?.totalPairings ?? pairingHistory.length;
          const restaurantsExplored = userAnalytics?.restaurantsExplored ?? '—';
          // Batch 1 item 4: wines saved from Search carry no score (stored
          // as 0) — leave them out so they don't drag the average down.
          const scoredPairings = pairingHistory.filter(p => typeof p.matchScore === 'number' && p.matchScore > 0);
          const avgMatchScore = scoredPairings.length > 0
            ? Math.round(scoredPairings.reduce((s, p) => s + p.matchScore, 0) / scoredPairings.length * 100)
            : null;
          const totalSessions = userAnalytics?.totalSessions ?? null;



          // Batch 1 item 4: drop no-score saves (score 0) from the history
          // chart, whichever source the points came from.
          const matchScoreOverTime = (userAnalytics?.matchScoreOverTime ?? pairingHistory.slice(0, 20).reverse().map(p => ({
            date: new Date(p.saved_at).toLocaleDateString(),
            score: Math.round((p.matchScore || 0) * 100),
          }))).filter(point => point.score > 0);

          // Wine type breakdown — fallback to local pairing history
          const wineTypeBreakdown = userAnalytics?.wineTypeBreakdown ?? (() => {
            if (!pairingHistory.length) return null;
            const counts = {};
            pairingHistory.forEach(p => { const t = p.wineType || 'unknown'; counts[t] = (counts[t] || 0) + 1; });
            return Object.entries(counts).sort((a, b) => b[1] - a[1])
              .map(([type, count]) => ({ type, count, pct: Math.round(count / pairingHistory.length * 100) }));
          })();
          const dominantType = userAnalytics?.dominantType ?? (wineTypeBreakdown?.[0]?.type || null);

          // Comfort zone — computed from scored saves only (Batch 1 item 4:
          // a no-score Search save is not an off-profile pick). The
          // analytics endpoint still counts no-score saves, so the local
          // figure wins whenever history is loaded; its value is the
          // fallback only when there is no local history at all.
          const comfortZone = (() => {
            if (!quizProfile) return null; // nothing to be inside or outside of
            if (scoredPairings.length) {
              const adventurous = scoredPairings.filter(p => p.matchScore < 0.85).length;
              const pct = Math.round(adventurous / scoredPairings.length * 100);
              return { adventurousPct: pct, label: pct >= 40 ? 'Adventurous Sipper' : pct >= 20 ? 'Curious Explorer' : 'Profile Loyalist' };
            }
            return userAnalytics?.comfortZone ?? null;
          })();

          // Favorite restaurant — fallback from visitedRestaurants
          const favoriteRestaurant = userAnalytics?.favoriteRestaurant ?? (() => {
            if (!visitedRestaurants.length) return null;
            const top = [...visitedRestaurants].sort((a, b) => (b.pairingCount || 0) - (a.pairingCount || 0))[0];
            return top ? { id: top.restaurantId, name: top.restaurantName, count: top.pairingCount || 0 } : null;
          })();

          const priceTendency = userAnalytics?.priceTendency ?? null;
          const palateRealityCheck = userAnalytics?.palateRealityCheck ?? null;
          const typeColors = { red: '#8b0000', white: '#c9a96e', rosé: '#d4829a', sparkling: '#6baed6', dessert: '#9e6b3c' };

          return (
            <div className="section user-analytics-section">
              <h3>My Analytics</h3>

              {/* Stat cards */}
              <div className="user-analytics-stats">
                <div className="user-analytics-stat">
                  <div className="user-analytics-stat-value">{totalPairings}</div>
                  <div className="user-analytics-stat-label">Saved Wines</div>
                </div>
                <div className="user-analytics-stat">
                  <div className="user-analytics-stat-value">{restaurantsExplored}</div>
                  <div className="user-analytics-stat-label">Restaurants Explored</div>
                </div>
                <div className="user-analytics-stat">
                  <div className="user-analytics-stat-value">{avgMatchScore != null ? `${avgMatchScore}%` : '—'}</div>
                  <div className="user-analytics-stat-label">Avg Match Score</div>
                </div>
                <div className="user-analytics-stat">
                  <div className="user-analytics-stat-value">{totalSessions ?? '—'}</div>
                  <div className="user-analytics-stat-label">App Sessions</div>
                </div>
              </div>

              {/* Row: Comfort Zone + Favorite Restaurant + Price */}
              {(comfortZone || favoriteRestaurant || priceTendency) && (
                <div className="ua-insight-row">
                  {comfortZone && (
                    <div className="ua-insight-card">
                      <div className="ua-insight-label">Your Sipping Style</div>
                      <div className="ua-insight-value">{comfortZone.label}</div>
                      <div className="ua-insight-sub">
                        {comfortZone.adventurousPct}% of saves were outside your profile
                      </div>
                    </div>
                  )}
                  {favoriteRestaurant && (
                    <div className="ua-insight-card">
                      <div className="ua-insight-label">Favorite Spot</div>
                      <div className="ua-insight-value">{favoriteRestaurant.name}</div>
                      <div className="ua-insight-sub">{favoriteRestaurant.count} {favoriteRestaurant.count === 1 ? 'wine' : 'wines'} saved here</div>
                    </div>
                  )}
                  {priceTendency && (
                    <div className="ua-insight-card">
                      <div className="ua-insight-label">Your Price Range</div>
                      <div className="ua-insight-value">${priceTendency.min}–${priceTendency.max}</div>
                      <div className="ua-insight-sub">avg ${priceTendency.avg} per bottle</div>
                    </div>
                  )}
                </div>
              )}

              {/* Wine type breakdown */}
              {wineTypeBreakdown && wineTypeBreakdown.length > 0 && (
                <div className="user-analytics-chart">
                  <h4>
                    Your Wine Breakdown
                    {dominantType && <span className="ua-dominant-label"> — {dominantType.charAt(0).toUpperCase() + dominantType.slice(1)} dominant</span>}
                  </h4>
                  <div className="ua-type-bar-track">
                    {wineTypeBreakdown.map(({ type, pct }) => (
                      <div
                        key={type}
                        className="ua-type-bar-segment"
                        style={{ width: `${pct}%`, background: typeColors[type] || '#999' }}
                        title={`${type}: ${pct}%`}
                      />
                    ))}
                  </div>
                  <div className="ua-type-legend">
                    {wineTypeBreakdown.map(({ type, count, pct }) => (
                      <div key={type} className="ua-type-legend-item">
                        <span className="ua-type-dot" style={{ background: typeColors[type] || '#999' }} />
                        <span className="ua-type-name">{type.charAt(0).toUpperCase() + type.slice(1)}</span>
                        <span className="ua-type-pct">{pct}% ({count})</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Palate reality check */}
              {palateRealityCheck?.hasDrift && (
                <div className="ua-palate-check">
                  <div className="ua-palate-check-title">Palate Reality Check</div>
                  <p className="ua-palate-check-sub">Your recent saves differ from your quiz profile in {palateRealityCheck.drifts.length} dimension{palateRealityCheck.drifts.length > 1 ? 's' : ''} — your palate may be evolving.</p>
                  <div className="ua-palate-drifts">
                    {palateRealityCheck.drifts.map(({ dimension, quiz, actual }) => (
                      <div key={dimension} className="ua-palate-drift-row">
                        <span className="ua-drift-dim">{dimension.charAt(0).toUpperCase() + dimension.slice(1)}</span>
                        <span className="ua-drift-quiz">{tasteWord(dimension.toLowerCase(), quiz)}</span>
                        <span className="ua-drift-arrow">→</span>
                        <span className="ua-drift-actual">{tasteWord(dimension.toLowerCase(), actual)}</span>
                      </div>
                    ))}
                  </div>
                  <p className="ua-palate-retake">Tastes change. <button className="ua-retake-link" onClick={onRetakeQuiz}>Retake the quiz</button> to update your profile.</p>
                </div>
              )}


              {/* Next wine recommendations — 3 cards */}
              <div className="user-analytics-chart">
                <h4>Your Next Wines</h4>
                {recsLoading ? (
                  <p className="ua-palate-check-sub">Finding wines for you…</p>
                ) : recommendations.length === 0 ? (
                  savedPreferences ? (
                    <p className="ua-palate-check-sub">No close matches for your profile right now.</p>
                  ) : (
                    <p className="ua-palate-check-sub"><button type="button" className="ua-retake-link" onClick={onRetakeQuiz}>Take the quiz</button> to get suggestions.</p>
                  )
                ) : (
                  <div className="ua-recs-row">
                    {recommendations.map((rec, i) => (
                      <div key={rec.wineId || i} className="ua-rec-card">
                        <div className="ua-rec-rank">#{i + 1}</div>
                        <div className="ua-rec-name">{rec.wineName}</div>
                        <div className="ua-rec-meta">
                          {rec.wineType && <span className="ua-next-type">{rec.wineType.charAt(0).toUpperCase() + rec.wineType.slice(1)}</span>}
                          {rec.region   && <span className="ua-next-region">{rec.region}</span>}
                          {rec.price > 0 && <span className="ua-next-price">${rec.price}</span>}
                        </div>
                        <div className="ua-rec-scores">
                          <span>Quiz: {rec.quizMatchPct}%</span>
                          <span>Taste: {rec.savedMatchPct}%</span>
                        </div>
                        {rec.restaurantName && (
                          <button type="button" className="ua-rec-open" onClick={() => onOpenRestaurant(rec.restaurantId)}>
                            See the list at {rec.restaurantName}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>


              {/* Match Score over time */}
              {matchScoreOverTime.length > 1 && (
                <div className="user-analytics-chart">
                  <h4>Match Score History</h4>
                  <ResponsiveContainer width="100%" height={160}>
                    <LineChart data={matchScoreOverTime} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="date" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} unit="%" />
                      <Tooltip formatter={(v) => [`${v}%`, 'Match Score']} />
                      <Line type="monotone" dataKey="score" stroke="#722F37" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Phase 1 item 2: Show the server card */}
      {serverWine && (
        <ServerCard
          wine={serverWine.wine}
          restaurantName={serverWine.restaurantName}
          preferences={savedPreferences}
          userId={user?.userId}
          onClose={() => setServerWine(null)}
        />
      )}

      <div className="delete-account">
        {askDelete ? (
          <div className="delete-account-confirm" role="group" aria-label="Delete my account">
            <p>
              <strong>Delete your account?</strong> This permanently deletes your name, number, taste
              profile, saved wines, ratings and friends. It can't be undone.
            </p>
            {deleteError && <p className="delete-account-error" role="alert">{deleteError}</p>}
            <button type="button" className="delete-account-yes" disabled={deleting} onClick={deleteAccount}>
              {deleting ? 'Deleting…' : 'Delete everything'}
            </button>
            <button type="button" className="delete-account-no" disabled={deleting} onClick={() => { setAskDelete(false); setDeleteError(''); }}>
              Keep my account
            </button>
          </div>
        ) : (
          <button type="button" className="delete-account-link" onClick={() => setAskDelete(true)}>
            Delete my account
          </button>
        )}
      </div>

      {sharedView && (
        <WinesILove
          data={sharedView}
          mine={sharedView.mine}
          onClose={() => setSharedView(null)}
          onBinnys={(s) => trackEvent('binnys_click', { wineName: s.wineName })}
        />
      )}

      {ratingModal && (
        <div className="rating-sheet-overlay" onClick={closeRating}>
          <div className="rating-sheet" onClick={e => e.stopPropagation()}>
            <p className="rating-sheet-wine">{ratingModal.wineName}</p>
            <p className="rating-sheet-prompt">How was it?</p>
            {ratingError && <p className="rating-sheet-error">{ratingError}</p>}
            <div className="rating-sheet-buttons">
              <button className="rating-btn rating-pass" disabled={ratingSaving} onClick={() => submitRating('pass')}>
                <span className="rating-btn-label">Pass</span>
                <span className="rating-btn-desc">Not for me</span>
              </button>
              <button className="rating-btn rating-pour" disabled={ratingSaving} onClick={() => submitRating('pour')}>
                <span className="rating-btn-label">Pour</span>
                <span className="rating-btn-desc">Would order again</span>
              </button>
              <button className="rating-btn rating-cellar" disabled={ratingSaving} onClick={() => submitRating('cellar')}>
                <span className="rating-btn-label">Cellar</span>
                <span className="rating-btn-desc">Absolutely loved it</span>
              </button>
            </div>
            <button className="rating-skip" onClick={() => {
              if (ratingModal.unsaved) dropTablePick();
              closeRating();
            }}
            >
              {ratingModal.unsaved ? "I didn't have it" : 'Cancel'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default UserProfile;
