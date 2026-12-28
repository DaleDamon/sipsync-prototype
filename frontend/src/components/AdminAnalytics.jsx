import React, { useState, useEffect, useCallback } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, Legend,
} from 'recharts';
import { API_URL } from '../config';
import '../styles/AdminAnalytics.css';

const chicagoDay = (d) => d.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });

function getDefaultFrom() {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return chicagoDay(d);
}

function getDefaultTo() {
  return chicagoDay(new Date());
}

export default function AdminAnalytics({ restaurantId, token }) {
  // Batch E2 (2026-12-02): the B2B "Wine List Health" tab — per-restaurant
  // markup metrics, benchmarks, wine-list CSV — is mothballed with the
  // consumer-first pivot; its backend routes are removed too. This view is
  // engagement only. BTG coverage lives in the Portfolio tab.
  const [from, setFrom] = useState(getDefaultFrom());
  const [to, setTo] = useState(getDefaultTo());

  const downloadCsv = async (url, filename) => {
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      alert('Export failed. Please try again.');
    }
  };

  // Engagement state
  const [engagement, setEngagement] = useState(null);
  const [engLoading, setEngLoading] = useState(false);
  const [engError, setEngError] = useState('');
  const [convSort, setConvSort] = useState('views');

  const fetchEngagement = useCallback(async () => {
    setEngLoading(true);
    setEngError('');
    try {
      const res = await fetch(`${API_URL}/analytics/engagement?from=${from}&to=${to}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to load engagement');
      setEngagement(await res.json());
    } catch {
      setEngError('Could not load engagement data. Please try again.');
    } finally {
      setEngLoading(false);
    }
  }, [token, from, to]);

  useEffect(() => {
    fetchEngagement();
  }, [fetchEngagement]);

  // Activation funnel (Phase 0 Batch 1, item 7 / plan 0.3): all-time
  // per-user chain, independent of the date range above.
  const [funnel, setFunnel] = useState(null);
  const [funnelLoading, setFunnelLoading] = useState(false);
  const [funnelError, setFunnelError] = useState('');

  const fetchFunnel = useCallback(async () => {
    setFunnelLoading(true);
    setFunnelError('');
    try {
      const res = await fetch(`${API_URL}/analytics/activation-funnel`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to load activation funnel');
      setFunnel(await res.json());
    } catch {
      setFunnelError('Could not load the activation funnel. Please try again.');
    } finally {
      setFunnelLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchFunnel();
  }, [fetchFunnel]);

  // Soft gate: guests browse without an account. Guest visitors → saw
  // matches → linked a number, and how each sign-in prompt performs.
  const [guestFunnel, setGuestFunnel] = useState(null);
  const [guestFunnelError, setGuestFunnelError] = useState('');

  const fetchGuestFunnel = useCallback(async () => {
    setGuestFunnelError('');
    try {
      const res = await fetch(`${API_URL}/analytics/guest-funnel`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to load guest funnel');
      setGuestFunnel(await res.json());
    } catch {
      setGuestFunnelError('Could not load the guest funnel. Please try again.');
    }
  }, [token]);

  useEffect(() => {
    fetchGuestFunnel();
  }, [fetchGuestFunnel]);

  // Where visitors came from, for the dates above.
  const [sources, setSources] = useState(null);
  const [sourcesError, setSourcesError] = useState('');

  const fetchSources = useCallback(async () => {
    setSourcesError('');
    try {
      const res = await fetch(`${API_URL}/analytics/sources?from=${from}&to=${to}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to load sources');
      setSources((await res.json()).sources);
    } catch {
      setSourcesError('Could not load where visitors came from. Please try again.');
    }
  }, [token, from, to]);

  useEffect(() => {
    fetchSources();
  }, [fetchSources]);

  // Daily unique users (2026-12-25): per Chicago day, for the dates above —
  // signed-in users, guest visitors, and guests who signed in that day.
  // The three counts stay separate on purpose; the third is the overlap.
  const [dailyUniques, setDailyUniques] = useState(null);
  const [dailyUniquesError, setDailyUniquesError] = useState('');

  const fetchDailyUniques = useCallback(async () => {
    setDailyUniquesError('');
    try {
      const res = await fetch(`${API_URL}/analytics/daily-uniques?from=${from}&to=${to}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to load daily unique users');
      setDailyUniques((await res.json()).days);
    } catch {
      setDailyUniquesError('Could not load daily unique users. Please try again.');
    }
  }, [token, from, to]);

  useEffect(() => {
    fetchDailyUniques();
  }, [fetchDailyUniques]);

  // What broke on people's devices, last seen in the dates above.
  const [crashes, setCrashes] = useState(null);
  const [crashesError, setCrashesError] = useState('');

  const fetchCrashes = useCallback(async () => {
    setCrashesError('');
    try {
      const res = await fetch(`${API_URL}/analytics/crashes?from=${from}&to=${to}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to load crashes');
      setCrashes((await res.json()).crashes);
    } catch {
      setCrashesError('Could not load app crashes. Please try again.');
    }
  }, [token, from, to]);

  useEffect(() => {
    fetchCrashes();
  }, [fetchCrashes]);

  if (!restaurantId) {
    return <div className="analytics-empty">Select a restaurant to view analytics.</div>;
  }

  return (
    <div className="admin-analytics">
      {/* Date controls */}
      <div className="analytics-controls">
        <label>From</label>
        <input type="date" className="analytics-date-input" value={from} max={to}
          onChange={e => setFrom(e.target.value)} />
        <label>To</label>
        <input type="date" className="analytics-date-input" value={to} min={from}
          onChange={e => setTo(e.target.value)} />
        <button className="analytics-export-btn"
          onClick={() => downloadCsv(`${API_URL}/analytics/events/export.csv?from=${from}&to=${to}`, 'events.csv')}>
          ↓ Export Events CSV
        </button>
      </div>

      <p style={{ marginTop: 0, color: '#666', fontSize: 13 }}>
        Your own use isn't counted: accounts marked as yours, and any device that has opened this
        portal. Visitors count once they touch, scroll or type, which leaves out bots.
      </p>

      {/* ── APP CRASHES ── */}
      <div className="analytics-section">
        <div className="analytics-chart-wrap">
          <h3 style={{ marginTop: 0 }}>App Crashes</h3>
          {crashesError && <div className="admin-error-msg" style={{ marginBottom: 16 }}>{crashesError}</div>}
          {crashes && (crashes.length === 0 ? (
            <div className="analytics-empty">No crashes for these dates.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="analytics-history-table">
                <thead>
                  <tr><th>Last seen</th><th>Times</th><th>What people saw</th><th>Screen</th><th>Device</th><th>Error</th></tr>
                </thead>
                <tbody>
                  {crashes.map((c) => (
                    <tr key={c.message}>
                      <td>{new Date(c.lastAt).toLocaleString('en-US', { timeZone: 'America/Chicago', dateStyle: 'short', timeStyle: 'short' })}</td>
                      <td>{c.count}</td>
                      <td>{c.sawErrorPage ? 'The error page' : 'Something may not have worked'}</td>
                      <td>{c.screen}</td><td>{c.browser}</td>
                      <td title={c.stack} style={{ wordBreak: 'break-word' }}>{c.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </div>

      {/* ── DAILY UNIQUE USERS ── */}
      <div className="analytics-section">
        <div className="analytics-chart-wrap">
          <h3 style={{ marginTop: 0 }}>Daily Unique Users</h3>
          <p style={{ marginTop: 0, color: '#666', fontSize: 13 }}>
            For the dates above, per Chicago day. Signed-in users and guest visitors are counted
            separately; a guest who signs in the same day appears in both, and the last column
            shows that overlap.
          </p>
          {dailyUniquesError && <div className="admin-error-msg" style={{ marginBottom: 16 }}>{dailyUniquesError}</div>}
          {dailyUniques && (dailyUniques.length === 0 ? (
            <div className="analytics-empty">No days in this range.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="analytics-history-table">
                <thead>
                  <tr><th>Date</th><th>Signed-in users</th><th>Guest visitors</th><th>Guests who signed in</th></tr>
                </thead>
                <tbody>
                  {[...dailyUniques].reverse().map((d) => (
                    <tr key={d.day}>
                      <td>{d.day}</td><td>{d.signedInUsers}</td><td>{d.guestVisitors}</td><td>{d.linkedVisitors}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </div>

      {/* ── WHERE VISITORS CAME FROM ── */}
      <div className="analytics-section">
        <div className="analytics-chart-wrap">
          <h3 style={{ marginTop: 0 }}>Where Visitors Came From</h3>
          <p style={{ marginTop: 0, color: '#666', fontSize: 13 }}>
            For the dates above, counted per device since December 23, 2026. To track an ad or post, add a
            label to its link: <code>sipsync.tech/?utm_source=instagram&amp;utm_campaign=restaurant-week</code>.
            Links shared from inside the app show as &ldquo;shared&rdquo;. Other links without a label often show as direct.
          </p>
          {sourcesError && <div className="admin-error-msg" style={{ marginBottom: 16 }}>{sourcesError}</div>}
          {sources && (sources.length === 0 ? (
            <div className="analytics-empty">No visits recorded for these dates.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="analytics-history-table">
                <thead>
                  <tr><th>Source</th><th>Campaign</th><th>Visitors</th><th>Visits</th><th>Searched</th><th>Saw matches</th><th>Saved a wine</th><th>New accounts</th></tr>
                </thead>
                <tbody>
                  {sources.map((s) => (
                    <tr key={`${s.source}|${s.campaign}`}>
                      <td>{s.source}</td><td>{s.campaign || '—'}</td><td>{s.visitors}</td><td>{s.visits}</td>
                      <td>{s.searched}</td><td>{s.sawMatches}</td><td>{s.saved}</td><td>{s.signedUp}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </div>

      {/* ── GUEST FUNNEL (soft gate) ── */}
      <div className="analytics-section">
        <div className="analytics-chart-wrap">
          <h3 style={{ marginTop: 0 }}>Guest Funnel</h3>
          <p style={{ marginTop: 0, color: '#666', fontSize: 13 }}>
            Signed-out visitors since the soft gate: how many reach matches, and of those, how many
            link a phone number. Counted per device, all recorded guest events.
          </p>
          {guestFunnelError && <div className="admin-error-msg" style={{ marginBottom: 16 }}>{guestFunnelError}</div>}
          {guestFunnel && (
            guestFunnel.steps[0].visitors === 0 ? (
              <div className="analytics-empty">No guest visits recorded yet.</div>
            ) : (
              <>
                <div className="analytics-stats-row" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: 24 }}>
                  <div className="analytics-stat-card">
                    <div className="analytics-stat-value">{guestFunnel.matchToLinkRatePct}%</div>
                    <div className="analytics-stat-label">Saw matches → linked a number</div>
                  </div>
                  <div className="analytics-stat-card">
                    <div className="analytics-stat-value">{guestFunnel.newAccounts}</div>
                    <div className="analytics-stat-label">New accounts from guests</div>
                    <div className="analytics-stat-benchmark">{guestFunnel.returningSignIns} returning sign-ins</div>
                  </div>
                  <div className="analytics-stat-card">
                    <div className="analytics-stat-value">{guestFunnel.guestSaves}</div>
                    <div className="analytics-stat-label">Guests who saved on their phone</div>
                  </div>
                </div>
                <div className="funnel-steps">
                  {guestFunnel.steps.map((step) => {
                    const top = guestFunnel.steps[0].visitors || 1;
                    return (
                      <div key={step.step} className="funnel-step">
                        <div className="funnel-step-label">
                          <span className="funnel-step-name">{step.step}</span>
                          <span className="funnel-step-count">{step.visitors} visitors</span>
                        </div>
                        <div className="funnel-bar-track">
                          <div className="funnel-bar-fill" style={{ width: `${Math.round((step.visitors / top) * 100)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                {guestFunnel.prompts.length > 0 && (
                  <table className="analytics-history-table" style={{ marginTop: 20 }}>
                    <thead>
                      <tr><th>Sign-in prompt</th><th>Visitors shown</th><th>Linked a number</th><th>Rate</th></tr>
                    </thead>
                    <tbody>
                      {guestFunnel.prompts.map((p) => (
                        <tr key={p.context}>
                          <td>{p.context}</td><td>{p.visitorsShown}</td><td>{p.linked}</td><td>{p.ratePct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            )
          )}
        </div>
      </div>

      {/* ── ACTIVATION FUNNEL (plan 0.3) ── */}
      <div className="analytics-section">
        <div className="analytics-chart-wrap">
          <h3 style={{ marginTop: 0 }}>Activation Funnel</h3>
          <p style={{ marginTop: 0, color: '#666', fontSize: 13 }}>
            Of the people who finish the quiz, how many save a wine at a real restaurant within
            two weeks — the number Phase 1 is meant to move. All recorded events, per user, in order.
          </p>
          {funnelError && <div className="admin-error-msg" style={{ marginBottom: 16 }}>{funnelError}</div>}
          {funnelLoading && <div className="analytics-loading">Loading activation funnel…</div>}
          {!funnelLoading && funnel && (
            <>
              <div className="analytics-stats-row" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: 24 }}>
                <div className="analytics-stat-card">
                  <div className="analytics-stat-value">{funnel.activationRatePct}%</div>
                  <div className="analytics-stat-label">Save within 14 days of quiz</div>
                  <div className="analytics-stat-benchmark">{funnel.savedWithin14Days} of {funnel.completers} quiz completers</div>
                </div>
                <div className="analytics-stat-card">
                  <div className="analytics-stat-value">{funnel.completers}</div>
                  <div className="analytics-stat-label">Quiz Completers</div>
                </div>
                <div className="analytics-stat-card">
                  <div className="analytics-stat-value">{funnel.savedWithin14Days}</div>
                  <div className="analytics-stat-label">Activated (saved ≤ 14 days)</div>
                </div>
              </div>
              {funnel.steps.every(s => s.users === 0) ? (
                <div className="analytics-empty">
                  No activation events recorded yet — quiz, restaurant-view and save events appear here as users move through the app.
                </div>
              ) : (
                <div className="funnel-steps">
                  {funnel.steps.map((step, i) => {
                    const top = funnel.steps[0].users || 1;
                    const pct = Math.round((step.users / top) * 100);
                    return (
                      <div key={step.step} className="funnel-step">
                        <div className="funnel-step-label">
                          <span className="funnel-step-name">{step.step}</span>
                          <span className="funnel-step-count">{step.users} users</span>
                        </div>
                        <div className="funnel-bar-track">
                          <div className="funnel-bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                        {i < funnel.steps.length - 1 && funnel.steps[i + 1].users > 0 && step.users > 0 && (
                          <div className="funnel-dropoff">
                            ↓ {Math.round((funnel.steps[i + 1].users / step.users) * 100)}% continued
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {funnel.users.length > 0 && (
                <table className="analytics-history-table" style={{ marginTop: 20 }}>
                  <thead>
                    <tr>
                      <th>User</th>
                      <th>Quiz completed</th>
                      <th>First wine saved</th>
                      <th>Days to save</th>
                      <th>Within 14 days</th>
                    </tr>
                  </thead>
                  <tbody>
                    {funnel.users.map(u => (
                      <tr key={u.userId}>
                        <td>{u.name || u.userId}</td>
                        <td>{u.quizCompleted ? new Date(u.quizCompleted).toLocaleDateString() : '—'}</td>
                        <td>{u.firstSave ? new Date(u.firstSave).toLocaleDateString() : '—'}</td>
                        <td>{u.daysToSave !== null ? u.daysToSave : '—'}</td>
                        <td>{u.quizCompleted ? (u.within14Days ? 'Yes' : 'No') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </div>
      </div>

      {/* ── ENGAGEMENT TAB ── */}
      <>
          {engError && <div className="admin-error-msg" style={{ marginBottom: 16 }}>{engError}</div>}
          {engLoading && <div className="analytics-loading">Loading engagement data…</div>}
          {!engLoading && engagement && (
            <>
              {/* Summary stats */}
              <div className="analytics-stats-row" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 24 }}>
                <div className="analytics-stat-card">
                  <div className="analytics-stat-value">{engagement.uniqueUsers}</div>
                  <div className="analytics-stat-label">Unique Users</div>
                </div>
                <div className="analytics-stat-card">
                  <div className="analytics-stat-value">{engagement.totalEvents}</div>
                  <div className="analytics-stat-label">Total Events</div>
                </div>
                <div className="analytics-stat-card">
                  <div className="analytics-stat-value">{engagement.avgEventsPerSession ?? '—'}</div>
                  <div className="analytics-stat-label">Avg Events / Session</div>
                  <div className="analytics-stat-benchmark">engagement depth</div>
                </div>
                <div className="analytics-stat-card">
                  <div className="analytics-stat-value">{engagement.returningUsersPct ?? '—'}%</div>
                  <div className="analytics-stat-label">Returning Users</div>
                  <div className="analytics-stat-benchmark">{engagement.returningUsers} of {engagement.uniqueUsers}</div>
                </div>
              </div>

              {/* What people did, guests included */}
              <div className="analytics-section">
                <div className="analytics-chart-wrap">
                  <h3 style={{ marginTop: 0 }}>Searches, Shares, Tables and Binny's</h3>
                  <p style={{ marginTop: 0, color: '#666', fontSize: 13 }}>
                    For the dates above, guests and signed-in people together. Searches, table joins by guests,
                    and restaurant and table shares are counted from December 28, 2026.
                  </p>
                  <div style={{ overflowX: 'auto' }}>
                    <table className="analytics-history-table">
                      <thead><tr><th>Action</th><th>People</th><th>Times</th></tr></thead>
                      <tbody>
                        {engagement.actions.map((a) => (
                          <tr key={a.action}><td>{a.action}</td><td>{a.people}</td><td>{a.times}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Search words */}
              <div className="analytics-section">
                <div className="analytics-chart-wrap">
                  <h3 style={{ marginTop: 0 }}>What People Search For</h3>
                  <p style={{ marginTop: 0, color: '#666', fontSize: 13 }}>
                    For the dates above. Searches are kept without a name or ID, so your own are included here.
                  </p>
                  {engagement.searches.top.length === 0 ? (
                    <div className="analytics-empty">No searches for these dates.</div>
                  ) : [
                    { title: 'Most searched', list: engagement.searches.top },
                    { title: 'Found nothing', list: engagement.searches.notFound },
                  ].map(({ title, list }) => list.length > 0 && (
                    <div key={title} style={{ overflowX: 'auto', marginBottom: 20 }}>
                      <table className="analytics-history-table">
                        <thead><tr><th>{title}</th><th>Times</th><th>Wines found</th></tr></thead>
                        <tbody>
                          {list.map((s) => (
                            <tr key={s.term}><td>{s.term}</td><td>{s.times}</td><td>{s.results}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              </div>

              {/* Funnel */}
              <div className="analytics-section">
                <div className="analytics-chart-wrap">
                  <h3 style={{ marginTop: 0 }}>Engagement Funnel</h3>
                  {engagement.funnel.every(s => s.count === 0) ? (
                    <div className="analytics-empty">
                      No engagement data yet — events are recorded as users interact with the app.
                    </div>
                  ) : (
                    <>
                      <div className="funnel-steps">
                        {engagement.funnel.map((step) => {
                          const most = Math.max(...engagement.funnel.map(s => s.users), 1);
                          const pct = Math.round((step.users / most) * 100);
                          return (
                            <div key={step.step} className="funnel-step">
                              <div className="funnel-step-label">
                                <span className="funnel-step-name">{step.step}</span>
                                <span className="funnel-step-count">{step.count} events · {step.users} users</span>
                              </div>
                              <div className="funnel-bar-track">
                                <div className="funnel-bar-fill" style={{ width: `${pct}%` }} />
                              </div>
                              {step.continuedPct !== null && (
                                <div className="funnel-dropoff">
                                  ↓ {step.continuedPct}% also did the next step
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Daily activity line chart */}
              {engagement.dailyActivity.length > 1 && (
                <div className="analytics-section">
                  <div className="analytics-chart-wrap">
                    <h3 style={{ marginTop: 0 }}>Daily Activity</h3>
                    <ResponsiveContainer width="100%" height={220}>
                      <LineChart data={engagement.dailyActivity}
                        margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line type="monotone" dataKey="restaurant_view" name="Restaurant Views"
                          stroke="#8b0000" strokeWidth={2} dot={false} />
                        <Line type="monotone" dataKey="pairing_result_viewed" name="Results Viewed"
                          stroke="#e07b00" strokeWidth={2} dot={false} />
                        <Line type="monotone" dataKey="filter_applied" name="Filters Applied"
                          stroke="#999" strokeWidth={1} dot={false} strokeDasharray="4 2" />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Peak activity hours */}
              {engagement.peakHours?.some(h => h.count > 0) && (
                <div className="analytics-section">
                  <div className="analytics-chart-wrap">
                    <h3 style={{ marginTop: 0 }}>Peak Activity Hours</h3>
                    <ResponsiveContainer width="100%" height={180}>
                      <BarChart data={engagement.peakHours}
                        margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="hour" tick={{ fontSize: 10 }} interval={2}
                          tickFormatter={h => h === 0 ? '12am' : h === 12 ? '12pm' : h < 12 ? `${h}am` : `${h - 12}pm`} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip labelFormatter={h => h === 0 ? '12am' : h === 12 ? '12pm' : h < 12 ? `${h}am` : `${h - 12}pm`}
                          formatter={(v) => [v, 'Events']} />
                        <Bar dataKey="count" fill="#8b0000" radius={[2, 2, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Filter dimension breakdown */}
              {engagement.filterDimensions?.totalFilterEvents > 0 && (
                <div className="analytics-section">
                  <div className="analytics-chart-wrap">
                    <h3 style={{ marginTop: 0 }}>What Users Are Filtering For</h3>
                    <p style={{ fontSize: 12, color: '#888', marginTop: 0, marginBottom: 16 }}>
                      Based on {engagement.filterDimensions.totalFilterEvents} filter events. Each dimension is independent.
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 24 }}>
                      {[
                        { title: 'Wine Type',    key: 'wineType' },
                        { title: 'By the Glass', key: 'btgOnly' },
                        { title: 'Sweetness',    key: 'sweetness' },
                        { title: 'Acidity',      key: 'acidity' },
                        { title: 'Tannins',      key: 'tannins' },
                        { title: 'Body',         key: 'bodyWeight' },
                        { title: 'Flavor Notes', key: 'flavorNotes', wide: true },
                      ].map(({ title, key, wide }) => {
                        const items = engagement.filterDimensions[key] || [];
                        const topCount = items[0]?.count || 1;
                        return (
                          <div key={title} style={wide ? { gridColumn: 'span 2' } : {}}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: '#8b0000', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>{title}</div>
                            <div style={wide ? { columns: 2, columnGap: 24 } : { display: 'flex', flexDirection: 'column', gap: 8 }}>
                              {items.map(({ label, count }) => (
                                <div key={label} style={wide ? { breakInside: 'avoid', marginBottom: 8 } : {}}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                                    <span style={{ color: '#333', fontWeight: 500 }}>{label}</span>
                                    <span style={{ color: '#888' }}>{count}</span>
                                  </div>
                                  <div style={{ height: 8, background: '#f0f0f0', borderRadius: 4, overflow: 'hidden' }}>
                                    <div style={{
                                      width: `${Math.round((count / topCount) * 100)}%`,
                                      height: '100%',
                                      background: 'linear-gradient(90deg, #8b0000, #c62828)',
                                      borderRadius: 4,
                                      minWidth: count > 0 ? 4 : 0,
                                    }} />
                                  </div>
                                </div>
                              ))}
                              {items.length === 0 && (
                                <div style={{ fontSize: 12, color: '#bbb' }}>No data yet</div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Top restaurants by views */}
              {engagement.topRestaurants.length > 0 && (
                <div className="analytics-section">
                  <div className="analytics-chart-wrap">
                    <h3 style={{ marginTop: 0 }}>Most Viewed Restaurants</h3>
                    <p style={{ fontSize: 12, color: '#888', marginTop: 0 }}>Guests and signed-in people together.</p>
                    <ResponsiveContainer width="100%" height={Math.max(220, (engagement.topRestaurants?.length || 0) * 45)}>
                      <BarChart data={engagement.topRestaurants} layout="vertical"
                        margin={{ top: 0, right: 20, left: 10, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                        <XAxis type="number" tick={{ fontSize: 12 }} />
                        <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 12 }} />
                        <Tooltip formatter={(v) => [`${v} views`, 'Views']} />
                        <Bar dataKey="views" fill="#8b0000" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Restaurant conversion table */}
              {engagement.restaurantConversionTable?.length > 0 && (
                <div className="analytics-section">
                  <div className="analytics-chart-wrap">
                    <h3 style={{ marginTop: 0 }}>Restaurant Conversion</h3>
                    <p style={{ fontSize: 12, color: '#888', marginTop: 0, marginBottom: 12 }}>
                      Save rate is the share of signed-in viewers who saved a wine there. Highlighted rows have many views but few saves.
                    </p>
                    <div style={{ overflowX: 'auto' }}>
                      <table className="analytics-history-table">
                        <thead>
                          <tr>
                            {[
                              { key: 'name', label: 'Restaurant' },
                              { key: 'views', label: 'Views' },
                              { key: 'results', label: 'Results Viewed' },
                              { key: 'saves', label: 'Saves' },
                              { key: 'conversionRate', label: 'Save Rate' },
                            ].map(col => (
                              <th key={col.key}
                                onClick={() => setConvSort(col.key)}
                                style={{ cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}>
                                {col.label} {convSort === col.key ? '▼' : ''}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {[...engagement.restaurantConversionTable]
                            .sort((a, b) => {
                              if (convSort === 'name') return a.name.localeCompare(b.name);
                              return b[convSort] - a[convSort];
                            })
                            .map(row => (
                              <tr key={row.restaurantId}
                                style={row.views > 20 && row.conversionRate < 5 ? { background: '#fff5f5' } : {}}>
                                <td>{row.name}</td>
                                <td>{row.views}</td>
                                <td>{row.results}</td>
                                <td>{row.saves}</td>
                                <td style={{ fontWeight: 600, color: row.conversionRate < 5 ? '#c62828' : '#2e7d32' }}>
                                  {row.conversionRate}%
                                </td>
                              </tr>
                            ))
                          }
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </>
    </div>
  );
}
