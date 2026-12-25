import React from 'react';
import { getBusColorHex, getColorName, getContrastText } from '@/core/color/ColorManager';
import { SimState } from '@/core/solver/Simulator';

export const SPEEDS = [0.5, 1, 2] as const;

export const SpeedPicker: React.FC<{ value: number; onChange: (speed: number) => void }> = ({ value, onChange }) => (
  <div className="inset-track flex items-center gap-0.5 rounded-[9px] p-0.5" role="group" aria-label="Tốc độ">
    {SPEEDS.map((s) => (
      <button
        key={s}
        type="button"
        aria-pressed={value === s}
        onClick={() => onChange(s)}
        className="h-7 rounded-[7px] px-2.5 text-[12.5px] font-bold"
        style={value === s ? { backgroundColor: '#0A84FF', color: '#FFFFFF' } : { color: '#C4C9D6' }}
      >
        {s}×
      </button>
    ))}
  </div>
);

/** Buses still on their way, next one first. */
export const UpcomingBuses: React.FC<{ state: SimState }> = ({ state }) => (
  <div className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-[#C4C9D6]">
    <span className="shrink-0">{state.busQueue.length > 0 ? 'Xe sắp tới' : 'Hết xe phía sau'}</span>
    <div className="flex min-w-0 gap-1 overflow-hidden">
      {state.busQueue.slice(0, 10).map((bus) => {
        const hex = getBusColorHex(bus.colorId);
        return (
          <span
            key={bus.seq}
            title={`${getColorName(bus.colorId)}, ${bus.capacity} ghế`}
            className="flex h-6 w-7 shrink-0 items-center justify-center rounded-[6px] text-[12.5px] font-bold"
            style={{ backgroundColor: hex, color: getContrastText(hex) }}
          >
            {bus.capacity - bus.seated}
          </span>
        );
      })}
    </div>
    {state.busQueue.length > 10 && <span className="shrink-0">+{state.busQueue.length - 10}</span>}
  </div>
);

export const LOSE_TEXT: Record<NonNullable<SimState['loseReason']>, string> = {
  QueueOverflow: 'Hàng chờ tràn khách',
  Bomb: 'Bom nổ',
  NoMove: 'Còn khách mà không có xe đón',
};
