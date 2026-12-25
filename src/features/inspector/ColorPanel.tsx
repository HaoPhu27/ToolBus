import React, { useEffect, useMemo, useState } from 'react';
import { ColorPickerGrid } from '@/components/ColorPickerGrid';
import { getColorHex, getColorName } from '@/core/color/ColorManager';
import { DataBlockInfo, MechanicObject } from '@/core/level/DataLevel';
import { convertDataBus, getCoreType } from '@/core/level/DataLevelConvert';
import { setGateAt, updateBlocks, updateBus } from '@/core/operations/LevelOperations';
import { selectedBlocks, useEditorStore } from '@/store/useEditorStore';
import { SelectionDetails } from './SelectionDetails';

type SecondField = 'InnerColor' | 'LockColor' | 'CrateColor';

/** The second color some mechanics carry. */
const SECOND_COLOR: Partial<Record<MechanicObject, { field: SecondField; label: string }>> = {
  [MechanicObject.TwoLayer]: { field: 'InnerColor', label: 'Lớp trong' },
  [MechanicObject.KeyTwoLayer]: { field: 'InnerColor', label: 'Lớp trong' },
  [MechanicObject.ColorLock]: { field: 'LockColor', label: 'Màu khoá' },
  [MechanicObject.Crate]: { field: 'CrateColor', label: 'Màu thùng' },
};

interface ColorSlot {
  label: string;
  value: number;
  set: (colorId: number) => void;
  /** Offered when the slot can be left empty. */
  clear?: () => void;
}

/** One palette for everything: recolors what is selected, and is the color of whatever is painted next. */
export const ColorPanel: React.FC = React.memo(() => {
  const level = useEditorStore((s) => s.level);
  const waveIndex = useEditorStore((s) => s.activeWaveIndex);
  const toolMode = useEditorStore((s) => s.toolMode);
  const brush = useEditorStore((s) => s.brush);
  const selectedTarget = useEditorStore((s) => s.selectedTarget);
  const selectedBlockIds = useEditorStore((s) => s.selectedBlockIds);
  const patchBrush = useEditorStore((s) => s.patchBrush);
  const commitLevel = useEditorStore((s) => s.commitLevel);
  const [slotIndex, setSlotIndex] = useState(0);

  const wave = level.DataWaves[waveIndex];
  const blocks = useMemo(
    () => (toolMode === 'select' ? selectedBlocks({ level, activeWaveIndex: waveIndex, selectedTarget, selectedBlockIds }) : []),
    [toolMode, level, waveIndex, selectedTarget, selectedBlockIds],
  );

  const target = ((): { title: string; slots: ColorSlot[] } => {
    // The picked color also becomes the brush color, so new blocks match what was just recolored
    const withBrush = (colorId: number) => patchBrush({ colorId });

    if (toolMode === 'select' && selectedTarget?.kind === 'bus' && wave?.DataBusQueue[selectedTarget.index] !== undefined) {
      const { index } = selectedTarget;
      const bus = convertDataBus(wave.DataBusQueue[index]);
      const meta = wave.DataObjectBusMetas.find((m) => m.BusID === bus.id) ?? {
        BusID: bus.id,
        IDColorSecondary: 0,
        ListIDColors: [],
        PreSeatedCount: 0,
      };
      const setSecondary = (IDColorSecondary: number) =>
        commitLevel(updateBus(level, waveIndex, index, bus.idColor, bus.capacity, { ...meta, IDColorSecondary }));
      return {
        title: `Đổi màu xe ${index + 1}`,
        slots: [
          {
            label: 'Màu xe',
            value: bus.idColor,
            set: (c) => {
              withBrush(c);
              commitLevel(updateBus(level, waveIndex, index, c, bus.capacity));
            },
          },
          { label: 'Màu phụ', value: meta.IDColorSecondary, set: setSecondary, clear: () => setSecondary(0) },
        ],
      };
    }

    const colored = blocks.filter((b) => getCoreType(b.info) !== MechanicObject.Stone);
    if (colored.length > 0) {
      const change = (fn: (info: DataBlockInfo) => DataBlockInfo) =>
        commitLevel(updateBlocks(level, waveIndex, colored.map((b) => b.id), fn));
      const { info } = colored[0];
      const second = SECOND_COLOR[getCoreType(info)];
      const slots: ColorSlot[] = [
        {
          label: 'Màu khối',
          value: info.IDColor,
          set: (IDColor) => {
            withBrush(IDColor);
            change((b) => ({ ...b, IDColor }));
          },
        },
      ];
      if (second) {
        slots.push({
          label: second.label,
          value: info[second.field],
          set: (colorId) => {
            patchBrush({ innerColorId: colorId });
            change((b) => (SECOND_COLOR[getCoreType(b)]?.field === second.field ? { ...b, [second.field]: colorId } : b));
          },
        });
      }
      return { title: colored.length > 1 ? `Đổi màu ${colored.length} khối` : `Đổi màu khối #${colored[0].id}`, slots };
    }

    const gate =
      toolMode === 'select' && selectedTarget?.kind === 'cell'
        ? wave?.DataObjectGates.find((g) => g.Position.X === selectedTarget.x && g.Position.Y === selectedTarget.y)
        : undefined;
    if (gate) {
      return {
        title: `Đổi màu cổng (${gate.Position.X}, ${gate.Position.Y})`,
        slots: [
          {
            label: 'Màu cổng',
            value: gate.IDColor,
            set: (c) => {
              withBrush(c);
              commitLevel(setGateAt(level, waveIndex, gate.Position.X, gate.Position.Y, c));
            },
          },
        ],
      };
    }

    const wraps = brush.mechanic === MechanicObject.Ice || brush.mechanic === MechanicObject.ChainLock;
    const second = SECOND_COLOR[wraps ? brush.iceInnerType : brush.mechanic];
    const slots: ColorSlot[] = [{ label: 'Màu khối', value: brush.colorId, set: withBrush }];
    if (second && toolMode === 'paint') {
      slots.push({ label: second.label, value: brush.innerColorId, set: (innerColorId) => patchBrush({ innerColorId }) });
    }
    return { title: 'Màu cho khối mới', slots };
  })();

  // A new selection starts again with its main color
  useEffect(() => setSlotIndex(0), [target.title]);
  const slot = target.slots[slotIndex] ?? target.slots[0];

  return (
    <aside
      className="glass-panel flex h-full shrink-0 flex-col overflow-y-auto"
      style={{ width: 'var(--inspector-w)', borderRadius: 'var(--radius-panel)' }}
    >
      <div className="space-y-2.5 p-3">
        <h2 className="text-[14px] font-semibold text-white">{target.title}</h2>

        {target.slots.length > 1 && (
          <div className="inset-track flex gap-0.5 rounded-[10px] p-0.5" role="group" aria-label="Phần cần đổi màu">
            {target.slots.map((s, i) => (
              <button
                key={s.label}
                type="button"
                aria-pressed={s === slot}
                onClick={() => setSlotIndex(i)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-[8px] py-1.5 text-[12.5px] font-semibold"
                style={s === slot ? { backgroundColor: '#32384C', color: '#FFFFFF' } : { color: 'var(--text-secondary)' }}
              >
                <span
                  className="h-3.5 w-3.5 rounded-[4px] border border-white/40"
                  style={{ backgroundColor: s.value > 0 ? getColorHex(s.value) : 'transparent' }}
                />
                {s.label}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 text-[13px] text-[#C4C9D6]">
          <span
            className="h-5 w-5 shrink-0 rounded-[5px] border border-white/40"
            style={{ backgroundColor: slot.value > 0 ? getColorHex(slot.value) : 'transparent' }}
          />
          <span className="flex-1">{slot.value > 0 ? `${slot.value} · ${getColorName(slot.value)}` : 'Chưa có'}</span>
          {slot.clear && slot.value > 0 && (
            <button type="button" onClick={slot.clear} className="ios-btn rounded-[8px] px-2.5 py-1 text-[12.5px] font-semibold">
              Bỏ màu này
            </button>
          )}
        </div>

        <ColorPickerGrid value={slot.value} onChange={slot.set} compact draggable />
      </div>

      <div className="px-3 pb-3 empty:hidden">
        <SelectionDetails />
      </div>
    </aside>
  );
});
