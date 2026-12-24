export interface SimRules {
  queueCapacity: number;
  lockedQueueSlots: number;
  dockCount: number;
  mergeWaveBuses: boolean;
}

export const DEFAULT_SIM_RULES: SimRules = {
  queueCapacity: 5,
  lockedQueueSlots: 0,
  dockCount: 2,
  mergeWaveBuses: true,
};

export interface SimMove {
  waveIndex: number;
  blockAId: number;
  blockBId: number; // -1 if pure reposition/slide move
  moveBlockId: number;
  startX?: number;
  startY?: number;
  targetX: number;
  targetY: number;
  path?: Array<{ x: number; y: number }>; // exact BFS origin path from start -> target
  colorId: number;
  spawnedCount: number;
}

export type DeadLevelReason =
  | 'PassengerBusMismatch'
  | 'NoReachablePair'
  | 'QueueOverflowDeadlock'
  | 'BombUnavoidable'
  | 'SearchBudgetExceeded';

export interface SolutionPath {
  moves: SimMove[];
  steps: number;
  peakQueue: number;
  strategyTag: string;
}

export interface ChokePoint {
  stepIndex: number;
  move: SimMove;
  totalMovesAvailable: number;
}

export type DifficultyTier = 'Easy' | 'Normal' | 'Hard' | 'SuperHard' | 'Unsolvable' | 'Unknown';

export interface DifficultyEstimate {
  tier: DifficultyTier;
  winRate: number; // 0..1
  peakQueue: number;
  avgBranching: number;
  rollouts: number;
  loseBreakdown: {
    queueOverflow: number;
    noMove: number;
    bomb: number;
  };
}

export interface SolveOptions {
  rules?: Partial<SimRules>;
  maxStates?: number;
  maxSolutions?: number;
  rollouts?: number;
  timeBudgetMs?: number;
}

export interface SolveReport {
  solvable: boolean;
  solutions: SolutionPath[];
  chokePoints: ChokePoint[];
  /** SearchBudgetExceeded = limits were hit, which proves nothing; the other reasons mean every known move was tried. */
  deadReason?: DeadLevelReason;
  deadDetail?: string;
  bestAttemptMoves: SimMove[];
  statesExplored: number;
  solveTimeMs: number;
  difficulty: DifficultyEstimate;
}
