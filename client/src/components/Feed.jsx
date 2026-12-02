import { useEffect, useState } from 'react';
import { api, isOffline } from '../api.js';
import { useApp } from '../state.jsx';
import Post from './Post.jsx';
import CommitPost from './CommitPost.jsx';
import { Empty, Spinner } from './ui.jsx';

const FEED_COMMITS = 10;

/**
 * Loads posts (and optionally recent GitHub commits) and renders them as one
 * timeline: pinned posts first, then everything newest-first.
 * `filter` narrows posts client-side.
 */
export default function Feed({ params, filter, includeCommits = false, emptyTitle = 'Nothing here yet', emptyBody = 'Check back soon.' }) {
  const { feedVersion } = useApp();
  const [posts, setPosts] = useState(null);
  const [commits, setCommits] = useState([]);
  const key = JSON.stringify(params || {});

  useEffect(() => {
    let live = true;
    setPosts(null);
    api.posts(params).then((p) => live && setPosts(p));
    if (includeCommits) {
      // GitHub activity is optional: if it fails, the feed still shows posts.
      Promise.resolve()
        .then(() => (isOffline() ? { items: [] } : api.githubCommits({ limit: FEED_COMMITS })))
        .then((r) => live && setCommits(r.items))
        .catch(() => live && setCommits([]));
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, feedVersion, includeCommits]);

  if (!posts) return <Spinner />;
  const shown = filter ? posts.filter(filter) : posts;
  const items = [
    ...shown.map((p) => ({ type: 'post', at: p.createdAt, pinned: p.pinned, data: p })),
    ...(includeCommits ? commits.map((c) => ({ type: 'commit', at: c.committedAt, data: c })) : []),
  ].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || new Date(b.at) - new Date(a.at));

  if (!items.length) return <Empty title={emptyTitle} body={emptyBody} />;
  return items.map((item) =>
    item.type === 'commit' ? (
      <CommitPost key={`c-${item.data.id}`} commit={item.data} />
    ) : (
      <Post key={item.data.id} post={item.data} onDeleted={(id) => setPosts((ps) => ps.filter((x) => x.id !== id))} />
    )
  );
}
