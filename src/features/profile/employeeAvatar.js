export const AVATAR_GENDER_OPTIONS = ['unspecified', 'female', 'male', 'prefer-not-to-say'];

const DEFAULT_AVATARS = {
  female: '/avatars/avatar-female.svg',
  male: '/avatars/avatar-male.svg',
  neutral: '/avatars/avatar-neutral.svg'
};

const PROFILE_AVATARS = {
  rangika: '/avatars/profiles/rangika.jpg',
  mahasen: '/avatars/profiles/mahasen.png',
  kanishka: '/avatars/profiles/kanishka.jpg',
  hansi: '/avatars/profiles/thamasha.jpg',
  nayomi: '/avatars/profiles/nayomi.jpg',
  dilshan: '/avatars/profiles/dilshan.jpg',
  nikeshala: '/avatars/profiles/nikeshala.jpg',
  shani: '/avatars/profiles/shani.jpg',
  dinithi: '/avatars/profiles/dinithi.jpg',
  charuka: '/avatars/profiles/charuka.jpg',
  gayodya: '/avatars/profiles/gayodya.jpg',
  nelka: '/avatars/profiles/nelka.jpg',
  dhanushka: '/avatars/profiles/danushka.jpg'
};

export function getDefaultEmployeeAvatar(gender) {
  if (gender === 'female' || gender === 'male') return DEFAULT_AVATARS[gender];
  return DEFAULT_AVATARS.neutral;
}

export function getEmployeeAvatarUrl(user) {
  return user?.photoUrl || PROFILE_AVATARS[user?.id] || getDefaultEmployeeAvatar(user?.gender);
}
