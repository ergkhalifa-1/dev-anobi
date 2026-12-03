import { useEffect, useState } from 'react';

/**
 * Installable app (PWA): registers the service worker and keeps track of
 * whether the browser offers an install prompt.
 *  - Android / desktop Chrome & Edge: `beforeinstallprompt` → our "Install app" button.
 *  - iPhone / iPad Safari: no prompt API; we show "Share → Add to Home Screen" steps.
 */

let deferredPrompt = null;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

/** Set by public/theme.js before the page loads: the app is offered on phones/tablets only. */
export const isMobileDevice = () => document.documentElement.dataset.device === 'mobile';

export const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function registerPWA() {
  if (!isMobileDevice()) {
    // Computers: no app. Remove a service worker left from an earlier version, if any.
    navigator.serviceWorker?.getRegistrations?.().then((regs) => regs.forEach((r) => r.unregister())).catch(() => {});
    return;
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // show our own button instead of the browser's mini-bar
    deferredPrompt = e;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notify();
  });
  // Only in production builds: in development a service worker would cache files you're editing.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    });
  }
}

/** { canInstall, ios, installed, install() } for buttons and menus. */
export function useInstallApp() {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    listeners.add(fn);
    const mq = window.matchMedia?.('(display-mode: standalone)');
    mq?.addEventListener?.('change', fn);
    return () => {
      listeners.delete(fn);
      mq?.removeEventListener?.('change', fn);
    };
  }, []);

  const installed = isStandalone();
  const mobile = isMobileDevice();
  return {
    installed,
    canInstall: mobile && !installed && Boolean(deferredPrompt),
    ios: mobile && !installed && isIOS(),
    install: async () => {
      if (!deferredPrompt) return 'unavailable';
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      deferredPrompt = null;
      notify();
      return outcome; // 'accepted' | 'dismissed'
    },
  };
}
