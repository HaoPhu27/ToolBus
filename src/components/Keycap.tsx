import React from 'react';

export const Keycap: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <kbd
    className={`inline-flex items-center justify-center font-mono-num text-[10px] font-semibold leading-none select-none ${className}`}
    style={{
      minWidth: 18,
      height: 18,
      padding: '0 4.5px',
      borderRadius: 'var(--radius-keycap)',
      backgroundColor: 'rgba(255, 255, 255, 0.08)',
      border: '1px solid rgba(255, 255, 255, 0.18)',
      boxShadow: 'inset 0 -1px 0 rgba(0, 0, 0, 0.45)',
      color: 'var(--text-secondary)',
    }}
  >
    {children}
  </kbd>
);
