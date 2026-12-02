import { useState } from 'react';
import {
  Facebook,
  Github,
  Globe,
  Instagram,
  Link2,
  Linkedin,
  Mail,
  MessageCircle,
  MessagesSquare,
  Music2,
  Phone,
  Plus,
  Send,
  X as XIcon,
  Youtube,
} from 'lucide-react';
import { useApp } from '../state.jsx';
import { Modal } from './ui.jsx';

/** The X (Twitter) mark as text, so it matches the current brand. */
const XMark = ({ size = 18 }) => (
  <span className="x-mark" style={{ fontSize: size, width: size, height: size }} aria-hidden="true">
    𝕏
  </span>
);

/**
 * Contact link types. `base` turns a handle into a profile URL; you can always
 * paste a full https:// link instead. Keep the keys in sync with the server.
 */
export const CONTACT_TYPES = {
  linkedin: { label: 'LinkedIn', icon: Linkedin, base: 'https://www.linkedin.com/in/', placeholder: 'your-name or linkedin.com/in/your-name' },
  x: { label: 'X (Twitter)', icon: XMark, base: 'https://x.com/', placeholder: '@handle' },
  github: { label: 'GitHub', icon: Github, base: 'https://github.com/', placeholder: 'username' },
  whatsapp: { label: 'WhatsApp', icon: MessageCircle, placeholder: 'Number with country code, e.g. +233 24 123 4567' },
  tiktok: { label: 'TikTok', icon: Music2, base: 'https://www.tiktok.com/@', placeholder: '@handle' },
  instagram: { label: 'Instagram', icon: Instagram, base: 'https://www.instagram.com/', placeholder: '@handle' },
  facebook: { label: 'Facebook', icon: Facebook, base: 'https://www.facebook.com/', placeholder: 'username or page link' },
  youtube: { label: 'YouTube', icon: Youtube, base: 'https://www.youtube.com/@', placeholder: '@channel' },
  telegram: { label: 'Telegram', icon: Send, base: 'https://t.me/', placeholder: '@username' },
  discord: { label: 'Discord', icon: MessagesSquare, placeholder: 'username or invite link' },
  phone: { label: 'Phone', icon: Phone, placeholder: '+233 24 123 4567' },
  email: { label: 'Email', icon: Mail, placeholder: 'you@example.com' },
  website: { label: 'Website', icon: Globe, placeholder: 'yoursite.com' },
  other: { label: 'Other link', icon: Link2, placeholder: 'https://…' },
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isUrl = (v) => /^https?:\/\//i.test(v);
// "linkedin.com/in/x" or "mysite.dev": a link typed without https://
const looksLikeDomain = (v) => /^[\w-]+(\.[\w-]+)+\/\S*$/.test(v) || /^[\w-]+(\.[\w-]+)*\.(com|net|org|io|dev|app|me|co|gh|ng|ai|xyz|tv|link|site|tech)$/i.test(v);

/** Where a contact entry links to, or null when it can't be a link (e.g. a Discord username). */
export function contactHref({ type, value }) {
  const v = (value || '').trim();
  if (!v) return null;
  if (type === 'email') return EMAIL.test(v) ? `mailto:${v}` : null;
  if (type === 'phone') return `tel:${v.replace(/[^\d+]/g, '')}`;
  if (type === 'whatsapp' && !isUrl(v)) {
    const digits = v.replace(/\D/g, '');
    return digits ? `https://wa.me/${digits}` : null;
  }
  if (isUrl(v)) return v;
  if (looksLikeDomain(v)) return `https://${v}`;
  const base = CONTACT_TYPES[type]?.base;
  return base ? base + encodeURIComponent(v.replace(/^@/, '')) : null;
}

/** Short text to show: "@handle", "linkedin.com/in/name", the number… */
export function contactText({ type, value }) {
  const v = (value || '').trim();
  if (isUrl(v) || looksLikeDomain(v)) return v.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
  if (['x', 'tiktok', 'instagram', 'telegram', 'youtube'].includes(type) && !v.startsWith('@')) return `@${v}`;
  return v;
}

export function ContactIcon({ type, size = 18 }) {
  const Icon = CONTACT_TYPES[type]?.icon || Link2;
  return <Icon size={size} />;
}

/** One contact as a list row (About tab) or a compact sidebar row. */
export function ContactItem({ contact, className = '' }) {
  const href = contactHref(contact);
  const text = contactText(contact);
  const label = CONTACT_TYPES[contact.type]?.label || 'Link';
  const external = href && /^https?:/.test(href);
  return (
    <li className={className}>
      <ContactIcon type={contact.type} />
      <span className="contact-text">
        {href ? (
          <a className="link" href={href} {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}>
            {text}
          </a>
        ) : (
          text
        )}
        <span className="muted"> · {label}</span>
      </span>
    </li>
  );
}

/** Admin: edit contact email, website and the list of contact links. */
export function ContactEditor({ open, onClose }) {
  const { profile, saveProfile } = useApp();
  const [email, setEmail] = useState(profile.email || '');
  const [website, setWebsite] = useState(profile.websiteUrl || '');
  const [links, setLinks] = useState(() => (profile.contacts || []).map((c) => ({ ...c })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const setLink = (i, patch) => setLinks((list) => list.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const used = new Set(links.map((l) => l.type));
  const nextType = Object.keys(CONTACT_TYPES).find((t) => !used.has(t)) || 'other';

  const problems = links
    .map((l, i) => {
      const v = l.value.trim();
      if (!v) return `Link ${i + 1}: fill it in or remove it.`;
      if (/:/.test(v) && !isUrl(v)) return `${CONTACT_TYPES[l.type].label}: links must start with https://`;
      if (l.type === 'email' && !EMAIL.test(v)) return 'Enter a valid email address.';
      if (['website', 'other'].includes(l.type) && !contactHref(l)) return `${CONTACT_TYPES[l.type].label}: paste the full link.`;
      return null;
    })
    .filter(Boolean);
  const emailOk = !email.trim() || EMAIL.test(email.trim());
  const websiteUrl = website.trim() && !isUrl(website.trim()) ? `https://${website.trim()}` : website.trim();

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await saveProfile({
        email: email.trim(),
        websiteUrl,
        website: websiteUrl.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''),
        contacts: links.map((l) => ({ type: l.type, value: l.value.trim() })),
      });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit contact"
      className="edit-profile"
      action={
        <button className="btn btn-primary btn-sm" disabled={busy || problems.length > 0 || !emailOk} onClick={save}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      }
    >
      <div className="edit-scroll">
        <div className="form edit-form">
          <label className="field">
            <span>Contact email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} placeholder="you@example.com" />
          </label>
          <label className="field">
            <span>Website</span>
            <input value={website} onChange={(e) => setWebsite(e.target.value)} maxLength={200} inputMode="url" placeholder="yoursite.com" />
          </label>

          <div className="contact-edit-head">
            <span>Social & contact links</span>
            <span className="muted">{links.length} / 12</span>
          </div>
          {links.map((l, i) => {
            const href = contactHref(l);
            return (
              <div key={i} className="contact-edit-row">
                <span className="contact-edit-icon">
                  <ContactIcon type={l.type} size={20} />
                </span>
                <div className="contact-edit-fields">
                  <div className="contact-edit-inputs">
                    <select
                      className="field-select contact-type"
                      value={l.type}
                      aria-label={`Link ${i + 1} type`}
                      onChange={(e) => setLink(i, { type: e.target.value })}
                    >
                      {Object.entries(CONTACT_TYPES).map(([key, t]) => (
                        <option key={key} value={key}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <input
                      className="contact-value"
                      value={l.value}
                      maxLength={200}
                      placeholder={CONTACT_TYPES[l.type].placeholder}
                      aria-label={`${CONTACT_TYPES[l.type].label} handle or link`}
                      onChange={(e) => setLink(i, { value: e.target.value })}
                    />
                  </div>
                  {l.value.trim() && (
                    <span className="contact-preview">{href ? `Opens ${href.replace(/^mailto:|^tel:/, '')}` : 'Shown as text (no link)'}</span>
                  )}
                </div>
                <button
                  type="button"
                  className="icon-btn small"
                  aria-label={`Remove ${CONTACT_TYPES[l.type].label}`}
                  onClick={() => setLinks((list) => list.filter((_, j) => j !== i))}
                >
                  <XIcon size={16} />
                </button>
              </div>
            );
          })}
          {links.length < 12 && (
            <button type="button" className="btn btn-outline btn-sm contact-add" onClick={() => setLinks((list) => [...list, { type: nextType, value: '' }])}>
              <Plus size={16} />
              <span className="btn-gap">Add link</span>
            </button>
          )}

          {!emailOk && <div className="form-error">Enter a valid contact email.</div>}
          {problems[0] && <div className="form-error">{problems[0]}</div>}
          {error && <div className="form-error">{error}</div>}
        </div>
      </div>
    </Modal>
  );
}
