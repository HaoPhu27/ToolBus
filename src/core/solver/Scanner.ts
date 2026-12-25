/**
 * Multi-Solution Best-First Solver, Choke-Point Detector, Monte Carlo Difficulty Estimator,
 * Deadlock Diagnoser, and Live Hint Provider for BusPopGame.
 */
import { getColorName } from '../color/ColorManager';
import { DataLevel } from '../level/DataLevel';
import { computePassengerBalance } from '../validator/LevelValidator';
import {
  applyMove,
  createSimState,
  findPopMoves,
  findSlideMoves,
  findStuckBuses,
  hashSimState,
  SimState,
} from './Simulator';
import { mulberry32 } from './random';
import {
  DeadLevelReason,
  DifficultyEstimate,
  DifficultyTier,
  PlayPlan,
  SimMove,
  SolutionPath,
  SolveOptions,
  SolveReport,
} from './types';

interface SearchNode {
  state: SimState;
  moves: SimMove[];
  score: number;
  /** Reposition moves in a row without a pop. */
  idleSlides: number;
}

interface SearchPass {
  /** States kept after each pop. */
  width: number;
  /** Reposition moves tried per state, in total and per block; other reachable resting spots are skipped. */
  slides: number;
  slidesPerBlock: number;
  /** Also look for repositions while plenty of pairs can pop anyway. */
  alwaysSlide: boolean;
}

/** Passes tried in turn: narrow ones find easy solutions fast, the last ones handle tight levels. */
const PASSES: readonly SearchPass[] = [
  ...[4, 16, 60, 200].map((width) => ({ width, slides: 14, slidesPerBlock: 3, alwaysSlide: false })),
  { width: 60, slides: 40, slidesPerBlock: 6, alwaysSlide: true },
  { width: 600, slides: 14, slidesPerBlock: 3, alwaysSlide: false },
  { width: 400, slides: 80, slidesPerBlock: 12, alwaysSlide: true },
];
/** Longest run of reposition moves tried while no pair can pop at all. */
const MAX_IDLE_SLIDES = 3;

function scoreState(state: SimState): number {
  let score = state.waveIndex * 400;
  for (const w of state.waves) score -= w.blocks.length * 25;

  // A waiting passenger costs more the later a bus of its color arrives
  const upcoming = [...state.docks.filter((d) => d !== null), ...state.busQueue];
  const freeSeats = upcoming.map((b) => b.capacity - b.seated);
  for (const colorId of state.waitingQueue) {
    const at = upcoming.findIndex(
      (b, i) => freeSeats[i] > 0 && (b.seatColorIds.length === b.capacity ? b.seatColorIds.includes(colorId) : b.colorId === colorId),
    );
    if (at >= 0) freeSeats[at] -= 1;
    score -= 14 + 7 * Math.min(8, at < 0 ? 8 : at);
  }
  const freeSlots = state.openQueueSlots - state.waitingQueue.length;
  if (freeSlots <= 1) score -= 60;

  // Prefer finishing the docked buses, so the next ones can come in
  for (const d of state.docks) if (d) score += (d.seated / d.capacity) * 30;

  for (const b of state.waves[state.waveIndex].blocks) if (b.bomb > 0 && b.bomb <= 2) score -= 50;
  return score;
}

/** Nearest resting spots, a few per block, so one very mobile block does not crowd out the others. */
function pickSlides(state: SimState, pass: SearchPass): { slides: SimMove[]; cut: boolean } {
  const all = findSlideMoves(state);
  const perBlock = new Map<number, number>();
  const slides: SimMove[] = [];
  for (const mv of all) {
    const n = perBlock.get(mv.moveBlockId) ?? 0;
    if (n >= pass.slidesPerBlock) continue;
    perBlock.set(mv.moveBlockId, n + 1);
    slides.push(mv);
    if (slides.length >= pass.slides) break;
  }
  return { slides, cut: slides.length < all.length };
}

interface SearchResult {
  won: boolean;
  moves: SimMove[];
  peakQueue: number;
  statesExplored: number;
  bestAttempt: SimMove[];
  sawOverflow: boolean;
  sawBomb: boolean;
  /** Every move the solver knows about was tried; false when time, state or beam limits cut the search short. */
  exhausted: boolean;
  avgBranching: number;
}

function searchSingleSolution(
  startState: SimState,
  maxStates: number,
  timeBudgetMs: number,
  penalizedFirstPairs?: Set<string>,
): SearchResult {
  const deadline = performance.now() + timeBudgetMs;
  const res: SearchResult = {
    won: false,
    moves: [],
    peakQueue: startState.peakQueue,
    statesExplored: 0,
    bestAttempt: [],
    sawOverflow: false,
    sawBomb: false,
    exhausted: false,
    avgBranching: 0,
  };
  let totalBranches = 0;
  let fewestBlocks = Infinity;
  const finish = () => {
    res.avgBranching = totalBranches / Math.max(1, res.statesExplored);
    return res;
  };

  for (const pass of PASSES) {
    let cut = false;
    let layer: SearchNode[] = [{ state: startState, moves: [], score: 0, idleSlides: 0 }];
    const visited = new Set<string>([hashSimState(startState)]);

    while (layer.length > 0) {
      const nextLayer: SearchNode[] = [];
      for (const node of layer) {
        if (res.statesExplored >= maxStates || performance.now() > deadline) return finish();
        res.statesExplored++;

        const blocksLeft = node.state.waves.reduce((sum, w) => sum + w.blocks.length, 0);
        if (blocksLeft < fewestBlocks) {
          fewestBlocks = blocksLeft;
          res.bestAttempt = node.moves;
        }

        const pops = findPopMoves(node.state);
        totalBranches += pops.length;
        const docked = new Set(node.state.docks.map((d) => d?.colorId));
        const pairOf = (m: SimMove) => `${m.blockAId}:${m.blockBId}`;

        const addChild = (nextState: SimState, moves: SimMove[], idleSlides: number): boolean => {
          if (nextState.status === 'won') {
            res.won = true;
            res.moves = moves;
            res.bestAttempt = moves;
            res.peakQueue = nextState.peakQueue;
            return true;
          }
          if (nextState.status === 'lost') {
            if (nextState.loseReason === 'QueueOverflow') res.sawOverflow = true;
            else if (nextState.loseReason === 'Bomb') res.sawBomb = true;
            return false;
          }
          const h = hashSimState(nextState);
          if (visited.has(h)) return false;
          visited.add(h);
          let score = scoreState(nextState) - idleSlides * 10;
          if (node.moves.length === 0 && penalizedFirstPairs?.has(pairOf(moves[0]))) score -= 500;
          nextLayer.push({ state: nextState, moves, score, idleSlides });
          return false;
        };

        for (const mv of pops) {
          if (addChild(applyMove(node.state, mv), [...node.moves, mv], 0)) return finish();
        }

        // One layer = one pop. A reposition is only worth keeping when it opens a pair that was out of reach;
        // plain repositioning is kept only while nothing can pop at all.
        if (!pass.alwaysSlide && pops.length > 3 && pops.some((m) => docked.has(m.colorId))) {
          cut = true;
          continue;
        }
        const picked = pickSlides(node.state, pass);
        if (picked.cut) cut = true;
        const known = new Set(pops.map(pairOf));
        for (const slide of picked.slides) {
          const slid = applyMove(node.state, slide);
          let opened = false;
          for (const mv of findPopMoves(slid)) {
            if (known.has(pairOf(mv))) continue;
            opened = true;
            if (addChild(applyMove(slid, mv), [...node.moves, slide, mv], 0)) return finish();
          }
          if (opened) continue;
          if (pops.length === 0 && node.idleSlides < MAX_IDLE_SLIDES) {
            addChild(slid, [...node.moves, slide], node.idleSlides + 1);
          } else {
            cut = true;
          }
        }
      }
      nextLayer.sort((a, b) => b.score - a.score);
      if (nextLayer.length > pass.width) {
        nextLayer.length = pass.width;
        cut = true;
      }
      layer = nextLayer;
    }
    if (!cut) {
      res.exhausted = true;
      return finish();
    }
  }
  return finish();
}

function runMonteCarloDifficulty(
  level: DataLevel,
  rules: SolveOptions['rules'],
  rollouts: number,
  solvable: boolean,
  unsolvedTier: DifficultyTier,
  solutionPeakQueue: number,
  avgBranching: number,
): DifficultyEstimate {
  if (!solvable) {
    return {
      tier: unsolvedTier,
      winRate: 0,
      peakQueue: solutionPeakQueue,
      avgBranching,
      rollouts: 0,
      loseBreakdown: { queueOverflow: 0, noMove: 0, bomb: 0 },
    };
  }

  // Seeded, so the same level always gets the same tier
  const random = mulberry32(level.LevelId);
  let wins = 0;
  let queueOverflow = 0;
  let noMove = 0;
  let bomb = 0;

  for (let r = 0; r < rollouts; r++) {
    let cur = createSimState(level, rules);
    for (let step = 0; step < 120 && cur.status === 'playing'; step++) {
      let moves = findPopMoves(cur);
      if (moves.length === 0) {
        moves = findSlideMoves(cur);
        if (moves.length === 0) {
          cur.status = 'lost';
          cur.loseReason = 'NoMove';
          break;
        }
      }
      // Casual player heuristic: 75% pick move matching a docked bus, 25% random
      const dockedColors = new Set(cur.docks.filter(Boolean).map((d) => d!.colorId));
      const matching = moves.filter((m) => dockedColors.has(m.colorId));
      const pool = matching.length > 0 && random() < 0.78 ? matching : moves;
      const chosen = pool[Math.floor(random() * pool.length)];
      cur = applyMove(cur, chosen);
    }
    if (cur.status === 'won') wins++;
    else if (cur.loseReason === 'QueueOverflow') queueOverflow++;
    else if (cur.loseReason === 'Bomb') bomb++;
    else noMove++;
  }

  const winRate = rollouts > 0 ? wins / rollouts : 0;
  let tier: DifficultyTier = 'Normal';
  if (winRate >= 0.7) tier = 'Easy';
  else if (winRate >= 0.35) tier = 'Normal';
  else if (winRate >= 0.12) tier = 'Hard';
  else tier = 'SuperHard';

  return {
    tier,
    winRate,
    peakQueue: solutionPeakQueue,
    avgBranching: Number(avgBranching.toFixed(2)),
    rollouts,
    loseBreakdown: { queueOverflow, noMove, bomb },
  };
}

/** Replays `moves`, re-aiming each one at the current board; null when one is no longer possible or the end is not a win. */
function replayToWin(start: SimState, moves: readonly SimMove[]): SimMove[] | null {
  const played: SimMove[] = [];
  let cur = start;
  for (const mv of moves) {
    const found =
      mv.blockBId >= 0
        ? findPopMoves(cur).find((m) => m.blockAId === mv.blockAId && m.blockBId === mv.blockBId)
        : findSlideMoves(cur).find((m) => m.moveBlockId === mv.moveBlockId && m.targetX === mv.targetX && m.targetY === mv.targetY);
    if (!found) return null;
    played.push(found);
    cur = applyMove(cur, found);
  }
  return cur.status === 'won' ? played : null;
}

/** Drops every reposition move the solution can do without, so a guide shows only drags that matter. */
function dropNeedlessSlides(start: SimState, moves: SimMove[]): SimMove[] {
  let best = moves;
  for (let i = best.length - 1; i >= 0; i--) {
    if (best[i].blockBId >= 0) continue;
    best = replayToWin(start, best.filter((_, k) => k !== i)) ?? best;
  }
  return best;
}

export function solveLevel(level: DataLevel, opts: SolveOptions = {}): SolveReport {
  const t0 = performance.now();
  const maxStates = opts.maxStates ?? 4500;
  const maxSolutions = opts.maxSolutions ?? 3;
  const rollouts = opts.rollouts ?? 24;
  const timeBudgetMs = opts.timeBudgetMs ?? 2500;

  const startState = createSimState(level, opts.rules);
  const unsolvable = (deadReason: DeadLevelReason, deadDetail: string): SolveReport => ({
    solvable: false,
    solutions: [],
    deadReason,
    deadDetail,
    bestAttemptMoves: [],
    statesExplored: 0,
    solveTimeMs: Math.round(performance.now() - t0),
    difficulty: {
      tier: 'Unsolvable',
      winRate: 0,
      peakQueue: 0,
      avgBranching: 0,
      rollouts: 0,
      loseBreakdown: { queueOverflow: 0, noMove: 0, bomb: 0 },
    },
  });

  // Spare seats do no harm: the game is won once nobody is left waiting
  const short = computePassengerBalance(level).rows.find((row) => row.totalPassengers > row.busSeats);
  if (short) {
    return unsolvable(
      'PassengerBusMismatch',
      `Màu ${getColorName(short.colorId)} có ${short.totalPassengers} khách nhưng chỉ có ${short.busSeats} ghế, nên luôn còn khách không có xe.`,
    );
  }
  const stuck = findStuckBuses(startState);
  if (stuck) {
    const buses = stuck.docks.map((d) => getColorName(d.colorId)).join(' và ');
    const people = [...stuck.waiting.keys()].map(getColorName).join(', ');
    return unsolvable(
      'BusesNeverFill',
      `Xe ${buses} đứng ở bến mà không bao giờ đủ khách, nên xe phía sau không vào được để đón khách ${people}. Hãy đổi thứ tự hoặc số ghế của xe.`,
    );
  }

  const solutions: SolutionPath[] = [];
  const penalizedFirstPairs = new Set<string>();
  let totalStates = 0;
  let bestAttempt: SimMove[] = [];
  let lastSearch: ReturnType<typeof searchSingleSolution> | null = null;

  for (let s = 0; s < maxSolutions; s++) {
    const budget = s === 0 ? maxStates : Math.floor(maxStates * 0.45);
    const res = searchSingleSolution(startState, budget, timeBudgetMs / (s + 1), penalizedFirstPairs);
    totalStates += res.statesExplored;
    if (res.bestAttempt.length > bestAttempt.length) bestAttempt = res.bestAttempt;
    lastSearch = res;

    if (!res.won) break;
    if (res.moves.length > 0) penalizedFirstPairs.add(`${res.moves[0].blockAId}:${res.moves[0].blockBId}`);
    res.moves = dropNeedlessSlides(startState, res.moves);

    const sig = res.moves.map((m) => `${m.blockAId}:${m.blockBId}`).join('>');
    if (!solutions.some((ex) => ex.moves.map((m) => `${m.blockAId}:${m.blockBId}`).join('>') === sig)) {
      solutions.push({
        moves: res.moves,
        steps: res.moves.length,
        peakQueue: res.peakQueue,
        strategyTag:
          res.peakQueue <= 1
            ? 'Clean Flow'
            : res.peakQueue >= startState.openQueueSlots - 1
              ? 'Tight Queue'
              : 'Balanced',
      });
    }
  }
  solutions.sort((a, b) => a.steps - b.steps || a.peakQueue - b.peakQueue);

  const solvable = solutions.length > 0;
  let deadReason: DeadLevelReason | undefined;
  let deadDetail: string | undefined;

  if (!solvable && lastSearch) {
    const obstacle = lastSearch.sawOverflow
      ? 'hàng chờ tràn khách'
      : lastSearch.sawBomb
        ? 'bom nổ'
        : 'hết cặp ghép được';
    if (!lastSearch.exhausted) {
      deadReason = 'SearchBudgetExceeded';
      deadDetail = `Đã duyệt ${totalStates} trạng thái mà chưa thấy lời giải (đi xa nhất ${bestAttempt.length} bước, hay kẹt vì ${obstacle}). Màn vẫn có thể giải được: hãy tăng Max States hoặc chơi thử.`;
    } else if (lastSearch.sawOverflow) {
      deadReason = 'QueueOverflowDeadlock';
      deadDetail = 'Đã thử hết các nước: hàng chờ luôn tràn khách (không khớp màu xe ở bến).';
    } else if (lastSearch.sawBomb) {
      deadReason = 'BombUnavoidable';
      deadDetail = 'Đã thử hết các nước: bom luôn nổ trước khi giải xong bàn.';
    } else {
      deadReason = 'NoReachablePair';
      deadDetail = `Đã thử hết các nước: kẹt bàn, không còn cặp ghép hợp lệ sau ${bestAttempt.length} bước.`;
    }
  }

  const difficulty = runMonteCarloDifficulty(
    level,
    opts.rules,
    rollouts,
    solvable,
    deadReason === 'SearchBudgetExceeded' ? 'Unknown' : 'Unsolvable',
    solutions[0]?.peakQueue ?? 0,
    lastSearch?.avgBranching ?? 0,
  );

  return {
    solvable,
    solutions,
    deadReason,
    deadDetail,
    bestAttemptMoves: bestAttempt,
    statesExplored: totalStates,
    solveTimeMs: Math.round(performance.now() - t0),
    difficulty,
  };
}

/** The rest of a solution from any point of a game, or proof that there is none left. */
export function planFrom(state: SimState, timeBudgetMs: number): PlayPlan {
  if (findStuckBuses(state)) return { outcome: 'dead', moves: [] };
  const res = searchSingleSolution(state, 100_000, timeBudgetMs);
  if (res.won) return { outcome: 'solvable', moves: dropNeedlessSlides(state, res.moves) };
  return { outcome: res.exhausted ? 'dead' : 'unknown', moves: res.bestAttempt };
}
