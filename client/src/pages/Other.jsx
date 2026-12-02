import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Heart, Reply, Rocket, Star, Trash2 } from 'lucide-react';
import { api, isOffline } from '../api.js';
import { useApp, useProfile } from '../state.jsx';
import { Avatar, Empty, PageHeader, Spinner, Tabs, relTime } from '../components/ui.jsx';
import Post from '../components/Post.jsx';

export function Notifications() {
  const profile = useProfile();
  const [tab, setTab] = useState('All');
  const [posts, setPosts] = useState(null);
  useEffect(() => {
    api.posts().then(setPosts);
  }, []);
  // Derived notifications: recent comments and milestone posts.
  const items = (posts || [])
    .flatMap((p) => [
      ...(p.comments || [])
        .filter((c) => !c.isOwner)
        .map((c) => ({ id: c._id, icon: Heart, kind: 'mention', who: c.authorName, text: `replied: "${c.text}"`, at: c.createdAt, post: p.id })),
      ...(p.kind === 'project' ? [{ id: `n-${p.id}`, icon: Rocket, kind: 'all', who: profile.name, text: `posted a project update: ${p.project?.name}`, at: p.createdAt, post: p.id }] : []),
      ...(p.likeCount >= 50 ? [{ id: `l-${p.id}`, icon: Star, kind: 'all', who: `${p.likeCount} people`, text: 'liked a post', at: p.createdAt, post: p.id }] : []),
    ])
    .filter((n) => tab === 'All' || n.kind === 'mention')
    .sort((a, b) => new Date(b.at) - new Date(a.at));
  const navigate = useNavigate();

  return (
    <>
      <PageHeader title="Notifications">
        <Tabs tabs={['All', 'Mentions']} active={tab} onChange={setTab} />
      </PageHeader>
      {!posts ? (
        <Spinner />
      ) : !items.length ? (
        <Empty title="Nothing to see here yet" body="Replies and milestones show up here." />
      ) : (
        items.map((n) => (
          <article key={n.id} className="post notification" onClick={() => navigate(`/post/${n.post}`)}>
            <div className="post-row">
              <div className="post-gutter notif-icon">
                <n.icon size={28} />
              </div>
              <div className="post-main">
                <Avatar name={n.who} src={null} size={32} />
                <div className="notif-text">
                  <strong>{n.who}</strong> {n.text}
                  <span className="post-handle"> · {relTime(n.at)}</span>
                </div>
              </div>
            </div>
          </article>
        ))
      )}
    </>
  );
}

/** Visitors: contact form. Admin: the inbox of messages visitors sent. */
export function Messages() {
  const { isAdmin, authReady } = useApp();
  if (!authReady) return <Spinner />;
  return isAdmin ? <Inbox /> : <ContactForm />;
}

function Inbox() {
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('All');

  useEffect(() => {
    api
      .messages()
      .then(setMessages)
      .catch((err) => setError(err.message));
  }, []);

  const update = (id, patch) => setMessages((list) => list.map((m) => (m._id === id ? { ...m, ...patch } : m)));
  const toggleRead = async (m) => {
    update(m._id, { read: !m.read });
    await api.markMessage(m._id, !m.read).catch(() => update(m._id, { read: m.read }));
  };
  const remove = async (m) => {
    if (!confirm(`Delete the message from ${m.name}?`)) return;
    await api.deleteMessage(m._id);
    setMessages((list) => list.filter((x) => x._id !== m._id));
  };

  const unread = (messages || []).filter((m) => !m.read).length;
  const shown = (messages || []).filter((m) => tab === 'All' || !m.read);
  const replyHref = (m) => `mailto:${m.email}?subject=${encodeURIComponent('Re: your message')}`;

  return (
    <>
      <PageHeader title="Messages" subtitle={messages ? `${unread} unread` : ''}>
        <Tabs tabs={['All', 'Unread']} active={tab} onChange={setTab} />
      </PageHeader>
      {error ? (
        <div className="notice notice-error inbox-error">{error}</div>
      ) : !messages ? (
        <Spinner />
      ) : !shown.length ? (
        <Empty title={tab === 'Unread' ? 'All caught up' : 'No messages yet'} body="Messages from your contact form arrive here." />
      ) : (
        shown.map((m) => (
          <article key={m._id} className={`post inbox-item ${m.read ? '' : 'unread'}`}>
            <div className="post-row">
              <div className="post-gutter">
                <Avatar name={m.name} src={null} />
              </div>
              <div className="post-main">
                <div className="post-head-line">
                  <span className="post-name">{m.name}</span>
                  <a className="post-handle link" href={replyHref(m)}>
                    {m.email}
                  </a>
                  <span className="post-time"> · {relTime(m.createdAt)}</span>
                </div>
                <p className="post-text inbox-body">{m.body}</p>
                <div className="inbox-actions">
                  <a className="btn btn-primary btn-sm" href={replyHref(m)}>
                    <Reply size={15} /> <span className="btn-gap">Reply</span>
                  </a>
                  <button className="btn btn-outline btn-sm" onClick={() => toggleRead(m)}>
                    {m.read ? 'Mark unread' : 'Mark read'}
                  </button>
                  <button className="icon-btn small" aria-label="Delete message" onClick={() => remove(m)}>
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </div>
          </article>
        ))
      )}
    </>
  );
}

function ContactForm() {
  const profile = useProfile();
  const [form, setForm] = useState({ name: '', email: '', body: '' });
  const [state, setState] = useState({ status: 'idle', error: '' });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const send = async (e) => {
    e.preventDefault();
    setState({ status: 'sending', error: '' });
    try {
      await api.contact(form);
      setState({ status: 'sent', error: '' });
      setForm({ name: '', email: '', body: '' });
    } catch (err) {
      setState({
        status: 'idle',
        error: err.status ? err.message : `Couldn't reach the server. Email ${profile.email} instead.`,
      });
    }
  };

  return (
    <>
      <PageHeader title="Messages" />
      <div className="dm-head">
        <Avatar size={64} />
        <div className="profile-name">{profile.name}</div>
        <div className="post-handle">@{profile.handle}</div>
        <p className="muted">Usually replies within a day. Messages go straight to my inbox.</p>
      </div>
      <form className="form" onSubmit={send}>
        <label className="field">
          <span>Name</span>
          <input required maxLength={80} value={form.name} onChange={set('name')} />
        </label>
        <label className="field">
          <span>Email</span>
          <input required type="email" maxLength={120} value={form.email} onChange={set('email')} />
        </label>
        <label className="field">
          <span>Message</span>
          <textarea required rows={5} maxLength={2000} value={form.body} onChange={set('body')} />
        </label>
        {state.error && <div className="form-error">{state.error}</div>}
        {state.status === 'sent' && <div className="form-ok">Message sent. Thanks for reaching out!</div>}
        <button className="btn btn-primary btn-block" disabled={state.status === 'sending'}>
          {state.status === 'sending' ? 'Sending…' : 'Send message'}
        </button>
      </form>
    </>
  );
}

export function Bookmarks() {
  const profile = useProfile();
  const { bookmarks } = useApp();
  const [posts, setPosts] = useState(null);
  useEffect(() => {
    api.posts().then(setPosts);
  }, []);
  const saved = (posts || []).filter((p) => bookmarks.includes(p.id));
  return (
    <>
      <PageHeader title="Bookmarks" subtitle={`@${profile.handle}`} />
      {!posts ? (
        <Spinner />
      ) : saved.length ? (
        saved.map((p) => <Post key={p.id} post={p} />)
      ) : (
        <Empty title="Save posts for later" body="Bookmark posts to easily find them again in the future." />
      )}
    </>
  );
}

export function Login() {
  const { login, isAdmin } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needCode, setNeedCode] = useState(false); // step 2: authenticator code
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Keep this page out of search results (it isn't linked from the site either).
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  // Back to the admin page that sent us here, or the dashboard.
  useEffect(() => {
    const from = location.state?.from;
    // Same-site paths only: no "//host", "/\host" or control characters (open-redirect tricks).
    const safe = typeof from === 'string' && /^\/(?![/\\])[^\\\s]*$/.test(from);
    if (isAdmin) navigate(safe ? from : '/admin', { replace: true });
  }, [isAdmin, navigate, location.state]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await login(email, password, needCode ? code : undefined);
      if (result?.mfaRequired) setNeedCode(true);
    } catch (err) {
      setError(err.status ? err.message : 'The API is not running. Start the server to sign in.');
      if (needCode) setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader back title="Admin sign in" />
      <form className="form login-form" onSubmit={submit} autoComplete="on">
        <h2 className="login-title">{needCode ? 'Two-factor check' : 'Sign in to DevX'}</h2>
        {isOffline() && <div className="form-error">Offline mode: the API isn't reachable, so sign-in won't work.</div>}
        {!needCode ? (
          <>
            <label className="field">
              <span>Email</span>
              <input type="email" required maxLength={120} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
            </label>
            <label className="field">
              <span>Password</span>
              <input type="password" required maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </label>
          </>
        ) : (
          <>
            <p className="muted">Open your authenticator app and enter the 6-digit code for DevX Portfolio. No phone? Use one of your backup codes.</p>
            <label className="field">
              <span>Code</span>
              <input
                required
                autoFocus
                maxLength={12}
                inputMode="text"
                autoComplete="one-time-code"
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
          </>
        )}
        {error && <div className="form-error">{error}</div>}
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>
          {busy ? 'Checking…' : needCode ? 'Verify' : 'Sign in'}
        </button>
        {needCode && (
          <button
            type="button"
            className="link small-link"
            onClick={() => {
              setNeedCode(false);
              setCode('');
              setError('');
            }}
          >
            Back
          </button>
        )}
      </form>
    </>
  );
}

export function NotFound() {
  return (
    <>
      <PageHeader back title="Not found" />
      <Empty title="This page doesn't exist" body="Try searching for something else." />
    </>
  );
}
