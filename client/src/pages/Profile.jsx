import { useEffect, useState } from 'react';
import { CalendarDays, Link as LinkIcon, MapPin, Mail } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import EditProfile from '../components/EditProfile.jsx';
import { api } from '../api.js';
import { useApp, useProfile } from '../state.jsx';
import { Avatar, Empty, PageHeader, Spinner, Tabs, Verified, compact } from '../components/ui.jsx';
import Feed from '../components/Feed.jsx';
import { About, WorkExperience } from '../components/ProfileSections.jsx';
import { ProjectRow } from './Explore.jsx';

const TABS = ['Posts', 'Projects', 'Work Experience', 'About'];

function Projects() {
  const [projects, setProjects] = useState(null);
  useEffect(() => {
    api.projects().then(setProjects);
  }, []);
  if (!projects) return <Spinner />;
  return projects.map((p) => <ProjectRow key={p._id} project={p} />);
}

export default function Profile() {
  const profile = useProfile();
  const { isAdmin } = useApp();
  // Tab lives in the URL (?tab=about) so it can be linked to directly.
  const [params, setParams] = useSearchParams();
  const slug = (t) => t.toLowerCase().replace(/\s+/g, '-');
  const tab = TABS.find((t) => slug(t) === params.get('tab')) || TABS[0];
  const setTab = (t) => setParams(t === TABS[0] ? {} : { tab: slug(t) }, { replace: true });
  const [postCount, setPostCount] = useState(null);
  const [editing, setEditing] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    api.posts().then((p) => setPostCount(p.length));
  }, []);

  const joined = new Date(profile.joined).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <>
      <PageHeader
        back
        title={
          <span className="inline-name">
            {profile.name}
            {profile.verified && <Verified />}
          </span>
        }
        subtitle={postCount === null ? '' : `${compact(postCount)} posts`}
      />

      <EditProfile
        open={editing}
        onClose={() => setEditing(false)}
        onSaved={(p) => p.handle !== profile.handle && navigate(`/${p.handle}`, { replace: true })}
      />

      <div className="profile-banner">{profile.banner && <img src={profile.banner} alt="" />}</div>

      <div className="profile-info">
        <div className="profile-top">
          <div className="profile-avatar-wrap">
            <Avatar size={134} className="profile-avatar" />
          </div>
          <div className="profile-actions">
            <a className="icon-btn outlined" href={`mailto:${profile.email}`} aria-label="Email">
              <Mail size={18} />
            </a>
            {isAdmin ? (
              <button className="btn btn-outline" onClick={() => setEditing(true)}>
                Edit profile
              </button>
            ) : (
              <Link to="/messages" className="btn btn-primary">
                Hire me
              </Link>
            )}
          </div>
        </div>

        <div className="profile-names">
          <h2 className="profile-name">
            {profile.name}
            {profile.verified && <Verified />}
          </h2>
          <div className="post-handle">@{profile.handle}</div>
        </div>

        <p className="profile-bio">{profile.bio}</p>

        <div className="profile-meta">
          {profile.location && (
            <span>
              <MapPin size={18} /> {profile.location}
            </span>
          )}
          {profile.website && (
            <span>
              <LinkIcon size={18} />
              <a className="link" href={profile.websiteUrl} target="_blank" rel="noreferrer">
                {profile.website}
              </a>
            </span>
          )}
          <span>
            <CalendarDays size={18} /> Joined {joined}
          </span>
        </div>

        <div className="profile-stats">
          {profile.stats.map((s) => (
            <span key={s.label}>
              <strong>{s.value}</strong> {s.label}
            </span>
          ))}
        </div>
      </div>

      <Tabs tabs={TABS} active={tab} onChange={setTab} />

      {tab === 'Posts' && <Feed includeCommits />}
      {tab === 'Projects' && <Projects />}
      {tab === 'Work Experience' && <WorkExperience />}
      {tab === 'About' && <About onEdit={() => setEditing(true)} />}
    </>
  );
}
