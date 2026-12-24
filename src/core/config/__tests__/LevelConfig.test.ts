import { describe, expect, it } from 'vitest';
import { createEmptyLevel, DataLevel } from '@/core/level/DataLevel';
import { addBus } from '@/core/operations/LevelOperations';
import { shuffleBuses } from '@/core/solver/busShuffle';
import { findBusReorder, parseLevelConfig, parseMinBuses } from '../LevelConfig';

const entry = (id: string, params: string, tutorial = 0) =>
  `  - name: Level 12 - HARD\n    level: 12\n    levelIDs: ${id}\n    mechanicTutorialType: ${tutorial}\n    levelParams:\n${params}`;
const ON = '      isDynamicDiff: 1\n      mergeWaveBuses: 1\n';

function levelWithBuses(count: number): DataLevel {
  let lvl = createEmptyLevel(12, 4, 4);
  for (let i = 0; i < count; i++) lvl = addBus(lvl, 0, 3, 2);
  return lvl;
}

describe('bus reordering by Dynamic Difficulty', () => {
  const check = (yaml: string, buses = 7) =>
    findBusReorder(levelWithBuses(buses), [{ name: 'cfg', entries: parseLevelConfig(`head:\n  levelInfos:\n${yaml}`) }], 7);

  it('follows the conditions of the game', () => {
    expect(check(entry('0c000000', ON))).toEqual({ configs: ['cfg'], busCount: 7, minBuses: 7 });
    expect(check(entry('0c000000', '      isDynamicDiff: 1\n'))).not.toBeNull(); // old file without mergeWaveBuses
    expect(check(entry('0c000000', ON), 6)).toBeNull();
    expect(check(entry('0c000000', ON.replace('Diff: 1', 'Diff: 0')))).toBeNull();
    expect(check(entry('0c000000', ON.replace('Buses: 1', 'Buses: 0')))).toBeNull();
    expect(check(entry('0c000000', ON, 6))).toBeNull(); // mechanic tutorial
    expect(check(entry('0c0000000d000000', ON))).toBeNull(); // several level ids
    expect(check(entry('0d000000', ON))).toBeNull(); // another level
  });

  it('reads minBuses, with the game default as fallback', () => {
    expect(parseMinBuses('MonoBehaviour:\n  minBuses: 9\n')).toBe(9);
    expect(parseMinBuses(null)).toBe(7);
  });

  it('shuffles only buses that are not docked at the start, inside their wave, reproducibly', () => {
    const lvl = levelWithBuses(9);
    lvl.DataWaves.push({ ...levelWithBuses(6).DataWaves[0] });
    const [a, b] = lvl.DataWaves.map((w) => w.DataBusQueue);
    const [x, y] = shuffleBuses(lvl, 1).DataWaves.map((w) => w.DataBusQueue);
    expect(x.slice(0, 2)).toEqual(a.slice(0, 2));
    expect(x).not.toEqual(a);
    expect([...x].sort()).toEqual([...a].sort());
    expect([...y].sort()).toEqual([...b].sort());
    expect(shuffleBuses(lvl, 1)).toEqual(shuffleBuses(lvl, 1));
    expect(lvl.DataWaves[0].DataBusQueue).toBe(a);
  });
});
