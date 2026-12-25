import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Shuffle,
} from 'lucide-react';
import { Modal } from '@/components/Modal';
import { getBusColorHex, getColorHex, getColorName, getContrastText } from '@/core/color/ColorManager';
import { getWaveDimensions } from '@/core/level/DataLevel';
import { BusReorderInfo, findBusReorder } from '@/core/config/LevelConfig';
import { loadGameLevelConfigs } from '@/core/settings/UserSettings';
import { shuffleBuses } from '@/core/solver/busShuffle';
import { SolveCancelled, SolverClient } from '@/core/solver/solverClient';
import {
  applyMove,
  createSimState,
  SimState,
  simStateToDataWave,
} from '@/core/solver/Simulator';
import { SimMove, SolveReport } from '@/core/solver/types';
import { boardCanvasSize, renderBoard } from '@/features/canvas/boardRenderer';
import { stationFromSim } from '@/features/canvas/station';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

/** Bus orders tried by the reorder check. */
const SHUFFLE_COUNT = 10;

export const SolverModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const level = useEditorStore((s) => s.level);

  const { queueCapacity, lockedQueueSlots: lockedSlots } = useEditorStore((s) => s.simRules);
  const setSimRules = useEditorStore((s) => s.setSimRules);
  const [maxSolutions, setMaxSolutions] = useState(3);
  const [maxStates, setMaxStates] = useState(4500);
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<SolveReport | null>(null);

  const [solutionIdx, setSolutionIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showStepMap, setShowStepMap] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement>(null);

  const pushToast = useEditorStore((s) => s.pushToast);
  const readDir = useWorkspaceStore((s) => s.readDir);
  const [reorder, setReorder] = useState<BusReorderInfo | null>(null);
  const [shuffle, setShuffle] = useState<{ done: number; solved: number; dead: number } | null>(null);
  const [shuffling, setShuffling] = useState(false);

  const clientRef = useRef<SolverClient | null>(null);
  const getClient = () => (clientRef.current ??= new SolverClient());
  const rules = { queueCapacity, lockedQueueSlots: lockedSlots, dockCount: 2, mergeWaveBuses: true };


  const runSolver = async () => {
    setRunning(true);
    setPlaying(false);
    setShuffle(null);
    try {
      const res = await getClient().solve(level, { rules, maxSolutions, maxStates, rollouts: 24, timeBudgetMs: 3000 });
      setReport(res);
      setSolutionIdx(0);
      setStepIdx(0);
    } catch (err) {
      if (err instanceof SolveCancelled) return; // the modal closed (or remounted and started its own run)
      pushToast('error', `Solver lỗi: ${(err as Error).message}`);
    }
    setRunning(false);
  };

  /** Solves the level again with other bus orders the game may choose when Dynamic Difficulty is on. */
  const runShuffleCheck = async () => {
    setShuffling(true);
    const tally = { done: 0, solved: 0, dead: 0 };
    setShuffle({ ...tally });
    try {
      for (let seed = 1; seed <= SHUFFLE_COUNT; seed++) {
        const res = await getClient().solve(shuffleBuses(level, seed), {
          rules,
          maxSolutions: 1,
          maxStates,
          rollouts: 0,
          timeBudgetMs: 3000,
        });
        tally.done++;
        if (res.solvable) tally.solved++;
        else if (res.deadReason !== 'SearchBudgetExceeded') tally.dead++;
        setShuffle({ ...tally });
      }
    } catch (err) {
      if (err instanceof SolveCancelled) return; // the modal closed (or remounted and started its own run)
      pushToast('error', `Solver lỗi: ${(err as Error).message}`);
    }
    setShuffling(false);
  };

  useEffect(() => {
    void runSolver();
    let closed = false;
    loadGameLevelConfigs(readDir)
      .then(({ configs, minBuses }) => !closed && setReorder(findBusReorder(level, configs, minBuses)))
      .catch((err: Error) => !closed && pushToast('warning', err.message));
    return () => {
      closed = true;
      clientRef.current?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeMoves: SimMove[] = useMemo(() => {
    if (!report) return [];
    if (report.solvable && report.solutions[solutionIdx]) {
      return report.solutions[solutionIdx].moves;
    }
    return report.bestAttemptMoves;
  }, [report, solutionIdx]);

  // Precompute states along replay path
  const replayStates: SimState[] = useMemo(() => {
    const start = createSimState(level, {
      queueCapacity,
      lockedQueueSlots: lockedSlots,
      dockCount: 2,
      mergeWaveBuses: true,
    });
    const arr: SimState[] = [start];
    let cur = start;
    for (const mv of activeMoves) {
      cur = applyMove(cur, mv);
      arr.push(cur);
    }
    return arr;
  }, [level, activeMoves, queueCapacity, lockedSlots]);

  const currentState = replayStates[Math.min(stepIdx, replayStates.length - 1)];
  const nextMove = activeMoves[stepIdx];

  // Step map badges for current wave
  const stepBadges = useMemo(() => {
    const map = new Map<number, number[]>();
    if (!showStepMap || !currentState) return map;
    for (let i = stepIdx; i < activeMoves.length; i++) {
      const mv = activeMoves[i];
      if (mv.waveIndex !== currentState.waveIndex) break;
      const ids = mv.blockBId >= 0 ? [mv.blockAId, mv.blockBId] : [mv.blockAId];
      for (const bid of ids) {
        const list = map.get(bid) ?? [];
        if (list.length < 2) list.push(i + 1);
        map.set(bid, list);
      }
    }
    return map;
  }, [showStepMap, activeMoves, stepIdx, currentState]);

  // Playback timer
  useEffect(() => {
    if (!playing) return;
    if (stepIdx >= activeMoves.length) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => setStepIdx((s) => Math.min(s + 1, activeMoves.length)), 750);
    return () => clearTimeout(timer);
  }, [playing, stepIdx, activeMoves.length]);

  // Render preview board
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentState) return;
    const wave = simStateToDataWave(currentState);
    const { columns, rows } = getWaveDimensions(wave);
    const { width: logicalW, height: logicalH } = boardCanvasSize(columns, rows);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(logicalW * dpr);
    canvas.height = Math.round(logicalH * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, logicalW, logicalH);
    renderBoard(ctx, {
      wave,
      station: stationFromSim(currentState),
      showIds: true,
      showCoords: false,
      showOverlays: true,
      showKeyLinks: true,
      stepBadges,
      highlightBlockIds: nextMove
        ? new Set(nextMove.blockBId >= 0 ? [nextMove.blockAId, nextMove.blockBId] : [nextMove.blockAId])
        : undefined,
      activeMoveOverlay: nextMove ?? null,
    });
    ctx.restore();
  }, [currentState, stepBadges, nextMove]);

  const tierColor =
    report?.difficulty.tier === 'Easy'
      ? 'bg-[#30D158]/20 text-[#30D158]'
      : report?.difficulty.tier === 'Normal'
        ? 'bg-[#0A84FF]/20 text-[#66B2FF]'
        : report?.difficulty.tier === 'Hard'
          ? 'bg-[#FFD60A]/20 text-[#FFD60A]'
          : 'bg-[#FF453A]/20 text-[#FF6961]';

  return (
    <Modal
      title={`Giải & Hướng dẫn chơi — Level ${level.LevelId}`}
      subtitle="Multi-Solution Solver, Choke-points, Độ khó Monte Carlo & Hướng dẫn từng bước (Step-by-Step Replay)"
      onClose={onClose}
      widthClass="max-w-6xl"
    >
      {/* Top Controls & Summary */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#14161D] p-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-[#A1A8B8]">
            <span>Queue Slots:</span>
            <input
              type="number"
              min={3}
              max={8}
              value={queueCapacity}
              onChange={(e) => setSimRules({ queueCapacity: Math.max(3, Number(e.target.value) || 5) })}
              className="w-12 rounded border border-white/15 bg-[#181A21] px-1.5 py-0.5 text-center text-white"
            />
          </label>
          <label className="flex items-center gap-1.5 text-[#A1A8B8]">
            <span>Locked:</span>
            <input
              type="number"
              min={0}
              max={4}
              value={lockedSlots}
              onChange={(e) => setSimRules({ lockedQueueSlots: Math.max(0, Number(e.target.value) || 0) })}
              className="w-12 rounded border border-white/15 bg-[#181A21] px-1.5 py-0.5 text-center text-white"
            />
          </label>
          <label className="flex items-center gap-1.5 text-[#A1A8B8]">
            <span>Ways:</span>
            <input
              type="number"
              min={1}
              max={5}
              value={maxSolutions}
              onChange={(e) => setMaxSolutions(Math.max(1, Math.min(5, Number(e.target.value) || 3)))}
              className="w-12 rounded border border-white/15 bg-[#181A21] px-1.5 py-0.5 text-center text-white"
            />
          </label>
          <label className="flex items-center gap-1.5 text-[#A1A8B8]">
            <span>Budget:</span>
            <input
              type="number"
              min={500}
              max={20000}
              step={500}
              value={maxStates}
              onChange={(e) => setMaxStates(Math.max(500, Number(e.target.value) || 4500))}
              className="w-16 rounded border border-white/15 bg-[#181A21] px-1.5 py-0.5 text-center text-white"
            />
          </label>
          <button
            onClick={() => void runSolver()}
            disabled={running || shuffling}
            className="flex items-center gap-1.5 rounded-lg bg-[#0A84FF] px-3 py-1.5 font-semibold text-white hover:bg-[#3199FF] disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" /> {running ? 'Đang giải...' : 'Chạy lại Solver'}
          </button>
          <button
            onClick={() => void runShuffleCheck()}
            disabled={running || shuffling}
            title="Độ khó động có thể gọi các xe chưa vào bến theo thứ tự khác. Thử giải lại màn với các thứ tự xe ngẫu nhiên."
            className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#20232D] px-3 py-1.5 font-semibold text-white hover:border-[#0A84FF] disabled:opacity-50"
          >
            <Shuffle className="h-3.5 w-3.5" />{' '}
            {shuffling ? `Đang thử ${shuffle?.done ?? 0}/${SHUFFLE_COUNT}` : `Thử ${SHUFFLE_COUNT} thứ tự xe`}
          </button>
        </div>

        {report && (
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${tierColor}`}>
              {report.solvable ? `✓ Giải được • ${report.difficulty.tier}` : report.deadReason === 'SearchBudgetExceeded' ? '? Chưa tìm thấy lời giải' : `✕ ${report.deadReason ?? 'Unsolvable'}`}
            </span>
            <span className="rounded-lg bg-[#181A21] px-2.5 py-1 text-[#A1A8B8] tabular-nums">
              WinRate: <strong className="text-white">{Math.round(report.difficulty.winRate * 100)}%</strong>
            </span>
            <span className="rounded-lg bg-[#181A21] px-2.5 py-1 text-[#A1A8B8] tabular-nums">
              Peak Q: <strong className="text-white">{report.difficulty.peakQueue}/{queueCapacity}</strong>
            </span>
            <span className="rounded-lg bg-[#181A21] px-2.5 py-1 text-[#A1A8B8] tabular-nums">
              {report.statesExplored} states • {report.solveTimeMs}ms
            </span>
          </div>
        )}
      </div>

      {report && !report.solvable && report.deadDetail && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-[#FF453A]/40 bg-[#FF453A]/10 px-3.5 py-2.5 text-xs text-[#FF9B95]">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#FF453A]" />
          <span>
            <strong>Chẩn đoán kẹt ({report.deadReason}):</strong> {report.deadDetail}
          </span>
        </div>
      )}

      {(reorder || shuffle) && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-[#FFD60A]/40 bg-[#FFD60A]/10 px-3.5 py-2.5 text-xs text-[#FFE27A]">
          <Shuffle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFD60A]" />
          <div className="space-y-1">
            {reorder && (
              <div>
                <strong>Thứ tự xe có thể đổi khi chơi:</strong> màn có {reorder.busCount} xe và đang bật isDynamicDiff trong{' '}
                {reorder.configs.join(', ')}. Khi remote busDdaMode = 2, lời giải bên dưới chỉ đúng với thứ tự xe gốc.
              </div>
            )}
            {shuffle && shuffle.done > 0 && (
              <div>
                <strong>Thử đổi thứ tự xe:</strong> giải được {shuffle.solved}/{shuffle.done}
                {shuffle.dead > 0 && `, chắc chắn kẹt ${shuffle.dead}`}
                {shuffle.done - shuffle.solved - shuffle.dead > 0 &&
                  `, chưa tìm thấy lời giải ${shuffle.done - shuffle.solved - shuffle.dead}`}
                . Thứ tự được xáo ngẫu nhiên, không theo bậc độ khó của game.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main 2-column body: Live Board Replay + Step-by-Step Guide */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Board + Docks + Waiting Queue + Playback */}
        <div className="flex flex-col items-center rounded-xl border border-white/10 bg-[#0B0D12] p-3 lg:col-span-7">
          <div className="mb-2 flex w-full items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-white">
                Bước {stepIdx} / {activeMoves.length}
              </span>
              {currentState && (
                <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] text-[#A1A8B8]">
                  Wave {currentState.waveIndex + 1}/{currentState.waves.length}
                </span>
              )}
            </div>
            <label className="flex items-center gap-1.5 text-[11px] text-[#A1A8B8]">
              <input
                type="checkbox"
                checked={showStepMap}
                onChange={(e) => setShowStepMap(e.target.checked)}
              />
              <MapPin className="h-3 w-3 text-[#30D158]" />
              <span>Hiện số bước trên khối</span>
            </label>
          </div>

          {/* Current Step Clear Instruction Banner */}
          {nextMove && (
            <div className="mb-2 flex w-full items-center justify-between rounded-lg border border-[#30D158]/35 bg-[#30D158]/10 px-3 py-1.5 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className="inline-block h-3.5 w-3.5 rounded border border-black/40"
                  style={{ backgroundColor: getColorHex(nextMove.colorId) }}
                />
                {nextMove.blockBId >= 0 ? (
                  <span className="text-[#E9FFF0]">
                    <strong className="text-[#5EE883]">Kéo ID {nextMove.moveBlockId}</strong> → ({nextMove.targetX},
                    {nextMove.targetY}) ghép với{' '}
                    <strong className="text-[#FFD60A]">
                      ID {nextMove.blockAId === nextMove.moveBlockId ? nextMove.blockBId : nextMove.blockAId}
                    </strong>{' '}
                    ({getColorName(nextMove.colorId)})
                  </span>
                ) : (
                  <span className="text-[#D4EAFF]">
                    <strong className="text-[#66B2FF]">Trượt ID {nextMove.moveBlockId}</strong> → ({nextMove.targetX},
                    {nextMove.targetY}) mở đường
                  </span>
                )}
              </div>
              {nextMove.spawnedCount > 0 && (
                <span className="font-mono-num text-[11px] font-bold text-[#5EE883]">+{nextMove.spawnedCount} khách</span>
              )}
            </div>
          )}

          <div className="board-stage flex max-h-[56vh] w-full items-center justify-center overflow-auto rounded-xl">
            <canvas ref={canvasRef} className="max-h-[55vh] w-auto object-contain" />
          </div>

          {/* Live Docks & Waiting Queue Bar */}
          {currentState && <SimHudBar state={currentState} />}

          {/* Replay Playback Controls */}
          <div className="mt-3 flex items-center gap-2">
            <button
              onClick={() => {
                setPlaying(false);
                setStepIdx(0);
              }}
              className="rounded-lg border border-white/10 bg-[#181A21] p-2 text-[#D0D6E4] hover:text-white"
            >
              <SkipBack className="h-4 w-4" />
            </button>
            <button
              onClick={() => {
                setPlaying(false);
                setStepIdx((s) => Math.max(0, s - 1));
              }}
              className="rounded-lg border border-white/10 bg-[#181A21] p-2 text-[#D0D6E4] hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => {
                if (stepIdx >= activeMoves.length) setStepIdx(0);
                setPlaying((p) => !p);
              }}
              className="flex items-center gap-1.5 rounded-lg bg-[#0A84FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3199FF]"
            >
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span>{playing ? 'Tạm dừng' : 'Phát hướng dẫn'}</span>
            </button>
            <button
              onClick={() => {
                setPlaying(false);
                setStepIdx((s) => Math.min(activeMoves.length, s + 1));
              }}
              className="rounded-lg border border-white/10 bg-[#181A21] p-2 text-[#D0D6E4] hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              onClick={() => {
                setPlaying(false);
                setStepIdx(activeMoves.length);
              }}
              className="rounded-lg border border-white/10 bg-[#181A21] p-2 text-[#D0D6E4] hover:text-white"
            >
              <SkipForward className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Right: Multi-Solution selector, Choke Points & Step-by-Step Guide */}
        <div className="flex flex-col gap-3 lg:col-span-5">
          {report && report.solutions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {report.solutions.map((sol, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setSolutionIdx(idx);
                    setStepIdx(0);
                    setPlaying(false);
                  }}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    idx === solutionIdx
                      ? 'border-[#0A84FF] bg-[#0A84FF]/20 text-white'
                      : 'border-white/10 bg-[#14161D] text-[#A1A8B8] hover:text-white'
                  }`}
                >
                  Cách #{idx + 1} ({sol.steps} bước • {sol.strategyTag})
                </button>
              ))}
            </div>
          )}

          {report && report.chokePoints.length > 0 && (
            <div className="rounded-xl border border-[#FFD60A]/30 bg-[#FFD60A]/10 p-2.5 text-[11px] text-[#FFE67C]">
              <strong>Choke-points ({report.chokePoints.length} bước bắt buộc):</strong>{' '}
              {report.chokePoints.map((c) => `#${c.stepIndex + 1}`).join(', ')}
            </div>
          )}

          <div className="flex-1 overflow-y-auto rounded-xl border border-white/10 bg-[#14161D] p-2" style={{ maxHeight: 420 }}>
            <div className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-[#6E7689]">
              Hướng dẫn giải từng bước (bấm để nhảy)
            </div>
            <div className="space-y-1">
              {activeMoves.map((mv, idx) => {
                const hex = getColorHex(mv.colorId);
                const isCurrent = idx === stepIdx;
                const isDone = idx < stepIdx;
                const isChoke = report?.chokePoints.some((c) => c.stepIndex === idx);
                return (
                  <button
                    key={idx}
                    onClick={() => {
                      setPlaying(false);
                      setStepIdx(idx);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                      isCurrent
                        ? 'border-[#30D158] bg-[#30D158]/15 text-white'
                        : isDone
                          ? 'border-transparent bg-white/5 text-[#6E7689]'
                          : 'border-white/5 bg-[#181A21] text-[#D0D6E4] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-6 font-mono text-[11px] font-bold">#{idx + 1}</span>
                      <span
                        className="inline-block h-3.5 w-3.5 rounded border border-black/40"
                        style={{ backgroundColor: hex }}
                      />
                      <span>
                        {mv.blockBId >= 0 ? (
                          <>
                            Ghép <strong>ID {mv.blockAId}</strong> + <strong>ID {mv.blockBId}</strong>{' '}
                            <span className="text-[#A1A8B8]">({getColorName(mv.colorId)})</span>
                          </>
                        ) : (
                          <>
                            Trượt <strong>ID {mv.blockAId}</strong> → ({mv.targetX},{mv.targetY}){' '}
                            <span className="text-[#A1A8B8]">(mở đường)</span>
                          </>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px]">
                      {isChoke && (
                        <span className="rounded bg-[#FFD60A]/20 px-1.5 py-0.5 font-bold text-[#FFD60A]">
                          Bắt buộc
                        </span>
                      )}
                      <span className="tabular-nums text-[#A1A8B8]">+{mv.spawnedCount}</span>
                    </div>
                  </button>
                );
              })}
              {report?.solvable && (
                <button
                  onClick={() => setStepIdx(activeMoves.length)}
                  className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                    stepIdx === activeMoves.length
                      ? 'border-[#30D158] bg-[#30D158]/20 text-[#30D158]'
                      : 'border-white/10 bg-[#181A21] text-[#30D158]'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" /> Hoàn thành Level (Win)
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};

export const SimHudBar: React.FC<{ state: SimState }> = ({ state }) => (
  <div className="mt-3 flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#14161D] px-3 py-2 text-xs">
    {/* Docks */}
    <div className="flex items-center gap-2">
      <span className="text-[10px] font-semibold uppercase text-[#6E7689]">Bến xe:</span>
      {state.docks.map((bus, i) => {
        if (!bus) {
          return (
            <div key={i} className="rounded-lg border border-dashed border-white/15 px-3 py-1 text-[11px] text-[#6E7689]">
              Trống
            </div>
          );
        }
        const hex = getBusColorHex(bus.colorId);
        return (
          <div
            key={i}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold shadow"
            style={{ backgroundColor: hex, color: getContrastText(hex) }}
          >
            <span>🚌 #{bus.id}</span>
            {bus.seatColorIds.length === bus.capacity ? (
              <span className="flex items-center gap-0.5">
                {bus.seatColorIds.map((sc, si) => (
                  <span
                    key={si}
                    className="inline-block h-2.5 w-2.5 rounded-full border border-black/40"
                    style={{
                      backgroundColor: getColorHex(sc),
                      opacity: bus.seatTaken[si] ? 0.3 : 1,
                    }}
                  />
                ))}
              </span>
            ) : (
              <span className="tabular-nums">
                {bus.seated}/{bus.capacity}
              </span>
            )}
          </div>
        );
      })}
      <span className="text-[11px] text-[#6E7689] tabular-nums">+{state.busQueue.length} xe chờ</span>
    </div>

    {/* Waiting Queue */}
    <div className="flex items-center gap-1.5">
      <span className="text-[10px] font-semibold uppercase text-[#6E7689]">
        Hàng chờ ({state.waitingQueue.length}/{state.openQueueSlots}):
      </span>
      <div className="flex items-center gap-1">
        {Array.from({ length: state.rules.queueCapacity }, (_, i) => {
          const locked = i >= state.openQueueSlots;
          const colorId = state.waitingQueue[i];
          return (
            <div
              key={i}
              className={`flex h-6 w-6 items-center justify-center rounded-md border text-[10px] font-bold ${
                locked ? 'border-white/10 bg-[#090A0E] text-[#6E7689]' : 'border-white/20 bg-[#181A21]'
              }`}
              style={
                colorId
                  ? { backgroundColor: getColorHex(colorId), color: getContrastText(getColorHex(colorId)) }
                  : undefined
              }
            >
              {locked ? '🔒' : colorId ?? ''}
            </div>
          );
        })}
      </div>
    </div>
  </div>
);
