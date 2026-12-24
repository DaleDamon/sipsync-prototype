// The counting behind the admin statistics, kept apart from the database.
// Events are { userId | visitorId, eventType, at (ms), ... }.
const pct = (n, d) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);

// Quiz started -> finished -> restaurant viewed -> wine saved, per person. Each
// step counts only at or after the one before, so no step can exceed the last.
function activationFor(events) {
  const after = (types, since) => events
    .filter((e) => types.includes(e.eventType) && e.at >= since)
    .reduce((first, e) => (first === null || e.at < first ? e.at : first), null);
  const SAVED = ['wine_saved', 'guest_wine_saved'];
  const started = after(['quiz_started'], 0);
  const completed = started === null ? null : after(['quiz_completed'], started);
  const viewed = completed === null ? null : after(['restaurant_view'], completed);
  return {
    started, completed, viewed,
    saved: viewed === null ? null : after(SAVED, viewed),
    firstSave: completed === null ? null : after(SAVED, completed),
  };
}

// Where visitors came from. A visitor belongs to the first source seen for
// them in the period. What they did after signing in is in the account's events.
function sourceTable({ guestEvents, userEvents, links }) {
  const visitors = {};
  for (const e of guestEvents) (visitors[e.visitorId] ||= []).push(e);
  const byUser = {};
  for (const e of userEvents) (byUser[e.userId] ||= []).push(e);

  const rows = {};
  for (const [id, events] of Object.entries(visitors)) {
    const visits = events.filter((e) => e.eventType === 'visit').sort((a, b) => a.at - b.at);
    if (!visits.length) continue; // from before visits were recorded
    const from = visits.find((v) => v.source) || visits[0];
    const source = from.source || 'direct';
    const campaign = from.campaign || '';
    const link = links[id];
    const later = link ? (byUser[link.userId] || []).filter((e) => e.at >= visits[0].at) : [];
    const did = (...types) => [...events, ...later].some((e) => types.includes(e.eventType));
    const row = (rows[`${source}|${campaign}`] ||= { source, campaign, visitors: 0, visits: 0, sawMatches: 0, saved: 0, signedUp: 0 });
    row.visitors++;
    row.visits += visits.length;
    if (did('pairing_result_viewed')) row.sawMatches++;
    if (did('wine_saved', 'guest_wine_saved')) row.saved++;
    if (link && link.newAccount) row.signedUp++;
  }
  return Object.values(rows).sort((a, b) => b.visitors - a.visitors || a.source.localeCompare(b.source));
}

module.exports = { pct, activationFor, sourceTable };
