/**
 * High-DPI HTML5 Canvas 2D renderer for BusPop DataWave (row 0 = BOTTOM).
 * Draws unified contiguous polyomino blocks, all 18 mechanics, 7 overlays,
 * Key-Lock links, selection rings, hover ghosts, and optional step-map badges.
 */
import {
  ART_COLORS,
  getColorHex,
  getContrastText,
  getShadowColorHex,
} from '@/core/color/ColorManager';
import {
  BlockType,
  CellCoord,
  DataDirection,
  quarterTurns,
  getBlockCells,
} from '@/core/constants/blockShapes';
import {
  BlockAxis,
  DataBlockInfo,
  DataWave,
  getWaveDimensions,
  MechanicObject,
} from '@/core/level/DataLevel';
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

import { SimMove } from '@/core/solver/types';

export const CELL_SIZE = 60;
export const BOARD_PAD = 36;

export interface BoardRenderOptions {
  wave: DataWave;
  showIds: boolean;
  showCoords: boolean;
  showOverlays: boolean;
  showKeyLinks: boolean;
  selectedCell?: { x: number; y: number } | null;
  selectedMegaCrateId?: number | null;
  selectedElevatorId?: number | null;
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

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  roundRectPerCorner(ctx, x, y, w, h, r, r, r, r);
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

export function renderBoard(ctx: CanvasRenderingContext2D, opts: BoardRenderOptions): void {
  const { wave } = opts;
  const { columns, rows } = getWaveDimensions(wave);
  if (columns <= 0 || rows <= 0) return;

  const boardW = columns * CELL_SIZE;
  const boardH = rows * CELL_SIZE;

  // 1. Board outer tray with subtle ambient drop shadow & top-lit bevel
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  roundRect(ctx, BOARD_PAD - 10, BOARD_PAD - 10, boardW + 20, boardH + 20, 16);
  const trayGrad = ctx.createLinearGradient(0, BOARD_PAD - 10, 0, BOARD_PAD + boardH + 10);
  trayGrad.addColorStop(0, '#191D28');
  trayGrad.addColorStop(1, '#11141C');
  ctx.fillStyle = trayGrad;
  ctx.fill();
  ctx.restore();

  roundRect(ctx, BOARD_PAD - 10, BOARD_PAD - 10, boardW + 20, boardH + 20, 16);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Bottom queue/dock indicator bar below row 0
  ctx.save();
  const barY = BOARD_PAD + boardH + 14;
  const dockText =
    boardW >= 320
      ? '▼  ROW 0 — HÀNG CHỜ & BẾN XE BUÝT (QUEUE / DOCKS)  ▼'
      : boardW >= 200
        ? '▼  ROW 0 — HÀNG CHỜ & BẾN XE  ▼'
        : '▼ ROW 0 — BẾN XE ▼';
  ctx.font = '700 9.5px -apple-system, Inter, system-ui, sans-serif';
  const measuredW = ctx.measureText(dockText).width + 20;
  const pillW = Math.max(boardW, measuredW);
  const pillX = BOARD_PAD + (boardW - pillW) / 2;
  const barGrad = ctx.createLinearGradient(pillX, barY, pillX + pillW, barY);
  barGrad.addColorStop(0, 'rgba(10, 132, 255, 0.14)');
  barGrad.addColorStop(0.5, 'rgba(10, 132, 255, 0.28)');
  barGrad.addColorStop(1, 'rgba(10, 132, 255, 0.14)');
  ctx.fillStyle = barGrad;
  roundRect(ctx, pillX, barY, pillW, 18, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10, 132, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#8BC7FF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(dockText, BOARD_PAD + boardW / 2, barY + 9);
  ctx.restore();

  // 2. Grid cells (Empty & Wall)
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const v = wave.DataMapTanks[y].Values[x];
      const m = getMechanicObject(v);
      const { px, py } = dataToScreen(x, y, rows);

      if (m === MechanicObject.Wall) {
        roundRect(ctx, px + 1.5, py + 1.5, CELL_SIZE - 3, CELL_SIZE - 3, 6);
        ctx.fillStyle = '#0B0D13';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.04)';
        ctx.lineWidth = 1;
        ctx.stroke();
        // subtle hatch
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.04)';
        ctx.beginPath();
        ctx.moveTo(px + 10, py + CELL_SIZE - 10);
        ctx.lineTo(px + CELL_SIZE - 10, py + 10);
        ctx.stroke();
        ctx.restore();
      } else {
        roundRect(ctx, px + 1.5, py + 1.5, CELL_SIZE - 3, CELL_SIZE - 3, 6);
        ctx.fillStyle = (x + y) % 2 === 0 ? '#1A1D27' : '#1E222E';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.05)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (opts.showCoords) {
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.font = '500 9px monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`${x},${y}`, px + 4, py + 3);
      }
    }
  }

  // Axis labels along left (Y) and bottom (X)
  ctx.save();
  ctx.fillStyle = '#6E7689';
  ctx.font = '600 10px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let x = 0; x < columns; x++) {
    ctx.fillText(String(x), BOARD_PAD + x * CELL_SIZE + CELL_SIZE / 2, BOARD_PAD - 18);
  }
  for (let y = 0; y < rows; y++) {
    const { py } = dataToScreen(0, y, rows);
    ctx.fillText(String(y), BOARD_PAD - 19, py + CELL_SIZE / 2);
  }
  ctx.restore();

  // 3. Floor overlays under blocks: Elevators, OneWays, Gates
  if (opts.showOverlays) {
    for (const e of wave.DataObjectElevators) {
      const topLeft = dataToScreen(e.Position.X, e.Position.Y + e.Arena.Y - 1, rows);
      const w = e.Arena.X * CELL_SIZE;
      const h = e.Arena.Y * CELL_SIZE;
      const isSel = opts.selectedElevatorId === e.ID;
      ctx.save();
      roundRect(ctx, topLeft.px + 2, topLeft.py + 2, w - 4, h - 4, 8);
      ctx.fillStyle = 'rgba(20, 217, 180, 0.14)';
      ctx.fill();
      ctx.setLineDash([5, 3]);
      ctx.strokeStyle = isSel ? '#FFFFFF' : '#14D9B4';
      ctx.lineWidth = isSel ? 2.5 : 1.8;
      ctx.stroke();
      ctx.setLineDash([]);
      const maxLayer = e.ListObjects.reduce((acc, o) => Math.max(acc, o.Order), -1) + 1;
      drawBadge(
        ctx,
        topLeft.px + w / 2,
        topLeft.py + 12,
        `EL#${e.ID} (${e.ListObjects.length}/${maxLayer}L${e.HidePreview ? ' ?' : ''})`,
        'rgba(10, 48, 44, 0.92)',
        '#5CEFD4',
        9,
      );
      ctx.restore();
    }

    for (const g of wave.DataObjectGates) {
      const { px, py } = dataToScreen(g.Position.X, g.Position.Y, rows);
      const hex = getColorHex(g.IDColor);
      ctx.save();
      roundRect(ctx, px + 4, py + 4, CELL_SIZE - 8, CELL_SIZE - 8, 7);
      ctx.strokeStyle = hex;
      ctx.lineWidth = 3;
      ctx.stroke();
      drawBadge(ctx, px + CELL_SIZE / 2, py + CELL_SIZE - 11, `G#${g.IDColor}`, hex, getContrastText(hex), 9);
      ctx.restore();
    }

    for (const a of wave.DataObjectOneWays) {
      const { px, py } = dataToScreen(a.Position.X, a.Position.Y, rows);
      drawDirectionArrow(ctx, px + CELL_SIZE / 2, py + CELL_SIZE / 2, a.Direction, 14, 'rgba(255, 214, 10, 0.72)');
    }
  }

  // Queue colors of SpawnPipes & Pipes by ID for quick badge counts
  const queueColors = (p: { ListObjects: ReadonlyArray<{ Id: bigint }> }) =>
    p.ListObjects.map((o) => convertDataItem(o.Id)).filter((it) => it.valid).map((it) => it.idColor);
  const spawnPipeQueues = new Map(wave.DataObjectSpawnPipes.map((p) => [p.ID, queueColors(p)]));
  const pipeQueues = new Map(wave.DataObjectPipes.map((p) => [p.ID, queueColors(p)]));

  // Track centers & info for Connection planks, Key-Lock links & Move Path Overlay
  const blockCenters = new Map<number, { cx: number; cy: number }>();
  const blockInfos = new Map<number, { originX: number; originY: number; info: DataBlockInfo }>();
  const keyBlockCenters: Array<{ keyId: number; cx: number; cy: number }> = [];
  const lockCenters: Array<{ keyId: number; cx: number; cy: number }> = [];

  // 4. Obstacles & Spawners & Blocks
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const v = wave.DataMapTanks[y].Values[x];
      const m = getMechanicObject(v);
      const { px, py } = dataToScreen(x, y, rows);

      if (m === MechanicObject.StaticRock) {
        roundRect(ctx, px + 4, py + 4, CELL_SIZE - 8, CELL_SIZE - 8, 9);
        ctx.fillStyle = ART_COLORS.ROCK;
        ctx.fill();
        ctx.strokeStyle = '#6E778C';
        ctx.lineWidth = 2;
        ctx.stroke();
        drawBadge(ctx, px + CELL_SIZE / 2, py + CELL_SIZE / 2, 'StaticRock', '#2D3240', '#D0D6E4', 8);
        continue;
      }

      if (m === MechanicObject.Lock) {
        const keyId = convertDataLock(v);
        lockCenters.push({ keyId, cx: px + CELL_SIZE / 2, cy: py + CELL_SIZE / 2 });
        roundRect(ctx, px + 4, py + 4, CELL_SIZE - 8, CELL_SIZE - 8, 9);
        ctx.fillStyle = '#3B3022';
        ctx.fill();
        ctx.strokeStyle = '#FFD60A';
        ctx.lineWidth = 2;
        ctx.stroke();
        drawBadge(ctx, px + CELL_SIZE / 2, py + CELL_SIZE / 2, `🔒K${keyId}`, '#241C12', '#FFD60A', 11);
        continue;
      }

      if (m === MechanicObject.BrickWall) {
        const hp = convertDataBrickWall(v);
        roundRect(ctx, px + 4, py + 4, CELL_SIZE - 8, CELL_SIZE - 8, 8);
        ctx.fillStyle = ART_COLORS.BRICK;
        ctx.fill();
        ctx.strokeStyle = '#E08164';
        ctx.lineWidth = 2;
        ctx.stroke();
        drawBadge(ctx, px + CELL_SIZE / 2, py + CELL_SIZE / 2, `🧱${hp}`, '#4A1F14', '#FFE5DC', 11);
        continue;
      }

      if (m === MechanicObject.SpawnPipe) {
        const pid = convertDataSpawnPipe(v);
        const q = spawnPipeQueues.get(pid) ?? [];
        roundRect(ctx, px + 4, py + 4, CELL_SIZE - 8, CELL_SIZE - 8, 12);
        ctx.fillStyle = '#2B3345';
        ctx.fill();
        ctx.strokeStyle = '#8BA7EF';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        if (q.length > 0) {
          ctx.beginPath();
          ctx.arc(px + CELL_SIZE / 2, py + CELL_SIZE / 2 - 6, 10, 0, Math.PI * 2);
          ctx.fillStyle = getColorHex(q[0]);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        drawBadge(ctx, px + CELL_SIZE / 2, py + CELL_SIZE - 13, `SP#${pid} (${q.length})`, '#171C28', '#C6D4F8', 9);
        continue;
      }

      if (m === MechanicObject.GlassPipe || m === MechanicObject.Pipe) {
        const { id: did, direction } = convertDataPipe(v);
        const isHidden = m === MechanicObject.Pipe;
        const q = pipeQueues.get(did) ?? [];
        roundRect(ctx, px + 4, py + 4, CELL_SIZE - 8, CELL_SIZE - 8, 9);
        ctx.fillStyle = isHidden ? '#2C243D' : '#233143';
        ctx.fill();
        ctx.strokeStyle = isHidden ? '#C79BF2' : '#50B5FF';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        const arrowColor = !isHidden && q.length > 0 ? getColorHex(q[0]) : '#E5E9F0';
        drawDirectionArrow(ctx, px + CELL_SIZE / 2, py + CELL_SIZE / 2 - 4, direction, 12, arrowColor);
        drawBadge(
          ctx,
          px + CELL_SIZE / 2,
          py + CELL_SIZE - 12,
          `${isHidden ? 'P' : 'GP'}#${did} (${q.length})`,
          '#111622',
          isHidden ? '#E4C8FF' : '#9FD7FF',
          9,
        );
        continue;
      }

      const info = convertDataBlockInfo(v);
      if (!info || info.HasUnknownShape) continue;

      const cells = getBlockCells(x, y, info.BlockType, info.Direction);
      const cellSet = new Set(cells.map((c) => `${c.x},${c.y}`));
      const isMultiSelected = opts.selectedBlockIds?.includes(info.ID) ?? false;
      const isHighlightedColor =
        opts.highlightColorId !== null &&
        opts.highlightColorId !== undefined &&
        (info.IDColor === opts.highlightColorId || info.InnerColor === opts.highlightColorId);
      const isHintBlock = opts.highlightBlockIds?.has(info.ID) ?? false;

      const coreType = getCoreType(info);
      const fillHex =
        coreType === MechanicObject.Stone
          ? '#6E7585'
          : coreType === MechanicObject.Hidden
            ? ART_COLORS.MYSTERY
            : getColorHex(info.IDColor);
      const shadowHex =
        coreType === MechanicObject.Stone
          ? '#414652'
          : coreType === MechanicObject.Hidden
            ? '#383E4C'
            : getShadowColorHex(info.IDColor);

      // Compute centroid in screen coords
      let sumX = 0;
      let sumY = 0;

      // Precompute cell geometry for seamless multi-pass contiguous polyomino rendering (ZERO inner corner notches!)
      const inset = 4;
      const cornerR = 10;
      const cellGeoms = cells.map((c) => {
        const { px: cx, py: cy } = dataToScreen(c.x, c.y, rows);
        sumX += cx + CELL_SIZE / 2;
        sumY += cy + CELL_SIZE / 2;
        const hasTop = cellSet.has(`${c.x},${c.y + 1}`);
        const hasBottom = cellSet.has(`${c.x},${c.y - 1}`);
        const hasLeft = cellSet.has(`${c.x - 1},${c.y}`);
        const hasRight = cellSet.has(`${c.x + 1},${c.y}`);
        const rx = cx + (hasLeft ? 0 : inset);
        const ry = cy + (hasTop ? 0 : inset);
        // Overlap +0.6px on connected right/bottom edges to eliminate HiDPI subpixel cracks
        const rw = CELL_SIZE - (hasLeft ? 0 : inset) - (hasRight ? -0.6 : inset);
        const rh = CELL_SIZE - (hasTop ? 0 : inset) - (hasBottom ? -0.6 : inset);
        const rTL = !hasTop && !hasLeft ? cornerR : 0;
        const rTR = !hasTop && !hasRight ? cornerR : 0;
        const rBR = !hasBottom && !hasRight ? cornerR : 0;
        const rBL = !hasBottom && !hasLeft ? cornerR : 0;
        return { c, cx, cy, rx, ry, rw, rh, hasTop, hasBottom, hasLeft, hasRight, rTL, rTR, rBR, rBL };
      });

      // Pass 1: Unified 2.5D bottom shadow (drawn across whole silhouette BEFORE fill so no shadow cuts through vertical seams)
      ctx.fillStyle = shadowHex;
      for (const g of cellGeoms) {
        roundRectPerCorner(ctx, g.rx, g.ry + 3.5, g.rw, g.rh, g.rTL, g.rTR, g.rBR, g.rBL);
        ctx.fill();
      }

      // Pass 2: Seamless main jelly fill
      ctx.fillStyle = fillHex;
      for (const g of cellGeoms) {
        roundRectPerCorner(ctx, g.rx, g.ry, g.rw, g.rh - (g.hasBottom ? 0 : 1.5), g.rTL, g.rTR, g.rBR, g.rBL);
        ctx.fill();
      }

      // Pass 3: Subtle top specular sheen ONLY on exterior top edges
      ctx.fillStyle = 'rgba(255, 255, 255, 0.20)';
      for (const g of cellGeoms) {
        if (!g.hasTop) {
          const sx = g.rx + (g.hasLeft ? 0 : 6);
          const sw = g.rw - (g.hasLeft ? 0 : 6) - (g.hasRight ? 0 : 6);
          roundRect(ctx, sx, g.ry + 2.5, Math.max(4, sw), 4.5, 2.5);
          ctx.fill();
        }
      }

      // Pass 4: Seamless TwoLayer inner color (merges cleanly across multi-cell TwoLayer blocks!)
      if ((coreType === MechanicObject.TwoLayer || coreType === MechanicObject.KeyTwoLayer) && info.InnerColor > 0) {
        const innerInset = 13;
        const innerR = 6;
        ctx.fillStyle = getColorHex(info.InnerColor);
        for (const g of cellGeoms) {
          const ix = g.cx + (g.hasLeft ? 0 : innerInset);
          const iy = g.cy + (g.hasTop ? 0 : innerInset);
          const iw = CELL_SIZE - (g.hasLeft ? 0 : innerInset) - (g.hasRight ? -0.6 : innerInset);
          const ih = CELL_SIZE - (g.hasTop ? 0 : innerInset) - (g.hasBottom ? -0.6 : innerInset);
          roundRectPerCorner(
            ctx,
            ix,
            iy,
            iw,
            ih,
            !g.hasTop && !g.hasLeft ? innerR : 0,
            !g.hasTop && !g.hasRight ? innerR : 0,
            !g.hasBottom && !g.hasRight ? innerR : 0,
            !g.hasBottom && !g.hasLeft ? innerR : 0,
          );
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.lineWidth = 1.5;
        for (const g of cellGeoms) {
          const ix = g.cx + (g.hasLeft ? 0 : innerInset);
          const iy = g.cy + (g.hasTop ? 0 : innerInset);
          const iw = CELL_SIZE - (g.hasLeft ? 0 : innerInset) - (g.hasRight ? 0 : innerInset);
          const ih = CELL_SIZE - (g.hasTop ? 0 : innerInset) - (g.hasBottom ? 0 : innerInset);
          strokeCellOuterEdges(ctx, ix, iy, iw, ih, g.hasTop, g.hasRight, g.hasBottom, g.hasLeft, innerR);
        }
      }

      // Pass 5: Seamless Ice frost fill + outer perimeter stroke
      if (info.Type === MechanicObject.Ice) {
        ctx.fillStyle = 'rgba(188, 239, 255, 0.42)';
        for (const g of cellGeoms) {
          roundRectPerCorner(ctx, g.rx, g.ry, g.rw, g.rh, g.rTL, g.rTR, g.rBR, g.rBL);
          ctx.fill();
        }
        ctx.strokeStyle = '#BCEFFF';
        ctx.lineWidth = 2.2;
        for (const g of cellGeoms) {
          const ow = CELL_SIZE - (g.hasLeft ? 0 : inset) - (g.hasRight ? 0 : inset);
          const oh = CELL_SIZE - (g.hasTop ? 0 : inset) - (g.hasBottom ? 0 : inset);
          strokeCellOuterEdges(ctx, g.rx, g.ry, ow, oh, g.hasTop, g.hasRight, g.hasBottom, g.hasLeft, cornerR);
        }
      }

      // Pass 6: Crisp exterior perimeter outline (makes every polyomino unmistakably distinct from neighbors!)
      ctx.strokeStyle =
        isHintBlock
          ? '#30D158'
          : isMultiSelected
            ? '#0A84FF'
            : isHighlightedColor
              ? '#FFFFFF'
              : coreType === MechanicObject.Crate
                ? getColorHex(info.CrateColor)
                : 'rgba(0, 0, 0, 0.42)';
      ctx.lineWidth = isHintBlock ? 3.5 : isMultiSelected || isHighlightedColor ? 2.8 : coreType === MechanicObject.Crate ? 3.5 : 1.5;
      for (const g of cellGeoms) {
        const ow = CELL_SIZE - (g.hasLeft ? 0 : inset) - (g.hasRight ? 0 : inset);
        const oh = CELL_SIZE - (g.hasTop ? 0 : inset) - (g.hasBottom ? 0 : inset) - (g.hasBottom ? 0 : 1.5);
        strokeCellOuterEdges(ctx, g.rx, g.ry, ow, oh, g.hasTop, g.hasRight, g.hasBottom, g.hasLeft, cornerR);
      }

      const centerX = sumX / cells.length;
      const centerY = sumY / cells.length;
      blockCenters.set(info.ID, { cx: centerX, cy: centerY });
      blockInfos.set(info.ID, { originX: x, originY: y, info });

      if (info.KeyId > 0) {
        keyBlockCenters.push({ keyId: info.KeyId, cx: centerX, cy: centerY });
      }

      // Draw mechanic badge(s) at block centroid
      drawBlockMechanicBadges(ctx, info, centerX, centerY, x, y, rows, opts.showIds);

      // Draw Solution Guide step numbers if present
      const steps = opts.stepBadges?.get(info.ID);
      if (steps && steps.length > 0) {
        drawBadge(ctx, centerX, centerY - 16, `#${steps.join(',')}`, '#30D158', '#061A0B', 11);
      }
    }
  }

  // 5. MegaCrates (2×2 mega crates)
  for (const b of wave.DataObjectMegaCrates) {
    const topLeft = dataToScreen(b.Position.X, b.Position.Y + b.Arena.Y - 1, rows);
    const w = b.Arena.X * CELL_SIZE;
    const h = b.Arena.Y * CELL_SIZE;
    const isSel = opts.selectedMegaCrateId === b.ID;
    roundRect(ctx, topLeft.px + 4, topLeft.py + 4, w - 8, h - 8, 12);
    ctx.fillStyle = ART_COLORS.BIG_BOX;
    ctx.fill();
    ctx.strokeStyle = isSel ? '#FFFFFF' : '#7A4C1E';
    ctx.lineWidth = isSel ? 3 : 2.5;
    ctx.stroke();
    // Cross planks
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(topLeft.px + 12, topLeft.py + 12);
    ctx.lineTo(topLeft.px + w - 12, topLeft.py + h - 12);
    ctx.moveTo(topLeft.px + w - 12, topLeft.py + 12);
    ctx.lineTo(topLeft.px + 12, topLeft.py + h - 12);
    ctx.stroke();
    drawBadge(ctx, topLeft.px + w / 2, topLeft.py + h / 2, `MegaCrate#${b.ID} x${b.Count}`, '#3A230C', '#FFE6C4', 12);
  }

  // 5b. Curtains (DataObjectCurtains — translucent purple veil over covered area)
  if (opts.showOverlays && wave.DataObjectCurtains.length > 0) {
    for (const c of wave.DataObjectCurtains) {
      const topLeft = dataToScreen(c.Position.X, c.Position.Y + c.Arena.Y - 1, rows);
      const w = c.Arena.X * CELL_SIZE;
      const h = c.Arena.Y * CELL_SIZE;
      ctx.save();
      roundRect(ctx, topLeft.px + 2, topLeft.py + 2, w - 4, h - 4, 10);
      ctx.fillStyle = 'rgba(130, 70, 220, 0.36)';
      ctx.fill();
      ctx.strokeStyle = '#C79BF2';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      drawBadge(ctx, topLeft.px + w / 2, topLeft.py + 14, `CURTAIN#${c.ID} S:${c.RequireScore}`, '#2A144D', '#E8D5FF', 10);
      ctx.restore();
    }
  }

  // 6. Connections (wooden planks linking blocks)
  if (opts.showOverlays) {
    for (const conn of wave.DataConnections) {
      const pts = conn.ListIDObjects.map((id) => blockCenters.get(id)).filter(
        (p): p is { cx: number; cy: number } => Boolean(p),
      );
      if (pts.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = '#E5B26E';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].cx, pts[0].cy);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].cx, pts[i].cy);
      ctx.stroke();
      ctx.strokeStyle = '#5C3A14';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 7. Key ↔ Lock visual links
  if (opts.showKeyLinks && keyBlockCenters.length > 0 && lockCenters.length > 0) {
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(255, 214, 10, 0.75)';
    ctx.lineWidth = 2;
    for (const k of keyBlockCenters) {
      for (const l of lockCenters) {
        if (k.keyId === l.keyId) {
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

function drawBlockMechanicBadges(
  ctx: CanvasRenderingContext2D,
  info: DataBlockInfo,
  cx: number,
  cy: number,
  originX: number,
  originY: number,
  rows: number,
  showIds: boolean,
): void {
  const badges: Array<{ text: string; bg: string; fg: string }> = [];

  if (info.Type === MechanicObject.Ice) {
    badges.push({ text: `❄${info.Ice}`, bg: '#0E4863', fg: '#D4F5FF' });
  }
  if (info.Type === MechanicObject.ChainLock) {
    badges.push({ text: `⛓K${info.ChainKeyId}×${info.ChainKeyCount}`, bg: '#2C223D', fg: '#E4C8FF' });
  }
  const eff = getCoreType(info);
  if (eff === MechanicObject.Stone) {
    badges.push({ text: 'STONE', bg: '#2A2E38', fg: '#DCE1EB' });
  }
  if (eff === MechanicObject.KeyBlock || eff === MechanicObject.KeyTwoLayer) {
    badges.push({ text: `🔑${info.KeyId}`, bg: '#3B2D08', fg: '#FFD60A' });
  }
  if (eff === MechanicObject.AxisBlock) {
    badges.push({ text: info.Axis === BlockAxis.Vertical ? '↕' : '↔', bg: '#1A202E', fg: '#FFFFFF' });
  }
  if (eff === MechanicObject.Hidden) {
    badges.push({ text: `?${info.Hidden}`, bg: '#1D2230', fg: '#E2E8F0' });
    // Small true-color corner dot for level designer visibility
    const { px, py } = dataToScreen(originX, originY, rows);
    ctx.beginPath();
    ctx.arc(px + CELL_SIZE - 12, py + 12, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = getColorHex(info.IDColor);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  if (eff === MechanicObject.QueueKey) {
    badges.push({ text: 'Q🔑', bg: '#193728', fg: '#62F59A' });
  }
  if (eff === MechanicObject.Bomb) {
    badges.push({ text: `💣${info.Bomb}`, bg: '#4C1111', fg: '#FF857D' });
  }
  if (eff === MechanicObject.ColorLock) {
    const hex = getColorHex(info.LockColor);
    badges.push({ text: `🔒#${info.LockColor}`, bg: hex, fg: getContrastText(hex) });
  }
  if (eff === MechanicObject.Crate) {
    const hex = getColorHex(info.CrateColor);
    badges.push({ text: `📦#${info.CrateColor}`, bg: hex, fg: getContrastText(hex) });
  }

  if (badges.length > 0) {
    const startY = cy - ((badges.length - 1) * 15) / 2;
    badges.forEach((b, idx) => {
      drawBadge(ctx, cx, startY + idx * 16, b.text, b.bg, b.fg, 10);
    });
  }

  if (showIds) {
    const { px, py } = dataToScreen(originX, originY, rows);
    ctx.save();
    ctx.font = '700 9px monospace';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, px + 5, py + CELL_SIZE - 16, 20, 12, 3);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(info.ID), px + 15, py + CELL_SIZE - 10);
    ctx.restore();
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
