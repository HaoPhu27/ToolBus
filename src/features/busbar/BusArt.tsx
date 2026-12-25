import React from 'react';
import { getBusColorHex, getColorHex, getContrastText, getShadowColorHex } from '@/core/color/ColorManager';

const SEAT = 23;
const HEIGHT = 84;

export const busWidth = (capacity: number) => 52 + capacity * SEAT;

/**
 * Side view of a bus heading left, toward the docks. One window per seat; a pre-seated passenger shows in its window.
 * `seatColors` = color wanted by each seat (multi-color bus), `secondaryId` = color of the lower half (two-color bus).
 */
export const BusArt: React.FC<{
  colorId: number;
  capacity: number;
  preSeated: number;
  secondaryId: number;
  seatColors: number[];
}> = React.memo(({ colorId, capacity, preSeated, secondaryId, seatColors }) => {
  const w = busWidth(capacity);
  const hex = getBusColorHex(colorId);
  const shadow = getShadowColorHex(colorId);
  const lower = secondaryId > 0 ? getBusColorHex(secondaryId) : hex;
  const ink = '#25293F';
  const body = `M16 6 H${w - 14} Q${w - 4} 6 ${w - 4} 16 V62 Q${w - 4} 70 ${w - 12} 70 H12 Q4 70 4 62 V42 L10 14 Q11 6 16 6 Z`;
  const clip = `bus-${colorId}-${secondaryId}-${capacity}`;
  return (
    <svg width={w} height={HEIGHT} viewBox={`0 0 ${w} ${HEIGHT}`} className="block">
      <defs>
        <clipPath id={clip}>
          <path d={body} />
        </clipPath>
      </defs>
      <ellipse cx={w / 2} cy={78} rx={w / 2 - 6} ry={5} fill="rgba(0,0,0,0.3)" />
      <path d={body} fill={hex} />
      <g clipPath={`url(#${clip})`}>
        <rect x="0" y="42" width={w} height="30" fill={lower} />
        <rect x="0" y="62" width={w} height="10" fill={shadow} />
        <rect x="0" y="6" width={w} height="4" fill="rgba(255,255,255,0.45)" />
        <rect x="0" y="41" width={w} height="2.5" fill="rgba(255,255,255,0.5)" />
      </g>
      <path d={body} fill="none" stroke={ink} strokeWidth="2.5" />
      {/* Windscreen */}
      <path d="M15 15 H27 V38 H10 Z" fill="#7DB9DA" stroke={ink} strokeWidth="2" strokeLinejoin="round" />
      {Array.from({ length: capacity }, (_, i) => {
        const x = 32 + i * SEAT;
        const seatColor = getColorHex(seatColors[i] || colorId);
        return (
          <g key={i}>
            <rect x={x} y="15" width={SEAT - 3} height="23" rx="4" fill="#EAF7FF" stroke={ink} strokeWidth="2" />
            {i < preSeated ? (
              <>
                <rect x={x + 3.5} y="20" width={SEAT - 10} height="17" rx="5" fill={seatColor} stroke={ink} strokeWidth="1.2" />
                <circle cx={x + 7.5} cy="27" r="1.3" fill={ink} />
                <circle cx={x + 12.5} cy="27" r="1.3" fill={ink} />
              </>
            ) : (
              seatColors[i] > 0 && <rect x={x + 4} y="29" width={SEAT - 11} height="6" rx="2" fill={seatColor} />
            )}
          </g>
        );
      })}
      <circle cx="9" cy="54" r="4" fill="#FFF3B0" stroke={ink} strokeWidth="1.5" />
      {[28, w - 26].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="70" r="9.5" fill="#2B3045" stroke={ink} strokeWidth="2" />
          <circle cx={cx} cy="70" r="4" fill="#AEB6C8" />
        </g>
      ))}
      <text
        x={(28 + w - 26) / 2}
        y="60"
        textAnchor="middle"
        fontSize="18"
        fontWeight="900"
        fill={getContrastText(lower)}
      >
        {capacity}
      </text>
    </svg>
  );
});
