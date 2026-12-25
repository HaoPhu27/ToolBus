import { describe, expect, it } from 'vitest';
import { ALL_SHAPES, BlockType, DataDirection } from '@/core/constants/blockShapes';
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
  findCellOwner,
  moveObjects,
  moveRegion,
  reshapeBlock,
  editPipeItem,
  movePipeItem,
  updateBlocks,
  deleteBlocks,
  blockIdsByColor,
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
  placeCurtain,
  resizeRegion,
  setPipeDirection,
} from '../LevelOperations';
import { convertDataItem, convertDataPipe, getDataItem } from '@/core/level/DataLevelConvert';
import { validateLevel } from '@/core/validator/LevelValidator';

describe('moveObjects', () => {
  const block = (lvl: DataLevel, x: number, y: number, color: number, type = BlockType.Block1x1) =>
    placeBlock(lvl, 0, x, y, { Type: MechanicObject.Block, IDColor: color, BlockType: type }).level;
  const colorAt = (lvl: DataLevel, x: number, y: number) => {
    const owner = findCellOwner(lvl.DataWaves[0], x, y);
    return owner?.kind === 'block' ? owner.info.IDColor : owner?.kind === 'cell' ? MechanicObject[owner.mechanic] : 'crate';
  };

  it('swaps two objects, also of different kinds', () => {
    let lvl = block(block(createEmptyLevel(1, 4, 4), 0, 0, 3), 3, 2, 10);
    lvl = placeCellMechanic(lvl, 0, 1, 1, MechanicObject.GlassPipe);
    lvl = moveObjects(lvl, 0, [{ x: 0, y: 0 }], 3, 2)!.level;
    expect([colorAt(lvl, 3, 2), colorAt(lvl, 0, 0)]).toEqual([3, 10]);
    lvl = moveObjects(lvl, 0, [{ x: 0, y: 0 }], 1, 1)!.level;
    expect([colorAt(lvl, 1, 1), colorAt(lvl, 0, 0)]).toEqual([10, 'GlassPipe']);
    expect(lvl.DataWaves[0].DataObjectPipes[0]).toMatchObject({ X: 0, Y: 0 });
  });

  it('keeps every block when a big one lands on others, and stops at the board edge', () => {
    let lvl = block(createEmptyLevel(1, 4, 4), 0, 0, 3, BlockType.Block2x2);
    for (const [x, y, c] of [[3, 3, 10], [2, 2, 6], [3, 2, 7]]) lvl = block(lvl, x, y, c);
    const moved = moveObjects(lvl, 0, [{ x: 1, y: 1 }], 9, 9)!;
    expect([moved.dx, moved.dy]).toEqual([2, 2]);
    const colors = moved.level.DataWaves[0].DataMapTanks.flatMap((_, y) => [0, 1, 2, 3].map((x) => colorAt(moved.level, x, y)));
    expect(colors.filter((c) => c === 3)).toHaveLength(4);
    for (const c of [10, 6, 7]) expect(colors.filter((v) => v === c)).toHaveLength(1);
  });

  it('moves a selection together', () => {
    let lvl = block(block(createEmptyLevel(1, 4, 4), 0, 0, 3), 1, 0, 10);
    lvl = moveObjects(lvl, 0, [{ x: 0, y: 0 }, { x: 1, y: 0 }], 1, 0)!.level;
    expect([0, 1, 2].map((x) => colorAt(lvl, x, 0))).toEqual(['Empty', 3, 10]);
  });

  it('touches walls only for the Wall tool', () => {
    const lvl = placeCellMechanic(block(createEmptyLevel(1, 4, 4), 0, 0, 3), 0, 2, 0, MechanicObject.Wall);
    expect(moveObjects(lvl, 0, [{ x: 0, y: 0 }], 2, 0)).toBeNull();
    expect(moveObjects(lvl, 0, [{ x: 2, y: 0 }], 1, 0)).toBeNull();
    expect(eraseAt(lvl, 0, 2, 0)).toBe(lvl);
    const swapped = moveObjects(lvl, 0, [{ x: 2, y: 0 }], -2, 0, { walls: true })!.level;
    expect([colorAt(swapped, 0, 0), colorAt(swapped, 2, 0)]).toEqual(['Wall', 3]);
  });
});

describe('reshapeBlock', () => {
  const start = () => {
    const lvl = placeBlock(createEmptyLevel(1, 5, 5), 0, 4, 4, { Type: MechanicObject.Ice, IDColor: 3, Ice: 2, InnerType: MechanicObject.Bomb, Bomb: 5 });
    return { lvl: lvl.level, id: lvl.blockId! };
  };

  it('turns a block with a mechanic into all 27 outlines, even from a corner', () => {
    expect(ALL_SHAPES).toHaveLength(27);
    const { lvl, id } = start();
    for (const shape of ALL_SHAPES) {
      const res = reshapeBlock(lvl, 0, 4, 4, shape.type, shape.direction)!;
      const owner = findCellOwner(res.level.DataWaves[0], res.x, res.y);
      expect(owner).toMatchObject({ kind: 'block', info: { ID: id, Type: MechanicObject.Ice, Ice: 2, Bomb: 5, BlockType: shape.type } });
      expect(owner?.kind === 'block' && owner.cells).toHaveLength(shape.cells.length);
    }
  });

  it('pushes neighbours aside only when it must, and never walls', () => {
    let { lvl } = start();
    lvl = placeBlock(lvl, 0, 3, 4, { Type: MechanicObject.Block, IDColor: 10 }).level;
    expect(reshapeBlock(lvl, 0, 4, 4, BlockType.Block1x2, DataDirection.Up)!.displaced).toBe(0);
    const wide = reshapeBlock(lvl, 0, 4, 4, BlockType.Block1x2, DataDirection.Right)!;
    expect(wide.displaced).toBe(1);
    expect(blockIdsByColor(wide.level, 0, 10)).toHaveLength(1);
    const walled = placeCellMechanic(lvl, 0, 3, 4, MechanicObject.Wall);
    const beside = reshapeBlock(walled, 0, 4, 4, BlockType.Block1x2, DataDirection.Right)!;
    expect([beside.x, beside.y, beside.displaced]).toEqual([3, 3, 0]);
    expect(findCellOwner(beside.level.DataWaves[0], 3, 4)).toMatchObject({ mechanic: MechanicObject.Wall });
    expect(reshapeBlock(createEmptyLevel(1, 2, 2), 0, 0, 0, BlockType.Block1x1, DataDirection.Up)).toBeNull();
    const tiny = placeBlock(createEmptyLevel(1, 2, 2), 0, 0, 0, { Type: MechanicObject.Block, IDColor: 3 }).level;
    expect(reshapeBlock(tiny, 0, 0, 0, BlockType.Block1x4, DataDirection.Up)).toBeNull();
  });
});

describe('pipe queues', () => {
  it('edits, reorders and moves queued blocks between pipes, turning bars to fit', () => {
    let lvl = placeCellMechanic(createEmptyLevel(1, 5, 5), 0, 0, 0, MechanicObject.GlassPipe, { direction: DataDirection.Right, defaultColor: 3 });
    lvl = placeCellMechanic(lvl, 0, 2, 4, MechanicObject.Pipe, { direction: DataDirection.Down, defaultColor: 7 });
    const queue = (id: number) =>
      lvl.DataWaves[0].DataObjectPipes.find((p) => p.ID === id)!.ListObjects.map((o) => {
        const it = convertDataItem(o.Id);
        return `${it.idColor}:${it.width}x${it.height}`;
      });
    lvl = editPipeItem(lvl, 0, 1, 1, { colorId: 10 });
    lvl = editPipeItem(lvl, 0, 1, 1, { cells: 3 });
    expect(queue(1)).toEqual(['3:1x1', '10:3x1']);
    lvl = movePipeItem(lvl, 0, { pipeId: 1, index: 0 }, { pipeId: 1, index: 2 });
    expect(queue(1)).toEqual(['10:3x1', '3:1x1']);
    expect(movePipeItem(lvl, 0, { pipeId: 1, index: 0 }, { pipeId: 1, index: 1 })).toBe(lvl);
    lvl = movePipeItem(lvl, 0, { pipeId: 1, index: 0 }, { pipeId: 2, index: 0 });
    expect([queue(1), queue(2)]).toEqual([['3:1x1'], ['10:1x3', '7:1x1']]);
    lvl = editPipeItem(lvl, 0, 2, 0, null);
    expect(queue(2)).toEqual(['7:1x1']);
  });
});

describe('batch edits and regions', () => {
  it('recolors and deletes only the chosen blocks, dropping their links', () => {
    let lvl = createEmptyLevel(1, 4, 4);
    for (const [x, c] of [[0, 3], [1, 3], [2, 10]]) lvl = placeBlock(lvl, 0, x, 0, { Type: MechanicObject.Block, IDColor: c }).level;
    const ids = blockIdsByColor(lvl, 0, 3);
    expect(ids).toHaveLength(2);
    lvl = addConnection(lvl, 0, ids);
    lvl = updateBlocks(lvl, 0, ids, (info) => ({ ...info, IDColor: 6 }));
    expect([blockIdsByColor(lvl, 0, 6), blockIdsByColor(lvl, 0, 10).length]).toEqual([ids, 1]);
    lvl = deleteBlocks(lvl, 0, [ids[0]]);
    expect(blockIdsByColor(lvl, 0, 6)).toEqual([ids[1]]);
    expect(lvl.DataWaves[0].DataConnections).toEqual([]);
  });

  it('moves an elevator and stops it at the edge', () => {
    const lvl = placeElevator(createEmptyLevel(1, 5, 5), 0, 0, 0, 2, 2, 3);
    const id = lvl.DataWaves[0].DataObjectElevators[0].ID;
    const moved = moveRegion(lvl, 0, 'elevator', id, 9, 1)!;
    expect(moved.level.DataWaves[0].DataObjectElevators[0].Position).toEqual({ X: 3, Y: 1 });
  });
});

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
    const moved = moveObjects(lvl, 0, [{ x: 1, y: 1 }], 1, 0);
    expect(moved).not.toBeNull();
    lvl = moved!.level;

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

describe('editing placed mechanics', () => {
  it('resizes a curtain and keeps it on the board', () => {
    const lvl = placeCurtain(createEmptyLevel(1, 5, 5), 0, 3, 3, 1, 1, 2);
    const { columns, rows } = { columns: lvl.DataWaves[0].DataMapTanks[0].Values.length, rows: lvl.DataWaves[0].DataMapTanks.length };
    const c = resizeRegion(lvl, 0, 'curtain', 1, 99, 2).level.DataWaves[0].DataObjectCurtains[0];
    expect(c.Arena).toEqual({ X: columns, Y: 2 });
    expect(c.Position).toEqual({ X: 0, Y: Math.min(3, rows - 2) });
  });

  it('drops elevator blocks that no longer fit and closes the gap in the floors', () => {
    const lvl = placeElevator(createEmptyLevel(1, 5, 5), 0, 0, 0, 2, 2, 3);
    const e = lvl.DataWaves[0].DataObjectElevators[0];
    const Id = e.ListObjects[0].Id;
    e.ListObjects = [
      { X: 0, Y: 0, Order: 0, Id },
      { X: 1, Y: 1, Order: 1, Id },
      { X: 0, Y: 0, Order: 2, Id },
    ];
    const res = resizeRegion(lvl, 0, 'elevator', e.ID, 1, 1);
    expect(res.dropped).toBe(1);
    expect(res.level.DataWaves[0].DataObjectElevators[0].ListObjects.map((o) => o.Order)).toEqual([0, 1]);
  });

  it('points a pipe any way', () => {
    const lvl = placeCellMechanic(createEmptyLevel(1, 5, 5), 0, 2, 2, MechanicObject.Pipe, { direction: DataDirection.Up });
    for (const d of [DataDirection.Up, DataDirection.Down, DataDirection.Left, DataDirection.Right]) {
      const value = setPipeDirection(lvl, 0, 2, 2, d).DataWaves[0].DataMapTanks[2].Values[2];
      expect(convertDataPipe(value).direction).toBe(d);
    }
  });
});
