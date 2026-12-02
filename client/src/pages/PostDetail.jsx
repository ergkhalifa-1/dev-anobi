import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Empty, PageHeader, Spinner } from '../components/ui.jsx';
import Post, { Comment } from '../components/Post.jsx';
import Composer from '../components/Composer.jsx';

export default function PostDetail() {
  const { id } = useParams();
  const [post, setPost] = useState(undefined);

  useEffect(() => {
    setPost(undefined);
    api.post(id).then(setPost).catch(() => setPost(null));
  }, [id]);

  return (
    <>
      <PageHeader back title="Post" />
      {post === undefined ? (
        <Spinner />
      ) : post === null ? (
        <Empty title="This post doesn't exist" body="It may have been deleted." />
      ) : (
        <>
          <Post post={post} detail />
          <div className="reply-composer">
            <Composer
              replyTo={post.id}
              placeholder="Post your reply"
              onPosted={(c) => setPost((p) => ({ ...p, comments: [...(p.comments || []), c] }))}
            />
          </div>
          {[...(post.comments || [])].reverse().map((c) => (
            <Comment key={c._id} comment={c} />
          ))}
        </>
      )}
    </>
  );
}
