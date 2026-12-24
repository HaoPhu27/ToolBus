import { DataLevel } from '../level/DataLevel';
import { mulberry32 } from './random';

/**
 * Copy of the level with its buses in another order the game could produce (BusOrderController): the opening buses
 * keep their place and the others only move inside their own wave. The same seed always gives the same order.
 */
export function shuffleBuses(level: DataLevel, seed: number, openingCount = 2): DataLevel {
  const random = mulberry32(seed);
  let before = 0;
  return {
    ...level,
    DataWaves: level.DataWaves.map((w) => {
      const buses = [...w.DataBusQueue];
      const first = Math.min(buses.length, Math.max(0, openingCount - before));
      before += buses.length;
      for (let i = buses.length - 1; i > first; i--) {
        const j = first + Math.floor(random() * (i - first + 1));
        [buses[i], buses[j]] = [buses[j], buses[i]];
      }
      return { ...w, DataBusQueue: buses };
    }),
  };
}
