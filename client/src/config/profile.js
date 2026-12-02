/**
 * Your public identity. Edit this one file to personalise the portfolio.
 * Everything here is placeholder content.
 */
export const profile = {
  name: 'Asare Alex Anobi',
  handle: 'dev_anobi',
  verified: true,
  avatar: null, // e.g. '/avatar.jpg' (put the file in client/public). null shows initials.
  banner: null, // e.g. '/banner.jpg'. null shows a plain accent banner.
  bio: 'Full-stack developer building backends, blockchain apps and the occasional side project. Node.js · React · MongoDB · Solidity.',
  location: 'Accra, Ghana',
  website: 'github.com/your-username',
  websiteUrl: 'https://github.com/your-username',
  joined: '2023-01-01',
  email: 'hello@example.com',
  githubUsername: '', // set in Admin settings → GitHub
  timezone: 'Africa/Accra', // IANA name; dates are shown in this timezone
  // Placeholder content until you edit it on the site (Profile → About / Work Experience).
  about:
    'I build reliable backends and the occasional blockchain app. I care about clean APIs, good tests and shipping things people use.\n\nCurrently focused on Node.js, MongoDB and Solidity.',
  experience: [
    {
      id: 'sample-1',
      role: 'Backend Developer',
      company: 'Your Company',
      type: 'Full-time',
      location: 'Accra, Ghana',
      start: '2024-01',
      end: '',
      description: 'Placeholder role. Sign in and edit it from the Work Experience tab.',
      skills: ['Node.js', 'Express', 'MongoDB'],
    },
  ],
  status: { label: 'Open to work', detail: 'Backend & Web3 roles · Remote or hybrid' },
  stats: [
    { value: 12, label: 'Projects' },
    { value: 48, label: 'Repositories' },
    { value: 3, label: 'Years coding' },
  ],
  stack: [
    { name: 'Node.js', area: 'Backend' },
    { name: 'Express', area: 'Backend' },
    { name: 'MongoDB', area: 'Database' },
    { name: 'React', area: 'Frontend' },
    { name: 'Solidity', area: 'Blockchain' },
    { name: 'TypeScript', area: 'Language' },
  ],
};

export const initials = (name) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
