import { DataLevel } from '../level/DataLevel';
import type { SolveRequest } from './solver.worker';
import { SolveOptions, SolveReport } from './types';

export class SolveCancelled extends Error {}

/** Runs solveLevel on a background thread so the editor stays responsive. Requests run one after another. */
export class SolverClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, { resolve: (r: SolveReport) => void; reject: (e: Error) => void }>();

  solve(level: DataLevel, options: SolveOptions): Promise<SolveReport> {
    const worker = (this.worker ??= this.start());
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ id, level, options } satisfies SolveRequest);
    });
  }

  /** Stops the running search at once; every waiting request rejects with SolveCancelled. */
  cancel(): void {
    this.stop(new SolveCancelled('Đã dừng'));
  }

  private start(): Worker {
    const worker = new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; report?: SolveReport; error?: string }>) => {
      const { id, report, error } = e.data;
      const request = this.pending.get(id);
      this.pending.delete(id);
      if (report) request?.resolve(report);
      else request?.reject(new Error(error ?? 'Solver lỗi'));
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
