/**
 * Exact 1-to-1 port of BlockType.cs, BlockTypeTable.cs, DataDirection, and DataLevelConvert.GetBlockCells (Version 3).
 *
 * CRITICAL (Version 3): DataDirection matches HungryFrog (NOT clockwise!):
 * Up = 0, Down = 1, Left = 2, Right = 3.
 * Use CLOCKWISE_DIRECTIONS / quarterTurns(dir) for 90° CW rotations!
 */

export enum BlockType {
  Block1x1 = 0,
  Block1x2 = 1,
  Block1x3 = 2,
  Block1x4 = 3,
  Block2x2 = 4,
  Block2x3 = 5,
  Block7 = 6,
  BlockArrow = 7,
  BlockCross = 8,
  BlockDelta = 9,
  BlockJ = 10,
}

export enum DataDirection {
  Up = 0,
  Down = 1,
  Left = 2,
  Right = 3,
}

export const CLOCKWISE_DIRECTIONS: readonly DataDirection[] = [
  DataDirection.Up,
  DataDirection.Right,
  DataDirection.Down,
  DataDirection.Left,
];

export function quarterTurns(dir: DataDirection): number {
  const idx = CLOCKWISE_DIRECTIONS.indexOf(dir);
  return idx >= 0 ? idx : 0;
}

export interface CellCoord {
  x: number;
  y: number;
}

export interface BlockTypeMeta {
  type: BlockType;
  name: string;
  shortLabel: string;
  cellCount: number;
  drawing: readonly string[];
}

export const ALL_BLOCK_TYPES: readonly BlockTypeMeta[] = [
  { type: BlockType.Block1x1, name: '1×1', shortLabel: '1×1', cellCount: 1, drawing: ['#'] },
  { type: BlockType.Block1x2, name: '1×2', shortLabel: '1×2', cellCount: 2, drawing: ['#', '#'] },
  { type: BlockType.Block1x3, name: '1×3', shortLabel: '1×3', cellCount: 3, drawing: ['#', '#', '#'] },
  { type: BlockType.Block1x4, name: '1×4', shortLabel: '1×4', cellCount: 4, drawing: ['#', '#', '#', '#'] },
  { type: BlockType.Block2x2, name: '2×2', shortLabel: '2×2', cellCount: 4, drawing: ['##', '##'] },
  { type: BlockType.Block2x3, name: '2×3', shortLabel: '2×3', cellCount: 6, drawing: ['##', '##', '##'] },
  { type: BlockType.Block7, name: 'Shape 7', shortLabel: '7', cellCount: 4, drawing: ['##', '.#', '.#'] },
  { type: BlockType.BlockArrow, name: 'L-3', shortLabel: 'L3', cellCount: 3, drawing: ['#.', '##'] },
  { type: BlockType.BlockCross, name: 'Cross +', shortLabel: '+', cellCount: 5, drawing: ['.#.', '###', '.#.'] },
  { type: BlockType.BlockDelta, name: 'Shape T', shortLabel: 'T', cellCount: 4, drawing: ['.#.', '###'] },
  { type: BlockType.BlockJ, name: 'Shape J', shortLabel: 'J', cellCount: 4, drawing: ['.#', '.#', '##'] },
];

const MAX_SIZE = 4;

const cellsTable = new Map<string, readonly CellCoord[]>();
const sizeTable = new Map<string, { width: number; height: number }>();
const byKey = new Map<number, { type: BlockType; direction: DataDirection }>();

function readDrawing(rows: readonly string[]): CellCoord[] {
  const cells: CellCoord[] = [];
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      if (rows[y][x] === '#') cells.push({ x, y });
    }
  }
  return cells;
}

function turnClockwise(cells: readonly CellCoord[]): CellCoord[] {
  let height = 0;
  for (const c of cells) height = Math.max(height, c.y + 1);
  return cells.map((c) => ({ x: height - 1 - c.y, y: c.x }));
}

function keyOf(cells: readonly CellCoord[]): number {
  let key = 0;
  for (const c of cells) key |= 1 << (c.y * MAX_SIZE + c.x);
  return key;
}

// Precompute exact tables matching BlockTypeTable static ctor (iterates ClockwiseDirections!)
for (const meta of ALL_BLOCK_TYPES) {
  let cells = readDrawing(meta.drawing);
  for (const dir of CLOCKWISE_DIRECTIONS) {
    const k = `${meta.type}:${dir}`;
    cellsTable.set(k, cells);
    let width = 0;
    let height = 0;
    for (const c of cells) {
      width = Math.max(width, c.x + 1);
      height = Math.max(height, c.y + 1);
    }
    sizeTable.set(k, { width, height });
    const bitKey = keyOf(cells);
    if (!byKey.has(bitKey)) {
      byKey.set(bitKey, { type: meta.type, direction: dir });
    }
    cells = turnClockwise(cells);
  }
}

export interface ShapeOption {
  type: BlockType;
  direction: DataDirection;
  label: string;
  cells: readonly CellCoord[];
}

/** The direction that stands for this one: turns that give the same outline share the first of them. */
export function canonicalDirection(type: BlockType, direction: DataDirection): DataDirection {
  return byKey.get(keyOf(getShapeCells(type, direction)))?.direction ?? direction;
}

/** Every outline a block can have in the game: each type in each direction that looks different. */
export const ALL_SHAPES: readonly ShapeOption[] = ALL_BLOCK_TYPES.flatMap((meta) =>
  CLOCKWISE_DIRECTIONS.filter((d) => canonicalDirection(meta.type, d) === d).map((direction) => ({
    type: meta.type,
    direction,
    label: direction === DataDirection.Up ? meta.name : `${meta.name}, xoay ${quarterTurns(direction) * 90}°`,
    cells: getShapeCells(meta.type, direction),
  })),
);

export function isValidBlockType(v: number): v is BlockType {
  return Number.isInteger(v) && v >= BlockType.Block1x1 && v <= BlockType.BlockJ;
}

export function isValidDirection(v: number): v is DataDirection {
  return Number.isInteger(v) && v >= DataDirection.Up && v <= DataDirection.Right;
}

/** Cells in top-down screen/table coordinates (exact match to BlockTypeTable.Cells). */
export function getShapeCells(type: BlockType, direction: DataDirection): readonly CellCoord[] {
  return cellsTable.get(`${type}:${direction}`) ?? [{ x: 0, y: 0 }];
}

/** Bounding box of shape in given orientation. */
export function getShapeSize(type: BlockType, direction: DataDirection): { width: number; height: number } {
  return sizeTable.get(`${type}:${direction}`) ?? { width: 1, height: 1 };
}

/**
 * Exact port of DataLevelConvert.GetBlockCells:
 * Returns cells in DATA coordinates (X right, Y UP where row 0 is bottom),
 * given origin (originX, originY) = the block cell with lowest Y, then lowest X.
 */
export function getBlockCells(
  originX: number,
  originY: number,
  type: BlockType,
  direction: DataDirection,
): CellCoord[] {
  const { height } = getShapeSize(type, direction);
  const bottom = height - 1;
  const cells = getShapeCells(type, direction)
    .map((c) => ({ x: c.x, y: bottom - c.y }))
    .sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
  const localOriginX = cells[0].x;
  return cells.map((c) => ({ x: originX + c.x - localOriginX, y: originY + c.y }));
}

/**
 * Finds the matching (BlockType, DataDirection) for a set of DATA-coordinate cells (Y up).
 * Also returns the canonical origin (lowest Y, then lowest X).
 */
export function findBlockShapeFromDataCells(
  dataCells: readonly CellCoord[],
): { type: BlockType; direction: DataDirection; origin: CellCoord } | null {
  if (dataCells.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const c of dataCells) {
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.y > maxY) maxY = c.y;
  }
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  if (w > MAX_SIZE || h > MAX_SIZE) return null;

  // Convert data coords (Y up) to top-down table coords (Y down)
  const localTopDown = dataCells.map((c) => ({ x: c.x - minX, y: maxY - c.y }));
  const found = byKey.get(keyOf(localTopDown));
  if (!found) return null;

  const sorted = [...dataCells].sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
  return { type: found.type, direction: found.direction, origin: sorted[0] };
}

export function rotateDirectionCW(dir: DataDirection): DataDirection {
  return CLOCKWISE_DIRECTIONS[(quarterTurns(dir) + 1) % 4];
}

export function rotateDirectionCCW(dir: DataDirection): DataDirection {
  return CLOCKWISE_DIRECTIONS[(quarterTurns(dir) + 3) % 4];
}

export function mirrorDirectionHorizontal(dir: DataDirection): DataDirection {
  if (dir === DataDirection.Left) return DataDirection.Right;
  if (dir === DataDirection.Right) return DataDirection.Left;
  return dir;
}

export function directionLabel(dir: DataDirection): string {
  switch (dir) {
    case DataDirection.Up:
      return 'Up ↑';
    case DataDirection.Right:
      return 'Right →';
    case DataDirection.Down:
      return 'Down ↓';
    case DataDirection.Left:
      return 'Left ←';
  }
}

export function getBlockCellCount(type: BlockType): number {
  return ALL_BLOCK_TYPES[type]?.cellCount ?? 1;
}
