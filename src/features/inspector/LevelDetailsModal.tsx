import React, { useMemo } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Trash2 } from 'lucide-react';
import { getColorHex, getColorName } from '@/core/color/ColorManager';
import { directionLabel } from '@/core/constants/blockShapes';
import { cloneLevel, getLevelDimensions, MechanicObject } from '@/core/level/DataLevel';
import { isBlockType } from '@/core/level/DataLevelConvert';
import { removeMegaCrate, removeConnectionAt, removeCurtain, removeElevator, setOneWayAt, setGateAt, updateCurtain } from '@/core/operations/LevelOperations';
import { validateLevel } from '@/core/validator/LevelValidator';
import { useEditorStore } from '@/store/useEditorStore';
import { Modal } from '@/components/Modal';
import { SectionCard } from './SectionCard';

/** Checks, color balance, overlay lists and statistics of the whole level. */
export const LevelDetailsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const level = useEditorStore((s) => s.level);
  const activeWaveIndex = useEditorStore((s) => s.activeWaveIndex);
  const inspectorTab = useEditorStore((s) => s.inspectorTab);
  const highlightColorId = useEditorStore((s) => s.highlightColorId);
  const setInspectorTab = useEditorStore((s) => s.setInspectorTab);
  const setSelectedTarget = useEditorStore((s) => s.setSelectedTarget);
  const setActiveWaveIndex = useEditorStore((s) => s.setActiveWaveIndex);
  const setHighlightColorId = useEditorStore((s) => s.setHighlightColorId);
  const commitLevel = useEditorStore((s) => s.commitLevel);

  const wave = level.DataWaves[activeWaveIndex];
  const validation = useMemo(() => validateLevel(level), [level]);
  const unbalanced = validation.balance.rows.filter((r) => r.diff !== 0).length;
  const tabs: Array<{ id: typeof inspectorTab; label: string; count: number }> = [
    { id: 'validate', label: 'Kiểm tra lỗi', count: validation.errors.length + validation.warnings.length },
    { id: 'balance', label: 'Cân màu', count: unbalanced },
    { id: 'overlays', label: 'Overlays', count: 0 },
    { id: 'stats', label: 'Thống kê', count: 0 },
  ];

  return (
    <Modal title={`Chi tiết Level ${level.LevelId}`} onClose={onClose} widthClass="max-w-2xl">
      <div className="inset-track mb-3 grid grid-cols-4 gap-0.5 rounded-[10px] p-0.5" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={inspectorTab === t.id}
            onClick={() => setInspectorTab(t.id)}
            className="flex items-center justify-center gap-1.5 rounded-[8px] py-2 text-[13px] font-semibold"
            style={
              inspectorTab === t.id
                ? { background: 'linear-gradient(180deg, #32384C 0%, #262B3A 100%)', color: '#FFFFFF', boxShadow: 'var(--shadow-sm)' }
                : { color: 'var(--text-secondary)' }
            }
          >
            {t.label}
            {t.count > 0 && <span className="rounded-full bg-[#FF453A] px-1.5 text-[11px] font-bold text-white">{t.count}</span>}
          </button>
        ))}
      </div>
      <div className="min-h-[300px]">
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
                        onClose();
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
                        onClose();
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
                        onClose();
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
                        onClose();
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
                      commitLevel(next);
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
                      commitLevel(next);
                    }}
                    className="h-8 w-24 rounded-[8px] border border-white/15 bg-[#14161D] px-2.5 text-right font-mono-num text-white outline-none focus:border-[#0A84FF]"
                  />
                </div>
                <div className="flex items-center justify-between text-[#A1A8B8]">
                  <span>Lưới hiện tại</span>
                  <span className="font-mono-num font-semibold text-white">
                    {getLevelDimensions(level).columns} × {getLevelDimensions(level).rows} • {level.DataWaves.length} Wave
                  </span>
                </div>
              </div>
            </SectionCard>

            <StatsTab level={level} balance={validation.balance} />
          </div>
        )}
      </div>
    </Modal>
  );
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
