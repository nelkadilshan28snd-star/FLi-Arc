import assert from 'node:assert/strict';
import test from 'node:test';
import { getEmployeeAvatarUrl } from './employeeAvatar.js';

test('default avatars follow explicitly selected gender without inferring from names', () => {
  assert.equal(getEmployeeAvatarUrl({ id: 'unknown', name: 'Dinithi Perera' }), '/avatars/avatar-neutral.svg');
  assert.equal(getEmployeeAvatarUrl({ gender: 'female' }), '/avatars/avatar-female.svg');
  assert.equal(getEmployeeAvatarUrl({ gender: 'male' }), '/avatars/avatar-male.svg');
  assert.equal(getEmployeeAvatarUrl({ gender: 'prefer-not-to-say' }), '/avatars/avatar-neutral.svg');
});

test('bundled portraits are assigned to their matching employee profiles', () => {
  const expected = {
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
  Object.entries(expected).forEach(([id, url]) => {
    assert.equal(getEmployeeAvatarUrl({ id }), url);
  });
});

test('an uploaded profile photo takes precedence over the gender avatar', () => {
  assert.equal(
    getEmployeeAvatarUrl({ gender: 'female', photoUrl: 'data:image/png;base64,abc' }),
    'data:image/png;base64,abc'
  );
});
