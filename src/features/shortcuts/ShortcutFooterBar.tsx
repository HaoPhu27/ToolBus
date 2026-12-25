import React from 'react';
import { Keycap } from '@/components/Keycap';
import { useEditorStore } from '@/store/useEditorStore';

export const ShortcutFooterBar: React.FC = React.memo(() => {
  const setActiveModal = useEditorStore((s) => s.setActiveModal);

  return (
    <footer
      className="glass-panel flex h-8 shrink-0 items-center justify-between px-3 text-[11px] text-[#848996]"
      style={{ borderRadius: '11px' }}
    >
      <div className="flex items-center gap-3.5 overflow-hidden">
        <span className="flex items-center gap-1.5">
          <Keycap>V</Keycap> Select
        </span>
        <span className="flex items-center gap-1.5">
          <Keycap>W</Keycap> Wall
        </span>
        <span className="flex items-center gap-1.5">
          <Keycap>B</Keycap> Paint
        </span>
        <span className="flex items-center gap-1.5">
          <Keycap>E</Keycap> Erase
        </span>
        <span className="flex items-center gap-1.5">
          <Keycap>R</Keycap> Rotate
        </span>
        <span className="hidden items-center gap-1.5 lg:flex">
          <Keycap>Right-Click</Keycap> Xoay hướng (CW)
        </span>
        <span className="hidden items-center gap-1.5 xl:flex">
          <Keycap>Shift+Right</Keycap> Xoá nhanh
        </span>
        <span className="flex items-center gap-1.5">
          <Keycap>Ctrl+S</Keycap> Save
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        <span className="hidden font-mono-num text-[10.5px] text-[#7F8699] md:inline">
          BusPop Studio • V3 BigInt • 21 Mechanics
        </span>
        <button
          onClick={() => setActiveModal('shortcuts')}
          className="ios-btn-ghost flex items-center gap-1 rounded-[7px] px-2 py-0.5 text-[11px]"
        >
          <Keycap>?</Keycap>
          <span>All Shortcuts</span>
        </button>
      </div>
    </footer>
  );
});
