import { useState } from 'react';
import { useApp, useProfile } from '../state.jsx';
import { Avatar, Logo, PageHeader, Tabs } from '../components/ui.jsx';
import Composer from '../components/Composer.jsx';
import Feed from '../components/Feed.jsx';
import { CommitList } from './GitHub.jsx';

const TABS = ['For you', 'Projects', 'Lessons', 'GitHub'];

export default function Home() {
  const profile = useProfile();
  const { setDrawerOpen } = useApp();
  const [tab, setTab] = useState(TABS[0]);
  const filter = tab === 'Projects' ? (p) => p.kind === 'project' : tab === 'Lessons' ? (p) => p.kind === 'lesson' : null;

  return (
    <>
      <PageHeader title="Home">
        {/* Mobile-only header row: avatar opens the drawer, logo centred */}
        <div className="mobile-top">
          <button className="mobile-avatar" onClick={() => setDrawerOpen(true)} aria-label="Open menu">
            <Avatar size={32} />
          </button>
          <Logo size={26} />
          <span className="mobile-top-spacer" />
        </div>
        <Tabs tabs={TABS} active={tab} onChange={setTab} />
      </PageHeader>
      <div className="desktop-composer">
        <Composer placeholder={`What are you building, ${profile.name.split(' ')[0]}?`} />
      </div>
      {tab === 'GitHub' ? (
        <CommitList />
      ) : (
        <Feed filter={filter} includeCommits={tab === 'For you'} />
      )}
    </>
  );
}
