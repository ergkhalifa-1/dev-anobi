import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Search, GitCommitHorizontal, Globe, Mail, Github } from 'lucide-react';
import { CONTACT_TYPES, ContactIcon, contactHref, contactText } from './Contacts.jsx';
import { useApp, useProfile } from '../state.jsx';
import { api, isOffline } from '../api.js';
import { Avatar, Verified, relTime } from './ui.jsx';
import { StatusBadge } from './Projects.jsx';

export function SearchBox({ autoFocus = false }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  return (
    <form
      className="search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        navigate(`/explore?q=${encodeURIComponent(q)}`);
      }}
    >
      <Search size={18} className="search-icon" />
      <input
        value={q}
        autoFocus={autoFocus}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search projects and posts"
        aria-label="Search"
      />
    </form>
  );
}

function Widget({ title, children, footer }) {
  return (
    <section className="widget">
      {title && <h2 className="widget-title">{title}</h2>}
      {children}
      {footer}
    </section>
  );
}

const FALLBACK_ACTIVITY = [
  { id: 'a1', repo: 'devx', label: 'Pushed 4 commits', createdAt: new Date(Date.now() - 30 * 3600e3).toISOString() },
  { id: 'a2', repo: 'chainledger', label: 'Created tag v1.0.0', createdAt: new Date(Date.now() - 72 * 3600e3).toISOString() },
  { id: 'a3', repo: 'shopeasy', label: 'Merged a pull request', createdAt: new Date(Date.now() - 120 * 3600e3).toISOString() },
];

export default function RightSidebar() {
  const profile = useProfile();
  const location = useLocation();
  const onProfile = location.pathname === `/${profile.handle}`;
  const onExplore = location.pathname === '/explore';
  const onHome = location.pathname === '/';
  const [projects, setProjects] = useState([]);
  const [activity, setActivity] = useState(null);
  const { feedVersion } = useApp();

  useEffect(() => {
    api.projects().then(setProjects);
    // Real activity comes from the backend (webhooks + sync); sample data only in offline demo mode.
    api
      .githubCommits({ limit: 3 })
      .then((r) =>
        setActivity(
          r.items.map((c) => ({
            id: c.id,
            repo: c.repositoryName.split('/').pop(),
            label: c.commitMessage.split('\n')[0],
            createdAt: c.committedAt,
            url: c.commitUrl,
          }))
        )
      )
      .catch(() => setActivity(isOffline() ? FALLBACK_ACTIVITY : []));
  }, [feedVersion]); // refetch after a project is saved or the API comes back

  return (
    <aside className="right-col">
      {!onExplore && (
        <div className="search-sticky">
          <SearchBox />
        </div>
      )}

      {!onProfile && (
        <Widget title="About the developer">
          <Link to={`/${profile.handle}`} className="widget-row who">
            <Avatar size={40} />
            <span className="who-text">
              <span className="post-name">
                {profile.name}
                {profile.verified && <Verified />}
              </span>
              <span className="post-handle">@{profile.handle}</span>
            </span>
            <span className="btn btn-primary btn-sm">View</span>
          </Link>
          <p className="widget-body-text">{profile.bio}</p>
        </Widget>
      )}

      <Widget title="Development status">
        <div className="widget-row status-row">
          <span className="status-dot" />
          <span>
            <span className="row-title">{profile.status.label}</span>
            <span className="row-sub">{profile.status.detail}</span>
          </span>
        </div>
      </Widget>

      <Widget
        title="Featured projects"
        footer={
          <Link to="/explore" className="widget-more">
            Show more
          </Link>
        }
      >
        {projects
          .filter((p) => p.featured)
          .slice(0, 3)
          .map((p) => (
            <Link to="/explore" key={p._id} className="widget-row trend">
              <span className="row-meta">{p.stack?.slice(0, 2).join(' · ')}</span>
              <span className="row-title widget-project-title">
                {p.name} <StatusBadge project={p} />
              </span>
              <span className="row-sub">{p.summary}</span>
            </Link>
          ))}
      </Widget>

      <Widget title="Technology stack">
        <div className="stack-list">
          {profile.stack.map((s) => (
            <span key={s.name} className="stack-item" title={s.area}>
              {s.name}
            </span>
          ))}
        </div>
      </Widget>

      {/* No commits on the homepage: it shows only posts and projects. */}
      {!onHome && (
        <Widget
          title="GitHub activity"
          footer={
            <Link to="/github" className="widget-more">
              Show more
            </Link>
          }
        >
          {activity && !activity.length && <p className="widget-body-text">No commits synced yet.</p>}
          {(activity || []).map((a) => {
            const Row = a.url ? 'a' : 'div';
            return (
              <Row key={a.id} className="widget-row activity" {...(a.url ? { href: a.url, target: '_blank', rel: 'noreferrer' } : {})}>
                <GitCommitHorizontal size={18} className="muted" />
                <span className="activity-text">
                  <span className="row-title">{a.repo}</span>
                  <span className="row-sub">
                    {a.label} · {relTime(a.createdAt)}
                  </span>
                </span>
              </Row>
            );
          })}
        </Widget>
      )}

      <Widget title="Contact">
        <Link to="/messages" className="widget-row activity">
          <Mail size={18} className="muted" />
          <span className="row-title">Send a message</span>
        </Link>
        {profile.website && (
          <a href={profile.websiteUrl} target="_blank" rel="noreferrer" className="widget-row activity">
            <Globe size={18} className="muted" />
            <span className="row-title">{profile.website}</span>
          </a>
        )}
        {(profile.contacts || []).length > 0 && (
          <div className="contact-icons">
            {profile.contacts.map((c, i) => {
              const href = contactHref(c);
              const label = `${CONTACT_TYPES[c.type]?.label || 'Link'}: ${contactText(c)}`;
              const external = href && /^https?:/.test(href);
              return href ? (
                <a key={i} href={href} className="icon-btn outlined" aria-label={label} title={label} {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}>
                  <ContactIcon type={c.type} />
                </a>
              ) : (
                <span key={i} className="icon-btn outlined" title={label} aria-label={label}>
                  <ContactIcon type={c.type} />
                </span>
              );
            })}
          </div>
        )}
      </Widget>

      <footer className="right-footer">
        <span>© {new Date().getFullYear()} {profile.name}</span>
        <span>Built with React, Express & MongoDB</span>
      </footer>
    </aside>
  );
}
