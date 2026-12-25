import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bus, Minus, Plus, Trash2, Wand2 } from 'lucide-react';
import { getBusColorHex, getColorName } from '@/core/color/ColorManager';
import { GAME_COMPAT } from '@/core/constants/mechanics';
import { convertDataBus } from '@/core/level/DataLevelConvert';
import { addBus, autoFillBuses, removeBus, reorderBus, updateBus } from '@/core/operations/LevelOperations';
import { computePassengerBalance } from '@/core/validator/LevelValidator';
import { useEditorStore } from '@/store/useEditorStore';
import { busFromData } from '@/features/canvas/station';
import { BusArt } from './BusArt';

const DOCKS = GAME_COMPAT.DEFAULT_DOCK_COUNT;
const MIN_SEATS = Math.min(...GAME_COMPAT.BUS_CAPACITIES);
const MAX_SEATS = Math.max(...GAME_COMPAT.BUS_CAPACITIES);
/** Pointer travel before a press on a bus becomes a drag. */
const DRAG_START = 5;
const EDGE_SCROLL = 60;
/** Buses are drawn a little smaller than at the docks so more of the line fits. */
const SCALE = 0.86;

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
  const setToolMode = useEditorStore((s) => s.setToolMode);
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
      return { ...bus, art: busFromData(v, metas.get(bus.id)) };
    });
  }, [wave]);

  const select = (index: number) => {
    setToolMode('select'); // so the palette recolors this bus, not the brush
    setSelectedTarget({ kind: 'bus', index });
  };

  const move = (from: number, to: number) => {
    if (to === from || to < 0 || to >= buses.length) return;
    commitLevel(reorderBus(useEditorStore.getState().level, activeWaveIndex, from, to));
    select(to);
  };

  const setSeats = (index: number, seats: number) => {
    const bus = buses[index];
    if (!bus || seats === bus.capacity) return;
    if (!GAME_COMPAT.BUS_CAPACITIES.includes(seats)) {
      pushToast('warning', `Xe trong game chỉ có ${MIN_SEATS}–${MAX_SEATS} ghế`);
      return;
    }
    commitLevel(updateBus(level, activeWaveIndex, index, bus.idColor, seats));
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

    // The line runs right to left, then on to the next row
    const gapAt = (x: number, y: number) => {
      const cards = cardRefs.current.slice(0, buses.length);
      const index = cards.findIndex((el) => {
        const r = el?.getBoundingClientRect();
        return r !== undefined && (y < r.top || (y < r.bottom + 4 && x > r.left + r.width / 2));
      });
      return index < 0 ? cards.length : index;
    };
    const show = (x: number, y: number) => {
      current = { from: press.index, gap: gapAt(x, y), x, y };
      setDrag(current);
    };
    const scrollAtEdge = () => {
      const road = roadRef.current;
      if (road && current) {
        const r = road.getBoundingClientRect();
        const before = road.scrollTop;
        if (current.y < r.top + EDGE_SCROLL) road.scrollTop -= 10;
        else if (current.y > r.bottom - EDGE_SCROLL) road.scrollTop += 10;
        if (road.scrollTop !== before) show(current.x, current.y);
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

  return (
    <div
      className="glass-panel flex min-h-0 basis-2/5 flex-col overflow-hidden select-none @min-[440px]:basis-[43%]"
      style={{ borderRadius: 'var(--radius-panel)' }}
    >
      {/* Summary, auto-fill and add buttons */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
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
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] text-[#C4C9D6]">Thêm xe {getColorName(brushColorId)}</span>
          {GAME_COMPAT.BUS_CAPACITIES.map((cap) => (
            <button
              key={cap}
              type="button"
              onClick={() => {
                commitLevel(addBus(level, activeWaveIndex, brushColorId, cap));
                requestAnimationFrame(() => roadRef.current?.scrollTo({ top: roadRef.current.scrollHeight }));
              }}
              title={`Thêm xe ${cap} ghế màu ${getColorName(brushColorId)} vào cuối hàng`}
              className="ios-btn flex h-9 min-w-10 items-center justify-center gap-0.5 rounded-[9px] px-2 text-[14px] font-bold"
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
            className="ios-btn flex h-9 items-center gap-1.5 rounded-[9px] px-3 text-[13px] font-semibold text-[#66B2FF]"
          >
            <Wand2 className="h-4 w-4" />
            <span>Auto-fill</span>
          </button>
        </div>
      </div>

      {/* Seats of the selected bus */}
      <div className="flex h-11 shrink-0 items-center gap-2 border-t border-white/10 px-3 text-[13px]">
        {buses[selectedIndex] ? (
          <>
            <span className="h-4 w-4 shrink-0 rounded" style={{ backgroundColor: getBusColorHex(buses[selectedIndex].idColor) }} />
            <label htmlFor="bus-seats" className="font-semibold whitespace-nowrap text-white">
              Xe {selectedIndex + 1}: số ghế
            </label>
            <button
              type="button"
              title="Bớt 1 ghế"
              disabled={buses[selectedIndex].capacity <= MIN_SEATS}
              onClick={() => setSeats(selectedIndex, buses[selectedIndex].capacity - 1)}
              className="ios-btn flex h-8 w-8 items-center justify-center rounded-[8px] disabled:opacity-40"
            >
              <Minus className="h-4 w-4" />
            </button>
            <SeatInput
              key={buses[selectedIndex].id}
              value={buses[selectedIndex].capacity}
              onCommit={(seats) => setSeats(selectedIndex, seats)}
            />
            <button
              type="button"
              title="Thêm 1 ghế"
              disabled={buses[selectedIndex].capacity >= MAX_SEATS}
              onClick={() => setSeats(selectedIndex, buses[selectedIndex].capacity + 1)}
              className="ios-btn flex h-8 w-8 items-center justify-center rounded-[8px] disabled:opacity-40"
            >
              <Plus className="h-4 w-4" />
            </button>
          </>
        ) : (
          <span className="text-[#9AA3B8]">Bấm vào một xe để sửa số ghế</span>
        )}
      </div>

      {/* The line starts top right with the buses at the docks and runs right to left, row after row */}
      <div
        ref={roadRef}
        role="listbox"
        aria-label="Thứ tự xe"
        className="flex min-h-0 flex-1 flex-row-reverse flex-wrap content-start items-center gap-y-1.5 overflow-x-hidden overflow-y-auto p-2"
        style={{ background: '#566385' }}
      >
        {buses.length === 0 && (
          <span className="px-3 text-[14px] font-semibold text-white/85">
            Chưa có xe. Bấm Auto-fill để tự sinh, hoặc thêm từng xe bằng các nút phía trên.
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
                title="Kéo để đổi vị trí. Bàn phím: → lên trước, ← lùi sau, 2–6 đổi số ghế, Delete để xoá"
                onPointerDown={(e) => {
                  if (e.button === 0) setPress({ index: i, x: e.clientX, y: e.clientY });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                    const to = i + (e.key === 'ArrowRight' ? -1 : 1);
                    move(i, to);
                    cardRefs.current[to]?.focus();
                  } else if (e.key === 'Delete') remove(i);
                  else if (/^[0-9]$/.test(e.key)) {
                    select(i);
                    setSeats(i, Number(e.key));
                  } else if (e.key === 'Enter') select(i);
                  else return;
                  e.preventDefault();
                  e.stopPropagation();
                }}
                className="group relative flex shrink-0 cursor-grab touch-none flex-col items-center gap-1 rounded-[14px] px-1 pt-1 pb-0.5 outline-none hover:bg-white/10 focus-visible:bg-white/10"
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
                <BusArt bus={bus.art} scale={SCALE} />
              </div>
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
          <BusArt bus={buses[drag.from].art} />
        </div>
      )}
    </div>
  );
});

/** Takes a valid number as soon as it is typed; anything else is checked on Enter or when leaving the field. */
const SeatInput: React.FC<{ value: number; onCommit: (seats: number) => void }> = ({ value, onCommit }) => {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    if (text !== '') onCommit(Number(text));
    setText(String(value));
  };
  return (
    <input
      id="bus-seats"
      type="number"
      inputMode="numeric"
      min={MIN_SEATS}
      max={MAX_SEATS}
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setText(e.target.value);
        if (GAME_COMPAT.BUS_CAPACITIES.includes(Number(e.target.value))) onCommit(Number(e.target.value));
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
      onBlur={commit}
      className="inset-track h-8 w-14 rounded-[8px] text-center font-mono-num text-[15px] font-bold text-white outline-none"
    />
  );
};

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
