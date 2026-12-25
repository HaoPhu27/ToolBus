import React from 'react';
import { ALL_COLORS, getContrastText } from '@/core/color/ColorManager';

/** Drag-and-drop type carrying a color ID from the palette. */
export const COLOR_DRAG_TYPE = 'application/x-buspop-color';

interface ColorPickerGridProps {
  value: number;
  onChange: (colorId: number) => void;
  compact?: boolean;
  /** Colors can be dragged onto the pipe queues. */
  draggable?: boolean;
}

export const ColorPickerGrid: React.FC<ColorPickerGridProps> = ({ value, onChange, compact = false, draggable = false }) => {
  return (
    <div className={`grid grid-cols-6 ${compact ? 'gap-2' : 'gap-2'}`}>
      {ALL_COLORS.map((c) => {
        const active = c.id === value;
        const textColor = getContrastText(c.hex);
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onChange(c.id)}
            draggable={draggable}
            onDragStart={(e) => e.dataTransfer.setData(COLOR_DRAG_TYPE, String(c.id))}
            title={`${c.id}: ${c.name} (${c.hex})`}
            className="aspect-square w-full flex items-center justify-center font-mono-num font-bold transition hover:scale-105"
            style={{
              backgroundColor: c.hex,
              color: textColor,
              fontSize: compact ? '13.5px' : '14px',
              borderRadius: '10px',
              border: active ? '2.5px solid #FFFFFF' : `1.5px solid ${c.shadowHex}`,
              boxShadow: active
                ? '0 0 0 3px var(--accent), 0 4px 10px rgba(0,0,0,0.45)'
                : '0 2px 4px rgba(0,0,0,0.38), inset 0 1px 0 rgba(255,255,255,0.28)',
            }}
          >
            {c.id}
          </button>
        );
      })}
    </div>
  );
};
