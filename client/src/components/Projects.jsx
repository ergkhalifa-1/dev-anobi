import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Github, ImagePlus, Loader2, Pencil, PlayCircle, Plus, X } from 'lucide-react';
import { api } from '../api.js';
import { useApp } from '../state.jsx';
import { Empty, Modal, Spinner } from './ui.jsx';

const MAX_IMAGES = 4;

/** Project statuses (stored values) with their labels; shared by cards, filters and the form. */
export const PROJECT_STATUSES = [
  { value: 'live', label: 'Live', hint: 'Finished and available to use' },
  { value: 'in-progress', label: 'In Progress', hint: 'Still being built' },
];
const LEGACY = { shipped: 'live', building: 'in-progress', paused: 'in-progress' };
/** Status value, converting the old building/shipped/paused names. */
export const projectStatus = (p) => LEGACY[p?.status] || (p?.status === 'live' ? 'live' : 'in-progress');

/** "Live" / "In Progress" pill. `overlay` is the variant drawn on top of a picture. */
export function StatusBadge({ project, overlay = false }) {
  const value = projectStatus(project);
  const { label } = PROJECT_STATUSES.find((s) => s.value === value);
  return (
    <span className={`status-badge status-${value} ${overlay ? 'overlay' : ''}`}>
      <span className="status-badge-dot" aria-hidden="true" />
      {label}
    </span>
  );
}

/** YouTube / Vimeo / Loom page link -> embeddable player URL ('' if unsupported). */
export function videoEmbed(url = '') {
  let m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/i);
  if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}`;
  m = url.match(/vimeo\.com\/(\d+)/i);
  if (m) return `https://player.vimeo.com/video/${m[1]}`;
  m = url.match(/loom\.com\/(?:share|embed)\/([\w-]+)/i);
  if (m) return `https://www.loom.com/embed/${m[1]}`;
  return '';
}

const hasDemo = (p) => Boolean(p.images?.length || p.demoVideo || p.image);
const projectLink = (p) => p.liveUrl || p.repoUrl || '';
const hostOf = (url) => url.replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];

/**
 * A picture that adapts to whatever space it's given. If its shape is close to
 * the space, it fills it (cover). Otherwise it's shown whole (contain) over a
 * blurred copy of itself, so tall phone screenshots or square logos aren't
 * cropped and there are no empty bars.
 */
export function FitImage({ src, alt = '' }) {
  const [fill, setFill] = useState(false);
  const onLoad = (e) => {
    const img = e.currentTarget;
    const box = img.parentElement.getBoundingClientRect();
    if (!img.naturalWidth || !box.width || !box.height) return;
    const ratio = img.naturalWidth / img.naturalHeight / (box.width / box.height);
    setFill(ratio > 0.85 && ratio < 1.18); // within ~15%: cropping is barely noticeable
  };
  return (
    <span className={`fit-img ${fill ? 'fill' : ''}`}>
      <img className="fit-bg" src={src} alt="" aria-hidden="true" loading="lazy" />
      <img className="fit-fg" src={src} alt={alt} loading="lazy" onLoad={onLoad} />
    </span>
  );
}

/**
 * Project as an X-style link card: demo pictures (or name placeholder), then
 * host, title and summary. The whole card opens the live link (or the repo).
 * 1 picture fills the card; 2–4 are laid out like an X photo grid.
 */
export function ProjectCard({ project }) {
  const link = projectLink(project);
  const pictures = (project.images?.length ? project.images : project.image ? [project.image] : []).slice(0, 4);
  const Tag = link ? 'a' : 'div';
  const linkProps = link ? { href: link, target: '_blank', rel: 'noreferrer', onClick: (e) => e.stopPropagation() } : {};
  return (
    <Tag className={`embed project-embed ${link ? '' : 'no-link'}`} {...linkProps}>
      <div className={`embed-media ${pictures.length > 1 ? `embed-grid count-${pictures.length}` : ''}`}>
        {pictures.length ? (
          pictures.map((src) => (
            <span key={src} className="embed-cell">
              <FitImage src={src} alt={`${project.name} screenshot`} />
            </span>
          ))
        ) : (
          <div className="embed-placeholder">
            <span className="embed-placeholder-name">{project.name}</span>
            <span className="embed-placeholder-stack">{project.stack?.join(' · ')}</span>
          </div>
        )}
        <StatusBadge project={project} overlay />
        {project.demoVideo && <PlayCircle size={44} className="embed-play" aria-hidden="true" />}
      </div>
      <div className="embed-body">
        {link && (
          <div className="embed-host">
            <ExternalLink size={13} /> {hostOf(link)}
          </div>
        )}
        <div className="embed-title">{project.name}</div>
        <div className="embed-desc">{project.summary}</div>
      </div>
    </Tag>
  );
}

/** A project in a list: meta line, link card, then Demo / Live demo / Repository. */
export function ProjectRow({ project, onEdit, onDemo }) {
  return (
    <article className="project-row">
      <div className="project-row-head">
        <div className="project-row-meta">
          <StatusBadge project={project} />
          <span className="row-meta">
            {project.stack?.join(' · ')}
            {project.featured && <>{project.stack?.length ? ' · ' : ''}Featured</>}
          </span>
        </div>
        {onEdit && (
          <button className="icon-btn small project-edit" aria-label={`Edit ${project.name}`} onClick={() => onEdit(project)}>
            <Pencil size={16} />
          </button>
        )}
      </div>
      <ProjectCard project={project} />
      <div className="project-row-links">
        {hasDemo(project) && onDemo && (
          <button className="btn btn-outline btn-sm demo-btn" onClick={() => onDemo(project)}>
            <PlayCircle size={16} /> Demo
          </button>
        )}
        {project.liveUrl && (
          <a className="link" href={project.liveUrl} target="_blank" rel="noreferrer">
            <ExternalLink size={16} /> Live demo
          </a>
        )}
        {project.repoUrl && (
          <a className="link" href={project.repoUrl} target="_blank" rel="noreferrer">
            <Github size={16} /> Repository
          </a>
        )}
      </div>
    </article>
  );
}

/** Video, screenshots and links for one project. */
function DemoModal({ project, onClose }) {
  const [zoom, setZoom] = useState(null);
  const embed = videoEmbed(project.demoVideo);
  const images = project.images?.length ? project.images : project.image ? [project.image] : [];

  return (
    <Modal open onClose={onClose} title={`${project.name} demo`} className="edit-profile demo-modal">
      <div className="edit-scroll demo-body">
        {embed && (
          <div className="demo-video">
            <iframe
              src={embed}
              title={`${project.name} demo video`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        )}
        {images.length > 0 && (
          <div className={`demo-gallery count-${images.length}`}>
            {images.map((src) => (
              <button key={src} onClick={() => setZoom(src)} aria-label="Enlarge picture">
                <img src={src} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        )}
        <div className="demo-status">
          <StatusBadge project={project} />
          <span className="muted">{PROJECT_STATUSES.find((s) => s.value === projectStatus(project)).hint}</span>
        </div>
        <p className="demo-summary">{project.summary}</p>
        <div className="demo-actions">
          {project.liveUrl && (
            <a className="btn btn-primary" href={project.liveUrl} target="_blank" rel="noreferrer">
              <ExternalLink size={16} /> <span className="btn-gap">Open live demo</span>
            </a>
          )}
          {project.repoUrl && (
            <a className="btn btn-outline" href={project.repoUrl} target="_blank" rel="noreferrer">
              <Github size={16} /> <span className="btn-gap">Repository</span>
            </a>
          )}
        </div>
      </div>
      {zoom && (
        <div className="lightbox" role="dialog" aria-label="Picture" onClick={() => setZoom(null)}>
          <button className="icon-btn lightbox-close" aria-label="Close">
            <X size={20} />
          </button>
          <img src={zoom} alt="" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </Modal>
  );
}

const normalizeUrl = (v) => {
  const s = v.trim();
  return !s || /^https?:\/\//i.test(s) ? s : `https://${s}`;
};

/** Add / edit a project (admin). */
function ProjectForm({ initial, onClose, onSaved, onDeleted }) {
  const [f, setF] = useState(() => ({
    name: initial?.name || '',
    summary: initial?.summary || '',
    stack: (initial?.stack || []).join(', '),
    status: initial ? projectStatus(initial) : 'in-progress',
    liveUrl: initial?.liveUrl || '',
    repoUrl: initial?.repoUrl || '',
    demoVideo: initial?.demoVideo || '',
    images: initial?.images || [],
    featured: Boolean(initial?.featured),
  }));
  const isNew = !initial?._id;
  const [share, setShare] = useState(true); // new projects: also post a card to the timeline
  const { refreshFeed, reloadProfile } = useApp();
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const videoOk = !f.demoVideo.trim() || videoEmbed(f.demoVideo);
  const valid = f.name.trim() && f.summary.trim() && videoOk && !uploading;

  const addImages = async (files) => {
    const room = MAX_IMAGES - f.images.length;
    const list = [...files].slice(0, room);
    if (files.length > room) setError(`Up to ${MAX_IMAGES} pictures per project.`);
    for (const file of list) {
      if (file.size > 5 * 1024 * 1024) {
        setError('Pictures must be 5 MB or smaller.');
        continue;
      }
      setUploading((n) => n + 1);
      try {
        const { url } = await api.uploadImage(file);
        setF((x) => ({ ...x, images: [...x.images, url].slice(0, MAX_IMAGES) }));
      } catch (err) {
        setError(err.message);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const save = async () => {
    setBusy(true);
    setError('');
    const body = {
      name: f.name.trim(),
      summary: f.summary.trim(),
      stack: f.stack.split(',').map((s) => s.trim()).filter(Boolean),
      status: f.status,
      liveUrl: normalizeUrl(f.liveUrl),
      repoUrl: normalizeUrl(f.repoUrl),
      demoVideo: f.demoVideo.trim(),
      images: f.images,
      featured: f.featured,
    };
    try {
      const saved = isNew ? await api.createProject(body) : await api.updateProject(initial._id, body);
      if (isNew && share) {
        // The project itself is saved; a failed announcement shouldn't undo that.
        await api
          .createPost({ kind: 'project', text: `New project: ${saved.name} 🚀`, project: saved._id })
          .then(() => refreshFeed?.())
          .catch(() => {});
      }
      reloadProfile?.(); // the server may have added new technologies to the tech stack
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!confirm(`Delete “${initial.name}”?`)) return;
    setBusy(true);
    try {
      await api.deleteProject(initial._id);
      reloadProfile?.(); // project count on the profile
      onDeleted(initial._id);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={initial?._id ? 'Edit project' : 'Add project'}
      className="edit-profile"
      action={
        <button className="btn btn-primary btn-sm" disabled={!valid || busy} onClick={save}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      }
    >
      <div className="edit-scroll">
        <div className="form edit-form">
          <label className="field">
            <span>Project name</span>
            <input value={f.name} onChange={set('name')} maxLength={80} placeholder="ChainLedger" />
          </label>
          <label className="field">
            <span>Summary</span>
            <textarea rows={3} value={f.summary} onChange={set('summary')} maxLength={280} placeholder="What it does and what you built" />
          </label>
          <label className="field">
            <span>Tech stack</span>
            <input value={f.stack} onChange={set('stack')} placeholder="React, Node.js, MongoDB" />
          </label>

          <fieldset className="status-picker">
            <legend>Project status</legend>
            <div className="status-options" role="radiogroup">
              {PROJECT_STATUSES.map((s) => (
                <label key={s.value} className={`status-option status-${s.value} ${f.status === s.value ? 'selected' : ''}`}>
                  <input
                    type="radio"
                    name="project-status"
                    value={s.value}
                    checked={f.status === s.value}
                    onChange={() => setF((x) => ({ ...x, status: s.value }))}
                  />
                  <span className="status-badge-dot" aria-hidden="true" />
                  <span>
                    <span className="status-option-label">{s.label}</span>
                    <span className="status-option-hint">{s.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className="field">
            <span>{f.status === 'live' ? 'Live project link (optional)' : 'Preview link (optional)'}</span>
            <input value={f.liveUrl} onChange={set('liveUrl')} maxLength={300} inputMode="url" placeholder="myapp.vercel.app" />
          </label>
          <label className="field">
            <span>Repository link</span>
            <input value={f.repoUrl} onChange={set('repoUrl')} maxLength={300} inputMode="url" placeholder="github.com/you/project" />
          </label>
          <label className="field">
            <span>Demo video (YouTube, Vimeo or Loom)</span>
            <input value={f.demoVideo} onChange={set('demoVideo')} maxLength={300} inputMode="url" placeholder="https://youtu.be/…" />
          </label>
          {!videoOk && <div className="form-error">Paste a YouTube, Vimeo or Loom link for the demo video.</div>}

          <div className="demo-picker">
            <div className="demo-picker-head">
              <span>Demo pictures</span>
              <span className="muted">
                {f.images.length} / {MAX_IMAGES}
              </span>
            </div>
            <div className="demo-thumbs">
              {f.images.map((src) => (
                <div key={src} className="demo-thumb">
                  <img src={src} alt="" />
                  <button
                    className="icon-btn small demo-thumb-remove"
                    aria-label="Remove picture"
                    onClick={() => setF((x) => ({ ...x, images: x.images.filter((i) => i !== src) }))}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
              {Array.from({ length: uploading }, (_, i) => (
                <div key={`up-${i}`} className="demo-thumb demo-thumb-busy">
                  <Loader2 size={20} className="spin" />
                </div>
              ))}
              {f.images.length + uploading < MAX_IMAGES && (
                <button className="demo-thumb demo-thumb-add" onClick={() => fileRef.current?.click()} aria-label="Add demo pictures">
                  <ImagePlus size={22} />
                </button>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              multiple
              hidden
              onChange={(e) => {
                addImages(e.target.files || []);
                e.target.value = '';
              }}
            />
          </div>

          <label className="toggle-row">
            <span className="row-title">Featured (shown first and in the sidebar)</span>
            <input
              type="checkbox"
              className="switch"
              checked={f.featured}
              onChange={(e) => setF((x) => ({ ...x, featured: e.target.checked }))}
            />
          </label>

          {isNew && (
            <label className="toggle-row">
              <span className="row-title">Share on timeline (posts the project card to your feed)</span>
              <input type="checkbox" className="switch" checked={share} onChange={(e) => setShare(e.target.checked)} />
            </label>
          )}

          {error && <div className="form-error">{error}</div>}
          {initial?._id && (
            <button className="btn btn-danger-outline" onClick={remove} disabled={busy}>
              Delete project
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

/**
 * Project list used on Home, the profile and Explore. Admins get an
 * "Add project" button and an edit pencil on each row.
 */
export default function ProjectList({ filter, emptyTitle = 'No projects yet', emptyBody = 'Projects will show up here.' }) {
  const { isAdmin, feedVersion } = useApp();
  const [projects, setProjects] = useState(null);
  const [editing, setEditing] = useState(null); // project, {} for new, or null
  const [demo, setDemo] = useState(null);

  // Refetches when the API comes back after a restart (feedVersion bumps).
  useEffect(() => {
    let alive = true;
    api.projects().then((list) => alive && setProjects(list));
    return () => {
      alive = false;
    };
  }, [feedVersion]);

  const sortList = (list) =>
    [...list].sort((a, b) => Number(b.featured) - Number(a.featured) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  const shown = (projects || []).filter((p) => !filter || filter(p));

  return (
    <>
      {isAdmin && (
        <div className="list-toolbar toolbar-end">
          <button className="btn btn-outline btn-sm" onClick={() => setEditing({})}>
            <Plus size={16} />
            <span className="btn-gap">Add project</span>
          </button>
        </div>
      )}
      {!projects ? (
        <Spinner />
      ) : shown.length ? (
        shown.map((p) => (
          <ProjectRow key={p._id} project={p} onDemo={setDemo} onEdit={isAdmin ? setEditing : undefined} />
        ))
      ) : (
        <Empty title={emptyTitle} body={emptyBody} />
      )}

      {editing && (
        <ProjectForm
          initial={editing._id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setProjects((list) => sortList([...(list || []).filter((p) => p._id !== saved._id), saved]));
            setEditing(null);
          }}
          onDeleted={(id) => {
            setProjects((list) => (list || []).filter((p) => p._id !== id));
            setEditing(null);
          }}
        />
      )}
      {demo && <DemoModal project={demo} onClose={() => setDemo(null)} />}
    </>
  );
}
