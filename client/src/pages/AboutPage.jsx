import { useEffect, useState } from 'react';
import { Briefcase, ChevronRight, FolderGit2, Github, MessageSquareText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useApp, useProfile } from '../state.jsx';
import { Avatar, Logo, PageHeader } from '../components/ui.jsx';
import EditProfile from '../components/EditProfile.jsx';
import ProfileHero from '../components/ProfileHero.jsx';
import { About } from '../components/ProfileSections.jsx';
import { tabSlug } from './Profile.jsx';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Shortcuts into the rest of the portfolio, with live counts. */
function QuickLinks() {
  const profile = useProfile();
  const [counts, setCounts] = useState({});
  useEffect(() => {
    let alive = true;
    Promise.allSettled([api.posts(), api.projects()]).then(([posts, projects]) => {
      if (!alive) return;
      setCounts({
        posts: posts.status === 'fulfilled' ? posts.value.length : undefined,
        projects: projects.status === 'fulfilled' ? projects.value.length : undefined,
      });
    });
    return () => {
      alive = false;
    };
  }, []);

  const profileTab = (t) => `/${profile.handle}${t === 'Posts' ? '' : `?tab=${tabSlug(t)}`}`;
  const roles = profile.experience?.length || 0;
  const links = [
    { to: profileTab('Posts'), icon: MessageSquareText, title: 'Posts', sub: counts.posts === undefined ? 'Updates, lessons and commits' : plural(counts.posts, 'post') },
    { to: profileTab('Projects'), icon: FolderGit2, title: 'Projects', sub: counts.projects === undefined ? 'Things I have built' : plural(counts.projects, 'project') },
    { to: profileTab('Work Experience'), icon: Briefcase, title: 'Work Experience', sub: roles ? plural(roles, 'role') : 'Roles and internships' },
    { to: '/github', icon: Github, title: 'GitHub activity', sub: profile.githubUsername ? `@${profile.githubUsername}` : 'Commits and contributions' },
  ];

  return (
    <nav className="quick-links" aria-label="Explore the portfolio">
      {links.map(({ to, icon: Icon, title, sub }) => (
        <Link key={title} to={to} className="quick-link">
          <span className="quick-link-icon">
            <Icon size={20} />
          </span>
          <span className="quick-link-text">
            <strong>{title}</strong>
            <span>{sub}</span>
          </span>
          <ChevronRight size={18} className="quick-link-arrow" />
        </Link>
      ))}
    </nav>
  );
}

/** Homepage: who I am first, then where to go next. */
export default function AboutPage() {
  const { setDrawerOpen } = useApp();
  const [editing, setEditing] = useState(false);

  return (
    <>
      <PageHeader title="About">
        {/* Mobile-only header row: avatar opens the drawer, logo centred */}
        <div className="mobile-top">
          <button className="mobile-avatar" onClick={() => setDrawerOpen(true)} aria-label="Open menu">
            <Avatar size={32} />
          </button>
          <Logo size={26} />
          <span className="mobile-top-spacer" />
        </div>
      </PageHeader>

      <EditProfile open={editing} onClose={() => setEditing(false)} />

      <div className="about-home">
        <ProfileHero onEdit={() => setEditing(true)} />
        <QuickLinks />
        <About onEdit={() => setEditing(true)} />
      </div>
    </>
  );
}
