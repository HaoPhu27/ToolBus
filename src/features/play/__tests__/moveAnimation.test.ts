import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BlockType } from '@/core/constants/blockShapes';
import { createEmptyLevel, MechanicObject } from '@/core/level/DataLevel';
import { fromJson } from '@/core/level/DataLevelIO';
import { addBus, placeBlock } from '@/core/operations/LevelOperations';
import { solveLevel } from '@/core/solver/Scanner';
import { createSimState, findPopMoves, SimState, simStateToDataWave } from '@/core/solver/Simulator';
import { SimMove } from '@/core/solver/types';
import { stationFromSim } from '@/features/canvas/station';
import { animateMove } from '../moveAnimation';

/** Plays every move and checks that the pictures end exactly where the simulator does. */
function check(start: SimState, moves: SimMove[], name: string): SimState {
  let state = start;
  for (const move of moves) {
    const anim = animateMove(state, move);
    expect(anim.endStation, name).toEqual(stationFromSim(anim.after));
    expect(anim.segments.length, name).toBeGreaterThan(0);
    for (const s of anim.segments) for (const t of [0, 0.3, 0.7, 1]) s.sceneAt(t);
    const lastSegment = anim.segments[anim.segments.length - 1];
    // A plain drag ends with the block drawn at its new cell on the old board
    if (anim.after.status !== 'won' && !lastSegment.label.startsWith('Kéo khối')) {
      const last = lastSegment.sceneAt(1);
      expect(last.wave.DataMapTanks, name).toEqual(simStateToDataWave(anim.after).DataMapTanks);
    }
    const dragged = anim.segments.filter((s) => s.label.startsWith('Kéo khối'));
    expect(dragged.length, name).toBeLessThanOrEqual(1);
    state = anim.after;
  }
  return state;
}

describe('animateMove', () => {
  it('ends on the simulated state for full solutions of real levels', () => {
    const root = path.resolve(__dirname, '../../../../../BusPopGame/Assets/_JellyJamBusEscape/TextAssets');
    if (!fs.existsSync(root)) return;
    let played = 0;
    const files = ['Levels', 'LevelTestMechanics'].flatMap((dir) =>
      fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.json')).map((f) => `${dir}/${f}`),
    );
    for (const file of files) {
      const level = fromJson(fs.readFileSync(path.join(root, file), 'utf-8'));
      const report = solveLevel(level, { maxSolutions: 1, maxStates: 60, rollouts: 0, timeBudgetMs: 20000 });
      if (!report.solvable) continue;
      played++;
      expect(check(createSimState(level), report.solutions[0].moves, file).status, file).toBe('won');
    }
    expect(played).toBeGreaterThan(12);
  }, 40000);

  it('shows overflowing passengers, both rescued by the next bus and losing the level', () => {
    let lvl = createEmptyLevel(1, 6, 4);
    const [BLUE, RED, GREEN] = [3, 10, 6];
    for (const [x, c] of [[0, GREEN], [1, GREEN], [3, BLUE], [4, BLUE]]) {
      lvl = placeBlock(lvl, 0, x, 0, { Type: MechanicObject.Block, IDColor: c, BlockType: BlockType.Block1x2 }).level;
    }
    const play = (nextColor: number) => {
      const start = createSimState(addBus(addBus(addBus(lvl, 0, BLUE, 2), 0, RED, 2), 0, nextColor, 2));
      const first = findPopMoves(start).find((m) => m.colorId === GREEN)!;
      const mid = check(start, [first], 'green');
      return check(mid, [findPopMoves(mid)[0]], 'blue');
    };
    expect(play(BLUE).waitingQueue).toEqual([GREEN, GREEN, GREEN, GREEN]);
    expect(play(RED).status).toBe('lost');
  });
});
