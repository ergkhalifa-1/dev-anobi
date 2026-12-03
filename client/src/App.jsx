import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useApp } from './state.jsx';
import { Spinner } from './components/ui.jsx';
import Layout from './components/Layout.jsx';
import Splash from './components/Splash.jsx';
import Home from './pages/Home.jsx';
import Profile from './pages/Profile.jsx';
import Explore from './pages/Explore.jsx';
import PostDetail from './pages/PostDetail.jsx';
import GitHubPage from './pages/GitHub.jsx';
import Admin from './pages/Admin.jsx';
import { Bookmarks, Login, Messages, NotFound, Notifications } from './pages/Other.jsx';

/**
 * Admin-only page. Visitors (and expired sessions) are sent to sign in, then
 * brought back. The API enforces the same rule for every admin request.
 */
function RequireAdmin({ children }) {
  const { isAdmin, authReady } = useApp();
  const location = useLocation();
  if (!authReady) return <Spinner />;
  if (!isAdmin) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return children;
}

export default function App() {
  // Until the saved profile loads, an unknown path may be the (renamed) profile.
  const { profile, profileLoaded } = useApp();
  return (
    <>
    <Splash />
    <Layout>
      <Routes>
        {/* Public */}
        <Route path="/" element={<Home />} />
        <Route path="/explore" element={<Explore />} />
        <Route path="/github" element={<GitHubPage />} />
        <Route path="/post/:id" element={<PostDetail />} />
        <Route path={`/${profile.handle}`} element={<Profile />} />
        {/* Contact form for visitors ("Hire me"); the admin sees the inbox here. */}
        <Route path="/messages" element={<Messages />} />
        <Route path="/bookmarks" element={<Bookmarks />} />
        <Route path="/login" element={<Login />} />

        {/* Admin only */}
        <Route path="/admin" element={<RequireAdmin><Admin /></RequireAdmin>} />
        <Route path="/notifications" element={<RequireAdmin><Notifications /></RequireAdmin>} />

        <Route path="*" element={profileLoaded ? <NotFound /> : <Spinner />} />
      </Routes>
    </Layout>
    </>
  );
}
