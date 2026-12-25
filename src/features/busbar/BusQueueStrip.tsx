import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bus, Plus, Trash2, Wand2 } from 'lucide-react';
import { getBusColorHex, getColorName } from '@/core/color/ColorManager';
import { GAME_COMPAT } from '@/core/constants/mechanics';
import { convertDataBus } from '@/core/level/DataLevelConvert';
import { addBus, autoFillBuses, removeBus, reorderBus } from '@/core/operations/LevelOperations';
import { computePassengerBalance } from '@/core/validator/LevelValidator';
import { useEditorStore } from '@/store/useEditorStore';
import { BusArt } from './BusArt';

const DOCKS = GAME_COMPAT.DEFAULT_DOCK_COUNT;
/** Pointer travel before a press on a bus becomes a drag. */
const DRAG_START = 5;
const EDGE_SCROLL = 70;

interface Drag {
  from: number;
  /** Gap the bus would drop into: 0 = before the first bus, n = after the last. */
  gap: number;
  x: number;
  y: number;
}

export const BusQueueStrip: React.FC = React.memo(() => {
  const level = useEditorStore((s) => s.level);
  const activeWaveIndex = useEditorStore((s) => s.activeWaveIndex);
  const brushColorId = useEditorStore((s) => s.brush.colorId);
  const selectedTarget = useEditorStore((s) => s.selectedTarget);
  const setSelectedTarget = useEditorStore((s) => s.setSelectedTarget);
  const setInspectorTab = useEditorStore((s) => s.setInspectorTab);
  const commitLevel = useEditorStore((s) => s.commitLevel);
  const pushToast = useEditorStore((s) => s.pushToast);

  const roadRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [press, setPress] = useState<{ index: number; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  const wave = level.DataWaves[activeWaveIndex];
  const balance = useMemo(() => computePassengerBalance(level, activeWaveIndex), [level, activeWaveIndex]);
  const buses = useMemo(() => {
    const metas = new Map((wave?.DataObjectBusMetas ?? []).map((m) => [m.BusID, m]));
    return (wave?.DataBusQueue ?? []).map((v) => {
      const bus = convertDataBus(v);
      return { ...bus, meta: metas.get(bus.id) };
    });
  }, [wave]);

  const select = (index: number) => {
    setSelectedTarget({ kind: 'bus', index });
    setInspectorTab('inspect');
  };

  const move = (from: number, to: number) => {
    if (to === from || to < 0 || to >= buses.length) return;
    commitLevel(reorderBus(useEditorStore.getState().level, activeWaveIndex, from, to));
    select(to);
  };

  const remove = (index: number) => {
    commitLevel(removeBus(level, activeWaveIndex, index));
    if (selectedTarget?.kind === 'bus') setSelectedTarget(null);
  };

  // Press, drag and drop follow the pointer on the whole window, so leaving the strip does not lose the bus
  useEffect(() => {
    if (!press) return;
    let current: Drag | null = null;
    let frame = 0;

    const gapAt = (x: number) => {
      const cards = cardRefs.current.slice(0, buses.length);
      const index = cards.findIndex((el) => {
        const r = el?.getBoundingClientRect();
        return r !== undefined && x < r.left + r.width / 2;
      });
      return index < 0 ? cards.length : index;
    };
    const show = (x: number, y: number) => {
      current = { from: press.index, gap: gapAt(x), x, y };
      setDrag(current);
    };
    const scrollAtEdge = () => {
      const road = roadRef.current;
      if (road && current) {
        const r = road.getBoundingClientRect();
        const before = road.scrollLeft;
        if (current.x < r.left + EDGE_SCROLL) road.scrollLeft -= 12;
        else if (current.x > r.right - EDGE_SCROLL) road.scrollLeft += 12;
        if (road.scrollLeft !== before) show(current.x, current.y);
      }
      frame = requestAnimationFrame(scrollAtEdge);
    };
    const stop = () => {
      setPress(null);
      setDrag(null);
    };
    const onMove = (e: PointerEvent) => {
      if (!current && Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_START) return;
      if (!current) frame = requestAnimationFrame(scrollAtEdge);
      show(e.clientX, e.clientY);
    };
    const onUp = () => {
      if (current) move(current.from, current.gap > current.from ? current.gap - 1 : current.gap);
      else select(press.index);
      stop();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stop();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [press]);

  if (!wave) return null;

  const selectedIndex = selectedTarget?.kind === 'bus' ? selectedTarget.index : -1;
  const dropsHere = (gap: number) => drag !== null && drag.gap === gap && gap !== drag.from && gap !== drag.from + 1;
  const art = (i: number) => (
    <BusArt
      colorId={buses[i].idColor}
      capacity={buses[i].capacity}
      preSeated={buses[i].meta?.PreSeatedCount ?? 0}
      secondaryId={buses[i].meta?.IDColorSecondary ?? 0}
      seatColors={buses[i].meta?.ListIDColors ?? NO_COLORS}
    />
  );

  return (
    <div
      className="glass-panel flex shrink-0 flex-col overflow-hidden select-none"
      style={{ height: 'var(--busbar-h)', borderRadius: 'var(--radius-panel)' }}
    >
      {/* Summary, auto-fill and add buttons */}
      <div className="flex h-12 shrink-0 items-center gap-3 px-4">
        <div className="flex shrink-0 items-center gap-2 text-[14px] font-bold text-white">
          <Bus className="h-4.5 w-4.5 text-[#0A84FF]" />
          <span>
            Hàng xe W{activeWaveIndex + 1}: {buses.length} xe
          </span>
        </div>
        <span
          className="shrink-0 rounded-md px-2 py-1 font-mono-num text-[12.5px] font-semibold"
          style={
            balance.diff === 0 && balance.isBalancedByColor
              ? { backgroundColor: 'var(--sem-ok-bg)', color: '#5EE883' }
              : balance.diff === 0
                ? { backgroundColor: 'var(--sem-warn-bg)', color: '#FFC466' }
                : { backgroundColor: 'var(--sem-error-bg)', color: '#FF867E' }
          }
        >
          {balance.totalPassengers} khách / {balance.totalBusSeats} ghế
        </span>
        <span className="hidden min-w-0 truncate text-[12px] text-[#9AA3B8] lg:inline">
          Kéo xe để đổi thứ tự, bấm để sửa
        </span>

        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <span className="hidden text-[12px] text-[#C4C9D6] md:inline">Thêm xe {getColorName(brushColorId)}</span>
          {GAME_COMPAT.BUS_CAPACITIES.map((cap) => (
            <button
              key={cap}
              type="button"
              onClick={() => {
                commitLevel(addBus(level, activeWaveIndex, brushColorId, cap));
                requestAnimationFrame(() => roadRef.current?.scrollTo({ left: roadRef.current.scrollWidth }));
              }}
              title={`Thêm xe ${cap} ghế màu ${getColorName(brushColorId)} vào cuối hàng`}
              className="ios-btn flex h-9 min-w-11 items-center justify-center gap-0.5 rounded-[9px] px-2 text-[14px] font-bold"
              style={{ boxShadow: `inset 0 -4px 0 ${getBusColorHex(brushColorId)}` }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="font-mono-num">{cap}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              commitLevel(autoFillBuses(level, activeWaveIndex, GAME_COMPAT.BUS_CAPACITIES));
              pushToast('success', `Đã Auto-fill hàng xe cân bằng cho Wave ${activeWaveIndex + 1}`);
            }}
            title="Tự sinh lại toàn bộ hàng xe khớp số khách từng màu"
            className="ios-btn ml-1.5 flex h-9 items-center gap-1.5 rounded-[9px] px-3 text-[13px] font-semibold text-[#66B2FF]"
          >
            <Wand2 className="h-4 w-4" />
            <span>Auto-fill</span>
          </button>
        </div>
      </div>

      {/* Road: the first buses stand at the docks, the rest wait behind them */}
      <div
        ref={roadRef}
        role="listbox"
        aria-label="Thứ tự xe"
        className="relative flex min-h-0 flex-1 items-center overflow-x-auto px-3"
        style={{ background: 'linear-gradient(180deg, #59618A 0%, #4C5378 100%)' }}
        onWheel={(e) => {
          if (e.deltaY !== 0) e.currentTarget.scrollLeft += e.deltaY;
        }}
      >
        {buses.length === 0 && (
          <span className="px-3 text-[14px] font-semibold text-white/85">
            Chưa có xe. Bấm Auto-fill để tự sinh, hoặc thêm từng xe ở góc phải.
          </span>
        )}
        {buses.map((bus, i) => {
          const docked = i < DOCKS;
          const selected = i === selectedIndex;
          return (
            <React.Fragment key={bus.id}>
              <DropGap active={dropsHere(i)} />
              <div
                ref={(el) => {
                  cardRefs.current[i] = el;
                }}
                role="option"
                aria-selected={selected}
                aria-label={`Xe ${i + 1}: ${getColorName(bus.idColor)}, ${bus.capacity} ghế`}
                tabIndex={0}
                title="Kéo để đổi vị trí. Bàn phím: ← → để dời, Delete để xoá"
                onPointerDown={(e) => {
                  if (e.button === 0) setPress({ index: i, x: e.clientX, y: e.clientY });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                    const to = i + (e.key === 'ArrowLeft' ? -1 : 1);
                    move(i, to);
                    cardRefs.current[to]?.focus();
                  } else if (e.key === 'Delete') remove(i);
                  else if (e.key === 'Enter') select(i);
                  else return;
                  e.preventDefault();
                  e.stopPropagation();
                }}
                className="group relative flex shrink-0 cursor-grab touch-none flex-col items-center gap-1 rounded-[14px] px-2 pt-1.5 pb-1 outline-none hover:bg-white/10 focus-visible:bg-white/10"
                style={{
                  border: selected ? '2.5px solid #FFFFFF' : docked ? '2.5px dashed rgba(255,255,255,0.6)' : '2.5px solid transparent',
                  backgroundColor: selected ? 'rgba(10,132,255,0.45)' : undefined,
                  opacity: drag?.from === i ? 0.3 : 1,
                }}
              >
                <div className="flex h-5 w-full items-center gap-1.5 text-[13px] font-bold text-white">
                  <span className="rounded-md bg-black/45 px-1.5 font-mono-num">{i + 1}</span>
                  {docked && <span className="whitespace-nowrap text-[12px]">Bến {i + 1}</span>}
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => remove(i)}
                    title="Xoá xe"
                    className={`ml-auto rounded-md bg-black/45 p-1 text-[#FF9B95] hover:bg-[#FF453A] hover:text-white ${
                      selected ? '' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {art(i)}
              </div>
              {i === DOCKS - 1 && buses.length > DOCKS && (
                <div className="mx-2 h-24 w-1 shrink-0 rounded-full bg-white/45" title="Các xe phía sau đang chờ vào bến" />
              )}
            </React.Fragment>
          );
        })}
        <DropGap active={dropsHere(buses.length)} />
      </div>

      {drag && buses[drag.from] && (
        <div
          className="pointer-events-none fixed z-[100] -translate-x-1/2 -translate-y-1/2 -rotate-2"
          style={{ left: drag.x, top: drag.y, filter: 'drop-shadow(0 10px 12px rgba(0,0,0,0.5))' }}
        >
          {art(drag.from)}
        </div>
      )}
    </div>
  );
});

const NO_COLORS: number[] = [];

/** Space between two buses; opens up where the dragged bus would land. */
const DropGap: React.FC<{ active: boolean }> = ({ active }) => (
  <div
    className="h-24 shrink-0 rounded-[10px]"
    style={{
      width: active ? 56 : 6,
      border: active ? '3px dashed #FFD60A' : 'none',
      backgroundColor: active ? 'rgba(255,214,10,0.25)' : undefined,
    }}
  />
);
