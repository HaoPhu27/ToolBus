import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import { ColorPickerGrid } from '@/components/ColorPickerGrid';
import { getColorHex, getColorName, getContrastText } from '@/core/color/ColorManager';
import { blockIdsByColor, swapColors } from '@/core/operations/LevelOperations';
import { computePassengerBalance } from '@/core/validator/LevelValidator';
import { useEditorStore } from '@/store/useEditorStore';

/** Passengers / seats per color. Click a color to spotlight it, ⇄ (or right click) to recolor it everywhere. */
export const BalanceStrip: React.FC = () => {
  const level = useEditorStore((s) => s.level);
  const waveIndex = useEditorStore((s) => s.activeWaveIndex);
  const highlightColorId = useEditorStore((s) => s.highlightColorId);
  const setHighlightColorId = useEditorStore((s) => s.setHighlightColorId);
  const setSelectedBlockIds = useEditorStore((s) => s.setSelectedBlockIds);
  const setToolMode = useEditorStore((s) => s.setToolMode);
  const commitLevel = useEditorStore((s) => s.commitLevel);
  const pushToast = useEditorStore((s) => s.pushToast);
  const balance = useMemo(() => computePassengerBalance(level, waveIndex), [level, waveIndex]);
  const [source, setSource] = useState<number | null>(null);
  const [bothWays, setBothWays] = useState(true);

  if (balance.rows.length === 0) return null;
  const toggleSource = (id: number) => setSource((cur) => (cur === id ? null : id));

  return (
    <div className="absolute top-3 left-1/2 z-20 flex w-max max-w-[96%] -translate-x-1/2 flex-col items-center gap-2">
      <div
        className="glass-panel flex max-w-full items-center gap-1.5 overflow-x-auto px-2.5 py-1.5"
        style={{ borderRadius: '999px', boxShadow: 'var(--shadow-pill)' }}
      >
        {balance.rows.map((r) => {
          const hex = getColorHex(r.colorId);
          const active = highlightColorId === r.colorId;
          const color = active ? getContrastText(hex) : r.diff !== 0 ? '#FF867E' : '#E5E9F0';
          return (
            <div
              key={r.colorId}
              onContextMenu={(e) => {
                e.preventDefault();
                toggleSource(r.colorId);
              }}
              className="flex shrink-0 items-center rounded-full font-mono-num text-[11.5px] font-bold"
              style={{
                color,
                backgroundColor: active ? hex : r.diff !== 0 ? 'rgba(255,69,58,0.18)' : 'rgba(255,255,255,0.06)',
                border: `1px solid ${active ? '#FFFFFF' : r.diff !== 0 ? 'rgba(255,69,58,0.5)' : 'rgba(255,255,255,0.12)'}`,
              }}
            >
              <button
                type="button"
                onClick={() => setHighlightColorId(active ? null : r.colorId)}
                title={`#${r.colorId} ${getColorName(r.colorId)}: ${r.totalPassengers} khách / ${r.busSeats} ghế. Bấm để làm nổi màu này`}
                className="flex items-center gap-1.5 py-0.5 pl-2"
              >
                <span className="inline-block h-2.5 w-2.5 rounded-full border border-black/40" style={{ backgroundColor: hex }} />
                {r.totalPassengers}/{r.busSeats}
              </button>
              <button
                type="button"
                onClick={() => toggleSource(r.colorId)}
                title={`Đổi toàn bộ ${getColorName(r.colorId)} sang màu khác`}
                className="px-1.5 py-1 opacity-70 hover:opacity-100"
              >
                <ArrowLeftRight className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>

      {source !== null && (
        <div className="glass-panel w-[320px] max-w-full space-y-2.5 rounded-[14px] p-3">
          <div className="flex items-center gap-2 text-[12.5px] font-semibold text-white">
            <span className="h-4 w-4 rounded" style={{ backgroundColor: getColorHex(source) }} />
            <span className="flex-1">Đổi màu {getColorName(source)} thành…</span>
            <button type="button" onClick={() => setSource(null)} title="Đóng" className="rounded p-1 hover:bg-white/10">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 text-[12px] text-[#C4C9D6]">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={bothWays} onChange={(e) => setBothWays(e.target.checked)} />
              Hoán đổi 2 chiều
            </label>
            <button
              type="button"
              className="ios-btn rounded-[8px] px-2.5 py-1 font-semibold"
              onClick={() => {
                const ids = blockIdsByColor(level, waveIndex, source);
                setToolMode('select');
                setSelectedBlockIds(ids);
                setSource(null);
                pushToast('info', `Đã chọn ${ids.length} khối màu ${getColorName(source)}`);
              }}
            >
              Chọn các khối này
            </button>
          </div>
          <ColorPickerGrid
            value={source}
            compact
            onChange={(to) => {
              if (to !== source) commitLevel(swapColors(level, source, to, bothWays));
              setSource(null);
              setHighlightColorId(null);
            }}
          />
          <p className="text-[11px] text-[#9AA3B8]">Đổi trên mọi wave: khối, ống, thang máy, cổng và cả hàng xe.</p>
        </div>
      )}
    </div>
  );
};
