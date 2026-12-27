import profile from './profile.json';

export const site = {
  ...profile,
  portrait: profile.gender === 'female' ? '/paper/mei.webp' : '/paper/zhou.webp',
  featured: '',
  email: '',
  timeZone: 'Asia/Shanghai',
};
