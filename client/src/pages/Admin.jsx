import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Briefcase, Check, Copy, Download, FolderGit2, Layers, LogOut, Mail, MessageSquareText, Plus, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { api } from '../api.js';
import { useApp } from '../state.jsx';
import { PageHeader, Spinner, Tabs, formatInTz, relTime } from '../components/ui.jsx';
import EditProfile from '../components/EditProfile.jsx';
import ProjectList, { projectStatus } from '../components/Projects.jsx';
import { WorkExperience } from '../components/ProfileSections.jsx';

function StatusRow({ ok, label, detail }) {
  return (
    <div className="status-line">
      <span className={`status-icon ${ok ? 'ok' : 'missing'}`}>{ok ? <Check size={14} /> : <X size={14} />}</span>
      <span>
        <span className="row-title">{label}</span>
        {detail && <span className="row-sub">{detail}</span>}
      </span>
    </div>
  );
}

function GitHubSettings() {
  const { profile, saveProfile } = useApp();
  const [settings, setSettings] = useState(null);
  const [username, setUsername] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const s = await api.githubSettings();
      setSettings(s);
      return s;
    } catch (err) {
      setMessage({ type: 'error', text: err.status ? err.message : 'Couldn’t reach the API.' });
      return null;
    }
  }, []);

  useEffect(() => {
    load().then((s) => s && setUsername(s.username));
  }, [load]);

  // Poll while a sync is running.
  useEffect(() => {
    if (!settings?.sync.syncing) return undefined;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [settings?.sync.syncing, load]);

  if (!settings) return message.text ? <div className="notice notice-error">{message.text}</div> : <Spinner />;

  const save = async (body, okText) => {
    setBusy(true);
    setMessage({ type: '', text: '' });
    try {
      await api.updateGithubSettings(body);
      if ('username' in body && body.username !== profile.githubUsername) {
        await saveProfile({ githubUsername: body.username }).catch(() => {});
      }
      setMessage({ type: 'ok', text: okText });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const syncNow = async () => {
    setMessage({ type: '', text: '' });
    try {
      await api.githubSync();
      setSettings((s) => ({ ...s, sync: { ...s.sync, syncing: true } }));
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  };

  const base = settings.publicUrl || window.location.origin;
  const webhookUrl = `${base.replace(/\/$/, '')}${settings.webhookPath}`;
  const usernameChanged = username.trim() !== settings.username;

  return (
    <>
      <section className="settings-section">
        <h2 className="settings-title">GitHub account</h2>
        <p className="muted settings-help">
          Your public repositories and commits sync automatically. Changing the username clears the previous account’s data.
        </p>
        <div className="inline-form">
          <label className="field grow">
            <span>GitHub username</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="your-github-username" maxLength={39} />
          </label>
          <button
            className="btn btn-primary"
            disabled={busy || !usernameChanged}
            onClick={() => save({ username: username.trim() }, 'Saved. Syncing your GitHub activity…')}
          >
            {settings.username ? 'Save' : 'Connect'}
          </button>
        </div>

        <label className={`toggle-row ${settings.tokenConfigured ? '' : 'disabled'}`}>
          <span>
            <span className="row-title">Include private repositories</span>
            <span className="row-sub">
              {settings.tokenConfigured
                ? 'Only repositories your token was explicitly granted. Turning this off removes private data.'
                : 'Requires GITHUB_TOKEN in server/.env (fine-grained, read-only, selected repositories).'}
            </span>
          </span>
          <input
            type="checkbox"
            className="switch"
            checked={settings.includePrivate}
            disabled={!settings.tokenConfigured || busy}
            onChange={(e) => save({ includePrivate: e.target.checked }, e.target.checked ? 'Private repositories enabled.' : 'Private repositories removed.')}
          />
        </label>
        {message.text && <div className={message.type === 'error' ? 'form-error' : 'form-ok'}>{message.text}</div>}
      </section>

      <section className="settings-section">
        <h2 className="settings-title">Sync status</h2>
        <StatusRow
          ok={!settings.sync.lastSyncError && Boolean(settings.sync.lastSyncAt)}
          label={settings.sync.syncing ? 'Syncing now…' : settings.sync.lastSyncAt ? `Last synced ${relTime(settings.sync.lastSyncAt)} ago` : 'Not synced yet'}
          detail={
            settings.sync.lastSyncError
              ? `Error: ${settings.sync.lastSyncError}`
              : settings.sync.lastSyncAt
                ? formatInTz(settings.sync.lastSyncAt, settings.timezone)
                : undefined
          }
        />
        <StatusRow
          ok={Boolean(settings.sync.lastWebhookAt)}
          label={settings.sync.lastWebhookAt ? `Last push received ${relTime(settings.sync.lastWebhookAt)} ago` : 'No webhook push received yet'}
          detail={`Automatic reconciliation every ${settings.syncIntervalMinutes} minutes catches anything missed.`}
        />
        <button className="btn btn-outline" onClick={syncNow} disabled={settings.sync.syncing || !settings.username}>
          <RefreshCw size={16} className={settings.sync.syncing ? 'spin' : ''} />
          <span className="btn-gap">Sync now</span>
        </button>
      </section>

      <section className="settings-section">
        <h2 className="settings-title">Server credentials</h2>
        <p className="muted settings-help">Secrets live only in server/.env and are never sent to the browser.</p>
        <StatusRow
          ok={settings.tokenConfigured}
          label="GITHUB_TOKEN"
          detail={settings.tokenConfigured ? 'Configured: higher rate limits, languages, contribution calendar.' : 'Optional. Without it: public data only, 60 requests/hour.'}
        />
        <StatusRow
          ok={settings.webhookSecretConfigured}
          label="GITHUB_WEBHOOK_SECRET"
          detail={settings.webhookSecretConfigured ? 'Configured: webhook signatures are verified.' : 'Required for real-time updates. Webhooks are rejected until it’s set.'}
        />
      </section>

      <section className="settings-section">
        <h2 className="settings-title">Real-time updates (webhook)</h2>
        <ol className="steps">
          <li>
            On GitHub, open a repository → <strong>Settings → Webhooks → Add webhook</strong> (or set it once on your account/organisation).
          </li>
          <li>
            <strong>Payload URL:</strong>
            <span className="copy-row">
              <code>{webhookUrl}</code>
              <button
                className="icon-btn small"
                aria-label="Copy webhook URL"
                onClick={() => {
                  navigator.clipboard?.writeText(webhookUrl).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  });
                }}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
              </button>
            </span>
          </li>
          <li>
            <strong>Content type:</strong> application/json · <strong>Secret:</strong> the same value as GITHUB_WEBHOOK_SECRET
          </li>
          <li>
            <strong>Events:</strong> “Just the push event”. GitHub sends a ping, which shows up as a successful delivery.
          </li>
        </ol>
        {/^https?:\/\/(localhost|127\.)/.test(base) && (
          <div className="notice">
            GitHub can’t reach localhost. While developing, expose the API with a tunnel (e.g. <code>npx smee-client</code> or ngrok), or set
            PUBLIC_URL once deployed.
          </div>
        )}
      </section>
    </>
  );
}

// ---------- Tech stack management ----------
const AREAS = ['Frontend', 'Backend', 'Database', 'Blockchain', 'Language', 'DevOps', 'Tools', 'Mobile', 'Other'];

function StackManager() {
  const { profile, saveProfile } = useApp();
  const [name, setName] = useState('');
  const [area, setArea] = useState('Frontend');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const stack = profile.stack || [];

  const persist = async (next) => {
    setBusy(true);
    setError('');
    try {
      await saveProfile({ stack: next });
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (e) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    if (stack.some((s) => s.name.toLowerCase() === n.toLowerCase())) return setError(`${n} is already in your stack.`);
    if (await persist([...stack, { name: n.slice(0, 30), area }])) setName('');
  };

  const areaOf = (s) => (AREAS.includes(s.area) ? s.area : 'Other');
  const groups = AREAS.map((a) => [a, stack.filter((s) => areaOf(s) === a)]);

  return (
    <section className="settings-section">
      <h2 className="settings-title">Technology stack</h2>
      <p className="muted settings-help">
        Shown in the sidebar and on your About tab. Technologies you add to projects and roles are added here automatically.
      </p>
      <form className="inline-form stack-add" onSubmit={add}>
        <label className="field grow">
          <span>Technology</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder="e.g. Docker" />
        </label>
        <label className="field">
          <span>Area</span>
          <select className="field-select" value={area} onChange={(e) => setArea(e.target.value)}>
            {AREAS.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary" disabled={busy || !name.trim()}>
          <Plus size={16} />
          <span className="btn-gap">Add</span>
        </button>
      </form>
      {error && <div className="form-error">{error}</div>}

      {groups
        .filter(([, items]) => items.length)
        .map(([a, items]) => (
          <div key={a} className="stack-group">
            <div className="row-meta">{a}</div>
            <div className="stack-list stack-edit">
              {items.map((s) => (
                <span key={s.name} className="stack-item stack-chip">
                  {s.name}
                  <select
                    aria-label={`Area for ${s.name}`}
                    value={areaOf(s)}
                    disabled={busy}
                    onChange={(e) => persist(stack.map((x) => (x.name === s.name ? { ...x, area: e.target.value } : x)))}
                  >
                    {AREAS.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label={`Remove ${s.name}`}
                    disabled={busy}
                    onClick={() => persist(stack.filter((x) => x.name !== s.name))}
                  >
                    <X size={14} />
                  </button>
                </span>
              ))}
            </div>
          </div>
        ))}
      {!stack.length && <p className="muted">No technologies yet.</p>}
    </section>
  );
}

// ---------- Security ----------
const passwordScore = (p) => [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
const strongEnough = (p) => p.length >= 12 && passwordScore(p) >= 3;

function BackupCodes({ codes, onDone }) {
  const text = `DevX Portfolio: two-factor backup codes\nEach code works once.\n\n${codes.join('\n')}\n`;
  return (
    <div className="backup-codes">
      <p>
        <strong>Save these backup codes now.</strong> Each one signs you in once if you lose your phone. They won’t be shown again.
      </p>
      <ol className="backup-list">
        {codes.map((c) => (
          <li key={c}>
            <code>{c}</code>
          </li>
        ))}
      </ol>
      <div className="inline-actions">
        <button type="button" className="btn btn-outline btn-sm" onClick={() => navigator.clipboard?.writeText(text)}>
          <Copy size={15} /> <span className="btn-gap">Copy</span>
        </button>
        <a className="btn btn-outline btn-sm" download="devx-backup-codes.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}>
          <Download size={15} /> <span className="btn-gap">Download</span>
        </a>
        <button type="button" className="btn btn-primary btn-sm" onClick={onDone}>
          I’ve saved them
        </button>
      </div>
    </div>
  );
}

function TwoFactor() {
  const { account, refreshAccount } = useApp();
  const [step, setStep] = useState('idle'); // idle | password | scan | codes | disable | regenerate
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const reset = () => {
    setStep('idle');
    setPassword('');
    setCode('');
    setSetup(null);
  };
  const run = async (fn) => {
    setBusy(true);
    setMsg({ type: '', text: '' });
    try {
      await fn();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  if (!account) return <Spinner />;
  const on = account.mfaEnabled;

  return (
    <section className="settings-section">
      <h2 className="settings-title">Two-factor sign-in</h2>
      <StatusRow
        ok={on}
        label={on ? 'On: a code from your phone is needed to sign in' : 'Off: only your password protects the dashboard'}
        detail={on ? `${account.backupCodesLeft} backup code${account.backupCodesLeft === 1 ? '' : 's'} left` : 'Recommended. Works with Google Authenticator, Microsoft Authenticator, Authy or 1Password.'}
      />
      {!account.mfaAvailable && !on && (
        <div className="notice">The server needs MFA_ENCRYPTION_KEY in server/.env (run npm run secrets in server/) before two-factor can be turned on.</div>
      )}

      {codes && <BackupCodes codes={codes} onDone={() => setCodes(null)} />}

      {!codes && step === 'idle' && (
        <div className="inline-actions">
          {!on ? (
            <button className="btn btn-primary" disabled={!account.mfaAvailable} onClick={() => setStep('password')}>
              <ShieldCheck size={16} /> <span className="btn-gap">Turn on two-factor</span>
            </button>
          ) : (
            <>
              <button className="btn btn-outline btn-sm" onClick={() => setStep('regenerate')}>
                New backup codes
              </button>
              <button className="btn btn-danger-outline btn-sm" onClick={() => setStep('disable')}>
                Turn off
              </button>
            </>
          )}
        </div>
      )}

      {step === 'password' && (
        <form
          className="form stacked-form"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              setSetup(await api.mfaSetup(password));
              setStep('scan');
            });
          }}
        >
          <label className="field">
            <span>Confirm your password</span>
            <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <div className="inline-actions">
            <button className="btn btn-primary btn-sm" disabled={busy || !password}>
              Continue
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={reset}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {step === 'scan' && setup && (
        <form
          className="form stacked-form"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const r = await api.mfaEnable(code);
              setCodes(r.backupCodes);
              reset();
              await refreshAccount();
            });
          }}
        >
          <ol className="steps">
            <li>Open your authenticator app and choose <strong>Add account → Enter a setup key</strong> (or tap the link below on your phone).</li>
            <li>
              Account: <strong>DevX Portfolio</strong> · Key:
              <span className="copy-row">
                <code className="setup-key">{setup.secret.match(/.{1,4}/g).join(' ')}</code>
                <button type="button" className="icon-btn small" aria-label="Copy key" onClick={() => navigator.clipboard?.writeText(setup.secret)}>
                  <Copy size={16} />
                </button>
              </span>
              Type: <strong>Time-based</strong>
            </li>
            <li>
              <a className="link" href={setup.otpauthUrl}>
                Open in authenticator app
              </a>{' '}
              (on the phone that has the app)
            </li>
            <li>Enter the 6-digit code the app shows:</li>
          </ol>
          <label className="field">
            <span>6-digit code</span>
            <input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </label>
          <div className="inline-actions">
            <button className="btn btn-primary btn-sm" disabled={busy || code.length !== 6}>
              Turn on
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={reset}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {(step === 'disable' || step === 'regenerate') && (
        <form
          className="form stacked-form"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              if (step === 'disable') await api.mfaDisable(password, code);
              else setCodes((await api.mfaBackupCodes(password, code)).backupCodes);
              reset();
              await refreshAccount();
            });
          }}
        >
          <p className="muted">{step === 'disable' ? 'Confirm to turn two-factor sign-in off.' : 'Your old backup codes stop working.'}</p>
          <label className="field">
            <span>Password</span>
            <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label className="field">
            <span>6-digit code from your app</span>
            <input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </label>
          <div className="inline-actions">
            <button className={`btn btn-sm ${step === 'disable' ? 'btn-danger-outline' : 'btn-primary'}`} disabled={busy || !password || code.length !== 6}>
              {step === 'disable' ? 'Turn off two-factor' : 'Create new codes'}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={reset}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {msg.text && <div className={msg.type === 'error' ? 'form-error' : 'form-ok'}>{msg.text}</div>}
    </section>
  );
}

function PasswordChange() {
  const [f, setF] = useState({ current: '', next: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const score = passwordScore(f.next);
  const ok = strongEnough(f.next) && f.next === f.confirm && f.current;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg({ type: '', text: '' });
    try {
      await api.changePassword(f.current, f.next);
      setF({ current: '', next: '', confirm: '' });
      setMsg({ type: 'ok', text: 'Password changed. Every other device has been signed out.' });
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="settings-section">
      <h2 className="settings-title">Password</h2>
      <form className="form stacked-form" onSubmit={submit}>
        <label className="field">
          <span>Current password</span>
          <input type="password" required autoComplete="current-password" value={f.current} onChange={set('current')} />
        </label>
        <label className="field">
          <span>New password</span>
          <input type="password" required minLength={12} maxLength={200} autoComplete="new-password" value={f.next} onChange={set('next')} />
        </label>
        {f.next && (
          <div className={`strength strength-${strongEnough(f.next) ? 'good' : 'weak'}`}>
            <span className="strength-bar" style={{ width: `${Math.min(100, (Math.min(f.next.length, 16) / 16) * 60 + score * 10)}%` }} />
            <span className="field-hint">
              {strongEnough(f.next) ? 'Strong enough' : `Use 12+ characters with 3 of: lower case, upper case, numbers, symbols (${f.next.length} characters, ${score} kinds)`}
            </span>
          </div>
        )}
        <label className="field">
          <span>Confirm new password</span>
          <input type="password" required autoComplete="new-password" value={f.confirm} onChange={set('confirm')} />
        </label>
        {f.confirm && f.confirm !== f.next && <div className="form-error">The new passwords don’t match.</div>}
        {msg.text && <div className={msg.type === 'error' ? 'form-error' : 'form-ok'}>{msg.text}</div>}
        <div className="inline-actions">
          <button className="btn btn-primary btn-sm" disabled={busy || !ok}>
            Change password
          </button>
        </div>
      </form>
    </section>
  );
}

function Sessions() {
  const { logout } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <section className="settings-section">
      <h2 className="settings-title">Sessions</h2>
      <p className="muted settings-help">
        Admin sessions last 24 hours and live in a secure cookie that page scripts can’t read. Lost a device or signed in somewhere public? Sign out everywhere.
      </p>
      <button
        className="btn btn-danger-outline btn-sm"
        disabled={busy}
        onClick={async () => {
          if (!confirm('Sign out on every device, including this one?')) return;
          setBusy(true);
          await api.logoutAll().catch(() => {});
          await logout();
        }}
      >
        <LogOut size={15} /> <span className="btn-gap">Sign out everywhere</span>
      </button>
    </section>
  );
}

function SecuritySettings() {
  return (
    <>
      <TwoFactor />
      <PasswordChange />
      <Sessions />
    </>
  );
}

// ---------- Overview ----------
function Overview({ goTo, onEditProfile }) {
  const { profile } = useApp();
  const [data, setData] = useState(null);

  useEffect(() => {
    Promise.allSettled([api.projects(), api.posts(), api.messages()]).then(([projects, posts, messages]) =>
      setData({
        projects: projects.value || [],
        posts: posts.value || [],
        messages: messages.value || [],
      })
    );
  }, []);

  if (!data) return <Spinner />;
  const live = data.projects.filter((p) => projectStatus(p) === 'live').length;
  const unread = data.messages.filter((m) => !m.read).length;
  const cards = [
    { label: 'Projects', value: data.projects.length, sub: `${live} live · ${data.projects.length - live} in progress`, icon: FolderGit2, onClick: () => goTo('Projects') },
    { label: 'Work experience', value: profile.experience?.length || 0, sub: 'roles', icon: Briefcase, onClick: () => goTo('Experience') },
    { label: 'Tech stack', value: profile.stack?.length || 0, sub: 'technologies', icon: Layers, onClick: () => goTo('Tech stack') },
    { label: 'Posts', value: data.posts.length, sub: 'on your timeline', icon: MessageSquareText, to: '/' },
    { label: 'Messages', value: unread, sub: unread === 1 ? 'unread message' : 'unread messages', icon: Mail, to: '/messages' },
  ];

  return (
    <>
      <div className="dash-cards">
        {cards.map(({ label, value, sub, icon: Icon, onClick, to }) => {
          const inner = (
            <>
              <span className="dash-card-icon">
                <Icon size={18} />
              </span>
              <span className="dash-card-value">{value}</span>
              <span className="dash-card-label">{label}</span>
              <span className="dash-card-sub">{sub}</span>
            </>
          );
          return to ? (
            <Link key={label} to={to} className="dash-card">
              {inner}
            </Link>
          ) : (
            <button key={label} className="dash-card" onClick={onClick}>
              {inner}
            </button>
          );
        })}
      </div>
      <section className="settings-section">
        <h2 className="settings-title">Profile</h2>
        <p className="muted settings-help">Name, photo, banner, bio, links, status and timezone.</p>
        <button className="btn btn-outline" onClick={onEditProfile}>
          Edit profile
        </button>
      </section>
    </>
  );
}

const TABS = ['Overview', 'Projects', 'Experience', 'Tech stack', 'GitHub', 'Security'];
const slug = (t) => t.toLowerCase().replace(/\s+/g, '-');

/** Admin dashboard (route is wrapped in RequireAdmin; the API checks every action too). */
export default function Admin() {
  const { profile } = useApp();
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => slug(t) === params.get('tab')) || TABS[0];
  const goTo = (t) => setParams(t === TABS[0] ? {} : { tab: slug(t) }, { replace: true });
  const [editing, setEditing] = useState(false);

  return (
    <>
      <PageHeader title="Dashboard" subtitle={`Signed in as admin · @${profile.handle}`}>
        <Tabs tabs={TABS} active={tab} onChange={goTo} />
      </PageHeader>
      <EditProfile open={editing} onClose={() => setEditing(false)} />

      {tab === 'Overview' && <Overview goTo={goTo} onEditProfile={() => setEditing(true)} />}
      {tab === 'Projects' && <ProjectList emptyTitle="No projects yet" emptyBody="Add your first project with the button above." />}
      {tab === 'Experience' && <WorkExperience />}
      {tab === 'Tech stack' && <StackManager />}
      {tab === 'GitHub' && <GitHubSettings />}
      {tab === 'Security' && <SecuritySettings />}
    </>
  );
}
