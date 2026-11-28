import React from 'react';

export function CowrieIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <ellipse cx="12" cy="12" rx="7.5" ry="10" fill="#FAF3E8" stroke="#78350F" strokeWidth="1.6" />
      <path
        d="M12 4.2 C10.5 8, 10.5 16, 12 19.8"
        fill="none"
        stroke="#451A03"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M8.5 7.5 L10.7 8 M8 12 L10.6 12 M8.5 16.5 L10.7 16 M15.5 7.5 L13.3 8 M16 12 L13.4 12 M15.5 16.5 L13.3 16"
        stroke="#78350F"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
