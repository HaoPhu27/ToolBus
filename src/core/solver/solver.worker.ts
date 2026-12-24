import { DataLevel } from '../level/DataLevel';
import { solveLevel } from './Scanner';
import { SolveOptions } from './types';

export interface SolveRequest {
  id: number;
  level: DataLevel;
  options: SolveOptions;
}

self.onmessage = (e: MessageEvent<SolveRequest>) => {
  const { id, level, options } = e.data;
  try {
    self.postMessage({ id, report: solveLevel(level, options) });
  } catch (err) {
    self.postMessage({ id, error: (err as Error).message });
  }
};
