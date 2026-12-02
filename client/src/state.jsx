import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, hasAdminHint, isOffline, setAdminHint } from './api.js';
import { profile as defaultProfile } from './config/profile.js';

/** Saved profile fields override the defaults; empty strings mean "cleared". */
function mergeProfile(saved) {
  const merged = { ...defaultProfile };
  for (const [k, v] of Object.entries(saved || {})) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v) && v.length === 0 && (k === 'stats' || k === 'stack')) continue;
    merged[k] = v;
  }
  merged.avatar ||= null;
  merged.banner ||= null;
  return merged;
}

const AppContext = createContext(null);

function readBookmarks() {
  try {
    return JSON.parse(localStorage.getItem('devx-bookmarks') || '[]');
  } catch {
    return [];
  }
}

export function AppProvider({ children }) {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'dark');
  const [isAdmin, setIsAdmin] = useState(false);
  const [bookmarks, setBookmarks] = useState(readBookmarks);
  const [composeOpen, setComposeOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [feedVersion, setFeedVersion] = useState(0);
  const [profile, setProfile] = useState(defaultProfile);
  const [profileLoaded, setProfileLoaded] = useState(false);

  /** Re-read the profile (e.g. after the server added technologies to the stack). */
  const reloadProfile = useCallback(
    () =>
      api
        .profile()
        // null = API unreachable: keep the profile already shown rather than resetting to defaults.
        .then((saved) => saved && setProfile(mergeProfile(saved)))
        .catch(() => {}),
    []
  );

  useEffect(() => {
    reloadProfile().finally(() => setProfileLoaded(true));
  }, [reloadProfile]);

  // When the API comes back after a restart, swap sample data for the real thing.
  const [offline, setOffline] = useState(isOffline());
  useEffect(() => {
    const down = () => setOffline(true);
    const up = () => {
      setOffline(false);
      reloadProfile();
      setFeedVersion((v) => v + 1); // lists that depend on feedVersion refetch
    };
    window.addEventListener('devx:offline', down);
    window.addEventListener('devx:online', up);
    return () => {
      window.removeEventListener('devx:offline', down);
      window.removeEventListener('devx:online', up);
    };
  }, [reloadProfile]);

  const saveProfile = useCallback(async (updates) => {
    const saved = await api.updateProfile(updates);
    const merged = mergeProfile(saved);
    setProfile(merged);
    return merged;
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('devx-theme', theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('devx-bookmarks', JSON.stringify(bookmarks));
    } catch {
      /* ignore */
    }
  }, [bookmarks]);

  // authReady: we know whether this browser is the signed-in admin. Admin-only
  // pages wait for it, so a page refresh doesn't bounce the admin to /login.
  // The session is an httpOnly cookie; we only keep a hint that this browser
  // signed in before, so ordinary visitors never call /auth/me.
  const [authReady, setAuthReady] = useState(() => !hasAdminHint());
  const [account, setAccount] = useState(null); // { email, mfaEnabled, backupCodesLeft, mfaAvailable }
  const refreshAccount = useCallback(
    () =>
      api.me().then(({ user }) => {
        setAccount(user);
        setIsAdmin(true);
        return user;
      }),
    []
  );
  useEffect(() => {
    if (!hasAdminHint()) return;
    refreshAccount()
      .catch((err) => {
        // Only forget the hint when the server says the session is gone, not when it's briefly down.
        if (err.status === 401) setAdminHint(false);
      })
      .finally(() => setAuthReady(true));
  }, [refreshAccount]);

  /** Resolves { mfaRequired: true } when a 6-digit code is still needed. */
  const login = useCallback(
    async (email, password, code) => {
      try {
        await api.login(email, password, code);
      } catch (err) {
        if (err.data?.mfaRequired && !code) return { mfaRequired: true };
        throw err;
      }
      setAdminHint(true);
      await refreshAccount();
      return { ok: true };
    },
    [refreshAccount]
  );

  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    setAdminHint(false);
    setAccount(null);
    setIsAdmin(false);
  }, []);

  const toggleBookmark = useCallback(
    (id) => setBookmarks((b) => (b.includes(id) ? b.filter((x) => x !== id) : [...b, id])),
    []
  );

  const value = useMemo(
    () => ({
      theme,
      toggleTheme: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')),
      isAdmin,
      authReady,
      account,
      refreshAccount,
      login,
      logout,
      bookmarks,
      toggleBookmark,
      composeOpen,
      setComposeOpen,
      drawerOpen,
      setDrawerOpen,
      feedVersion,
      refreshFeed: () => setFeedVersion((v) => v + 1),
      profile,
      profileLoaded,
      saveProfile,
      reloadProfile,
      offline,
    }),
    [theme, isAdmin, authReady, account, refreshAccount, login, logout, bookmarks, toggleBookmark, composeOpen, drawerOpen, feedVersion, profile, profileLoaded, saveProfile, reloadProfile, offline]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export const useApp = () => useContext(AppContext);
/** The current public profile (defaults merged with what's saved on the server). */
export const useProfile = () => useContext(AppContext).profile;
