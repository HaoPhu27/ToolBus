/** Where the queue of each block pipe is laid out on the board: in a niche behind the pipe, next block closest to it. */
import { DataDirection, getBlockCells } from '@/core/constants/blockShapes';
import { DataWave, getWaveDimensions, MechanicObject } from '@/core/level/DataLevel';
import { convertDataItem, convertDataPipe, getMechanicObject } from '@/core/level/DataLevelConvert';
import { findCellOwner } from '@/core/operations/LevelOperations';
import { BOARD_PAD, CELL_SIZE } from './boardRenderer';

export type LaneSide = 'left' | 'right' | 'top' | 'bottom';

export interface PipeLane {
  pipeId: number;
  side: LaneSide;
  items: Array<{ colorId: number; cells: number }>;
  /** Box in board units; it starts at the pipe and runs away from it. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Other objects stand right behind the pipe, so the niche sits outside the board instead. */
  detached: boolean;
  /** Distance from the back of the pipe to the niche. */
  link: number;
}

export const LANE_THICKNESS = 40;
const GAP = 3;
const PAD = 5;
const ADD_BUTTON = 26;
export const itemLength = (cells: number) => 28 + (cells - 1) * 16;

/** The block leaves at the mouth, so the niche is on the other side. */
const BEHIND: Record<DataDirection, LaneSide> = {
  [DataDirection.Up]: 'bottom',
  [DataDirection.Down]: 'top',
  [DataDirection.Left]: 'right',
  [DataDirection.Right]: 'left',
};
const STEP: Record<LaneSide, [number, number]> = { left: [-1, 0], right: [1, 0], top: [0, 1], bottom: [0, -1] };

export function layoutPipeLanes(wave: DataWave): PipeLane[] {
  const { columns, rows } = getWaveDimensions(wave);
  const boardEnd = { x: BOARD_PAD + columns * CELL_SIZE, y: BOARD_PAD + rows * CELL_SIZE };
  /** Length already used outside the board, per side and row / column. */
  const used = new Map<string, number>();
  const lanes: PipeLane[] = [];

  wave.DataMapTanks.forEach((row, y) =>
    row.Values.forEach((value, x) => {
      const mechanic = getMechanicObject(value);
      if (mechanic !== MechanicObject.GlassPipe && mechanic !== MechanicObject.Pipe) return;
      const { id, direction } = convertDataPipe(value);
      const items = (wave.DataObjectPipes.find((p) => p.ID === id)?.ListObjects ?? []).map((o) => {
        const item = convertDataItem(o.Id);
        return { colorId: item.idColor, cells: getBlockCells(0, 0, item.blockType, item.direction).length };
      });
      const length = PAD * 2 + ADD_BUTTON + items.reduce((sum, it) => sum + itemLength(it.cells) + GAP, 0);

      const side = BEHIND[direction];
      const [sx, sy] = STEP[side];
      let detached = false;
      for (let cx = x + sx, cy = y + sy; cx >= 0 && cy >= 0 && cx < columns && cy < rows; cx += sx, cy += sy) {
        const owner = findCellOwner(wave, cx, cy);
        const clear =
          owner?.kind === 'cell' && (owner.mechanic === MechanicObject.Empty || owner.mechanic === MechanicObject.Wall);
        if (!clear) detached = true;
      }

      const px = BOARD_PAD + x * CELL_SIZE;
      const py = BOARD_PAD + (rows - 1 - y) * CELL_SIZE;
      const key = `${side}:${sx !== 0 ? y : x}`;
      const offset = detached ? (used.get(key) ?? 6) : 0;
      if (detached) used.set(key, offset + length + 8);
      const across = (CELL_SIZE - LANE_THICKNESS) / 2;
      const start = {
        left: detached ? BOARD_PAD : px,
        right: detached ? boardEnd.x : px + CELL_SIZE,
        top: detached ? BOARD_PAD : py,
        bottom: detached ? boardEnd.y : py + CELL_SIZE,
      }[side];
      const back = { left: px, right: px + CELL_SIZE, top: py, bottom: py + CELL_SIZE }[side];
      lanes.push({
        link: Math.abs(start - back) + offset,
        pipeId: id,
        side,
        items,
        detached,
        ...(side === 'left' || side === 'right'
          ? { x: side === 'left' ? start - offset - length : start + offset, y: py + across, w: length, h: LANE_THICKNESS }
          : { x: px + across, y: side === 'top' ? start - offset - length : start + offset, w: LANE_THICKNESS, h: length }),
      });
    }),
  );
  return lanes;
}

/** How far the niches reach past the canvas on each side. */
export function laneOverflow(lanes: readonly PipeLane[], canvasWidth: number): { left: number; right: number; top: number } {
  return {
    left: Math.max(0, ...lanes.map((l) => -l.x)),
    right: Math.max(0, ...lanes.map((l) => l.x + l.w - canvasWidth)),
    top: Math.max(0, ...lanes.map((l) => -l.y)),
  };
}
