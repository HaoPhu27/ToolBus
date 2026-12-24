import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BlockType, DataDirection } from '@/core/constants/blockShapes';
import { createEmptyLevel, MechanicObject } from '@/core/level/DataLevel';
import { fromJson } from '@/core/level/DataLevelIO';
import { addBus, placeBlock } from '@/core/operations/LevelOperations';
import { solveLevel } from '../Scanner';
import { applyMove, createSimState, tryDragBlockTo } from '../Simulator';

describe('BusPop Headless Simulator & Solver', () => {
  it('solves a simple synthetic level and computes difficulty metrics', () => {
    let lvl = createEmptyLevel(999, 4, 4);
    lvl = placeBlock(lvl, 0, 0, 0, { Type: MechanicObject.Block, IDColor: 3, BlockType: BlockType.Block1x1, Direction: DataDirection.Up }).level;
    lvl = placeBlock(lvl, 0, 3, 3, { Type: MechanicObject.Block, IDColor: 3, BlockType: BlockType.Block1x1, Direction: DataDirection.Up }).level;
    lvl = placeBlock(lvl, 0, 0, 3, { Type: MechanicObject.Block, IDColor: 10, BlockType: BlockType.Block1x1, Direction: DataDirection.Up }).level;
    lvl = placeBlock(lvl, 0, 3, 0, { Type: MechanicObject.Block, IDColor: 10, BlockType: BlockType.Block1x1, Direction: DataDirection.Up }).level;
    lvl = addBus(lvl, 0, 3, 2);
    lvl = addBus(lvl, 0, 10, 2);

    const report = solveLevel(lvl, { maxSolutions: 2, rollouts: 10 });
    expect(report.solvable).toBe(true);
    expect(report.solutions.length).toBeGreaterThanOrEqual(1);
    expect(report.solutions[0].steps).toBe(2);
    expect(report.difficulty.tier).toBe('Easy');
  });

  const levelsDir = path.resolve(__dirname, '../../../../../BusPopGame/Assets/_JellyJamBusEscape/TextAssets/Levels');
  const hasGameRepo = fs.existsSync(levelsDir);

  it.skipIf(!hasGameRepo)('solves real BusPopGame Level_1.json and Level_2.json', () => {
    for (const file of ['Level_1.json', 'Level_2.json']) {
      const raw = fs.readFileSync(path.join(levelsDir, file), 'utf-8');
      const lvl = fromJson(raw);
      const report = solveLevel(lvl, { maxSolutions: 2, maxStates: 3000, rollouts: 10 });
      expect(report.solvable).toBe(true);
      expect(report.solutions[0].steps).toBeGreaterThan(0);
    }
  });

  it.skipIf(!hasGameRepo)('solves most campaign levels, and every solution replays as legal drags', () => {
    const files = fs
      .readdirSync(levelsDir)
      .filter((f) => /^Level_\d+\.json$/i.test(f))
      .sort((a, b) => Number(/\d+/.exec(a)![0]) - Number(/\d+/.exec(b)![0]));

    const unsolved: string[] = [];
    for (const file of files) {
      const lvl = fromJson(fs.readFileSync(path.join(levelsDir, file), 'utf-8'));
      // The state limit decides, not the clock, so the result does not depend on machine speed
      const report = solveLevel(lvl, { maxSolutions: 1, maxStates: 500, rollouts: 0, timeBudgetMs: 20000 });
      if (!report.solvable) {
        unsolved.push(file);
        expect(report.deadReason, file).toBe('SearchBudgetExceeded');
        continue;
      }
      let state = createSimState(lvl);
      for (const mv of report.solutions[0].moves) {
        const res = tryDragBlockTo(state, mv.moveBlockId, mv.targetX, mv.targetY);
        expect(res.kind, file).toBe(mv.blockBId >= 0 ? 'pop' : 'moved');
        state = applyMove(state, mv);
      }
      expect(state.status, file).toBe('won');
    }
    console.log(`[Campaign Solver Audit] Solved ${files.length - unsolved.length}/${files.length}. Not found: ${unsolved.join(', ')}`);
    expect(files.length - unsolved.length).toBeGreaterThanOrEqual(24);
  }, 60000);
});
