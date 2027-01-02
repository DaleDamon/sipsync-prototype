// The counting behind the admin statistics, kept apart from the database.
// Events are { userId | visitorId, eventType, at (ms), ... }.
const pct = (n, d) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);

// Quiz started -> finished -> restaurant viewed -> wine saved, per person. Each
// step counts only at or after the one before, so no step can exceed the last.
function activationFor(events) {
  const after = (types, since) => events
    .filter((e) => types.includes(e.eventType) && e.at >= since)
    .reduce((first, e) => (first === null || e.at < first ? e.at : first), null);
  // Only a save that was kept. A guest's tap on the heart (guest_wine_saved)
  // isn't one until they sign in, and then wine_saved is recorded.
  const SAVED = ['wine_saved'];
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
    const row = (rows[`${source}|${campaign}`] ||= { source, campaign, visitors: 0, visits: 0, sawMatches: 0, searched: 0, saved: 0, signedUp: 0 });
    row.visitors++;
    row.visits += visits.length;
    if (did('pairing_result_viewed')) row.sawMatches++;
    if (did('wine_search')) row.searched++;
    if (did('wine_saved')) row.saved++;
    if (link && link.newAccount) row.signedUp++;
  }
  return Object.values(rows).sort((a, b) => b.visitors - a.visitors || a.source.localeCompare(b.source));
}

// The team's own use, left out of every number: accounts marked
// excludeFromStats, devices that signed in to one, and past events marked team.
const withoutTeam = (events, teamIds, links = {}) => events
  .filter((e) => !e.team && !teamIds.has(e.userId) && !teamIds.has(links[e.visitorId]?.userId));

// What people did: how many people, guests included, and how many times. A
// guest who later signed in is the same person as their account.
const ACTIONS = {
  wine_search: 'Searched for a wine',
  binnys_click: "Clicked through to Binny's",
  'content_shared:restaurant': 'Shared a restaurant',
  'content_shared:saved_wine': 'Shared a saved wine',
  'content_shared:quiz_result': 'Shared a quiz result',
  table_created: 'Started a table',
  'content_shared:table': 'Shared a table link',
  table_joined: 'Joined a table',
  'content_shared:table_pick': 'Shared a table pick',
  friend_invite_shared: 'Shared a friend invite',
};
function actionTable(events, links) {
  const rows = Object.fromEntries(Object.keys(ACTIONS).map((k) => [k, { people: new Set(), times: 0 }]));
  for (const e of events) {
    const kind = e.shareType || e.metadata?.shareType;
    const row = rows[e.eventType === 'content_shared' ? `content_shared:${kind}` : e.eventType];
    if (!row) continue;
    row.times++;
    row.people.add(e.userId || links[e.visitorId]?.userId || e.visitorId);
  }
  return Object.entries(rows).map(([k, r]) => ({ action: ACTIONS[k], people: r.people.size, times: r.times }));
}

// The most searched words. Typing "caymus" is recorded as "ca", "caym" and
// "caymus" seconds apart, so a search the next one builds on is left out.
const STILL_TYPING_MS = 15000;
function searchTable(logs) {
  const all = logs.map((l) => ({ ...l, term: String(l.term || '').trim().toLowerCase() }))
    .filter((l) => l.term).sort((a, b) => a.at - b.at);
  const rows = {};
  all.forEach((log, i) => {
    for (let j = i + 1; j < all.length && all[j].at - log.at <= STILL_TYPING_MS; j++) {
      if (all[j].term.startsWith(log.term)) return;
    }
    const row = (rows[log.term] ||= { term: log.term, times: 0 });
    row.times++;
    row.results = log.resultCount ?? 0; // the latest count
  });
  const sorted = Object.values(rows).sort((a, b) => b.times - a.times || a.term.localeCompare(b.term));
  return { top: sorted.slice(0, 20), notFound: sorted.filter((r) => !r.results).slice(0, 20) };
}

module.exports = { pct, activationFor, sourceTable, withoutTeam, actionTable, searchTable };
