/**
 * Pure immutable editing & transformation operations for BusPop DataLevel (Version 3).
 */
import {
  BlockType,
  CellCoord,
  DataDirection,
  findBlockShapeFromDataCells,
  getBlockCells,
  mirrorDirectionHorizontal,
  rotateDirectionCW,
} from '../constants/blockShapes';
import { GAME_COMPAT } from '../constants/mechanics';
import {
  BusType,
  cloneLevel,
  cloneWave,
  createDefaultBlockInfo,
  createEmptyWave,
  DataBlockInfo,
  DataLevel,
  DataObjectMegaCrate,
  DataObjectBusMeta,
  DataObjectElevator,
  DataWave,
  getLevelDimensions,
  getWaveDimensions,
  isBusMetaDefault,
  MechanicObject,
  PipeType,
  setPipeQueue,
} from '../level/DataLevel';
import {
  convertDataBlockInfo,
  convertDataBus,
  convertDataPipe,
  convertDataItem,
  convertDataSpawnPipe,
  EMPTY,
  getDataBlockInfo,
  getDataBrickWall,
  getDataBus,
  getDataPipe,
  getDataItem,
  getDataLock,
  getDataSpawnPipe,
  getMechanicObject,
  STATIC_ROCK,
  WALL,
} from '../level/DataLevelConvert';
import { computePassengerBalance } from '../validator/LevelValidator';

export type CellOwner =
  | { kind: 'block'; originX: number; originY: number; info: DataBlockInfo; cells: CellCoord[] }
  | { kind: 'megacrate'; megaCrate: DataObjectMegaCrate }
  | { kind: 'cell'; x: number; y: number; value: bigint; mechanic: MechanicObject };

export function findCellOwner(wave: DataWave, x: number, y: number): CellOwner | null {
  const { columns, rows } = getWaveDimensions(wave);
  if (x < 0 || y < 0 || x >= columns || y >= rows) return null;

  // 1. Check MegaCrates
  for (const b of wave.DataObjectMegaCrates) {
    if (x >= b.Position.X && x < b.Position.X + b.Arena.X && y >= b.Position.Y && y < b.Position.Y + b.Arena.Y) {
      return { kind: 'megacrate', megaCrate: b };
    }
  }

  // 2. Check all blocks (including multi-cell body cells!)
  for (let ry = 0; ry < rows; ry++) {
    const vals = wave.DataMapTanks[ry].Values;
    for (let rx = 0; rx < columns; rx++) {
      const v = vals[rx];
      if (v <= 0n) continue;
      const info = convertDataBlockInfo(v);
      if (!info || info.HasUnknownShape) continue;
      const cells = getBlockCells(rx, ry, info.BlockType, info.Direction);
      if (cells.some((c) => c.x === x && c.y === y)) {
        return { kind: 'block', originX: rx, originY: ry, info, cells };
      }
    }
  }

  const val = wave.DataMapTanks[y].Values[x];
  return { kind: 'cell', x, y, value: val, mechanic: getMechanicObject(val) };
}

export function getNextFreeId(
  wave: DataWave,
  ns: 'block' | 'spawnPipe' | 'pipe' | 'megacrate' | 'elevator' | 'bus' | 'curtain',
): number {
  const used = new Set<number>();
  if (ns === 'megacrate') {
    for (const b of wave.DataObjectMegaCrates) used.add(b.ID);
  } else if (ns === 'elevator') {
    for (const e of wave.DataObjectElevators) used.add(e.ID);
  } else if (ns === 'curtain') {
    for (const c of wave.DataObjectCurtains) used.add(c.ID);
  } else if (ns === 'bus') {
    for (const bv of wave.DataBusQueue) used.add(convertDataBus(bv).id);
  } else {
    for (const row of wave.DataMapTanks) {
      for (const v of row.Values) {
        const m = getMechanicObject(v);
        if (ns === 'spawnPipe' && m === MechanicObject.SpawnPipe) used.add(convertDataSpawnPipe(v));
        else if (ns === 'pipe' && (m === MechanicObject.GlassPipe || m === MechanicObject.Pipe)) {
          used.add(convertDataPipe(v).id);
        } else if (ns === 'block') {
          const info = convertDataBlockInfo(v);
          if (info) used.add(info.ID);
        }
      }
    }
  }
  for (let id = 1; id <= GAME_COMPAT.MAX_ID; id++) {
    if (!used.has(id)) return id;
  }
  return 1;
}

function removeBlockIdFromConnections(wave: DataWave, blockId: number): void {
  wave.DataConnections = wave.DataConnections.map((c) => ({
    ListIDObjects: c.ListIDObjects.filter((id) => id !== blockId),
  })).filter((c) => c.ListIDObjects.length >= 2);
}

/**
 * The grid cell decides where a pipe is, where it points and its type; its DataObject repeats that (as in the game data).
 * Call after any change of pipe cells: refreshes the objects, drops those without a cell, adds missing ones.
 */
function syncPipesFromGrid(wave: DataWave): void {
  const spawnPipeCells = new Map<number, CellCoord>();
  const pipeCells = new Map<number, CellCoord & { direction: DataDirection; type: PipeType }>();
  wave.DataMapTanks.forEach((row, y) =>
    row.Values.forEach((v, x) => {
      const m = getMechanicObject(v);
      if (m === MechanicObject.SpawnPipe) {
        spawnPipeCells.set(convertDataSpawnPipe(v), { x, y });
      } else if (m === MechanicObject.GlassPipe || m === MechanicObject.Pipe) {
        const { id, direction } = convertDataPipe(v);
        pipeCells.set(id, { x, y, direction, type: m === MechanicObject.GlassPipe ? PipeType.Glass : PipeType.Normal });
      }
    }),
  );
  for (const [ID, { x: X, y: Y }] of spawnPipeCells) {
    const pipe = wave.DataObjectSpawnPipes.find((p) => p.ID === ID);
    if (pipe) Object.assign(pipe, { X, Y });
    else wave.DataObjectSpawnPipes.push({ ID, X, Y, Capacity: 0, ListObjects: [] });
  }
  for (const [ID, { x: X, y: Y, direction: Direction, type: Type }] of pipeCells) {
    const pipe = wave.DataObjectPipes.find((p) => p.ID === ID);
    if (pipe) Object.assign(pipe, { X, Y, Direction, Type });
    else wave.DataObjectPipes.push({ ID, X, Y, Direction, Capacity: 0, ListObjects: [], Type });
  }
  wave.DataObjectSpawnPipes = wave.DataObjectSpawnPipes.filter((p) => spawnPipeCells.has(p.ID));
  wave.DataObjectPipes = wave.DataObjectPipes.filter((p) => pipeCells.has(p.ID));
}

/** Replaces the queue of the SpawnPipe / Pipe with this ID. */
export function updatePipeQueue(
  level: DataLevel,
  waveIndex: number,
  kind: 'spawnPipe' | 'pipe',
  id: number,
  items: readonly bigint[],
): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  syncPipesFromGrid(w);
  const pipe = (kind === 'pipe' ? w.DataObjectPipes : w.DataObjectSpawnPipes).find((p) => p.ID === id);
  if (!pipe) return level;
  setPipeQueue(pipe, items);
  return next;
}

const BAR_TYPES = [BlockType.Block1x1, BlockType.Block1x2, BlockType.Block1x3, BlockType.Block1x4];

/** A queued bar lies along the pipe it is in. */
function pipeItemFor(wave: DataWave, pipeId: number, colorId: number, type: BlockType): bigint {
  const direction = wave.DataObjectPipes.find((p) => p.ID === pipeId)?.Direction;
  const vertical = direction === DataDirection.Up || direction === DataDirection.Down;
  return getDataItem(colorId, type, vertical ? DataDirection.Up : DataDirection.Right);
}

/** Changes, appends (index = queue length) or, with `change` null, removes one block queued in a pipe. */
export function editPipeItem(
  level: DataLevel,
  waveIndex: number,
  pipeId: number,
  index: number,
  change: { colorId?: number; cells?: number } | null,
): DataLevel {
  const w = level.DataWaves[waveIndex];
  const queue = w?.DataObjectPipes.find((p) => p.ID === pipeId)?.ListObjects.map((o) => o.Id);
  if (!queue) return level;
  if (!change) queue.splice(index, 1);
  else {
    const old = queue[index] === undefined ? null : convertDataItem(queue[index]);
    const type = change.cells ? BAR_TYPES[change.cells - 1] : (old?.blockType ?? BlockType.Block1x1);
    queue[index] = pipeItemFor(w, pipeId, change.colorId ?? old?.idColor ?? 1, type);
  }
  return updatePipeQueue(level, waveIndex, 'pipe', pipeId, queue);
}

/** Moves a queued block to the gap `to.index`, in the same pipe or another one. */
export function movePipeItem(
  level: DataLevel,
  waveIndex: number,
  from: { pipeId: number; index: number },
  to: { pipeId: number; index: number },
): DataLevel {
  const w = level.DataWaves[waveIndex];
  const queueOf = (id: number) => w?.DataObjectPipes.find((p) => p.ID === id)?.ListObjects.map((o) => o.Id);
  const source = queueOf(from.pipeId);
  if (!source || source[from.index] === undefined) return level;
  const [value] = source.splice(from.index, 1);
  if (from.pipeId === to.pipeId) {
    const index = to.index > from.index ? to.index - 1 : to.index;
    if (index === from.index) return level;
    source.splice(index, 0, value);
    return updatePipeQueue(level, waveIndex, 'pipe', from.pipeId, source);
  }
  const target = queueOf(to.pipeId);
  if (!target) return level;
  const item = convertDataItem(value);
  target.splice(to.index, 0, pipeItemFor(w, to.pipeId, item.idColor, item.blockType));
  const next = updatePipeQueue(level, waveIndex, 'pipe', from.pipeId, source);
  return updatePipeQueue(next, waveIndex, 'pipe', to.pipeId, target);
}

function eraseCellInPlace(wave: DataWave, x: number, y: number): void {
  const owner = findCellOwner(wave, x, y);
  if (!owner) return;
  if (owner.kind === 'megacrate') {
    wave.DataObjectMegaCrates = wave.DataObjectMegaCrates.filter((b) => b.ID !== owner.megaCrate.ID);
    return;
  }
  if (owner.kind === 'block') {
    wave.DataMapTanks[owner.originY].Values[owner.originX] = EMPTY;
    removeBlockIdFromConnections(wave, owner.info.ID);
    return;
  }
  const m = owner.mechanic;
  if (m === MechanicObject.SpawnPipe) {
    const pid = convertDataSpawnPipe(owner.value);
    wave.DataObjectSpawnPipes = wave.DataObjectSpawnPipes.filter((p) => p.ID !== pid);
  } else if (m === MechanicObject.GlassPipe || m === MechanicObject.Pipe) {
    const did = convertDataPipe(owner.value).id;
    wave.DataObjectPipes = wave.DataObjectPipes.filter((p) => p.ID !== did);
  }
  wave.DataMapTanks[y].Values[x] = EMPTY;
}

/** Removes what stands on a cell. Walls are only removed by the Wall tool, which passes `walls`. */
export function eraseAt(level: DataLevel, waveIndex: number, x: number, y: number, { walls = false } = {}): DataLevel {
  // Nothing to erase: keep the same level, so it does not become dirty or fill the undo history
  const current = level.DataWaves[waveIndex];
  const owner = current ? findCellOwner(current, x, y) : null;
  if (!owner || (owner.kind === 'cell' && owner.mechanic === MechanicObject.Empty)) return level;
  if (!walls && owner.kind === 'cell' && owner.mechanic === MechanicObject.Wall) return level;
  const next = cloneLevel(level);
  eraseCellInPlace(next.DataWaves[waveIndex], x, y);
  return next;
}

export function placeBlock(
  level: DataLevel,
  waveIndex: number,
  originX: number,
  originY: number,
  partialInfo: Partial<DataBlockInfo>,
  overwrite = true,
): { level: DataLevel; placed: boolean; blockId?: number } {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return { level, placed: false };
  const { columns, rows } = getWaveDimensions(w);

  const info = createDefaultBlockInfo({
    ...partialInfo,
    ID: partialInfo.ID && partialInfo.ID > 0 ? partialInfo.ID : getNextFreeId(w, 'block'),
  });
  const cells = getBlockCells(originX, originY, info.BlockType, info.Direction);

  for (const c of cells) {
    if (c.x < 0 || c.y < 0 || c.x >= columns || c.y >= rows) {
      return { level, placed: false };
    }
    if (!overwrite) {
      const owner = findCellOwner(w, c.x, c.y);
      if (owner && !(owner.kind === 'cell' && owner.mechanic === MechanicObject.Empty)) {
        return { level, placed: false };
      }
    }
  }

  for (const c of cells) {
    eraseCellInPlace(w, c.x, c.y);
  }
  // Ensure ID is still unique after possible erasures
  if (!partialInfo.ID) info.ID = getNextFreeId(w, 'block');
  w.DataMapTanks[originY].Values[originX] = getDataBlockInfo(info);
  for (const c of cells) {
    if (c.x !== originX || c.y !== originY) {
      w.DataMapTanks[c.y].Values[c.x] = EMPTY;
    }
  }
  return { level: next, placed: true, blockId: info.ID };
}

/** Something that can be picked up: a block, a mega crate, or a one-cell object. */
interface Piece {
  x: number;
  y: number;
  /** Cells it covers, relative to (x, y). */
  shape: CellCoord[];
  isWall: boolean;
  lift: () => void;
  drop: (x: number, y: number) => void;
}

function pieceAt(wave: DataWave, x: number, y: number): Piece | null {
  const owner = findCellOwner(wave, x, y);
  if (!owner || (owner.kind === 'cell' && owner.mechanic === MechanicObject.Empty)) return null;
  if (owner.kind === 'megacrate') {
    const crate = owner.megaCrate;
    const shape: CellCoord[] = [];
    for (let dy = 0; dy < crate.Arena.Y; dy++) for (let dx = 0; dx < crate.Arena.X; dx++) shape.push({ x: dx, y: dy });
    const index = wave.DataObjectMegaCrates.indexOf(crate);
    return {
      x: crate.Position.X,
      y: crate.Position.Y,
      shape,
      isWall: false,
      lift: () => {
        crate.Position = { X: -99, Y: -99 };
      },
      drop: (nx, ny) => {
        wave.DataObjectMegaCrates[index].Position = { X: nx, Y: ny };
      },
    };
  }
  const [ox, oy] = owner.kind === 'block' ? [owner.originX, owner.originY] : [x, y];
  const value = wave.DataMapTanks[oy].Values[ox];
  return {
    x: ox,
    y: oy,
    shape: owner.kind === 'block' ? owner.cells.map((c) => ({ x: c.x - ox, y: c.y - oy })) : [{ x: 0, y: 0 }],
    isWall: owner.kind === 'cell' && owner.mechanic === MechanicObject.Wall,
    lift: () => {
      wave.DataMapTanks[oy].Values[ox] = EMPTY;
    },
    drop: (nx, ny) => {
      wave.DataMapTanks[ny].Values[nx] = value;
    },
  };
}

/** Puts lifted pieces down at the free spot nearest to where each is wanted; false when one has no room. */
function settle(w: DataWave, wanted: Array<{ piece: Piece; x: number; y: number }>): boolean {
  if (wanted.length === 0) return true;
  const { columns, rows } = getWaveDimensions(w);
  const free = new Set<string>();
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) if (!pieceAt(w, x, y)) free.add(`${x},${y}`);
  for (const { piece, x: tx, y: ty } of wanted) {
    const cellsAt = (x: number, y: number) => piece.shape.map((c) => `${x + c.x},${y + c.y}`);
    let best: { x: number; y: number; distance: number } | null = null;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const distance = Math.hypot(x - tx, y - ty);
        if ((!best || distance < best.distance) && cellsAt(x, y).every((k) => free.has(k))) best = { x, y, distance };
      }
    }
    if (!best) return false;
    piece.drop(best.x, best.y);
    for (const k of cellsAt(best.x, best.y)) free.delete(k);
  }
  return true;
}

/**
 * Gives the block on (x, y) another outline, keeping its mechanic, color and ID. It stays over its old cells as far as
 * possible; if there is no free room there, what is in the way moves to the nearest free spot. Null when nothing fits.
 */
export function reshapeBlock(
  level: DataLevel,
  waveIndex: number,
  x: number,
  y: number,
  type: BlockType,
  direction: DataDirection,
): { level: DataLevel; x: number; y: number; displaced: number } | null {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  const owner = w && findCellOwner(w, x, y);
  if (owner?.kind !== 'block') return null;
  const { columns, rows } = getWaveDimensions(w);
  w.DataMapTanks[owner.originY].Values[owner.originX] = EMPTY;

  const old = new Set(owner.cells.map((c) => `${c.x},${c.y}`));
  const spots: Array<{ x: number; y: number; blockers: number; overlap: number; distance: number }> = [];
  for (let oy = 0; oy < rows; oy++) {
    for (let ox = 0; ox < columns; ox++) {
      const cells = getBlockCells(ox, oy, type, direction);
      if (cells.some((c) => c.x < 0 || c.y < 0 || c.x >= columns || c.y >= rows)) continue;
      const overlap = cells.filter((c) => old.has(`${c.x},${c.y}`)).length;
      // In a corner some outlines (+, T) cannot cover the old cell, but they may sit right beside it
      const near = owner.cells.some((o) => cells.some((c) => Math.abs(c.x - o.x) + Math.abs(c.y - o.y) <= 1));
      if (!near) continue;
      const hits = cells.map((c) => pieceAt(w, c.x, c.y)).filter((p) => p !== null);
      if (hits.some((p) => p.isWall)) continue;
      const distance = Math.hypot(ox - owner.originX, oy - owner.originY);
      spots.push({ x: ox, y: oy, blockers: hits.length, overlap, distance });
    }
  }
  spots.sort((a, b) => Number(a.overlap === 0) - Number(b.overlap === 0) || a.blockers - b.blockers || b.overlap - a.overlap || a.distance - b.distance);
  const spot = spots[0];
  if (!spot) return null;

  const displaced: Piece[] = [];
  for (const c of getBlockCells(spot.x, spot.y, type, direction)) {
    const hit = pieceAt(w, c.x, c.y);
    if (!hit) continue;
    hit.lift();
    displaced.push(hit);
  }
  w.DataMapTanks[spot.y].Values[spot.x] = getDataBlockInfo({ ...owner.info, BlockType: type, Direction: direction });
  if (!settle(w, displaced.map((piece) => ({ piece, x: piece.x, y: piece.y })))) return null;
  syncPipesFromGrid(w);
  return { level: next, x: spot.x, y: spot.y, displaced: displaced.length };
}

/**
 * Moves everything standing on `from` by (dx, dy), stopping at the board edge. Whatever is in the way trades places:
 * it takes the spot left behind, or the nearest free one when it does not fit there.
 * Walls neither move nor give way unless `walls` is set. Returns null when the move is impossible.
 */
export function moveObjects(
  level: DataLevel,
  waveIndex: number,
  from: readonly CellCoord[],
  dx: number,
  dy: number,
  { walls = false } = {},
): { level: DataLevel; dx: number; dy: number } | null {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return null;
  const { columns, rows } = getWaveDimensions(w);

  const movers: Piece[] = [];
  for (const cell of from) {
    const piece = pieceAt(w, cell.x, cell.y);
    if (!piece || (piece.isWall && !walls)) return null;
    if (!movers.some((m) => m.x === piece.x && m.y === piece.y)) movers.push(piece);
  }
  if (movers.length === 0) return null;

  const covered = movers.flatMap((m) => m.shape.map((c) => ({ x: m.x + c.x, y: m.y + c.y })));
  const clamp = (v: number, values: number[], size: number) =>
    Math.max(-Math.min(...values), Math.min(size - 1 - Math.max(...values), v));
  const mx = clamp(dx, covered.map((c) => c.x), columns);
  const my = clamp(dy, covered.map((c) => c.y), rows);
  if (mx === 0 && my === 0) return { level, dx: 0, dy: 0 };

  for (const m of movers) m.lift();
  const displaced: Piece[] = [];
  for (const c of covered) {
    const hit = pieceAt(w, c.x + mx, c.y + my);
    if (!hit) continue;
    if (hit.isWall && !walls) return null;
    hit.lift();
    displaced.push(hit);
  }
  for (const m of movers) m.drop(m.x + mx, m.y + my);

  if (!settle(w, displaced.map((piece) => ({ piece, x: piece.x - mx, y: piece.y - my })))) return null;
  syncPipesFromGrid(w);
  return { level: next, dx: mx, dy: my };
}

/** Splits a wave for drawing a drag: `lifted` holds only the picked-up objects, `rest` everything else. */
export function splitObjects(
  wave: DataWave,
  cells: readonly CellCoord[],
  region?: { kind: 'elevator' | 'curtain'; id: number },
): { rest: DataWave; lifted: DataWave } {
  const rest = cloneWave(wave);
  const lifted = cloneWave(wave);
  for (const row of lifted.DataMapTanks) row.Values = row.Values.map(() => EMPTY);
  Object.assign(lifted, {
    DataObjectOneWays: [],
    DataObjectGates: [],
    DataObjectMegaCrates: [],
    DataObjectElevators: [],
    DataObjectCurtains: [],
  });
  for (const { x, y } of cells) {
    const owner = findCellOwner(wave, x, y);
    if (owner?.kind === 'megacrate') {
      lifted.DataObjectMegaCrates.push(owner.megaCrate);
      rest.DataObjectMegaCrates = rest.DataObjectMegaCrates.filter((c) => c.ID !== owner.megaCrate.ID);
    } else if (owner) {
      const [ox, oy] = owner.kind === 'block' ? [owner.originX, owner.originY] : [x, y];
      lifted.DataMapTanks[oy].Values[ox] = wave.DataMapTanks[oy].Values[ox];
      rest.DataMapTanks[oy].Values[ox] = EMPTY;
    }
  }
  if (region?.kind === 'elevator') {
    lifted.DataObjectElevators = wave.DataObjectElevators.filter((e) => e.ID === region.id);
    rest.DataObjectElevators = rest.DataObjectElevators.filter((e) => e.ID !== region.id);
  } else if (region) {
    lifted.DataObjectCurtains = wave.DataObjectCurtains.filter((c) => c.ID === region.id);
    rest.DataObjectCurtains = rest.DataObjectCurtains.filter((c) => c.ID !== region.id);
  }
  return { rest, lifted };
}

/** Moves an elevator or curtain area, stopping at the board edge; what stands on the cells stays. */
export function moveRegion(
  level: DataLevel,
  waveIndex: number,
  kind: 'elevator' | 'curtain',
  id: number,
  dx: number,
  dy: number,
): { level: DataLevel; dx: number; dy: number } | null {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  const region = (kind === 'elevator' ? w?.DataObjectElevators : w?.DataObjectCurtains)?.find((r) => r.ID === id);
  if (!w || !region) return null;
  const { columns, rows } = getWaveDimensions(w);
  const { X, Y } = region.Position;
  const mx = Math.max(-X, Math.min(columns - region.Arena.X - X, dx));
  const my = Math.max(-Y, Math.min(rows - region.Arena.Y - Y, dy));
  if (mx === 0 && my === 0) return { level, dx: 0, dy: 0 };
  region.Position = { X: X + mx, Y: Y + my };
  return { level: next, dx: mx, dy: my };
}

/**
 * Gives an elevator or curtain another size, shifting it when it would stick out of the board.
 * Blocks inside an elevator that no longer fit its floor are dropped; `dropped` counts them.
 */
export function resizeRegion(
  level: DataLevel,
  waveIndex: number,
  kind: 'elevator' | 'curtain',
  id: number,
  width: number,
  height: number,
): { level: DataLevel; dropped: number } {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  const elevator = kind === 'elevator' ? w?.DataObjectElevators.find((e) => e.ID === id) : undefined;
  const region = elevator ?? w?.DataObjectCurtains.find((c) => kind === 'curtain' && c.ID === id);
  if (!w || !region) return { level, dropped: 0 };
  const { columns, rows } = getWaveDimensions(w);
  const X = Math.max(1, Math.min(columns, width));
  const Y = Math.max(1, Math.min(rows, height));
  region.Arena = { X, Y };
  region.Position = { X: Math.min(region.Position.X, columns - X), Y: Math.min(region.Position.Y, rows - Y) };
  if (!elevator) return { level: next, dropped: 0 };
  const before = elevator.ListObjects.length;
  elevator.ListObjects = elevator.ListObjects.filter((o) => {
    const info = convertDataBlockInfo(o.Id);
    return info !== null && getBlockCells(o.X, o.Y, info.BlockType, info.Direction).every((c) => c.x >= 0 && c.y >= 0 && c.x < X && c.y < Y);
  });
  // Floors must stay numbered 0, 1, 2… once one has become empty
  const floors = [...new Set(elevator.ListObjects.map((o) => o.Order))].sort((a, b) => a - b);
  elevator.ListObjects = elevator.ListObjects.map((o) => ({ ...o, Order: floors.indexOf(o.Order) }));
  return { level: next, dropped: before - elevator.ListObjects.length };
}

/** Replaces the value of a one-cell object (brick wall, lock). */
export function setCellValue(level: DataLevel, waveIndex: number, x: number, y: number, value: bigint): DataLevel {
  const next = cloneLevel(level);
  const row = next.DataWaves[waveIndex]?.DataMapTanks[y];
  if (!row || row.Values[x] === undefined) return level;
  row.Values[x] = value;
  return next;
}

export function setPipeDirection(level: DataLevel, waveIndex: number, x: number, y: number, direction: DataDirection): DataLevel {
  let next = level;
  for (let i = 0; i < 4; i++) {
    const value = next.DataWaves[waveIndex]?.DataMapTanks[y]?.Values[x];
    if (value === undefined || convertDataPipe(value).direction === direction) return next;
    next = rotatePipeAt(next, waveIndex, x, y);
  }
  return next;
}

/** Rewrites every block whose ID is in `ids`. `change` must keep ID, shape and direction. */
export function updateBlocks(
  level: DataLevel,
  waveIndex: number,
  ids: readonly number[],
  change: (info: DataBlockInfo) => DataBlockInfo,
): DataLevel {
  const next = cloneLevel(level);
  for (const row of next.DataWaves[waveIndex]?.DataMapTanks ?? []) {
    row.Values = row.Values.map((v) => {
      const info = convertDataBlockInfo(v);
      return info && !info.HasUnknownShape && ids.includes(info.ID) ? getDataBlockInfo(change(info)) : v;
    });
  }
  return next;
}

export function deleteBlocks(level: DataLevel, waveIndex: number, ids: readonly number[]): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  w?.DataMapTanks.forEach((row, y) =>
    row.Values.forEach((v, x) => {
      const info = convertDataBlockInfo(v);
      if (info && ids.includes(info.ID)) eraseCellInPlace(w, x, y);
    }),
  );
  return next;
}

export function blockIdsByColor(level: DataLevel, waveIndex: number, colorId: number): number[] {
  return (level.DataWaves[waveIndex]?.DataMapTanks ?? []).flatMap((row) =>
    row.Values.flatMap((v) => {
      const info = convertDataBlockInfo(v);
      return info && info.IDColor === colorId ? [info.ID] : [];
    }),
  );
}

export function rotateBlockAt(level: DataLevel, waveIndex: number, x: number, y: number): DataLevel | null {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return null;
  const owner = findCellOwner(w, x, y);
  if (!owner || owner.kind !== 'block') return null;

  const { columns, rows } = getWaveDimensions(w);
  const rotatedInfo: DataBlockInfo = {
    ...owner.info,
    Direction: rotateDirectionCW(owner.info.Direction),
  };

  w.DataMapTanks[owner.originY].Values[owner.originX] = EMPTY;
  const cells = getBlockCells(owner.originX, owner.originY, rotatedInfo.BlockType, rotatedInfo.Direction);
  for (const c of cells) {
    if (c.x < 0 || c.y < 0 || c.x >= columns || c.y >= rows) return null;
    const hit = findCellOwner(w, c.x, c.y);
    if (hit && !(hit.kind === 'cell' && hit.mechanic === MechanicObject.Empty)) return null;
  }

  w.DataMapTanks[owner.originY].Values[owner.originX] = getDataBlockInfo(rotatedInfo);
  return next;
}

export function updateBlockInfo(
  level: DataLevel,
  waveIndex: number,
  originX: number,
  originY: number,
  patch: Partial<DataBlockInfo>,
): DataLevel | null {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return null;
  const val = w.DataMapTanks[originY]?.Values[originX];
  if (val === undefined) return null;
  const cur = convertDataBlockInfo(val);
  if (!cur) return null;

  const updated: DataBlockInfo = { ...cur, ...patch };
  const { columns, rows } = getWaveDimensions(w);
  w.DataMapTanks[originY].Values[originX] = EMPTY;

  const cells = getBlockCells(originX, originY, updated.BlockType, updated.Direction);
  for (const c of cells) {
    if (c.x < 0 || c.y < 0 || c.x >= columns || c.y >= rows) return null;
    const hit = findCellOwner(w, c.x, c.y);
    if (hit && !(hit.kind === 'cell' && hit.mechanic === MechanicObject.Empty)) return null;
  }

  w.DataMapTanks[originY].Values[originX] = getDataBlockInfo(updated);
  return next;
}

export function placeCellMechanic(
  level: DataLevel,
  waveIndex: number,
  x: number,
  y: number,
  mechanic: MechanicObject,
  opts: { keyId?: number; hp?: number; direction?: DataDirection; defaultColor?: number } = {},
): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  const { columns, rows } = getWaveDimensions(w);
  if (x < 0 || y < 0 || x >= columns || y >= rows) return level;

  eraseCellInPlace(w, x, y);

  switch (mechanic) {
    case MechanicObject.Empty:
      w.DataMapTanks[y].Values[x] = EMPTY;
      break;
    case MechanicObject.Wall:
      w.DataMapTanks[y].Values[x] = WALL;
      break;
    case MechanicObject.StaticRock:
      w.DataMapTanks[y].Values[x] = STATIC_ROCK;
      break;
    case MechanicObject.Lock:
      w.DataMapTanks[y].Values[x] = getDataLock(Math.max(1, opts.keyId ?? 1));
      break;
    case MechanicObject.BrickWall:
      w.DataMapTanks[y].Values[x] = getDataBrickWall(Math.max(1, opts.hp ?? 2));
      break;
    case MechanicObject.SpawnPipe: {
      const id = getNextFreeId(w, 'spawnPipe');
      w.DataMapTanks[y].Values[x] = getDataSpawnPipe(id);
      syncPipesFromGrid(w);
      setPipeQueue(w.DataObjectSpawnPipes.find((p) => p.ID === id)!, [getDataItem(opts.defaultColor ?? 3)]);
      break;
    }
    case MechanicObject.GlassPipe:
    case MechanicObject.Pipe: {
      const id = getNextFreeId(w, 'pipe');
      const dir = opts.direction ?? DataDirection.Down;
      w.DataMapTanks[y].Values[x] = getDataPipe(id, dir, mechanic === MechanicObject.Pipe);
      syncPipesFromGrid(w);
      setPipeQueue(w.DataObjectPipes.find((p) => p.ID === id)!, [getDataItem(opts.defaultColor ?? 3)]);
      break;
    }
    default:
      break;
  }
  return next;
}

// ── Overlays ──

export function setOneWayAt(
  level: DataLevel,
  waveIndex: number,
  x: number,
  y: number,
  direction: DataDirection | null,
): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  w.DataObjectOneWays = w.DataObjectOneWays.filter((a) => !(a.Position.X === x && a.Position.Y === y));
  if (direction !== null) {
    w.DataObjectOneWays.push({ Position: { X: x, Y: y }, Direction: direction });
  }
  return next;
}

export function setGateAt(
  level: DataLevel,
  waveIndex: number,
  x: number,
  y: number,
  colorId: number | null,
): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  w.DataObjectGates = w.DataObjectGates.filter((g) => !(g.Position.X === x && g.Position.Y === y));
  if (colorId !== null && colorId > 0) {
    w.DataObjectGates.push({ Position: { X: x, Y: y }, IDColor: colorId });
  }
  return next;
}

export function rotatePipeAt(level: DataLevel, waveIndex: number, x: number, y: number): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  const val = w.DataMapTanks[y]?.Values[x];
  if (val === undefined) return level;
  const m = getMechanicObject(val);
  if (m !== MechanicObject.GlassPipe && m !== MechanicObject.Pipe) return level;

  const { id, direction } = convertDataPipe(val);
  const nextDir = rotateDirectionCW(direction);
  const isVertical = nextDir === DataDirection.Up || nextDir === DataDirection.Down;
  w.DataMapTanks[y].Values[x] = getDataPipe(id, nextDir, m === MechanicObject.Pipe);

  syncPipesFromGrid(w);

  // Also re-orient any queued multi-cell bars belonging to this pipe so they stay valid!
  const itemDir = isVertical ? DataDirection.Up : DataDirection.Right;
  const pipe = w.DataObjectPipes.find((p) => p.ID === id);
  if (pipe) {
    pipe.ListObjects = pipe.ListObjects.map((o) => {
      const it = convertDataItem(o.Id);
      return it.valid ? { ...o, Id: getDataItem(it.idColor, it.blockType, itemDir) } : o;
    });
  }
  return next;
}

export function placeMegaCrateAt(
  level: DataLevel,
  waveIndex: number,
  x: number,
  y: number,
  count = 3,
  overwrite = false,
): { level: DataLevel; placed: boolean } {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return { level, placed: false };
  const { columns, rows } = getWaveDimensions(w);
  if (x < 0 || y < 0 || x + 2 > columns || y + 2 > rows) return { level, placed: false };

  if (!overwrite) {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const owner = findCellOwner(w, x + dx, y + dy);
        if (owner && !(owner.kind === 'cell' && owner.mechanic === MechanicObject.Empty)) {
          return { level, placed: false };
        }
      }
    }
  }

  for (let dy = 0; dy < 2; dy++) {
    for (let dx = 0; dx < 2; dx++) {
      eraseCellInPlace(w, x + dx, y + dy);
    }
  }
  const id = getNextFreeId(w, 'megacrate');
  w.DataObjectMegaCrates.push({ ID: id, Position: { X: x, Y: y }, Arena: { X: 2, Y: 2 }, Count: Math.max(1, count) });
  return { level: next, placed: true };
}

export function updateMegaCrate(level: DataLevel, waveIndex: number, id: number, count: number): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  const b = w.DataObjectMegaCrates.find((item) => item.ID === id);
  if (b) b.Count = Math.max(1, count);
  return next;
}

export function removeMegaCrate(level: DataLevel, waveIndex: number, id: number): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  w.DataObjectMegaCrates = w.DataObjectMegaCrates.filter((b) => b.ID !== id);
  return next;
}

export function placeElevator(
  level: DataLevel,
  waveIndex: number,
  x: number,
  y: number,
  width: number,
  height: number,
  defaultColor = 3,
): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  const { columns, rows } = getWaveDimensions(w);
  const clampedW = Math.max(1, Math.min(width, columns - x));
  const clampedH = Math.max(1, Math.min(height, rows - y));
  const id = getNextFreeId(w, 'elevator');
  w.DataObjectElevators.push({
    ID: id,
    Position: { X: x, Y: y },
    Arena: { X: clampedW, Y: clampedH },
    HidePreview: false,
    ListObjects: [{ X: 0, Y: 0, Order: 0, Id: getDataItem(defaultColor, BlockType.Block1x1, DataDirection.Up, 0) }],
  });
  return next;
}

export function updateElevator(level: DataLevel, waveIndex: number, updated: DataObjectElevator): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  const idx = w.DataObjectElevators.findIndex((e) => e.ID === updated.ID);
  if (idx >= 0) w.DataObjectElevators[idx] = { ...updated, ListObjects: updated.ListObjects.map((o) => ({ ...o })) };
  return next;
}

export function removeElevator(level: DataLevel, waveIndex: number, id: number): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  w.DataObjectElevators = w.DataObjectElevators.filter((e) => e.ID !== id);
  return next;
}

export function addConnection(level: DataLevel, waveIndex: number, blockIds: number[]): DataLevel {
  const unique = [...new Set(blockIds)].filter((id) => id > 0).slice(0, 2);
  if (unique.length !== 2) return level;
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  // Each block can belong to at most one 2-block wooden plank connection
  const set = new Set(unique);
  w.DataConnections = w.DataConnections.filter((c) => !c.ListIDObjects.some((id) => set.has(id)));
  w.DataConnections.push({ ListIDObjects: unique });
  return next;
}

export function placeCurtain(
  level: DataLevel,
  waveIndex: number,
  x: number,
  y: number,
  width: number,
  height: number,
  requireScore = 2,
): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  const { columns, rows } = getWaveDimensions(w);
  const clampedW = Math.max(1, Math.min(width, columns - x));
  const clampedH = Math.max(1, Math.min(height, rows - y));
  const id = getNextFreeId(w, 'curtain');
  w.DataObjectCurtains.push({
    ID: id,
    Position: { X: x, Y: y },
    Arena: { X: clampedW, Y: clampedH },
    RequireScore: Math.max(1, requireScore),
  });
  return next;
}

export function updateCurtain(level: DataLevel, waveIndex: number, id: number, requireScore: number): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  const c = w.DataObjectCurtains.find((item) => item.ID === id);
  if (c) c.RequireScore = Math.max(1, requireScore);
  return next;
}

export function removeCurtain(level: DataLevel, waveIndex: number, id: number): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  w.DataObjectCurtains = w.DataObjectCurtains.filter((c) => c.ID !== id);
  return next;
}

export function removeConnectionAt(level: DataLevel, waveIndex: number, index: number): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  w.DataConnections.splice(index, 1);
  return next;
}

// ── Bus Queue Operations ──

export function addBus(level: DataLevel, waveIndex: number, colorId: number, capacity = 4): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  const id = getNextFreeId(w, 'bus');
  w.DataBusQueue.push(getDataBus(capacity, colorId, id, BusType.Normal));
  return next;
}

export function updateBus(
  level: DataLevel,
  waveIndex: number,
  busIndex: number,
  colorId: number,
  capacity: number,
  meta?: DataObjectBusMeta | null,
): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w || busIndex < 0 || busIndex >= w.DataBusQueue.length) return level;
  const existing = convertDataBus(w.DataBusQueue[busIndex]);
  w.DataBusQueue[busIndex] = getDataBus(capacity, colorId, existing.id, existing.type);

  const curMeta =
    meta !== undefined
      ? meta
      : w.DataObjectBusMetas.find((m) => m.BusID === existing.id) ?? null;

  w.DataObjectBusMetas = w.DataObjectBusMetas.filter((m) => m.BusID !== existing.id);
  if (curMeta) {
    const fixedMeta: DataObjectBusMeta = {
      BusID: existing.id,
      IDColorSecondary: curMeta.IDColorSecondary,
      PreSeatedCount: Math.max(0, Math.min(capacity, curMeta.PreSeatedCount)),
      ListIDColors:
        curMeta.ListIDColors.length === 0
          ? []
          : curMeta.ListIDColors.length >= capacity
            ? curMeta.ListIDColors.slice(0, capacity)
            : [...curMeta.ListIDColors, ...new Array<number>(capacity - curMeta.ListIDColors.length).fill(colorId)],
    };
    if (!isBusMetaDefault(fixedMeta)) {
      w.DataObjectBusMetas.push(fixedMeta);
    }
  }
  return next;
}

export function removeBus(level: DataLevel, waveIndex: number, busIndex: number): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w || busIndex < 0 || busIndex >= w.DataBusQueue.length) return level;
  const { id } = convertDataBus(w.DataBusQueue[busIndex]);
  w.DataBusQueue.splice(busIndex, 1);
  w.DataObjectBusMetas = w.DataObjectBusMetas.filter((m) => m.BusID !== id);
  return next;
}

export function reorderBus(level: DataLevel, waveIndex: number, fromIndex: number, toIndex: number): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= w.DataBusQueue.length || toIndex >= w.DataBusQueue.length) {
    return level;
  }
  const [item] = w.DataBusQueue.splice(fromIndex, 1);
  w.DataBusQueue.splice(toIndex, 0, item);
  return next;
}

/**
 * Splits a passenger count into allowed bus capacities (e.g. [6, 5, 4, 3, 2]) using DP.
 */
function splitIntoBusCapacities(total: number, allowed: readonly number[]): number[] {
  if (total <= 0) return [];
  const caps = [...allowed].sort((a, b) => b - a);
  const dp: Array<number[] | null> = new Array(total + 1).fill(null);
  dp[0] = [];
  for (let s = 1; s <= total; s++) {
    for (const c of caps) {
      if (s >= c && dp[s - c] !== null) {
        const cand = [...dp[s - c]!, c];
        if (!dp[s] || cand.length < dp[s]!.length) {
          dp[s] = cand;
        }
      }
    }
  }
  if (dp[total]) return dp[total]!;
  // Fallback greedy if count is 1 (no 1-seat bus exists)
  const out: number[] = [];
  let rem = total;
  for (const c of caps) {
    while (rem >= c) {
      out.push(c);
      rem -= c;
    }
  }
  if (rem > 0) out.push(rem);
  return out;
}

/**
 * Auto-generates a balanced DataBusQueue for the given wave, matching exact per-color passenger counts.
 * Interleaves colors round-robin so consecutive buses vary naturally.
 */
export function autoFillBuses(
  level: DataLevel,
  waveIndex: number,
  allowedCapacities: readonly number[] = GAME_COMPAT.BUS_CAPACITIES,
): DataLevel {
  const next = cloneLevel(level);
  const w = next.DataWaves[waveIndex];
  if (!w) return level;

  // Clear existing queue for this wave before computing balance
  w.DataBusQueue = [];
  w.DataObjectBusMetas = [];
  const balance = computePassengerBalance(next, waveIndex);

  const queuesByColor: Array<{ colorId: number; sizes: number[] }> = [];
  for (const row of balance.rows) {
    if (row.totalPassengers > 0) {
      queuesByColor.push({
        colorId: row.colorId,
        sizes: splitIntoBusCapacities(row.totalPassengers, allowedCapacities),
      });
    }
  }

  // Round-robin interleave across colors
  let busId = 1;
  let remaining = true;
  while (remaining) {
    remaining = false;
    for (const q of queuesByColor) {
      const cap = q.sizes.shift();
      if (cap !== undefined) {
        w.DataBusQueue.push(getDataBus(cap, q.colorId, busId++, BusType.Normal));
        remaining = true;
      }
    }
  }

  return next;
}

// ── Grid Resize, Trim, Color Swap, Mirror, Reassign IDs ──

export function resizeGridEdge(
  level: DataLevel,
  edge: 'top' | 'bottom' | 'left' | 'right',
  delta: 1 | -1,
  fillValue: bigint = EMPTY,
): DataLevel {
  const { columns, rows } = getLevelDimensions(level);
  const newCols = edge === 'left' || edge === 'right' ? columns + delta : columns;
  const newRows = edge === 'top' || edge === 'bottom' ? rows + delta : rows;
  if (
    newCols < GAME_COMPAT.MIN_GRID_SIZE ||
    newCols > GAME_COMPAT.MAX_GRID_SIZE ||
    newRows < GAME_COMPAT.MIN_GRID_SIZE ||
    newRows > GAME_COMPAT.MAX_GRID_SIZE
  ) {
    return level;
  }

  const next = cloneLevel(level);
  const shiftX = edge === 'left' ? delta : 0;
  const shiftY = edge === 'bottom' ? delta : 0;

  for (const w of next.DataWaves) {
    // 1. Resize DataMapTanks (remember row 0 = bottom, row R-1 = top!)
    if (edge === 'top') {
      if (delta === 1) w.DataMapTanks.push({ Values: new Array<bigint>(columns).fill(fillValue) });
      else w.DataMapTanks.pop();
    } else if (edge === 'bottom') {
      if (delta === 1) w.DataMapTanks.unshift({ Values: new Array<bigint>(columns).fill(fillValue) });
      else w.DataMapTanks.shift();
    } else if (edge === 'right') {
      for (const r of w.DataMapTanks) {
        if (delta === 1) r.Values.push(fillValue);
        else r.Values.pop();
      }
    } else if (edge === 'left') {
      for (const r of w.DataMapTanks) {
        if (delta === 1) r.Values.unshift(fillValue);
        else r.Values.shift();
      }
    }

    // 2. Prune out-of-bounds multi-cell blocks & orphan references when shrinking
    if (delta === -1) {
      const remainingBlockIds = new Set<number>();
      for (let ry = 0; ry < newRows; ry++) {
        for (let rx = 0; rx < newCols; rx++) {
          const v = w.DataMapTanks[ry].Values[rx];
          if (v <= 0n) continue;
          const info = convertDataBlockInfo(v);
          if (!info || info.HasUnknownShape) continue;
          const cells = getBlockCells(rx, ry, info.BlockType, info.Direction);
          if (cells.some((c) => c.x < 0 || c.y < 0 || c.x >= newCols || c.y >= newRows)) {
            w.DataMapTanks[ry].Values[rx] = EMPTY;
          } else {
            remainingBlockIds.add(info.ID);
          }
        }
      }
      w.DataConnections = w.DataConnections.filter(
        (c) => c.ListIDObjects.length === 2 && c.ListIDObjects.every((id) => remainingBlockIds.has(id)),
      );
    }
    syncPipesFromGrid(w);

    // 3. Shift overlays & prune out-of-bounds
    w.DataObjectOneWays = w.DataObjectOneWays.map((a) => ({
      ...a,
      Position: { X: a.Position.X + shiftX, Y: a.Position.Y + shiftY },
    })).filter((a) => a.Position.X >= 0 && a.Position.X < newCols && a.Position.Y >= 0 && a.Position.Y < newRows);

    w.DataObjectGates = w.DataObjectGates.map((g) => ({
      ...g,
      Position: { X: g.Position.X + shiftX, Y: g.Position.Y + shiftY },
    })).filter((g) => g.Position.X >= 0 && g.Position.X < newCols && g.Position.Y >= 0 && g.Position.Y < newRows);

    w.DataObjectMegaCrates = w.DataObjectMegaCrates.map((b) => ({
      ...b,
      Position: { X: b.Position.X + shiftX, Y: b.Position.Y + shiftY },
    })).filter(
      (b) =>
        b.Position.X >= 0 &&
        b.Position.Y >= 0 &&
        b.Position.X + b.Arena.X <= newCols &&
        b.Position.Y + b.Arena.Y <= newRows,
    );

    w.DataObjectElevators = w.DataObjectElevators.map((e) => ({
      ...e,
      Position: { X: e.Position.X + shiftX, Y: e.Position.Y + shiftY },
    })).filter(
      (e) =>
        e.Position.X >= 0 &&
        e.Position.Y >= 0 &&
        e.Position.X + e.Arena.X <= newCols &&
        e.Position.Y + e.Arena.Y <= newRows,
    );

    w.DataObjectCurtains = w.DataObjectCurtains.map((c) => ({
      ...c,
      Position: { X: c.Position.X + shiftX, Y: c.Position.Y + shiftY },
    })).filter(
      (c) =>
        c.Position.X >= 0 &&
        c.Position.Y >= 0 &&
        c.Position.X + c.Arena.X <= newCols &&
        c.Position.Y + c.Arena.Y <= newRows,
    );
  }

  return next;
}

export function autoTrimWalls(level: DataLevel): DataLevel {
  let cur = level;
  const allWavesRowIsWall = (lvl: DataLevel, rowIdx: number) =>
    lvl.DataWaves.every((w) => w.DataMapTanks[rowIdx].Values.every((v) => v === WALL));
  const allWavesColIsWall = (lvl: DataLevel, colIdx: number) =>
    lvl.DataWaves.every((w) => w.DataMapTanks.every((r) => r.Values[colIdx] === WALL));

  while (getLevelDimensions(cur).rows > GAME_COMPAT.MIN_GRID_SIZE && allWavesRowIsWall(cur, getLevelDimensions(cur).rows - 1)) {
    cur = resizeGridEdge(cur, 'top', -1);
  }
  while (getLevelDimensions(cur).rows > GAME_COMPAT.MIN_GRID_SIZE && allWavesRowIsWall(cur, 0)) {
    cur = resizeGridEdge(cur, 'bottom', -1);
  }
  while (getLevelDimensions(cur).columns > GAME_COMPAT.MIN_GRID_SIZE && allWavesColIsWall(cur, getLevelDimensions(cur).columns - 1)) {
    cur = resizeGridEdge(cur, 'right', -1);
  }
  while (getLevelDimensions(cur).columns > GAME_COMPAT.MIN_GRID_SIZE && allWavesColIsWall(cur, 0)) {
    cur = resizeGridEdge(cur, 'left', -1);
  }
  return cur;
}

export function swapColors(
  level: DataLevel,
  fromColor: number,
  toColor: number,
  bidirectional = true,
): DataLevel {
  if (fromColor === toColor || fromColor <= 0 || toColor <= 0) return level;
  const mapColor = (c: number) => {
    if (c === fromColor) return toColor;
    if (bidirectional && c === toColor) return fromColor;
    return c;
  };
  const next = cloneLevel(level);
  for (const w of next.DataWaves) {
    for (const r of w.DataMapTanks) {
      for (let x = 0; x < r.Values.length; x++) {
        const info = convertDataBlockInfo(r.Values[x]);
        if (!info) continue;
        info.IDColor = mapColor(info.IDColor);
        if (info.InnerColor > 0) info.InnerColor = mapColor(info.InnerColor);
        if (info.LockColor > 0) info.LockColor = mapColor(info.LockColor);
        if (info.CrateColor > 0) info.CrateColor = mapColor(info.CrateColor);
        r.Values[x] = getDataBlockInfo(info);
      }
    }
    for (const p of [...w.DataObjectSpawnPipes, ...w.DataObjectPipes]) {
      for (const o of p.ListObjects) {
        const it = convertDataItem(o.Id);
        if (it.valid) o.Id = getDataItem(mapColor(it.idColor), it.blockType, it.direction, it.id);
      }
    }
    for (const e of w.DataObjectElevators) {
      for (const q of e.ListObjects) {
        const info = convertDataBlockInfo(q.Id);
        if (!info) continue;
        if (info.IDColor > 0) info.IDColor = mapColor(info.IDColor);
        if (info.InnerColor > 0) info.InnerColor = mapColor(info.InnerColor);
        if (info.LockColor > 0) info.LockColor = mapColor(info.LockColor);
        if (info.CrateColor > 0) info.CrateColor = mapColor(info.CrateColor);
        q.Id = getDataBlockInfo(info);
      }
    }
    for (const g of w.DataObjectGates) g.IDColor = mapColor(g.IDColor);
    w.DataBusQueue = w.DataBusQueue.map((bv) => {
      const b = convertDataBus(bv);
      return getDataBus(b.capacity, mapColor(b.idColor), b.id, b.type);
    });
    for (const m of w.DataObjectBusMetas) {
      if (m.IDColorSecondary > 0) m.IDColorSecondary = mapColor(m.IDColorSecondary);
      m.ListIDColors = m.ListIDColors.map(mapColor);
    }
  }
  return next;
}

export function mirrorHorizontal(level: DataLevel): DataLevel {
  const next = cloneLevel(level);
  const { columns, rows } = getLevelDimensions(next);

  for (const w of next.DataWaves) {
    const newGrid = Array.from({ length: rows }, () => new Array<bigint>(columns).fill(EMPTY));

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const v = w.DataMapTanks[y].Values[x];
        if (v === EMPTY) continue;
        const m = getMechanicObject(v);
        if (m === MechanicObject.GlassPipe || m === MechanicObject.Pipe) {
          const d = convertDataPipe(v);
          newGrid[y][columns - 1 - x] = getDataPipe(
            d.id,
            mirrorDirectionHorizontal(d.direction),
            m === MechanicObject.Pipe,
          );
          continue;
        }
        const info = convertDataBlockInfo(v);
        if (!info || info.HasUnknownShape) {
          newGrid[y][columns - 1 - x] = v;
          continue;
        }
        const origCells = getBlockCells(x, y, info.BlockType, info.Direction);
        const mirroredCells = origCells.map((c) => ({ x: columns - 1 - c.x, y: c.y }));
        const found = findBlockShapeFromDataCells(mirroredCells);
        if (found) {
          info.BlockType = found.type;
          info.Direction = found.direction;
          newGrid[found.origin.y][found.origin.x] = getDataBlockInfo(info);
        }
      }
    }

    w.DataMapTanks = newGrid.map((vals) => ({ Values: vals }));
    syncPipesFromGrid(w);

    for (const a of w.DataObjectOneWays) {
      a.Position.X = columns - 1 - a.Position.X;
      a.Direction = mirrorDirectionHorizontal(a.Direction);
    }
    for (const g of w.DataObjectGates) {
      g.Position.X = columns - 1 - g.Position.X;
    }
    for (const b of w.DataObjectMegaCrates) {
      b.Position.X = columns - b.Position.X - b.Arena.X;
    }
    for (const e of w.DataObjectElevators) {
      e.Position.X = columns - e.Position.X - e.Arena.X;
      for (const q of e.ListObjects) {
        const info = convertDataBlockInfo(q.Id);
        if (info && !info.HasUnknownShape) {
          const origCells = getBlockCells(q.X, q.Y, info.BlockType, info.Direction);
          const mirroredCells = origCells.map((c) => ({ x: e.Arena.X - 1 - c.x, y: c.y }));
          const found = findBlockShapeFromDataCells(mirroredCells);
          if (found) {
            info.BlockType = found.type;
            info.Direction = found.direction;
            q.X = found.origin.x;
            q.Y = found.origin.y;
            q.Id = getDataBlockInfo(info);
            continue;
          }
        }
        q.X = e.Arena.X - 1 - q.X;
      }
    }
    for (const c of w.DataObjectCurtains) {
      c.Position.X = columns - c.Position.X - c.Arena.X;
    }
  }
  return next;
}

export function reassignAllIds(level: DataLevel): DataLevel {
  const next = cloneLevel(level);
  for (const w of next.DataWaves) {
    const blockMap = new Map<number, number>();
    const spawnPipeMap = new Map<number, number>();
    const pipeMap = new Map<number, number>();
    let nextBlockId = 1;
    let nextSpawnPipeId = 1;
    let nextPipeId = 1;

    for (const r of w.DataMapTanks) {
      for (let x = 0; x < r.Values.length; x++) {
        const v = r.Values[x];
        const m = getMechanicObject(v);
        if (m === MechanicObject.SpawnPipe) {
          const oldId = convertDataSpawnPipe(v);
          const newId = nextSpawnPipeId++;
          spawnPipeMap.set(oldId, newId);
          r.Values[x] = getDataSpawnPipe(newId);
        } else if (m === MechanicObject.GlassPipe || m === MechanicObject.Pipe) {
          const d = convertDataPipe(v);
          const newId = nextPipeId++;
          pipeMap.set(d.id, newId);
          r.Values[x] = getDataPipe(newId, d.direction, m === MechanicObject.Pipe);
        } else {
          const info = convertDataBlockInfo(v);
          if (info) {
            const newId = nextBlockId++;
            blockMap.set(info.ID, newId);
            info.ID = newId;
            r.Values[x] = getDataBlockInfo(info);
          }
        }
      }
    }

    w.DataConnections = w.DataConnections.map((c) => ({
      ListIDObjects: c.ListIDObjects.map((old) => blockMap.get(old) ?? old),
    }));

    for (const p of w.DataObjectSpawnPipes) p.ID = spawnPipeMap.get(p.ID) ?? p.ID;
    for (const p of w.DataObjectPipes) p.ID = pipeMap.get(p.ID) ?? p.ID;
    syncPipesFromGrid(w);

    w.DataObjectMegaCrates.forEach((b, idx) => {
      b.ID = idx + 1;
    });
    w.DataObjectElevators.forEach((e, idx) => {
      e.ID = idx + 1;
    });
    w.DataObjectCurtains.forEach((c, idx) => {
      c.ID = idx + 1;
    });

    const busMap = new Map<number, number>();
    w.DataBusQueue = w.DataBusQueue.map((bv, idx) => {
      const b = convertDataBus(bv);
      const newId = idx + 1;
      busMap.set(b.id, newId);
      return getDataBus(b.capacity, b.idColor, newId, b.type);
    });
    for (const m of w.DataObjectBusMetas) {
      m.BusID = busMap.get(m.BusID) ?? m.BusID;
    }
  }
  return next;
}

// ── Wave CRUD ──

export function addWave(level: DataLevel): DataLevel {
  const next = cloneLevel(level);
  const { columns, rows } = getLevelDimensions(next);
  next.DataWaves.push(createEmptyWave(columns || 6, rows || 6));
  return next;
}

export function duplicateWave(level: DataLevel, waveIndex: number): DataLevel {
  const next = cloneLevel(level);
  const src = next.DataWaves[waveIndex];
  if (!src) return level;
  next.DataWaves.splice(waveIndex + 1, 0, cloneWave(src));
  return next;
}

export function deleteWave(level: DataLevel, waveIndex: number): DataLevel {
  if (level.DataWaves.length <= 1) return level;
  const next = cloneLevel(level);
  next.DataWaves.splice(waveIndex, 1);
  return next;
}
