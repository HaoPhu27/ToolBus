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
  Loader2,
  MapPin,
  Shuffle,
} from 'lucide-react';
import { Modal } from '@/components/Modal';
import { getColorHex, getColorName } from '@/core/color/ColorManager';
import { BusReorderInfo, findBusReorder } from '@/core/config/LevelConfig';
import { loadGameLevelConfigs } from '@/core/settings/UserSettings';
import { shuffleBuses } from '@/core/solver/busShuffle';
import { SolveCancelled, SolverClient } from '@/core/solver/solverClient';
import {
  applyMove,
  createSimState,
  findPopMoves,
  SimState,
} from '@/core/solver/Simulator';
import { SimMove, SolveReport } from '@/core/solver/types';
import { animateMove, MoveAnimation } from '@/features/play/moveAnimation';
import { SpeedPicker, UpcomingBuses } from '@/features/play/PlayWidgets';
import { SimStage } from '@/features/play/SimStage';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

/** Bus orders tried by the reorder check. */
const SHUFFLE_COUNT = 10;
/** The quick search answers most levels; when it runs out, a long one carries on by itself. */
const QUICK_MS = 3000;
const DEEP = { timeBudgetMs: 40_000, maxStates: 300_000 };
/** Pause on every step during playback, with the coming drag marked on the board. */
const LOOK_MS = 900;

const iconButton = 'ios-btn flex h-10 w-10 items-center justify-center rounded-[11px] disabled:opacity-40';

export const SolverModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const level = useEditorStore((s) => s.level);

  const { queueCapacity, lockedQueueSlots: lockedSlots } = useEditorStore((s) => s.simRules);
  const setSimRules = useEditorStore((s) => s.setSimRules);
  const [maxSolutions, setMaxSolutions] = useState(3);
  const [running, setRunning] = useState(false);
  const [deepening, setDeepening] = useState(false);
  const [report, setReport] = useState<SolveReport | null>(null);

  const [solutionIdx, setSolutionIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showStepMap, setShowStepMap] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [animation, setAnimation] = useState<MoveAnimation | null>(null);
  const [caption, setCaption] = useState<string | null>(null);

  const pushToast = useEditorStore((s) => s.pushToast);
  const readDir = useWorkspaceStore((s) => s.readDir);
  const [reorder, setReorder] = useState<BusReorderInfo | null>(null);
  const [shuffle, setShuffle] = useState<{ done: number; solved: number; dead: number } | null>(null);
  const [shuffling, setShuffling] = useState(false);

  const clientRef = useRef<SolverClient | null>(null);
  const getClient = () => (clientRef.current ??= new SolverClient());
  const rules = { queueCapacity, lockedQueueSlots: lockedSlots, dockCount: 2, mergeWaveBuses: true };

  const goTo = (step: number) => {
    setPlaying(false);
    setAnimation(null);
    setCaption(null);
    setStepIdx(step);
  };

  const runSolver = async () => {
    setRunning(true);
    setShuffle(null);
    const show = (res: SolveReport) => {
      setReport(res);
      setSolutionIdx(0);
      goTo(0);
    };
    try {
      const options = { rules, maxSolutions, rollouts: 24 };
      const quick = await getClient().solve(level, { ...options, maxStates: 6000, timeBudgetMs: QUICK_MS });
      show(quick);
      if (quick.deadReason === 'SearchBudgetExceeded') {
        setDeepening(true);
        show(await getClient().solve(level, { ...options, ...DEEP }));
      }
    } catch (err) {
      if (err instanceof SolveCancelled) return; // the modal closed (or remounted and started its own run)
      pushToast('error', `Solver lỗi: ${(err as Error).message}`);
    }
    setDeepening(false);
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
          maxStates: 6000,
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

  const atEnd = stepIdx >= activeMoves.length;
  const animateStep = () => {
    if (animation || !nextMove || !currentState) return;
    setAnimation(animateMove(currentState, nextMove));
  };

  // Playback: look at the marked drag, watch it happen, go on to the next one
  useEffect(() => {
    if (!playing || animation) return;
    if (atEnd) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(animateStep, LOOK_MS / speed);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, animation, stepIdx, atEnd, speed]);

  const finishStep = () => {
    setAnimation(null);
    setCaption(null);
    setStepIdx((s) => Math.min(s + 1, activeMoves.length));
  };

  const togglePlay = () => {
    if (atEnd) setStepIdx(0);
    setPlaying((p) => !p);
  };
  const next = () => {
    setPlaying(false);
    if (animation) finishStep(); // pressing again skips the rest of the movement
    else animateStep();
  };
  const back = () => goTo(animation ? stepIdx : Math.max(0, stepIdx - 1));

  const keysRef = useRef({ togglePlay, next, back });
  keysRef.current = { togglePlay, next, back };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) return;
      if (e.key === ' ') keysRef.current.togglePlay();
      else if (e.key === 'ArrowRight') keysRef.current.next();
      else if (e.key === 'ArrowLeft') keysRef.current.back();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** Steps where only one pair could pop at all. */
  const forced = useMemo(
    () => new Set(activeMoves.flatMap((mv, i) => (mv.blockBId >= 0 && findPopMoves(replayStates[i]).length === 1 ? [i] : []))),
    [activeMoves, replayStates],
  );
  const highlight = useMemo(
    () => (nextMove ? new Set(nextMove.blockBId >= 0 ? [nextMove.blockAId, nextMove.blockBId] : [nextMove.blockAId]) : undefined),
    [nextMove],
  );

  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest' });
  }, [stepIdx]);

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
      subtitle="Mỗi bước chỉ kéo một khối. Phím cách: phát / dừng, ← →: lùi / tới từng bước."
      onClose={onClose}
      widthClass="max-w-6xl"
    >
      {/* Top Controls & Summary */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#14161D] p-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-[#A1A8B8]">
            <span>Ô hàng chờ:</span>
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
            <span>Ô khoá:</span>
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
            <span>Số cách giải:</span>
            <input
              type="number"
              min={1}
              max={5}
              value={maxSolutions}
              onChange={(e) => setMaxSolutions(Math.max(1, Math.min(5, Number(e.target.value) || 3)))}
              className="w-12 rounded border border-white/15 bg-[#181A21] px-1.5 py-0.5 text-center text-white"
            />
          </label>
          <button
            onClick={() => void runSolver()}
            disabled={running || shuffling}
            className="flex items-center gap-1.5 rounded-lg bg-[#0A84FF] px-3 py-1.5 font-semibold text-white hover:bg-[#3199FF] disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" /> {deepening ? 'Đang tìm sâu hơn…' : running ? 'Đang giải…' : 'Giải lại'}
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
              {report.solvable ? `✓ Giải được • ${report.difficulty.tier}` : deepening ? 'Màn khó, đang tìm sâu hơn…' : report.deadReason === 'SearchBudgetExceeded' ? '? Chưa tìm thấy lời giải' : `✕ ${report.deadReason ?? 'Unsolvable'}`}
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

      {report && !report.solvable && !deepening && report.deadDetail && (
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
        {/* Left: board with animated steps */}
        <div className="flex min-w-0 flex-col gap-2 lg:col-span-7">
          <div className="flex items-center justify-between gap-3 text-[13px]">
            <span className="font-semibold text-white">
              {report && !report.solvable && activeMoves.length > 0 ? 'Đi được xa nhất: ' : ''}
              Bước {Math.min(stepIdx + (animation ? 1 : 0), activeMoves.length)} / {activeMoves.length}
              {currentState && currentState.waves.length > 1 && (
                <span className="ml-2 font-normal text-[#9AA3B8]">
                  Wave {currentState.waveIndex + 1}/{currentState.waves.length}
                </span>
              )}
            </span>
            <label className="flex cursor-pointer items-center gap-1.5 text-[12.5px] text-[#C4C9D6]">
              <input type="checkbox" checked={showStepMap} onChange={(e) => setShowStepMap(e.target.checked)} />
              <MapPin className="h-3.5 w-3.5 text-[#30D158]" />
              Số bước trên khối
            </label>
          </div>

          <div
            className="inset-track flex min-h-11 items-center gap-2.5 rounded-[11px] px-3 py-2 text-[14px] font-semibold text-white"
            aria-live="polite"
          >
            {running && !report && <Loader2 className="h-4 w-4 animate-spin" />}
            {nextMove && <span className="h-5 w-5 shrink-0 rounded" style={{ backgroundColor: getColorHex(nextMove.colorId) }} />}
            <span>
              {caption ??
                (nextMove
                  ? nextMove.blockBId >= 0
                    ? `Kéo khối #${nextMove.moveBlockId} tới cạnh khối #${nextMove.blockAId === nextMove.moveBlockId ? nextMove.blockBId : nextMove.blockAId}`
                    : `Dời khối #${nextMove.moveBlockId} để mở đường`
                  : report
                    ? report.solvable
                      ? 'Xong, thắng màn!'
                      : activeMoves.length > 0
                        ? 'Kẹt ở đây'
                        : 'Không có bước nào để xem'
                    : 'Đang tìm lời giải…')}
            </span>
          </div>

          {currentState && (
            <SimStage
              className="h-[50vh] min-h-[300px]"
              state={currentState}
              animation={animation}
              speed={speed}
              onFinished={finishStep}
              onCaption={setCaption}
              highlightBlockIds={highlight}
              stepBadges={stepBadges}
              nextMove={nextMove}
            />
          )}
          {currentState && <UpcomingBuses state={currentState} />}

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button type="button" title="Về đầu" onClick={() => goTo(0)} className={iconButton}>
              <SkipBack className="h-4 w-4" />
            </button>
            <button type="button" title="Lùi một bước (←)" onClick={back} className={iconButton}>
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              disabled={activeMoves.length === 0}
              className="ios-btn-primary flex h-10 min-w-[118px] items-center justify-center gap-2 rounded-[11px] px-4 text-[14px] font-bold disabled:opacity-40"
            >
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {playing ? 'Tạm dừng' : atEnd && activeMoves.length > 0 ? 'Xem lại' : 'Phát'}
            </button>
            <button type="button" title="Đi một bước (→)" onClick={next} disabled={atEnd} className={iconButton}>
              <ChevronRight className="h-5 w-5" />
            </button>
            <button type="button" title="Tới cuối" onClick={() => goTo(activeMoves.length)} className={iconButton}>
              <SkipForward className="h-4 w-4" />
            </button>
            <SpeedPicker value={speed} onChange={setSpeed} />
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
                    goTo(0);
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

          <div ref={listRef} className="flex-1 overflow-y-auto rounded-xl border border-white/10 bg-[#14161D] p-2" style={{ maxHeight: '64vh' }}>
            <div className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-[#6E7689]">
              Từng bước (bấm để nhảy tới)
            </div>
            <div className="space-y-1">
              {activeMoves.map((mv, idx) => {
                const hex = getColorHex(mv.colorId);
                const isCurrent = idx === stepIdx;
                const isDone = idx < stepIdx;
                return (
                  <button
                    key={idx}
                    aria-current={isCurrent ? 'step' : undefined}
                    onClick={() => goTo(idx)}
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
                      {forced.has(idx) && (
                        <span
                          title="Lúc này chỉ có một cặp nổ được"
                          className="rounded bg-[#FFD60A]/20 px-1.5 py-0.5 font-bold text-[#FFD60A]"
                        >
                          Chỉ 1 cặp
                        </span>
                      )}
                      <span className="tabular-nums text-[#A1A8B8]">+{mv.spawnedCount}</span>
                    </div>
                  </button>
                );
              })}
              {report?.solvable && (
                <button
                  onClick={() => goTo(activeMoves.length)}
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
