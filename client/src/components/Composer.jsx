import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Code2, Globe2, Image as ImageIcon, ListChecks, Smile, X } from 'lucide-react';
import { api } from '../api.js';
import { useApp } from '../state.jsx';
import { Avatar } from './ui.jsx';

const MAX = 280;
const MAX_IMAGES = 4;
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const KINDS = [
  ['post', 'Post'],
  ['project', 'Project update'],
  ['lesson', 'Lesson'],
  ['announcement', 'Announcement'],
];

/** Post composer. Visitors see it too; submitting asks them to sign in. */
export default function Composer({ inModal = false, onPosted, placeholder = "What's happening?", replyTo }) {
  const { isAdmin, refreshFeed } = useApp();
  const navigate = useNavigate();
  const fileInput = useRef(null);
  const [text, setText] = useState('');
  const [kind, setKind] = useState('post');
  const [authorName, setAuthorName] = useState('');
  // Each attachment: { id, preview (object URL), url (once uploaded), error }
  const [images, setImages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [focused, setFocused] = useState(inModal);

  const canAttach = !replyTo && isAdmin;
  const uploading = images.some((i) => !i.url && !i.error);
  const remaining = MAX - text.length;
  const hasContent = text.trim().length > 0 || images.some((i) => i.url);
  const canSubmit = hasContent && remaining >= 0 && !busy && !uploading;

  const addFiles = (files) => {
    setError('');
    const room = MAX_IMAGES - images.length;
    const picked = [...files].filter((f) => f.type.startsWith('image/'));
    if (!picked.length) return;
    if (picked.length > room) setError(`You can add up to ${MAX_IMAGES} pictures per post.`);
    for (const file of picked.slice(0, room)) {
      if (!ACCEPT.includes(file.type)) {
        setError('Use JPEG, PNG, GIF or WebP pictures.');
        continue;
      }
      if (file.size > MAX_BYTES) {
        setError(`${file.name} is larger than 5 MB.`);
        continue;
      }
      const id = `${Date.now()}-${Math.random()}`;
      setImages((list) => [...list, { id, preview: URL.createObjectURL(file) }]);
      api
        .uploadImage(file)
        .then(({ url }) => setImages((list) => list.map((i) => (i.id === id ? { ...i, url } : i))))
        .catch((err) => setImages((list) => list.map((i) => (i.id === id ? { ...i, error: err.message } : i))));
    }
    setFocused(true);
  };

  const removeImage = (id) =>
    setImages((list) => {
      const gone = list.find((i) => i.id === id);
      if (gone) URL.revokeObjectURL(gone.preview);
      return list.filter((i) => i.id !== id);
    });

  const submit = async () => {
    if (!canSubmit) return;
    setError('');
    if (!replyTo && !isAdmin) {
      navigate('/login');
      return;
    }
    setBusy(true);
    try {
      const result = replyTo
        ? await api.comment(replyTo, authorName.trim(), text.trim())
        : await api.createPost({
            kind,
            text: text.trim(),
            images: images.filter((i) => i.url).map((i) => i.url),
            tags: (text.match(/#(\w+)/g) || []).map((t) => t.slice(1)),
          });
      setText('');
      images.forEach((i) => URL.revokeObjectURL(i.preview));
      setImages([]);
      onPosted?.(result);
      if (!replyTo) refreshFeed();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Progress ring, like the character counter on X.
  const r = 9;
  const circ = 2 * Math.PI * r;
  const pct = Math.min(text.length / MAX, 1);

  return (
    <div className={`composer ${inModal ? 'in-modal' : ''}`}>
      <div className="post-gutter">
        <Avatar />
      </div>
      <div className="composer-main">
        {focused && !replyTo && isAdmin && (
          <select className="audience" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Post type">
            {KINDS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        )}
        {replyTo && focused && (
          <input
            className="composer-name"
            placeholder="Your name"
            value={authorName}
            maxLength={50}
            onChange={(e) => setAuthorName(e.target.value)}
          />
        )}
        <textarea
          className="composer-input"
          placeholder={placeholder}
          value={text}
          rows={inModal ? 4 : 1}
          onFocus={() => setFocused(true)}
          onChange={(e) => {
            setText(e.target.value);
            e.target.style.height = 'auto';
            e.target.style.height = `${e.target.scrollHeight}px`;
          }}
          onPaste={(e) => {
            if (!canAttach) return;
            const files = [...e.clipboardData.files];
            if (files.length) {
              e.preventDefault();
              addFiles(files);
            }
          }}
          onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && submit()}
          aria-label={placeholder}
        />

        {images.length > 0 && (
          <div className={`composer-media count-${images.length}`}>
            {images.map((img) => (
              <div key={img.id} className={`composer-thumb ${img.error ? 'failed' : ''}`}>
                <img src={img.preview} alt="" />
                {!img.url && !img.error && (
                  <span className="thumb-overlay">
                    <span className="spinner" aria-label="Uploading" />
                  </span>
                )}
                {img.error && <span className="thumb-overlay thumb-error">{img.error}</span>}
                <button className="thumb-remove" onClick={() => removeImage(img.id)} aria-label="Remove picture">
                  <X size={18} />
                </button>
              </div>
            ))}
          </div>
        )}

        {focused && !replyTo && (
          <div className="composer-reply-setting">
            <Globe2 size={14} /> Everyone can reply
          </div>
        )}
        {error && <div className="form-error">{error}</div>}
        <div className="composer-bar">
          <div className="composer-tools">
            {!replyTo && (
              <>
                <input
                  ref={fileInput}
                  type="file"
                  accept={ACCEPT.join(',')}
                  multiple
                  hidden
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button
                  className="icon-btn accent small"
                  type="button"
                  aria-label="Add pictures"
                  title={isAdmin ? 'Add pictures' : 'Sign in as admin to add pictures'}
                  disabled={!canAttach || images.length >= MAX_IMAGES}
                  onClick={() => fileInput.current?.click()}
                >
                  <ImageIcon size={20} />
                </button>
                {[Code2, ListChecks, Smile].map((Icon, i) => (
                  <button key={i} className="icon-btn accent small" type="button" aria-label="Coming soon" disabled>
                    <Icon size={20} />
                  </button>
                ))}
              </>
            )}
          </div>
          <div className="composer-submit">
            {text.length > 0 && (
              <svg width="22" height="22" viewBox="0 0 22 22" className={`ring ${remaining < 20 ? 'warn' : ''} ${remaining < 0 ? 'over' : ''}`}>
                <circle cx="11" cy="11" r={r} className="ring-track" />
                <circle
                  cx="11"
                  cy="11"
                  r={r}
                  className="ring-fill"
                  strokeDasharray={circ}
                  strokeDashoffset={circ * (1 - pct)}
                  transform="rotate(-90 11 11)"
                />
              </svg>
            )}
            <button className="btn btn-primary" disabled={!canSubmit} onClick={submit}>
              {replyTo ? 'Reply' : 'Post'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
