import React from 'react';
import { MechanicObject } from '@/core/level/DataLevel';

/**
 * Hand-crafted crisp 24x24 vector SVG icons for all 21 BusPop MechanicObject types.
 * Keeps ToolPalette & Inspector visually coherent with the Canvas 2D board.
 */
export const MechanicIcon: React.FC<{ type: MechanicObject; color?: string; className?: string }> = ({
  type,
  color = '#0A84FF',
  className = 'w-6 h-6',
}) => {
  switch (type) {
    case MechanicObject.Empty:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="4" fill="#181B25" stroke="#4D556A" strokeWidth="1.5" strokeDasharray="3 2" />
        </svg>
      );
    case MechanicObject.Wall:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="4" fill="#0E1017" stroke="#363B4C" strokeWidth="1.5" />
          <path d="M6 18L18 6M6 12L12 6M12 18L18 12" stroke="#3B4254" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case MechanicObject.Block:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="4" width="18" height="17" rx="5" fill={color} fillOpacity="0.4" />
          <rect x="3" y="3" width="18" height="16" rx="5" fill={color} />
          <rect x="6" y="5.5" width="12" height="3" rx="1.5" fill="#FFFFFF" fillOpacity="0.35" />
        </svg>
      );
    case MechanicObject.Ice:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="5" fill="#7CE4FF" fillOpacity="0.28" stroke="#BCEFFF" strokeWidth="1.8" />
          <path d="M12 6V18M6 12H18M8 8L16 16M16 8L8 16" stroke="#E0F9FF" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case MechanicObject.TwoLayer:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="5" fill={color} />
          <rect x="7.5" y="7.5" width="9" height="9" rx="2.5" fill="#FFD60A" stroke="rgba(0,0,0,0.35)" strokeWidth="1.3" />
        </svg>
      );
    case MechanicObject.KeyBlock:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="5" fill={color} fillOpacity="0.85" />
          <circle cx="9.5" cy="12" r="2.8" fill="#FFD60A" stroke="#3B2D08" strokeWidth="1.2" />
          <path d="M12.3 12H17.5M15.5 12V14.5M17.5 12V14" stroke="#FFD60A" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case MechanicObject.KeyTwoLayer:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="5" fill={color} />
          <rect x="6.5" y="6.5" width="11" height="11" rx="3" fill="#FF6AC6" fillOpacity="0.9" />
          <circle cx="10" cy="12" r="2.1" fill="#FFD60A" />
          <path d="M12 12H16M14.5 12V14" stroke="#FFD60A" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case MechanicObject.AxisBlock:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="5" fill={color} fillOpacity="0.85" />
          <path d="M7 12H17M9.5 9.5L7 12L9.5 14.5M14.5 9.5L17 12L14.5 14.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case MechanicObject.Hidden:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="5" fill="#5B6479" stroke="#909BB3" strokeWidth="1.4" />
          <text x="12" y="16" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="800">?</text>
        </svg>
      );
    case MechanicObject.QueueKey:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="5" fill="#1F5136" stroke="#30D158" strokeWidth="1.5" />
          <circle cx="10" cy="12" r="2.5" stroke="#62F59A" strokeWidth="1.8" />
          <path d="M12.5 12H17M15.5 12V14.5" stroke="#62F59A" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case MechanicObject.Bomb:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="5" fill="#4C1518" stroke="#FF453A" strokeWidth="1.5" />
          <circle cx="11.5" cy="13.5" r="4.5" fill="#1A1D26" stroke="#FF6961" strokeWidth="1.4" />
          <path d="M14.5 9.5L16.5 7.5" stroke="#FFD60A" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="17.2" cy="6.8" r="1.3" fill="#FFD60A" />
        </svg>
      );
    case MechanicObject.ColorLock:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="5" fill={color} fillOpacity="0.82" />
          <rect x="8" y="11" width="8" height="6" rx="1.8" fill="#181A21" stroke="#FFFFFF" strokeWidth="1.3" />
          <path d="M9.8 11V9.2C9.8 7.9 10.8 7 12 7C13.2 7 14.2 7.9 14.2 9.2V11" stroke="#FFFFFF" strokeWidth="1.5" />
        </svg>
      );
    case MechanicObject.Crate:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="4" fill="#A66D36" stroke="#E5B26E" strokeWidth="1.6" />
          <path d="M6 6L18 18M18 6L6 18" stroke="#5C3A14" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case MechanicObject.Stone:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="5" fill="#687082" stroke="#9EA7BA" strokeWidth="1.5" />
          <path d="M7 9L11 7L17 10L15 16L8 15Z" fill="#4B5263" />
        </svg>
      );
    case MechanicObject.ChainLock:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="5" fill="#2A203B" stroke="#BF5AF2" strokeWidth="1.6" />
          <path d="M7 7L17 17M17 7L7 17" stroke="#D8A6FF" strokeWidth="2.2" strokeDasharray="3 2" strokeLinecap="round" />
          <circle cx="12" cy="12" r="2.6" fill="#FFD60A" />
        </svg>
      );
    case MechanicObject.StaticRock:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <polygon points="6,19 4,11 9,5 17,6 20,13 16,19" fill="#4B5263" stroke="#7E889E" strokeWidth="1.5" />
        </svg>
      );
    case MechanicObject.Lock:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="4" y="4" width="16" height="16" rx="4" fill="#3B2F1D" stroke="#FFD60A" strokeWidth="1.5" />
          <rect x="8.2" y="11" width="7.6" height="5.5" rx="1.5" fill="#FFD60A" />
          <path d="M10 11V9.2C10 8 10.9 7.2 12 7.2C13.1 7.2 14 8 14 9.2V11" stroke="#FFD60A" strokeWidth="1.6" />
        </svg>
      );
    case MechanicObject.BrickWall:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="4" width="18" height="16" rx="3" fill="#B45338" stroke="#E88B70" strokeWidth="1.4" />
          <path d="M3 10H21M3 15H21M9 4V10M15 10V15M10 15V20" stroke="#4D1E12" strokeWidth="1.4" />
        </svg>
      );
    case MechanicObject.SpawnPipe:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="4" y="4" width="16" height="16" rx="6" fill="#2A344B" stroke="#8BA7EF" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="4.5" fill={color} stroke="#FFFFFF" strokeWidth="1.4" />
        </svg>
      );
    case MechanicObject.GlassPipe:
    case MechanicObject.Pipe:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect
            x="3"
            y="3"
            width="18"
            height="18"
            rx="5"
            fill={type === MechanicObject.Pipe ? '#2D2242' : '#1E3247'}
            stroke={type === MechanicObject.Pipe ? '#C79BF2' : '#50B5FF'}
            strokeWidth="1.6"
          />
          <path d="M12 7V16M8.5 13L12 16.5L15.5 13" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case MechanicObject.MegaCrate:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="2.5" y="2.5" width="19" height="19" rx="4" fill="#C28240" stroke="#F4C78D" strokeWidth="1.6" />
          <path d="M6 6L18 18M18 6L6 18" stroke="#5C3812" strokeWidth="2" />
        </svg>
      );
    case MechanicObject.Curtain:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
          <rect x="3" y="3" width="18" height="18" rx="4" fill="#6E39B8" fillOpacity="0.45" stroke="#C79BF2" strokeWidth="1.6" />
          <path d="M3 8C6 10 9 10 12 8C15 10 18 10 21 8" stroke="#E5CCFF" strokeWidth="1.6" />
        </svg>
      );
    default:
      return null;
  }
};
