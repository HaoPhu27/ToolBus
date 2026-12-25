/**
 * High-DPI HTML5 Canvas 2D renderer for BusPop DataWave (row 0 = BOTTOM).
 * Lays out the board like the game (drawings in mechanicArt.ts) and adds the editor's own marks:
 * Key-Lock links, selection rings, hover ghosts, and optional step-map badges.
 */
import { getColorHex } from '@/core/color/ColorManager';
import { BlockType, CellCoord, DataDirection, quarterTurns, getBlockCells } from '@/core/constants/blockShapes';
import { BlockAxis, DataBlockInfo, DataWave, getWaveDimensions, MechanicObject } from '@/core/level/DataLevel';
import {
  convertDataBlockInfo,
  convertDataBrickWall,
  convertDataPipe,
  convertDataItem,
  convertDataLock,
  convertDataSpawnPipe,
  getCoreType,
  getMechanicObject,
} from '@/core/level/DataLevelConvert';
import {
  BlockCellGeom,
  BlockSkin,
  CELL_SIZE,
  cellGeoms,
  drawAxisArrow,
  drawBank,
  drawBlockBody,
  drawBlockHalo,
  drawBlockPipe,
  drawBomb,
  drawBrickWall,
  drawChain,
  drawClip,
  drawColorDot,
  drawColorLock,
  drawCount,
  drawCrateBadge,
  drawCurtain,
  drawElevator,
  drawElevatorQueue,
  drawFloor,
  drawGateFrame,
  drawGatePad,
  drawGrass,
  drawGrassLip,
  drawGrassTuft,
  drawIceShell,
  drawKey,
  drawLockCell,
  drawMegaCrate,
  drawOneWay,
  drawPadlock,
  drawQueueKeyBadge,
  drawRock,
  drawSpawnPipe,
  drawTag,
  roundRect,
} from './mechanicArt';
import { drawStation, drawStationGround, Station, STATION_H } from './station';

import { SimMove } from '@/core/solver/types';

export { CELL_SIZE };
export const BOARD_PAD = 36;

/** Canvas size for a board of this many cells, waiting slots and docks included. */
export const boardCanvasSize = (columns: number, rows: number) => ({
  width: columns * CELL_SIZE + BOARD_PAD * 2,
  height: BOARD_PAD + rows * CELL_SIZE + STATION_H,
});

export interface BlockPose {
  dx: number;
  dy: number;
  scale: number;
  alpha: number;
}

export interface BoardRenderOptions {
  wave: DataWave;
  station: Station;
  /** Draw only the objects, without ground, station and rulers (for a lifted copy). */
  objectsOnly?: boolean;
  /** Pipe queues are shown beside the pipes, so skip the dots on them. */
  hidePipeQueues?: boolean;
  /** Blocks drawn away from their cell or resized (offsets in cells, y up); they come out on top. */
  poses?: ReadonlyMap<number, BlockPose>;
  /** Where the dragged objects would land. */
  dropCells?: { cells: CellCoord[]; valid: boolean } | null;
  showIds: boolean;
  showCoords: boolean;
  showOverlays: boolean;
  showKeyLinks: boolean;
  selectedCell?: { x: number; y: number } | null;
  selectedMegaCrateId?: number | null;
  selectedElevatorId?: number | null;
  selectedCurtainId?: number | null;
  selectedBlockIds?: number[];
  highlightColorId?: number | null;
  hoverCell?: { x: number; y: number } | null;
  ghostCells?: { cells: CellCoord[]; colorHex: string; valid: boolean; direction?: DataDirection } | null;
  stepBadges?: Map<number, number[]>; // blockId -> step numbers (for Solution Guide)
  highlightBlockIds?: Set<number>; // for Replay/Hint highlighting
  activeMoveOverlay?: SimMove | null; // draws exact BFS path, landing ghost & match link!
}

export function dataToScreen(
  x: number,
  y: number,
  rows: number,
  cellSize = CELL_SIZE,
  pad = BOARD_PAD,
): { px: number; py: number } {
  return {
    px: pad + x * cellSize,
    py: pad + (rows - 1 - y) * cellSize,
  };
}

export function screenToData(
  localX: number,
  localY: number,
  columns: number,
  rows: number,
  cellSize = CELL_SIZE,
  pad = BOARD_PAD,
): { x: number; y: number } | null {
  const x = Math.floor((localX - pad) / cellSize);
  const screenRow = Math.floor((localY - pad) / cellSize);
  const y = rows - 1 - screenRow;
  if (x < 0 || x >= columns || y < 0 || y >= rows) return null;
  return { x, y };
}

/** Draws a rectangle with independent corner radii (0 on connected internal corners -> zero notch!). */
function roundRectPerCorner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  tl: number,
  tr: number,
  br: number,
  bl: number,
): void {
  const maxR = Math.min(w / 2, h / 2);
  const rTL = Math.min(tl, maxR);
  const rTR = Math.min(tr, maxR);
  const rBR = Math.min(br, maxR);
  const rBL = Math.min(bl, maxR);
  ctx.beginPath();
  ctx.moveTo(x + rTL, y);
  ctx.lineTo(x + w - rTR, y);
  if (rTR > 0) ctx.arcTo(x + w, y, x + w, y + rTR, rTR);
  ctx.lineTo(x + w, y + h - rBR);
  if (rBR > 0) ctx.arcTo(x + w, y + h, x + w - rBR, y + h, rBR);
  ctx.lineTo(x + rBL, y + h);
  if (rBL > 0) ctx.arcTo(x, y + h, x, y + h - rBL, rBL);
  ctx.lineTo(x, y + rTL);
  if (rTL > 0) ctx.arcTo(x, y, x + rTL, y, rTL);
  ctx.closePath();
}

/** Traces ONLY the exterior perimeter edges of a polyomino cell (never draws internal seams!). */
function strokeCellOuterEdges(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  hasTop: boolean,
  hasRight: boolean,
  hasBottom: boolean,
  hasLeft: boolean,
  r: number,
): void {
  const rTL = !hasTop && !hasLeft ? r : 0;
  const rTR = !hasTop && !hasRight ? r : 0;
  const rBR = !hasBottom && !hasRight ? r : 0;
  const rBL = !hasBottom && !hasLeft ? r : 0;

  ctx.beginPath();
  if (!hasTop) {
    ctx.moveTo(x + rTL, y);
    ctx.lineTo(x + w - rTR, y);
    if (rTR > 0) ctx.arcTo(x + w, y, x + w, y + rTR, rTR);
  }
  if (!hasRight) {
    ctx.moveTo(x + w, y + rTR);
    ctx.lineTo(x + w, y + h - rBR);
    if (rBR > 0) ctx.arcTo(x + w, y + h, x + w - rBR, y + h, rBR);
  }
  if (!hasBottom) {
    ctx.moveTo(x + w - rBR, y + h);
    ctx.lineTo(x + rBL, y + h);
    if (rBL > 0) ctx.arcTo(x, y + h, x, y + h - rBL, rBL);
  }
  if (!hasLeft) {
    ctx.moveTo(x, y + h - rBL);
    ctx.lineTo(x, y + rTL);
    if (rTL > 0) ctx.arcTo(x, y, x + rTL, y, rTL);
  }
  ctx.stroke();
}

function drawDirectionArrow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  dir: DataDirection,
  size: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((quarterTurns(dir) * Math.PI) / 2); // DataDirection is not clockwise
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.72, size * 0.45);
  ctx.lineTo(0, size * 0.12);
  ctx.lineTo(-size * 0.72, size * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  bg: string,
  fg: string,
  fontSize = 11,
): void {
  ctx.save();
  ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
  const tw = ctx.measureText(text).width;
  const bw = Math.max(tw + 10, fontSize + 8);
  const bh = fontSize + 7;
  roundRect(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 5);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 0.5);
  ctx.restore();
}

/** Clip across the longest shared edge of two stuck blocks. */
function drawConnection(
  ctx: CanvasRenderingContext2D,
  ids: number[],
  blocks: Map<number, { originX: number; originY: number; info: DataBlockInfo }>,
  rows: number,
): void {
  const [a, b] = ids.map((id) => blocks.get(id));
  if (!a || !b) return;
  const cellsA = getBlockCells(a.originX, a.originY, a.info.BlockType, a.info.Direction);
  const cellsB = new Set(getBlockCells(b.originX, b.originY, b.info.BlockType, b.info.Direction).map((c) => `${c.x},${c.y}`));
  let best: { cells: CellCoord[]; dx: number; dy: number } = { cells: [], dx: 0, dy: 0 };
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const cells = cellsA.filter((c) => cellsB.has(`${c.x + dx},${c.y + dy}`));
    if (cells.length > best.cells.length) best = { cells, dx, dy };
  }
  const color = (info: DataBlockInfo) =>
    getCoreType(info) === MechanicObject.Stone ? '#999691' : getCoreType(info) === MechanicObject.Hidden ? '#5B6479' : getColorHex(info.IDColor);
  const center = (cells: CellCoord[]) => {
    const pts = cells.map((c) => dataToScreen(c.x, c.y, rows));
    return {
      cx: pts.reduce((s, p) => s + p.px, 0) / pts.length + CELL_SIZE / 2,
      cy: pts.reduce((s, p) => s + p.py, 0) / pts.length + CELL_SIZE / 2,
    };
  };
  if (best.cells.length === 0) {
    // Invalid in the game (blocks must touch): keep the link visible so it can be fixed
    const [p, q] = [center(cellsA), center([...cellsB].map((k) => ({ x: Number(k.split(',')[0]), y: Number(k.split(',')[1]) })))];
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = '#FF453A';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(p.cx, p.cy);
    ctx.lineTo(q.cx, q.cy);
    ctx.stroke();
    ctx.restore();
    return;
  }
  const { cx, cy } = center(best.cells);
  const half = CELL_SIZE / 2;
  drawClip(ctx, cx + best.dx * half, cy - best.dy * half, best.cells.length, best.dx !== 0, color(a.info), color(b.info));
}

/** Where the game puts a badge: the middle of the block, or between two cells along `axis` (null = plain middle). */
function badgeSpot(geoms: BlockCellGeom[], axis: BlockAxis | null): { cx: number; cy: number; between: boolean } {
  const xs = geoms.map((g) => g.x);
  const ys = geoms.map((g) => g.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const mid = { cx: (x0 + x1 + CELL_SIZE) / 2, cy: (y0 + y1 + CELL_SIZE) / 2 };
  const cols = Math.round((x1 - x0) / CELL_SIZE) + 1;
  const rows = Math.round((y1 - y0) / CELL_SIZE) + 1;
  if (geoms.length === cols * rows) {
    const between = axis === BlockAxis.Horizontal ? cols > 1 : axis === BlockAxis.Vertical ? rows > 1 : false;
    return { ...mid, between };
  }
  const nearest = (spots: Array<{ cx: number; cy: number }>) =>
    spots.reduce((a, b) => (Math.hypot(b.cx - mid.cx, b.cy - mid.cy) < Math.hypot(a.cx - mid.cx, a.cy - mid.cy) ? b : a));
  const half = CELL_SIZE / 2;
  const pairs = geoms
    .filter((g) => (axis === BlockAxis.Horizontal && g.hasRight) || (axis === BlockAxis.Vertical && g.hasBottom))
    .map((g) =>
      axis === BlockAxis.Horizontal
        ? { cx: g.x + CELL_SIZE, cy: g.y + half }
        : { cx: g.x + half, cy: g.y + CELL_SIZE },
    );
  if (pairs.length > 0) return { ...nearest(pairs), between: true };
  return { ...nearest(geoms.map((g) => ({ cx: g.x + half, cy: g.y + half }))), between: false };
}

/** Draws one block with everything the game shows on it, plus small tags for values the game hides. */
export function drawBlock(ctx: CanvasRenderingContext2D, info: DataBlockInfo, geoms: BlockCellGeom[]): void {
  const core = getCoreType(info);
  const frozen = info.Type === MechanicObject.Ice;
  const chained = info.Type === MechanicObject.ChainLock;
  const single = geoms.length === 1;
  const { cx, cy } = badgeSpot(geoms, null);
  const twoLayer = core === MechanicObject.TwoLayer || core === MechanicObject.KeyTwoLayer;

  const skin: BlockSkin =
    core === MechanicObject.Stone
      ? { kind: 'stone' }
      : core === MechanicObject.Hidden
        ? { kind: 'hidden' }
        : core === MechanicObject.Crate
          ? { kind: 'crate', colorId: info.CrateColor }
          : { kind: 'color', colorId: info.IDColor, innerColorId: twoLayer ? info.InnerColor : 0 };
  drawBlockBody(ctx, geoms, skin, core === MechanicObject.AxisBlock && single);

  if (core === MechanicObject.AxisBlock) {
    const spot = badgeSpot(geoms, info.Axis);
    drawAxisArrow(ctx, spot.cx, spot.cy, info.Axis, spot.between);
  } else if (core === MechanicObject.ColorLock) {
    drawColorLock(ctx, geoms, cx, cy, info.LockColor);
  } else if (core === MechanicObject.Crate) {
    drawCrateBadge(ctx, cx, cy, info.CrateColor);
  }

  if (frozen) drawIceShell(ctx, geoms);

  // A single cell under a chain has no room for both, so the game shrinks the padlock into the bottom-left corner
  const hasBadge = core !== MechanicObject.Block && core !== MechanicObject.Stone && core !== MechanicObject.TwoLayer;
  const smallLock = chained && single && hasBadge;
  if (chained) {
    const lock = lockSpot(geoms, cx, cy, hasBadge && !single);
    const row = geoms.filter((g) => Math.abs(g.y + CELL_SIZE / 2 - lock.cy) <= CELL_SIZE / 2 + 1);
    const col = geoms.filter((g) => Math.abs(g.x + CELL_SIZE / 2 - lock.cx) <= CELL_SIZE / 2 + 1);
    const pad = 6;
    drawChain(ctx, Math.min(...row.map((g) => g.x)) + pad, lock.cy, Math.max(...row.map((g) => g.x)) + CELL_SIZE - pad, lock.cy);
    drawChain(ctx, lock.cx, Math.min(...col.map((g) => g.y)) + pad, lock.cx, Math.max(...col.map((g) => g.y)) + CELL_SIZE - pad);
  }

  if (core === MechanicObject.Bomb) {
    if (smallLock) drawBomb(ctx, cx + 9, cy - 7, info.Bomb, 0.8);
    else drawBomb(ctx, cx, cy, info.Bomb);
  } else if (core === MechanicObject.Hidden) {
    const near = single ? { x: cx + 14, y: cy + 11 } : { x: cx, y: cy };
    drawCount(ctx, info.Hidden, near.x, near.y, single ? 25 : 30);
  } else if (core === MechanicObject.QueueKey) {
    drawQueueKeyBadge(ctx, cx, cy, smallLock ? 0.75 : 1);
  } else if (core === MechanicObject.KeyBlock || core === MechanicObject.KeyTwoLayer) {
    drawKey(ctx, cx, cy, info.KeyId);
    drawTag(ctx, `K${info.KeyId}`, geoms[0].x + CELL_SIZE - 15, geoms[0].y + CELL_SIZE - 13);
  }

  if (chained) {
    const lock = smallLock ? { cx: cx - 14, cy: cy + 11 } : lockSpot(geoms, cx, cy, hasBadge && !single);
    drawPadlock(ctx, lock.cx, lock.cy, info.ChainKeyId, smallLock ? 0.62 : 1.05);
    drawTag(ctx, `K${info.ChainKeyId}`, geoms[0].x + CELL_SIZE - 14, geoms[0].y + 12);
    if (info.ChainKeyCount > 1) drawCount(ctx, info.ChainKeyCount, lock.cx + (smallLock ? 12 : 18), lock.cy + 14, 20);
  }
  if (frozen) {
    const centerTaken = core !== MechanicObject.Block && core !== MechanicObject.Stone && core !== MechanicObject.TwoLayer;
    drawCount(ctx, info.Ice, cx + (centerTaken ? 16 : 0), cy + (centerTaken ? 15 : 0), centerTaken ? 22 : 30, '#E8FBFF');
  }

  // Colors the player cannot see yet
  if (core === MechanicObject.Hidden || core === MechanicObject.Crate) {
    const corner = geoms.reduce((a, b) => (b.y < a.y || (b.y === a.y && b.x < a.x) ? b : a));
    drawColorDot(ctx, info.IDColor, corner.x + 13, corner.y + 13);
  }
}

/** The game keeps the padlock off a badge by moving it to the cell farthest from the middle. */
function lockSpot(geoms: BlockCellGeom[], cx: number, cy: number, avoidMiddle: boolean): { cx: number; cy: number } {
  if (!avoidMiddle) return { cx, cy };
  const half = CELL_SIZE / 2;
  return geoms
    .map((g) => ({ cx: g.x + half, cy: g.y + half }))
    .reduce((a, b) => (Math.hypot(b.cx - cx, b.cy - cy) > Math.hypot(a.cx - cx, a.cy - cy) ? b : a));
}

/** Lawn, sand floor, rulers and the station: everything that lies under the objects. */
function drawGround(ctx: CanvasRenderingContext2D, opts: BoardRenderOptions): void {
  const { wave } = opts;
  const { columns, rows } = getWaveDimensions(wave);
  const boardW = columns * CELL_SIZE;
  const boardH = rows * CELL_SIZE;

  // 1. Grass around and under the board
  drawGrass(ctx, BOARD_PAD - 10, BOARD_PAD - 10, boardW + 20, boardH + 20, 16);

  // 2. Sand floor, or grass on Wall cells
  const stationTop = BOARD_PAD + boardH;
  // Below row 0 the sand of the station begins, so that side is open
  const isWall = (x: number, y: number) =>
    y >= 0 && (
    x < 0 || x >= columns || y >= rows ||
    getMechanicObject(wave.DataMapTanks[y].Values[x]) === MechanicObject.Wall);
  const floorRadii = (x: number, y: number) => {
    const [up, down, left, right] = [isWall(x, y + 1), isWall(x, y - 1), isWall(x - 1, y), isWall(x + 1, y)];
    return [up && left, up && right, down && right, down && left].map((rounded) => (rounded ? 14 : 0));
  };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      if (isWall(x, y)) continue;
      const { px, py } = dataToScreen(x, y, rows);
      drawGrassLip(ctx, px, py, floorRadii(x, y));
    }
  }
  const openColumns = Array.from({ length: columns }, (_, x) => x).filter((x) => !isWall(x, 0));
  const canvasW = boardW + BOARD_PAD * 2;
  drawStationGround(ctx, canvasW, stationTop, BOARD_PAD, CELL_SIZE, openColumns);
  drawStation(ctx, opts.station, canvasW, stationTop);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const { px, py } = dataToScreen(x, y, rows);
      if (isWall(x, y)) {
        drawGrassTuft(ctx, px, py, x, y);
      } else {
        const radii = floorRadii(x, y);
        drawFloor(ctx, px, py, (x + y) % 2 === 0, radii);
        if (isWall(x, y + 1)) drawBank(ctx, px, py, radii[0], radii[1]);
      }
      if (opts.showCoords) {
        ctx.fillStyle = 'rgba(70, 45, 20, 0.6)';
        ctx.font = '600 9px monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`${x},${y}`, px + 4, py + 3);
      }
    }
  }

  // Axis labels along left (Y) and top (X)
  ctx.save();
  ctx.fillStyle = '#3F6B14';
  ctx.font = '700 12px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let x = 0; x < columns; x++) {
    ctx.fillText(String(x), BOARD_PAD + x * CELL_SIZE + CELL_SIZE / 2, BOARD_PAD - 19);
  }
  for (let y = 0; y < rows; y++) {
    const { py } = dataToScreen(0, y, rows);
    ctx.fillText(String(y), BOARD_PAD - 20, py + CELL_SIZE / 2);
  }
  ctx.restore();
}

export function renderBoard(ctx: CanvasRenderingContext2D, opts: BoardRenderOptions): void {
  const { wave } = opts;
  const { columns, rows } = getWaveDimensions(wave);
  if (columns <= 0 || rows <= 0) return;

  if (!opts.objectsOnly) drawGround(ctx, opts);

  // 3. Floor objects under blocks: Elevators, OneWays, Gate pads
  const occupied = new Set<string>();
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const info = convertDataBlockInfo(wave.DataMapTanks[y].Values[x]);
      if (!info || info.HasUnknownShape) continue;
      for (const c of getBlockCells(x, y, info.BlockType, info.Direction)) occupied.add(`${c.x},${c.y}`);
    }
  }
  if (opts.showOverlays) {
    for (const e of wave.DataObjectElevators) {
      const { px, py } = dataToScreen(e.Position.X, e.Position.Y + e.Arena.Y - 1, rows);
      let hasBlock = false;
      for (let dy = 0; dy < e.Arena.Y; dy++) {
        for (let dx = 0; dx < e.Arena.X; dx++) hasBlock ||= occupied.has(`${e.Position.X + dx},${e.Position.Y + dy}`);
      }
      drawElevator(ctx, px, py, e.Arena.X * CELL_SIZE, e.Arena.Y * CELL_SIZE, hasBlock, opts.selectedElevatorId === e.ID);
    }
    for (const a of wave.DataObjectOneWays) {
      const { px, py } = dataToScreen(a.Position.X, a.Position.Y, rows);
      drawOneWay(ctx, px, py, a.Direction);
    }
    for (const g of wave.DataObjectGates) {
      const { px, py } = dataToScreen(g.Position.X, g.Position.Y, rows);
      drawGatePad(ctx, px, py, g.IDColor);
    }
  }

  const queueItems = (p: { ListObjects: ReadonlyArray<{ Id: bigint }> } | undefined) =>
    (p?.ListObjects ?? [])
      .map((o) => convertDataItem(o.Id))
      .filter((it) => it.valid)
      .map((it) => ({ colorId: it.idColor, cells: getBlockCells(0, 0, it.blockType, it.direction).length }));
  const spawnPipes = new Map(wave.DataObjectSpawnPipes.map((p) => [p.ID, p]));
  const pipes = new Map(wave.DataObjectPipes.map((p) => [p.ID, p]));

  // Track centers & info for clips, Key-Lock links & Move Path Overlay
  const blockCenters = new Map<number, { cx: number; cy: number }>();
  const blockInfos = new Map<number, { originX: number; originY: number; info: DataBlockInfo }>();
  const keyBlockCenters: Array<{ keyId: number; cx: number; cy: number }> = [];
  const lockCenters: Array<{ keyId: number; cx: number; cy: number }> = [];

  const posed: Array<() => void> = [];

  // 4. Obstacles, spawners & blocks, top row first so lower ones overlap like in the game
  for (let y = rows - 1; y >= 0; y--) {
    for (let x = 0; x < columns; x++) {
      const v = wave.DataMapTanks[y].Values[x];
      const m = getMechanicObject(v);
      const { px, py } = dataToScreen(x, y, rows);

      if (m === MechanicObject.StaticRock) {
        drawRock(ctx, px, py);
        continue;
      }
      if (m === MechanicObject.Lock) {
        const keyId = convertDataLock(v);
        lockCenters.push({ keyId, cx: px + CELL_SIZE / 2, cy: py + CELL_SIZE / 2 });
        drawLockCell(ctx, px, py, keyId);
        continue;
      }
      if (m === MechanicObject.BrickWall) {
        drawBrickWall(ctx, px, py, convertDataBrickWall(v));
        continue;
      }
      if (m === MechanicObject.SpawnPipe) {
        drawSpawnPipe(ctx, px, py, queueItems(spawnPipes.get(convertDataSpawnPipe(v))).map((it) => it.colorId));
        continue;
      }
      if (m === MechanicObject.GlassPipe || m === MechanicObject.Pipe) {
        const { id, direction } = convertDataPipe(v);
        drawBlockPipe(ctx, px, py, direction, m === MechanicObject.GlassPipe, queueItems(pipes.get(id)), !opts.hidePipeQueues);
        continue;
      }

      const info = convertDataBlockInfo(v);
      if (!info || info.HasUnknownShape) continue;

      const geoms = cellGeoms(getBlockCells(x, y, info.BlockType, info.Direction), (cx, cy) => dataToScreen(cx, cy, rows));
      const centerX = geoms.reduce((sum, g) => sum + g.x, 0) / geoms.length + CELL_SIZE / 2;
      const centerY = geoms.reduce((sum, g) => sum + g.y, 0) / geoms.length + CELL_SIZE / 2;
      blockCenters.set(info.ID, { cx: centerX, cy: centerY });
      blockInfos.set(info.ID, { originX: x, originY: y, info });
      if (info.KeyId > 0) keyBlockCenters.push({ keyId: info.KeyId, cx: centerX, cy: centerY });
      if (info.Type === MechanicObject.ChainLock) lockCenters.push({ keyId: info.ChainKeyId, cx: centerX, cy: centerY });

      const drawAll = () => {
      if (opts.highlightBlockIds?.has(info.ID)) drawBlockHalo(ctx, geoms, '#1FB84A');
      else if (opts.selectedBlockIds?.includes(info.ID)) drawBlockHalo(ctx, geoms, '#0A84FF');

      const hl = opts.highlightColorId;
      ctx.save();
      if (hl != null && info.IDColor !== hl && info.InnerColor !== hl) ctx.globalAlpha = 0.25;
      drawBlock(ctx, info, geoms);
      ctx.restore();

      if (opts.showIds) {
        ctx.save();
        ctx.font = '700 9px monospace';
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        roundRect(ctx, px + 5, py + CELL_SIZE - 17, 18, 12, 3);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(info.ID), px + 14, py + CELL_SIZE - 10.5);
        ctx.restore();
      }

      const steps = opts.stepBadges?.get(info.ID);
      if (steps && steps.length > 0) {
        drawBadge(ctx, centerX, centerY - 16, `#${steps.join(',')}`, '#30D158', '#061A0B', 11);
      }
      };
      const pose = opts.poses?.get(info.ID);
      if (!pose) {
        drawAll();
        continue;
      }
      posed.push(() => {
        ctx.save();
        ctx.globalAlpha = pose.alpha;
        ctx.translate(centerX + pose.dx * CELL_SIZE, centerY - pose.dy * CELL_SIZE);
        ctx.scale(pose.scale, pose.scale);
        ctx.translate(-centerX, -centerY);
        drawAll();
        ctx.restore();
      });
    }
  }
  for (const draw of posed) draw();

  // 5. Things standing over the blocks: clips, gate frames, elevator contents, mega crates, curtains
  if (opts.showOverlays) {
    for (const conn of wave.DataConnections) {
      const pose = opts.poses?.get(conn.ListIDObjects[0]);
      ctx.save();
      if (pose) ctx.translate(pose.dx * CELL_SIZE, -pose.dy * CELL_SIZE);
      drawConnection(ctx, conn.ListIDObjects, blockInfos, rows);
      ctx.restore();
    }
    for (const g of wave.DataObjectGates) {
      const { px, py } = dataToScreen(g.Position.X, g.Position.Y, rows);
      drawGateFrame(ctx, px, py, g.IDColor);
    }
    for (const e of wave.DataObjectElevators) {
      const { px, py } = dataToScreen(e.Position.X, e.Position.Y + e.Arena.Y - 1, rows);
      const floors: number[][] = [];
      for (const o of e.ListObjects) (floors[o.Order] ??= []).push(convertDataBlockInfo(o.Id)?.IDColor ?? 0);
      drawElevatorQueue(ctx, px, py, e.Arena.X * CELL_SIZE, floors.filter(Boolean));
    }
  }
  for (const b of wave.DataObjectMegaCrates) {
    const { px, py } = dataToScreen(b.Position.X, b.Position.Y + b.Arena.Y - 1, rows);
    drawMegaCrate(ctx, px, py, b.Arena.X * CELL_SIZE, b.Arena.Y * CELL_SIZE, b.Count, opts.selectedMegaCrateId === b.ID);
  }
  if (opts.showOverlays) {
    for (const c of wave.DataObjectCurtains) {
      const { px, py } = dataToScreen(c.Position.X, c.Position.Y + c.Arena.Y - 1, rows);
      drawCurtain(ctx, px, py, c.Arena.X * CELL_SIZE, c.Arena.Y * CELL_SIZE, c.RequireScore, opts.selectedCurtainId === c.ID);
    }
  }

  // 7. Key ↔ Lock visual links
  if (opts.showKeyLinks) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const k of keyBlockCenters) {
      for (const l of lockCenters) {
        if (k.keyId !== l.keyId) continue;
        for (const [color, width] of [['rgba(42,33,64,0.8)', 5], ['#FFD60A', 2.4]] as const) {
          ctx.setLineDash([6, 7]);
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.beginPath();
          ctx.moveTo(k.cx, k.cy);
          ctx.lineTo(l.cx, l.cy);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // 8. Selected cell highlight ring
  if (opts.selectedCell) {
    const { px, py } = dataToScreen(opts.selectedCell.x, opts.selectedCell.y, rows);
    ctx.save();
    ctx.strokeStyle = '#0A84FF';
    ctx.lineWidth = 2.5;
    roundRect(ctx, px + 1, py + 1, CELL_SIZE - 2, CELL_SIZE - 2, 7);
    ctx.stroke();
    ctx.restore();
  }

  // Landing spot of a drag
  if (opts.dropCells) {
    const { cells, valid } = opts.dropCells;
    ctx.save();
    ctx.setLineDash([7, 4]);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = valid ? '#0A84FF' : '#FF3B30';
    ctx.fillStyle = valid ? 'rgba(10, 132, 255, 0.35)' : 'rgba(255, 59, 48, 0.4)';
    for (const c of cells) {
      const { px, py } = dataToScreen(c.x, c.y, rows);
      roundRect(ctx, px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4, 11);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 9. Hover / Ghost preview (Seamless contiguous Green = valid, Red = blocked)
  if (opts.ghostCells && opts.ghostCells.cells.length > 0) {
    const ghostSet = new Set(opts.ghostCells.cells.map((c) => `${c.x},${c.y}`));
    const gInset = 3;
    const gR = 9;
    ctx.save();
    for (const c of opts.ghostCells.cells) {
      if (c.x < 0 || c.y < 0 || c.x >= columns || c.y >= rows) continue;
      const { px, py } = dataToScreen(c.x, c.y, rows);
      const hasTop = ghostSet.has(`${c.x},${c.y + 1}`);
      const hasBottom = ghostSet.has(`${c.x},${c.y - 1}`);
      const hasLeft = ghostSet.has(`${c.x - 1},${c.y}`);
      const hasRight = ghostSet.has(`${c.x + 1},${c.y}`);
      const rx = px + (hasLeft ? 0 : gInset);
      const ry = py + (hasTop ? 0 : gInset);
      const rw = CELL_SIZE - (hasLeft ? 0 : gInset) - (hasRight ? -0.6 : gInset);
      const rh = CELL_SIZE - (hasTop ? 0 : gInset) - (hasBottom ? -0.6 : gInset);
      roundRectPerCorner(
        ctx,
        rx,
        ry,
        rw,
        rh,
        !hasTop && !hasLeft ? gR : 0,
        !hasTop && !hasRight ? gR : 0,
        !hasBottom && !hasRight ? gR : 0,
        !hasBottom && !hasLeft ? gR : 0,
      );
      ctx.fillStyle = opts.ghostCells.valid ? 'rgba(48, 209, 88, 0.34)' : 'rgba(255, 69, 58, 0.40)';
      ctx.fill();

      if (opts.ghostCells.valid && opts.ghostCells.direction !== undefined) {
        drawDirectionArrow(ctx, px + CELL_SIZE / 2, py + CELL_SIZE / 2, opts.ghostCells.direction, 13, '#FFFFFF');
      } else if (!opts.ghostCells.valid) {
        ctx.strokeStyle = 'rgba(255, 130, 122, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px + 18, py + 18);
        ctx.lineTo(px + CELL_SIZE - 18, py + CELL_SIZE - 18);
        ctx.moveTo(px + CELL_SIZE - 18, py + 18);
        ctx.lineTo(px + 18, py + CELL_SIZE - 18);
        ctx.stroke();
      }
    }
    // Outer perimeter border of ghost
    ctx.strokeStyle = opts.ghostCells.valid ? '#30D158' : '#FF453A';
    ctx.lineWidth = 2.5;
    for (const c of opts.ghostCells.cells) {
      if (c.x < 0 || c.y < 0 || c.x >= columns || c.y >= rows) continue;
      const { px, py } = dataToScreen(c.x, c.y, rows);
      const hasTop = ghostSet.has(`${c.x},${c.y + 1}`);
      const hasBottom = ghostSet.has(`${c.x},${c.y - 1}`);
      const hasLeft = ghostSet.has(`${c.x - 1},${c.y}`);
      const hasRight = ghostSet.has(`${c.x + 1},${c.y}`);
      const rx = px + (hasLeft ? 0 : gInset);
      const ry = py + (hasTop ? 0 : gInset);
      const ow = CELL_SIZE - (hasLeft ? 0 : gInset) - (hasRight ? 0 : gInset);
      const oh = CELL_SIZE - (hasTop ? 0 : gInset) - (hasBottom ? 0 : gInset);
      strokeCellOuterEdges(ctx, rx, ry, ow, oh, hasTop, hasRight, hasBottom, hasLeft, gR);
    }
    ctx.restore();
  } else if (opts.hoverCell) {
    const { px, py } = dataToScreen(opts.hoverCell.x, opts.hoverCell.y, rows);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4, 7);
    ctx.stroke();
    ctx.restore();
  }

  // 10. Step-by-Step Solution / Hint Move Path & Match Overlay
  if (opts.activeMoveOverlay) {
    const mv = opts.activeMoveOverlay;
    const movingRec = blockInfos.get(mv.moveBlockId);
    const partnerId = mv.blockBId >= 0 ? (mv.blockAId === mv.moveBlockId ? mv.blockBId : mv.blockAId) : -1;
    const partnerCenter = partnerId >= 0 ? blockCenters.get(partnerId) : undefined;

    if (movingRec) {
      const { info, originX, originY } = movingRec;
      // Offset from origin cell center to block's true centroid
      const originCenter = dataToScreen(originX, originY, rows);
      const origPt = blockCenters.get(mv.moveBlockId) ?? {
        cx: originCenter.px + CELL_SIZE / 2,
        cy: originCenter.py + CELL_SIZE / 2,
      };
      const centroidDx = origPt.cx - (originCenter.px + CELL_SIZE / 2);
      const centroidDy = origPt.cy - (originCenter.py + CELL_SIZE / 2);

      // Draw landing ghost silhouette at (targetX, targetY)
      const targetCells = getBlockCells(mv.targetX, mv.targetY, info.BlockType, info.Direction);
      ctx.save();
      for (const tc of targetCells) {
        if (tc.x < 0 || tc.y < 0 || tc.x >= columns || tc.y >= rows) continue;
        const { px, py } = dataToScreen(tc.x, tc.y, rows);
        roundRect(ctx, px + 4, py + 4, CELL_SIZE - 8, CELL_SIZE - 8, 8);
        ctx.fillStyle = mv.blockBId >= 0 ? 'rgba(48, 209, 88, 0.28)' : 'rgba(10, 132, 255, 0.28)';
        ctx.fill();
        ctx.setLineDash([5, 3]);
        ctx.strokeStyle = mv.blockBId >= 0 ? '#30D158' : '#38A3FF';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Draw exact BFS path polyline with arrowhead
      const pathNodes =
        mv.path && mv.path.length >= 2
          ? mv.path
          : [
              { x: originX, y: originY },
              { x: mv.targetX, y: mv.targetY },
            ];
      const screenPts = pathNodes.map((n) => {
        const sc = dataToScreen(n.x, n.y, rows);
        return { x: sc.px + CELL_SIZE / 2 + centroidDx, y: sc.py + CELL_SIZE / 2 + centroidDy };
      });

      if (screenPts.length >= 2) {
        const strokeColor = mv.blockBId >= 0 ? '#30D158' : '#38A3FF';
        // Outer dark halo for readability on bright blocks
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(screenPts[0].x, screenPts[0].y);
        for (let i = 1; i < screenPts.length; i++) ctx.lineTo(screenPts[i].x, screenPts[i].y);
        ctx.stroke();

        // Bright path line
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(screenPts[0].x, screenPts[0].y);
        for (let i = 1; i < screenPts.length; i++) ctx.lineTo(screenPts[i].x, screenPts[i].y);
        ctx.stroke();

        // Start dot
        ctx.beginPath();
        ctx.arc(screenPts[0].x, screenPts[0].y, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Arrowhead at end of path
        const last = screenPts[screenPts.length - 1];
        const prev = screenPts[screenPts.length - 2];
        const angle = Math.atan2(last.y - prev.y, last.x - prev.x);
        ctx.save();
        ctx.translate(last.x, last.y);
        ctx.rotate(angle);
        ctx.fillStyle = strokeColor;
        ctx.strokeStyle = '#071A0C';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-9, -8);
        ctx.lineTo(-5, 0);
        ctx.lineTo(-9, 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Draw glowing gold MATCH connector from landing point to partner block
      const endPt = screenPts[screenPts.length - 1];
      if (partnerCenter) {
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.lineWidth = 6;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(endPt.x, endPt.y);
        ctx.lineTo(partnerCenter.cx, partnerCenter.cy);
        ctx.stroke();

        ctx.strokeStyle = '#FFD60A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(endPt.x, endPt.y);
        ctx.lineTo(partnerCenter.cx, partnerCenter.cy);
        ctx.stroke();
        ctx.setLineDash([]);

        // Match spark badge at midpoint
        const midX = (endPt.x + partnerCenter.cx) / 2;
        const midY = (endPt.y + partnerCenter.cy) / 2;
        drawBadge(ctx, midX, midY, '★ MATCH', '#FFD60A', '#1A1200', 10);

        drawBadge(ctx, partnerCenter.cx, partnerCenter.cy + 16, `GHÉP #${partnerId}`, '#FFD60A', '#1A1200', 9.5);
      }

      drawBadge(
        ctx,
        origPt.cx,
        origPt.cy + 16,
        mv.blockBId >= 0 ? `KÉO #${mv.moveBlockId}` : `TRƯỢT #${mv.moveBlockId}`,
        mv.blockBId >= 0 ? '#30D158' : '#0A84FF',
        mv.blockBId >= 0 ? '#061A0B' : '#FFFFFF',
        9.5,
      );
      ctx.restore();
    }
  }
}

export function getGhostBlockCells(
  hover: { x: number; y: number } | null,
  blockType: BlockType,
  direction: DataDirection,
): CellCoord[] {
  if (!hover) return [];
  return getBlockCells(hover.x, hover.y, blockType, direction);
}
