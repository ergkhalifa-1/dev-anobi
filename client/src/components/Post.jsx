import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart2,
  Bookmark,
  ExternalLink,
  GitCommitHorizontal,
  GitBranch,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Pin,
  Repeat2,
  Share,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import { useApp, useProfile } from '../state.jsx';
import { Avatar, Verified, RichText, compact, firstUrl, relTime } from './ui.jsx';
import { ProjectCard } from './Projects.jsx';

const KIND_LABEL = {
  project: 'Project update',
  lesson: 'Lesson learned',
  repo: 'GitHub activity',
  announcement: 'Announcement',
};


/**
 * Compact preview for a link in a post: site icon, site name and address.
 * Built from the link itself (no request to the linked site).
 */
function LinkCard({ url }) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.replace(/^www\./, '');
  const path = `${u.pathname}${u.search}`.replace(/\/$/, '');
  return (
    <a className="embed link-card" href={u.href} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()}>
      <img className="link-card-icon" src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(u.hostname)}&sz=64`} alt="" loading="lazy" />
      <span className="link-card-text">
        <span className="link-card-host">{host}</span>
        <span className="link-card-path">{path || u.href.replace(/^https?:\/\//, '')}</span>
      </span>
      <ExternalLink size={16} className="link-card-arrow" />
    </a>
  );
}

function RepoCard({ repo }) {
  return (
    <div className="embed repo-embed">
      <div className="repo-head">
        <GitBranch size={16} />
        <span>
          {repo.action} <strong>{repo.name}</strong> / {repo.branch}
        </span>
      </div>
      <ul className="repo-commits">
        {repo.commits.map((c) => (
          <li key={c}>
            <GitCommitHorizontal size={16} />
            <code>{c}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Action({ icon: Icon, count, label, tone, active, onClick }) {
  return (
    <button
      className={`action tone-${tone} ${active ? 'active' : ''}`}
      aria-label={label}
      aria-pressed={active}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
    >
      <span className="action-icon">
        <Icon size={18.75} fill={active && tone === 'like' ? 'currentColor' : 'none'} />
      </span>
      {count !== undefined && <span className="action-count">{count > 0 ? compact(count) : ''}</span>}
    </button>
  );
}

export default function Post({ post, detail = false, onDeleted }) {
  const profile = useProfile();
  const navigate = useNavigate();
  const { bookmarks, toggleBookmark, isAdmin } = useApp();
  const [liked, setLiked] = useState(!!post.liked);
  const [likeCount, setLikeCount] = useState(post.likeCount || 0);
  const [reposted, setReposted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const inText = new Set(((post.text || '').match(/#[A-Za-z0-9_]+/g) || []).map((t) => t.slice(1).toLowerCase()));
  const extraTags = (post.tags || []).filter((t) => !inText.has(t.toLowerCase()));
  const bookmarked = bookmarks.includes(post.id);

  const like = async () => {
    // Optimistic update, then reconcile with the server.
    setLiked(!liked);
    setLikeCount((c) => c + (liked ? -1 : 1));
    try {
      const res = await api.toggleLike(post.id, liked, likeCount);
      setLiked(res.liked);
      setLikeCount(res.likeCount);
    } catch {
      setLiked(liked);
      setLikeCount(likeCount);
    }
  };

  const share = async () => {
    const url = `${location.origin}/post/${post.id}`;
    try {
      if (navigator.share) await navigator.share({ url });
      else await navigator.clipboard.writeText(url);
    } catch {
      /* user cancelled */
    }
  };

  const remove = async () => {
    setMenuOpen(false);
    if (!confirm('Delete this post? This cannot be undone.')) return;
    await api.deletePost(post.id);
    onDeleted?.(post.id);
  };

  const date = new Date(post.createdAt);

  return (
    <article
      className={`post ${detail ? 'post-detail' : ''}`}
      onClick={detail ? undefined : () => navigate(`/post/${post.id}`)}
      tabIndex={detail ? undefined : 0}
      onKeyDown={(e) => !detail && e.key === 'Enter' && navigate(`/post/${post.id}`)}
    >
      {(post.pinned || KIND_LABEL[post.kind]) && (
        <div className="post-context">
          <span className="post-context-icon">{post.pinned ? <Pin size={13} fill="currentColor" /> : null}</span>
          <span>{post.pinned ? 'Pinned' : KIND_LABEL[post.kind]}</span>
        </div>
      )}
      <div className="post-row">
        {!detail && (
          <div className="post-gutter">
            <Avatar />
          </div>
        )}
        <div className="post-main">
          <div className="post-head">
            {detail && <Avatar />}
            <div className={detail ? 'post-head-stack' : 'post-head-line'}>
              <span className="post-name">
                {profile.name}
                {profile.verified && <Verified />}
              </span>
              <span className="post-handle">@{profile.handle}</span>
              {!detail && (
                <>
                  <span className="dot">·</span>
                  <time className="post-time" dateTime={post.createdAt} title={date.toLocaleString()}>
                    {relTime(post.createdAt)}
                  </time>
                </>
              )}
            </div>
            <div className="post-menu-wrap">
              <button
                className="icon-btn small post-more"
                aria-label="More"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen((o) => !o);
                }}
              >
                <MoreHorizontal size={18.75} />
              </button>
              {menuOpen && (
                <div className="menu" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => {
                      toggleBookmark(post.id);
                      setMenuOpen(false);
                    }}
                  >
                    <Bookmark size={18} /> {bookmarked ? 'Remove bookmark' : 'Bookmark'}
                  </button>
                  {isAdmin && (
                    <button className="danger" onClick={remove}>
                      <Trash2 size={18} /> Delete
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className={`post-text ${detail ? 'large' : ''}`}>
            <RichText text={post.text} />
          </div>
          {/* Tags already written in the text are linked there; only show extra ones. */}
          {extraTags.length > 0 && (
            <div className="post-tags">
              {extraTags.map((t) => (
                <Link key={t} className="link" to={`/explore?q=${encodeURIComponent(`#${t}`)}`} onClick={(e) => e.stopPropagation()}>
                  #{t}
                </Link>
              ))}
            </div>
          )}
          {post.images?.length > 0 && <MediaGrid images={post.images} onOpen={setLightbox} />}
          {post.project && typeof post.project === 'object' && <ProjectCard project={post.project} />}
          {!post.images?.length && !(post.project && typeof post.project === 'object') && firstUrl(post.text) && (
            <LinkCard url={firstUrl(post.text)} />
          )}
          {post.repo && <RepoCard repo={post.repo} />}

          {detail && (
            <div className="post-detail-meta">
              <time dateTime={post.createdAt}>
                {date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} ·{' '}
                {date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </time>
              <span className="dot">·</span>
              <strong>{compact(post.views)}</strong> Views
            </div>
          )}

          <div className={`actions ${detail ? 'actions-detail' : ''}`}>
            <Action
              icon={MessageCircle}
              tone="reply"
              label="Reply"
              count={post.comments?.length || 0}
              onClick={() => navigate(`/post/${post.id}`)}
            />
            <Action
              icon={Repeat2}
              tone="repost"
              label="Repost"
              count={(post.reposts || 0) + (reposted ? 1 : 0)}
              active={reposted}
              onClick={() => setReposted((r) => !r)}
            />
            <Action icon={Heart} tone="like" label="Like" count={likeCount} active={liked} onClick={like} />
            {!detail && <Action icon={BarChart2} tone="reply" label="Views" count={post.views || 0} />}
            <div className="actions-end">
              <Action
                icon={Bookmark}
                tone="reply"
                label="Bookmark"
                active={bookmarked}
                onClick={() => toggleBookmark(post.id)}
              />
              <Action icon={Share} tone="reply" label="Share" onClick={share} />
            </div>
          </div>
        </div>
      </div>
      {lightbox && (
        <div
          className="lightbox"
          role="dialog"
          aria-label="Picture"
          onClick={(e) => {
            e.stopPropagation();
            setLightbox(null);
          }}
        >
          <button className="icon-btn lightbox-close" aria-label="Close">
            <X size={20} />
          </button>
          <img src={lightbox} alt="" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </article>
  );
}

/** 1–4 pictures laid out like X: full, side by side, 1 tall + 2, or 2×2. */
function MediaGrid({ images, onOpen }) {
  return (
    <div className={`media-grid count-${images.length}`}>
      {images.map((src) => (
        <button
          key={src}
          className="media-cell"
          aria-label="Open picture"
          onClick={(e) => {
            e.stopPropagation();
            onOpen(src);
          }}
        >
          <img src={src} alt="" loading="lazy" />
        </button>
      ))}
    </div>
  );
}

export function Comment({ comment }) {
  const profile = useProfile();
  const owner = comment.isOwner;
  const name = owner ? profile.name : comment.authorName;
  return (
    <article className="post">
      <div className="post-row">
        <div className="post-gutter">
          <Avatar name={name} src={owner ? profile.avatar : null} />
        </div>
        <div className="post-main">
          <div className="post-head">
            <div className="post-head-line">
              <span className="post-name">
                {name}
                {owner && profile.verified && <Verified />}
              </span>
              <span className="post-handle">{owner ? `@${profile.handle}` : 'Visitor'}</span>
              <span className="dot">·</span>
              <time className="post-time">{relTime(comment.createdAt)}</time>
            </div>
          </div>
          <div className="post-text">{comment.text}</div>
        </div>
      </div>
    </article>
  );
}
