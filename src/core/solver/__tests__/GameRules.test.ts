import { describe, expect, it } from 'vitest';
import { BlockType, DataDirection } from '@/core/constants/blockShapes';
import { createDefaultBlockInfo, createEmptyLevel, DataBlockInfo, DataLevel, MechanicObject, PipeType } from '@/core/level/DataLevel';
import { getDataBlockInfo, getDataBrickWall, getDataPipe, getDataItem, WALL } from '@/core/level/DataLevelConvert';
import { addBus, placeBlock } from '@/core/operations/LevelOperations';
import { validateLevel } from '@/core/validator/LevelValidator';
import { planFrom, solveLevel } from '../Scanner';
import { applyMove, createSimState, findPopMoves, SimState } from '../Simulator';

const RED = 10;
const BLUE = 3;
const GREEN = 4;

function put(level: DataLevel, x: number, y: number, info: Partial<DataBlockInfo>): DataLevel {
  const res = placeBlock(level, 0, x, y, {
    Type: MechanicObject.Block,
    BlockType: BlockType.Block1x1,
    Direction: DataDirection.Up,
    ...info,
  });
  expect(res.placed).toBe(true);
  return res.level;
}

const blockAt = (s: SimState, x: number, y: number) => s.waves[s.waveIndex].blocks.find((b) => b.x === x && b.y === y);

function pop(s: SimState, colorId: number): SimState {
  const move = findPopMoves(s).find((m) => m.colorId === colorId);
  expect(move).toBeDefined();
  return applyMove(s, move!);
}

describe('Simulator follows the game rules', () => {
  it('frees the Pipe cell once it is empty', () => {
    const lvl = createEmptyLevel(1, 3, 3);
    const w = lvl.DataWaves[0];
    w.DataMapTanks[0].Values[0] = getDataPipe(1, DataDirection.Right, false);
    w.DataObjectPipes.push({
      ID: 1, X: 0, Y: 0, Direction: DataDirection.Right, Capacity: 1, Type: PipeType.Glass,
      ListObjects: [{ Position: 0, Id: getDataItem(RED) }],
    });
    w.DataMapTanks[1].Values[1] = WALL; // the shortest way to the spawned block is through the pipe cell
    const s = createSimState(put(lvl, 0, 1, { IDColor: RED }));
    expect(blockAt(s, 1, 0)?.colorId).toBe(RED);
    const down = findPopMoves(s).find((m) => m.moveBlockId === blockAt(s, 0, 1)!.id);
    expect(down?.path).toEqual([{ x: 0, y: 1 }, { x: 0, y: 0 }]);
  });

  it('does not spawn a Pipe block onto a Gate of another color', () => {
    const lvl = createEmptyLevel(1, 3, 3);
    const w = lvl.DataWaves[0];
    w.DataMapTanks[0].Values[0] = getDataPipe(1, DataDirection.Right, false);
    w.DataObjectPipes.push({
      ID: 1, X: 0, Y: 0, Direction: DataDirection.Right, Capacity: 1, Type: PipeType.Glass,
      ListObjects: [{ Position: 0, Id: getDataItem(RED) }],
    });
    w.DataObjectGates.push({ Position: { X: 1, Y: 0 }, IDColor: BLUE });
    expect(blockAt(createSimState(lvl), 1, 0)).toBeUndefined();
    w.DataObjectGates[0].IDColor = RED;
    expect(blockAt(createSimState(lvl), 1, 0)).toBeDefined();
  });

  it('does not damage a BrickWall under a closed Curtain', () => {
    for (const turn of [0, 5]) {
      let lvl = put(createEmptyLevel(1, 4, 2), 0, 0, { IDColor: RED });
      lvl = put(lvl, 1, 0, { IDColor: RED });
      lvl = put(lvl, 0, 1, { IDColor: BLUE });
      const w = lvl.DataWaves[0];
      w.DataMapTanks[0].Values[2] = getDataBrickWall(3);
      if (turn > 0) w.DataObjectCurtains.push({ ID: 1, Position: { X: 2, Y: 0 }, Arena: { X: 1, Y: 1 }, RequireScore: turn });
      const next = pop(createSimState(lvl), RED);
      expect(next.waves[0].bricks.get('2,0')).toBe(turn > 0 ? 3 : 2);
    }
  });

  it('auto-pops every pair released by one pop, including a ChainLock opened by its key', () => {
    let lvl = put(createEmptyLevel(1, 7, 3), 0, 0, { Type: MechanicObject.KeyBlock, IDColor: RED, KeyId: 1 });
    lvl = put(lvl, 1, 0, { IDColor: RED });
    lvl = put(lvl, 3, 0, { Type: MechanicObject.ChainLock, InnerType: MechanicObject.Block, IDColor: BLUE, ChainKeyId: 1, ChainKeyCount: 1 });
    lvl = put(lvl, 4, 0, { IDColor: BLUE });
    lvl = put(lvl, 3, 2, { Type: MechanicObject.Ice, InnerType: MechanicObject.Block, IDColor: GREEN, Ice: 1 });
    lvl = put(lvl, 4, 2, { IDColor: GREEN });
    const next = pop(createSimState(lvl, { queueCapacity: 9 }), RED);
    expect(next.waves[0].blocks).toHaveLength(0);
  });

  it('checks the surviving linked partner of the dragged block, and lets linked same-color blocks pop', () => {
    let lvl = put(createEmptyLevel(1, 5, 4), 0, 0, { IDColor: RED, ID: 1 });
    lvl = put(lvl, 0, 1, { IDColor: BLUE, ID: 2 });
    lvl = put(lvl, 3, 0, { IDColor: RED, ID: 3 });
    lvl = put(lvl, 3, 1, { IDColor: BLUE, ID: 4 });
    lvl.DataWaves[0].DataConnections.push({ ListIDObjects: [1, 2] });
    const move = findPopMoves(createSimState(lvl)).find((m) => m.moveBlockId === 1 && m.targetX === 2 && m.targetY === 0);
    expect(move).toBeDefined();
    expect(applyMove(createSimState(lvl), move!).waves[0].blocks).toHaveLength(0);

    let linked = put(createEmptyLevel(1, 3, 3), 0, 0, { IDColor: RED, ID: 1 });
    linked = put(linked, 1, 0, { IDColor: RED, ID: 2 });
    linked.DataWaves[0].DataConnections.push({ ListIDObjects: [1, 2] });
    expect(findPopMoves(createSimState(linked))).toHaveLength(1);
  });

  it('boards the earliest bus of the sequence, not the lowest dock', () => {
    let lvl = createEmptyLevel(1, 4, 4);
    for (const [x, y, c] of [[0, 0, BLUE], [1, 0, BLUE], [0, 3, RED], [1, 3, RED]]) lvl = put(lvl, x, y, { IDColor: c });
    // Docks start as [blue 2, red 4]; the blue bus leaves and a second red bus takes dock 0
    lvl = addBus(addBus(addBus(lvl, 0, BLUE, 2), 0, RED, 4), 0, RED, 4);
    const next = pop(pop(createSimState(lvl), BLUE), RED);
    expect(next.docks.map((d) => d && [d.seq, d.seated])).toEqual([[2, 0], [1, 2]]);
  });

  it('loses when overflowing passengers cannot get a queue slot, even if the next bus has their color', () => {
    let lvl = createEmptyLevel(1, 6, 4);
    // 4 green passengers wait; then 4 blue ones: 2 fill the bus, 1 takes the last slot, 1 overflows
    lvl = put(lvl, 0, 0, { IDColor: GREEN, BlockType: BlockType.Block1x2 });
    lvl = put(lvl, 1, 0, { IDColor: GREEN, BlockType: BlockType.Block1x2 });
    lvl = put(lvl, 3, 0, { IDColor: BLUE, BlockType: BlockType.Block1x2 });
    lvl = put(lvl, 4, 0, { IDColor: BLUE, BlockType: BlockType.Block1x2 });
    const start = (nextColor: number) =>
      pop(createSimState(addBus(addBus(addBus(lvl, 0, BLUE, 2), 0, RED, 2), 0, nextColor, 2)), GREEN);
    expect(pop(start(RED), BLUE).status).toBe('lost');
    // A blue bus pulls the waiting blue passenger, which frees a slot, and the overflowing one gets in as well
    const ok = pop(start(BLUE), BLUE);
    expect(ok.waitingQueue).toEqual([GREEN, GREEN, GREEN, GREEN]);
  });

  it('lets an arriving bus take overflowing passengers although every queue slot is taken by other colors', () => {
    let lvl = createEmptyLevel(1, 6, 4);
    // Green fills all 5 slots; the red pair only keeps the board from running empty
    for (const x of [0, 5]) lvl = put(lvl, x, 3, { IDColor: RED });
    lvl = put(lvl, 0, 0, { IDColor: GREEN, BlockType: BlockType.Block1x2 });
    lvl = put(lvl, 1, 0, { IDColor: GREEN, BlockType: BlockType.Block1x3 });
    lvl = put(lvl, 3, 0, { IDColor: BLUE });
    lvl = put(lvl, 4, 0, { IDColor: BLUE, BlockType: BlockType.Block1x2 });
    lvl = addBus(addBus(addBus(addBus(lvl, 0, BLUE, 2), 0, RED, 2), 0, BLUE, 2), 0, GREEN, 5);
    const full = pop(createSimState(lvl), GREEN);
    expect(full.waitingQueue).toEqual([GREEN, GREEN, GREEN, GREEN, GREEN]);
    // Two blue ones leave with the first bus; the third overflows, and the next blue bus picks it up
    const next = pop(full, BLUE);
    expect(next.status).toBe('playing');
    expect(next.docks[0]).toMatchObject({ colorId: BLUE, seated: 1 });
    expect(next.waitingQueue).toHaveLength(5);
  });

  it('sends away a bus that arrives already full', () => {
    let lvl = addBus(addBus(addBus(createEmptyLevel(1, 3, 3), 0, BLUE, 2), 0, RED, 2), 0, GREEN, 2);
    lvl = put(lvl, 0, 0, { IDColor: RED });
    lvl.DataWaves[0].DataObjectBusMetas.push({ BusID: 1, IDColorSecondary: 0, PreSeatedCount: 2, ListIDColors: [] });
    expect(createSimState(lvl).docks.map((d) => d?.colorId)).toEqual([GREEN, RED]);
  });
});

describe('Solver verdicts', () => {
  const twoColors = () => {
    let lvl = createEmptyLevel(7, 4, 4);
    for (const [x, y, c] of [[0, 0, BLUE], [3, 3, BLUE], [0, 3, RED], [3, 0, RED]]) lvl = put(lvl, x, y, { IDColor: c });
    return addBus(addBus(lvl, 0, BLUE, 2), 0, RED, 2);
  };

  it('accepts spare seats but not missing ones', () => {
    expect(solveLevel(addBus(twoColors(), 0, RED, 2), { rollouts: 0 }).solvable).toBe(true);
    const short = solveLevel(addBus(put(twoColors(), 1, 1, { IDColor: GREEN }), 0, BLUE, 2), { rollouts: 0 });
    expect([short.solvable, short.deadReason]).toEqual([false, 'PassengerBusMismatch']);
  });

  it('proves a level dead when buses that never fill block the docks', () => {
    let lvl = addBus(addBus(twoColors(), 0, GREEN, 2), 0, GREEN, 2);
    expect(solveLevel(lvl, { rollouts: 0 }).solvable).toBe(true); // they come last, so nobody needs the docks any more
    lvl.DataWaves[0].DataBusQueue.reverse();
    expect(solveLevel(lvl, { rollouts: 0 }).deadReason).toBe('BusesNeverFill');
    expect(planFrom(createSimState(lvl), 1000).outcome).toBe('dead');
  });

  it('does not call a level dead when the search limits were hit', () => {
    const report = solveLevel(twoColors(), { maxStates: 1 });
    expect(report.solvable).toBe(false);
    expect(report.deadReason).toBe('SearchBudgetExceeded');
    expect(report.difficulty.tier).toBe('Unknown');
  });

  it('gives the same difficulty on every run', () => {
    expect(solveLevel(twoColors()).difficulty).toEqual(solveLevel(twoColors()).difficulty);
  });
});

describe('Validator', () => {
  it('checks blocks inside an Elevator as strictly as blocks on the board', () => {
    const lvl = put(createEmptyLevel(1, 4, 4), 0, 0, { IDColor: RED });
    const bomb = getDataBlockInfo(createDefaultBlockInfo({ Type: MechanicObject.Bomb, ID: 0, IDColor: RED, Bomb: 0 }));
    lvl.DataWaves[0].DataObjectElevators.push({
      ID: 1,
      Position: { X: 2, Y: 2 },
      Arena: { X: 1, Y: 1 },
      HidePreview: false,
      ListObjects: [{ Id: bomb, X: 0, Y: 0, Order: 0 }],
    });
    expect(validateLevel(lvl).errors.some((e) => e.message.includes('thang máy 1') && e.message.includes('số lượt'))).toBe(true);
  });
});
