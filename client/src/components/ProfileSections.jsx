import { useEffect, useRef, useState } from 'react';
import { Briefcase, Building2, CalendarDays, Camera, Github, Globe, Loader2, Mail, MapPin, Pencil, Plus, Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { initials } from '../config/profile.js';
import { useApp } from '../state.jsx';
import { Empty, Modal, formatInTz } from './ui.jsx';
import { ContactEditor, ContactItem } from './Contacts.jsx';

// ---------- helpers ----------
const monthLabel = (ym) =>
  ym ? new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'Present';

function duration(start, end) {
  const [sy, sm] = start.split('-').map(Number);
  const now = new Date();
  const [ey, em] = end ? end.split('-').map(Number) : [now.getUTCFullYear(), now.getUTCMonth() + 1];
  const months = Math.max(1, (ey - sy) * 12 + (em - sm) + 1); // inclusive, like LinkedIn
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y && `${y} yr${y > 1 ? 's' : ''}`, m && `${m} mo${m > 1 ? 's' : ''}`].filter(Boolean).join(' ');
}

/** Current roles first, then most recent end/start. */
const sortRoles = (list) =>
  [...list].sort((a, b) => (b.end ? 0 : 1) - (a.end ? 0 : 1) || (b.end || '9999').localeCompare(a.end || '9999') || b.start.localeCompare(a.start));

// ---------- Work Experience ----------
const COMPANY_INFO = { companyLogo: '', companyUrl: '', companyDescription: '', companyIndustry: '' };
const EMPTY_ROLE = { role: '', company: '', ...COMPANY_INFO, type: 'Full-time', location: '', start: '', end: '', description: '', skills: '' };
const TYPES = ['Full-time', 'Part-time', 'Contract', 'Freelance', 'Internship', 'Volunteer'];

/** "paystack.com" -> "https://paystack.com"; '' if it isn't a usable web address. */
function normalizeUrl(value) {
  const v = value.trim();
  if (!v) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return u.hostname.includes('.') ? u.href.replace(/\/$/, '') : '';
  } catch {
    return '';
  }
}
const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

/** Rounded-square company logo, or the company's initials. */
function CompanyLogo({ src, name, size = 40, className = '' }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.36) };
  if (src) return <img className={`company-logo ${className}`} src={src} alt="" style={style} />;
  return (
    <span className={`company-logo company-logo-fallback ${className}`} style={style} aria-hidden="true">
      {name?.trim() ? initials(name) : <Building2 size={Math.round(size * 0.5)} />}
    </span>
  );
}

/**
 * Company name input with live suggestions. Picking one fills in the website,
 * description and industry, and imports the logo to the server.
 */
function CompanyField({ f, setF }) {
  const [query, setQuery] = useState(''); // only set by typing, so picking doesn't re-search
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [searching, setSearching] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoNote, setLogoNote] = useState('');
  const fileRef = useRef(null);
  const boxRef = useRef(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return undefined;
    }
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(() => {
      api
        .searchCompanies(q)
        .then((r) => {
          if (cancelled) return;
          setResults(r);
          setActive(-1);
          setLookupError('');
        })
        .catch((err) => !cancelled && (setResults([]), setLookupError(err.message)))
        .finally(() => !cancelled && setSearching(false));
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  // Close the list when clicking elsewhere.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!boxRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const importLogo = async (body) => {
    setLogoBusy(true);
    setLogoNote('');
    try {
      const { url } = await api.importCompanyLogo(body);
      setF((x) => ({ ...x, companyLogo: url }));
    } catch (err) {
      setLogoNote(err.status === 404 ? 'No logo found. Click the logo square to upload one.' : err.message);
    } finally {
      setLogoBusy(false);
    }
  };

  const pick = (c) => {
    setF((x) => ({
      ...x,
      company: c.name.slice(0, 80),
      companyUrl: c.website,
      companyDescription: c.description,
      companyIndustry: c.industry,
      companyLogo: '',
    }));
    setQuery('');
    setOpen(false);
    importLogo({ domain: c.domain || undefined, commonsFile: c.commonsFile || undefined });
  };

  const uploadLogo = async (file) => {
    if (!file) return;
    setLogoBusy(true);
    setLogoNote('');
    try {
      const { url } = await api.uploadImage(file);
      setF((x) => ({ ...x, companyLogo: url }));
    } catch (err) {
      setLogoNote(err.message);
    } finally {
      setLogoBusy(false);
    }
  };

  // Typing a website by hand (company not found) also fetches its logo.
  const onWebsiteBlur = () => {
    const url = normalizeUrl(f.companyUrl);
    setF((x) => ({ ...x, companyUrl: url || x.companyUrl }));
    if (url && !f.companyLogo && !logoBusy) importLogo({ domain: hostOf(url) });
  };

  const onKeyDown = (e) => {
    if (!open || !results.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (i + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i <= 0 ? results.length - 1 : i - 1));
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      pick(results[active]);
    } else if (e.key === 'Escape') {
      e.stopPropagation(); // close the list, not the modal
      setOpen(false);
    }
  };

  const hasInfo = f.companyLogo || f.companyUrl || f.companyDescription || f.companyIndustry;
  const showList = open && query.trim().length >= 2;

  return (
    <>
      <div className="company-row">
        <button
          type="button"
          className="company-logo-btn"
          onClick={() => fileRef.current?.click()}
          disabled={logoBusy}
          aria-label="Upload company logo"
          title="Upload a logo"
        >
          <CompanyLogo src={f.companyLogo} name={f.company} size={56} />
          <span className="company-logo-overlay">{logoBusy ? <Loader2 size={20} className="spin" /> : <Camera size={18} />}</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          hidden
          onChange={(e) => {
            uploadLogo(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        <div className="field company-search" ref={boxRef}>
          <span>Company or organisation</span>
          <div className="company-input">
            <input
              value={f.company}
              maxLength={80}
              placeholder="Start typing to search"
              autoComplete="off"
              role="combobox"
              aria-expanded={showList}
              aria-controls="company-suggestions"
              aria-autocomplete="list"
              onChange={(e) => {
                const v = e.target.value;
                setF((x) => ({ ...x, company: v }));
                setQuery(v);
                setOpen(true);
              }}
              onFocus={() => query && setOpen(true)}
              onKeyDown={onKeyDown}
            />
            {searching ? <Loader2 size={16} className="spin company-input-icon" /> : <Search size={16} className="company-input-icon" />}
          </div>

          {showList && (
            <ul className="company-suggestions" id="company-suggestions" role="listbox">
              {results.map((c, i) => (
                <li
                  key={`${c.name}-${c.domain}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? 'active' : ''}
                  onPointerDown={(e) => e.preventDefault()} // keep input focus
                  onClick={() => pick(c)}
                  onMouseEnter={() => setActive(i)}
                >
                  <CompanyLogo src={c.logo} name={c.name} size={32} />
                  <span className="company-suggestion-text">
                    <strong>{c.name}</strong>
                    <span className="muted">{[c.description, c.domain].filter(Boolean).join(' · ')}</span>
                  </span>
                </li>
              ))}
              {!searching && !results.length && (
                <li className="company-suggestions-empty" aria-disabled="true">
                  {lookupError || `No matches. “${query.trim()}” will be saved as typed.`}
                </li>
              )}
            </ul>
          )}
        </div>
      </div>

      {hasInfo && (
        <div className="company-linked">
          <span className="company-linked-text">
            {[f.companyDescription, f.companyIndustry].filter(Boolean).join(' · ') || hostOf(f.companyUrl) || 'Logo added'}
          </span>
          <button
            type="button"
            className="icon-btn small"
            aria-label="Remove company details"
            title="Remove logo and details"
            onClick={() => {
              setF((x) => ({ ...x, ...COMPANY_INFO }));
              setLogoNote('');
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {logoNote && <div className="field-note">{logoNote}</div>}

      <label className="field">
        <span>Company website</span>
        <input
          value={f.companyUrl}
          maxLength={200}
          placeholder="company.com"
          inputMode="url"
          onChange={(e) => setF((x) => ({ ...x, companyUrl: e.target.value }))}
          onBlur={onWebsiteBlur}
        />
      </label>
    </>
  );
}

function RoleForm({ initial, onSave, onDelete, onClose, busy, error }) {
  const [f, setF] = useState(() => ({ ...EMPTY_ROLE, ...initial, skills: (initial?.skills || []).join(', ') }));
  const [current, setCurrent] = useState(!initial?.end);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const urlOk = !f.companyUrl.trim() || normalizeUrl(f.companyUrl);
  const valid = f.role.trim() && f.company.trim() && f.start && (current || f.end) && urlOk;

  return (
    <Modal
      open
      onClose={onClose}
      title={initial?.id ? 'Edit experience' : 'Add experience'}
      className="edit-profile"
      action={
        <button
          className="btn btn-primary btn-sm"
          disabled={!valid || busy}
          onClick={() =>
            onSave({
              id: initial?.id || `exp-${Date.now().toString(36)}`,
              role: f.role.trim(),
              company: f.company.trim(),
              companyLogo: f.companyLogo,
              companyUrl: normalizeUrl(f.companyUrl),
              companyDescription: f.companyDescription,
              companyIndustry: f.companyIndustry,
              type: f.type,
              location: f.location.trim(),
              start: f.start,
              end: current ? '' : f.end,
              description: f.description.trim(),
              skills: f.skills.split(',').map((s) => s.trim()).filter(Boolean),
            })
          }
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
      }
    >
      <div className="edit-scroll">
        <div className="form edit-form">
          <label className="field">
            <span>Title</span>
            <input value={f.role} onChange={set('role')} maxLength={80} placeholder="Backend Developer" />
          </label>
          <CompanyField f={f} setF={setF} />
          {!urlOk && <div className="form-error">Company website should look like company.com or https://company.com</div>}
          <div className="field-pair">
            <label className="field">
              <span>Employment type</span>
              <select className="field-select" value={f.type} onChange={set('type')}>
                {TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Location</span>
              <input value={f.location} onChange={set('location')} maxLength={60} placeholder="Remote" />
            </label>
          </div>
          <label className="toggle-row">
            <span className="row-title">I currently work here</span>
            <input type="checkbox" className="switch" checked={current} onChange={(e) => setCurrent(e.target.checked)} />
          </label>
          <div className="field-pair">
            <label className="field">
              <span>Start</span>
              <input type="month" value={f.start} onChange={set('start')} />
            </label>
            {!current && (
              <label className="field">
                <span>End</span>
                <input type="month" value={f.end} min={f.start} onChange={set('end')} />
              </label>
            )}
          </div>
          <label className="field">
            <span>Description</span>
            <textarea rows={4} value={f.description} onChange={set('description')} maxLength={1000} placeholder="What you built, owned or improved" />
          </label>
          <label className="field">
            <span>Skills</span>
            <input value={f.skills} onChange={set('skills')} placeholder="Node.js, MongoDB, Docker" />
          </label>
          {error && <div className="form-error">{error}</div>}
          {initial?.id && (
            <button className="btn btn-danger-outline" onClick={onDelete} disabled={busy}>
              Delete experience
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function WorkExperience() {
  const { profile, isAdmin, saveProfile } = useApp();
  const [editing, setEditing] = useState(null); // role object, {} for new, or null
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const roles = sortRoles(profile.experience || []);

  const persist = async (next) => {
    setBusy(true);
    setError('');
    try {
      await saveProfile({ experience: next });
      setEditing(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const others = (id) => (profile.experience || []).filter((r) => r.id !== id);

  return (
    <>
      {isAdmin && (
        <div className="list-toolbar toolbar-end">
          <button className="btn btn-outline btn-sm" onClick={() => setEditing({})}>
            <Plus size={16} />
            <span className="btn-gap">Add experience</span>
          </button>
        </div>
      )}
      {!roles.length && <Empty title="No work experience yet" body="Roles and internships will be listed here." />}
      {roles.map((r) => (
        <article key={r.id} className="post experience">
          <div className="post-row">
            <div className="post-gutter">
              {r.companyUrl ? (
                <a href={r.companyUrl} target="_blank" rel="noreferrer" aria-label={`${r.company} website`}>
                  <CompanyLogo src={r.companyLogo} name={r.company} />
                </a>
              ) : (
                <CompanyLogo src={r.companyLogo} name={r.company} />
              )}
            </div>
            <div className="post-main">
              <div className="post-head">
                <div className="post-head-stack">
                  <span className="exp-role">{r.role}</span>
                  <span className="exp-company">
                    {r.companyUrl ? (
                      <a className="exp-company-link" href={r.companyUrl} target="_blank" rel="noreferrer">
                        {r.company}
                      </a>
                    ) : (
                      r.company
                    )}
                    {r.type && <> · {r.type}</>}
                  </span>
                  {(r.companyDescription || r.companyIndustry) && (
                    <span className="exp-company-about">
                      {[r.companyDescription, r.companyIndustry].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </div>
                {isAdmin && (
                  <button className="icon-btn small post-more" aria-label={`Edit ${r.role}`} onClick={() => setEditing(r)}>
                    <Pencil size={16} />
                  </button>
                )}
              </div>
              <div className="exp-meta">
                <span>
                  <CalendarDays size={15} />
                  {monthLabel(r.start)} – {monthLabel(r.end)} · {duration(r.start, r.end)}
                </span>
                {r.location && (
                  <span>
                    <MapPin size={15} />
                    {r.location}
                  </span>
                )}
                {!r.end && <span className="current-chip">Current</span>}
              </div>
              {r.description && <p className="post-text exp-desc">{r.description}</p>}
              {r.skills?.length > 0 && (
                <div className="stack-list exp-skills">
                  {r.skills.map((s) => (
                    <span key={s} className="stack-item">
                      {s}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </article>
      ))}
      {editing && (
        <RoleForm
          initial={editing.id ? editing : null}
          busy={busy}
          error={error}
          onClose={() => {
            setEditing(null);
            setError('');
          }}
          onSave={(role) => persist([...others(role.id), role])}
          onDelete={() => confirm(`Delete “${editing.role}”?`) && persist(others(editing.id))}
        />
      )}
    </>
  );
}

// ---------- About ----------
function AboutBlock({ title, children, action }) {
  return (
    <section className="gh-section about-block">
      <div className="gh-section-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function About({ onEdit }) {
  const { profile, isAdmin } = useApp();
  const [editingContact, setEditingContact] = useState(false);
  const areas = (profile.stack || []).reduce((acc, s) => {
    const key = s.area || 'Other';
    (acc[key] ||= []).push(s.name);
    return acc;
  }, {});
  const current = sortRoles(profile.experience || []).find((r) => !r.end);

  return (
    <>
      <AboutBlock title="About">
        {profile.about ? <p className="about-text">{profile.about}</p> : <p className="muted">Nothing here yet.</p>}
        {isAdmin && (
          <button className="link small-link about-edit" onClick={onEdit}>
            <Pencil size={14} /> Edit in profile
          </button>
        )}
      </AboutBlock>

      <AboutBlock title="At a glance">
        <ul className="facts">
          {profile.status?.label && (
            <li>
              <span className="status-dot" />
              <span>
                <strong>{profile.status.label}</strong>
                {profile.status.detail && <span className="muted"> · {profile.status.detail}</span>}
              </span>
            </li>
          )}
          {current && (
            <li>
              <Briefcase size={18} />
              <span>
                {current.role} at <strong>{current.company}</strong>
              </span>
            </li>
          )}
          {profile.location && (
            <li>
              <MapPin size={18} />
              <span>
                {profile.location}
                <span className="muted"> · local time {formatInTz(new Date().toISOString(), profile.timezone, { timeStyle: 'short' })}</span>
              </span>
            </li>
          )}
          <li>
            <CalendarDays size={18} />
            <span>Joined {new Date(profile.joined).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</span>
          </li>
        </ul>
      </AboutBlock>

      {Object.keys(areas).length > 0 && (
        <AboutBlock title="Skills">
          <div className="skill-groups">
            {Object.entries(areas).map(([area, names]) => (
              <div key={area} className="skill-group">
                <div className="row-meta">{area}</div>
                <div className="stack-list">
                  {names.map((n) => (
                    <span key={n} className="stack-item">
                      {n}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </AboutBlock>
      )}

      <AboutBlock
        title="Contact"
        action={
          isAdmin && (
            <button className="icon-btn small" aria-label="Edit contact" title="Edit contact" onClick={() => setEditingContact(true)}>
              <Pencil size={16} />
            </button>
          )
        }
      >
        <ul className="facts">
          {profile.email && (
            <li>
              <Mail size={18} />
              <a className="link" href={`mailto:${profile.email}`}>
                {profile.email}
              </a>
            </li>
          )}
          {profile.website && (
            <li>
              <Globe size={18} />
              <a className="link" href={profile.websiteUrl} target="_blank" rel="noreferrer">
                {profile.website}
              </a>
            </li>
          )}
          {profile.githubUsername && !(profile.contacts || []).some((c) => c.type === 'github') && (
            <li>
              <Github size={18} />
              <Link className="link" to="/github">
                @{profile.githubUsername} on GitHub
              </Link>
            </li>
          )}
          {(profile.contacts || []).map((c, i) => (
            <ContactItem key={`${c.type}-${i}`} contact={c} />
          ))}
        </ul>
        {isAdmin && !(profile.contacts || []).length && (
          <button className="link small-link about-edit" onClick={() => setEditingContact(true)}>
            <Plus size={14} /> Add LinkedIn, X, WhatsApp…
          </button>
        )}
        <Link to="/messages" className="btn btn-primary about-cta">
          Send a message
        </Link>
      </AboutBlock>
      {editingContact && <ContactEditor open onClose={() => setEditingContact(false)} />}
    </>
  );
}
