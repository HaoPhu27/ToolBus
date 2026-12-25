import React, { useMemo } from 'react';
import {
  BrickWall,
  MousePointer2,
  Paintbrush,
  Eraser,
  Pipette,
  Link2,
  RotateCw,
} from 'lucide-react';
import { ColorPickerGrid } from '@/components/ColorPickerGrid';
import { Keycap } from '@/components/Keycap';
import { MechanicIcon, OverlayIcon } from '@/components/MechanicIcon';
import { getColorHex, getColorName } from '@/core/color/ColorManager';
import {
  ALL_SHAPES,
  canonicalDirection,
  CellCoord,
  DataDirection,
  directionLabel,
  rotateDirectionCW,
  ShapeOption,
} from '@/core/constants/blockShapes';
import { MECHANIC_METAS, MechanicCategory } from '@/core/constants/mechanics';
import { BlockAxis, MechanicObject } from '@/core/level/DataLevel';
import { isBlockType } from '@/core/level/DataLevelConvert';
import { reshapeBlock } from '@/core/operations/LevelOperations';
import { selectedBlocks, ToolMode, useEditorStore } from '@/store/useEditorStore';

const PRIMARY_MODES: Array<{
  mode: ToolMode;
  label: string;
  keycap: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { mode: 'select', label: 'Select', keycap: 'V', icon: MousePointer2 },
  { mode: 'wall', label: 'Wall', keycap: 'W', icon: BrickWall },
  { mode: 'paint', label: 'Paint', keycap: 'B', icon: Paintbrush },
  { mode: 'erase', label: 'Erase', keycap: 'E', icon: Eraser },
  { mode: 'eyedropper', label: 'Pick', keycap: 'I', icon: Pipette },
  { mode: 'connect', label: 'Link', keycap: 'C', icon: Link2 },
];

interface Placeable {
  /** `paint` puts down the mechanic in `icon`; the others are tools of their own. */
  mode: ToolMode;
  icon: MechanicObject | OverlayIcon;
  label: string;
  hint: string;
}

const mechanicsOf = (...categories: MechanicCategory[]): Placeable[] =>
  MECHANIC_METAS.filter((m) => categories.includes(m.category) && m.type !== MechanicObject.Wall).map((m) => ({
    mode: 'paint',
    icon: m.type,
    label: MechanicObject[m.type],
    hint: `${MechanicObject[m.type]}: ${m.description}`,
  }));

/** Wall is missing on purpose: it has its own tool in the strip above. */
const PLACEABLES: readonly Placeable[] = [
  ...mechanicsOf('block'),
  ...mechanicsOf('cell', 'obstacle', 'spawner'),
  { mode: 'megacrate', icon: MechanicObject.MegaCrate, label: 'MegaCrate', hint: 'MegaCrate: đặt thùng lớn 2×2 (Count = số lần nổ kề để vỡ)' },
  { mode: 'elevator', icon: 'elevator', label: 'Elevator', hint: 'Elevator: kéo vẽ sàn thang máy (chỉnh các tầng trong Inspector)' },
  { mode: 'curtain', icon: MechanicObject.Curtain, label: 'Curtain', hint: 'Curtain: kéo vẽ vùng rèm phủ (mở sau RequireScore cặp nổ)' },
  { mode: 'oneway', icon: 'oneway', label: 'OneWay', hint: 'OneWay: đặt ô mũi tên một chiều' },
  { mode: 'gate', icon: 'gate', label: 'Gate', hint: 'Gate: đặt cổng màu' },
];

const ICE_INNER_TYPES: MechanicObject[] = [
  MechanicObject.Block,
  MechanicObject.TwoLayer,
  MechanicObject.KeyBlock,
  MechanicObject.AxisBlock,
  MechanicObject.Hidden,
  MechanicObject.QueueKey,
  MechanicObject.Bomb,
  MechanicObject.ColorLock,
  MechanicObject.Crate,
  MechanicObject.Stone,
];

export const ToolPalette: React.FC = React.memo(() => {
  const toolMode = useEditorStore((s) => s.toolMode);
  const brush = useEditorStore((s) => s.brush);
  const setToolMode = useEditorStore((s) => s.setToolMode);
  const patchBrush = useEditorStore((s) => s.patchBrush);

  const isBlockBrush = isBlockType(brush.mechanic);
  const areaTool = PLACEABLES.find((p) => p.mode !== 'paint' && p.mode === toolMode);
  /** Mechanic whose settings matter now; none while an area tool is in hand. */
  const placing = areaTool ? null : brush.mechanic;
  const activeHex = getColorHex(brush.colorId);

  // In Select mode the shape buttons act on the selected block(s), otherwise on the brush
  const level = useEditorStore((s) => s.level);
  const waveIndex = useEditorStore((s) => s.activeWaveIndex);
  const selectedTarget = useEditorStore((s) => s.selectedTarget);
  const selectedBlockIds = useEditorStore((s) => s.selectedBlockIds);
  const selected = useMemo(
    () => (toolMode === 'select' ? selectedBlocks({ level, activeWaveIndex: waveIndex, selectedTarget, selectedBlockIds }) : []),
    [toolMode, level, waveIndex, selectedTarget, selectedBlockIds],
  );
  const shown =
    selected.length > 0
      ? { type: selected[0].info.BlockType, direction: selected[0].info.Direction, colorId: selected[0].info.IDColor || brush.colorId }
      : { type: brush.blockType, direction: brush.direction, colorId: brush.colorId };

  const pickShape = (shape: ShapeOption) => {
    patchBrush({ blockType: shape.type, direction: shape.direction });
    if (selected.length === 0) {
      if (!isBlockBrush) patchBrush({ mechanic: MechanicObject.Block });
      setToolMode('paint');
      return;
    }
    const editor = useEditorStore.getState();
    let next = level;
    let failed = 0;
    let displaced = 0;
    for (const { id } of selected) {
      // Earlier blocks may have pushed this one aside, so look it up again
      const block = selectedBlocks({ level: next, activeWaveIndex: waveIndex, selectedTarget: null, selectedBlockIds: [id] })[0];
      const result = block && reshapeBlock(next, waveIndex, block.x, block.y, shape.type, shape.direction);
      if (!result) {
        failed++;
        continue;
      }
      next = result.level;
      displaced += result.displaced;
      if (selected.length === 1) editor.setSelectedTarget({ kind: 'cell', x: result.x, y: result.y });
    }
    if (next !== level) editor.commitLevel(next);
    if (failed > 0) editor.pushToast('warning', `${failed} khối không đủ chỗ để đổi sang hình này`);
    else if (displaced > 0) editor.pushToast('info', `Đã dời ${displaced} vật xung quanh để đủ chỗ`);
  };

  return (
    <aside
      className="glass-panel flex h-full shrink-0 flex-col overflow-y-auto"
      style={{ width: 'var(--palette-w)', borderRadius: 'var(--radius-panel)' }}
    >
      {/* 1. iOS Segmented Mode Strip */}
      <div className="p-2.5" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <div className="inset-track grid grid-cols-6 gap-0.5 rounded-[10px] p-0.5">
          {PRIMARY_MODES.map((t) => {
            const Icon = t.icon;
            const active = toolMode === t.mode;
            return (
              <button
                key={t.mode}
                type="button"
                onClick={() => setToolMode(t.mode)}
                title={`${t.label} (${t.keycap})`}
                className="flex flex-col items-center justify-center gap-1.5 rounded-[8px] py-2.5 text-[12px] font-medium"
                style={
                  active
                    ? {
                        background: 'linear-gradient(180deg, #32384C 0%, #262B3A 100%)',
                        color: '#FFFFFF',
                        boxShadow: 'var(--shadow-sm), inset 0 0 0 1px rgba(10,132,255,0.55)',
                      }
                    : { color: 'var(--text-secondary)' }
                }
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Everything that can be placed: block mechanics, then cell objects, then areas */}
        <div className="mt-2 grid grid-cols-5 gap-1">
          {PLACEABLES.map((item) => {
            const active =
              item.mode === 'paint'
                ? brush.mechanic === item.icon && (toolMode === 'select' || toolMode === 'paint')
                : toolMode === item.mode;
            return (
              <button
                key={item.label}
                type="button"
                title={item.hint}
                aria-pressed={active}
                onClick={() => {
                  if (item.mode === 'paint') patchBrush({ mechanic: item.icon as MechanicObject });
                  setToolMode(item.mode);
                }}
                className="flex min-w-0 flex-col items-center gap-1 rounded-[9px] pt-1.5 pb-1 text-[10.5px] leading-tight font-semibold tracking-tight"
                style={
                  active
                    ? { backgroundColor: 'var(--bg-active)', border: '1px solid var(--accent)', color: '#FFFFFF' }
                    : {
                        backgroundColor: 'rgba(255,255,255,0.03)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }
                }
              >
                <MechanicIcon type={item.icon} colorId={brush.colorId} className="h-7 w-7" />
                <span className="max-w-full truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Settings of what is being placed; hidden when it has none */}
      <div className="p-2.5 has-[.brush-params:empty]:hidden" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <div className="inset-track rounded-[12px] p-2.5 text-xs">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#7F8699]">
              Brush Params
            </span>
            <span className="rounded-md bg-white/8 px-1.5 py-0.5 text-[10.5px] font-semibold text-white">
              {areaTool?.label ?? MechanicObject[brush.mechanic]}
            </span>
          </div>

          <div className="brush-params space-y-2">
            {placing === MechanicObject.Ice && (
              <>
                <ParamRow label="Lớp băng (Ice)">
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={brush.iceLayers}
                    onChange={(e) => patchBrush({ iceLayers: Math.max(1, Number(e.target.value) || 1) })}
                    className="w-16 rounded-[7px] border border-white/15 bg-[#181B25] px-2 py-0.5 text-right font-mono-num text-white"
                  />
                </ParamRow>
                <ParamRow label="Khối bên trong">
                  <select
                    value={brush.iceInnerType}
                    onChange={(e) => patchBrush({ iceInnerType: Number(e.target.value) as MechanicObject })}
                    className="rounded-[7px] border border-white/15 bg-[#181B25] px-2 py-0.5 text-white"
                  >
                    {ICE_INNER_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {MechanicObject[t]}
                      </option>
                    ))}
                  </select>
                </ParamRow>
              </>
            )}

            {placing === MechanicObject.ChainLock && (
              <>
                <ParamRow label="Chain KeyId">
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={brush.chainKeyId}
                    onChange={(e) => patchBrush({ chainKeyId: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
                    className="w-16 rounded-[7px] border border-white/15 bg-[#181B25] px-2 py-0.5 text-right font-mono-num text-white"
                  />
                </ParamRow>
                <ParamRow label="Số chìa (Count)">
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={brush.chainKeyCount}
                    onChange={(e) => patchBrush({ chainKeyCount: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
                    className="w-16 rounded-[7px] border border-white/15 bg-[#181B25] px-2 py-0.5 text-right font-mono-num text-white"
                  />
                </ParamRow>
                <ParamRow label="Khối bên trong">
                  <select
                    value={brush.iceInnerType}
                    onChange={(e) => patchBrush({ iceInnerType: Number(e.target.value) as MechanicObject })}
                    className="rounded-[7px] border border-white/15 bg-[#181B25] px-2 py-0.5 text-white"
                  >
                    {ICE_INNER_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {MechanicObject[t]}
                      </option>
                    ))}
                  </select>
                </ParamRow>
              </>
            )}

            {toolMode === 'curtain' && (
              <ParamRow label="Curtain RequireScore (cặp nổ)">
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={brush.curtainScore}
                  onChange={(e) => patchBrush({ curtainScore: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
                  className="w-16 rounded-[7px] border border-white/15 bg-[#181B25] px-2 py-0.5 text-right font-mono-num text-white"
                />
              </ParamRow>
            )}

            {(placing === MechanicObject.TwoLayer ||
              placing === MechanicObject.KeyTwoLayer ||
              placing === MechanicObject.ColorLock ||
              placing === MechanicObject.Crate ||
              ((placing === MechanicObject.Ice || placing === MechanicObject.ChainLock) &&
                (brush.iceInnerType === MechanicObject.TwoLayer ||
                  brush.iceInnerType === MechanicObject.ColorLock ||
                  brush.iceInnerType === MechanicObject.Crate))) && (
              <div>
                <div className="mb-1 flex justify-between text-[11px] text-[#C4C9D6]">
                  <span>Màu phụ</span>
                  <span className="font-mono-num font-semibold text-white">
                    #{brush.innerColorId} {getColorName(brush.innerColorId)}
                  </span>
                </div>
                <ColorPickerGrid
                  value={brush.innerColorId}
                  onChange={(innerColorId) => patchBrush({ innerColorId })}
                  compact
                />
              </div>
            )}

            {(placing === MechanicObject.KeyBlock ||
              placing === MechanicObject.KeyTwoLayer ||
              placing === MechanicObject.Lock ||
              ((placing === MechanicObject.Ice || placing === MechanicObject.ChainLock) &&
                brush.iceInnerType === MechanicObject.KeyBlock)) && (
              <ParamRow label="KeyId (1..99)">
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={brush.keyId}
                  onChange={(e) => patchBrush({ keyId: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
                  className="w-16 rounded-[7px] border border-white/15 bg-[#181B25] px-2 py-0.5 text-right font-mono-num text-white"
                />
              </ParamRow>
            )}

            {(placing === MechanicObject.BrickWall || toolMode === 'megacrate') && (
              <ParamRow label={toolMode === 'megacrate' ? 'Count (≥ 1)' : 'HP (≥ 1)'}>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={toolMode === 'megacrate' ? brush.megaCrateCount : brush.hp}
                  onChange={(e) => {
                    const v = Math.max(1, Math.min(99, Number(e.target.value) || 1));
                    if (toolMode === 'megacrate') patchBrush({ megaCrateCount: v });
                    else patchBrush({ hp: v });
                  }}
                  className="w-16 rounded-[7px] border border-white/15 bg-[#181B25] px-2 py-0.5 text-right font-mono-num text-white"
                />
              </ParamRow>
            )}

            {(placing === MechanicObject.Hidden ||
              placing === MechanicObject.Bomb ||
              ((placing === MechanicObject.Ice || placing === MechanicObject.ChainLock) &&
                (brush.iceInnerType === MechanicObject.Hidden || brush.iceInnerType === MechanicObject.Bomb))) && (
              <ParamRow label="Số lượt (Turns)">
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={brush.turns}
                  onChange={(e) => patchBrush({ turns: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
                  className="w-16 rounded-[7px] border border-white/15 bg-[#181B25] px-2 py-0.5 text-right font-mono-num text-white"
                />
              </ParamRow>
            )}

            {(placing === MechanicObject.AxisBlock ||
              ((placing === MechanicObject.Ice || placing === MechanicObject.ChainLock) &&
                brush.iceInnerType === MechanicObject.AxisBlock)) && (
              <ParamRow label="Trục trượt">
                <div className="flex gap-1">
                  <button
                    onClick={() => patchBrush({ axis: BlockAxis.Vertical })}
                    className={`rounded-[7px] px-2 py-0.5 text-[11px] font-semibold ${
                      brush.axis === BlockAxis.Vertical ? 'ios-btn-primary' : 'ios-btn-ghost'
                    }`}
                  >
                    ↕ Dọc
                  </button>
                  <button
                    onClick={() => patchBrush({ axis: BlockAxis.Horizontal })}
                    className={`rounded-[7px] px-2 py-0.5 text-[11px] font-semibold ${
                      brush.axis === BlockAxis.Horizontal ? 'ios-btn-primary' : 'ios-btn-ghost'
                    }`}
                  >
                    ↔ Ngang
                  </button>
                </div>
              </ParamRow>
            )}

            {(placing === MechanicObject.GlassPipe ||
              placing === MechanicObject.Pipe ||
              toolMode === 'oneway') && (
              <ParamRow label="Hướng (CW)">
                <div className="flex gap-1">
                  {([DataDirection.Up, DataDirection.Right, DataDirection.Down, DataDirection.Left] as const).map((d) => (
                    <button
                      key={d}
                      onClick={() => patchBrush({ direction: d })}
                      className={`rounded-[7px] px-2 py-0.5 text-[11px] font-semibold ${
                        brush.direction === d ? 'ios-btn-primary' : 'ios-btn-ghost'
                      }`}
                    >
                      {['↑', '→', '↓', '←'][d]}
                    </button>
                  ))}
                </div>
              </ParamRow>
            )}
          </div>
        </div>
      </div>

      {/* 2. 30-Color Palette (HungryFrog chunky aspect-square style) */}
      <div className="p-3 space-y-2.5" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-medium text-[#C4C9D6]">Color palette (1–30)</span>
          <span className="font-mono-num text-[11px] text-[#7F8699]">30 colors</span>
        </div>

        {/* Selected color preview bar */}
        <div
          className="flex items-center justify-between px-2.5 py-2"
          style={{
            backgroundColor: 'var(--bg-raised)',
            border: '1px solid var(--border-default)',
            borderRadius: '9px',
          }}
        >
          <span className="flex items-center gap-2">
            <span
              className="h-4 w-4 shrink-0 rounded-[4px] border border-white/40"
              style={{ backgroundColor: activeHex }}
            />
            <span className="text-[12.5px] font-semibold text-white">
              {brush.colorId} · {getColorName(brush.colorId)}
            </span>
          </span>
          <span className="font-mono-num text-[11px] text-[#848996]">{activeHex}</span>
        </div>

        <ColorPickerGrid value={brush.colorId} onChange={(colorId) => patchBrush({ colorId })} compact draggable />
      </div>

      {/* 3. Block Shape (11 BlockTypes) + Direction */}
      <div className="p-3" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#7F8699]">
            {selected.length > 0 ? `Đổi hình ${selected.length > 1 ? `${selected.length} khối` : `khối #${selected[0].id}`}` : `Block Shape (${ALL_SHAPES.length})`}
          </span>
          <button
            type="button"
            onClick={() => patchBrush({ direction: rotateDirectionCW(brush.direction) })}
            title="Xoay CW 90° (R)"
            className="ios-btn flex items-center gap-1.5 rounded-[8px] px-2 py-1 text-[11px] font-semibold"
          >
            <RotateCw className="h-3 w-3 text-[#66B2FF]" />
            <span>{directionLabel(brush.direction)}</span>
            <Keycap>R</Keycap>
          </button>
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          {ALL_SHAPES.map((shape) => {
            const active = shape.type === shown.type && shape.direction === canonicalDirection(shown.type, shown.direction);
            return (
              <button
                key={`${shape.type}:${shape.direction}`}
                type="button"
                title={shape.label}
                aria-label={shape.label}
                aria-pressed={active}
                onClick={() => pickShape(shape)}
                className="flex aspect-square items-center justify-center rounded-[10px]"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--bg-active)',
                        border: '1.5px solid var(--accent)',
                        boxShadow: '0 0 0 1px rgba(10,132,255,0.25)',
                      }
                    : { backgroundColor: 'var(--bg-raised)', border: '1px solid var(--border-subtle)' }
                }
              >
                <MiniShape cells={shape.cells} color={active ? getColorHex(shown.colorId) : '#AEB6C8'} />
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
});

const ParamRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-2 text-[11px]">
    <span className="text-[#C4C9D6]">{label}</span>
    {children}
  </div>
);

const MiniShape: React.FC<{ cells: readonly CellCoord[]; color: string }> = ({ cells, color }) => {
  const width = Math.max(...cells.map((c) => c.x)) + 1;
  const height = Math.max(...cells.map((c) => c.y)) + 1;
  return (
    <svg width={width * 9} height={height * 9} viewBox={`0 0 ${width} ${height}`}>
      {cells.map((c) => (
        <rect key={`${c.x},${c.y}`} x={c.x + 0.07} y={c.y + 0.07} width={0.86} height={0.86} rx={0.22} fill={color} />
      ))}
    </svg>
  );
};
