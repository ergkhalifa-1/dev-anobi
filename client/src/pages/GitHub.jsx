import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, GitFork, RefreshCw, Star } from 'lucide-react';
import { api } from '../api.js';
import { useApp } from '../state.jsx';
import { Empty, PageHeader, Spinner, Tabs, compact, formatInTz, relTime } from '../components/ui.jsx';
import CommitPost from '../components/CommitPost.jsx';

// Common language colours (GitHub's linguist palette); others get a stable hashed hue.
const LANG_COLORS = {
  JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', Java: '#b07219', Solidity: '#AA6746',
  HTML: '#e34c26', CSS: '#563d7c', SCSS: '#c6538c', Go: '#00ADD8', Rust: '#dea584', C: '#555555',
  'C++': '#f34b7d', 'C#': '#178600', PHP: '#4F5D95', Ruby: '#701516', Shell: '#89e051', Kotlin: '#A97BFF',
  Swift: '#F05138', Dart: '#00B4AB', Vue: '#41b883', 'Jupyter Notebook': '#DA5B0B', Dockerfile: '#384d54',
};
export function langColor(name = '') {
  if (LANG_COLORS[name]) return LANG_COLORS[name];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 55% 55%)`;
}

/** Paginated commit history with a repository filter. */
export function CommitList({ repos }) {
  const [repo, setRepo] = useState('');
  const [state, setState] = useState({ items: [], page: 0, hasMore: true, loading: true, error: '' });

  const load = useCallback(
    async (page, replace) => {
      setState((s) => ({ ...s, loading: true, error: '' }));
      try {
        const r = await api.githubCommits({ page, limit: 20, repo });
        setState((s) => ({ items: replace ? r.items : [...s.items, ...r.items], page, hasMore: r.hasMore, loading: false, error: '' }));
      } catch (err) {
        setState((s) => ({ ...s, loading: false, error: err.status ? err.message : 'Couldn’t reach the API.' }));
      }
    },
    [repo]
  );

  useEffect(() => {
    load(1, true);
  }, [load]);

  return (
    <>
      {repos?.length > 1 && (
        <div className="list-toolbar">
          <select className="select" value={repo} onChange={(e) => setRepo(e.target.value)} aria-label="Filter by repository">
            <option value="">All repositories</option>
            {repos.map((r) => (
              <option key={r.fullName} value={r.fullName}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {state.items.map((c) => (
        <CommitPost key={c.id} commit={c} />
      ))}
      {state.loading && <Spinner />}
      {state.error && <Empty title="Couldn’t load commits" body={state.error} />}
      {!state.loading && !state.error && !state.items.length && (
        <Empty title="No commits yet" body="Pushes to connected repositories will appear here automatically." />
      )}
      {!state.loading && state.hasMore && state.items.length > 0 && (
        <button className="show-more" onClick={() => load(state.page + 1)}>
          Show more
        </button>
      )}
    </>
  );
}

/** 53-week contribution grid (Sunday-first columns), scrolled to the latest week. */
function Calendar({ days, timezone }) {
  const scroller = useRef(null);
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [days]);

  const { cells, months, max } = useMemo(() => {
    const first = new Date(`${days[0].date}T00:00:00Z`);
    const pad = first.getUTCDay(); // empty cells before the first day
    const cells = [...Array(pad).fill(null), ...days];
    const months = [];
    let lastMonth = -1;
    cells.forEach((d, i) => {
      if (!d) return;
      const m = new Date(`${d.date}T00:00:00Z`).getUTCMonth();
      const col = Math.floor(i / 7);
      if (m !== lastMonth && (months.length === 0 || col - months.at(-1).col >= 3)) {
        months.push({ col, label: new Date(`${d.date}T00:00:00Z`).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }) });
      }
      lastMonth = m;
    });
    return { cells, months, max: Math.max(1, ...days.map((d) => d.count)) };
  }, [days]);

  const level = (n) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)));
  const weeks = Math.ceil(cells.length / 7);

  return (
    <>
    <div className="calendar-scroll" ref={scroller}>
      <div className="calendar" style={{ '--weeks': weeks }}>
        <div className="calendar-months">
          {months.map((m) => (
            <span key={`${m.col}-${m.label}`} style={{ gridColumn: m.col + 1 }}>
              {m.label}
            </span>
          ))}
        </div>
        <div className="calendar-grid">
          {cells.map((d, i) =>
            d ? (
              <span
                key={d.date}
                className={`cal-cell l${level(d.count)}`}
                title={`${d.count} contribution${d.count === 1 ? '' : 's'} on ${formatInTz(`${d.date}T12:00:00Z`, 'UTC', { dateStyle: 'medium' })}`}
              />
            ) : (
              <span key={`pad-${i}`} className="cal-cell empty" />
            )
          )}
        </div>
      </div>
    </div>
      {/* Outside the scroller so it stays visible when scrolled to the latest week */}
      <div className="calendar-legend">
        <span>Less</span>
        {[0, 1, 2, 3, 4].map((l) => (
          <span key={l} className={`cal-cell l${l}`} />
        ))}
        <span>More</span>
        <span className="calendar-tz">Times in {timezone}</span>
      </div>
    </>
  );
}

function Stat({ value, label }) {
  return (
    <div className="gh-stat">
      <div className="gh-stat-value">{typeof value === 'number' ? compact(value) : value}</div>
      <div className="gh-stat-label">{label}</div>
    </div>
  );
}

function Section({ title, children, action }) {
  return (
    <section className="gh-section">
      <div className="gh-section-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function contributionTotals(days, timezone) {
  const today = days.at(-1)?.date;
  const month = today?.slice(0, 7);
  const last7 = days.slice(-7).reduce((s, d) => s + d.count, 0);
  const thisMonth = days.filter((d) => d.date.startsWith(month)).reduce((s, d) => s + d.count, 0);
  const active = days.filter((d) => d.count > 0).length;
  const total = days.reduce((s, d) => s + d.count, 0);
  return {
    today: days.at(-1)?.count || 0,
    week: last7,
    month: thisMonth,
    dailyAvg: active ? Math.round((total / days.length) * 10) / 10 : 0,
    activeDays: active,
    monthLabel: today ? formatInTz(`${today}T12:00:00Z`, timezone, { month: 'long' }) : '',
  };
}

const TABS = ['Overview', 'Commits', 'Repositories'];

export default function GitHubPage() {
  const { isAdmin } = useApp();
  const [tab, setTab] = useState(TABS[0]);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setSummary(await api.githubSummary());
      setError('');
    } catch (err) {
      setError(err.status ? err.message : 'The API isn’t running, so live GitHub data is unavailable.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // While a sync runs, poll until it finishes.
  const syncing = summary?.sync?.syncing || refreshing;
  useEffect(() => {
    if (!syncing) return undefined;
    const t = setInterval(async () => {
      const s = await api.githubSummary().catch(() => null);
      if (s) setSummary(s);
      if (s && !s.sync.syncing) setRefreshing(false);
    }, 3000);
    return () => clearInterval(t);
  }, [syncing]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await api.githubSync();
    } catch (err) {
      setError(err.message);
      setRefreshing(false);
    }
  };

  const tz = summary?.timezone || 'UTC';
  const totals = useMemo(() => (summary?.contributions?.days?.length ? contributionTotals(summary.contributions.days, tz) : null), [summary, tz]);

  const header = (
    <PageHeader
      title="GitHub"
      subtitle={
        summary?.connected
          ? `@${summary.username} · ${syncing ? 'syncing…' : summary.sync.lastSyncAt ? `synced ${relTime(summary.sync.lastSyncAt)} ago` : 'not synced yet'}`
          : undefined
      }
    >
      {isAdmin && summary?.connected && (
        <button className={`icon-btn header-action ${syncing ? 'spinning' : ''}`} onClick={refresh} disabled={syncing} aria-label="Refresh from GitHub" title="Refresh from GitHub">
          <RefreshCw size={20} />
        </button>
      )}
      {summary?.connected && <Tabs tabs={TABS} active={tab} onChange={setTab} />}
    </PageHeader>
  );

  if (error && !summary) {
    return (
      <>
        {header}
        <Empty title="GitHub activity is unavailable" body={error} />
        <div className="center-row">
          <button className="btn btn-outline" onClick={load}>
            Try again
          </button>
        </div>
      </>
    );
  }
  if (!summary) return (
    <>
      {header}
      <Spinner />
    </>
  );
  if (!summary.connected) {
    return (
      <>
        {header}
        <Empty title="GitHub isn’t connected yet" body="Once a GitHub username is set, repositories and commits sync here automatically." />
        {isAdmin && (
          <div className="center-row">
            <Link className="btn btn-primary" to="/admin?tab=github">
              Connect GitHub
            </Link>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      {header}
      {summary.sync.lastSyncError && (
        <div className="notice notice-error">
          Last sync failed: {summary.sync.lastSyncError}
        </div>
      )}

      {tab === 'Overview' && (
        <>
          <Section
            title={`${summary.contributions.total.toLocaleString()} contributions in the last year`}
            action={
              <a className="link small-link" href={summary.profileUrl} target="_blank" rel="noreferrer">
                github.com/{summary.username} <ExternalLink size={13} />
              </a>
            }
          >
            <Calendar days={summary.contributions.days} timezone={tz} />
            {summary.contributions.source === 'commits' && (
              <p className="muted fine-print">Built from synced commits. Add a GitHub token on the server for the full contribution calendar.</p>
            )}
          </Section>

          {totals && (
            <div className="gh-stats">
              <Stat value={totals.today} label="Today" />
              <Stat value={totals.week} label="Last 7 days" />
              <Stat value={totals.month} label={totals.monthLabel} />
              <Stat value={totals.dailyAvg} label="Daily average" />
            </div>
          )}

          <Section title="Repositories">
            <div className="gh-stats inset">
              <Stat value={summary.repoStats.count} label="Repositories" />
              <Stat value={summary.repoStats.stars} label="Stars" />
              <Stat value={summary.repoStats.forks} label="Forks" />
              <Stat value={summary.repoStats.commitsStored} label="Commits tracked" />
            </div>
          </Section>

          {summary.languages.length > 0 && (
            <Section title="Languages">
              <div className="lang-bar" role="img" aria-label="Language breakdown">
                {summary.languages.map((l) => (
                  <span key={l.name} style={{ width: `${l.percent}%`, background: langColor(l.name) }} />
                ))}
              </div>
              <ul className="lang-list">
                {summary.languages.map((l) => (
                  <li key={l.name}>
                    <span className="lang-dot" style={{ background: langColor(l.name) }} />
                    <strong>{l.name}</strong> <span className="muted">{l.percent}%</span>
                  </li>
                ))}
              </ul>
              <p className="muted fine-print">
                {summary.languages[0].basis === 'bytes' ? 'By code size across repositories.' : 'By primary language of each repository.'}
              </p>
            </Section>
          )}

          {summary.mostActive.length > 0 && (
            <Section title="Most active repositories" action={<span className="muted small-link">Last 90 days</span>}>
              {summary.mostActive.map((r) => {
                const top = summary.mostActive[0].commits;
                return (
                  <div key={r.repositoryName} className="active-repo">
                    <div className="active-repo-top">
                      <a className="row-title" href={`https://github.com/${r.repositoryName}`} target="_blank" rel="noreferrer">
                        {r.repositoryName}
                      </a>
                      <span className="muted">{r.commits} commits</span>
                    </div>
                    <div className="meter">
                      <span style={{ width: `${(r.commits / top) * 100}%` }} />
                    </div>
                  </div>
                );
              })}
            </Section>
          )}

          <Section
            title="Recent commits"
            action={
              summary.recentCommits.length > 0 && (
                <button className="link small-link" onClick={() => setTab('Commits')}>
                  Show all
                </button>
              )
            }
          >
            {!summary.recentCommits.length && (
              <p className="muted gh-pad">No commits synced yet. {syncing ? 'Syncing now…' : ''}</p>
            )}
          </Section>
          {summary.recentCommits.map((c) => (
            <CommitPost key={c.id} commit={c} compact />
          ))}
        </>
      )}

      {tab === 'Commits' && <CommitList repos={summary.repos} />}

      {tab === 'Repositories' &&
        (summary.repos.length ? (
          summary.repos.map((r) => (
            <article key={r.fullName} className="project-row">
              <div className="row-meta">
                {r.private ? 'Private' : 'Public'}
                {r.fork ? ' · Fork' : ''}
                {r.archived ? ' · Archived' : ''}
                {r.pushedAt ? ` · Updated ${formatInTz(r.pushedAt, tz, { dateStyle: 'medium' })}` : ''}
              </div>
              <a className="project-row-title repo-title" href={r.url} target="_blank" rel="noreferrer">
                {r.name}
              </a>
              {r.description && <p className="project-row-summary">{r.description}</p>}
              <div className="repo-facts">
                {r.language && (
                  <span>
                    <span className="lang-dot" style={{ background: langColor(r.language) }} />
                    {r.language}
                  </span>
                )}
                <span>
                  <Star size={15} /> {compact(r.stars)}
                </span>
                <span>
                  <GitFork size={15} /> {compact(r.forks)}
                </span>
              </div>
            </article>
          ))
        ) : (
          <Empty title="No repositories yet" body="Public repositories appear here after the first sync." />
        ))}
    </>
  );
}
