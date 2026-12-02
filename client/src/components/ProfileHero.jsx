import { CalendarDays, Link as LinkIcon, MapPin, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp, useProfile } from '../state.jsx';
import { Avatar, Verified } from './ui.jsx';

/** X-style profile header: banner, overlapping avatar, actions, bio, meta and stats. */
export default function ProfileHero({ onEdit }) {
  const profile = useProfile();
  const { isAdmin } = useApp();
  const joined = new Date(profile.joined).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <>
      <div className="profile-banner">{profile.banner && <img src={profile.banner} alt="" />}</div>

      <div className="profile-info">
        <div className="profile-top">
          <div className="profile-avatar-wrap">
            <Avatar size={134} className="profile-avatar" />
          </div>
          <div className="profile-actions">
            {profile.email && (
              <a className="icon-btn outlined" href={`mailto:${profile.email}`} aria-label="Email">
                <Mail size={18} />
              </a>
            )}
            {isAdmin ? (
              <button className="btn btn-outline" onClick={onEdit}>
                Edit profile
              </button>
            ) : (
              <Link to="/messages" className="btn btn-primary">
                Hire me
              </Link>
            )}
          </div>
        </div>

        <div className="profile-names">
          <h2 className="profile-name">
            {profile.name}
            {profile.verified && <Verified />}
          </h2>
          <div className="post-handle">@{profile.handle}</div>
        </div>

        <p className="profile-bio">{profile.bio}</p>

        <div className="profile-meta">
          {profile.location && (
            <span>
              <MapPin size={18} /> {profile.location}
            </span>
          )}
          {profile.website && (
            <span>
              <LinkIcon size={18} />
              <a className="link" href={profile.websiteUrl} target="_blank" rel="noreferrer">
                {profile.website}
              </a>
            </span>
          )}
          <span>
            <CalendarDays size={18} /> Joined {joined}
          </span>
        </div>

        <div className="profile-stats">
          {profile.stats.map((s) => (
            <span key={s.label}>
              <strong>{s.value}</strong> {s.label}
            </span>
          ))}
        </div>
      </div>
    </>
  );
}
