import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader, Tabs } from '../components/ui.jsx';
import { SearchBox } from '../components/RightSidebar.jsx';
import Feed from '../components/Feed.jsx';
import ProjectList, { projectStatus } from '../components/Projects.jsx';

const TABS = ['Projects', 'Live', 'In Progress', 'Posts'];
const TAB_STATUS = { Live: 'live', 'In Progress': 'in-progress' };

export default function Explore() {
  const [params] = useSearchParams();
  const q = params.get('q') || '';
  const [tab, setTab] = useState(q ? 'Posts' : 'Projects');

  useEffect(() => {
    if (q) setTab('Posts');
  }, [q]);

  const needle = q.toLowerCase();
  const matches = (p) =>
    !needle || [p.name, p.summary, ...(p.stack || [])].some((s) => s?.toLowerCase().includes(needle));

  return (
    <>
      <PageHeader title="Explore Projects">
        <div className="header-search">
          <SearchBox key={q} />
        </div>
        <Tabs tabs={TABS} active={tab} onChange={setTab} />
      </PageHeader>
      {tab === 'Posts' ? (
        <Feed
          filter={needle ? (p) => p.text.toLowerCase().includes(needle) || p.tags?.some((t) => t.includes(needle)) : null}
          emptyTitle={`No results for "${q}"`}
          emptyBody="Try searching for a technology, like React or MongoDB."
        />
      ) : (
        <ProjectList
          key={tab}
          filter={(p) => matches(p) && (tab === 'Projects' || projectStatus(p) === TAB_STATUS[tab])}
          emptyTitle="No projects found"
          emptyBody="Try another search or tab."
        />
      )}
    </>
  );
}
