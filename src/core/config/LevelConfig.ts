/**
 * Reads the game's LevelConfig*.asset files (Unity YAML) to tell where Dynamic Difficulty may reorder the buses.
 * Mirrors LevelControllerClassic.FindBlockReason / FindUnsupportedReason / FindExcludedReason.
 */
import { DataLevel } from '../level/DataLevel';

export interface LevelConfigEntry {
  level: number;
  levelIds: number[];
  tutorialType: number;
  isDynamicDiff: boolean;
  mergeWaveBuses: boolean;
}

export interface GameLevelConfig {
  name: string;
  entries: LevelConfigEntry[];
}

export interface BusReorderInfo {
  /** Names of the config files in which this level gets its buses reordered (once remote busDdaMode = 2). */
  configs: string[];
  busCount: number;
  minBuses: number;
}

/** BusDifficultyConfig.minBuses, used when the asset cannot be read. */
export const DEFAULT_MIN_BUSES = 7;

/** Unity writes int arrays as little-endian hex, 8 digits per number ("0a000000" = 10). */
function readHexInts(hex: string): number[] {
  const out: number[] = [];
  for (let i = 0; i + 8 <= hex.length; i += 8) {
    const bytes = hex.slice(i, i + 8).match(/../g)!;
    out.push(parseInt(bytes.reverse().join(''), 16) | 0);
  }
  return out;
}

export function parseLevelConfig(yaml: string): LevelConfigEntry[] {
  return yaml
    .split(/^ {2}- name:/m)
    .slice(1)
    .map((block) => {
      const field = (key: string) => new RegExp(`^ +${key}: *(\\S*)`, 'm').exec(block)?.[1];
      return {
        level: Number(field('level') ?? 0),
        levelIds: readHexInts(field('levelIDs') ?? ''),
        tutorialType: Number(field('mechanicTutorialType') ?? 0),
        isDynamicDiff: field('isDynamicDiff') === '1',
        mergeWaveBuses: field('mergeWaveBuses') !== '0', // older files miss the field; the game default is true
      };
    });
}

export function parseMinBuses(yaml: string | null): number {
  const m = yaml ? /^ +minBuses: *(\d+)/m.exec(yaml) : null;
  return m ? Number(m[1]) : DEFAULT_MIN_BUSES;
}

/** null when the game always keeps the authored bus order of this level. */
export function findBusReorder(level: DataLevel, configs: GameLevelConfig[], minBuses: number): BusReorderInfo | null {
  const busCount = level.DataWaves.reduce((n, w) => n + w.DataBusQueue.length, 0);
  if (busCount < minBuses) return null;
  const names = configs
    .filter((c) =>
      c.entries.some(
        (e) =>
          e.levelIds.length === 1 &&
          e.levelIds[0] === level.LevelId &&
          e.isDynamicDiff &&
          e.mergeWaveBuses &&
          e.tutorialType === 0,
      ),
    )
    .map((c) => c.name);
  return names.length > 0 ? { configs: names, busCount, minBuses } : null;
}
