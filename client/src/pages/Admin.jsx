import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Check, Copy, RefreshCw, X } from 'lucide-react';
import { api } from '../api.js';
import { useApp } from '../state.jsx';
import { PageHeader, Spinner, formatInTz, relTime } from '../components/ui.jsx';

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

export default function Admin() {
  const { isAdmin, profile } = useApp();
  if (!isAdmin) return <Navigate to="/login" replace />;
  return (
    <>
      <PageHeader title="Admin settings" subtitle={`@${profile.handle}`} back />
      <section className="settings-section">
        <h2 className="settings-title">Profile</h2>
        <p className="muted settings-help">Name, photo, bio, links, stack and timezone.</p>
        <Link className="btn btn-outline" to={`/${profile.handle}`}>
          Edit profile
        </Link>
      </section>
      <GitHubSettings />
    </>
  );
}
