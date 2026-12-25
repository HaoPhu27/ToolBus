import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Trash2, X } from 'lucide-react';
import { COLOR_DRAG_TYPE, ColorPickerGrid } from '@/components/ColorPickerGrid';
import { getColorHex, getColorName, getShadowColorHex } from '@/core/color/ColorManager';
import { editPipeItem, movePipeItem } from '@/core/operations/LevelOperations';
import { useEditorStore } from '@/store/useEditorStore';
import { itemLength, PipeLane } from './laneLayout';

const FLOW = { left: 'row-reverse', right: 'row', top: 'column-reverse', bottom: 'column' } as const;
const OPPOSITE = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const;
const DRAG_START = 4;

interface ItemRef {
  pipeId: number;
  index: number;
}

/** Queue niches behind the block pipes: drag to reorder, drop a palette color on a block, click a block to edit it. */
export const PipeLanes: React.FC<{ lanes: PipeLane[] }> = ({ lanes }) => {
  const waveIndex = useEditorStore((s) => s.activeWaveIndex);
  const brushColorId = useEditorStore((s) => s.brush.colorId);
  const commitLevel = useEditorStore((s) => s.commitLevel);

  const [press, setPress] = useState<(ItemRef & { x: number; y: number }) | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number; to: { pipeId: number; gap: number } | null } | null>(null);
  const [colorOver, setColorOver] = useState<string | null>(null);
  const [editing, setEditing] = useState<(ItemRef & { x: number; y: number }) | null>(null);
  const laneRefs = useRef(new Map<number, HTMLDivElement>());

  const level = () => useEditorStore.getState().level;
  const edit = (pipeId: number, index: number, change: { colorId?: number; cells?: number } | null) =>
    commitLevel(editPipeItem(level(), waveIndex, pipeId, index, change));

  useEffect(() => {
    if (!press) return;
    let current: typeof drag = null;
    const targetAt = (x: number, y: number) => {
      for (const lane of lanes) {
        const el = laneRefs.current.get(lane.pipeId);
        const r = el?.getBoundingClientRect();
        if (!el || !r || x < r.left - 8 || x > r.right + 8 || y < r.top - 8 || y > r.bottom + 8) continue;
        // Distance from the pipe, whichever way the niche runs
        const along = (px: number, py: number) =>
          lane.side === 'left' ? r.right - px : lane.side === 'right' ? px - r.left : lane.side === 'top' ? r.bottom - py : py - r.top;
        const gap = [...el.querySelectorAll('[data-item]')].filter((item) => {
          const b = item.getBoundingClientRect();
          return along(b.left + b.width / 2, b.top + b.height / 2) < along(x, y);
        }).length;
        return { pipeId: lane.pipeId, gap };
      }
      return null;
    };
    const stop = () => {
      setPress(null);
      setDrag(null);
    };
    const onMove = (e: PointerEvent) => {
      if (!current && Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_START) return;
      current = { x: e.clientX, y: e.clientY, to: targetAt(e.clientX, e.clientY) };
      setDrag(current);
    };
    const onUp = () => {
      if (!current) setEditing(press);
      else if (current.to) {
        commitLevel(movePipeItem(level(), waveIndex, press, { pipeId: current.to.pipeId, index: current.to.gap }));
      }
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
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [press]);

  /** Lets a color dragged from the palette land on an element. */
  const colorDrop = (key: string, onDrop: (colorId: number) => void) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(COLOR_DRAG_TYPE)) return;
      e.preventDefault();
      setColorOver(key);
    },
    onDragLeave: () => setColorOver((cur) => (cur === key ? null : cur)),
    onDrop: (e: React.DragEvent) => {
      const colorId = Number(e.dataTransfer.getData(COLOR_DRAG_TYPE));
      e.preventDefault();
      setColorOver(null);
      if (colorId > 0) onDrop(colorId);
    },
  });

  const edited = editing && lanes.find((l) => l.pipeId === editing.pipeId)?.items[editing.index];
  const lifted = drag && press ? lanes.find((l) => l.pipeId === press.pipeId)?.items[press.index] : undefined;

  return (
    <>
      {lanes.map((lane) => {
        const horizontal = lane.side === 'left' || lane.side === 'right';
        const marker = (gap: number) =>
          drag?.to?.pipeId === lane.pipeId && drag.to.gap === gap ? (
            <span
              className="shrink-0 rounded-full bg-[#0A84FF]"
              style={horizontal ? { width: 4, height: 30, margin: '0 -2px' } : { width: 30, height: 4, margin: '-2px 0' }}
            />
          ) : null;
        return (
          <div
            key={lane.pipeId}
            ref={(el) => {
              if (el) laneRefs.current.set(lane.pipeId, el);
              else laneRefs.current.delete(lane.pipeId);
            }}
            className="absolute z-10 flex items-center gap-[3px] rounded-[10px] border-2 p-[3px]"
            style={{
              left: lane.x,
              top: lane.y,
              width: lane.w,
              height: lane.h,
              flexDirection: FLOW[lane.side],
              backgroundColor: '#2F4F96',
              borderColor: lane.detached ? '#FFD60A' : '#25293F',
              boxShadow: 'inset 0 2px 5px rgba(0,0,0,0.45)',
            }}
            title={lane.detached ? `Hàng đợi của ống #${lane.pipeId}` : undefined}
          >
            {lane.detached && (
              // Leads back to the pipe over whatever stands between
              <span
                className="pointer-events-none absolute"
                style={{
                  [OPPOSITE[lane.side]]: -lane.link,
                  ...(horizontal
                    ? { top: '50%', width: lane.link, borderTop: '4px dotted #FFD60A', marginTop: -2 }
                    : { left: '50%', height: lane.link, borderLeft: '4px dotted #FFD60A', marginLeft: -2 }),
                  filter: 'drop-shadow(0 0 1.5px #25293F)',
                }}
              />
            )}
            {lane.items.map((item, index) => {
              const key = `${lane.pipeId}:${index}`;
              const size = itemLength(item.cells);
              const isLifted = drag !== null && press?.pipeId === lane.pipeId && press.index === index;
              return (
                <React.Fragment key={index}>
                  {marker(index)}
                  <button
                    type="button"
                    data-item={index}
                    aria-label={`Khối ${index + 1} trong ống ${lane.pipeId}: ${getColorName(item.colorId)}`}
                    title={`${index + 1}. ${getColorName(item.colorId)}, ${item.cells} ô. Kéo để đổi thứ tự, bấm để sửa, hoặc thả màu từ bảng màu vào đây`}
                    onPointerDown={(e) => {
                      if (e.button === 0) setPress({ pipeId: lane.pipeId, index, x: e.clientX, y: e.clientY });
                    }}
                    {...colorDrop(key, (colorId) => edit(lane.pipeId, index, { colorId }))}
                    className="flex shrink-0 cursor-grab touch-none items-center justify-center rounded-[8px] text-[13px] font-black text-white"
                    style={{
                      width: horizontal ? size : 28,
                      height: horizontal ? 28 : size,
                      backgroundColor: getColorHex(item.colorId),
                      boxShadow: `inset 0 -4px 0 ${getShadowColorHex(item.colorId)}`,
                      outline: colorOver === key ? '3px solid #FFFFFF' : '1.5px solid #25293F',
                      opacity: isLifted ? 0.3 : 1,
                      textShadow: '0 0 3px #000, 0 1px 2px #000',
                    }}
                  >
                    {index + 1}
                  </button>
                </React.Fragment>
              );
            })}
            {marker(lane.items.length)}
            <button
              type="button"
              onClick={() => edit(lane.pipeId, lane.items.length, { colorId: brushColorId })}
              {...colorDrop(`${lane.pipeId}:+`, (colorId) => edit(lane.pipeId, lane.items.length, { colorId }))}
              title={`Thêm khối ${getColorName(brushColorId)} vào cuối, hoặc thả màu vào đây`}
              aria-label={`Thêm khối vào ống ${lane.pipeId}`}
              className="flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-[7px] border-2 border-dashed border-white/70 text-white hover:bg-white/20"
              style={{ backgroundColor: colorOver === `${lane.pipeId}:+` ? 'rgba(255,255,255,0.45)' : undefined }}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}

      {lifted &&
        createPortal(
          <div
            className="pointer-events-none fixed z-[100] -translate-x-1/2 -translate-y-1/2 rounded-[9px] opacity-85"
            style={{
              left: drag!.x,
              top: drag!.y,
              width: itemLength(lifted.cells),
              height: 28,
              backgroundColor: getColorHex(lifted.colorId),
              boxShadow: `inset 0 -4px 0 ${getShadowColorHex(lifted.colorId)}, 0 8px 14px rgba(0,0,0,0.45)`,
              outline: '2px solid #FFFFFF',
            }}
          />,
          document.body,
        )}

      {editing &&
        edited &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[90]" onPointerDown={() => setEditing(null)} />
            <div
              role="dialog"
              aria-label="Sửa khối trong ống"
              className="glass-panel fixed z-[91] w-[290px] space-y-2.5 rounded-[14px] p-3"
              style={{
                left: Math.max(8, Math.min(window.innerWidth - 298, editing.x - 145)),
                top: Math.max(8, Math.min(window.innerHeight - 400, editing.y + 24)),
              }}
            >
              <div className="flex items-center text-[13px] font-semibold text-white">
                <span className="flex-1">
                  Ống #{editing.pipeId}, khối {editing.index + 1}
                </span>
                <button type="button" title="Đóng" onClick={() => setEditing(null)} className="rounded p-1 hover:bg-white/10">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ColorPickerGrid
                value={edited.colorId}
                compact
                onChange={(colorId) => {
                  edit(editing.pipeId, editing.index, { colorId });
                  setEditing(null);
                }}
              />
              <div className="flex items-center gap-1.5 text-[12.5px] text-[#C4C9D6]">
                <span className="mr-1">Số ô</span>
                {[1, 2, 3, 4].map((cells) => (
                  <button
                    key={cells}
                    type="button"
                    onClick={() => edit(editing.pipeId, editing.index, { cells })}
                    className="ios-btn h-8 w-9 rounded-[8px] font-bold"
                    style={edited.cells === cells ? { borderColor: '#0A84FF', backgroundImage: 'none', backgroundColor: '#0A84FF' } : undefined}
                  >
                    {cells}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    edit(editing.pipeId, editing.index, null);
                    setEditing(null);
                  }}
                  className="ios-btn ml-auto flex h-8 items-center gap-1 rounded-[8px] px-2.5 font-semibold"
                  style={{ color: '#FF9B95' }}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Xoá
                </button>
              </div>
            </div>
          </>,
          document.body,
        )}
    </>
  );
};
