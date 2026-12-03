import { useEffect, useState } from 'react';
import { isStandalone } from '../pwa.js';

/**
 * Animated logo splash, shown when the installed app is opened (home-screen
 * icon), once per launch. Preview it in any browser with ?splash in the URL.
 * The logo is drawn as SVG so each part can animate: the chevron draws itself,
 * the bars grow from the centre, then the logo pulses and the splash fades out.
 */
const SHOWN_KEY = 'devx-splash-shown';
const DURATION = 1900; // ms, matches the CSS timeline below

function shouldShow() {
  try {
    if (new URLSearchParams(window.location.search).has('splash')) return true;
    if (!isStandalone()) return false; // only the installed app, not the website
    if (sessionStorage.getItem(SHOWN_KEY)) return false; // once per app launch
    sessionStorage.setItem(SHOWN_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

export function SplashLogo({ size = 132 }) {
  return (
    <svg className="splash-logo" width={size} height={size} viewBox="0 0 336 336" aria-hidden="true">
      <polyline className="splash-chevron" points="104,158 168,79 232,158" pathLength="1" />
      <line className="splash-bar splash-bar-1" x1="97" y1="211" x2="238" y2="211" />
      <line className="splash-bar splash-bar-2" x1="56" y1="271" x2="279" y2="271" />
    </svg>
  );
}

export default function Splash() {
  const [show, setShow] = useState(shouldShow);

  useEffect(() => {
    if (!show) return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => setShow(false), reduced ? 500 : DURATION);
    return () => clearTimeout(t);
  }, [show]);

  if (!show) return null;
  return (
    <div className="splash" role="presentation" onClick={() => setShow(false)}>
      <div className="splash-inner">
        <SplashLogo />
        <div className="splash-name">Dev Anobi</div>
      </div>
    </div>
  );
}
