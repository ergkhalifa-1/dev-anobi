import { Navigate, Route, Routes } from 'react-router-dom';
import { useApp } from './state.jsx';
import { Spinner } from './components/ui.jsx';
import Layout from './components/Layout.jsx';
import AboutPage from './pages/AboutPage.jsx';
import Profile from './pages/Profile.jsx';
import Explore from './pages/Explore.jsx';
import PostDetail from './pages/PostDetail.jsx';
import GitHubPage from './pages/GitHub.jsx';
import Admin from './pages/Admin.jsx';
import { Bookmarks, Login, Messages, NotFound, Notifications } from './pages/Other.jsx';

export default function App() {
  // Until the saved profile loads, an unknown path may be the (renamed) profile.
  const { profile, profileLoaded } = useApp();
  return (
    <Layout>
      <Routes>
        {/* About is the landing page; old /about and /home links land there too. */}
        <Route path="/" element={<AboutPage />} />
        <Route path="/about" element={<Navigate to="/" replace />} />
        <Route path="/home" element={<Navigate to="/" replace />} />
        <Route path="/explore" element={<Explore />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/messages" element={<Messages />} />
        <Route path="/bookmarks" element={<Bookmarks />} />
        <Route path="/login" element={<Login />} />
        <Route path="/github" element={<GitHubPage />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/post/:id" element={<PostDetail />} />
        <Route path={`/${profile.handle}`} element={<Profile />} />
        <Route path="*" element={profileLoaded ? <NotFound /> : <Spinner />} />
      </Routes>
    </Layout>
  );
}
