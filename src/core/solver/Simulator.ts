/**
 * Headless deterministic BusPop Gameplay Simulator (Pure TypeScript).
 * 1-to-1 port of BusPopGame CoreGame rules:
 *   - Multi-wave levels, 11 polyomino BlockTypes, all 21 MechanicObjects, 8 Overlays
 *   - Ice, Hidden, Crate, ColorLock, Curtain advance on every pair pop (MatchController/MechanicController)
 *   - Pipe multi-cell bar spawn origin works in all 4 directions (Up/Right/Down/Left)
 *   - Elevator spawns full DataBlockInfo (including TwoLayer, Ice, KeyBlock, Stone, ChainLock, Bomb)
 *   - Bus multi-color ListIDColors boards onto ANY free matching seat (Bus.FreeSeatFor)
 *   - Hidden blocks can drag but cannot pop until hidden === 0
 *   - SpawnPipe drain on wave clear, RecheckPops chain auto-pops, QueueKey unlocks all locked slots
 *   - Closed Curtain cells are solid obstacles; Bomb skips tick while frozen in Ice
 */
import {
  BlockType,
  CellCoord,
  DataDirection,
  getBlockCells as computeBlockCells,
  getShapeSize,
} from '../constants/blockShapes';
import {
  BlockAxis,
  BusType,
  createDefaultBlockInfo,
  createEmptyWave,
  DataLevel,
  DataObjectMegaCrate,
  DataObjectCurtain,
  DataObjectElevator,
  DataWave,
  getLevelDimensions,
  MechanicObject,
  PipeType,
  setPipeQueue,
} from '../level/DataLevel';
import {
  convertDataBlockInfo,
  convertDataBrickWall,
  convertDataBus,
  convertDataPipe,
  convertDataItem,
  convertDataLock,
  convertDataSpawnPipe,
  EMPTY,
  getCoreType,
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
import { DEFAULT_SIM_RULES, SimMove, SimRules } from './types';

export interface SimBlock {
  id: number;
  x: number;
  y: number;
  blockType: BlockType;
  direction: DataDirection;
  colorId: number;
  innerColor: number;
  ice: number;
  keyId: number;
  hidden: number;
  bomb: number;
  lockColor: number;
  crateColor: number;
  axis: BlockAxis;
  queueKey: boolean;
  isStone: boolean;
  chainKeyId: number;
  chainKeysLeft: number;
  connGroup: number; // -1 if none
}

export interface SimBus {
  id: number;
  /** Position in the dispatch sequence; the game fills the docked bus with the lowest one first. */
  seq: number;
  colorId: number;
  secondaryColorId: number;
  capacity: number;
  seated: number;
  seatTaken: boolean[];
  seatColorIds: number[]; // empty => all seats use colorId
}

export interface SimSpawnPipe {
  id: number;
  x: number;
  y: number;
  queue: number[]; // colorIds
}

export interface SimPipe {
  id: number;
  x: number;
  y: number;
  direction: DataDirection;
  hidePreview: boolean;
  queue: Array<{ colorId: number; blockType: BlockType; direction: DataDirection }>;
}

export interface SimWaveState {
  columns: number;
  rows: number;
  walls: Set<string>;
  rocks: Set<string>;
  locks: Map<string, number>; // "x,y" -> keyId
  bricks: Map<string, number>; // "x,y" -> hp
  megaCrates: DataObjectMegaCrate[];
  curtains: DataObjectCurtain[];
  oneWays: Map<string, DataDirection>;
  gates: Map<string, number>;
  spawnPipes: SimSpawnPipe[];
  pipes: SimPipe[];
  elevators: DataObjectElevator[];
  blocks: SimBlock[];
  waveBuses: SimBus[];
  nextBlockId: number;
}

export interface SimState {
  rules: SimRules;
  waveIndex: number;
  waves: SimWaveState[];
  docks: Array<SimBus | null>;
  busQueue: SimBus[];
  waitingQueue: number[]; // passenger colorIds
  openQueueSlots: number;
  peakQueue: number;
  steps: number;
  status: 'playing' | 'won' | 'lost';
  loseReason?: 'QueueOverflow' | 'NoMove' | 'Bomb';
}

const DIRS: readonly { dx: number; dy: number; dir: DataDirection }[] = [
  { dx: 0, dy: 1, dir: DataDirection.Up },
  { dx: 1, dy: 0, dir: DataDirection.Right },
  { dx: 0, dy: -1, dir: DataDirection.Down },
  { dx: -1, dy: 0, dir: DataDirection.Left },
];

const keyOf = (x: number, y: number) => `${x},${y}`;

interface ShapeInfo {
  /** Cells relative to the origin, data coordinates (Y up). */
  cells: readonly CellCoord[];
  /** Per DIRS index: the cells that enter new ground when the shape moves one step that way. */
  leading: ReadonlyArray<readonly CellCoord[]>;
}

const shapeCache = new Map<number, ShapeInfo>();

function shapeOf(type: BlockType, direction: DataDirection): ShapeInfo {
  const key = type * 4 + direction;
  let info = shapeCache.get(key);
  if (!info) {
    const cells = computeBlockCells(0, 0, type, direction);
    const own = new Set(cells.map((c) => keyOf(c.x, c.y)));
    info = { cells, leading: DIRS.map((d) => cells.filter((c) => !own.has(keyOf(c.x + d.dx, c.y + d.dy)))) };
    shapeCache.set(key, info);
  }
  return info;
}

function getBlockCells(x: number, y: number, type: BlockType, direction: DataDirection): CellCoord[] {
  return shapeOf(type, direction).cells.map((c) => ({ x: x + c.x, y: y + c.y }));
}

/** A passenger released by a move, with the cell it steps out of. */
export interface Rider {
  colorId: number;
  x: number;
  y: number;
}

/** What happens during one move, in order; recorded only when a trace is passed to applyMove. */
export type SimEvent =
  /** The dragged block reached its cell; nothing has popped yet. */
  | { kind: 'moved'; state: SimState }
  /** One pair popped (the player's, then each chained one). `state` is the board after it. */
  | { kind: 'pop'; ids: [number, number]; colorId: number; riders: Rider[]; state: SimState }
  /** Blocks came out of a pipe or elevator after a plain move. */
  | { kind: 'spawn'; state: SimState }
  /** The last passengers of the SpawnPipes run out once the board is clear. */
  | { kind: 'drain'; riders: Rider[] }
  /** Where released passenger number `rider` of this move goes. */
  | { kind: 'seat'; rider: number; dock: number; seat: number }
  | { kind: 'wait'; rider: number }
  | { kind: 'overflow'; rider: number }
  | { kind: 'depart'; dock: number }
  /** `bus` as it arrives; `pulled` = who gets on right away, from a queue slot or from the overflow. */
  | { kind: 'arrive'; dock: number; bus: SimBus; pulled: Array<{ slot: number; rider: number; seat: number; colorId: number }> }
  | { kind: 'wave'; state: SimState };

type Trace = SimEvent[] | undefined;

/** Released passengers still without a seat or slot; `rider` is their number within the move. */
type Loose = Array<{ colorId: number; rider: number }>;

function buildWaveBuses(w: DataWave): SimBus[] {
  const metas = new Map(w.DataObjectBusMetas.map((m) => [m.BusID, m]));
  const out: SimBus[] = [];
  for (const bv of w.DataBusQueue) {
    const b = convertDataBus(bv);
    const meta = metas.get(b.id);
    const pre = meta ? Math.max(0, Math.min(b.capacity, meta.PreSeatedCount)) : 0;
    const seatTaken = Array.from({ length: b.capacity }, (_, i) => i < pre);
    out.push({
      id: b.id,
      seq: out.length,
      colorId: b.idColor,
      secondaryColorId: meta?.IDColorSecondary ?? 0,
      capacity: b.capacity,
      seated: pre,
      seatTaken,
      seatColorIds: meta ? [...meta.ListIDColors] : [],
    });
  }
  return out;
}

function buildWaveState(w: DataWave, columns: number, rows: number): SimWaveState {
  const walls = new Set<string>();
  const rocks = new Set<string>();
  const locks = new Map<string, number>();
  const bricks = new Map<string, number>();
  const oneWays = new Map<string, DataDirection>();
  const gates = new Map<string, number>();
  const spawnPipes: SimSpawnPipe[] = [];
  const pipes: SimPipe[] = [];
  const blocks: SimBlock[] = [];
  let maxBlockId = 0;

  const connMap = new Map<number, number>();
  w.DataConnections.forEach((c, idx) => {
    for (const id of c.ListIDObjects) connMap.set(id, idx);
  });

  const spawnPipeQueues = new Map(
    w.DataObjectSpawnPipes.map((p) => [
      p.ID,
      p.ListObjects.map((o) => convertDataItem(o.Id)).filter((it) => it.valid).map((it) => it.idColor),
    ]),
  );
  const pipeQueues = new Map(
    w.DataObjectPipes.map((p) => [
      p.ID,
      p.ListObjects.map((o) => convertDataItem(o.Id))
        .filter((it) => it.valid)
        .map((it) => ({ colorId: it.idColor, blockType: it.blockType, direction: it.direction })),
    ]),
  );

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const v = w.DataMapTanks[y]?.Values[x] ?? 0n;
      const m = getMechanicObject(v);
      const k = keyOf(x, y);
      if (m === MechanicObject.Wall) walls.add(k);
      else if (m === MechanicObject.StaticRock) rocks.add(k);
      else if (m === MechanicObject.Lock) locks.set(k, convertDataLock(v));
      else if (m === MechanicObject.BrickWall) bricks.set(k, convertDataBrickWall(v));
      else if (m === MechanicObject.SpawnPipe) {
        const id = convertDataSpawnPipe(v);
        spawnPipes.push({ id, x, y, queue: [...(spawnPipeQueues.get(id) ?? [])] });
      } else if (m === MechanicObject.GlassPipe || m === MechanicObject.Pipe) {
        const { id, direction } = convertDataPipe(v);
        pipes.push({
          id,
          x,
          y,
          direction,
          hidePreview: m === MechanicObject.Pipe,
          queue: [...(pipeQueues.get(id) ?? [])],
        });
      } else {
        const info = convertDataBlockInfo(v);
        if (info && !info.HasUnknownShape) {
          maxBlockId = Math.max(maxBlockId, info.ID);
          blocks.push({
            id: info.ID,
            x,
            y,
            blockType: info.BlockType,
            direction: info.Direction,
            colorId: info.IDColor,
            innerColor: info.InnerColor,
            ice: info.Ice,
            keyId: info.KeyId,
            hidden: info.Hidden,
            bomb: info.Bomb,
            lockColor: info.LockColor,
            crateColor: info.CrateColor,
            axis: info.Axis,
            queueKey: info.QueueKey,
            isStone: getCoreType(info) === MechanicObject.Stone,
            chainKeyId: info.ChainKeyId,
            chainKeysLeft: info.ChainKeyCount,
            connGroup: connMap.get(info.ID) ?? -1,
          });
        }
      }
    }
  }

  for (const a of w.DataObjectOneWays) oneWays.set(keyOf(a.Position.X, a.Position.Y), a.Direction);
  for (const g of w.DataObjectGates) gates.set(keyOf(g.Position.X, g.Position.Y), g.IDColor);

  return {
    columns,
    rows,
    walls,
    rocks,
    locks,
    bricks,
    megaCrates: w.DataObjectMegaCrates.map((b) => ({
      ID: b.ID,
      Position: { ...b.Position },
      Arena: { ...b.Arena },
      Count: b.Count,
    })),
    curtains: w.DataObjectCurtains.map((c) => ({
      ID: c.ID,
      Position: { ...c.Position },
      Arena: { ...c.Arena },
      RequireScore: c.RequireScore,
    })),
    oneWays,
    gates,
    spawnPipes,
    pipes,
    elevators: w.DataObjectElevators.map((e) => ({
      ID: e.ID,
      Position: { ...e.Position },
      Arena: { ...e.Arena },
      HidePreview: e.HidePreview,
      ListObjects: e.ListObjects.map((o) => ({ ...o })),
    })),
    blocks,
    waveBuses: buildWaveBuses(w),
    nextBlockId: maxBlockId + 1,
  };
}

function cloneBus(b: SimBus): SimBus {
  return { ...b, seatTaken: [...b.seatTaken], seatColorIds: [...b.seatColorIds] };
}

export function createSimState(level: DataLevel, rulesOverride?: Partial<SimRules>): SimState {
  const rules: SimRules = { ...DEFAULT_SIM_RULES, ...rulesOverride };
  const { columns, rows } = getLevelDimensions(level);
  const waves = level.DataWaves.map((w) => buildWaveState(w, columns, rows));

  const busQueue: SimBus[] = rules.mergeWaveBuses
    ? waves.flatMap((w) => w.waveBuses.map(cloneBus))
    : (waves[0]?.waveBuses.map(cloneBus) ?? []);

  busQueue.forEach((b, i) => {
    b.seq = i;
  });

  const state: SimState = {
    rules,
    waveIndex: 0,
    waves,
    docks: new Array(rules.dockCount).fill(null),
    busQueue,
    waitingQueue: [],
    openQueueSlots: Math.max(1, rules.queueCapacity - rules.lockedQueueSlots),
    peakQueue: 0,
    steps: 0,
    status: 'playing',
  };

  dispatchBuses(state, [], undefined);
  settlePassengers(state, []);
  if (state.waves[0]) triggerSpawners(state.waves[0]);
  return state;
}

function cloneWave(w: SimWaveState): SimWaveState {
  return {
    ...w, // walls, rocks, oneWays, gates and waveBuses never change during play, so they are shared
    locks: new Map(w.locks),
    bricks: new Map(w.bricks),
    megaCrates: w.megaCrates.map((b) => ({ ...b })),
    curtains: w.curtains.map((c) => ({ ...c })),
    spawnPipes: w.spawnPipes.map((p) => ({ ...p, queue: [...p.queue] })),
    pipes: w.pipes.map((d) => ({ ...d, queue: [...d.queue] })),
    elevators: w.elevators.map((e) => ({ ...e, ListObjects: [...e.ListObjects] })),
    blocks: w.blocks.map((b) => ({ ...b })),
  };
}

export function cloneSimState(s: SimState): SimState {
  return {
    rules: s.rules,
    waveIndex: s.waveIndex,
    // Only the active wave is ever mutated (cloneWave runs again when the next one loads)
    waves: s.waves.map((w, i) => (i === s.waveIndex ? cloneWave(w) : w)),
    docks: s.docks.map((d) => (d ? cloneBus(d) : null)),
    busQueue: s.busQueue.map(cloneBus),
    waitingQueue: [...s.waitingQueue],
    openQueueSlots: s.openQueueSlots,
    peakQueue: s.peakQueue,
    steps: s.steps,
    status: s.status,
    loseReason: s.loseReason,
  };
}

function isCellUnderCurtain(w: SimWaveState, x: number, y: number): boolean {
  for (const c of w.curtains) {
    if (
      c.RequireScore > 0 &&
      x >= c.Position.X &&
      x < c.Position.X + c.Arena.X &&
      y >= c.Position.Y &&
      y < c.Position.Y + c.Arena.Y
    ) {
      return true;
    }
  }
  return false;
}

function isBlockUnderCurtain(w: SimWaveState, b: SimBlock): boolean {
  if (w.curtains.length === 0) return false;
  return getBlockCells(b.x, b.y, b.blockType, b.direction).some((c) => isCellUnderCurtain(w, c.x, c.y));
}

/** CanDrag: Hidden blocks CAN be dragged, but Ice / ColorLock / Crate / ChainLock / Curtain cannot. */
function isBlockMovable(w: SimWaveState, b: SimBlock): boolean {
  return b.ice <= 0 && b.lockColor <= 0 && b.crateColor <= 0 && b.chainKeysLeft <= 0 && !isBlockUnderCurtain(w, b);
}

/** CanMerge: Stone and Hidden (hidden > 0) CANNOT pop/merge until revealed. */
function isBlockPoppable(w: SimWaveState, b: SimBlock): boolean {
  return (
    !b.isStone &&
    b.hidden <= 0 &&
    b.ice <= 0 &&
    b.lockColor <= 0 &&
    b.crateColor <= 0 &&
    b.chainKeysLeft <= 0 &&
    !isBlockUnderCurtain(w, b)
  );
}

/** Cells never changing during play, cached per wave: solid walls/rocks, Gate colors and OneWays. */
interface StaticGrids {
  solid: Int32Array;
  gates: Int32Array; // 0 = no gate
  oneWays: Int8Array; // -1 = no OneWay
}

const staticGridCache = new WeakMap<Set<string>, StaticGrids>();

function staticGridsOf(w: SimWaveState): StaticGrids {
  let grids = staticGridCache.get(w.walls);
  if (!grids) {
    const size = w.columns * w.rows;
    grids = { solid: new Int32Array(size), gates: new Int32Array(size), oneWays: new Int8Array(size).fill(-1) };
    const indexOf = (k: string) => {
      const [x, y] = k.split(',').map(Number);
      return x >= 0 && y >= 0 && x < w.columns && y < w.rows ? y * w.columns + x : -1;
    };
    for (const k of [...w.walls, ...w.rocks]) grids.solid[indexOf(k)] = -1;
    for (const [k, color] of w.gates) grids.gates[indexOf(k)] = color;
    for (const [k, dir] of w.oneWays) grids.oneWays[indexOf(k)] = dir;
    staticGridCache.set(w.walls, grids);
  }
  return grids;
}

/** Occupancy grid (y * columns + x): 0 = empty, -1 = solid, otherwise the block id. */
function buildOccupancy(w: SimWaveState): Int32Array {
  const occ = staticGridsOf(w).solid.slice();
  const setSolid = (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < w.columns && y < w.rows) occ[y * w.columns + x] = -1;
  };
  const setSolidKey = (k: string) => {
    const comma = k.indexOf(',');
    setSolid(Number(k.slice(0, comma)), Number(k.slice(comma + 1)));
  };
  for (const b of w.blocks) {
    for (const c of shapeOf(b.blockType, b.direction).cells) {
      const x = b.x + c.x;
      const y = b.y + c.y;
      if (x >= 0 && y >= 0 && x < w.columns && y < w.rows) occ[y * w.columns + x] = b.id;
    }
  }
  for (const k of w.locks.keys()) setSolidKey(k);
  for (const k of w.bricks.keys()) setSolidKey(k);
  for (const p of w.spawnPipes) setSolid(p.x, p.y);
  // An empty Pipe explodes and frees its cell (BoardController.FillOccStatic)
  for (const d of w.pipes) if (d.queue.length > 0) setSolid(d.x, d.y);
  // Big boxes and closed Curtains are solid obstacles (BoardController.FillOccOverlays)
  for (const r of [...w.megaCrates, ...w.curtains.filter((c) => c.RequireScore > 0)]) {
    for (let dy = 0; dy < r.Arena.Y; dy++) {
      for (let dx = 0; dx < r.Arena.X; dx++) setSolid(r.Position.X + dx, r.Position.Y + dy);
    }
  }
  return occ;
}

function getConnectedGroup(w: SimWaveState, block: SimBlock): SimBlock[] {
  if (block.connGroup < 0) return [block];
  return w.blocks.filter((b) => b.connGroup === block.connGroup);
}

/**
 * Checks whether `group`, already shifted by (dx, dy), can take one more step in DIRS[dirIndex]: bounds, occupancy,
 * Gates (sliding off a gate occupied at the start is allowed) and OneWays. `occ` still holds the group at its
 * start position. Only the cells entering new ground need checking; the others were checked on the previous step.
 */
function canStepGroup(
  w: SimWaveState,
  group: SimBlock[],
  occ: Int32Array,
  dx: number,
  dy: number,
  dirIndex: number,
): boolean {
  const d = DIRS[dirIndex];
  const { gates, oneWays } = staticGridsOf(w);
  for (const gb of group) {
    if (gb.axis === BlockAxis.Vertical && d.dx !== 0) return false;
    if (gb.axis === BlockAxis.Horizontal && d.dy !== 0) return false;
    for (const c of shapeOf(gb.blockType, gb.direction).leading[dirIndex]) {
      const x = gb.x + dx + d.dx + c.x;
      const y = gb.y + dy + d.dy + c.y;
      if (x < 0 || y < 0 || x >= w.columns || y >= w.rows) return false;
      const i = y * w.columns + x;
      const id = occ[i];
      if (id !== 0 && !group.some((g) => g.id === id)) return false;
      if (gates[i] !== 0 && gates[i] !== gb.colorId && id !== gb.id) return false;
      if (oneWays[i] !== -1 && oneWays[i] !== d.dir) return false;
    }
  }
  return true;
}

interface ReachNode {
  dx: number;
  dy: number;
  parent: number; // index in the reach list, -1 for the start
}

/** Every offset the group can be dragged to (BFS, start included). Return false from `visit` to stop early. */
function forEachReachable(
  w: SimWaveState,
  group: SimBlock[],
  occ: Int32Array,
  visit: (index: number, nodes: ReachNode[]) => boolean,
): void {
  const span = 2 * w.columns + 1;
  const visited = new Uint8Array(span * (2 * w.rows + 1));
  const nodes: ReachNode[] = [{ dx: 0, dy: 0, parent: -1 }];
  visited[w.rows * span + w.columns] = 1;
  for (let head = 0; head < nodes.length; head++) {
    if (!visit(head, nodes)) return;
    const cur = nodes[head];
    for (let di = 0; di < DIRS.length; di++) {
      const dx = cur.dx + DIRS[di].dx;
      const dy = cur.dy + DIRS[di].dy;
      const vi = (dy + w.rows) * span + dx + w.columns;
      if (visited[vi] || !canStepGroup(w, group, occ, cur.dx, cur.dy, di)) continue;
      visited[vi] = 1;
      nodes.push({ dx, dy, parent: head });
    }
  }
}

function pathTo(nodes: ReachNode[], index: number, baseX: number, baseY: number): CellCoord[] {
  const path: CellCoord[] = [];
  for (let i = index; i >= 0; i = nodes[i].parent) path.push({ x: baseX + nodes[i].dx, y: baseY + nodes[i].dy });
  return path.reverse();
}

/** Poppable same-color blocks outside the group touching `gb` when the group is shifted by (dx, dy). */
function touchingMates(
  w: SimWaveState,
  group: SimBlock[],
  gb: SimBlock,
  occ: Int32Array,
  blockById: Map<number, SimBlock>,
  dx: number,
  dy: number,
): SimBlock[] {
  const out: SimBlock[] = [];
  for (const c of shapeOf(gb.blockType, gb.direction).cells) {
    for (const d of DIRS) {
      const x = gb.x + dx + c.x + d.dx;
      const y = gb.y + dy + c.y + d.dy;
      if (x < 0 || y < 0 || x >= w.columns || y >= w.rows) continue;
      const id = occ[y * w.columns + x];
      if (id <= 0 || group.some((g) => g.id === id)) continue;
      const other = blockById.get(id);
      if (other && other.colorId === gb.colorId && !out.includes(other) && isBlockPoppable(w, other)) out.push(other);
    }
  }
  return out;
}

function makePopMove(
  state: SimState,
  moved: SimBlock,
  mate: SimBlock,
  dx: number,
  dy: number,
  path?: CellCoord[],
): SimMove {
  return {
    waveIndex: state.waveIndex,
    blockAId: Math.min(moved.id, mate.id),
    blockBId: Math.max(moved.id, mate.id),
    moveBlockId: moved.id,
    startX: moved.x,
    startY: moved.y,
    targetX: moved.x + dx,
    targetY: moved.y + dy,
    path,
    colorId: moved.colorId,
    spawnedCount:
      shapeOf(moved.blockType, moved.direction).cells.length + shapeOf(mate.blockType, mate.direction).cells.length,
  };
}

/** True when two blocks share at least one cell edge. */
function blocksTouch(a: SimBlock, b: SimBlock): boolean {
  const bCells = getBlockCells(b.x, b.y, b.blockType, b.direction);
  return getBlockCells(a.x, a.y, a.blockType, a.direction).some((ac) =>
    bCells.some((bc) => Math.abs(ac.x - bc.x) + Math.abs(ac.y - bc.y) === 1),
  );
}

/** Linked partner of `block` that can pop with it in place (BlockContacts.touchingMate also considers the partner). */
function linkedMate(w: SimWaveState, group: SimBlock[], block: SimBlock): SimBlock | undefined {
  if (!isBlockPoppable(w, block)) return undefined;
  return group.find(
    (g) => g.id !== block.id && g.colorId === block.colorId && isBlockPoppable(w, g) && blocksTouch(block, g),
  );
}

/**
 * Finds all reachable pop pairs in the active wave using polyomino BFS with exact path reconstruction.
 */
export function findPopMoves(state: SimState): SimMove[] {
  if (state.status !== 'playing') return [];
  const w = state.waves[state.waveIndex];
  if (!w) return [];

  const moves: SimMove[] = [];
  const seenPairs = new Set<string>();
  const blockById = new Map(w.blocks.map((b) => [b.id, b]));
  const occ = buildOccupancy(w);

  for (const block of w.blocks) {
    if (!isBlockPoppable(w, block)) continue;
    const group = getConnectedGroup(w, block);
    if (!group.every((g) => isBlockMovable(w, g))) continue;

    const addMove = (moved: SimBlock, mate: SimBlock, dx: number, dy: number, path: () => CellCoord[]) => {
      const key = `${Math.min(moved.id, mate.id)}:${Math.max(moved.id, mate.id)}`;
      if (seenPairs.has(key)) return;
      seenPairs.add(key);
      moves.push(makePopMove(state, moved, mate, dx, dy, path()));
    };

    const partner = linkedMate(w, group, block);
    if (partner) addMove(block, partner, 0, 0, () => [{ x: block.x, y: block.y }]);

    const poppable = group.filter((g) => isBlockPoppable(w, g));
    forEachReachable(w, group, occ, (index, nodes) => {
      const { dx, dy } = nodes[index];
      for (const gb of poppable) {
        for (const mate of touchingMates(w, group, gb, occ, blockById, dx, dy)) {
          addMove(gb, mate, dx, dy, () => pathTo(nodes, index, gb.x, gb.y));
        }
      }
      return true;
    });
  }

  return moves;
}

/**
 * Checks if dragging a specific block to (newX, newY) is valid in Playtest mode via continuous BFS,
 * and if it touches a same-color poppable partner, executes the pop.
 */
export function tryDragBlockTo(
  state: SimState,
  blockId: number,
  newX: number,
  newY: number,
): { kind: 'invalid' } | { kind: 'moved'; next: SimState } | { kind: 'pop'; move: SimMove; next: SimState } {
  const w = state.waves[state.waveIndex];
  const block = w?.blocks.find((b) => b.id === blockId);
  if (!w || !block || !isBlockMovable(w, block)) return { kind: 'invalid' };
  const dx = newX - block.x;
  const dy = newY - block.y;

  const group = getConnectedGroup(w, block);
  if (!group.every((g) => isBlockMovable(w, g))) return { kind: 'invalid' };

  const occ = buildOccupancy(w);
  let reachable = false;
  forEachReachable(w, group, occ, (index, nodes) => {
    reachable = nodes[index].dx === dx && nodes[index].dy === dy;
    return !reachable;
  });
  if (!reachable) return { kind: 'invalid' };

  // DragController.DragContact(): the dragged block first, then its linked partner
  const blockById = new Map(w.blocks.map((b) => [b.id, b]));
  for (const gb of [block, ...group.filter((g) => g !== block)]) {
    if (!isBlockPoppable(w, gb)) continue;
    const mate = touchingMates(w, group, gb, occ, blockById, dx, dy)[0] ?? linkedMate(w, group, gb);
    if (mate) {
      const move = makePopMove(state, gb, mate, dx, dy);
      return { kind: 'pop', move, next: applyMove(state, move) };
    }
  }

  const next = cloneSimState(state);
  const nw = next.waves[next.waveIndex];
  for (const gb of nw.blocks) {
    if (group.some((g) => g.id === gb.id)) {
      gb.x += dx;
      gb.y += dy;
    }
  }
  triggerSpawners(nw);
  return { kind: 'moved', next };
}

/** Moves a held block the way the game does while dragging: straight toward the pointer, cell by cell, until blocked. */
export interface BlockDrag {
  /** Every block that moves along (the linked partner too). */
  ids: number[];
  /** Offset reached when steering from `from` toward `target` (fractions of cells allowed in `target`). */
  steer: (from: { dx: number; dy: number }, target: { dx: number; dy: number }) => { dx: number; dy: number };
  canStep: (at: { dx: number; dy: number }, stepX: number, stepY: number) => boolean;
}

/** Null when the block cannot be dragged (frozen, chained, covered…). */
export function beginBlockDrag(state: SimState, blockId: number): BlockDrag | null {
  const w = state.waves[state.waveIndex];
  const block = w?.blocks.find((b) => b.id === blockId);
  if (!w || !block || state.status !== 'playing') return null;
  const group = getConnectedGroup(w, block);
  if (!group.every((g) => isBlockMovable(w, g))) return null;
  const occ = buildOccupancy(w);
  const canStep: BlockDrag['canStep'] = (at, stepX, stepY) =>
    canStepGroup(w, group, occ, at.dx, at.dy, DIRS.findIndex((d) => d.dx === stepX && d.dy === stepY));
  return {
    ids: group.map((g) => g.id),
    canStep,
    steer: (from, target) => {
      const at = { ...from };
      for (let k = 0; k < w.columns + w.rows; k++) {
        const [ex, ey] = [Math.round(target.dx) - at.dx, Math.round(target.dy) - at.dy];
        if (ex === 0 && ey === 0) break;
        const horizontalFirst = Math.abs(target.dx - at.dx) >= Math.abs(target.dy - at.dy);
        const steps = [[Math.sign(ex), 0], [0, Math.sign(ey)]];
        if (!horizontalFirst) steps.reverse();
        const step = steps.find(([sx, sy]) => (sx !== 0 || sy !== 0) && canStep(at, sx, sy));
        if (!step) break;
        at.dx += step[0];
        at.dy += step[1];
      }
      return at;
    },
  };
}

/** Exact match to Bus.cs FreeSeatFor(color): returns first untaken seat index matching color, or -1. */
function findFreeSeatIndex(bus: SimBus, colorId: number): number {
  if (bus.seated >= bus.capacity) return -1;
  if (bus.seatColorIds.length === bus.capacity) {
    for (let i = 0; i < bus.capacity; i++) {
      if (!bus.seatTaken[i] && bus.seatColorIds[i] === colorId) return i;
    }
    return -1;
  }
  if (bus.colorId !== colorId) return -1;
  for (let i = 0; i < bus.capacity; i++) {
    if (!bus.seatTaken[i]) return i;
  }
  return -1;
}

/** Seats one passenger on the docked bus with the lowest sequence number (QueueController.Assign). */
function seatOnDockedBus(state: SimState, colorId: number): { dock: number; seat: number } | null {
  let dock = -1;
  let seat = -1;
  state.docks.forEach((bus, i) => {
    if (!bus || (dock >= 0 && state.docks[dock]!.seq < bus.seq)) return;
    const free = findFreeSeatIndex(bus, colorId);
    if (free < 0) return;
    dock = i;
    seat = free;
  });
  if (dock < 0) return null;
  takeSeat(state.docks[dock]!, seat);
  return { dock, seat };
}

function takeSeat(bus: SimBus, seat: number): void {
  bus.seatTaken[seat] = true;
  bus.seated += 1;
}

/** An arriving bus takes matching passengers from the queue slots first, then overflowing ones (QueueController.PullQueue). */
function pullQueue(state: SimState, bus: SimBus, overflow: Loose): Array<{ slot: number; rider: number; seat: number; colorId: number }> {
  const pulled: Array<{ slot: number; rider: number; seat: number; colorId: number }> = [];
  const board = (colorId: number, slot: number, rider: number): boolean => {
    const seat = findFreeSeatIndex(bus, colorId);
    if (seat < 0) return false;
    takeSeat(bus, seat);
    pulled.push({ slot, rider, seat, colorId });
    return true;
  };
  state.waitingQueue = state.waitingQueue.filter((colorId, slot) => !board(colorId, slot, -1));
  const left = overflow.filter((p) => !board(p.colorId, -1, p.rider));
  overflow.splice(0, overflow.length, ...left);
  return pulled;
}

function dispatchBuses(state: SimState, overflow: Loose, trace: Trace): void {
  for (let i = 0; i < state.docks.length; i++) {
    if (state.docks[i] || state.busQueue.length === 0) continue;
    const bus = state.busQueue.shift()!;
    state.docks[i] = bus;
    const arriving = trace && cloneBus(bus);
    const pulled = pullQueue(state, bus, overflow);
    if (arriving) trace.push({ kind: 'arrive', dock: i, bus: arriving, pulled });
  }
}

/**
 * Sends the passengers of one move to docked buses -> free queue slots -> overflow, then lets full buses leave
 * one by one. Overflowing passengers get another chance when a bus of their color arrives or while a queue slot is
 * free (LoseChecker.UpdateOverflow); anyone still overflowing once everything is at rest loses the level.
 *
 * Approximation: every passenger of the move is assigned before the first full bus leaves (a bus needs boarding time
 * plus a 0.78s celebration), so this never reports a win that relies on lucky timing.
 */
function settlePassengers(state: SimState, riders: readonly Rider[], trace?: Trace, firstRider = 0): void {
  const overflow: Loose = [];
  const assignAll = (list: Loose, again: boolean) => {
    overflow.length = 0;
    for (const p of list) {
      const place = seatOnDockedBus(state, p.colorId);
      if (place) {
        trace?.push({ kind: 'seat', rider: p.rider, ...place });
      } else if (state.waitingQueue.length < state.openQueueSlots) {
        state.waitingQueue.push(p.colorId);
        trace?.push({ kind: 'wait', rider: p.rider });
      } else {
        overflow.push(p);
        if (!again) trace?.push({ kind: 'overflow', rider: p.rider });
      }
    }
    state.peakQueue = Math.max(state.peakQueue, state.waitingQueue.length + overflow.length);
  };

  assignAll(riders.map(({ colorId }, i) => ({ colorId, rider: firstRider + i })), false);
  for (;;) {
    let full = -1;
    state.docks.forEach((bus, i) => {
      if (bus && bus.seated >= bus.capacity && (full < 0 || bus.seq < state.docks[full]!.seq)) full = i;
    });
    if (full < 0) break;
    state.docks[full] = null;
    trace?.push({ kind: 'depart', dock: full });
    dispatchBuses(state, overflow, trace);
    if (overflow.length > 0 && state.waitingQueue.length < state.openQueueSlots) assignAll([...overflow], true);
  }

  if (overflow.length > 0) {
    state.waitingQueue.push(...overflow.map((p) => p.colorId));
    if (state.status === 'playing') {
      state.status = 'lost';
      state.loseReason = 'QueueOverflow';
    }
  }
}

/**
 * Proof that the buses can never take everybody, however well the board is played: even with every remaining passenger
 * at hand, the buses at the docks do not fill up, so the ones behind them never come. Null when there is no such proof.
 */
export function findStuckBuses(state: SimState): { waiting: Map<number, number>; docks: SimBus[] } | null {
  if (!state.rules.mergeWaveBuses) return null;
  const left = new Map<number, number>();
  const add = (colorId: number, count: number) => colorId > 0 && left.set(colorId, (left.get(colorId) ?? 0) + count);
  for (const c of state.waitingQueue) add(c, 1);
  for (const w of state.waves.slice(state.waveIndex)) {
    for (const b of w.blocks) {
      if (b.isStone) continue;
      const cells = shapeOf(b.blockType, b.direction).cells.length;
      add(b.colorId, cells);
      add(b.innerColor, cells);
    }
    for (const p of w.spawnPipes) for (const c of p.queue) add(c, 1);
    for (const d of w.pipes) for (const q of d.queue) add(q.colorId, shapeOf(q.blockType, q.direction).cells.length);
    for (const e of w.elevators) {
      for (const o of e.ListObjects) {
        const info = convertDataBlockInfo(o.Id);
        if (!info || info.HasUnknownShape || getCoreType(info) === MechanicObject.Stone) continue;
        const cells = shapeOf(info.BlockType, info.Direction).cells.length;
        add(info.IDColor, cells);
        add(info.InnerColor, cells);
      }
    }
  }

  const docks = state.docks.map((d) => d && cloneBus(d));
  const coming = state.busQueue.map(cloneBus);
  for (let moved = true; moved; ) {
    moved = false;
    for (let i = 0; i < docks.length; i++) {
      const bus = (docks[i] ??= coming.shift() ?? null);
      if (!bus) continue;
      for (const [colorId, count] of left) {
        let rest = count;
        for (let seat = findFreeSeatIndex(bus, colorId); rest > 0 && seat >= 0; seat = findFreeSeatIndex(bus, colorId)) {
          takeSeat(bus, seat);
          rest--;
        }
        if (rest !== count) moved = true;
        left.set(colorId, rest);
      }
      if (bus.seated >= bus.capacity) {
        docks[i] = null;
        moved = true;
      }
    }
  }
  for (const [colorId, count] of left) if (count === 0) left.delete(colorId);
  return left.size > 0 ? { waiting: left, docks: docks.filter((d) => d !== null) } : null;
}

function triggerSpawners(w: SimWaveState): void {
  if (w.pipes.length === 0 && w.elevators.length === 0) return;
  // 1. Pipes (exact origin formula for Up/Right/Down/Left bars of length 1..4)
  let spawned = true;
  while (spawned) {
    spawned = false;
    const occ = buildOccupancy(w);
    const { gates } = staticGridsOf(w);
    for (const d of w.pipes) {
      if (d.queue.length === 0 || isCellUnderCurtain(w, d.x, d.y)) continue;
      const item = d.queue[0];
      const delta = DIRS.find((x) => x.dir === d.direction)!;
      const { width, height } = getShapeSize(item.blockType, item.direction);
      const alongSize = d.direction === DataDirection.Up || d.direction === DataDirection.Down ? height : width;
      // Data coords (Y up): growing +X/+Y from origin, so Down (dy=-1) / Left (dx=-1) shift origin by alongSize!
      const startX = d.x + Math.min(delta.dx, delta.dx * alongSize);
      const startY = d.y + Math.min(delta.dy, delta.dy * alongSize);
      const cells = getBlockCells(startX, startY, item.blockType, item.direction);
      const fits = cells.every((c) => {
        if (c.x < 0 || c.y < 0 || c.x >= w.columns || c.y >= w.rows) return false;
        const i = c.y * w.columns + c.x;
        // Board.FitsFor: a new block cannot come out onto a Gate of another color
        return occ[i] === 0 && (gates[i] === 0 || gates[i] === item.colorId);
      });
      if (fits) {
        d.queue.shift();
        w.blocks.push({
          id: w.nextBlockId++,
          x: startX,
          y: startY,
          blockType: item.blockType,
          direction: item.direction,
          colorId: item.colorId,
          innerColor: 0,
          ice: 0,
          keyId: 0,
          hidden: 0,
          bomb: 0,
          lockColor: 0,
          crateColor: 0,
          axis: BlockAxis.None,
          queueKey: false,
          isStone: false,
          chainKeyId: 0,
          chainKeysLeft: 0,
          connGroup: -1,
        });
        spawned = true;
        break;
      }
    }
  }

  // 2. Elevators (preserves FULL DataBlockInfo mechanics!)
  if (w.elevators.length === 0) return;
  const occ = buildOccupancy(w);
  for (const e of w.elevators) {
    if (e.ListObjects.length === 0) continue;
    if (isCellUnderCurtain(w, e.Position.X, e.Position.Y + e.Arena.Y - 1)) continue;
    let empty = true;
    for (let dy = 0; dy < e.Arena.Y && empty; dy++) {
      for (let dx = 0; dx < e.Arena.X; dx++) {
        if (occ[(e.Position.Y + dy) * w.columns + e.Position.X + dx] !== 0) {
          empty = false;
          break;
        }
      }
    }
    if (!empty) continue;
    const minLayer = e.ListObjects.reduce((m, o) => Math.min(m, o.Order), Infinity);
    const toSpawn = e.ListObjects.filter((o) => o.Order === minLayer);
    e.ListObjects = e.ListObjects.filter((o) => o.Order !== minLayer);
    for (const q of toSpawn) {
      const info = convertDataBlockInfo(q.Id);
      if (!info || info.HasUnknownShape) continue;
      w.blocks.push({
        id: w.nextBlockId++,
        x: e.Position.X + q.X,
        y: e.Position.Y + q.Y,
        blockType: info.BlockType,
        direction: info.Direction,
        colorId: info.IDColor,
        innerColor: info.InnerColor,
        ice: info.Ice,
        keyId: info.KeyId,
        hidden: info.Hidden,
        bomb: info.Bomb,
        lockColor: info.LockColor,
        crateColor: info.CrateColor,
        axis: info.Axis,
        queueKey: info.QueueKey,
        isStone: getCoreType(info) === MechanicObject.Stone,
        chainKeyId: info.ChainKeyId,
        chainKeysLeft: info.ChainKeyCount,
        connGroup: -1,
      });
    }
  }
}

/**
 * Finds reposition moves: every spot each block can be dragged to without popping, nearest spots first.
 */
export function findSlideMoves(state: SimState): SimMove[] {
  if (state.status !== 'playing') return [];
  const w = state.waves[state.waveIndex];
  if (!w) return [];

  const slides: Array<{ move: SimMove; dist: number }> = [];
  const doneGroups = new Set<number>();
  const blockById = new Map(w.blocks.map((b) => [b.id, b]));
  const occ = buildOccupancy(w);
  for (const block of w.blocks) {
    if (block.connGroup >= 0) {
      if (doneGroups.has(block.connGroup)) continue;
      doneGroups.add(block.connGroup);
    }
    const group = getConnectedGroup(w, block);
    if (!group.every((g) => isBlockMovable(w, g))) continue;
    const poppable = group.filter((g) => isBlockPoppable(w, g));
    forEachReachable(w, group, occ, (index, nodes) => {
      const { dx, dy } = nodes[index];
      if (index === 0) return true;
      // Dropping next to a same-color block pops instead of resting there
      if (poppable.some((g) => touchingMates(w, group, g, occ, blockById, dx, dy).length > 0)) return true;
      const path = pathTo(nodes, index, block.x, block.y);
      slides.push({
        dist: path.length,
        move: {
          waveIndex: state.waveIndex,
          blockAId: block.id,
          blockBId: -1,
          moveBlockId: block.id,
          startX: block.x,
          startY: block.y,
          targetX: block.x + dx,
          targetY: block.y + dy,
          path,
          colorId: block.colorId,
          spawnedCount: 0,
        },
      });
      return true;
    });
  }
  return slides.sort((a, b) => a.dist - b.dist).map((s) => s.move);
}

/** Finds nearest Lock or ChainLock matching keyId (non-curtained preferred, exact match to NearestLock). */
function unlockNearestLockOrChain(
  w: SimWaveState,
  footprint: CellCoord[],
  keyId: number,
): SimBlock | null {
  let bestDist = Infinity;
  let bestLockKey: string | null = null;
  let bestBlock: SimBlock | null = null;

  const distToFootprint = (x: number, y: number) => {
    let minD = Infinity;
    for (const f of footprint) {
      minD = Math.min(minD, Math.abs(f.x - x) + Math.abs(f.y - y));
    }
    return minD + (isCellUnderCurtain(w, x, y) ? w.columns + w.rows : 0);
  };

  for (const [ck, lk] of w.locks.entries()) {
    if (lk !== keyId) continue;
    const [lx, ly] = ck.split(',').map(Number);
    const d = distToFootprint(lx, ly);
    if (d < bestDist) {
      bestDist = d;
      bestLockKey = ck;
      bestBlock = null;
    }
  }

  for (const b of w.blocks) {
    if (b.chainKeyId !== keyId || b.chainKeysLeft <= 0) continue;
    for (const c of getBlockCells(b.x, b.y, b.blockType, b.direction)) {
      const d = distToFootprint(c.x, c.y);
      if (d < bestDist) {
        bestDist = d;
        bestLockKey = null;
        bestBlock = b;
      }
    }
  }

  if (bestLockKey !== null) {
    w.locks.delete(bestLockKey);
  } else if (bestBlock !== null) {
    bestBlock.chainKeysLeft -= 1;
    return bestBlock;
  }
  return null;
}

/**
 * Pops one pair in place, in the same order as MatchController.Pop. Spawned passengers are appended to `passengers`
 * and blocks that may now auto-pop to `recheck`. Returns false when the pair no longer exists.
 */
function popPairInPlace(
  next: SimState,
  blockAId: number,
  blockBId: number,
  tickBombs: boolean,
  passengers: Rider[],
  recheck: number[],
  trace: Trace,
): boolean {
  const w = next.waves[next.waveIndex];
  const blockA = w.blocks.find((b) => b.id === blockAId);
  const blockB = w.blocks.find((b) => b.id === blockBId);
  if (!blockA || !blockB) return false;

  const poppedCells: CellCoord[] = [
    ...getBlockCells(blockA.x, blockA.y, blockA.blockType, blockA.direction),
    ...getBlockCells(blockB.x, blockB.y, blockB.blockType, blockB.direction),
  ];
  const colorId = blockA.colorId;
  const firstRider = passengers.length;
  for (const c of poppedCells) passengers.push({ colorId, x: c.x, y: c.y });

  // Bombs already counting before this pop; the ones it uncovers start with the next pop
  const countingBombs = tickBombs ? w.blocks.filter((b) => b.bomb > 0 && b.ice <= 0 && !isBlockUnderCurtain(w, b)) : [];
  const coveredBefore = new Set(w.blocks.filter((b) => isBlockUnderCurtain(w, b)).map((b) => b.id));

  const releasedKeys: number[] = [];
  const revealedIds: number[] = [];
  const removeIds = new Set<number>();
  for (const pb of [blockA, blockB]) {
    if (pb.keyId > 0) releasedKeys.push(pb.keyId);
    // Exact match to QueueController.UnlockSlots(): unlocks ALL locked slots!
    if (pb.queueKey) next.openQueueSlots = next.rules.queueCapacity;
    if (pb.innerColor > 0) {
      pb.colorId = pb.innerColor;
      pb.innerColor = 0;
      pb.keyId = 0;
      pb.queueKey = false;
      revealedIds.push(pb.id);
    } else {
      removeIds.add(pb.id);
    }
  }
  w.blocks = w.blocks.filter((b) => !removeIds.has(b.id));

  // SpawnPipes matching popped color spawn 1 passenger each
  for (const p of w.spawnPipes) {
    if (p.queue.length > 0 && p.queue[0] === colorId) passengers.push({ colorId: p.queue.shift()!, x: p.x, y: p.y });
  }

  const adjKeys = new Set<string>();
  for (const c of poppedCells) {
    for (const d of DIRS) adjKeys.add(keyOf(c.x + d.dx, c.y + d.dy));
  }

  // Block.AdvanceCovers(): Ice, Hidden, ColorLock, Crate advance on EVERY pair pop!
  for (const b of w.blocks) {
    if (coveredBefore.has(b.id)) continue;
    const wasPoppable = isBlockPoppable(w, b);
    if (b.crateColor > 0) {
      const isAdj = getBlockCells(b.x, b.y, b.blockType, b.direction).some((c) => adjKeys.has(keyOf(c.x, c.y)));
      if (b.crateColor === colorId || isAdj) b.crateColor = 0;
    }
    if (b.ice > 0) b.ice -= 1;
    if (b.lockColor === colorId) b.lockColor = 0;
    if (b.hidden > 0) b.hidden -= 1;
    if (!wasPoppable && isBlockPoppable(w, b)) recheck.push(b.id);
  }

  // MechanicController.AdvanceWallsAndMega(): keys, then bricks and big boxes that are not under a closed curtain
  for (const kId of releasedKeys) {
    const chained = unlockNearestLockOrChain(w, poppedCells, kId);
    if (chained && isBlockPoppable(w, chained)) recheck.push(chained.id);
  }
  for (const [k, hp] of [...w.bricks.entries()]) {
    if (!adjKeys.has(k)) continue;
    const [bx, by] = k.split(',').map(Number);
    if (isCellUnderCurtain(w, bx, by)) continue;
    if (hp <= 1) w.bricks.delete(k);
    else w.bricks.set(k, hp - 1);
  }
  w.megaCrates = w.megaCrates.filter((bb) => {
    if (isCellUnderCurtain(w, bb.Position.X, bb.Position.Y + bb.Arena.Y - 1)) return true;
    let hit = false;
    for (let by = 0; by < bb.Arena.Y && !hit; by++) {
      for (let bx = 0; bx < bb.Arena.X; bx++) {
        if (adjKeys.has(keyOf(bb.Position.X + bx, bb.Position.Y + by))) hit = true;
      }
    }
    if (hit) bb.Count -= 1;
    return bb.Count > 0;
  });

  // MechanicController.AdvanceCurtains(): Curtains count every pair pop (AFTER covers!)
  for (const c of w.curtains) c.RequireScore -= 1;
  w.curtains = w.curtains.filter((c) => c.RequireScore > 0);
  for (const b of w.blocks) {
    if (coveredBefore.has(b.id) && isBlockPoppable(w, b)) recheck.push(b.id);
  }

  triggerSpawners(w);
  // Peeled TwoLayer blocks are rechecked after their reveal animation, so behind the others
  recheck.push(...revealedIds);

  const alive = new Set(w.blocks.map((b) => b.id));
  for (const bomb of countingBombs) {
    if (!alive.has(bomb.id)) continue;
    bomb.bomb -= 1;
    if (bomb.bomb <= 0) {
      next.status = 'lost';
      next.loseReason = 'Bomb';
    }
  }
  trace?.push({
    kind: 'pop',
    ids: [blockAId, blockBId],
    colorId,
    riders: passengers.slice(firstRider),
    state: cloneSimState(next),
  });
  return true;
}

/** Player pop followed by the whole chain of automatic pops (MatchController.RecheckPops), then boarding. */
function executePlayerPop(next: SimState, blockAId: number, blockBId: number, partnerId: number, trace: Trace): number {
  const w = next.waves[next.waveIndex];
  const passengers: Rider[] = [];
  const recheck: number[] = [];
  // DragController.DragPop(): the surviving linked partner of the dragged block is checked first
  if (partnerId >= 0) recheck.push(partnerId);
  popPairInPlace(next, blockAId, blockBId, true, passengers, recheck, trace);

  for (let i = 0; i < recheck.length && next.status === 'playing'; i++) {
    const rb = w.blocks.find((b) => b.id === recheck[i]);
    if (!rb || !isBlockPoppable(w, rb)) continue;
    const mate = w.blocks.find(
      (o) => o.id !== rb.id && o.colorId === rb.colorId && isBlockPoppable(w, o) && blocksTouch(rb, o),
    );
    if (mate) popPairInPlace(next, rb.id, mate.id, false, passengers, recheck, trace);
  }

  settlePassengers(next, passengers, trace);
  return passengers.length;
}

/** Plays one move: exactly one drag, then everything it sets off. Pass `trace` to record the steps in between. */
export function applyMove(state: SimState, move: SimMove, trace?: SimEvent[]): SimState {
  const next = cloneSimState(state);
  const w = next.waves[next.waveIndex];
  if (!w) return next;

  // Pure slide/reposition move
  if (move.blockBId < 0) {
    const movedBlock = w.blocks.find((b) => b.id === move.moveBlockId);
    if (!movedBlock) return next;
    const dx = move.targetX - movedBlock.x;
    const dy = move.targetY - movedBlock.y;
    if (movedBlock.connGroup >= 0) {
      for (const gb of w.blocks) {
        if (gb.connGroup === movedBlock.connGroup) {
          gb.x += dx;
          gb.y += dy;
        }
      }
    } else {
      movedBlock.x = move.targetX;
      movedBlock.y = move.targetY;
    }
    trace?.push({ kind: 'moved', state: cloneSimState(next) });
    const known = w.blocks.length;
    triggerSpawners(w);
    if (w.blocks.length > known) trace?.push({ kind: 'spawn', state: cloneSimState(next) });
    next.steps += 1;
    return next;
  }

  const blockA = w.blocks.find((b) => b.id === move.blockAId);
  const blockB = w.blocks.find((b) => b.id === move.blockBId);
  if (!blockA || !blockB) return next;

  const movedBlock = blockA.id === move.moveBlockId ? blockA : blockB;
  const dx = move.targetX - movedBlock.x;
  const dy = move.targetY - movedBlock.y;
  if (movedBlock.connGroup >= 0) {
    for (const gb of w.blocks) {
      if (gb.connGroup === movedBlock.connGroup) {
        gb.x += dx;
        gb.y += dy;
      }
    }
  } else {
    movedBlock.x = move.targetX;
    movedBlock.y = move.targetY;
  }

  trace?.push({ kind: 'moved', state: cloneSimState(next) });
  const partner = movedBlock.connGroup >= 0 ? getConnectedGroup(w, movedBlock).find((g) => g.id !== movedBlock.id) : undefined;
  const released = executePlayerPop(next, move.blockAId, move.blockBId, partner?.id ?? -1, trace);
  next.steps += 1;

  if (next.status === 'lost') return next;

  // Check wave completion (Stone blocks don't need to be popped!)
  const waveCleared =
    w.blocks.every((b) => b.isStone) &&
    w.pipes.every((d) => d.queue.length === 0) &&
    w.elevators.every((e) => e.ListObjects.length === 0);

  if (waveCleared) {
    // Exact match to PassengerController.SpawnAllFromPipes(): drain remaining pipe passengers on wave clear!
    const drained = w.spawnPipes.flatMap((p) => p.queue.splice(0).map((colorId) => ({ colorId, x: p.x, y: p.y })));
    if (drained.length > 0) trace?.push({ kind: 'drain', riders: drained });
    settlePassengers(next, drained, trace, released);
    if ((next.status as SimState['status']) === 'lost') return next;

    const isLast = next.waveIndex + 1 >= next.waves.length;
    if (next.waitingQueue.length > 0 && (isLast || !next.rules.mergeWaveBuses)) {
      // Nobody left to pop and passengers still waiting: the last wave loses; with per-wave buses the
      // next wave never loads (WaveController.StepProgress), so the level is stuck as well.
      next.status = 'lost';
      next.loseReason = 'NoMove';
      return next;
    }

    if (next.waveIndex + 1 < next.waves.length) {
      next.waveIndex += 1;
      next.waves[next.waveIndex] = cloneWave(next.waves[next.waveIndex]);
      if (!next.rules.mergeWaveBuses) {
        // BusStopController.LoadWave(): docks are cleared and the sequence restarts with this wave's buses
        next.docks.fill(null);
        next.busQueue = next.waves[next.waveIndex].waveBuses.map(cloneBus);
        dispatchBuses(next, [], undefined);
        settlePassengers(next, []);
      }
      triggerSpawners(next.waves[next.waveIndex]);
      trace?.push({ kind: 'wave', state: cloneSimState(next) });
    } else {
      next.status = 'won';
      return next;
    }
  }

  return next;
}

export function hashSimState(s: SimState): string {
  const w = s.waves[s.waveIndex];
  const bStr = w.blocks
    .map(
      (b) =>
        `${b.id}@${b.x},${b.y}:${b.colorId}/${b.innerColor}/${b.ice}/${b.hidden}/${b.bomb}/${b.lockColor}/${b.crateColor}/${b.chainKeysLeft}`,
    )
    .sort()
    .join(';');
  const dStr = s.docks
    .map((d) => (d ? `${d.seq}:${d.seatTaken.map((t) => (t ? 1 : 0)).join('')}` : '-'))
    .join(',');
  const qStr = [...s.waitingQueue].sort((a, b) => a - b).join(',');
  const cStr = w.curtains.map((c) => `${c.ID}:${c.RequireScore}`).join(',');
  const lStr = [...w.locks.keys()].join(' ');
  const brStr = [...w.bricks.entries()].map(([k, hp]) => `${k}:${hp}`).join(' ');
  const bbStr = w.megaCrates.map((b) => `${b.ID}:${b.Count}`).join(',');
  const pStr = w.spawnPipes.map((p) => p.queue.length).join(',');
  const dpStr = w.pipes.map((d) => d.queue.length).join(',');
  const elStr = w.elevators.map((e) => e.ListObjects.length).join(',');
  return `W${s.waveIndex}|${bStr}|D:${dStr}|BQ:${s.busQueue.length}|Q:${qStr}/${s.openQueueSlots}|C:${cStr}|L:${lStr}|B:${brStr}|BB:${bbStr}|S:${pStr}/${dpStr}/${elStr}`;
}

/**
 * Converts a live SimState back into a DataWave for Canvas 2D rendering.
 */
export function simStateToDataWave(state: SimState): DataWave {
  const sw = state.waves[state.waveIndex];
  const wave = createEmptyWave(sw.columns, sw.rows, EMPTY);

  for (const k of sw.walls) {
    const [x, y] = k.split(',').map(Number);
    wave.DataMapTanks[y].Values[x] = WALL;
  }
  for (const k of sw.rocks) {
    const [x, y] = k.split(',').map(Number);
    wave.DataMapTanks[y].Values[x] = STATIC_ROCK;
  }
  for (const [k, keyId] of sw.locks.entries()) {
    const [x, y] = k.split(',').map(Number);
    wave.DataMapTanks[y].Values[x] = getDataLock(keyId);
  }
  for (const [k, hp] of sw.bricks.entries()) {
    const [x, y] = k.split(',').map(Number);
    wave.DataMapTanks[y].Values[x] = getDataBrickWall(hp);
  }
  for (const p of sw.spawnPipes) {
    wave.DataMapTanks[p.y].Values[p.x] = getDataSpawnPipe(p.id);
    const pipe = { ID: p.id, X: p.x, Y: p.y, Capacity: 0, ListObjects: [] };
    setPipeQueue(pipe, p.queue.map((c) => getDataItem(c)));
    wave.DataObjectSpawnPipes.push(pipe);
  }
  for (const d of sw.pipes) {
    if (d.queue.length === 0) continue;
    wave.DataMapTanks[d.y].Values[d.x] = getDataPipe(d.id, d.direction, d.hidePreview);
    const pipe = {
      ID: d.id,
      X: d.x,
      Y: d.y,
      Direction: d.direction,
      Capacity: 0,
      ListObjects: [],
      Type: d.hidePreview ? PipeType.Normal : PipeType.Glass,
    };
    setPipeQueue(pipe, d.queue.map((q) => getDataItem(q.colorId, q.blockType, q.direction)));
    wave.DataObjectPipes.push(pipe);
  }

  for (const b of sw.blocks) {
    let type = MechanicObject.Block;
    let innerType = MechanicObject.Empty;
    if (b.ice > 0) {
      type = MechanicObject.Ice;
      if (b.isStone) innerType = MechanicObject.Stone;
      else if (b.innerColor > 0) innerType = MechanicObject.TwoLayer;
      else if (b.keyId > 0) innerType = MechanicObject.KeyBlock;
      else if (b.axis !== BlockAxis.None) innerType = MechanicObject.AxisBlock;
      else if (b.hidden > 0) innerType = MechanicObject.Hidden;
      else if (b.queueKey) innerType = MechanicObject.QueueKey;
      else if (b.bomb > 0) innerType = MechanicObject.Bomb;
      else if (b.lockColor > 0) innerType = MechanicObject.ColorLock;
      else if (b.crateColor > 0) innerType = MechanicObject.Crate;
      else innerType = MechanicObject.Block;
    } else if (b.chainKeysLeft > 0) {
      type = MechanicObject.ChainLock;
      if (b.isStone) innerType = MechanicObject.Stone;
      else if (b.innerColor > 0) innerType = MechanicObject.TwoLayer;
      else if (b.keyId > 0) innerType = MechanicObject.KeyBlock;
      else if (b.axis !== BlockAxis.None) innerType = MechanicObject.AxisBlock;
      else if (b.hidden > 0) innerType = MechanicObject.Hidden;
      else if (b.queueKey) innerType = MechanicObject.QueueKey;
      else if (b.bomb > 0) innerType = MechanicObject.Bomb;
      else if (b.lockColor > 0) innerType = MechanicObject.ColorLock;
      else if (b.crateColor > 0) innerType = MechanicObject.Crate;
      else innerType = MechanicObject.Block;
    } else if (b.isStone) type = MechanicObject.Stone;
    else if (b.innerColor > 0 && b.keyId > 0) type = MechanicObject.KeyTwoLayer;
    else if (b.innerColor > 0) type = MechanicObject.TwoLayer;
    else if (b.keyId > 0) type = MechanicObject.KeyBlock;
    else if (b.axis !== BlockAxis.None) type = MechanicObject.AxisBlock;
    else if (b.hidden > 0) type = MechanicObject.Hidden;
    else if (b.queueKey) type = MechanicObject.QueueKey;
    else if (b.bomb > 0) type = MechanicObject.Bomb;
    else if (b.lockColor > 0) type = MechanicObject.ColorLock;
    else if (b.crateColor > 0) type = MechanicObject.Crate;

    wave.DataMapTanks[b.y].Values[b.x] = getDataBlockInfo(
      createDefaultBlockInfo({
        Type: type,
        InnerType: innerType,
        ID: b.id,
        IDColor: b.colorId,
        BlockType: b.blockType,
        Direction: b.direction,
        Ice: b.ice,
        InnerColor: b.innerColor,
        KeyId: b.keyId,
        Hidden: b.hidden,
        Bomb: b.bomb,
        LockColor: b.lockColor,
        CrateColor: b.crateColor,
        Axis: b.axis,
        QueueKey: b.queueKey,
        ChainKeyId: b.chainKeyId,
        ChainKeyCount: b.chainKeysLeft,
      }),
    );
  }

  wave.DataObjectMegaCrates = sw.megaCrates.map((b) => ({ ...b, Position: { ...b.Position }, Arena: { ...b.Arena } }));
  wave.DataObjectCurtains = sw.curtains.map((c) => ({ ...c, Position: { ...c.Position }, Arena: { ...c.Arena } }));
  wave.DataObjectElevators = sw.elevators.map((e) => ({
    ...e,
    Position: { ...e.Position },
    Arena: { ...e.Arena },
    ListObjects: e.ListObjects.map((o) => ({ ...o })),
  }));
  for (const [k, dir] of sw.oneWays.entries()) {
    const [X, Y] = k.split(',').map(Number);
    wave.DataObjectOneWays.push({ Position: { X, Y }, Direction: dir });
  }
  for (const [k, IDColor] of sw.gates.entries()) {
    const [X, Y] = k.split(',').map(Number);
    wave.DataObjectGates.push({ Position: { X, Y }, IDColor });
  }

  const groups = new Map<number, number[]>();
  for (const b of sw.blocks) {
    if (b.connGroup >= 0) {
      const arr = groups.get(b.connGroup) ?? [];
      arr.push(b.id);
      groups.set(b.connGroup, arr);
    }
  }
  for (const ids of groups.values()) {
    if (ids.length === 2) wave.DataConnections.push({ ListIDObjects: ids });
  }

  for (const b of state.busQueue) {
    wave.DataBusQueue.push(getDataBus(b.capacity, b.colorId, b.id, BusType.Normal));
  }

  return wave;
}
