import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Download, Square, FileDown } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { fromBytes, toJson } from '@/core/level/DataLevelIO';
import {
  isAbsoluteDiskPath,
  loadGameLevelConfigs,
  readLevelFileBytes,
  ScannedLevelFile,
  writeLevelFileText,
} from '@/core/settings/UserSettings';
import { findBusReorder, GameLevelConfig } from '@/core/config/LevelConfig';
import { SolveCancelled, SolverClient } from '@/core/solver/solverClient';
import { validateLevel } from '@/core/validator/LevelValidator';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

interface BatchRow {
  file: ScannedLevelFile;
  waves: number;
  passengers: number;
  seats: number;
  valid: boolean;
  balancedByColor: boolean;
  errorCount: number;
  solvable?: boolean;
  tier?: string;
  steps?: number;
  peakQueue?: number;
  deadReason?: string;
  solveMs?: number;
  /** Dynamic Difficulty may change the bus order, so the solver result only covers the authored order. */
  busReorder?: boolean;
}

function parseLevelRange(spec: string, files: ScannedLevelFile[]): ScannedLevelFile[] {
  const clean = spec.trim();
  if (!clean || clean.toLowerCase() === 'all') return files;
  const wanted = new Set<number>();
  for (const part of clean.split(',')) {
    const p = part.trim();
    const dash = p.indexOf('-');
    if (dash > 0) {
      const a = Number(p.slice(0, dash));
      const b = Number(p.slice(dash + 1));
      if (Number.isFinite(a) && Number.isFinite(b)) {
        for (let i = Math.min(a, b); i <= Math.max(a, b); i++) wanted.add(i);
      }
    } else {
      const n = Number(p);
      if (Number.isFinite(n)) wanted.add(n);
    }
  }
  return files.filter((f) => wanted.has(f.levelId));
}

export const BatchModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const files = useWorkspaceStore((s) => s.files);
  const readDir = useWorkspaceStore((s) => s.readDir);
  const exportDir = useWorkspaceStore((s) => s.exportDir);
  const sameAsRead = useWorkspaceStore((s) => s.sameAsRead);
  const openLevelFile = useWorkspaceStore((s) => s.openLevelFile);
  const refreshCatalog = useWorkspaceStore((s) => s.refreshCatalog);
  const pushToast = useEditorStore((s) => s.pushToast);

  const [rangeText, setRangeText] = useState('all');
  const [runSolverToo, setRunSolverToo] = useState(true);
  const [filter, setFilter] = useState<'all' | 'errors' | 'imbalanced' | 'unsolvable'>('all');
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [running, setRunning] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const cancelRef = useRef(false);
  const clientRef = useRef<SolverClient | null>(null);

  const stopBatch = () => {
    cancelRef.current = true;
    clientRef.current?.cancel();
  };
  useEffect(() => stopBatch, []);

  const runBatchExport = async () => {
    const targetDir = (sameAsRead ? readDir : exportDir).trim();
    if (!isAbsoluteDiskPath(targetDir)) {
      pushToast('warning', 'Hãy kết nối Export folder trước khi Batch Export');
      return;
    }
    const targets = parseLevelRange(rangeText, files);
    if (targets.length === 0) {
      pushToast('warning', 'Không có file nào khớp dải chọn');
      return;
    }
    if (!window.confirm(`Xuất chuẩn lại ${targets.length} file Level_*.json vào:\n${targetDir}?`)) {
      return;
    }
    setExporting(true);
    let okCount = 0;
    let failCount = 0;
    try {
      for (const file of targets) {
        try {
          const bytes = await readLevelFileBytes(file.fullPath);
          const lvl = fromBytes(bytes);
          const json = toJson(lvl, true);
          const res = await writeLevelFileText(targetDir, `Level_${lvl.LevelId}.json`, json);
          if (res.ok) okCount++;
          else failCount++;
        } catch {
          failCount++;
        }
      }
      if (sameAsRead) await refreshCatalog();
      pushToast(
        failCount > 0 ? 'warning' : 'success',
        `Batch Export xong: ${okCount} thành công${failCount > 0 ? `, ${failCount} lỗi` : ''}`,
      );
    } finally {
      setExporting(false);
    }
  };

  const startBatch = async () => {
    const targets = parseLevelRange(rangeText, files);
    if (targets.length === 0) {
      pushToast('warning', 'Không có file nào khớp dải chọn');
      return;
    }
    cancelRef.current = false;
    setRunning(true);
    setRows([]);
    setProgress({ done: 0, total: targets.length });

    const client = (clientRef.current ??= new SolverClient());
    let game: { configs: GameLevelConfig[]; minBuses: number } = { configs: [], minBuses: 0 };
    try {
      game = await loadGameLevelConfigs(readDir);
    } catch (err) {
      pushToast('warning', (err as Error).message);
    }

    const out: BatchRow[] = [];
    for (let i = 0; i < targets.length; i++) {
      if (cancelRef.current) break;
      const file = targets[i];
      try {
        const bytes = await readLevelFileBytes(file.fullPath);
        const lvl = fromBytes(bytes);
        const val = validateLevel(lvl);
        let solveRes = null;
        if (runSolverToo && val.valid) {
          solveRes = await client.solve(lvl, { maxSolutions: 1, maxStates: 2500, rollouts: 12, timeBudgetMs: 1200 });
        }
        out.push({
          file,
          waves: lvl.DataWaves.length,
          passengers: val.balance.totalPassengers,
          seats: val.balance.totalBusSeats,
          valid: val.valid,
          balancedByColor: val.balance.isBalancedByColor,
          errorCount: val.errors.length,
          solvable: solveRes?.solvable,
          tier: solveRes?.difficulty.tier,
          steps: solveRes?.solutions[0]?.steps,
          peakQueue: solveRes?.difficulty.peakQueue,
          deadReason: solveRes?.deadReason,
          solveMs: solveRes?.solveTimeMs,
          busReorder: findBusReorder(lvl, game.configs, game.minBuses) !== null,
        });
      } catch (err) {
        if (err instanceof SolveCancelled) break;
        out.push({
          file,
          waves: 0,
          passengers: 0,
          seats: 0,
          valid: false,
          balancedByColor: false,
          errorCount: 1,
        });
      }
      setRows([...out]);
      setProgress({ done: i + 1, total: targets.length });
      await new Promise((r) => setTimeout(r, 0));
    }
    setRunning(false);
  };

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filter === 'errors') return !r.valid;
      if (filter === 'imbalanced') return !r.balancedByColor;
      if (filter === 'unsolvable') return r.solvable === false;
      return true;
    });
  }, [rows, filter]);

  const exportCsv = () => {
    const header = 'LevelId,Waves,Passengers,Seats,Valid,BalancedByColor,Solvable,Tier,Steps,PeakQueue,DeadReason,SolveMs,BusReorder';
    const lines = rows.map((r) =>
      [
        r.file.levelId,
        r.waves,
        r.passengers,
        r.seats,
        r.valid,
        r.balancedByColor,
        r.solvable ?? '',
        r.tier ?? '',
        r.steps ?? '',
        r.peakQueue ?? '',
        r.deadReason ?? '',
        r.solveMs ?? '',
        r.busReorder ?? '',
      ].join(','),
    );
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'buspop_batch_report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal
      title="Batch Validate & Batch Solver"
      subtitle={`Quét hàng loạt trên ${files.length} file Level_*.json trong Read Folder`}
      onClose={onClose}
      widthClass="max-w-5xl"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#14161D] p-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={rangeText}
            onChange={(e) => setRangeText(e.target.value)}
            placeholder="all hoặc 1-27, 205-230"
            className="w-44 rounded-lg border border-white/15 bg-[#181A21] px-2.5 py-1.5 text-white outline-none focus:border-[#0A84FF]"
          />
          <label className="flex items-center gap-1.5 text-[#D0D6E4]">
            <input type="checkbox" checked={runSolverToo} onChange={(e) => setRunSolverToo(e.target.checked)} />
            <span>Chạy kèm Solver</span>
          </label>
          {!running ? (
            <>
              <button
                onClick={() => void startBatch()}
                disabled={exporting}
                className="flex items-center gap-1.5 rounded-lg bg-[#0A84FF] px-3 py-1.5 font-semibold text-white hover:bg-[#3199FF] disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" /> Chạy Batch
              </button>
              <button
                onClick={() => void runBatchExport()}
                disabled={exporting}
                title="Xuất chuẩn hoá toàn bộ dải Level_*.json vào Export Folder"
                className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#20232D] px-3 py-1.5 font-semibold text-white hover:border-[#30D158] disabled:opacity-50"
              >
                <FileDown className="h-3.5 w-3.5 text-[#30D158]" />
                {exporting ? 'Đang xuất…' : 'Batch Export .json'}
              </button>
            </>
          ) : (
            <button
              onClick={stopBatch}
              className="flex items-center gap-1.5 rounded-lg bg-[#FF453A] px-3 py-1.5 font-semibold text-white"
            >
              <Square className="h-3.5 w-3.5" /> Dừng ({progress.done}/{progress.total})
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {(['all', 'errors', 'imbalanced', 'unsolvable'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`h-8 rounded-[8px] px-3 text-[11.5px] font-semibold capitalize ${
                filter === f ? 'bg-[#0A84FF] text-white' : 'bg-[#181A21] text-[#A1A8B8] hover:text-white'
              }`}
            >
              {f === 'unsolvable' ? 'Chưa giải được' : f}
            </button>
          ))}
          {rows.length > 0 && (
            <button
              onClick={exportCsv}
              className="ml-1 flex h-8 items-center gap-1.5 rounded-[8px] border border-white/15 bg-[#20232D] px-3 text-[11.5px] font-semibold text-white hover:border-[#0A84FF]"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
          )}
        </div>
      </div>

      <div className="max-h-[420px] overflow-y-auto rounded-xl border border-white/10">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-[#181A21] text-[10px] uppercase text-[#6E7689]">
            <tr>
              <th className="px-3 py-2">Level</th>
              <th className="px-2 py-2">Waves</th>
              <th className="px-2 py-2">Khách/Ghế</th>
              <th className="px-2 py-2">Validate</th>
              <th className="px-2 py-2">Cân màu</th>
              <th className="px-2 py-2">Solver</th>
              <th className="px-2 py-2">Tier</th>
              <th className="px-2 py-2">Steps</th>
              <th className="px-2 py-2">Time</th>
              <th className="px-2 py-2" title="Độ khó động có thể đổi thứ tự xe (isDynamicDiff trong LevelConfig)">Đổi xe</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {filtered.map((r) => (
              <tr
                key={r.file.fullPath}
                onClick={() => {
                  void openLevelFile(r.file);
                  onClose();
                }}
                className="cursor-pointer hover:bg-white/5"
              >
                <td className="px-3 py-1.5 font-semibold text-white tabular-nums">Level_{r.file.levelId}</td>
                <td className="px-2 py-1.5 tabular-nums text-[#A1A8B8]">{r.waves}</td>
                <td className="px-2 py-1.5 tabular-nums text-[#D0D6E4]">
                  {r.passengers}/{r.seats}
                </td>
                <td className={`px-2 py-1.5 font-semibold ${r.valid ? 'text-[#30D158]' : 'text-[#FF453A]'}`}>
                  {r.valid ? 'OK' : `${r.errorCount} lỗi`}
                </td>
                <td className={`px-2 py-1.5 font-semibold ${r.balancedByColor ? 'text-[#30D158]' : 'text-[#FFD60A]'}`}>
                  {r.balancedByColor ? '✓' : 'Lệch'}
                </td>
                <td
                  className={`px-2 py-1.5 font-semibold ${
                    r.solvable === true
                      ? 'text-[#30D158]'
                      : r.deadReason === 'SearchBudgetExceeded'
                        ? 'text-[#FFD60A]'
                        : r.solvable === false
                        ? 'text-[#FF453A]'
                        : 'text-[#6E7689]'
                  }`}
                >
                  {r.solvable === true
                    ? 'Solvable'
                    : r.deadReason === 'SearchBudgetExceeded'
                      ? 'Chưa rõ'
                      : r.solvable === false
                        ? r.deadReason ?? 'Dead'
                        : '—'}
                </td>
                <td className="px-2 py-1.5 text-[#D0D6E4]">{r.tier ?? '—'}</td>
                <td className="px-2 py-1.5 tabular-nums text-[#A1A8B8]">{r.steps ?? '—'}</td>
                <td className="px-2 py-1.5 tabular-nums text-[#6E7689]">{r.solveMs !== undefined ? `${r.solveMs}ms` : '—'}</td>
                <td className="px-2 py-1.5 text-[#FFD60A]">{r.busReorder ? 'Có thể' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
};
