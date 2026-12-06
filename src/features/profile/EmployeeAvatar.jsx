import React from 'react';
import { getEmployeeAvatarUrl } from './employeeAvatar.js';

export default function EmployeeAvatar({ user, alt = '', className = '' }) {
  return (
    <img
      src={getEmployeeAvatarUrl(user)}
      alt={alt}
      className={className}
      loading="lazy"
    />
  );
}
