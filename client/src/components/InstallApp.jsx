import { useState } from 'react';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { useInstallApp } from '../pwa.js';
import { Modal } from './ui.jsx';

/** iPhone / iPad: Safari has no install prompt, so explain the two taps. */
function IOSSteps({ open, onClose }) {
  return (
    <Modal open={open} onClose={onClose} title="Install the app">
      <div className="install-steps">
        <p>Add Dev Anobi to your Home Screen to open it like an app, full screen.</p>
        <ol>
          <li>
            Tap the <strong>Share</strong> button <Share size={18} className="inline-icon" /> at the bottom of Safari (top on iPad).
          </li>
          <li>
            Scroll down and tap <strong>Add to Home Screen</strong> <PlusSquare size={18} className="inline-icon" />.
          </li>
          <li>
            Tap <strong>Add</strong>. The app icon appears on your Home Screen.
          </li>
        </ol>
        <p className="muted">Using Chrome on iPhone? Open this site in Safari first.</p>
        <button className="btn btn-primary btn-block" onClick={onClose}>
          Got it
        </button>
      </div>
    </Modal>
  );
}

/**
 * "Install app" entry for menus. Renders nothing when the app is already
 * installed or the browser can't install it.
 */
export function InstallMenuItem({ iconSize = 20, onDone }) {
  const { canInstall, ios, install } = useInstallApp();
  const [steps, setSteps] = useState(false);
  if (!canInstall && !ios) return null;
  return (
    <>
      <button
        onClick={async () => {
          if (canInstall) {
            await install();
            onDone?.();
          } else setSteps(true);
        }}
      >
        <Download size={iconSize} /> Install app
      </button>
      <IOSSteps
        open={steps}
        onClose={() => {
          setSteps(false);
          onDone?.();
        }}
      />
    </>
  );
}

const DISMISS_KEY = 'devx-install-dismissed';
const dismissedRecently = () => {
  try {
    return Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < 14 * 864e5; // 2 weeks
  } catch {
    return false;
  }
};

/** Small bar for phone visitors: "Install the Dev Anobi app". Shown until installed or dismissed. */
export function InstallBanner() {
  const { canInstall, ios, install } = useInstallApp();
  const [hidden, setHidden] = useState(dismissedRecently);
  const [steps, setSteps] = useState(false);
  if (hidden || (!canInstall && !ios)) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
    setHidden(true);
  };
  return (
    <>
      <div className="install-banner" role="region" aria-label="Install app">
        <img src="/icon-192.png" alt="" className="install-banner-icon" />
        <span className="install-banner-text">
          <strong>Get the app</strong>
          <span>Open Dev Anobi from your home screen</span>
        </span>
        <button
          className="btn btn-primary btn-sm"
          onClick={async () => {
            if (canInstall) {
              const outcome = await install();
              if (outcome === 'accepted') setHidden(true);
            } else setSteps(true);
          }}
        >
          Install
        </button>
        <button className="icon-btn small" aria-label="Not now" onClick={dismiss}>
          <X size={16} />
        </button>
      </div>
      <IOSSteps open={steps} onClose={() => setSteps(false)} />
    </>
  );
}
