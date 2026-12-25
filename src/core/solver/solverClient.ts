import { DataLevel } from '../level/DataLevel';
import type { SimState } from './Simulator';
import type { SolverJob, SolverReply } from './solver.worker';
import { PlayPlan, SolveOptions, SolveReport } from './types';

export class SolveCancelled extends Error {}

/** Runs the solver on a background thread so the editor stays responsive. Requests run one after another. */
export class SolverClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, { resolve: (r: never) => void; reject: (e: Error) => void }>();

  solve(level: DataLevel, options: SolveOptions): Promise<SolveReport> {
    return this.run<SolveReport>({ kind: 'solve', level, options });
  }

  /** Looks for a way to win from a game in progress. */
  plan(state: SimState, timeBudgetMs: number): Promise<PlayPlan> {
    return this.run<PlayPlan>({ kind: 'plan', state, timeBudgetMs });
  }

  private run<T extends SolveReport | PlayPlan>(job: SolverJob): Promise<T> {
    const worker = (this.worker ??= this.start());
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ id, job });
    });
  }

  /** Stops the running search at once; every waiting request rejects with SolveCancelled. */
  cancel(): void {
    this.stop(new SolveCancelled('Đã dừng'));
  }

  private start(): Worker {
    const worker = new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<SolverReply>) => {
      const request = this.pending.get(e.data.id);
      this.pending.delete(e.data.id);
      if ('result' in e.data) request?.resolve(e.data.result as never);
      else request?.reject(new Error(e.data.error));
    };
    worker.onerror = (e) => this.stop(new Error(e.message || 'Không chạy được Solver'));
    return worker;
  }

  private stop(reason: Error): void {
    this.worker?.terminate();
    this.worker = null;
    const waiting = [...this.pending.values()];
    this.pending.clear();
    for (const { reject } of waiting) reject(reason);
  }
}
