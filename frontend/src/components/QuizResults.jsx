import React, { useState } from 'react';
import '../styles/QuizResults.css';
import { useEventTracker } from '../hooks/useEventTracker';
import { sharedLink, shareContent } from '../utils/share';
import { getProfileById, currentProfileName } from '../utils/quizProfiles';
import { tasteWord } from '../utils/wineDisplay';
import { rankProfiles, closestProfiles } from '../utils/adaptiveQuiz';

function QuizResults({ result, answers, user, onComplete, onRetake, anonymous, onSaveProfile }) {
  // Fun headline name plus the plain wine style underneath (2026-12-19).
  const profileName = currentProfileName(result?.profile);
  const profileStyle = getProfileById(result?.profileId)?.style || '';
  const { trackEvent } = useEventTracker(user?.userId);
  const [shareNote, setShareNote] = useState('');

  // "Your top 3" strip (2026-12-20). Ranked from the answers given, among
  // the profiles that were in the running. A one-tap result (Sparkling,
  // Dessert) has nothing to rank, so it shows the closest styles instead.
  const ranking = answers && result?.profileId ? rankProfiles(answers, result.profileId) : [];
  const cousins = ranking.length === 1 ? closestProfiles(result.profileId) : [];
  const runnerUp = ranking[1];
  // An exact tie the tiebreaker couldn't settle: show it as a split.
  const split = runnerUp?.exactTie ? runnerUp : null;
  const nameOf = (id) => getProfileById(id)?.name || '';
  const styleOf = (id) => getProfileById(id)?.style || '';

  const tryProfile = (profileId, source) => {
    trackEvent('quiz_runner_up_opened', { profileId, source });
    onComplete({ profileId });
  };

  const handleNavigateToPairing = () => {
    onComplete();
  };

  // Phase 1 item 5: share the profile as a text card + link. The link
  // lands on the quiz, which a signed-out friend can now take (and only
  // needs an account when they save their own profile).
  const handleShare = async () => {
    const outcome = await shareContent({
      title: 'SipSync',
      text: `My SipSync wine profile: ${profileName}${profileStyle ? ` (${profileStyle.toLowerCase()})` : ''}${split ? `, right alongside ${nameOf(split.id)}` : runnerUp?.closeSecond ? `, with ${nameOf(runnerUp.id)} close behind` : ''} — ${profileInfo.exampleWines} are my kind of wines. Find yours:`,
      url: sharedLink('https://sipsync.tech/quiz', 'quiz'),
    });
    if (outcome === 'shared' || outcome === 'copied') {
      trackEvent('content_shared', { shareType: 'quiz_result' });
    }
    if (outcome === 'copied') {
      setShareNote('Link copied — paste it anywhere to share.');
      setTimeout(() => setShareNote(''), 4000);
    }
  };

  // Profile descriptions for each type
  const profileDescriptions = {
    'full-bodied-red-enthusiast': {
      description: 'You appreciate bold, full-bodied wines with high tannins and intense flavors. You enjoy strong coffee, dark chocolate, and grilled meats.',
      exampleWines: 'Cabernet Sauvignon, Malbec, Barolo'
    },
    'medium-bodied-red-aficionado': {
      description: 'You prefer fruity, approachable red wines with lower tannins and medium body. You enjoy milk chocolate, fruit smoothies, and roasted chicken.',
      exampleWines: 'Pinot Noir, Merlot, Grenache'
    },
    'spiced-red-connoisseur': {
      description: 'You love red wines with spicy notes and medium-full body. You enjoy BBQ sauce, black pepper, and grilled meats with bold seasoning.',
      exampleWines: 'Syrah/Shiraz, Zinfandel, Tempranillo'
    },
    'light-bodied-red-devotee': {
      description: 'You favor delicate, light-bodied red wines with low tannins. You enjoy fruit teas, light salads, and foods with subtle flavors.',
      exampleWines: 'Beaujolais, light Pinot Noir, Gamay'
    },
    'crisp-acidic-white-enthusiast': {
      description: 'You love bright, acidic white wines with citrus-forward flavors. You enjoy lemonade, citrus fruits, and fresh salads.',
      exampleWines: 'Sauvignon Blanc, Pinot Grigio, Albariño'
    },
    'full-bodied-white-aficionado': {
      description: 'You prefer rich, full-bodied white wines with buttery flavors. You enjoy creamy sauces, buttered popcorn, and luxurious pasta dishes.',
      exampleWines: 'Oaked Chardonnay, Viognier, White Burgundy'
    },
    'aromatic-white-connoisseur': {
      description: 'You appreciate aromatic white wines with floral and spice notes. You enjoy honey, floral teas, and aromatic cuisines.',
      exampleWines: 'Riesling, Gewürztraminer, Torrontés'
    },
    'fruit-forward-white-devotee': {
      description: 'You love fruit-forward white wines with tropical and citrus flavors. You enjoy tropical fruits, fruit salads, and light seafood.',
      exampleWines: 'Chenin Blanc, Vermentino, unoaked Chardonnay'
    },
    'sparkling-wine-enthusiast': {
      description: 'You love sparkling wines and celebrations! You enjoy brunch, appetizers, and festive occasions with crisp, refreshing bubbles.',
      exampleWines: 'Champagne, Prosecco, Cava, Crémant'
    },
    'dessert-wine-aficionado': {
      description: 'You have a sweet tooth and love dessert wines. You enjoy sweet treats, after-dinner drinks, and indulgent finishes to meals.',
      exampleWines: 'Port, Ice Wine, Moscato, Sauternes, Late Harvest'
    }
  };

  const profileInfo = profileDescriptions[result?.profileId] || {
    description: 'Your wine preferences have been calculated.',
    exampleWines: 'Various wines'
  };

  const characteristicsDisplay = result?.characteristics ? [
    { label: 'Acidity', value: tasteWord('acidity', result.characteristics.acidity) },
    { label: 'Tannins', value: tasteWord('tannins', result.characteristics.tannins) },
    { label: 'Body', value: tasteWord('body', result.characteristics.bodyWeight) },
    { label: 'Sweetness', value: tasteWord('sweetness', result.characteristics.sweetness) }
  ] : [];

  return (
    <div className="results-container">
      <div className="results-content">
        <h1>🎉 Your Wine Profile</h1>

        <div className="profile-card">
          <h3>{profileName}</h3>
          {profileStyle && <p className="profile-style">{profileStyle}</p>}
          <p className="profile-description">{profileInfo.description}</p>

          {ranking.length > 1 && (
            <div className="top-profiles">
              <h4>Your Top {ranking.length}</h4>
              {split && (
                <p className="top-profiles-split">
                  You're right between {nameOf(ranking[0].id)} and {nameOf(split.id)}: your answers fit both equally. Try both.
                </p>
              )}
              {ranking.map((r, i) => {
                const label = i === 0 ? (split ? 'Equal match' : 'Your match')
                  : r.exactTie ? 'Equal match'
                  : r.pct >= 100 ? 'Close second · same points'
                  : r.closeSecond ? `Close second · ${r.pct}%`
                  : `${r.pct}%`;
                const row = (
                  <>
                    <span className="top-profile-line">
                      <span className="top-profile-name"><span className="top-profile-rank">{i + 1}</span>{nameOf(r.id)}</span>
                      <span className="top-profile-note">{label}</span>
                    </span>
                    <span className="top-profile-track" aria-hidden="true">
                      <span className={`top-profile-bar rank-${i + 1}`} style={{ width: `${Math.max(r.pct, 4)}%` }} />
                    </span>
                  </>
                );
                return i === 0 ? (
                  <div key={r.id} className="top-profile">{row}</div>
                ) : (
                  <button key={r.id} type="button" className="top-profile top-profile-tap"
                    onClick={() => tryProfile(r.id, 'top3')}
                    aria-label={`${nameOf(r.id)}, ${label}. See wines in this style`}>
                    {row}
                  </button>
                );
              })}
              <p className="top-profiles-hint">Tap a runner-up to see wines in that style</p>
            </div>
          )}

          {cousins.length > 0 && (
            <div className="top-profiles">
              <h4>Similar Styles</h4>
              {cousins.map(c => (
                <button key={c.id} type="button" className="top-profile top-profile-tap cousin"
                  onClick={() => tryProfile(c.id, 'similar')}>
                  <span className="top-profile-line">
                    <span className="top-profile-name">{nameOf(c.id)}</span>
                    <span className="top-profile-note">{styleOf(c.id)}</span>
                  </span>
                </button>
              ))}
              <p className="top-profiles-hint">Close in acidity, body and sweetness. Tap to see those wines</p>
            </div>
          )}

          <div className="characteristics-grid">
            <h4>Your Wine Preferences</h4>
            <div className="characteristics">
              {characteristicsDisplay.map((char, index) => (
                <div key={index} className="characteristic">
                  <span className="char-label">{char.label}</span>
                  <span className="char-value">{char.value}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="example-wines">
            <h4>Example Wines You'll Love</h4>
            <p>{profileInfo.exampleWines}</p>
          </div>
        </div>

        <div className="results-actions">
          {anonymous ? (
            <>
              {/* Soft gate: the result is usable right away as a guest —
                  it's kept on this phone and applied to matches. Linking a
                  number is the optional, skippable way to keep it. */}
              <button className="action-button primary" onClick={handleNavigateToPairing}>
                Start Discovering Wines Now
              </button>
              <button className="action-button secondary" onClick={onSaveProfile}>
                Keep My Profile on Any Phone
              </button>
              <button className="action-button secondary" onClick={handleShare}>
                Share My Profile
              </button>
            </>
          ) : (
            <>
              <button className="action-button primary" onClick={handleNavigateToPairing}>
                Start Discovering Wines Now
              </button>
              <button className="action-button secondary" onClick={handleShare}>
                Share My Profile
              </button>
            </>
          )}
          {onRetake && (
            <button className="action-button secondary" onClick={onRetake}>
              Retake Quiz
            </button>
          )}
        </div>
        {shareNote && <p className="share-note">{shareNote}</p>}
      </div>
    </div>
  );
}

export default QuizResults;
