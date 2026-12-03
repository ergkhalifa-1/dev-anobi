import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp, useProfile } from '../state.jsx';
import { Avatar, MenuButton, PageHeader, Tabs } from '../components/ui.jsx';
import Composer from '../components/Composer.jsx';
import EditProfile from '../components/EditProfile.jsx';
import Feed from '../components/Feed.jsx';
import ProjectList from '../components/Projects.jsx';
import { About, WorkExperience } from '../components/ProfileSections.jsx';

const TABS = ['Posts', 'Projects', 'Work Experience', 'About'];

export default function Home() {
  const profile = useProfile();
  const { isAdmin } = useApp();
  const [tab, setTab] = useState(TABS[0]);
  const [editing, setEditing] = useState(false);

  return (
    <>
      <PageHeader title="Home">
        {/* Mobile-only header row: avatar opens the profile, logo centred */}
        <div className="mobile-top">
          <Link to={`/${profile.handle}`} className="mobile-avatar" aria-label="Profile">
            <Avatar size={32} />
          </Link>
          <MenuButton />
        </div>
        <Tabs tabs={TABS} active={tab} onChange={setTab} />
      </PageHeader>

      {tab === 'Posts' && (
        <>
          {isAdmin && (
            <div className="desktop-composer">
              <Composer placeholder={`What are you building, ${profile.name.split(' ')[0]}?`} />
            </div>
          )}
          {/* Only what you post (updates, projects, lessons); GitHub commits live on the GitHub page. */}
          <Feed filter={(p) => p.kind !== 'repo'} emptyTitle="No posts yet" emptyBody="Posts and project updates will appear here." />
        </>
      )}
      {tab === 'Projects' && <ProjectList />}
      {tab === 'Work Experience' && <WorkExperience />}
      {tab === 'About' && <About onEdit={() => setEditing(true)} />}

      <EditProfile open={editing} onClose={() => setEditing(false)} />
    </>
  );
}
