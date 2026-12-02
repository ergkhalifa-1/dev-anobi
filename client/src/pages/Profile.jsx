import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import EditProfile from '../components/EditProfile.jsx';
import ProfileHero from '../components/ProfileHero.jsx';
import { api } from '../api.js';
import { useProfile } from '../state.jsx';
import { PageHeader, Spinner, Tabs, Verified, compact } from '../components/ui.jsx';
import Feed from '../components/Feed.jsx';
import { About, WorkExperience } from '../components/ProfileSections.jsx';
import { ProjectRow } from './Explore.jsx';

const TABS = ['Posts', 'Projects', 'Work Experience', 'About'];
export const tabSlug = (t) => t.toLowerCase().replace(/\s+/g, '-');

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
  // Tab lives in the URL (?tab=about) so it can be linked to directly.
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => tabSlug(t) === params.get('tab')) || TABS[0];
  const setTab = (t) => setParams(t === TABS[0] ? {} : { tab: tabSlug(t) }, { replace: true });
  const [postCount, setPostCount] = useState(null);
  const [editing, setEditing] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    api.posts().then((p) => setPostCount(p.length));
  }, []);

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

      <ProfileHero onEdit={() => setEditing(true)} />

      <Tabs tabs={TABS} active={tab} onChange={setTab} />

      {tab === 'Posts' && <Feed includeCommits />}
      {tab === 'Projects' && <Projects />}
      {tab === 'Work Experience' && <WorkExperience />}
      {tab === 'About' && <About onEdit={() => setEditing(true)} />}
    </>
  );
}
