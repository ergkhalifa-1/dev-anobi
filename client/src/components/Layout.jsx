import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bookmark,
  Feather,
  Home,
  LogOut,
  Mail,
  Moon,
  MoreHorizontal,
  Search,
  Sun,
  User,
  FolderGit2,
  CircleEllipsis,
  Github,
  LayoutDashboard,
} from 'lucide-react';
import { useApp, useProfile } from '../state.jsx';
import { Avatar, Modal, Verified } from './ui.jsx';
import Composer from './Composer.jsx';
import { InstallBanner, InstallMenuItem } from './InstallApp.jsx';
import RightSidebar from './RightSidebar.jsx';

/**
 * Navigation by role. Visitors get the public pages only; the signed-in admin
 * also gets the management pages. (Hiding links is only the UI side: every
 * admin action is also refused by the API without an admin token.)
 */
export const navItems = (handle, isAdmin) =>
  isAdmin
    ? [
        { to: '/', label: 'Home', icon: Home, end: true },
        { to: '/admin', label: 'Dashboard', icon: LayoutDashboard },
        { to: '/explore', label: 'Explore Projects', icon: FolderGit2 },
        { to: '/github', label: 'GitHub', icon: Github },
        { to: '/notifications', label: 'Notifications', icon: Bell },
        { to: '/messages', label: 'Messages', icon: Mail },
        { to: '/bookmarks', label: 'Bookmarks', icon: Bookmark },
        { to: `/${handle}`, label: 'Profile', icon: User },
      ]
    : [
        { to: '/', label: 'Home', icon: Home, end: true },
        { to: '/explore', label: 'Explore Projects', icon: FolderGit2 },
        { to: '/github', label: 'GitHub', icon: Github },
        { to: `/${handle}`, label: 'Profile', icon: User },
      ];

function MoreMenu({ onClose }) {
  const { theme, toggleTheme, isAdmin, logout } = useApp();
  const ref = useRef(null);
  useEffect(() => {
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && onClose();
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [onClose]);
  return (
    <div className="menu more-menu" ref={ref}>
      <button onClick={toggleTheme}>
        {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
        {theme === 'dark' ? 'Light mode' : 'Dark mode'}
      </button>
      <InstallMenuItem onDone={onClose} />
      {/* No sign-in link for visitors: the admin signs in at /login directly. */}
      {isAdmin && (
        <button
          onClick={() => {
            logout();
            onClose();
          }}
        >
          <LogOut size={20} /> Log out admin
        </button>
      )}
    </div>
  );
}

function LeftNav() {
  const profile = useProfile();
  const { setComposeOpen, isAdmin } = useApp();
  const NAV = navItems(profile.handle, isAdmin);
  const [moreOpen, setMoreOpen] = useState(false);
  return (
    <header className="left-col">
      <div className="left-inner">
        <nav className="nav-list">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className="nav-item">
              {({ isActive }) => (
                <span className="nav-pill">
                  <Icon size={26} strokeWidth={isActive ? 2.6 : 1.8} />
                  <span className="nav-label">{label}</span>
                </span>
              )}
            </NavLink>
          ))}
          <div className="nav-more-wrap">
            <button className="nav-item" onClick={() => setMoreOpen((o) => !o)} aria-expanded={moreOpen}>
              <span className="nav-pill">
                <CircleEllipsis size={26} strokeWidth={1.8} />
                <span className="nav-label">More</span>
              </span>
            </button>
            {moreOpen && <MoreMenu onClose={() => setMoreOpen(false)} />}
          </div>
        </nav>
        {isAdmin && (
          <button className="btn btn-primary btn-post" onClick={() => setComposeOpen(true)}>
            <span className="btn-post-label">Post</span>
            <Feather className="btn-post-icon" size={24} />
          </button>
        )}

        <Link to={`/${profile.handle}`} className="account-switcher">
          <Avatar size={40} />
          <span className="account-text">
            <span className="account-name">
              {profile.name}
              {profile.verified && <Verified />}
            </span>
            <span className="account-handle">{isAdmin ? 'Signed in as admin' : `@${profile.handle}`}</span>
          </span>
          <MoreHorizontal className="account-more" size={18.75} />
        </Link>
      </div>
    </header>
  );
}

function MobileDrawer() {
  const profile = useProfile();
  const { drawerOpen, setDrawerOpen, theme, toggleTheme, isAdmin, logout } = useApp();
  const NAV = navItems(profile.handle, isAdmin);
  const location = useLocation();
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, setDrawerOpen]);
  if (!drawerOpen) return null;
  return (
    <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <Avatar size={40} />
          <div className="account-name">
            {profile.name}
            {profile.verified && <Verified />}
          </div>
          <div className="account-handle">@{profile.handle}</div>
          <div className="drawer-stats">
            {profile.stats.slice(0, 2).map((s) => (
              <span key={s.label}>
                <strong>{s.value}</strong> {s.label}
              </span>
            ))}
          </div>
        </div>
        <nav className="drawer-nav">
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to}>
              <Icon size={24} /> {label}
            </Link>
          ))}
          <button onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={24} /> : <Moon size={24} />}
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </button>
          <InstallMenuItem iconSize={24} onDone={() => setDrawerOpen(false)} />
          {isAdmin && (
            <button
              onClick={() => {
                logout();
                setDrawerOpen(false);
              }}
            >
              <LogOut size={24} /> Log out admin
            </button>
          )}
        </nav>
      </aside>
    </div>
  );
}

function BottomNav() {
  const { isAdmin } = useApp();
  const handle = useProfile().handle;
  const NAV = navItems(handle, isAdmin);
  const byPath = (to) => NAV.find((n) => n.to === to);
  const explore = { to: '/explore', label: 'Explore', icon: Search };
  const items = isAdmin
    ? [byPath('/'), explore, byPath('/github'), byPath('/messages'), byPath('/admin')]
    : [byPath('/'), explore, byPath('/github'), byPath(`/${handle}`)];
  return (
    <nav className="bottom-nav">
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} aria-label={label}>
          {({ isActive }) => <Icon size={26} strokeWidth={isActive ? 2.6 : 1.8} />}
        </NavLink>
      ))}
    </nav>
  );
}

export default function Layout({ children }) {
  const { composeOpen, setComposeOpen, offline, isAdmin } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  // Braces matter: newer browsers return a Promise from scrollTo, and React
  // would try to call a returned value as the effect's cleanup.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="app">
      <LeftNav />
      <div className="content">
        <main className="main-col">
          {offline && (
            <div className="offline-banner" role="status">
              <span className="offline-dot" />
              Can’t reach the server. Showing sample content; reconnecting…
            </div>
          )}
          {children}
        </main>
        <InstallBanner />
        <RightSidebar />
      </div>
      <BottomNav />
      {isAdmin && (
        <button className="fab" aria-label="Post" onClick={() => setComposeOpen(true)}>
          <Feather size={24} />
        </button>
      )}
      <MobileDrawer />
      <Modal open={composeOpen && isAdmin} onClose={() => setComposeOpen(false)} label="Compose post">
        <Composer
          inModal
          onPosted={() => {
            setComposeOpen(false);
            navigate('/');
          }}
        />
      </Modal>
    </div>
  );
}
