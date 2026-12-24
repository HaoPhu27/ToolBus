import { describe, expect, it } from 'vitest';
import { BlockType, DataDirection } from '@/core/constants/blockShapes';
import { cloneLevel, createEmptyLevel, DataLevel, DataWave, MechanicObject, PipeType } from '@/core/level/DataLevel';
import {
  addBus,
  addConnection,
  addWave,
  autoFillBuses,
  autoTrimWalls,
  deleteWave,
  duplicateWave,
  eraseAt,
  mirrorHorizontal,
  moveBlock,
  placeMegaCrateAt,
  placeBlock,
  placeCellMechanic,
  placeElevator,
  reassignAllIds,
  resizeGridEdge,
  rotateBlockAt,
  rotatePipeAt,
  setOneWayAt,
  setGateAt,
  swapColors,
  updatePipeQueue,
} from '../LevelOperations';
import { convertDataItem, convertDataPipe, getDataItem } from '@/core/level/DataLevelConvert';
import { validateLevel } from '@/core/validator/LevelValidator';

describe('LevelOperations (Immutable Transforms)', () => {
  it('places, moves, rotates, connects, and erases polyomino blocks cleanly', () => {
    let lvl = createEmptyLevel(100, 6, 6);
    const p1 = placeBlock(lvl, 0, 1, 1, {
      Type: MechanicObject.Block,
      IDColor: 3,
      BlockType: BlockType.BlockArrow,
      Direction: DataDirection.Up,
    });
    expect(p1.placed).toBe(true);
    lvl = p1.level;

    const p2 = placeBlock(lvl, 0, 4, 1, {
      Type: MechanicObject.TwoLayer,
      IDColor: 3,
      InnerColor: 10,
      BlockType: BlockType.Block1x2,
      Direction: DataDirection.Up,
    });
    expect(p2.placed).toBe(true);
    lvl = p2.level;

    // Move p1 to (2, 1), next to p2 (connected blocks must touch)
    const moved = moveBlock(lvl, 0, 1, 1, 2, 1);
    expect(moved).not.toBeNull();
    lvl = moved!;

    // Rotate p1 CW
    const rotated = rotateBlockAt(lvl, 0, 2, 1);
    expect(rotated).not.toBeNull();
    lvl = rotated!;

    // Connect both blocks
    lvl = addConnection(lvl, 0, [p1.blockId!, p2.blockId!]);
    expect(lvl.DataWaves[0].DataConnections.length).toBe(1);

    // Auto-fill buses -> must validate 100%!
    lvl = autoFillBuses(lvl, 0);
    const val = validateLevel(lvl);
    expect(val.valid).toBe(true);
    expect(val.balance.isBalancedByColor).toBe(true);

    // Erase p1 by clicking its origin -> also removes dangling connection
    lvl = eraseAt(lvl, 0, lvl.DataWaves[0].DataMapTanks[1].Values.findIndex((v) => v > 0n), 1);
    expect(lvl.DataWaves[0].DataConnections.length).toBe(0);
  });

  it('preserves validity across mirrorHorizontal, swapColors, resizeGridEdge, autoTrimWalls, and reassignAllIds', () => {
    let lvl = createEmptyLevel(101, 6, 6);
    lvl = placeBlock(lvl, 0, 1, 1, {
      Type: MechanicObject.Block,
      IDColor: 3,
      BlockType: BlockType.Block7,
      Direction: DataDirection.Up,
    }).level;
    lvl = placeBlock(lvl, 0, 4, 2, {
      Type: MechanicObject.Block,
      IDColor: 3,
      BlockType: BlockType.Block1x2,
      Direction: DataDirection.Up,
    }).level;
    lvl = placeCellMechanic(lvl, 0, 0, 5, MechanicObject.GlassPipe, {
      direction: DataDirection.Right,
      defaultColor: 10,
    });
    lvl = placeCellMechanic(lvl, 0, 5, 5, MechanicObject.SpawnPipe, { defaultColor: 10 });
    lvl = placeMegaCrateAt(lvl, 0, 3, 0, 2).level;
    lvl = placeElevator(lvl, 0, 0, 0, 1, 1, 10);
    lvl = setOneWayAt(lvl, 0, 2, 4, DataDirection.Right);
    lvl = setGateAt(lvl, 0, 2, 5, 3);
    lvl = addBus(lvl, 0, 3, 6);
    lvl = addBus(lvl, 0, 10, 3);

    expect(validateLevel(lvl).valid).toBe(true);

    // Mirror
    const mirrored = mirrorHorizontal(lvl);
    expect(validateLevel(mirrored).valid).toBe(true);

    // Swap colors
    const swapped = swapColors(mirrored, 3, 12, true);
    expect(validateLevel(swapped).valid).toBe(true);

    // Resize +1 left & bottom, then -1 left & bottom
    const expanded = resizeGridEdge(resizeGridEdge(swapped, 'left', 1), 'bottom', 1);
    expect(validateLevel(expanded).valid).toBe(true);

    // Add outer wall row on top & auto-trim
    let withWall = resizeGridEdge(expanded, 'top', 1);
    const topRow = withWall.DataWaves[0].DataMapTanks.length - 1;
    withWall.DataWaves[0].DataMapTanks[topRow].Values.fill(-1n);
    const trimmed = autoTrimWalls(withWall);
    expect(trimmed.DataWaves[0].DataMapTanks.length).toBe(topRow);

    // Reassign IDs
    const reassigned = reassignAllIds(trimmed);
    expect(validateLevel(reassigned).valid).toBe(true);

    // Wave CRUD
    let multi = addWave(reassigned);
    expect(multi.DataWaves.length).toBe(2);
    multi = duplicateWave(multi, 0);
    expect(multi.DataWaves.length).toBe(3);
    multi = deleteWave(multi, 2);
    expect(multi.DataWaves.length).toBe(2);
  });

  it('keeps pipe objects equal to their grid cells through every operation', () => {
    let lvl = createEmptyLevel(102, 6, 6);
    lvl = placeCellMechanic(lvl, 0, 1, 3, MechanicObject.GlassPipe, { direction: DataDirection.Right, defaultColor: 3 });
    lvl = placeCellMechanic(lvl, 0, 4, 3, MechanicObject.SpawnPipe, { defaultColor: 3 });
    lvl = updatePipeQueue(lvl, 0, 'pipe', 1, [getDataItem(3), getDataItem(10, BlockType.Block1x2, DataDirection.Right)]);
    const pipe = (l: DataLevel) => l.DataWaves[0].DataObjectPipes[0];
    const cell = (l: DataLevel) => convertDataPipe(l.DataWaves[0].DataMapTanks[pipe(l).Y].Values[pipe(l).X]);

    expect(pipe(lvl)).toMatchObject({ ID: 1, X: 1, Y: 3, Direction: DataDirection.Right, Capacity: 2, Type: PipeType.Glass });
    expect(pipe(lvl).ListObjects.map((o) => o.Position)).toEqual([0, 1]);

    // Right -> Down, and the queued bar turns with it
    const rotated = rotatePipeAt(lvl, 0, 1, 3);
    expect(pipe(rotated).Direction).toBe(DataDirection.Down);
    expect(convertDataItem(pipe(rotated).ListObjects[1].Id)).toMatchObject({ width: 1, height: 2 });

    const mirrored = mirrorHorizontal(lvl);
    expect(pipe(mirrored)).toMatchObject({ X: 4, Direction: DataDirection.Left });
    const grown = resizeGridEdge(resizeGridEdge(lvl, 'left', 1), 'bottom', 1);
    expect(pipe(grown)).toMatchObject({ X: 2, Y: 4 });
    expect(grown.DataWaves[0].DataObjectSpawnPipes[0]).toMatchObject({ X: 5, Y: 4 });
    for (const l of [rotated, mirrored, grown, swapColors(lvl, 3, 10), reassignAllIds(lvl)]) {
      expect(cell(l)).toEqual({ id: pipe(l).ID, direction: pipe(l).Direction });
      expect(validateLevel(autoFillBuses(l, 0)).errors).toEqual([]);
    }

    expect(eraseAt(lvl, 0, 1, 3).DataWaves[0].DataObjectPipes).toEqual([]);
    expect(eraseAt(lvl, 0, 4, 3).DataWaves[0].DataObjectSpawnPipes).toEqual([]);
  });

  it('reports the same data mistakes as DataLevelIO.Validate', () => {
    let good = createEmptyLevel(103, 6, 6);
    good = placeCellMechanic(good, 0, 1, 3, MechanicObject.Pipe, { direction: DataDirection.Right, defaultColor: 3 });
    good = placeCellMechanic(good, 0, 4, 5, MechanicObject.SpawnPipe, { defaultColor: 3 });
    good = placeCellMechanic(good, 0, 0, 0, MechanicObject.Wall);
    good = placeElevator(good, 0, 4, 0, 1, 1, 3);
    good = placeBlock(good, 0, 0, 5, { Type: MechanicObject.Block, IDColor: 3 }).level;
    good = placeBlock(good, 0, 2, 5, { Type: MechanicObject.Block, IDColor: 3 }).level;
    good = setOneWayAt(good, 0, 3, 3, DataDirection.Up);
    good = autoFillBuses(good, 0);
    expect(validateLevel(good).errors).toEqual([]);
    expect(validateLevel(good).warnings).toEqual([]);

    const cases: Array<[string, (w: DataWave) => void]> = [
      ['trên lưới là', (w) => (w.DataObjectPipes[0].X = 2)],
      ['ghi hướng', (w) => (w.DataObjectPipes[0].Direction = DataDirection.Left)],
      ['ghi Type', (w) => (w.DataObjectPipes[0].Type = PipeType.Glass)],
      ['Capacity', (w) => (w.DataObjectPipes[0].Capacity = 5)],
      ['Position phải', (w) => (w.DataObjectSpawnPipes[0].ListObjects[0].Position = 1)],
      ['thiếu DataObjectPipes', (w) => (w.DataObjectPipes = [])],
      ['trùng ID trong DataObjectPipes', (w) => w.DataObjectPipes.push(w.DataObjectPipes[0])],
      ['không phá được', (w) => (w.DataMapTanks[3].Values[2] = -1n)],
      ['phải liền từ 0', (w) => (w.DataObjectElevators[0].ListObjects[0].Order = 1)],
      ['cần 1..999', (w) => (w.DataObjectElevators[0].ID = 0)],
      ['không kề nhau', (w) => w.DataConnections.push({ ListIDObjects: [1, 2] })],
      ['trùng ô', (w) => w.DataObjectOneWays.push(w.DataObjectOneWays[0])],
      ['nằm trên Wall', (w) => w.DataObjectGates.push({ Position: { X: 0, Y: 0 }, IDColor: 3 })],
    ];
    for (const [message, breakIt] of cases) {
      const bad = cloneLevel(good);
      breakIt(bad.DataWaves[0]);
      expect(validateLevel(bad).errors.map((e) => e.message).join('\n'), message).toContain(message);
    }

    // Two locks, one key: playable, so only a warning
    let locks = placeCellMechanic(good, 0, 5, 5, MechanicObject.Lock, { keyId: 1 });
    locks = placeCellMechanic(locks, 0, 5, 4, MechanicObject.Lock, { keyId: 1 });
    locks = placeBlock(locks, 0, 0, 5, { Type: MechanicObject.KeyBlock, KeyId: 1, IDColor: 3 }).level;
    expect(validateLevel(locks).errors).toEqual([]);
    expect(validateLevel(locks).warnings.map((e) => e.message).join()).toContain('thiếu 1 chìa');
  });
});
