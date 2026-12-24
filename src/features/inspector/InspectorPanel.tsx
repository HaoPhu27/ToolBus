import React, { useMemo } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { ColorPickerGrid } from '@/components/ColorPickerGrid';
import { getColorHex, getColorName, getContrastText } from '@/core/color/ColorManager';
import {
  ALL_BLOCK_TYPES,
  BlockType,
  DataDirection,
  directionLabel,
  getBlockCells,
  rotateDirectionCW,
} from '@/core/constants/blockShapes';
import { GAME_COMPAT } from '@/core/constants/mechanics';
import {
  BlockAxis,
  cloneLevel,
  DataObjectBusMeta,
  getLevelDimensions,
  MechanicObject,
} from '@/core/level/DataLevel';
import {
  convertDataBlockInfo,
  convertDataBrickWall,
  convertDataBus,
  convertDataPipe,
  convertDataItem,
  convertDataLock,
  convertDataSpawnPipe,
  getDataBlockInfo,
  getDataBrickWall,
  getDataItem,
  getDataLock,
  getCoreType,
  isBlockType,
} from '@/core/level/DataLevelConvert';
import {
  eraseAt,
  findCellOwner,
  removeMegaCrate,
  removeBus,
  removeConnectionAt,
  removeCurtain,
  removeElevator,
  rotatePipeAt,
  setOneWayAt,
  setGateAt,
  updateMegaCrate,
  updatePipeQueue,
  updateBlockInfo,
  updateBus,
  updateCurtain,
  updateElevator,
} from '@/core/operations/LevelOperations';
import { validateLevel } from '@/core/validator/LevelValidator';
import { useEditorStore } from '@/store/useEditorStore';

const BLOCK_MECHANICS: MechanicObject[] = [
  MechanicObject.Block,
  MechanicObject.Ice,
  MechanicObject.TwoLayer,
  MechanicObject.KeyBlock,
  MechanicObject.KeyTwoLayer,
  MechanicObject.AxisBlock,
  MechanicObject.Hidden,
  MechanicObject.QueueKey,
  MechanicObject.Bomb,
  MechanicObject.ColorLock,
  MechanicObject.Crate,
  MechanicObject.Stone,
  MechanicObject.ChainLock,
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

export const InspectorPanel: React.FC = React.memo(() => {
  const level = useEditorStore((s) => s.level);
  const activeWaveIndex = useEditorStore((s) => s.activeWaveIndex);
  const selectedTarget = useEditorStore((s) => s.selectedTarget);
  const inspectorTab = useEditorStore((s) => s.inspectorTab);
  const highlightColorId = useEditorStore((s) => s.highlightColorId);
  const brush = useEditorStore((s) => s.brush);
  const brushColorId = brush.colorId;

  const setInspectorTab = useEditorStore((s) => s.setInspectorTab);
  const setSelectedTarget = useEditorStore((s) => s.setSelectedTarget);
  const setActiveWaveIndex = useEditorStore((s) => s.setActiveWaveIndex);
  const setHighlightColorId = useEditorStore((s) => s.setHighlightColorId);
  const commitLevel = useEditorStore((s) => s.commitLevel);
  const pushToast = useEditorStore((s) => s.pushToast);

  const wave = level.DataWaves[activeWaveIndex];
  const validation = useMemo(() => validateLevel(level), [level]);

  const tabs: Array<{ id: typeof inspectorTab; label: string; badge?: number; badgeColor?: string }> = [
    { id: 'inspect', label: 'Inspect' },
    {
      id: 'balance',
      label: 'Cân màu',
      badge: validation.balance.isBalancedByColor ? undefined : validation.balance.rows.filter((r) => r.diff !== 0).length,
      badgeColor: 'bg-[#FF453A] text-white',
    },
    { id: 'overlays', label: 'Overlays' },
    {
      id: 'validate',
      label: 'Validate',
      badge: validation.errors.length + validation.warnings.length || undefined,
      badgeColor: validation.errors.length > 0 ? 'bg-[#FF453A] text-white' : 'bg-[#FFD60A] text-black',
    },
    { id: 'stats', label: 'Stats' },
  ];

  return (
    <aside
      className="glass-panel flex h-full shrink-0 flex-col overflow-hidden"
      style={{ width: 'var(--inspector-w)', borderRadius: 'var(--radius-panel)' }}
    >
      {/* iOS Segmented Tab Bar */}
      <div className="p-2.5" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <div className="inset-track grid grid-cols-5 gap-0.5 rounded-[10px] p-0.5">
          {tabs.map((t) => {
            const active = inspectorTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setInspectorTab(t.id)}
                className="relative flex items-center justify-center gap-1 rounded-[8px] py-2 text-[12px] font-semibold"
                style={
                  active
                    ? {
                        background: 'linear-gradient(180deg, #32384C 0%, #262B3A 100%)',
                        color: '#FFFFFF',
                        boxShadow: 'var(--shadow-sm)',
                      }
                    : { color: 'var(--text-secondary)' }
                }
              >
                <span className="truncate">{t.label}</span>
                {t.badge !== undefined && t.badge > 0 && (
                  <span className={`rounded-full px-1 text-[9px] font-bold tabular-nums ${t.badgeColor}`}>
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-3">
        {inspectorTab === 'inspect' && wave && (
          <InspectTab
            level={level}
            waveIndex={activeWaveIndex}
            selectedTarget={selectedTarget}
            brush={brush}
            brushColorId={brushColorId}
            onCommit={commitLevel}
            onSelect={setSelectedTarget}
            onToast={pushToast}
          />
        )}

        {inspectorTab === 'balance' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#181A21] p-3">
              <div>
                <div className="text-[11px] text-[#A1A8B8]">Tổng toàn level</div>
                <div className="mt-0.5 text-sm font-bold tabular-nums text-white">
                  {validation.balance.totalPassengers} khách / {validation.balance.totalBusSeats} ghế
                </div>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                  validation.balance.diff === 0 && validation.balance.isBalancedByColor
                    ? 'bg-[#30D158]/20 text-[#30D158]'
                    : 'bg-[#FF453A]/20 text-[#FF453A]'
                }`}
              >
                {validation.balance.diff === 0 && validation.balance.isBalancedByColor
                  ? 'Cân 100%'
                  : `Lệch ${validation.balance.diff > 0 ? `+${validation.balance.diff}` : validation.balance.diff}`}
              </span>
            </div>

            <div className="text-[11px] text-[#A1A8B8]">
              Bấm vào dòng màu để highlight các khối màu đó trên bàn:
            </div>

            <div className="overflow-hidden rounded-xl border border-white/10">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-[#181A21] text-[10px] uppercase text-[#6E7689]">
                  <tr>
                    <th className="px-2.5 py-2">Màu</th>
                    <th className="px-2 py-2 text-right">Khách</th>
                    <th className="px-2 py-2 text-right">Ghế</th>
                    <th className="px-2.5 py-2 text-right">Lệch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {validation.balance.rows.map((r) => {
                    const hex = getColorHex(r.colorId);
                    const active = highlightColorId === r.colorId;
                    return (
                      <tr
                        key={r.colorId}
                        onClick={() => setHighlightColorId(active ? null : r.colorId)}
                        className={`cursor-pointer transition ${
                          active ? 'bg-[#0A84FF]/20' : r.diff !== 0 ? 'bg-[#FF453A]/10 hover:bg-[#FF453A]/15' : 'hover:bg-white/5'
                        }`}
                      >
                        <td className="px-2.5 py-1.5">
                          <div className="flex items-center gap-2">
                            <span
                              className="inline-block h-3.5 w-3.5 rounded border border-black/40"
                              style={{ backgroundColor: hex }}
                            />
                            <span className="font-medium text-white">
                              #{r.colorId} {getColorName(r.colorId)}
                            </span>
                          </div>
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-[#D0D6E4]" title={`Board:${r.boardPassengers} Inner:${r.innerPassengers} SpawnPipe:${r.spawnPipePassengers} Pipe:${r.pipePassengers} Elev:${r.elevatorPassengers}`}>
                          {r.totalPassengers}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-[#D0D6E4]">{r.busSeats}</td>
                        <td
                          className={`px-2.5 py-1.5 text-right font-bold tabular-nums ${
                            r.diff === 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                          }`}
                        >
                          {r.diff === 0 ? '✓' : r.diff > 0 ? `+${r.diff}` : r.diff}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {inspectorTab === 'overlays' && wave && (
          <div className="space-y-3 text-xs">
            {/* Elevators */}
            <SectionCard title={`Elevators (${wave.DataObjectElevators.length})`}>
              {wave.DataObjectElevators.length === 0 ? (
                <p className="text-[11px] text-[#6E7689]">Dùng tool Elevator kéo vẽ vùng trên bàn để thêm.</p>
              ) : (
                <div className="space-y-1.5">
                  {wave.DataObjectElevators.map((e) => (
                    <div
                      key={e.ID}
                      onClick={() => {
                        setSelectedTarget({ kind: 'elevator', id: e.ID });
                        setInspectorTab('inspect');
                      }}
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#14161D] px-2.5 py-1.5 hover:border-[#14D9B4]"
                    >
                      <span>
                        EL#{e.ID} tại ({e.Position.X},{e.Position.Y}) • {e.Arena.X}×{e.Arena.Y} • {e.ListObjects.length} vật
                      </span>
                      <button
                        onClick={(ev) => {
                          ev.stopPropagation();
                          commitLevel(removeElevator(level, activeWaveIndex, e.ID));
                        }}
                        className="text-[#FF453A] hover:opacity-80"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            {/* MegaCrates */}
            <SectionCard title={`MegaCrates 2×2 (${wave.DataObjectMegaCrates.length})`}>
              {wave.DataObjectMegaCrates.length === 0 ? (
                <p className="text-[11px] text-[#6E7689]">Chưa có MegaCrate.</p>
              ) : (
                <div className="space-y-1.5">
                  {wave.DataObjectMegaCrates.map((b) => (
                    <div
                      key={b.ID}
                      onClick={() => {
                        setSelectedTarget({ kind: 'megacrate', id: b.ID });
                        setInspectorTab('inspect');
                      }}
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#14161D] px-2.5 py-1.5 hover:border-[#C28240]"
                    >
                      <span>
                        MegaCrate #{b.ID} tại ({b.Position.X},{b.Position.Y}) • Count {b.Count}
                      </span>
                      <button
                        onClick={(ev) => {
                          ev.stopPropagation();
                          commitLevel(removeMegaCrate(level, activeWaveIndex, b.ID));
                        }}
                        className="text-[#FF453A]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            {/* Curtains */}
            <SectionCard title={`Curtains (${wave.DataObjectCurtains.length})`}>
              {wave.DataObjectCurtains.length === 0 ? (
                <p className="text-[11px] text-[#6E7689]">Chọn tool Curtain rồi kéo vẽ vùng trên bàn để thêm.</p>
              ) : (
                <div className="space-y-1.5">
                  {wave.DataObjectCurtains.map((c) => (
                    <div
                      key={c.ID}
                      className="flex items-center justify-between rounded-lg border border-white/10 bg-[#14161D] px-2.5 py-1.5"
                    >
                      <span>
                        CURTAIN#{c.ID} ({c.Position.X},{c.Position.Y}) • {c.Arena.X}×{c.Arena.Y}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={99}
                          value={c.RequireScore}
                          onChange={(e) =>
                            commitLevel(updateCurtain(level, activeWaveIndex, c.ID, Math.max(1, Number(e.target.value) || 1)))
                          }
                          className="w-12 rounded border border-white/15 bg-[#181A21] px-1.5 py-0.5 text-right text-white"
                          title="RequireScore (số cặp nổ để mở)"
                        />
                        <button
                          onClick={() => commitLevel(removeCurtain(level, activeWaveIndex, c.ID))}
                          className="text-[#FF453A]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            {/* Connections */}
            <SectionCard title={`Connections (${wave.DataConnections.length})`}>
              {wave.DataConnections.length === 0 ? (
                <p className="text-[11px] text-[#6E7689]">Chọn tool Connect (C) hoặc Shift+Click nhiều khối rồi bấm Nối.</p>
              ) : (
                <div className="space-y-1.5">
                  {wave.DataConnections.map((c, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-lg border border-white/10 bg-[#14161D] px-2.5 py-1.5"
                    >
                      <span>Nhóm #{idx + 1}: Khối [{c.ListIDObjects.join(', ')}]</span>
                      <button
                        onClick={() => commitLevel(removeConnectionAt(level, activeWaveIndex, idx))}
                        className="text-[#FF453A]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            {/* OneWays & Gates */}
            <SectionCard title={`OneWays (${wave.DataObjectOneWays.length}) & Gates (${wave.DataObjectGates.length})`}>
              <div className="space-y-1">
                {wave.DataObjectOneWays.map((a, idx) => (
                  <div key={`a-${idx}`} className="flex items-center justify-between rounded bg-[#14161D] px-2 py-1 text-[11px]">
                    <span>
                      OneWay ({a.Position.X},{a.Position.Y}) • {directionLabel(a.Direction)}
                    </span>
                    <button
                      onClick={() => commitLevel(setOneWayAt(level, activeWaveIndex, a.Position.X, a.Position.Y, null))}
                      className="text-[#FF453A]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
                {wave.DataObjectGates.map((g, idx) => (
                  <div key={`g-${idx}`} className="flex items-center justify-between rounded bg-[#14161D] px-2 py-1 text-[11px]">
                    <span>
                      Gate ({g.Position.X},{g.Position.Y}) • #{g.IDColor} {getColorName(g.IDColor)}
                    </span>
                    <button
                      onClick={() => commitLevel(setGateAt(level, activeWaveIndex, g.Position.X, g.Position.Y, null))}
                      className="text-[#FF453A]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </SectionCard>
          </div>
        )}

        {inspectorTab === 'validate' && (
          <div className="space-y-2.5">
            {validation.errors.length === 0 && validation.warnings.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-[#30D158]/40 bg-[#30D158]/10 p-3 text-xs font-semibold text-[#30D158]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Level hợp lệ 100% — pass toàn bộ luật DataLevelIO.Validate & cân màu!</span>
              </div>
            ) : (
              <>
                {validation.errors.map((e, i) => (
                  <button
                    key={`e-${i}`}
                    onClick={() => {
                      setActiveWaveIndex(e.waveIndex);
                      if (e.x !== undefined && e.y !== undefined) {
                        setSelectedTarget({ kind: 'cell', x: e.x, y: e.y });
                      }
                    }}
                    className="flex w-full items-start gap-2 rounded-xl border border-[#FF453A]/35 bg-[#FF453A]/10 p-2.5 text-left text-xs text-[#FF9B95] hover:bg-[#FF453A]/15"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF453A]" />
                    <span>{e.message}</span>
                  </button>
                ))}
                {validation.warnings.map((w, i) => (
                  <button
                    key={`w-${i}`}
                    onClick={() => {
                      setActiveWaveIndex(w.waveIndex);
                      if (w.x !== undefined && w.y !== undefined) {
                        setSelectedTarget({ kind: 'cell', x: w.x, y: w.y });
                      }
                    }}
                    className="flex w-full items-start gap-2 rounded-xl border border-[#FFD60A]/35 bg-[#FFD60A]/10 p-2.5 text-left text-xs text-[#FFE67C] hover:bg-[#FFD60A]/15"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FFD60A]" />
                    <span>{w.message}</span>
                  </button>
                ))}
              </>
            )}
          </div>
        )}

        {inspectorTab === 'stats' && (
          <StatsTab level={level} balance={validation.balance} />
        )}
      </div>
    </aside>
  );
});

const SectionCard: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="inset-track rounded-[12px] p-3">
    <div className="mb-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#7F8699]">{title}</div>
    {children}
  </div>
);

interface InspectTabProps {
  level: ReturnType<typeof useEditorStore.getState>['level'];
  waveIndex: number;
  selectedTarget: ReturnType<typeof useEditorStore.getState>['selectedTarget'];
  brush: ReturnType<typeof useEditorStore.getState>['brush'];
  brushColorId: number;
  onCommit: (next: ReturnType<typeof useEditorStore.getState>['level']) => void;
  onSelect: (t: ReturnType<typeof useEditorStore.getState>['selectedTarget']) => void;
  onToast: (kind: 'info' | 'success' | 'warning' | 'error', msg: string) => void;
}

const InspectTab: React.FC<InspectTabProps> = ({
  level,
  waveIndex,
  selectedTarget,
  brush,
  brushColorId,
  onCommit,
  onSelect,
  onToast,
}) => {
  const wave = level.DataWaves[waveIndex];
  if (!selectedTarget || !wave) {
    const dims = getLevelDimensions(level);
    return (
      <div className="space-y-3 text-xs">
        <SectionCard title={`Thông tin Level (DataLevel v${level.Version})`}>
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[#A1A8B8]">Level ID</span>
              <input
                type="number"
                min={1}
                value={level.LevelId}
                onChange={(e) => {
                  const next = cloneLevel(level);
                  next.LevelId = Math.max(1, Number(e.target.value) || 1);
                  onCommit(next);
                }}
                className="h-8 w-24 rounded-[8px] border border-white/15 bg-[#14161D] px-2.5 text-right font-mono-num font-semibold text-white outline-none focus:border-[#0A84FF]"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#A1A8B8]">IDMap (Theme)</span>
              <input
                type="number"
                min={0}
                value={level.IDMap}
                onChange={(e) => {
                  const next = cloneLevel(level);
                  next.IDMap = Math.max(0, Number(e.target.value) || 0);
                  onCommit(next);
                }}
                className="h-8 w-24 rounded-[8px] border border-white/15 bg-[#14161D] px-2.5 text-right font-mono-num text-white outline-none focus:border-[#0A84FF]"
              />
            </div>
            <div className="flex items-center justify-between text-[#A1A8B8]">
              <span>Lưới hiện tại</span>
              <span className="font-mono-num font-semibold text-white">
                {dims.columns} × {dims.rows} • {level.DataWaves.length} Wave
              </span>
            </div>
          </div>
        </SectionCard>

        <div className="rounded-xl border border-white/10 bg-[#181A21] p-3.5 text-center text-xs text-[#7F8699]">
          Click vào một khối, vật cản, máy nhả, thang máy hoặc xe buýt để chỉnh sửa chi tiết.
        </div>
      </div>
    );
  }

  // 1. Bus Inspector
  if (selectedTarget.kind === 'bus') {
    const idx = selectedTarget.index;
    const bv = wave.DataBusQueue[idx];
    if (bv === undefined) return null;
    const bus = convertDataBus(bv);
    const meta: DataObjectBusMeta =
      wave.DataObjectBusMetas.find((m) => m.BusID === bus.id) ?? {
        BusID: bus.id,
        IDColorSecondary: 0,
        ListIDColors: [],
        PreSeatedCount: 0,
      };

    return (
      <div className="space-y-3 text-xs">
        <SectionCard title={`Xe buýt #${idx + 1} (BusID ${bus.id})`}>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[#A1A8B8]">Cỡ xe (Seats)</span>
            <div className="flex gap-1.5">
              {GAME_COMPAT.BUS_CAPACITIES.map((c) => (
                <button
                  key={c}
                  onClick={() => onCommit(updateBus(level, waveIndex, idx, bus.idColor, c))}
                  className={`h-9 min-w-[38px] rounded-[9px] px-3 font-mono-num text-xs font-bold ${
                    bus.capacity === c ? 'ios-btn-primary' : 'ios-btn'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-2">
            <div className="mb-1 text-[11px] text-[#A1A8B8]">Màu chính (#{bus.idColor} {getColorName(bus.idColor)})</div>
            <ColorPickerGrid
              value={bus.idColor}
              onChange={(c) => onCommit(updateBus(level, waveIndex, idx, c, bus.capacity))}
              compact
            />
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2">
            <span className="text-[#A1A8B8]">Pre-seated (ngồi sẵn)</span>
            <input
              type="number"
              min={0}
              max={bus.capacity}
              value={meta.PreSeatedCount}
              onChange={(e) => {
                const pre = Math.max(0, Math.min(bus.capacity, Number(e.target.value) || 0));
                onCommit(updateBus(level, waveIndex, idx, bus.idColor, bus.capacity, { ...meta, PreSeatedCount: pre }));
              }}
              className="h-8 w-20 rounded-[8px] border border-white/15 bg-[#181B25] px-2.5 text-right font-mono-num text-xs text-white"
            />
          </div>

          <div className="mt-2 border-t border-white/10 pt-2">
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="text-[#A1A8B8]">Màu phụ (Secondary)</span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono-num text-white">
                  {meta.IDColorSecondary > 0 ? `#${meta.IDColorSecondary} ${getColorName(meta.IDColorSecondary)}` : 'Không'}
                </span>
                {meta.IDColorSecondary > 0 && (
                  <button
                    onClick={() =>
                      onCommit(updateBus(level, waveIndex, idx, bus.idColor, bus.capacity, { ...meta, IDColorSecondary: 0 }))
                    }
                    className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[#FF6961]"
                  >
                    Xoá
                  </button>
                )}
              </div>
            </div>
            <ColorPickerGrid
              value={meta.IDColorSecondary}
              onChange={(sc) =>
                onCommit(updateBus(level, waveIndex, idx, bus.idColor, bus.capacity, { ...meta, IDColorSecondary: sc }))
              }
              compact
            />
          </div>

          {/* Per-seat multi-color ListIDColors editor */}
          <div className="mt-2 border-t border-white/10 pt-2">
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="text-[#A1A8B8]">Màu từng ghế (ListIDColors)</span>
              {meta.ListIDColors.length === 0 ? (
                <button
                  onClick={() =>
                    onCommit(
                      updateBus(level, waveIndex, idx, bus.idColor, bus.capacity, {
                        ...meta,
                        ListIDColors: new Array<number>(bus.capacity).fill(bus.idColor),
                      }),
                    )
                  }
                  className="rounded bg-[#0A84FF]/20 px-2 py-0.5 text-[10px] font-semibold text-[#66B2FF]"
                >
                  Bật đa màu
                </button>
              ) : (
                <button
                  onClick={() =>
                    onCommit(updateBus(level, waveIndex, idx, bus.idColor, bus.capacity, { ...meta, ListIDColors: [] }))
                  }
                  className="rounded bg-white/10 px-2 py-0.5 text-[10px] text-[#FF6961]"
                >
                  Reset 1 màu
                </button>
              )}
            </div>
            {meta.ListIDColors.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {meta.ListIDColors.map((sc, si) => {
                  const hex = getColorHex(sc);
                  return (
                    <button
                      key={si}
                      onClick={() => {
                        const nextSeats = [...meta.ListIDColors];
                        nextSeats[si] = brushColorId;
                        onCommit(
                          updateBus(level, waveIndex, idx, bus.idColor, bus.capacity, {
                            ...meta,
                            ListIDColors: nextSeats,
                          }),
                        );
                      }}
                      title={`Ghế #${si + 1}: bấm để đổi sang màu Brush #${brushColorId}`}
                      className="rounded-md px-2 py-1 font-mono-num text-[10px] font-bold"
                      style={{ backgroundColor: hex, color: getContrastText(hex) }}
                    >
                      G{si + 1}: #{sc}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            onClick={() => {
              onCommit(removeBus(level, waveIndex, idx));
              onSelect(null);
            }}
            className="mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-[10px] border border-[#FF453A]/45 bg-[#FF453A]/15 text-xs font-semibold text-[#FF6961] hover:bg-[#FF453A]/25"
          >
            <Trash2 className="h-3.5 w-3.5" /> Xoá xe này
          </button>
        </SectionCard>
      </div>
    );
  }

  // 2. MegaCrate Inspector
  if (selectedTarget.kind === 'megacrate') {
    const box = wave.DataObjectMegaCrates.find((b) => b.ID === selectedTarget.id);
    if (!box) return null;
    return (
      <SectionCard title={`MegaCrate #${box.ID} (2×2 tại ${box.Position.X},${box.Position.Y})`}>
        <div className="flex items-center justify-between">
          <span className="text-[#A1A8B8]">Count (số lần nổ kề để vỡ)</span>
          <input
            type="number"
            min={1}
            max={99}
            value={box.Count}
            onChange={(e) => onCommit(updateMegaCrate(level, waveIndex, box.ID, Math.max(1, Number(e.target.value) || 1)))}
            className="w-16 rounded border border-white/15 bg-[#14161D] px-2 py-1 text-right text-white tabular-nums"
          />
        </div>
        <button
          onClick={() => {
            onCommit(removeMegaCrate(level, waveIndex, box.ID));
            onSelect(null);
          }}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#FF453A]/40 bg-[#FF453A]/15 py-1.5 font-semibold text-[#FF6961]"
        >
          <Trash2 className="h-3.5 w-3.5" /> Xoá MegaCrate
        </button>
      </SectionCard>
    );
  }

  // 3. Elevator Inspector (with interactive 2D layer editor!)
  if (selectedTarget.kind === 'elevator') {
    const elev = wave.DataObjectElevators.find((e) => e.ID === selectedTarget.id);
    if (!elev) return null;
    const maxLayer = elev.ListObjects.reduce((m, o) => Math.max(m, o.Order), 0);
    const layers = Array.from({ length: maxLayer + 2 }, (_, i) => i);

    return (
      <SectionCard title={`Elevator #${elev.ID} (${elev.Arena.X}×${elev.Arena.Y})`}>
        <label className="mb-3 flex items-center gap-2 text-xs text-[#D0D6E4]">
          <input
            type="checkbox"
            checked={elev.HidePreview}
            onChange={(e) => onCommit(updateElevator(level, waveIndex, { ...elev, HidePreview: e.target.checked }))}
          />
          <span>HidePreview (ẩn màu khối sắp lên)</span>
        </label>

        <div className="space-y-2.5">
          {layers.map((layer) => {
            const layerObjs = elev.ListObjects.filter((o) => o.Order === layer);
            // Map every covered cell in this layer to its owning object (handles multi-cell shapes like 1x2, 2x2)
            const cellOwner = new Map<string, { obj: (typeof layerObjs)[number]; info: NonNullable<ReturnType<typeof convertDataBlockInfo>>; isOrigin: boolean }>();
            for (const o of layerObjs) {
              const info = convertDataBlockInfo(o.Id);
              if (!info || info.HasUnknownShape) continue;
              const cells = getBlockCells(o.X, o.Y, info.BlockType, info.Direction);
              for (const c of cells) {
                cellOwner.set(`${c.x},${c.y}`, { obj: o, info, isOrigin: c.x === o.X && c.y === o.Y });
              }
            }
            const brushMech = isBlockType(brush.mechanic) ? brush.mechanic : MechanicObject.Block;
            const brushShapeLabel = ALL_BLOCK_TYPES[brush.blockType]?.shortLabel ?? '1×1';

            return (
              <div key={layer} className="rounded-lg border border-white/10 bg-[#14161D] p-2.5">
                <div className="mb-1.5 text-[10.5px] font-semibold text-[#A1A8B8]">
                  Order {layer} — Click để đặt {MechanicObject[brushMech]} #{brushColorId} ({brushShapeLabel}) hoặc xoá
                </div>
                <div
                  className="grid gap-1.5"
                  style={{ gridTemplateColumns: `repeat(${elev.Arena.X}, minmax(0, 1fr))` }}
                >
                  {Array.from({ length: elev.Arena.Y }, (_, sy) => elev.Arena.Y - 1 - sy).flatMap((ey) =>
                    Array.from({ length: elev.Arena.X }, (_, ex) => {
                      const entry = cellOwner.get(`${ex},${ey}`);
                      const info = entry?.info;
                      const hex = info ? (info.IDColor > 0 ? getColorHex(info.IDColor) : '#5C6374') : undefined;
                      const mechTag =
                        info && info.Type !== MechanicObject.Block
                          ? MechanicObject[info.Type].slice(0, 3)
                          : '';
                      return (
                        <button
                          key={`${ex}-${ey}`}
                          type="button"
                          title={
                            info
                              ? `${MechanicObject[info.Type]} #${info.IDColor} (${ALL_BLOCK_TYPES[info.BlockType]?.shortLabel ?? ''}) — Click để xoá`
                              : `Đặt ${MechanicObject[brushMech]} #${brushColorId} tại (${ex},${ey})`
                          }
                          onClick={() => {
                            if (entry) {
                              const filtered = elev.ListObjects.filter((o) => o !== entry.obj);
                              onCommit(updateElevator(level, waveIndex, { ...elev, ListObjects: filtered }));
                              return;
                            }
                            const desiredCells = getBlockCells(ex, ey, brush.blockType, brush.direction);
                            const fits = desiredCells.every(
                              (c) =>
                                c.x >= 0 &&
                                c.y >= 0 &&
                                c.x < elev.Arena.X &&
                                c.y < elev.Arena.Y &&
                                !cellOwner.has(`${c.x},${c.y}`),
                            );
                            if (!fits) {
                              onToast('warning', `Khối ${brushShapeLabel} không vừa sàn ${elev.Arena.X}×${elev.Arena.Y} tại (${ex},${ey})`);
                              return;
                            }
                            const isWrap = brushMech === MechanicObject.Ice || brushMech === MechanicObject.ChainLock;
                            const coreMech = isWrap ? brush.iceInnerType : brushMech;
                            const packedId = getDataBlockInfo({
                              ID: 0,
                              Type: brushMech,
                              IDColor: coreMech === MechanicObject.Stone ? 0 : brushColorId,
                              BlockType: brush.blockType,
                              Direction: brush.direction,
                              Ice: brushMech === MechanicObject.Ice ? brush.iceLayers : 0,
                              ChainKeyId: brushMech === MechanicObject.ChainLock ? brush.chainKeyId : 0,
                              ChainKeyCount: brushMech === MechanicObject.ChainLock ? brush.chainKeyCount : 0,
                              InnerType: isWrap ? brush.iceInnerType : MechanicObject.Block,
                              InnerColor:
                                coreMech === MechanicObject.TwoLayer || coreMech === MechanicObject.KeyTwoLayer
                                  ? brush.innerColorId
                                  : 0,
                              KeyId:
                                coreMech === MechanicObject.KeyBlock || coreMech === MechanicObject.KeyTwoLayer
                                  ? brush.keyId
                                  : 0,
                              Axis: coreMech === MechanicObject.AxisBlock ? brush.axis : BlockAxis.None,
                              Hidden: coreMech === MechanicObject.Hidden ? brush.turns : 0,
                              QueueKey: coreMech === MechanicObject.QueueKey,
                              Bomb: coreMech === MechanicObject.Bomb ? brush.turns : 0,
                              LockColor: coreMech === MechanicObject.ColorLock ? brush.innerColorId : 0,
                              CrateColor: coreMech === MechanicObject.Crate ? brush.innerColorId : 0,
                              HasUnknownShape: false,
                            });
                            const nextObjs = [...elev.ListObjects, { X: ex, Y: ey, Order: layer, Id: packedId }];
                            onCommit(updateElevator(level, waveIndex, { ...elev, ListObjects: nextObjs }));
                          }}
                          className="flex h-10 flex-col items-center justify-center rounded-[8px] border border-white/15 text-[10.5px] font-bold leading-tight"
                          style={
                            hex
                              ? { backgroundColor: hex, color: getContrastText(hex), opacity: entry?.isOrigin ? 1 : 0.78 }
                              : { backgroundColor: '#181A21', color: '#6E7689' }
                          }
                        >
                          {info ? (
                            <>
                              <span>{info.IDColor > 0 ? `#${info.IDColor}` : 'Stone'}</span>
                              {mechTag && <span className="text-[8.5px] opacity-90">{mechTag}</span>}
                            </>
                          ) : (
                            <span>
                              {ex},{ey}
                            </span>
                          )}
                        </button>
                      );
                    }),
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            onCommit(removeElevator(level, waveIndex, elev.ID));
            onSelect(null);
          }}
          className="mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-[10px] border border-[#FF453A]/45 bg-[#FF453A]/15 text-xs font-semibold text-[#FF6961] hover:bg-[#FF453A]/25"
        >
          <Trash2 className="h-3.5 w-3.5" /> Xoá Elevator
        </button>
      </SectionCard>
    );
  }

  // 4. Cell / Block / Pipe / SpawnPipe / Obstacle Inspector
  const owner = findCellOwner(wave, selectedTarget.x, selectedTarget.y);
  if (!owner) return null;

  if (owner.kind === 'block') {
    const { originX, originY, info } = owner;
    const applyPatch = (patch: Partial<typeof info>) => {
      const next = updateBlockInfo(level, waveIndex, originX, originY, patch);
      if (next) onCommit(next);
      else onToast('warning', 'Không thể đổi hình/hướng vì tràn bàn hoặc đè vật khác');
    };

    return (
      <div className="space-y-3 text-xs">
        <SectionCard title={`Khối ID #${info.ID} tại (${originX},${originY})`}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[#A1A8B8]">Mechanic</span>
            <select
              value={info.Type}
              onChange={(e) => {
                const nextType = Number(e.target.value) as MechanicObject;
                const isWrap = nextType === MechanicObject.Ice || nextType === MechanicObject.ChainLock;
                const nextColor =
                  nextType === MechanicObject.Stone ? 0 : info.IDColor > 0 ? info.IDColor : brushColorId || 3;
                applyPatch({
                  Type: nextType,
                  IDColor: nextColor,
                  Ice: nextType === MechanicObject.Ice ? Math.max(1, info.Ice || 2) : 0,
                  ChainKeyId: nextType === MechanicObject.ChainLock ? Math.max(1, info.ChainKeyId || 1) : 0,
                  ChainKeyCount: nextType === MechanicObject.ChainLock ? Math.max(1, info.ChainKeyCount || 1) : 0,
                  InnerType: isWrap ? MechanicObject.Block : MechanicObject.Empty,
                  InnerColor:
                    nextType === MechanicObject.TwoLayer || nextType === MechanicObject.KeyTwoLayer
                      ? info.InnerColor || 10
                      : 0,
                  KeyId:
                    nextType === MechanicObject.KeyBlock || nextType === MechanicObject.KeyTwoLayer
                      ? info.KeyId || 1
                      : 0,
                  Axis: nextType === MechanicObject.AxisBlock ? BlockAxis.Horizontal : BlockAxis.None,
                  Hidden: nextType === MechanicObject.Hidden ? info.Hidden || 3 : 0,
                  Bomb: nextType === MechanicObject.Bomb ? info.Bomb || 5 : 0,
                  LockColor: nextType === MechanicObject.ColorLock ? info.LockColor || 10 : 0,
                  CrateColor: nextType === MechanicObject.Crate ? info.CrateColor || 10 : 0,
                  QueueKey: nextType === MechanicObject.QueueKey,
                });
              }}
              className="rounded border border-white/15 bg-[#14161D] px-2 py-1 text-white"
            >
              {BLOCK_MECHANICS.map((m) => (
                <option key={m} value={m}>
                  {MechanicObject[m]}
                </option>
              ))}
            </select>
          </div>

          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[#A1A8B8]">Hình & Hướng</span>
            <div className="flex items-center gap-1">
              <select
                value={info.BlockType}
                onChange={(e) => applyPatch({ BlockType: Number(e.target.value) as BlockType })}
                className="rounded border border-white/15 bg-[#14161D] px-2 py-1 text-white"
              >
                {ALL_BLOCK_TYPES.map((bt) => (
                  <option key={bt.type} value={bt.type}>
                    {bt.name}
                  </option>
                ))}
              </select>
              <button
                onClick={() => applyPatch({ Direction: rotateDirectionCW(info.Direction) })}
                className="flex items-center gap-1 rounded border border-white/15 bg-[#14161D] px-2 py-1 text-white hover:border-[#0A84FF]"
              >
                <RotateCw className="h-3 w-3" /> {directionLabel(info.Direction)}
              </button>
            </div>
          </div>

          {getCoreType(info) !== MechanicObject.Stone ? (
            <div className="mb-2">
              <div className="mb-1 text-[11px] text-[#A1A8B8]">
                Màu khối: #{info.IDColor} {getColorName(info.IDColor)}
              </div>
              <ColorPickerGrid value={info.IDColor} onChange={(IDColor) => applyPatch({ IDColor })} />
            </div>
          ) : (
            <div className="mb-2 rounded-lg border border-white/10 bg-[#14161D] px-2.5 py-1.5 text-[11px] text-[#A1A8B8]">
              Khối đá (Stone): <strong className="text-white">IDColor = 0</strong> (không có màu, không sinh khách).
            </div>
          )}

          {/* Mechanic-specific params */}
          {(info.Type === MechanicObject.Ice || info.Type === MechanicObject.ChainLock) && (
            <div className="mt-2 space-y-2 border-t border-white/10 pt-2">
              {info.Type === MechanicObject.Ice && (
                <div className="flex items-center justify-between">
                  <span className="text-[#A1A8B8]">Lớp băng</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={info.Ice}
                    onChange={(e) => applyPatch({ Ice: Math.max(1, Number(e.target.value) || 1) })}
                    className="h-8 w-20 rounded-[8px] border border-white/15 bg-[#14161D] px-2.5 text-right font-mono-num text-white outline-none focus:border-[#0A84FF]"
                  />
                </div>
              )}
              {info.Type === MechanicObject.ChainLock && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-[#A1A8B8]">Chain KeyId (1..99)</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={info.ChainKeyId}
                      onChange={(e) => applyPatch({ ChainKeyId: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
                      className="h-8 w-20 rounded-[8px] border border-white/15 bg-[#14161D] px-2.5 text-right font-mono-num text-white outline-none focus:border-[#0A84FF]"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#A1A8B8]">Số chìa cần (Count)</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={info.ChainKeyCount}
                      onChange={(e) => applyPatch({ ChainKeyCount: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
                      className="h-8 w-20 rounded-[8px] border border-white/15 bg-[#14161D] px-2.5 text-right font-mono-num text-white outline-none focus:border-[#0A84FF]"
                    />
                  </div>
                </>
              )}
              <div className="flex items-center justify-between">
                <span className="text-[#A1A8B8]">Khối bên trong</span>
                <select
                  value={info.InnerType}
                  onChange={(e) => {
                    const it = Number(e.target.value) as MechanicObject;
                    applyPatch({
                      InnerType: it,
                      IDColor: it === MechanicObject.Stone ? 0 : info.IDColor > 0 ? info.IDColor : brushColorId || 3,
                      InnerColor: it === MechanicObject.TwoLayer ? info.InnerColor || 10 : 0,
                      KeyId: it === MechanicObject.KeyBlock ? info.KeyId || 1 : 0,
                      Axis: it === MechanicObject.AxisBlock ? BlockAxis.Horizontal : BlockAxis.None,
                      Hidden: it === MechanicObject.Hidden ? info.Hidden || 3 : 0,
                      Bomb: it === MechanicObject.Bomb ? info.Bomb || 5 : 0,
                      LockColor: it === MechanicObject.ColorLock ? info.LockColor || 10 : 0,
                      CrateColor: it === MechanicObject.Crate ? info.CrateColor || 10 : 0,
                    });
                  }}
                  className="h-8 rounded-[8px] border border-white/15 bg-[#14161D] px-2.5 text-white outline-none focus:border-[#0A84FF]"
                >
                  {ICE_INNER_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {MechanicObject[t]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {(getCoreType(info) === MechanicObject.TwoLayer || getCoreType(info) === MechanicObject.KeyTwoLayer) && (
            <div className="mt-2 border-t border-white/10 pt-2">
              <div className="mb-1 text-[11px] text-[#A1A8B8]">Màu lớp trong (#{info.InnerColor})</div>
              <ColorPickerGrid value={info.InnerColor} onChange={(InnerColor) => applyPatch({ InnerColor })} />
            </div>
          )}

          {getCoreType(info) === MechanicObject.ColorLock && (
            <div className="mt-2 border-t border-white/10 pt-2">
              <div className="mb-1 text-[11px] text-[#A1A8B8]">Màu khoá (#{info.LockColor})</div>
              <ColorPickerGrid value={info.LockColor} onChange={(LockColor) => applyPatch({ LockColor })} />
            </div>
          )}

          {getCoreType(info) === MechanicObject.Crate && (
            <div className="mt-2 border-t border-white/10 pt-2">
              <div className="mb-1 text-[11px] text-[#A1A8B8]">Màu thùng (#{info.CrateColor})</div>
              <ColorPickerGrid value={info.CrateColor} onChange={(CrateColor) => applyPatch({ CrateColor })} />
            </div>
          )}

          {(getCoreType(info) === MechanicObject.KeyBlock || getCoreType(info) === MechanicObject.KeyTwoLayer) && (
            <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2">
              <span className="text-[#A1A8B8]">KeyId (1..99)</span>
              <input
                type="number"
                min={1}
                max={99}
                value={info.KeyId}
                onChange={(e) => applyPatch({ KeyId: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
                className="h-8 w-20 rounded-[8px] border border-white/15 bg-[#14161D] px-2.5 text-right font-mono-num text-white outline-none focus:border-[#0A84FF]"
              />
            </div>
          )}

          {getCoreType(info) === MechanicObject.Hidden && (
            <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2">
              <span className="text-[#A1A8B8]">Lượt ẩn (Hidden)</span>
              <input
                type="number"
                min={1}
                max={99}
                value={info.Hidden}
                onChange={(e) => applyPatch({ Hidden: Math.max(1, Number(e.target.value) || 1) })}
                className="h-8 w-20 rounded-[8px] border border-white/15 bg-[#14161D] px-2.5 text-right font-mono-num text-white outline-none focus:border-[#0A84FF]"
              />
            </div>
          )}

          {getCoreType(info) === MechanicObject.Bomb && (
            <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2">
              <span className="text-[#A1A8B8]">Đếm ngược Bom</span>
              <input
                type="number"
                min={1}
                max={99}
                value={info.Bomb}
                onChange={(e) => applyPatch({ Bomb: Math.max(1, Number(e.target.value) || 1) })}
                className="h-8 w-20 rounded-[8px] border border-white/15 bg-[#14161D] px-2.5 text-right font-mono-num text-white outline-none focus:border-[#0A84FF]"
              />
            </div>
          )}

          {getCoreType(info) === MechanicObject.AxisBlock && (
            <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2">
              <span className="text-[#A1A8B8]">Trục</span>
              <div className="flex gap-1">
                <button
                  onClick={() => applyPatch({ Axis: BlockAxis.Vertical })}
                  className={`h-8 rounded-[8px] px-3 font-medium ${info.Axis === BlockAxis.Vertical ? 'bg-[#0A84FF] text-white' : 'bg-[#14161D] text-[#A1A8B8]'}`}
                >
                  ↕ Dọc
                </button>
                <button
                  onClick={() => applyPatch({ Axis: BlockAxis.Horizontal })}
                  className={`h-8 rounded-[8px] px-3 font-medium ${info.Axis === BlockAxis.Horizontal ? 'bg-[#0A84FF] text-white' : 'bg-[#14161D] text-[#A1A8B8]'}`}
                >
                  ↔ Ngang
                </button>
              </div>
            </div>
          )}

          <button
            onClick={() => {
              onCommit(eraseAt(level, waveIndex, originX, originY));
              onSelect(null);
            }}
            className="mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-[10px] border border-[#FF453A]/45 bg-[#FF453A]/15 text-xs font-semibold text-[#FF6961] hover:bg-[#FF453A]/25"
          >
            <Trash2 className="h-3.5 w-3.5" /> Xoá khối này
          </button>
        </SectionCard>
      </div>
    );
  }

  // Pipe / SpawnPipe / Lock / BrickWall cell inspector
  if (owner.kind === 'cell') {
    const { x, y, value, mechanic } = owner;

    if (mechanic === MechanicObject.Lock) {
      const keyId = convertDataLock(value);
      return (
        <SectionCard title={`Lock tại (${x},${y})`}>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#A1A8B8]">KeyId (1..99)</span>
            <input
              type="number"
              min={1}
              max={99}
              value={keyId}
              onChange={(e) => {
                const next = cloneLevel(level);
                next.DataWaves[waveIndex].DataMapTanks[y].Values[x] = getDataLock(Math.max(1, Number(e.target.value) || 1));
                onCommit(next);
              }}
              className="w-16 rounded border border-white/15 bg-[#14161D] px-2 py-1 text-right text-white"
            />
          </div>
        </SectionCard>
      );
    }

    if (mechanic === MechanicObject.BrickWall) {
      const hp = convertDataBrickWall(value);
      return (
        <SectionCard title={`BrickWall tại (${x},${y})`}>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#A1A8B8]">HP</span>
            <input
              type="number"
              min={1}
              max={99}
              value={hp}
              onChange={(e) => {
                const next = cloneLevel(level);
                next.DataWaves[waveIndex].DataMapTanks[y].Values[x] = getDataBrickWall(Math.max(1, Number(e.target.value) || 1));
                onCommit(next);
              }}
              className="w-16 rounded border border-white/15 bg-[#14161D] px-2 py-1 text-right text-white"
            />
          </div>
        </SectionCard>
      );
    }

    if (mechanic === MechanicObject.SpawnPipe) {
      const spawnPipeId = convertDataSpawnPipe(value);
      const items = (wave.DataObjectSpawnPipes.find((p) => p.ID === spawnPipeId)?.ListObjects ?? []).map((o) => ({
        v: o.Id,
        parsed: convertDataItem(o.Id),
      }));
      const commitQueue = (queue: bigint[]) =>
        onCommit(updatePipeQueue(level, waveIndex, 'spawnPipe', spawnPipeId, queue));
      return (
        <SectionCard title={`SpawnPipe #${spawnPipeId} tại (${x},${y})`}>
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="text-[#A1A8B8]">Hàng đợi khách ({items.length})</span>
            <button
              onClick={() => commitQueue([...items.map((it) => it.v), getDataItem(brushColorId)])}
              className="flex items-center gap-1 rounded bg-[#0A84FF] px-2 py-0.5 text-[11px] font-semibold text-white"
            >
              <Plus className="h-3 w-3" /> Thêm #{brushColorId}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {items.map((it, idx) => {
              const hex = getColorHex(it.parsed.idColor);
              return (
                <button
                  key={idx}
                  onClick={() => commitQueue(items.filter((o) => o !== it).map((o) => o.v))}
                  title="Click để xoá khỏi hàng đợi SpawnPipe"
                  className="rounded-md px-2 py-1 text-[11px] font-bold shadow"
                  style={{ backgroundColor: hex, color: getContrastText(hex) }}
                >
                  {idx + 1}. #{it.parsed.idColor} ×
                </button>
              );
            })}
          </div>
        </SectionCard>
      );
    }

    if (mechanic === MechanicObject.GlassPipe || mechanic === MechanicObject.Pipe) {
      const { id: pipeId, direction } = convertDataPipe(value);
      const isHidden = mechanic === MechanicObject.Pipe;
      const vertical = direction === DataDirection.Up || direction === DataDirection.Down;
      const items = (wave.DataObjectPipes.find((p) => p.ID === pipeId)?.ListObjects ?? []).map((o) => ({
        v: o.Id,
        parsed: convertDataItem(o.Id),
      }));
      const commitQueue = (queue: bigint[]) => onCommit(updatePipeQueue(level, waveIndex, 'pipe', pipeId, queue));

      const addPipeItem = (len: 1 | 2 | 3 | 4) => {
        const bt =
          len === 1
            ? BlockType.Block1x1
            : len === 2
              ? BlockType.Block1x2
              : len === 3
                ? BlockType.Block1x3
                : BlockType.Block1x4;
        const itemDir = vertical ? DataDirection.Up : DataDirection.Right;
        commitQueue([...items.map((it) => it.v), getDataItem(brushColorId, bt, itemDir)]);
      };

      return (
        <SectionCard title={`${isHidden ? 'Pipe' : 'GlassPipe'} #${pipeId} tại (${x},${y})`}>
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="text-[#A1A8B8]">Hướng nhả</span>
            <button
              onClick={() => onCommit(rotatePipeAt(level, waveIndex, x, y))}
              className="flex items-center gap-1 rounded border border-white/15 bg-[#14161D] px-2 py-0.5 text-white"
            >
              <RotateCw className="h-3 w-3" /> {directionLabel(direction)}
            </button>
          </div>

          <div className="mb-2 text-[11px] text-[#A1A8B8]">Thêm khối màu #{brushColorId} (dài 1..4):</div>
          <div className="mb-3 grid grid-cols-4 gap-1">
            {([1, 2, 3, 4] as const).map((len) => (
              <button
                key={len}
                onClick={() => addPipeItem(len)}
                className="rounded bg-[#0A84FF]/20 py-1 text-[11px] font-semibold text-[#66B2FF] hover:bg-[#0A84FF]/35"
              >
                + 1×{len}
              </button>
            ))}
          </div>

          <div className="space-y-1">
            {items.map((it, idx) => {
              const hex = getColorHex(it.parsed.idColor);
              return (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                  style={{ backgroundColor: hex, color: getContrastText(hex) }}
                >
                  <span>
                    #{idx + 1} • Màu #{it.parsed.idColor} ({it.parsed.width}×{it.parsed.height})
                  </span>
                  <button
                    onClick={() => commitQueue(items.filter((o) => o !== it).map((o) => o.v))}
                    className="rounded bg-black/25 px-1.5 py-0.5 text-white hover:bg-black/45"
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        </SectionCard>
      );
    }

    return (
      <SectionCard title={`Ô (${x},${y}) — ${MechanicObject[mechanic]}`}>
        <p className="text-[11px] text-[#A1A8B8]">Giá trị packed: {value.toString()}</p>
      </SectionCard>
    );
  }

  return null;
};

const StatsTab: React.FC<{
  level: ReturnType<typeof useEditorStore.getState>['level'];
  balance: ReturnType<typeof validateLevel>['balance'];
}> = ({ level, balance }) => {
  let blockCount = 0;
  let busCount = 0;
  const mechCounts = new Map<string, number>();

  for (const w of level.DataWaves) {
    busCount += w.DataBusQueue.length;
    for (const r of w.DataMapTanks) {
      for (const v of r.Values) {
        if (v === 0n || v === -1n) continue;
        const m = Number(v % 100n) as MechanicObject;
        if (isBlockType(m)) blockCount++;
        const name = MechanicObject[m] ?? `Type ${m}`;
        mechCounts.set(name, (mechCounts.get(name) ?? 0) + 1);
      }
    }
    if (w.DataObjectMegaCrates.length) mechCounts.set('MegaCrate', (mechCounts.get('MegaCrate') ?? 0) + w.DataObjectMegaCrates.length);
    if (w.DataObjectCurtains.length) mechCounts.set('Curtain', (mechCounts.get('Curtain') ?? 0) + w.DataObjectCurtains.length);
    if (w.DataObjectElevators.length) mechCounts.set('Elevator', (mechCounts.get('Elevator') ?? 0) + w.DataObjectElevators.length);
    if (w.DataObjectOneWays.length) mechCounts.set('OneWay', (mechCounts.get('OneWay') ?? 0) + w.DataObjectOneWays.length);
    if (w.DataObjectGates.length) mechCounts.set('Gate', (mechCounts.get('Gate') ?? 0) + w.DataObjectGates.length);
    if (w.DataConnections.length) mechCounts.set('Connection', (mechCounts.get('Connection') ?? 0) + w.DataConnections.length);
  }

  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-2 gap-2">
        <StatBox label="Waves" value={level.DataWaves.length} />
        <StatBox label="Tổng khối" value={blockCount} />
        <StatBox label="Tổng khách" value={balance.totalPassengers} />
        <StatBox label="Tổng xe" value={busCount} />
        <StatBox label="Số màu" value={balance.rows.length} />
        <StatBox label="Ghế trống" value={balance.totalBusSeats} />
      </div>

      <SectionCard title="Thống kê Mechanics">
        <div className="space-y-1">
          {[...mechCounts.entries()].map(([name, count]) => (
            <div key={name} className="flex justify-between text-[11px]">
              <span className="text-[#A1A8B8]">{name}</span>
              <span className="font-semibold tabular-nums text-white">{count}</span>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
};

const StatBox: React.FC<{ label: string; value: number }> = ({ label, value }) => (
  <div className="rounded-xl border border-white/10 bg-[#181A21] p-2.5">
    <div className="text-[10px] text-[#6E7689]">{label}</div>
    <div className="mt-0.5 text-base font-bold tabular-nums text-white">{value}</div>
  </div>
);
