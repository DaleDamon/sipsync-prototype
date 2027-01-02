import React, { useState, useEffect, useRef, useCallback } from 'react';
import '../styles/AdminPortal.css';
import { API_URL } from '../config';
import { adminFetch, ADMIN_EXPIRED } from '../utils/adminFetch';
import AdminLogin from './AdminLogin';
import FileUpload from './FileUpload';
import WineReviewTable from './WineReviewTable';
import MenuDiff from './MenuDiff';
import WineListFilter from './WineListFilter';
import RestaurantForm from './RestaurantForm';
import SearchableSelect from './SearchableSelect';
import AdminAnalytics from './AdminAnalytics';
import { wineIdentityKey } from '../utils/wineIdentity';
import { winesNotInList } from '../utils/wineMatching';
import { createParseSnapshot, downloadParseSnapshot } from '../utils/parseExport';

// The screen someone was on when they sent feedback, in the app's own words.
const FEEDBACK_SCREENS = {
  discovery: 'Find Wines', map: 'Map', profile: 'Profile', about: 'About', privacy: 'Privacy', terms: 'Terms', admin: 'Admin',
};

// The tabs. Everything but the dashboard covers every restaurant.
const TABS = ['dashboard', 'analytics', 'flags', 'feedback', 'portfolio'];

function AdminPortal() {
  const [adminUser, setAdminUser] = useState(null);
  const [currentView, setCurrentView] = useState('dashboard');
  const [selectedUploadMethod, setSelectedUploadMethod] = useState('csv');
  const [uploadMode, setUploadMode] = useState('replace'); // 'replace' | 'append'
  const [selectedRestaurant, setSelectedRestaurant] = useState(null);
  const [restaurants, setRestaurants] = useState([]);
  const [wineCount, setWineCount] = useState(0);
  const [uploadHistory, setUploadHistory] = useState([]);
  const [parsedWines, setParsedWines] = useState(null);
  const [parseAccounting, setParseAccounting] = useState(null);
  // Immutable snapshot of the backend's raw parse response, taken when
  // it arrives (see utils/parseExport.js). Null when no parse is open.
  const [parseSnapshot, setParseSnapshot] = useState(null);
  const [pendingStoredPaths, setPendingStoredPaths] = useState(null);
  const [existingWines, setExistingWines] = useState([]);
  const [filteredWines, setFilteredWines] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showRestaurantForm, setShowRestaurantForm] = useState(false);
  const [showEditRestaurantForm, setShowEditRestaurantForm] = useState(false);
  const [flags, setFlags] = useState([]);
  const [flagsLoading, setFlagsLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [feedbackFailed, setFeedbackFailed] = useState(false);
  const [portfolio, setPortfolio] = useState(null);
  const [portfolioLoading, setPortfolioLoading] = useState(false);
  const [expired, setExpired] = useState(false);
  const [leaving, setLeaving] = useState(null); // what to do if they do leave the review
  const [editedByHand, setEditedByHand] = useState(false);
  const [editOnly, setEditOnly] = useState(null); // the one wine opened from a flag
  const noteEdit = useCallback(() => setEditedByHand(true), []);

  // Answers that arrive after another restaurant was chosen are dropped.
  const selectedNow = useRef(null);
  selectedNow.current = selectedRestaurant;
  const tokenNow = useRef(null);
  tokenNow.current = adminUser?.token;
  useEffect(() => {
    const onExpired = (e) => { if (e.detail === `Bearer ${tokenNow.current}`) setExpired(true); };
    window.addEventListener(ADMIN_EXPIRED, onExpired);
    return () => window.removeEventListener(ADMIN_EXPIRED, onExpired);
  }, []);

  // Restore admin session from localStorage
  useEffect(() => {
    const token = localStorage.getItem('sipsyncAdminToken');
    const adminData = localStorage.getItem('sipsyncAdminData');
    if (token && adminData) {
      const parsed = JSON.parse(adminData);
      setAdminUser({ ...parsed, token });
    }
  }, []);

  // Fetch restaurants when admin logs in
  useEffect(() => {
    if (adminUser) {
      if (adminUser.role === 'superadmin') {
        fetchRestaurants();
      } else if (adminUser.restaurantId) {
        setSelectedRestaurant(adminUser.restaurantId);
      }
    }
  }, [adminUser]);

  // Fetch wine count and history when restaurant is selected
  useEffect(() => {
    if (selectedRestaurant && adminUser) {
      fetchWineCount();
      fetchUploadHistory();
    }
  }, [selectedRestaurant, adminUser]);

  const fetchRestaurants = async () => {
    try {
      const response = await adminFetch(`${API_URL}/admin/restaurants`, {
        headers: { 'Authorization': `Bearer ${adminUser.token}` }
      });
      if (response.ok) {
        const data = await response.json();
        setRestaurants(data.restaurants);
      }
    } catch (error) {
      console.error('Error fetching restaurants:', error);
    }
  };

  const fetchWineCount = async () => {
    try {
      const response = await adminFetch(`${API_URL}/wines/restaurant/${selectedRestaurant}`, {
        headers: { 'Authorization': `Bearer ${adminUser.token}` }
      });
      if (response.ok) {
        const data = await response.json();
        if (selectedNow.current !== selectedRestaurant) return;
        setWineCount(data.wines ? data.wines.length : 0);
        setExistingWines(data.wines || []);
      }
    } catch (error) {
      console.error('Error fetching wine count:', error);
    }
  };

  const fetchUploadHistory = async () => {
    try {
      const response = await adminFetch(`${API_URL}/admin/upload-history/${selectedRestaurant}`, {
        headers: { 'Authorization': `Bearer ${adminUser.token}` }
      });
      if (response.ok) {
        const data = await response.json();
        if (selectedNow.current !== selectedRestaurant) return;
        setUploadHistory(data.history || []);
      }
    } catch (error) {
      console.error('Error fetching upload history:', error);
    }
  };

  const handleAdminLogin = (loginData) => {
    // Someone else signing in doesn't get the last person's review.
    if (adminUser && adminUser.adminId !== loginData.adminId) {
      closeReview();
      setSelectedRestaurant(null);
    }
    setExpired(false);
    setError('');
    setAdminUser(loginData);
    localStorage.setItem('sipsyncAdminToken', loginData.token);
    localStorage.setItem('sipsyncAdminData', JSON.stringify({
      adminId: loginData.adminId,
      email: loginData.email,
      role: loginData.role,
      restaurantId: loginData.restaurantId
    }));
  };

  const handleAdminLogout = () => {
    closeReview();
    setExpired(false);
    setAdminUser(null);
    setSelectedRestaurant(null);
    localStorage.removeItem('sipsyncAdminToken');
    localStorage.removeItem('sipsyncAdminData');
  };

  const handleUploadMethodSelect = (method) => {
    setSelectedUploadMethod(method);
    setCurrentView('upload');
  };

  const handleWinesParsed = (wines, storedPaths, accounting, source) => {
    // Snapshot the raw backend rows BEFORE they enter review state, so
    // the download can never contain review edits or screen text.
    setParseSnapshot(createParseSnapshot({
      wines,
      accounting: accounting || null,
      restaurant: selectedRestaurant
        ? { id: selectedRestaurant, name: restaurants.find(r => r.id === selectedRestaurant)?.name || null }
        : null,
      source: source || null,
    }));
    setParsedWines(wines);
    setParseAccounting(accounting || null);
    setPendingStoredPaths(storedPaths || null);
    // Always show review table first so admin can see confidence flags and edit values
    setCurrentView('review');
  };

  // H5: post-save verification — re-read the list that actually landed in
  // the database and compare it against what was meant to be saved. The
  // review screen has historically shown glass prices that the save then
  // dropped, so a save is not trusted until the live list agrees.
  const verifySavedList = async (expectedWines) => {
    try {
      const response = await adminFetch(`${API_URL}/wines/restaurant/${selectedRestaurant}`, {
        headers: { 'Authorization': `Bearer ${adminUser.token}` }
      });
      if (!response.ok) {
        return { ok: false, text: 'Saved, but verification could not re-read the live list — check the wine list before trusting this save.' };
      }
      const data = await response.json();
      const actual = data.wines || [];
      const problems = [];
      if (actual.length !== expectedWines.length) {
        problems.push(`the live list has ${actual.length} wines, expected ${expectedWines.length}`);
      }
      const keyOf = (w) => wineIdentityKey(w);
      const actualByKey = new Map();
      actual.forEach(w => {
        const k = keyOf(w);
        if (!actualByKey.has(k)) actualByKey.set(k, []);
        actualByKey.get(k).push(w);
      });
      const missingGlass = [];
      for (const w of expectedWines) {
        if (parseFloat(w.glassPrice) > 0) {
          const candidates = actualByKey.get(keyOf(w)) || [];
          if (!candidates.some(a => parseFloat(a.glassPrice) > 0)) {
            missingGlass.push(`${w.year ? w.year + ' ' : ''}${w.producer} ${w.varietal}`);
          }
        }
      }
      if (missingGlass.length > 0) {
        problems.push(`${missingGlass.length} wine(s) lost their glass price: ${missingGlass.slice(0, 5).join('; ')}${missingGlass.length > 5 ? '…' : ''}`);
      }
      if (problems.length > 0) {
        return { ok: false, text: `Saved, but verification found differences — ${problems.join('; ')}.` };
      }
      const glassCount = actual.filter(w => parseFloat(w.glassPrice) > 0).length;
      return { ok: true, text: `Verified against the live list: ${actual.length} wines, ${glassCount} by the glass ✓.` };
    } catch (err) {
      console.error('Post-save verification failed:', err);
      return { ok: false, text: 'Saved, but verification could not re-read the live list — check the wine list before trusting this save.' };
    }
  };

  // H5: one-line summary of the parse accounting returned by the AI
  // endpoints — what was extracted, dropped, and merged, so a silent
  // parser loss is visible before the list is ever saved.
  const renderParseAccounting = () => {
    if (!parseAccounting) return null;
    const a = parseAccounting;
    const text = a.pagesProcessed !== undefined
      ? `Parse accounting: ${a.pagesProcessed} page${a.pagesProcessed !== 1 ? 's' : ''} → ${a.extracted} extracted · ${a.droppedNoPrice} dropped (no price) · ${a.duplicatesMerged} duplicate${a.duplicatesMerged !== 1 ? 's' : ''} merged${a.unparseablePages > 0 ? ` · ${a.unparseablePages} page${a.unparseablePages !== 1 ? 's' : ''} unparseable` : ''} → ${a.final} wines`
      : `Parse accounting: ${a.submitted} rows submitted → ${a.returned} returned${a.dropped > 0 ? ` · ${a.dropped} dropped in enrichment` : ''} → ${a.final} wines`;
    return <div className="append-review-notice">{text}</div>;
  };

  // Downloads the raw backend parse response snapshotted in
  // handleWinesParsed — not the review rows, so edits made on this
  // screen are deliberately not in the file.
  const renderParseDownload = () => {
    if (!parseSnapshot) return null;
    return (
      <div className="parse-download-row">
        <button
          type="button"
          className="parse-download-btn"
          onClick={() => downloadParseSnapshot(parseSnapshot)}
        >
          Download parse JSON
        </button>
        <span className="parse-download-note">
          Exact rows returned by the parser ({parseSnapshot.wines.length} wines), before any review edits.
        </span>
      </div>
    );
  };

  const handleReviewComplete = (wines) => {
    setParsedWines(wines);
    if (uploadMode === 'append') {
      // Same name at a different bottle price is a different wine, so it
      // is offered for adding — see utils/wineMatching.js.
      const newOnly = winesNotInList(existingWines, wines);
      setParsedWines(newOnly);
      setCurrentView('appendReview');
    } else if (existingWines.length > 0) {
      setCurrentView('diff');
    } else {
      handleSaveWines(wines);
    }
  };

  const handleSaveWines = async (wines) => {
    setLoading(true);
    setError('');
    try {
      const operations = wines.map(wine => ({
        action: 'add',
        wine: {
          year: wine.year || '',
          producer: wine.producer,
          varietal: wine.varietal,
          region: wine.region || '',
          type: wine.type,
          price: parseFloat(wine.price) || 0,
          glassPrice: parseFloat(wine.glassPrice) > 0 ? parseFloat(wine.glassPrice) : null,
          acidity: wine.acidity || 'medium',
          tannins: wine.tannins || 'low',
          bodyWeight: wine.bodyWeight || 'medium',
          sweetnessLevel: wine.sweetnessLevel || 'dry',
          flavorProfile: wine.flavorProfile || [],
          inventoryStatus: 'available',
          createdAt: new Date()
        }
      }));

      const response = await adminFetch(`${API_URL}/wines/restaurant/${selectedRestaurant}/batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminUser.token}`
        },
        body: JSON.stringify({ operations, source: selectedUploadMethod })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to save wines');
      }

      const result = await response.json();
      await adminFetch(`${API_URL}/admin/upload-history`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminUser.token}`
        },
        body: JSON.stringify({
          restaurantId: selectedRestaurant,
          uploadType: selectedUploadMethod,
          wineCount: wines.length,
          summary: `Added ${result.added || wines.length} wines`,
          storedPaths: pendingStoredPaths || undefined
        })
      });

      const verifyNote = await verifySavedList(wines);
      setSuccessMsg(`Successfully added ${result.added || wines.length} wines!${verifyNote.ok ? ` ${verifyNote.text}` : ''}`);
      if (!verifyNote.ok) setError(verifyNote.text);
      setParsedWines(null);
      setParseAccounting(null);
      setParseSnapshot(null);
      setCurrentView('dashboard');
      fetchWineCount();
      fetchUploadHistory();
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err) {
      console.error('Error saving wines:', err);
      setError(err.message || 'Failed to save wines. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleAppendSave = async (wines) => {
    setLoading(true);
    setError('');
    try {
      const operations = wines.map(wine => ({
        action: 'add',
        wine: {
          year: wine.year || '',
          producer: wine.producer,
          varietal: wine.varietal,
          region: wine.region || '',
          type: wine.type,
          price: parseFloat(wine.price) || 0,
          glassPrice: parseFloat(wine.glassPrice) > 0 ? parseFloat(wine.glassPrice) : null,
          acidity: wine.acidity || 'medium',
          tannins: wine.tannins || 'low',
          bodyWeight: wine.bodyWeight || 'medium',
          sweetnessLevel: wine.sweetnessLevel || 'dry',
          flavorProfile: wine.flavorProfile || [],
          inventoryStatus: 'available',
          createdAt: new Date()
        }
      }));

      const response = await adminFetch(`${API_URL}/wines/restaurant/${selectedRestaurant}/batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminUser.token}`
        },
        body: JSON.stringify({ operations, source: `append-${selectedUploadMethod}` })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to append wines');
      }

      const result = await response.json();
      await adminFetch(`${API_URL}/admin/upload-history`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminUser.token}`
        },
        body: JSON.stringify({
          restaurantId: selectedRestaurant,
          uploadType: `append-${selectedUploadMethod}`,
          wineCount: wines.length,
          summary: `Appended ${result.added || wines.length} new wines`,
          storedPaths: pendingStoredPaths || undefined
        })
      });

      const verifyNote = await verifySavedList([...existingWines, ...wines]);
      setSuccessMsg(`Appended ${result.added || wines.length} new wines to the list!${verifyNote.ok ? ` ${verifyNote.text}` : ''}`);
      if (!verifyNote.ok) setError(verifyNote.text);
      setParsedWines(null);
      setParseAccounting(null);
      setParseSnapshot(null);
      setUploadMode('replace');
      setCurrentView('dashboard');
      fetchWineCount();
      fetchUploadHistory();
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err) {
      console.error('Error appending wines:', err);
      setError(err.message || 'Failed to append wines. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleApplyDiff = async (operations) => {
    setLoading(true);
    setError('');
    try {
      const response = await adminFetch(`${API_URL}/wines/restaurant/${selectedRestaurant}/batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminUser.token}`
        },
        body: JSON.stringify({ operations, source: selectedUploadMethod })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to apply changes');
      }

      const result = await response.json();
      const parts = [];
      if (result.added) parts.push(`Added ${result.added}`);
      if (result.updated) parts.push(`Updated ${result.updated}`);
      if (result.deleted) parts.push(`Removed ${result.deleted}`);

      await adminFetch(`${API_URL}/admin/upload-history`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminUser.token}`
        },
        body: JSON.stringify({
          restaurantId: selectedRestaurant,
          uploadType: selectedUploadMethod,
          wineCount: result.total,
          summary: parts.join(', ') || 'No changes',
          storedPaths: pendingStoredPaths || undefined
        })
      });

      const verifyNote = parsedWines ? await verifySavedList(parsedWines) : { ok: true, text: '' };
      setSuccessMsg(`${parts.join(', ') || 'Changes applied successfully!'}${verifyNote.ok && verifyNote.text ? ` ${verifyNote.text}` : ''}`);
      if (!verifyNote.ok) setError(verifyNote.text);
      setParsedWines(null);
      setParseAccounting(null);
      setParseSnapshot(null);
      setCurrentView('dashboard');
      fetchWineCount();
      fetchUploadHistory();
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err) {
      console.error('Error applying diff:', err);
      setError(err.message || 'Failed to apply changes. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleReanalyze = async (historyId, storedPaths) => {
    setLoading(true);
    setError('');
    try {
      const response = await adminFetch(`${API_URL}/ai/reanalyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminUser.token}`
        },
        body: JSON.stringify({ restaurantId: selectedRestaurant, historyId })
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Re-analysis failed');
      }
      const data = await response.json();
      handleWinesParsed(data.wines, storedPaths, data.accounting || null, {
        path: 'reanalyze',
        historyId,
        backend: { count: data.count ?? null, model: data.model || null, reanalyzed: true },
      });
    } catch (err) {
      setError(err.message || 'Failed to re-analyze menu');
    } finally {
      setLoading(false);
    }
  };

  const fetchFlags = async () => {
    setFlagsLoading(true);
    try {
      const response = await adminFetch(`${API_URL}/wines/flags`, {
        headers: { 'Authorization': `Bearer ${adminUser.token}` }
      });
      if (response.ok) {
        const data = await response.json();
        setFlags(data.flags || []);
      }
    } catch (err) {
      console.error('Error fetching flags:', err);
    } finally {
      setFlagsLoading(false);
    }
  };

  const fetchFeedback = async () => {
    setFeedbackFailed(false);
    try {
      const response = await adminFetch(`${API_URL}/analytics/feedback`, {
        headers: { 'Authorization': `Bearer ${adminUser.token}` }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setFeedback((await response.json()).feedback || []);
    } catch (err) {
      console.error('Error fetching feedback:', err);
      setFeedbackFailed(true);
    }
  };

  // H4: portfolio freshness / data-quality view (superadmin endpoint)
  const fetchPortfolio = async () => {
    setPortfolioLoading(true);
    try {
      const response = await adminFetch(`${API_URL}/admin/portfolio-health`, {
        headers: { 'Authorization': `Bearer ${adminUser.token}` }
      });
      if (response.ok) {
        setPortfolio(await response.json());
      }
    } catch (err) {
      console.error('Error fetching portfolio health:', err);
    } finally {
      setPortfolioLoading(false);
    }
  };

  const resolveFlag = async (flagId) => {
    try {
      const response = await adminFetch(`${API_URL}/wines/flags/${flagId}/resolve`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${adminUser.token}` }
      });
      if (response.ok) {
        setFlags(prev => prev.filter(f => f.flagId !== flagId));
      }
    } catch (err) {
      console.error('Error resolving flag:', err);
    }
  };

  // Leaving a menu review, or a list with edits, asks first.
  const unsaved = ((currentView === 'review' || currentView === 'diff' || currentView === 'appendReview') && parsedWines?.length > 0)
    || (currentView === 'manualEdit' && editedByHand);
  const askToLeave = (leave) => (unsaved ? setLeaving(() => leave) : leave());
  const handleBackToDashboard = () => askToLeave(closeReview);

  const closeReview = () => {
    setLeaving(null);
    setEditedByHand(false);
    setEditOnly(null);
    setCurrentView('dashboard');
    setParsedWines(null);
    setParseAccounting(null);
    setParseSnapshot(null);
    setFilteredWines(null);
    setUploadMode('replace');
  };

  const handleManualEdit = () => {
    if (wineCount === 0) {
      setError('No wines to edit. Upload a menu first.');
      setTimeout(() => setError(''), 5000);
      return;
    }
    openEditor(selectedRestaurant);
  };

  // A flag opens its own wine, in its own restaurant's list.
  const editFlagged = (flag) => openEditor(flag.restaurantId, flag);
  const canEdit = (flag) => flag.restaurantId
    && (adminUser.role === 'superadmin' || adminUser.restaurantId === flag.restaurantId);

  const openEditor = async (restaurantId, flag = null) => {
    setError('');
    setLoading(true);

    try {
      const response = await adminFetch(`${API_URL}/wines/restaurant/${restaurantId}`, {
        headers: { 'Authorization': `Bearer ${adminUser.token}` }
      });
      if (!response.ok) {
        throw new Error('Failed to load wines');
      }

      const data = await response.json();
      const list = data.wines || [];
      if (flag && !list.some(w => w.wineId === flag.wineId)) {
        throw new Error(`${flag.wineName || 'That wine'} is no longer on the ${flag.restaurantName || 'restaurant'} list. You can resolve this flag.`);
      }
      // Saving compares with this list, so it has to be this restaurant's.
      setSelectedRestaurant(restaurantId);
      setExistingWines(list);
      setWineCount(list.length);
      setEditOnly(flag ? flag.wineId : null);
      setEditedByHand(false);
      setParseSnapshot(null);
      setParsedWines(data.wines || []);
      setFilteredWines(null);
      setCurrentView('manualEdit');
    } catch (err) {
      console.error('Error loading wines for manual edit:', err);
      setError(err.message || 'Failed to load wines. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleManualEditSave = async (wines) => {
    setLoading(true);
    setError('');
    try {
      // Diff-based save: compare the edited list against the wines currently
      // stored and push only the rows that were added, changed, or removed.
      // (The previous full delete-all + re-add-all save produced 2x the wine
      // count in writes, which exceeds Firestore's 500-write batch limit for
      // any list over ~250 wines and made large lists unsavable.)
      // Normalize a wine into the exact shape the batch endpoint persists, so
      // the comparison covers every stored field and only real changes count.
      const shapeWine = (wine) => ({
        year: wine.year || '',
        producer: wine.producer,
        varietal: wine.varietal,
        region: wine.region || '',
        type: wine.type,
        price: parseFloat(wine.price) || 0,
        glassPrice: parseFloat(wine.glassPrice) > 0 ? parseFloat(wine.glassPrice) : null,
        acidity: wine.acidity || 'medium',
        tannins: wine.tannins || 'low',
        bodyWeight: wine.bodyWeight || 'medium',
        sweetnessLevel: wine.sweetnessLevel || 'dry',
        flavorProfile: wine.flavorProfile || []
      });
      const sameWine = (a, b) => {
        const sa = shapeWine(a);
        const sb = shapeWine(b);
        return Object.keys(sa).every(key =>
          key === 'flavorProfile'
            ? JSON.stringify([...sa[key]].sort()) === JSON.stringify([...sb[key]].sort())
            : sa[key] === sb[key]
        );
      };

      const existingById = new Map(existingWines.map(wine => [wine.wineId, wine]));
      const keptIds = new Set();
      const operations = [];

      for (const wine of wines) {
        if (wine.wineId && existingById.has(wine.wineId) && !keptIds.has(wine.wineId)) {
          keptIds.add(wine.wineId);
          if (!sameWine(existingById.get(wine.wineId), wine)) {
            operations.push({ action: 'update', wineId: wine.wineId, wine: shapeWine(wine) });
          }
        } else {
          // New row, or a duplicated row reusing an existing wineId: add it
          operations.push({ action: 'add', wine: shapeWine(wine) });
        }
      }
      for (const wine of existingWines) {
        if (!keptIds.has(wine.wineId)) {
          operations.push({ action: 'delete', wineId: wine.wineId });
        }
      }

      if (operations.length === 0) {
        setSuccessMsg('No changes to save.');
        setParsedWines(null);
        setFilteredWines(null);
        setEditedByHand(false);
        setEditOnly(null);
        setCurrentView('dashboard');
        setTimeout(() => setSuccessMsg(''), 5000);
        return;
      }

      const response = await adminFetch(`${API_URL}/wines/restaurant/${selectedRestaurant}/batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminUser.token}`
        },
        body: JSON.stringify({ operations, source: 'manual-edit' })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to save manual edits');
      }

      const result = await response.json();

      // Log to upload history
      await adminFetch(`${API_URL}/admin/upload-history`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminUser.token}`
        },
        body: JSON.stringify({
          restaurantId: selectedRestaurant,
          uploadType: 'manual-edit',
          wineCount: wines.length,
          summary: `Manual edit: ${wines.length} wines in list (${result.added || 0} added, ${result.updated || 0} updated, ${result.deleted || 0} deleted)`
        })
      });

      const verifyNote = await verifySavedList(wines);
      setSuccessMsg(`Manual edits saved! Wine list updated (${wines.length} wines).${verifyNote.ok ? ` ${verifyNote.text}` : ''}`);
      if (!verifyNote.ok) setError(verifyNote.text);
      setParsedWines(null);
      setParseAccounting(null);
      setParseSnapshot(null);
      setFilteredWines(null);
      setEditedByHand(false);
      setEditOnly(null);
      setCurrentView('dashboard');
      fetchWineCount();
      fetchUploadHistory();
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err) {
      console.error('Error saving manual edits:', err);
      setError(err.message || 'Failed to save manual edits. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddRestaurant = () => {
    setShowRestaurantForm(true);
  };

  const handleSaveRestaurant = (restaurant) => {
    setShowRestaurantForm(false);
    setSuccessMsg(`Restaurant "${restaurant.name}" added successfully!`);
    setTimeout(() => setSuccessMsg(''), 5000);
    // Refresh restaurant list for superadmins
    if (adminUser.role === 'superadmin') {
      fetchRestaurants();
    }
  };

  const handleMarkSynced = async () => {
    if (!selectedRestaurant) return;
    const name = restaurants.find(r => r.id === selectedRestaurant)?.name || 'this restaurant';
    setLoading(true);
    setError('');
    try {
      const response = await adminFetch(`${API_URL}/restaurants/${selectedRestaurant}/menu-sync`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${adminUser.token}` }
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to record menu sync');
      }
      setSuccessMsg(`"${name}" marked as menu synced — its published menu matches SipSync.`);
      setTimeout(() => setSuccessMsg(''), 5000);
      fetchRestaurants();
    } catch (err) {
      console.error('Error marking menu synced:', err);
      setError(err.message || 'Failed to record menu sync. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveRestaurant = async () => {
    if (!selectedRestaurant) return;
    const name = restaurants.find(r => r.id === selectedRestaurant)?.name || 'this restaurant';
    const confirmed = window.confirm(
      `Remove "${name}" permanently?\n\nThis deletes the restaurant, its entire wine list (${wineCount} wines), and its upload history. This cannot be undone.`
    );
    if (!confirmed) return;

    setLoading(true);
    setError('');
    try {
      const response = await adminFetch(`${API_URL}/restaurants/${selectedRestaurant}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${adminUser.token}` }
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to remove restaurant');
      }

      setSuccessMsg(`Restaurant "${name}" removed.`);
      setTimeout(() => setSuccessMsg(''), 5000);
      setSelectedRestaurant(null);
      setParsedWines(null);
      setFilteredWines(null);
      setCurrentView('dashboard');
      fetchRestaurants();
    } catch (err) {
      console.error('Error removing restaurant:', err);
      setError(err.message || 'Failed to remove restaurant. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleEditRestaurant = () => {
    setError('');
    setShowEditRestaurantForm(true);
  };

  const handleSaveEditedRestaurant = (result) => {
    setShowEditRestaurantForm(false);
    const updatedName = (result && result.updates && result.updates.name)
      || restaurants.find(r => r.id === selectedRestaurant)?.name
      || 'Restaurant';
    setSuccessMsg(`Restaurant "${updatedName}" updated.`);
    setTimeout(() => setSuccessMsg(''), 5000);
    // Refresh restaurant list so the updated name/address shows
    if (adminUser.role === 'superadmin') {
      fetchRestaurants();
    }
  };

  // Not logged in — show login
  if (!adminUser) {
    return <AdminLogin onAdminLogin={handleAdminLogin} />;
  }

  const selectedRestaurantName = restaurants.find(r => r.id === selectedRestaurant)?.name || 'Your Restaurant';
  const selectedRestaurantObj = restaurants.find(r => r.id === selectedRestaurant) || null;

  const onTab = TABS.includes(currentView);

  return (
    <>
    {expired && (
      <AdminLogin
        onAdminLogin={handleAdminLogin}
        notice={`Your admin sign-in expired. Please sign in again.${unsaved ? ' Your review is still here.' : ''}`}
      />
    )}
    {/* Kept in the page, out of sight, so an open review survives the sign-in */}
    <div className="admin-portal" hidden={expired}>
      <div className="admin-header">
        <h1>Admin Portal</h1>
        <div className="admin-header-right">
          <span className="admin-email">{adminUser.email} ({adminUser.role})</span>
          <button className="admin-logout-btn" onClick={() => askToLeave(handleAdminLogout)}>Logout</button>
        </div>
      </div>

      {/* Restaurant Selector + Add New (super admin only) */}
      {/* One restaurant at a time: an open upload or review saves to the one it began with */}
      {adminUser.role === 'superadmin' && (!onTab || loading) && selectedRestaurant && (
        <p className="admin-working-on">Restaurant: <strong>{selectedRestaurantName}</strong></p>
      )}
      {adminUser.role === 'superadmin' && onTab && !loading && (
        <div className="restaurant-selector-row">
          {restaurants.length > 0 && (
            <div className="restaurant-selector">
              <label>Select Restaurant</label>
              <SearchableSelect
                options={restaurants.map(r => ({
                  label: `${r.name} — ${r.city || 'No city'}`,
                  value: r.id
                }))}
                value={selectedRestaurant || ''}
                onChange={(val) => setSelectedRestaurant(val)}
                placeholder="Search restaurants..."
              />
            </div>
          )}
          <button className="add-restaurant-btn" onClick={handleAddRestaurant}>
            + Add New Restaurant
          </button>
        </div>
      )}

      {error && (
        <div className="admin-error-msg">
          {error}
          <button onClick={() => setError('')} style={{ marginLeft: 12, background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 'bold' }}>X</button>
        </div>
      )}

      {successMsg && (
        <div className="admin-success-msg">
          {successMsg}
        </div>
      )}

      {loading && currentView === 'dashboard' && (
        <div style={{ textAlign: 'center', padding: 40 }}>
          <div className="processing-spinner" style={{ width: 40, height: 40, border: '4px solid #f0f0f0', borderTopColor: '#722F37', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 16px' }}></div>
          <p style={{ color: '#666' }}>Saving...</p>
        </div>
      )}

      {onTab && (
        <div className="admin-nav">
          <button
            className={`admin-nav-btn ${currentView === 'dashboard' ? 'active' : ''}`}
            onClick={() => setCurrentView('dashboard')}
          >
            Dashboard
          </button>
          <button
            className={`admin-nav-btn ${currentView === 'analytics' ? 'active' : ''}`}
            onClick={() => setCurrentView('analytics')}
          >
            Analytics
          </button>
          <button
            className={`admin-nav-btn ${currentView === 'flags' ? 'active' : ''}`}
            onClick={() => { setCurrentView('flags'); fetchFlags(); }}
          >
            Flags {flags.length > 0 && <span className="flag-nav-badge">{flags.length}</span>}
          </button>
          <button
            className={`admin-nav-btn ${currentView === 'feedback' ? 'active' : ''}`}
            onClick={() => { setCurrentView('feedback'); fetchFeedback(); }}
          >
            Feedback
          </button>
          {adminUser.role === 'superadmin' && (
            <button
              className={`admin-nav-btn ${currentView === 'portfolio' ? 'active' : ''}`}
              onClick={() => { setCurrentView('portfolio'); fetchPortfolio(); }}
            >
              Portfolio
            </button>
          )}
        </div>
      )}

      {currentView === 'analytics' && (
        <AdminAnalytics token={adminUser.token} />
      )}

      {currentView === 'flags' && (
        <div className="flags-view">
          <h3>Flagged Wines</h3>
          {flagsLoading ? (
            <p style={{ color: '#666', padding: 20 }}>Loading flags...</p>
          ) : flags.length === 0 ? (
            <div className="history-empty">No unresolved flags. All clear!</div>
          ) : (
            <table className="history-table">
              <thead>
                <tr>
                  <th>Wine</th>
                  <th>Restaurant</th>
                  <th>Issue</th>
                  <th>Note</th>
                  <th>Date</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {flags.map(flag => (
                  <tr key={flag.flagId}>
                    <td>{flag.wineName || '—'}</td>
                    <td>{flag.restaurantName || '—'}</td>
                    <td>
                      {flag.flagType === 'unavailable' && 'Not available'}
                      {flag.flagType === 'wrong_price' && 'Wrong price'}
                      {flag.flagType === 'wrong_details' && 'Wrong details'}
                    </td>
                    <td style={{ color: '#666', fontStyle: flag.note ? 'normal' : 'italic' }}>
                      {flag.note || 'No note'}
                    </td>
                    <td>
                      {flag.timestamp
                        ? new Date(flag.timestamp._seconds ? flag.timestamp._seconds * 1000 : flag.timestamp).toLocaleDateString()
                        : '—'}
                    </td>
                    <td className="flag-actions">
                      {canEdit(flag) && (
                        <button className="reanalyze-btn" disabled={loading} onClick={() => editFlagged(flag)}>
                          Edit
                        </button>
                      )}
                      <button className="reanalyze-btn" onClick={() => resolveFlag(flag.flagId)}>
                        Resolve
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {currentView === 'feedback' && (
        <div className="flags-view">
          <h3>Feedback</h3>
          {feedbackFailed ? (
            <div className="admin-error-msg">Couldn't load feedback. Tap Feedback to try again.</div>
          ) : !feedback ? (
            <p style={{ color: '#666', padding: 20 }}>Loading feedback...</p>
          ) : feedback.length === 0 ? (
            <div className="history-empty">No feedback yet.</div>
          ) : (
            <ul className="feedback-list">
              {feedback.map(item => (
                <li key={item.id}>
                  <p>{item.text || `${item.rating} of 5`}</p>
                  <span>
                    {[
                      item.name || 'Deleted account',
                      FEEDBACK_SCREENS[item.currentScreen] || item.currentScreen,
                      item.timestamp && new Date(item.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                    ].filter(Boolean).join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {currentView === 'portfolio' && (
        <div className="flags-view">
          <h3>Portfolio Health</h3>
          {portfolioLoading ? (
            <p style={{ color: '#666', padding: 20 }}>Loading portfolio health...</p>
          ) : !portfolio ? (
            <div className="history-empty">Portfolio health unavailable.</div>
          ) : (
            <>
              <p style={{ color: '#666' }}>
                {portfolio.totals.restaurants} restaurants · {portfolio.totals.wines.toLocaleString()} wines ·{' '}
                {portfolio.totals.glassCoveragePct}% by the glass ·{' '}
                {portfolio.totals.staleOver30Days} not synced in 30+ days ·{' '}
                exceptions: {portfolio.totals.exceptions.noPrice} no price, {portfolio.totals.exceptions.missingYear} no year, {portfolio.totals.exceptions.nonNumericPrice} text price
              </p>
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Restaurant</th>
                    <th>Wines</th>
                    <th>By the glass</th>
                    <th>Glass %</th>
                    <th>Last synced</th>
                    <th>Age</th>
                    <th>Exceptions</th>
                  </tr>
                </thead>
                <tbody>
                  {portfolio.restaurants.map(r => {
                    const ex = [
                      r.exceptions.noPrice > 0 && `${r.exceptions.noPrice} no price`,
                      r.exceptions.missingYear > 0 && `${r.exceptions.missingYear} no year`,
                      r.exceptions.nonNumericPrice > 0 && `${r.exceptions.nonNumericPrice} text price`,
                    ].filter(Boolean).join(' · ');
                    return (
                      <tr key={r.restaurantId} style={(r.ageDays === null || r.ageDays > 30) ? { background: '#fff5f5' } : {}}>
                        <td>{r.name}</td>
                        <td>{r.wineCount}</td>
                        <td>{r.glassCount}</td>
                        <td>{r.glassCoveragePct}%</td>
                        <td>{r.lastUpdated ? new Date(r.lastUpdated).toLocaleDateString() : '—'}</td>
                        <td>{r.ageDays === null ? 'never' : `${r.ageDays}d`}</td>
                        <td style={{ color: ex ? '#c62828' : '#666' }}>{ex || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}

      {currentView === 'dashboard' && selectedRestaurant && (
        <>
          {/* Stats */}
          <div className="stats-row">
            <div className="stat-card">
              <div className="stat-value">{wineCount}</div>
              <div className="stat-label">Current Wines</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{uploadHistory.length}</div>
              <div className="stat-label">Total Uploads</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{selectedRestaurantName}</div>
              <div className="stat-label">Restaurant</div>
            </div>
          </div>

          {/* Manual Edit Button */}
          <button className="edit-winelist-btn" onClick={handleManualEdit}>
            ✏️ Edit Wine List Manually
          </button>

          {/* Mark Menu Synced (super admin only) — records that the published
              menu was checked and matches; moves the user-facing sync date */}
          {adminUser.role === 'superadmin' && (
            <button className="edit-winelist-btn" onClick={handleMarkSynced}>
              🔄 Mark Menu Synced (checked, no changes)
            </button>
          )}

          {/* Edit Restaurant (super admin only) */}
          {adminUser.role === 'superadmin' && (
            <button className="edit-restaurant-btn" onClick={handleEditRestaurant}>
              ✏️ Edit Restaurant
            </button>
          )}

          {/* Remove Restaurant (super admin only) */}
          {adminUser.role === 'superadmin' && (
            <button className="remove-restaurant-btn" onClick={handleRemoveRestaurant}>
              🗑️ Remove Restaurant
            </button>
          )}

          {/* Upload Methods */}
          <div className="upload-section">
            <h3>Upload Wine Menu</h3>
            <div className="upload-mode-toggle">
              <button
                className={`upload-mode-btn ${uploadMode === 'replace' ? 'active' : ''}`}
                onClick={() => setUploadMode('replace')}
              >
                Replace — Upload a new menu, review all changes
              </button>
              <button
                className={`upload-mode-btn ${uploadMode === 'append' ? 'active' : ''}`}
                onClick={() => setUploadMode('append')}
              >
                Append — Add new wines only, nothing removed
              </button>
            </div>
            <div className="upload-cards">
              <div className="upload-card" onClick={() => handleUploadMethodSelect('csv')}>
                <div className="upload-card-icon">CSV</div>
                <h4>Upload Spreadsheet</h4>
                <p>Upload a CSV file with wine data. AI fills in tasting profiles.</p>
              </div>
              <div className="upload-card" onClick={() => handleUploadMethodSelect('pdf')}>
                <div className="upload-card-icon">PDF</div>
                <h4>Upload PDF Menu</h4>
                <p>Upload your wine menu PDF. AI extracts and profiles every wine.</p>
              </div>
              <div className="upload-card" onClick={() => handleUploadMethodSelect('photo')}>
                <div className="upload-card-icon">IMG</div>
                <h4>Photo of Menu</h4>
                <p>Take a photo of your printed menu. AI reads and profiles it.</p>
              </div>
            </div>
          </div>

          {/* Upload History */}
          <div className="upload-history">
            <h3>Upload History</h3>
            {uploadHistory.length > 0 ? (
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Wines</th>
                    <th>Summary</th>
                    <th>Uploaded By</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {uploadHistory.map(h => (
                    <tr key={h.id}>
                      <td>{new Date(h.createdAt).toLocaleDateString()}</td>
                      <td>{h.uploadType?.toUpperCase()}</td>
                      <td>{h.wineCount}</td>
                      <td>{h.summary}</td>
                      <td>{h.uploadedBy}</td>
                      <td>
                        {h.storedPaths && h.storedPaths.length > 0 && (
                          <button
                            className="reanalyze-btn"
                            onClick={() => handleReanalyze(h.id, h.storedPaths)}
                            title="Re-run AI analysis on the original menu images"
                          >
                            Re-analyze
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="history-empty">No uploads yet. Upload your first wine menu above.</div>
            )}
          </div>
        </>
      )}

      {currentView === 'upload' && (
        <>
          <button className="back-to-dashboard" onClick={handleBackToDashboard}>
            Back to Dashboard
          </button>
          <FileUpload adminToken={adminUser.token} restaurantId={selectedRestaurant} onWinesParsed={handleWinesParsed} initialMethod={selectedUploadMethod} />
        </>
      )}

      {currentView === 'review' && parsedWines && (
        <>
          <button className="back-to-dashboard" onClick={handleBackToDashboard}>
            Back to Dashboard
          </button>
          {renderParseAccounting()}
          {renderParseDownload()}
          <WineReviewTable wines={parsedWines} onConfirm={handleReviewComplete} />
        </>
      )}

      {currentView === 'diff' && parsedWines && (
        <>
          <button className="back-to-dashboard" onClick={handleBackToDashboard}>
            Back to Dashboard
          </button>
          {renderParseDownload()}
          <MenuDiff
            newWines={parsedWines}
            existingWines={existingWines}
            onApply={handleApplyDiff}
            loading={loading}
          />
        </>
      )}

      {currentView === 'appendReview' && parsedWines && (
        <>
          <button className="back-to-dashboard" onClick={handleBackToDashboard}>
            Back to Dashboard
          </button>
          <div className="append-review-notice">
            {parsedWines.length === 0
              ? 'All wines in this upload already exist in your list. Nothing new to add.'
              : `${parsedWines.length} new wine${parsedWines.length !== 1 ? 's' : ''} found that are not yet in your list. Review and confirm to add them.`}
          </div>
          {renderParseAccounting()}
          {renderParseDownload()}
          {parsedWines.length > 0 && (
            <WineReviewTable wines={parsedWines} onConfirm={handleAppendSave} />
          )}
        </>
      )}

      {currentView === 'manualEdit' && parsedWines && (
        <>
          <div className="manual-edit-header">
            <h3>Edit Wine List Manually</h3>
            <button className="back-to-dashboard" onClick={handleBackToDashboard}>
              ← Back to Dashboard
            </button>
          </div>

          <WineListFilter
            wines={parsedWines}
            onFilterChange={(filtered) => setFilteredWines(filtered)}
            startWith={editOnly}
          />

          <WineReviewTable
            wines={parsedWines}
            shown={filteredWines}
            onEdit={noteEdit}
            onConfirm={handleManualEditSave}
          />
        </>
      )}

      {currentView === 'dashboard' && !selectedRestaurant && (
        <div className="history-empty">
          Select a restaurant to get started.
        </div>
      )}

      {leaving && (
        <div className="modal-overlay">
          <div className="leave-ask" role="alertdialog" aria-modal="true" aria-labelledby="leave-ask-title">
            <h3 id="leave-ask-title">Leave without saving?</h3>
            <p>Your changes to the {selectedRestaurantName} list will be lost.</p>
            <button type="button" className="leave-ask-keep" autoFocus onClick={() => setLeaving(null)}>Keep reviewing</button>
            <button type="button" className="leave-ask-leave" onClick={leaving}>Leave without saving</button>
          </div>
        </div>
      )}

      {/* Restaurant Form Modal */}
      {showRestaurantForm && (
        <div className="modal-overlay">
          <RestaurantForm
            adminToken={adminUser.token}
            onSave={handleSaveRestaurant}
            onCancel={() => setShowRestaurantForm(false)}
          />
        </div>
      )}

      {/* Edit Restaurant Form Modal */}
      {showEditRestaurantForm && selectedRestaurantObj && (
        <div className="modal-overlay">
          <RestaurantForm
            restaurant={selectedRestaurantObj}
            adminToken={adminUser.token}
            onSave={handleSaveEditedRestaurant}
            onCancel={() => setShowEditRestaurantForm(false)}
          />
        </div>
      )}
    </div>
    </>
  );
}

export default AdminPortal;
