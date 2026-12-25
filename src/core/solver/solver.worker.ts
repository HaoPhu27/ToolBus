import { DataLevel } from '../level/DataLevel';
import { planFrom, solveLevel } from './Scanner';
import { SimState } from './Simulator';
import { PlayPlan, SolveOptions, SolveReport } from './types';

export type SolverJob =
  | { kind: 'solve'; level: DataLevel; options: SolveOptions }
  | { kind: 'plan'; state: SimState; timeBudgetMs: number };

export type SolverReply = { id: number; result: SolveReport | PlayPlan } | { id: number; error: string };

self.onmessage = (e: MessageEvent<{ id: number; job: SolverJob }>) => {
  const { id, job } = e.data;
  try {
    const result = job.kind === 'solve' ? solveLevel(job.level, job.options) : planFrom(job.state, job.timeBudgetMs);
    self.postMessage({ id, result } satisfies SolverReply);
  } catch (err) {
    self.postMessage({ id, error: (err as Error).message } satisfies SolverReply);
  }
};
