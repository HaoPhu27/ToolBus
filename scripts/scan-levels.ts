/**
 * CLI batch validator & solver for BusPopGame levels.
 * Usage: npx vite-node scripts/scan-levels.ts [--dir <path>] [--from 1] [--to 27] [--budget 3000] [--csv out.csv]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fromJson } from '../src/core/level/DataLevelIO';
import { validateLevel } from '../src/core/validator/LevelValidator';
import { solveLevel } from '../src/core/solver/Scanner';

const args = process.argv.slice(2);
function getArg(name: string, fallback = ''): string {
  const idx = args.indexOf(name);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
}

const dir = path.resolve(
  getArg('--dir', path.resolve(__dirname, '../../BusPopGame/Assets/_JellyJamBusEscape/TextAssets/Levels')),
);
const fromId = Number(getArg('--from', '0'));
const toId = Number(getArg('--to', '999999'));
const budget = Number(getArg('--budget', '3000'));
const csvPath = getArg('--csv', '');

if (!fs.existsSync(dir)) {
  console.error(`[scan:levels] Directory not found: ${dir}`);
  process.exit(1);
}

const files = fs
  .readdirSync(dir)
  .map((f) => {
    const m = /^Level_(\d+)\.json$/i.exec(f);
    return m ? { file: f, levelId: Number(m[1]) } : null;
  })
  .filter((x): x is { file: string; levelId: number } => x !== null && x.levelId >= fromId && x.levelId <= toId)
  .sort((a, b) => a.levelId - b.levelId);

const lines = ['LevelId,Waves,Passengers,Seats,Valid,BalancedByColor,Solvable,Tier,Steps,PeakQueue,DeadReason,SolveMs'];
let validCount = 0;
let solvedCount = 0;

for (const { file, levelId } of files) {
  const raw = fs.readFileSync(path.join(dir, file), 'utf-8');
  const level = fromJson(raw);
  const val = validateLevel(level);
  if (val.valid) validCount++;
  const rep = val.valid
    ? solveLevel(level, { maxSolutions: 1, maxStates: budget, rollouts: 12, timeBudgetMs: 1500 })
    : null;
  if (rep?.solvable) solvedCount++;

  const row = [
    levelId,
    level.DataWaves.length,
    val.balance.totalPassengers,
    val.balance.totalBusSeats,
    val.valid,
    val.balance.isBalancedByColor,
    rep?.solvable ?? false,
    rep?.difficulty.tier ?? 'Invalid',
    rep?.solutions[0]?.steps ?? '',
    rep?.difficulty.peakQueue ?? '',
    rep?.deadReason ?? '',
    rep?.solveTimeMs ?? 0,
  ].join(',');
  lines.push(row);
  console.log(
    `Level_${String(levelId).padEnd(4)} | Valid:${val.valid ? 'OK ' : 'ERR'} | Bal:${val.balance.isBalancedByColor ? 'OK ' : 'OFF'} | ${rep?.solvable ? `SOLVED (${rep.solutions[0].steps}st, ${rep.difficulty.tier})` : rep?.deadReason ?? 'INVALID'}`,
  );
}

console.log(`\nSummary: ${validCount}/${files.length} valid, ${solvedCount}/${files.length} solved (budget=${budget}).`);
if (csvPath) {
  fs.writeFileSync(csvPath, lines.join('\n') + '\n', 'utf-8');
  console.log(`CSV written to ${csvPath}`);
}
