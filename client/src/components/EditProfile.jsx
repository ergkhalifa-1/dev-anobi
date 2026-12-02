import { useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { api } from '../api.js';
import { useApp } from '../state.jsx';
import { Avatar, Modal } from './ui.jsx';

const IMAGE_TYPES = 'image/jpeg,image/png,image/gif,image/webp';
// All IANA zones the browser knows, with a small fallback list for older browsers.
const TIMEZONES = (() => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC', 'Africa/Accra', 'Africa/Lagos', 'Europe/London', 'America/New_York', 'Asia/Kolkata'];
  }
})();

/** Floating-label input with an X-style "12 / 50" counter shown while focused. */
function Field({ label, value, onChange, max, multiline, type = 'text', placeholder, hint }) {
  const Tag = multiline ? 'textarea' : 'input';
  return (
    <label className="field edit-field">
      <span className="field-top">
        <span>{label}</span>
        {max && (
          <span className="field-count">
            {value.length} / {max}
          </span>
        )}
      </span>
      <Tag
        type={multiline ? undefined : type}
        value={value}
        maxLength={max}
        rows={multiline ? 3 : undefined}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

/** Uploads a picked image and reports progress through `setState`. */
function useImagePicker(onUploaded) {
  const input = useRef(null);
  const [state, setState] = useState({ busy: false, error: '' });
  const pick = () => input.current?.click();
  const element = (
    <input
      ref={input}
      type="file"
      accept={IMAGE_TYPES}
      hidden
      onChange={async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) return setState({ busy: false, error: 'Pictures must be 5 MB or smaller.' });
        setState({ busy: true, error: '' });
        try {
          const { url } = await api.uploadImage(file);
          onUploaded(url);
          setState({ busy: false, error: '' });
        } catch (err) {
          setState({ busy: false, error: err.message });
        }
      }}
    />
  );
  return { pick, element, ...state };
}

const toForm = (p) => ({
  name: p.name || '',
  handle: p.handle || '',
  bio: p.bio || '',
  location: p.location || '',
  website: p.website || '',
  websiteUrl: p.websiteUrl || '',
  joined: (p.joined || '').slice(0, 10),
  email: p.email || '',
  githubUsername: p.githubUsername || '',
  timezone: p.timezone || 'UTC',
  about: p.about || '',
  statusLabel: p.status?.label || '',
  statusDetail: p.status?.detail || '',
  stack: (p.stack || []).map((s) => s.name).join(', '),
  // Projects / Repositories are counted by the server; only the others are typed in.
  stats: [0, 1].map((i) => {
    const typed = (p.stats || []).filter((s) => !s.auto);
    return { value: String(typed[i]?.value ?? ''), label: typed[i]?.label || '' };
  }),
  avatar: p.avatar || '',
  banner: p.banner || '',
});

export default function EditProfile({ open, onClose, onSaved }) {
  const { profile, saveProfile } = useApp();
  const [form, setForm] = useState(() => toForm(profile));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const banner = useImagePicker(set('banner'));
  const avatar = useImagePicker(set('avatar'));

  // Reset the form each time the window opens.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setForm(toForm(profile));
      setError('');
    }
  }

  const save = async () => {
    setError('');
    const handle = form.handle.trim().replace(/^@/, '');
    if (!form.name.trim()) return setError('Name can’t be blank.');
    if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) {
      return setError('Username must be 1–15 letters, numbers or underscores.');
    }
    let websiteUrl = form.websiteUrl.trim();
    if (websiteUrl && !/^https?:\/\//i.test(websiteUrl)) websiteUrl = `https://${websiteUrl}`;

    setSaving(true);
    try {
      const saved = await saveProfile({
        name: form.name.trim(),
        handle,
        bio: form.bio.trim(),
        location: form.location.trim(),
        website: form.website.trim() || websiteUrl.replace(/^https?:\/\//i, '').replace(/\/$/, ''),
        websiteUrl,
        joined: form.joined,
        email: form.email.trim(),
        githubUsername: form.githubUsername.trim(),
        timezone: form.timezone,
        about: form.about.trim(),
        status: { label: form.statusLabel.trim(), detail: form.statusDetail.trim() },
        stack: form.stack
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((name) => ({ name, area: profile.stack?.find((s) => s.name === name)?.area || '' })),
        stats: form.stats
          .filter((s) => s.label.trim() && s.value !== '')
          .map((s) => ({ value: Math.max(0, Number(s.value) || 0), label: s.label.trim() })),
        avatar: form.avatar,
        banner: form.banner,
      });
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const uploading = banner.busy || avatar.busy;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit profile"
      className="edit-profile"
      action={
        <button className="btn btn-primary btn-sm" onClick={save} disabled={saving || uploading}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      }
    >
      <div className="edit-scroll">
        <div className="profile-banner edit-banner">
          {form.banner && <img src={form.banner} alt="" />}
          <div className="media-overlay">
            <button className="overlay-btn" onClick={banner.pick} aria-label="Change banner" disabled={banner.busy}>
              {banner.busy ? <span className="spinner small" /> : <Camera size={20} />}
            </button>
            {form.banner && (
              <button className="overlay-btn" onClick={() => set('banner')('')} aria-label="Remove banner">
                <X size={20} />
              </button>
            )}
          </div>
          {banner.element}
        </div>

        <div className="edit-avatar-row">
          <div className="profile-avatar-wrap edit-avatar">
            <Avatar size={112} src={form.avatar || null} name={form.name || '?'} className="profile-avatar" />
            <div className="media-overlay round">
              <button className="overlay-btn" onClick={avatar.pick} aria-label="Change profile photo" disabled={avatar.busy}>
                {avatar.busy ? <span className="spinner small" /> : <Camera size={20} />}
              </button>
            </div>
            {avatar.element}
          </div>
          {form.avatar && (
            <button className="link edit-remove-photo" onClick={() => set('avatar')('')}>
              Remove photo
            </button>
          )}
        </div>
        {(banner.error || avatar.error) && <div className="form-error edit-pad">{banner.error || avatar.error}</div>}

        <div className="form edit-form">
          <Field label="Name" value={form.name} onChange={set('name')} max={50} />
          <Field label="Username" value={form.handle} onChange={set('handle')} max={15} hint="Your profile lives at /username" />
          <Field label="Bio" value={form.bio} onChange={set('bio')} max={160} multiline />
          <Field
            label="About"
            value={form.about}
            onChange={set('about')}
            max={2000}
            multiline
            hint="Longer introduction shown on the About tab"
          />
          <Field label="Location" value={form.location} onChange={set('location')} max={30} />
          <Field label="Website" value={form.websiteUrl} onChange={set('websiteUrl')} max={200} placeholder="https://github.com/you" />
          <Field label="Website label" value={form.website} onChange={set('website')} max={100} hint="Shown instead of the full link (optional)" />
          <Field label="Joined" type="date" value={form.joined} onChange={set('joined')} />
          <label className="field edit-field">
            <span className="field-top">
              <span>Timezone</span>
            </span>
            <select className="field-select" value={form.timezone} onChange={(e) => set('timezone')(e.target.value)}>
              {TIMEZONES.includes(form.timezone) ? null : <option value={form.timezone}>{form.timezone}</option>}
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <span className="field-hint">Dates and GitHub activity are shown in this timezone</span>
          </label>

          <h3 className="edit-section">Portfolio</h3>
          <Field label="Status" value={form.statusLabel} onChange={set('statusLabel')} max={40} placeholder="Open to work" />
          <Field label="Status details" value={form.statusDetail} onChange={set('statusDetail')} max={80} />
          <Field label="Tech stack" value={form.stack} onChange={set('stack')} hint="Separate with commas, e.g. Node.js, React, MongoDB" />
          <div className="auto-stats">
            {(profile.stats || [])
              .filter((s) => s.auto)
              .map((s) => (
                <span key={s.label} className="auto-stat">
                  <strong>{s.value}</strong> {s.label}
                </span>
              ))}
            <span className="field-hint">Counted automatically from your projects and synced GitHub repositories.</span>
          </div>
          <div className="edit-stats">
            {form.stats.map((s, i) => (
              <div key={i} className="edit-stat">
                <Field
                  label="Number"
                  type="number"
                  value={s.value}
                  onChange={(v) => setForm((f) => ({ ...f, stats: f.stats.map((x, j) => (j === i ? { ...x, value: v } : x)) }))}
                />
                <Field
                  label={i === 0 ? 'Other stat (e.g. Years coding)' : 'Other stat'}
                  value={s.label}
                  max={20}
                  onChange={(v) => setForm((f) => ({ ...f, stats: f.stats.map((x, j) => (j === i ? { ...x, label: v } : x)) }))}
                />
              </div>
            ))}
          </div>

          <h3 className="edit-section">Contact</h3>
          <Field label="Contact email" type="email" value={form.email} onChange={set('email')} max={120} />
          <Field label="GitHub username" value={form.githubUsername} onChange={set('githubUsername')} max={39} hint="Shows your live public activity in the sidebar" />

          {error && <div className="form-error">{error}</div>}
        </div>
      </div>
    </Modal>
  );
}
