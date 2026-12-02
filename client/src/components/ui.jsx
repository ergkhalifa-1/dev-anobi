import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, Menu, X } from 'lucide-react';
import { initials } from '../config/profile.js';
import { useApp, useProfile } from '../state.jsx';

export function Logo({ size = 30 }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 32 32" aria-label="DevX" role="img">
      <path
        d="M11 9l-7 7 7 7M21 9l7 7-7 7M18 6.5l-4 19"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Defaults to the profile owner; pass name/src (src={null} for initials) for others. */
export function Avatar({ name, src, size = 40, className = '' }) {
  const profile = useProfile();
  if (name === undefined) name = profile.name;
  if (src === undefined) src = profile.avatar;
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) };
  if (src) return <img className={`avatar ${className}`} src={src} alt="" style={style} />;
  return (
    <span className={`avatar avatar-fallback ${className}`} style={style} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export function Verified() {
  return <BadgeCheck className="verified" size={18} aria-label="Verified" />;
}

/** Mobile-only button that opens the side drawer (hidden above 500px). */
export function MenuButton() {
  const { drawerOpen, setDrawerOpen } = useApp();
  return (
    <button
      className="icon-btn mobile-menu-btn"
      onClick={() => setDrawerOpen(true)}
      aria-label="Open menu"
      aria-expanded={drawerOpen}
    >
      <Menu size={22} />
    </button>
  );
}

/** Sticky, translucent page header (title row). */
export function PageHeader({ title, subtitle, back = false, children }) {
  const navigate = useNavigate();
  return (
    <header className="page-header">
      <div className="page-header-row">
        {back && (
          <button className="icon-btn" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeft size={20} />
          </button>
        )}
        <div className="page-header-titles">
          <h1>{title}</h1>
          {subtitle && <div className="page-header-sub">{subtitle}</div>}
        </div>
        <MenuButton />
      </div>
      {children}
    </header>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <nav className="tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t}
          role="tab"
          aria-selected={active === t}
          className={`tab ${active === t ? 'active' : ''}`}
          onClick={() => onChange(t)}
        >
          <span>{t}</span>
        </button>
      ))}
    </nav>
  );
}

export function Modal({ open, onClose, children, label, title, action, className = '' }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${className}`} role="dialog" aria-modal="true" aria-label={label || title}>
        <div className="modal-top">
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
          {title && <h2 className="modal-title">{title}</h2>}
          {action && <div className="modal-action">{action}</div>}
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ title, body }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      <p>{body}</p>
    </div>
  );
}

export function Spinner() {
  return (
    <div className="spinner-wrap">
      <span className="spinner" aria-label="Loading" />
    </div>
  );
}

// ---------- formatting ----------
export function relTime(iso) {
  const d = new Date(iso);
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return `${Math.max(1, Math.floor(s))}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** Absolute date/time in the portfolio's timezone (timestamps are UTC internally). */
export function formatInTz(iso, timeZone, opts = { dateStyle: 'medium', timeStyle: 'short' }) {
  try {
    return new Intl.DateTimeFormat('en-US', { ...opts, timeZone }).format(new Date(iso));
  } catch {
    return new Intl.DateTimeFormat('en-US', opts).format(new Date(iso));
  }
}

export function compact(n = 0) {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, '')}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

/** Turns #tags and URLs in post text into links. */
export function RichText({ text }) {
  const parts = text.split(/(#\w+|https?:\/\/\S+)/g);
  return parts.map((part, i) => {
    if (part.startsWith('#')) return <span key={i} className="link">{part}</span>;
    if (/^https?:\/\//.test(part))
      return (
        <a key={i} className="link" href={part} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
          {part.replace(/^https?:\/\//, '')}
        </a>
      );
    return part;
  });
}
