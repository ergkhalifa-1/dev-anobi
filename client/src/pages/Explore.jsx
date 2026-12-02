import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ExternalLink, Github } from 'lucide-react';
import { api } from '../api.js';
import { PageHeader, Spinner, Tabs, Empty } from '../components/ui.jsx';
import { SearchBox } from '../components/RightSidebar.jsx';
import Feed from '../components/Feed.jsx';

/** A project as a compact list row, like a trend entry. */
export function ProjectRow({ project }) {
  return (
    <article className="project-row">
      <div className="row-meta">
        {project.stack?.join(' · ')} · <span className={`status-text status-${project.status}`}>{project.status}</span>
      </div>
      <div className="project-row-title">{project.name}</div>
      <p className="project-row-summary">{project.summary}</p>
      <div className="project-row-links">
        {project.repoUrl && (
          <a className="link" href={project.repoUrl} target="_blank" rel="noreferrer">
            <Github size={16} /> Repository
          </a>
        )}
        {project.liveUrl && (
          <a className="link" href={project.liveUrl} target="_blank" rel="noreferrer">
            <ExternalLink size={16} /> Live demo
          </a>
        )}
      </div>
    </article>
  );
}

const TABS = ['Projects', 'Building', 'Shipped', 'Posts'];

export default function Explore() {
  const [params] = useSearchParams();
  const q = params.get('q') || '';
  const [tab, setTab] = useState(q ? 'Posts' : 'Projects');
  const [projects, setProjects] = useState(null);

  useEffect(() => {
    api.projects().then(setProjects);
  }, []);
  useEffect(() => {
    if (q) setTab('Posts');
  }, [q]);

  const needle = q.toLowerCase();
  const matches = (p) =>
    !needle || [p.name, p.summary, ...(p.stack || [])].some((s) => s?.toLowerCase().includes(needle));
  const shown = (projects || []).filter(
    (p) => matches(p) && (tab === 'Projects' || p.status === tab.toLowerCase())
  );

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
      ) : !projects ? (
        <Spinner />
      ) : shown.length ? (
        shown.map((p) => <ProjectRow key={p._id} project={p} />)
      ) : (
        <Empty title="No projects found" body="Try another search or tab." />
      )}
    </>
  );
}
