import React from 'react';

export const SectionCard: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="inset-track rounded-[12px] p-3">
    <div className="mb-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#7F8699]">{title}</div>
    {children}
  </div>
);
