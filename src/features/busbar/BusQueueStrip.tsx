import React, { useMemo } from 'react';
import { Bus, Plus, Wand2, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { getBusColorHex, getContrastText, getShadowColorHex } from '@/core/color/ColorManager';
import { GAME_COMPAT } from '@/core/constants/mechanics';
import { convertDataBus } from '@/core/level/DataLevelConvert';
import { addBus, autoFillBuses, removeBus, reorderBus } from '@/core/operations/LevelOperations';
import { computePassengerBalance } from '@/core/validator/LevelValidator';
import { useEditorStore } from '@/store/useEditorStore';

export const BusQueueStrip: React.FC = React.memo(() => {
  const level = useEditorStore((s) => s.level);
  const activeWaveIndex = useEditorStore((s) => s.activeWaveIndex);
  const brushColorId = useEditorStore((s) => s.brush.colorId);
  const selectedTarget = useEditorStore((s) => s.selectedTarget);
  const setSelectedTarget = useEditorStore((s) => s.setSelectedTarget);
  const setInspectorTab = useEditorStore((s) => s.setInspectorTab);
  const commitLevel = useEditorStore((s) => s.commitLevel);
  const pushToast = useEditorStore((s) => s.pushToast);

  const wave = level.DataWaves[activeWaveIndex];
  const balance = useMemo(() => computePassengerBalance(level, activeWaveIndex), [level, activeWaveIndex]);

  if (!wave) return null;

  const metaByBus = new Map(wave.DataObjectBusMetas.map((m) => [m.BusID, m]));

  return (
    <div
      className="glass-panel flex h-[92px] shrink-0 items-center gap-3 px-4"
      style={{ borderRadius: 'var(--radius-panel)' }}
    >
      {/* Left Summary + Auto-Fill */}
      <div className="flex shrink-0 flex-col gap-1.5 pr-1">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
          <Bus className="h-3.5 w-3.5 text-[#0A84FF]" />
          <span>Bus Queue W{activeWaveIndex + 1}</span>
          <span
            className="rounded-full px-1.5 py-0.5 font-mono-num text-[10px]"
            style={{ backgroundColor: 'rgba(255,255,255,0.09)', color: '#D0D6E4' }}
          >
            {wave.DataBusQueue.length}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="rounded-md px-1.5 py-0.5 font-mono-num text-[11px] font-semibold"
            style={
              balance.diff === 0 && balance.isBalancedByColor
                ? { backgroundColor: 'var(--sem-ok-bg)', color: '#5EE883' }
                : balance.diff === 0
                  ? { backgroundColor: 'var(--sem-warn-bg)', color: '#FFC466' }
                  : { backgroundColor: 'var(--sem-error-bg)', color: '#FF867E' }
            }
          >
            {balance.totalPassengers}/{balance.totalBusSeats} ghế
          </span>
          <button
            onClick={() => {
              commitLevel(autoFillBuses(level, activeWaveIndex, GAME_COMPAT.BUS_CAPACITIES));
              pushToast('success', `Đã Auto-fill hàng xe cân bằng cho Wave ${activeWaveIndex + 1}`);
            }}
            title="Tự sinh hàng xe buýt khớp 100% số khách từng màu"
            className="ios-btn flex h-8 items-center gap-1.5 rounded-[9px] px-3 text-[12px] font-semibold text-[#66B2FF]"
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span>Auto-fill</span>
          </button>
        </div>
      </div>

      <div className="h-11 w-px shrink-0 bg-white/10" />

      {/* Horizontal Bus Cards with Miniature Seat Dots */}
      <div className="flex flex-1 items-center gap-2 overflow-x-auto py-1">
        {wave.DataBusQueue.map((bv, idx) => {
          const b = convertDataBus(bv);
          const meta = metaByBus.get(b.id);
          const hex = getBusColorHex(b.idColor);
          const shadow = getShadowColorHex(b.idColor);
          const fg = getContrastText(hex);
          const preSeated = meta?.PreSeatedCount ?? 0;
          const isSelected = selectedTarget?.kind === 'bus' && selectedTarget.index === idx;

          return (
            <div
              key={`${b.id}-${idx}`}
              onClick={() => {
                setSelectedTarget({ kind: 'bus', index: idx });
                setInspectorTab('inspect');
              }}
              className="group relative flex h-[58px] min-w-[88px] shrink-0 cursor-pointer flex-col justify-between rounded-[11px] px-2.5 py-1.5 transition hover:-translate-y-0.5"
              style={{
                backgroundColor: hex,
                color: fg,
                border: isSelected ? '2px solid #FFFFFF' : '1px solid rgba(0,0,0,0.35)',
                boxShadow: isSelected
                  ? `0 0 0 2px var(--accent), 0 4px 12px rgba(0,0,0,0.45)`
                  : `0 3px 0 ${shadow}, 0 4px 10px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.32)`,
              }}
            >
              {/* Top row: queue order & ID */}
              <div className="flex items-center justify-between font-mono-num text-[10px] font-bold">
                <span>#{idx + 1}</span>
                <span className="opacity-85">ID {b.id}</span>
              </div>

              {/* Bottom row: seat dots visualizer */}
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-[3px]">
                  {Array.from({ length: Math.min(b.capacity, 6) }, (_, si) => (
                    <span
                      key={si}
                      className="inline-block h-[7px] w-[7px] rounded-full"
                      style={{
                        backgroundColor:
                          si < preSeated
                            ? fg
                            : fg === '#FFFFFF'
                              ? 'rgba(255,255,255,0.35)'
                              : 'rgba(0,0,0,0.22)',
                        border: `1px solid ${fg === '#FFFFFF' ? 'rgba(255,255,255,0.65)' : 'rgba(0,0,0,0.4)'}`,
                      }}
                    />
                  ))}
                </div>
                <span className="font-mono-num text-[10px] font-extrabold">{b.capacity}</span>
              </div>

              {/* Hover quick reorder / delete pill */}
              <div
                className="glass-panel absolute -top-2.5 right-0 hidden items-center gap-0.5 rounded-[7px] p-0.5 text-white group-hover:flex"
                onClick={(e) => e.stopPropagation()}
              >
                {idx > 0 && (
                  <button
                    onClick={() => commitLevel(reorderBus(level, activeWaveIndex, idx, idx - 1))}
                    className="rounded p-0.5 hover:bg-white/15"
                    title="Đẩy lên trước"
                  >
                    <ChevronLeft className="h-3 w-3" />
                  </button>
                )}
                {idx < wave.DataBusQueue.length - 1 && (
                  <button
                    onClick={() => commitLevel(reorderBus(level, activeWaveIndex, idx, idx + 1))}
                    className="rounded p-0.5 hover:bg-white/15"
                    title="Đẩy ra sau"
                  >
                    <ChevronRight className="h-3 w-3" />
                  </button>
                )}
                <button
                  onClick={() => {
                    commitLevel(removeBus(level, activeWaveIndex, idx));
                    if (isSelected) setSelectedTarget(null);
                  }}
                  className="rounded p-0.5 text-[#FF453A] hover:bg-[#FF453A]/20"
                  title="Xoá xe"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          );
        })}

        {/* Quick add bus pills (2 / 3 / 4 / 5 / 6) */}
        <div className="flex shrink-0 items-center gap-1.5 pl-1">
          {GAME_COMPAT.BUS_CAPACITIES.map((cap) => (
            <button
              key={cap}
              onClick={() => commitLevel(addBus(level, activeWaveIndex, brushColorId, cap))}
              title={`Thêm xe ${cap} ghế màu #${brushColorId}`}
              className="ios-btn flex h-[58px] w-[50px] flex-col items-center justify-center rounded-[11px] text-[12.5px] font-bold"
            >
              <Plus className="h-3.5 w-3.5 text-[#66B2FF]" />
              <span className="font-mono-num">{cap}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
});
