import { ExternalLink, GitBranch, GitCommitHorizontal, Github, Users } from 'lucide-react';
import { useProfile } from '../state.jsx';
import { Avatar, Verified, formatInTz, relTime } from './ui.jsx';

/**
 * A GitHub commit rendered as a timeline post. Commits by collaborators that I
 * pushed are attributed to their author and marked as such.
 */
export default function CommitPost({ commit, compact = false }) {
  const profile = useProfile();
  const mine = commit.authoredByOwner;
  const [title, ...rest] = commit.commitMessage.split('\n');
  const body = rest.join('\n').trim();
  const repoShort = commit.repositoryName.split('/').pop();
  const absolute = formatInTz(commit.committedAt, profile.timezone);

  const open = () => window.open(commit.commitUrl, '_blank', 'noopener,noreferrer');

  return (
    <article
      className={`post commit-post ${compact ? 'commit-compact' : ''}`}
      onClick={open}
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && open()}
      aria-label={`Commit ${commit.shortHash} to ${commit.repositoryName}`}
    >
      <div className="post-context">
        <span className="post-context-icon">{mine ? <Github size={13} /> : <Users size={13} />}</span>
        <span>
          {mine ? (
            <>Pushed to {repoShort}</>
          ) : (
            <>
              Collaborator commit · pushed by @{commit.pushedBy || profile.githubUsername}
            </>
          )}
        </span>
      </div>
      <div className="post-row">
        <div className="post-gutter">
          {mine ? <Avatar /> : <Avatar name={commit.authorName || commit.authorUsername || '?'} src={null} />}
        </div>
        <div className="post-main">
          <div className="post-head">
            <div className="post-head-line">
              <span className="post-name">
                {mine ? profile.name : commit.authorName || commit.authorUsername}
                {mine && profile.verified && <Verified />}
              </span>
              <span className="post-handle">@{commit.authorUsername || profile.githubUsername}</span>
              <span className="dot">·</span>
              <time className="post-time" dateTime={commit.committedAt} title={absolute}>
                {relTime(commit.committedAt)}
              </time>
            </div>
          </div>

          <div className="post-text commit-title">{title}</div>
          {body && !compact && <div className="commit-body">{body}</div>}

          <div className="embed commit-card">
            <div className="commit-card-row">
              <a
                className="commit-repo"
                href={commit.repositoryUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
              >
                <Github size={16} />
                <span>{commit.repositoryName}</span>
              </a>
              {commit.branch && (
                <span className="branch-chip" title="Branch">
                  <GitBranch size={13} />
                  {commit.branch}
                </span>
              )}
            </div>
            <div className="commit-card-row commit-meta">
              <a
                className="commit-hash"
                href={commit.commitUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                title={commit.commitHash}
              >
                <GitCommitHorizontal size={16} />
                <code>{commit.shortHash}</code>
              </a>
              {commit.additions != null && (
                <span className="diffstat" title="Lines added / removed">
                  <span className="add">+{commit.additions.toLocaleString()}</span>
                  <span className="del">−{commit.deletions.toLocaleString()}</span>
                </span>
              )}
              <a
                className="commit-view link"
                href={commit.commitUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
              >
                View on GitHub <ExternalLink size={14} />
              </a>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
