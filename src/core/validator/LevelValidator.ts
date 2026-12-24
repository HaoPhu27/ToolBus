/**
 * Mirrors Unity DataLevelIO.Validate() (Version 3) + static fast checks + per-color Passenger Balance.
 */
import { isValidColor } from '../color/ColorManager';
import {
  CellCoord,
  DataDirection,
  getBlockCellCount,
  getBlockCells,
  getShapeSize,
  isValidDirection,
} from '../constants/blockShapes';
import { GAME_COMPAT } from '../constants/mechanics';
import {
  BlockAxis,
  BusType,
  Coordinates,
  DataBlockInfo,
  CURRENT_LEVEL_VERSION,
  DataLevel,
  DataObjectBusMeta,
  getLevelDimensions,
  getWaveDimensions,
  isBusMetaDefault,
  MechanicObject,
  ObjectQueue,
  PipeType,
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
  getMechanicObject,
  isParamBlock,
  isSimpleBlock,
} from '../level/DataLevelConvert';

export type IssueSeverity = 'error' | 'warning';

export interface ValidationIssue {
  severity: IssueSeverity;
  waveIndex: number;
  x?: number;
  y?: number;
  busId?: number;
  message: string;
}

export interface ColorBalanceRow {
  colorId: number;
  boardPassengers: number;
  innerPassengers: number;
  spawnPipePassengers: number;
  pipePassengers: number;
  elevatorPassengers: number;
  totalPassengers: number;
  busSeats: number;
  diff: number; // totalPassengers - busSeats
}

export interface BalanceSummary {
  rows: ColorBalanceRow[];
  totalPassengers: number;
  totalBusSeats: number;
  diff: number;
  isBalancedByColor: boolean;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  balance: BalanceSummary;
}

function getOrCreateBalance(map: Map<number, ColorBalanceRow>, colorId: number): ColorBalanceRow {
  let row = map.get(colorId);
  if (!row) {
    row = {
      colorId,
      boardPassengers: 0,
      innerPassengers: 0,
      spawnPipePassengers: 0,
      pipePassengers: 0,
      elevatorPassengers: 0,
      totalPassengers: 0,
      busSeats: 0,
      diff: 0,
    };
    map.set(colorId, row);
  }
  return row;
}

export function computePassengerBalance(data: DataLevel, waveFilter?: number): BalanceSummary {
  const map = new Map<number, ColorBalanceRow>();

  for (let wi = 0; wi < data.DataWaves.length; wi++) {
    if (waveFilter !== undefined && wi !== waveFilter) continue;
    const w = data.DataWaves[wi];

    // 1. Board blocks
    for (const row of w.DataMapTanks) {
      for (const v of row.Values) {
        const info = convertDataBlockInfo(v);
        if (!info || info.HasUnknownShape) continue;
        const core = getCoreType(info);
        if (core === MechanicObject.Stone) continue; // Stone spawns 0 passengers
        const cells = getBlockCellCount(info.BlockType);
        if (info.IDColor > 0) {
          getOrCreateBalance(map, info.IDColor).boardPassengers += cells;
        }
        if ((core === MechanicObject.TwoLayer || core === MechanicObject.KeyTwoLayer) && info.InnerColor > 0) {
          getOrCreateBalance(map, info.InnerColor).innerPassengers += cells;
        }
      }
    }

    // 2. SpawnPipes (each item = 1 passenger)
    for (const { Id } of w.DataObjectSpawnPipes.flatMap((p) => p.ListObjects)) {
      const item = convertDataItem(Id);
      if (item.valid && item.idColor > 0) {
        getOrCreateBalance(map, item.idColor).spawnPipePassengers += 1;
      }
    }

    // 3. Pipes (each item = block cell count)
    for (const { Id } of w.DataObjectPipes.flatMap((p) => p.ListObjects)) {
      const item = convertDataItem(Id);
      if (item.valid && item.idColor > 0) {
        getOrCreateBalance(map, item.idColor).pipePassengers += getBlockCellCount(item.blockType);
      }
    }

    // 4. Elevators (supports any block type, including TwoLayer & Stone)
    for (const e of w.DataObjectElevators) {
      for (const q of e.ListObjects) {
        const info = convertDataBlockInfo(q.Id);
        if (!info || info.HasUnknownShape) continue;
        const core = getCoreType(info);
        if (core === MechanicObject.Stone) continue;
        const cells = getBlockCellCount(info.BlockType);
        if (info.IDColor > 0) {
          getOrCreateBalance(map, info.IDColor).elevatorPassengers += cells;
        }
        if ((core === MechanicObject.TwoLayer || core === MechanicObject.KeyTwoLayer) && info.InnerColor > 0) {
          getOrCreateBalance(map, info.InnerColor).elevatorPassengers += cells;
        }
      }
    }

    // 5. Bus seats
    const metaByBus = new Map<number, DataObjectBusMeta>();
    for (const m of w.DataObjectBusMetas) metaByBus.set(m.BusID, m);

    for (const bv of w.DataBusQueue) {
      const bus = convertDataBus(bv);
      const meta = metaByBus.get(bus.id);
      const pre = meta ? Math.max(0, Math.min(bus.capacity, meta.PreSeatedCount)) : 0;
      if (meta && meta.ListIDColors.length === bus.capacity) {
        // Free seats are indices [pre .. capacity-1]
        for (let si = pre; si < bus.capacity; si++) {
          const c = meta.ListIDColors[si];
          if (c > 0) getOrCreateBalance(map, c).busSeats += 1;
        }
      } else {
        const free = Math.max(0, bus.capacity - pre);
        if (bus.idColor > 0 && free > 0) {
          getOrCreateBalance(map, bus.idColor).busSeats += free;
        }
      }
    }
  }

  let totalPassengers = 0;
  let totalBusSeats = 0;
  let isBalancedByColor = true;
  const rows = [...map.values()].sort((a, b) => a.colorId - b.colorId);

  for (const r of rows) {
    r.totalPassengers =
      r.boardPassengers +
      r.innerPassengers +
      r.spawnPipePassengers +
      r.pipePassengers +
      r.elevatorPassengers;
    r.diff = r.totalPassengers - r.busSeats;
    totalPassengers += r.totalPassengers;
    totalBusSeats += r.busSeats;
    if (r.diff !== 0) isBalancedByColor = false;
  }

  return {
    rows,
    totalPassengers,
    totalBusSeats,
    diff: totalPassengers - totalBusSeats,
    isBalancedByColor,
  };
}

export function validateLevel(data: DataLevel): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const balance = computePassengerBalance(data);

  const pushErr = (waveIndex: number, message: string, loc?: { x?: number; y?: number; busId?: number }) => {
    errors.push({ severity: 'error', waveIndex, ...loc, message });
  };
  const pushWarn = (waveIndex: number, message: string, loc?: { x?: number; y?: number; busId?: number }) => {
    warnings.push({ severity: 'warning', waveIndex, ...loc, message });
  };

  if (data.Version !== CURRENT_LEVEL_VERSION) {
    pushErr(0, `Version ${data.Version} khác bản hiện tại (${CURRENT_LEVEL_VERSION})`);
  }
  if (data.LevelId <= 0) pushErr(0, 'LevelId phải > 0');
  if (!data.DataWaves || data.DataWaves.length === 0) {
    pushErr(0, 'Level không có wave nào');
    return { valid: false, errors, warnings, balance };
  }

  const { columns: C, rows: R } = getLevelDimensions(data);
  if (C <= 0 || R <= 0) {
    pushErr(0, `Kích thước bàn không hợp lệ ${C}×${R}`);
    return { valid: false, errors, warnings, balance };
  }

  /** Port of DataLevelIO.CheckItem: queue items are plain Blocks with ID 0, one cell wide along the pipe direction. */
  const checkItem = (value: bigint, waveIndex: number, where: string, maxLength = 1, vertical = false) => {
    const info = convertDataBlockInfo(value);
    const ok =
      info !== null &&
      info.Type === MechanicObject.Block &&
      info.ID === 0 &&
      !info.HasUnknownShape &&
      isValidColor(info.IDColor);
    if (!ok) {
      pushErr(waveIndex, `${where}: vật ${value} sai (cần Block, ID 0, màu hợp lệ)`);
      return;
    }
    const { width, height } = getShapeSize(info.BlockType, info.Direction);
    const along = vertical ? height : width;
    const across = vertical ? width : height;
    if (across !== 1 || along > maxLength) {
      pushErr(waveIndex, `${where}: vật ${value} khung ${width}×${height} sai (thanh dài tối đa ${maxLength} theo hướng nhả)`);
    }
  };

  /** Port of DataLevelIO.CheckQueue. */
  const checkQueue = (items: readonly ObjectQueue[], capacity: number, waveIndex: number, where: string) => {
    if (items.length === 0) pushErr(waveIndex, `${where}: ListObjects rỗng`);
    if (capacity !== items.length) pushErr(waveIndex, `${where}: Capacity ${capacity}, cần ${items.length} (số vật)`);
    if (items.some((o, idx) => o.Position !== idx)) pushErr(waveIndex, `${where}: Position phải là 0, 1, 2… theo thứ tự`);
  };

  /** Port of DataLevelIO.CheckBlock: the same rules apply to blocks on the board and inside Elevators. */
  const checkBlock = (info: DataBlockInfo, i: number, name: string, loc: { x: number; y: number }) => {
    const err = (message: string) => pushErr(i, `Wave ${i + 1}: ${name} ${message}`, loc);
    const core = getCoreType(info);
    if (info.HasUnknownShape) err('có hình không thuộc BlockType nào');
    if (core === MechanicObject.Stone) {
      if (info.IDColor !== 0) err('là khối đá, phải có IDColor = 0');
    } else if (!isValidColor(info.IDColor)) err(`có màu ${info.IDColor} không hợp lệ`);
    for (const subColor of [info.InnerColor, info.LockColor, info.CrateColor]) {
      if (subColor !== 0 && !isValidColor(subColor)) err(`có màu phụ ${subColor} không hợp lệ`);
    }
    if (info.Type === MechanicObject.Ice || info.Type === MechanicObject.ChainLock) {
      if (info.Type === MechanicObject.Ice && info.Ice < 1) err('là khối băng, cần số lớp ≥ 1');
      if (info.Type === MechanicObject.ChainLock && (info.ChainKeyId < 1 || info.ChainKeyCount < 1)) {
        err('là khối xích, cần ChainKeyId và ChainKeyCount ≥ 1');
      }
      if (!isSimpleBlock(info.InnerType) && !isParamBlock(info.InnerType)) err(`bọc Type ${info.InnerType} không hợp lệ`);
    }
    const twoLayer = core === MechanicObject.TwoLayer || core === MechanicObject.KeyTwoLayer;
    if ((core === MechanicObject.KeyBlock || core === MechanicObject.KeyTwoLayer) && info.KeyId < 1) err('mang chìa, cần KeyId 1..99');
    if (twoLayer && info.InnerColor === 0) err('là khối hai lớp, thiếu màu trong');
    if (core === MechanicObject.AxisBlock && info.Axis !== BlockAxis.Vertical && info.Axis !== BlockAxis.Horizontal) {
      err(`có Axis ${info.Axis} sai`);
    }
    if ((core === MechanicObject.Hidden && info.Hidden < 1) || (core === MechanicObject.Bomb && info.Bomb < 1)) err('cần số lượt ≥ 1');
    if ((core === MechanicObject.ColorLock && info.LockColor === 0) || (core === MechanicObject.Crate && info.CrateColor === 0)) {
      err('thiếu màu khoá / thùng');
    }
  };

  for (let i = 0; i < data.DataWaves.length; i++) {
    const w = data.DataWaves[i];
    const dims = getWaveDimensions(w);
    if (dims.rows !== R) {
      pushErr(i, `Wave ${i + 1}: DataMapTanks có ${dims.rows} hàng, wave 1 có ${R}`);
      continue;
    }
    for (let r = 0; r < dims.rows; r++) {
      if (w.DataMapTanks[r].Values.length !== C) {
        pushErr(i, `Wave ${i + 1}: hàng ${r} không đủ ${C} ô`);
      }
    }
    if (w.DataMapTanks.some((row) => row.Values.length !== C)) continue;

    const ids = new Set<number>();
    const cellsById = new Map<number, CellCoord[]>();
    const spawnPipeCells = new Map<number, CellCoord>();
    const pipeCells = new Map<number, CellCoord & { direction: DataDirection; type: PipeType }>();
    const occupied = new Map<string, string>();
    const lockKeyIds = new Set<number>();
    const carriedKeyIds = new Set<number>();

    const inBounds = (x: number, y: number) => y >= 0 && y < R && x >= 0 && x < w.DataMapTanks[y].Values.length;
    const cellKey = (x: number, y: number) => `${x},${y}`;
    /** Port of DataLevelIO.IsBlockedForever: nothing can ever enter this cell. */
    const isBlockedForever = (x: number, y: number) => {
      if (!inBounds(x, y)) return true;
      const m = getMechanicObject(w.DataMapTanks[y].Values[x]);
      return m === MechanicObject.Wall || m === MechanicObject.StaticRock || m === MechanicObject.SpawnPipe;
    };

    for (let y = 0; y < dims.rows; y++) {
      const values = w.DataMapTanks[y].Values;
      for (let x = 0; x < values.length; x++) {
        const v = values[x];
        const m = getMechanicObject(v);

        if (m === MechanicObject.Empty || m === MechanicObject.Wall || m === MechanicObject.StaticRock) {
          if (v !== BigInt(m)) pushErr(i, `Wave ${i + 1}: ô (${x},${y}) = ${v} sai, ${MechanicObject[m]} chỉ là ${m}`, { x, y });
          if (m === MechanicObject.StaticRock) occupied.set(cellKey(x, y), 'đá tĩnh');
          continue;
        }
        if (m === MechanicObject.Lock) {
          const keyId = convertDataLock(v);
          if (keyId < 1) pushErr(i, `Wave ${i + 1}: ổ khoá (${x},${y}) cần KeyId 1..99`, { x, y });
          else lockKeyIds.add(keyId);
          occupied.set(cellKey(x, y), 'ổ khoá');
          continue;
        }
        if (m === MechanicObject.BrickWall) {
          const hp = convertDataBrickWall(v);
          if (hp <= 0) pushErr(i, `Wave ${i + 1}: tường gạch (${x},${y}) có Hp ${hp}`, { x, y });
          occupied.set(cellKey(x, y), 'tường gạch');
          continue;
        }
        if (m === MechanicObject.SpawnPipe) {
          const spawnPipeId = convertDataSpawnPipe(v);
          if (spawnPipeCells.has(spawnPipeId)) pushErr(i, `Wave ${i + 1}: trùng ID ống nhả khách ${spawnPipeId}`, { x, y });
          else spawnPipeCells.set(spawnPipeId, { x, y });
          occupied.set(cellKey(x, y), 'ống nhả khách');
          continue;
        }
        if (m === MechanicObject.GlassPipe || m === MechanicObject.Pipe) {
          const { id: pipeId, direction } = convertDataPipe(v);
          if (pipeCells.has(pipeId)) pushErr(i, `Wave ${i + 1}: trùng ID ống nhả khối ${pipeId}`, { x, y });
          else {
            const type = m === MechanicObject.GlassPipe ? PipeType.Glass : PipeType.Normal;
            pipeCells.set(pipeId, { x, y, direction, type });
          }
          if (!isValidDirection(direction)) {
            pushErr(i, `Wave ${i + 1}: ống nhả khối ${pipeId} hướng ${direction} sai`, { x, y });
          }
          occupied.set(cellKey(x, y), 'ống nhả khối');
          continue;
        }

        const info = convertDataBlockInfo(v);
        if (!info) {
          pushErr(i, `Wave ${i + 1}: ô (${x},${y}) có Type ${m} chưa hỗ trợ trên lưới`, { x, y });
          continue;
        }

        const id = info.ID;
        if (id < 1 || id > GAME_COMPAT.MAX_ID) {
          pushErr(i, `Wave ${i + 1}: khối (${x},${y}) có ID ${id}, cần 1..999`, { x, y });
        } else if (ids.has(id)) {
          pushErr(i, `Wave ${i + 1}: khối ID ${id} có hai ô gốc`, { x, y });
        } else {
          ids.add(id);
        }

        checkBlock(info, i, `khối ${id}`, { x, y });
        if (info.KeyId >= 1) carriedKeyIds.add(info.KeyId);
        if (info.ChainKeyId >= 1) lockKeyIds.add(info.ChainKeyId);
        if (info.HasUnknownShape) continue;

        const cells = getBlockCells(x, y, info.BlockType, info.Direction);
        cellsById.set(id, cells);
        for (const cell of cells) {
          if (!inBounds(cell.x, cell.y)) {
            pushErr(i, `Wave ${i + 1}: khối ${id} tràn ra ngoài bàn`, { x, y });
            break;
          }
          if ((cell.x !== x || cell.y !== y) && w.DataMapTanks[cell.y].Values[cell.x] !== EMPTY) {
            pushErr(
              i,
              `Wave ${i + 1}: ô (${cell.x},${cell.y}) thuộc khối ${id} phải để Empty`,
              { x: cell.x, y: cell.y },
            );
          }
          const k = cellKey(cell.x, cell.y);
          const prev = occupied.get(k);
          if (prev) {
            pushErr(i, `Wave ${i + 1}: khối ${id} chồng lên ${prev} tại (${cell.x},${cell.y})`, {
              x: cell.x,
              y: cell.y,
            });
          }
          occupied.set(k, `khối ${id}`);
        }
      }
    }

    // Include keys & chain locks inside Elevators before checking orphan Key/Lock warnings
    for (const e of w.DataObjectElevators) {
      for (const q of e.ListObjects) {
        const qInfo = convertDataBlockInfo(q.Id);
        if (!qInfo) continue;
        if (qInfo.KeyId >= 1) carriedKeyIds.add(qInfo.KeyId);
        if (qInfo.ChainKeyId >= 1) lockKeyIds.add(qInfo.ChainKeyId);
      }
    }

    // Orphan keys (missing keys are counted in CheckKeys below)
    for (const kId of carriedKeyIds) {
      if (!lockKeyIds.has(kId)) {
        pushWarn(i, `Wave ${i + 1}: chìa KeyId=${kId} không có ổ khoá tương ứng`);
      }
    }

    // MegaCrates
    const boxIds = new Set<number>();
    for (const b of w.DataObjectMegaCrates) {
      if (b.ID < 1 || b.ID > 999 || boxIds.has(b.ID)) {
        pushErr(i, `Wave ${i + 1}: thùng lớn ID ${b.ID} trùng hoặc ngoài 1..999`, { x: b.Position.X, y: b.Position.Y });
      }
      boxIds.add(b.ID);
      if (b.Count < 1) pushErr(i, `Wave ${i + 1}: thùng lớn ${b.ID} có Count ${b.Count}`, { x: b.Position.X, y: b.Position.Y });
      if (b.Arena.X !== 2 || b.Arena.Y !== 2) {
        pushErr(i, `Wave ${i + 1}: thùng lớn ${b.ID} Arena ${b.Arena.X}×${b.Arena.Y} (chỉ hỗ trợ 2×2)`, {
          x: b.Position.X,
          y: b.Position.Y,
        });
        continue;
      }
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const cx = b.Position.X + dx;
          const cy = b.Position.Y + dy;
          if (!inBounds(cx, cy)) {
            pushErr(i, `Wave ${i + 1}: thùng lớn ${b.ID} nằm ngoài bàn`, { x: b.Position.X, y: b.Position.Y });
            continue;
          }
          if (w.DataMapTanks[cy].Values[cx] !== EMPTY) {
            pushErr(i, `Wave ${i + 1}: ô (${cx},${cy}) dưới thùng lớn ${b.ID} phải để Empty`, { x: cx, y: cy });
          }
          const k = cellKey(cx, cy);
          const prev = occupied.get(k);
          if (prev) pushErr(i, `Wave ${i + 1}: thùng lớn ${b.ID} chồng lên ${prev}`, { x: cx, y: cy });
          occupied.set(k, `thùng lớn ${b.ID}`);
        }
      }
    }

    // CheckKeys (for ChainLock + Lock sufficiency)
    const keySpare = new Map<number, number>();
    const chainedKeyIds = new Set<number>();
    const addKeyDelta = (k: number, delta: number) => keySpare.set(k, (keySpare.get(k) ?? 0) + delta);
    for (const row of w.DataMapTanks) {
      for (const v of row.Values) {
        if (getMechanicObject(v) === MechanicObject.Lock) addKeyDelta(convertDataLock(v), -1);
        const info = convertDataBlockInfo(v);
        if (!info) continue;
        if (info.KeyId > 0) addKeyDelta(info.KeyId, 1);
        if (info.ChainKeyId >= 1) {
          chainedKeyIds.add(info.ChainKeyId);
          addKeyDelta(info.ChainKeyId, -info.ChainKeyCount);
        }
      }
    }
    for (const e of w.DataObjectElevators) {
      for (const q of e.ListObjects) {
        const info = convertDataBlockInfo(q.Id);
        if (!info) continue;
        if (info.KeyId > 0) addKeyDelta(info.KeyId, 1);
        if (info.ChainKeyId >= 1) {
          chainedKeyIds.add(info.ChainKeyId);
          addKeyDelta(info.ChainKeyId, -info.ChainKeyCount);
        }
      }
    }
    for (const [kId, spare] of keySpare.entries()) {
      if (spare >= 0) continue;
      // One key opens exactly one Lock (or one chain step)
      if (chainedKeyIds.has(kId)) pushErr(i, `Wave ${i + 1}: KeyId ${kId} thiếu ${-spare} chìa cho dây xích / ổ khoá`);
      else pushWarn(i, `Wave ${i + 1}: KeyId ${kId} thiếu ${-spare} chìa, còn ổ khoá không mở được`);
    }

    // Curtains (DataObjectCurtains)
    const curtainIds = new Set<number>();
    const curtainedCells = new Set<string>();
    for (const c of w.DataObjectCurtains) {
      if (c.ID < 1 || c.ID > 999 || curtainIds.has(c.ID)) {
        pushErr(i, `Wave ${i + 1}: rèm ID ${c.ID} trùng hoặc ngoài 1..999`, { x: c.Position.X, y: c.Position.Y });
      }
      curtainIds.add(c.ID);
      if (c.RequireScore < 1) pushErr(i, `Wave ${i + 1}: rèm ${c.ID} cần RequireScore ≥ 1`, { x: c.Position.X, y: c.Position.Y });
      if (c.Arena.X < 1 || c.Arena.Y < 1) {
        pushErr(i, `Wave ${i + 1}: rèm ${c.ID} có Arena ${c.Arena.X}×${c.Arena.Y}`, { x: c.Position.X, y: c.Position.Y });
        continue;
      }
      const inside = new Set<string>();
      for (let cy = c.Position.Y; cy < c.Position.Y + c.Arena.Y; cy++) {
        for (let cx = c.Position.X; cx < c.Position.X + c.Arena.X; cx++) {
          if (!inBounds(cx, cy)) pushErr(i, `Wave ${i + 1}: rèm ${c.ID} nằm ngoài bàn`, { x: c.Position.X, y: c.Position.Y });
          const ck = cellKey(cx, cy);
          if (curtainedCells.has(ck)) pushErr(i, `Wave ${i + 1}: rèm ${c.ID} chồng lên rèm khác`, { x: cx, y: cy });
          curtainedCells.add(ck);
          const thing = occupied.get(ck);
          if (thing) inside.add(thing);
        }
      }
      for (const [ck, thing] of occupied.entries()) {
        if (thing.startsWith('khối') && inside.has(thing) && !curtainedCells.has(ck)) {
          pushErr(i, `Wave ${i + 1}: rèm ${c.ID} che nửa chừng ${thing}`, { x: c.Position.X, y: c.Position.Y });
        }
      }
    }

    // Connections (strictly 2 blocks per wooden plank, matching DataLevelRuntime.ToBlocks)
    const linkedIds = new Set<number>();
    for (const c of w.DataConnections) {
      if (c.ListIDObjects.length !== 2) pushErr(i, `Wave ${i + 1}: DataConnections phải nối đúng 2 khối`);
      for (const id of c.ListIDObjects) {
        if (!ids.has(id)) pushErr(i, `Wave ${i + 1}: DataConnections trỏ tới khối ${id} không có trên lưới`);
        if (linkedIds.has(id)) pushErr(i, `Wave ${i + 1}: khối ${id} nằm trong nhiều DataConnections`);
        linkedIds.add(id);
      }
      const [first, second] = c.ListIDObjects.map((id) => cellsById.get(id));
      if (
        c.ListIDObjects.length === 2 &&
        first &&
        second &&
        !first.some((a) => second.some((b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1))
      ) {
        pushErr(i, `Wave ${i + 1}: DataConnections nối khối ${c.ListIDObjects[0]} và ${c.ListIDObjects[1]} không kề nhau`, first[0]);
      }
    }

    // SpawnPipes
    const spawnPipeData = new Set<number>();
    for (const p of w.DataObjectSpawnPipes) {
      const where = `Wave ${i + 1}: ống nhả khách ${p.ID}`;
      const loc = { x: p.X, y: p.Y };
      if (p.ID < 1 || p.ID > GAME_COMPAT.MAX_ID) pushErr(i, `${where} cần ID 1..999`, loc);
      if (spawnPipeData.has(p.ID)) pushErr(i, `${where} trùng ID trong DataObjectSpawnPipes`, loc);
      spawnPipeData.add(p.ID);
      const cell = spawnPipeCells.get(p.ID);
      if (!cell) pushErr(i, `${where} không có ô SpawnPipe trên lưới`, loc);
      else if (cell.x !== p.X || cell.y !== p.Y) {
        pushErr(i, `${where} ghi (${p.X},${p.Y}), trên lưới là (${cell.x},${cell.y})`, { x: cell.x, y: cell.y });
      }
      checkQueue(p.ListObjects, p.Capacity, i, where);
      for (const o of p.ListObjects) checkItem(o.Id, i, where);
    }
    for (const [id, cell] of spawnPipeCells) {
      if (!spawnPipeData.has(id)) pushErr(i, `Wave ${i + 1}: ô SpawnPipe ${id} thiếu DataObjectSpawnPipes`, cell);
    }

    // Pipes (GlassPipe / Pipe)
    const pipeData = new Set<number>();
    for (const p of w.DataObjectPipes) {
      const where = `Wave ${i + 1}: ống nhả khối ${p.ID}`;
      const loc = { x: p.X, y: p.Y };
      if (p.ID < 1 || p.ID > GAME_COMPAT.MAX_ID) pushErr(i, `${where} cần ID 1..999`, loc);
      if (pipeData.has(p.ID)) pushErr(i, `${where} trùng ID trong DataObjectPipes`, loc);
      pipeData.add(p.ID);
      const cell = pipeCells.get(p.ID);
      if (!cell) pushErr(i, `${where} không có ô GlassPipe / Pipe trên lưới`, loc);
      else {
        const at = { x: cell.x, y: cell.y };
        if (cell.x !== p.X || cell.y !== p.Y) pushErr(i, `${where} ghi (${p.X},${p.Y}), trên lưới là (${cell.x},${cell.y})`, at);
        if (cell.direction !== p.Direction) {
          pushErr(i, `${where} ghi hướng ${DataDirection[p.Direction]}, trên lưới là ${DataDirection[cell.direction]}`, at);
        }
        if (cell.type !== p.Type) pushErr(i, `${where} ghi Type ${PipeType[p.Type]}, trên lưới là ${PipeType[cell.type]}`, at);
        const stepX = cell.direction === DataDirection.Right ? 1 : cell.direction === DataDirection.Left ? -1 : 0;
        const stepY = cell.direction === DataDirection.Up ? 1 : cell.direction === DataDirection.Down ? -1 : 0;
        if (isBlockedForever(cell.x + stepX, cell.y + stepY)) {
          pushErr(i, `${where} hướng ${DataDirection[cell.direction]} ra ngoài bàn hoặc vào vật không phá được`, at);
        }
      }
      checkQueue(p.ListObjects, p.Capacity, i, where);
      const vertical = p.Direction === DataDirection.Up || p.Direction === DataDirection.Down;
      for (const o of p.ListObjects) {
        checkItem(o.Id, i, where, Math.min(GAME_COMPAT.MAX_BAR_LENGTH, Math.max(C, R)), vertical);
      }
    }
    for (const [id, cell] of pipeCells) {
      if (!pipeData.has(id)) pushErr(i, `Wave ${i + 1}: ô GlassPipe / Pipe ${id} thiếu DataObjectPipes`, { x: cell.x, y: cell.y });
    }

    // Elevators
    const elevatorIds = new Set<number>();
    for (const e of w.DataObjectElevators) {
      if (e.ID < 1 || e.ID > GAME_COMPAT.MAX_ID) {
        pushErr(i, `Wave ${i + 1}: thang máy ID ${e.ID}, cần 1..999`, { x: e.Position.X, y: e.Position.Y });
      }
      if (elevatorIds.has(e.ID)) pushErr(i, `Wave ${i + 1}: DataObjectElevators trùng ID ${e.ID}`);
      elevatorIds.add(e.ID);
      const { X: ew, Y: eh } = e.Arena;
      const { X: ex, Y: ey } = e.Position;
      if (ew < 1 || eh < 1 || ex < 0 || ey < 0 || ex + ew > C || ey + eh > R) {
        pushErr(i, `Wave ${i + 1}: thang máy ${e.ID} nằm ngoài bàn`, { x: ex, y: ey });
      }
      if (e.ListObjects.length === 0) pushErr(i, `Wave ${i + 1}: thang máy ${e.ID} rỗng`, { x: ex, y: ey });
      const orders = [...new Set(e.ListObjects.map((q) => q.Order))].sort((a, b) => a - b);
      if (orders.some((order, idx) => order !== idx)) {
        pushErr(i, `Wave ${i + 1}: thang máy ${e.ID} có Order ${orders.join(', ')}, phải liền từ 0`, { x: ex, y: ey });
      }
      if (ew !== eh || ew > 2) {
        pushWarn(i, `Wave ${i + 1}: thang máy ${e.ID} sàn ${ew}×${eh}, prefab chỉ có 1×1 và 2×2`, { x: ex, y: ey });
      }
      const used = new Set<string>();
      for (const q of e.ListObjects) {
        const qInfo = convertDataBlockInfo(q.Id);
        if (!qInfo || qInfo.ID !== 0 || qInfo.HasUnknownShape) {
          pushErr(i, `Wave ${i + 1}: thang máy ${e.ID} vật ${q.Id} sai (cần khối có ID = 0)`, { x: ex, y: ey });
          continue;
        }
        checkBlock(qInfo, i, `thang máy ${e.ID}, vật ${q.Id}`, { x: ex, y: ey });
        if (q.Order < 0) {
          continue; // already reported by the contiguous Order check
        }
        const qCells = getBlockCells(q.X, q.Y, qInfo.BlockType, qInfo.Direction);
        for (const qc of qCells) {
          const k = `${qc.x},${qc.y},${q.Order}`;
          if (qc.x < 0 || qc.y < 0 || qc.x >= ew || qc.y >= eh) {
            pushErr(i, `Wave ${i + 1}: thang máy ${e.ID} vật (${q.X},${q.Y})/Order ${q.Order} tràn ngoài sàn ${ew}×${eh}`, { x: ex, y: ey });
            break;
          }
          if (used.has(k)) {
            pushErr(i, `Wave ${i + 1}: thang máy ${e.ID} trùng ô (${qc.x},${qc.y}) ở Order ${q.Order}`, { x: ex, y: ey });
          } else {
            used.add(k);
          }
        }
      }
    }

    // OneWays & Gates
    const checkOverlay = (position: Coordinates, used: Set<string>, where: string) => {
      const loc = { x: position.X, y: position.Y };
      const k = cellKey(position.X, position.Y);
      if (!inBounds(position.X, position.Y)) pushErr(i, `${where} nằm ngoài bàn`, loc);
      else if (isBlockedForever(position.X, position.Y)) pushErr(i, `${where} nằm trên Wall / đá tĩnh / ống nhả khách`, loc);
      if (used.has(k)) pushErr(i, `${where} trùng ô`, loc);
      used.add(k);
    };
    const oneWayCells = new Set<string>();
    for (const a of w.DataObjectOneWays) {
      const where = `Wave ${i + 1}: ô một chiều (${a.Position.X},${a.Position.Y})`;
      if (!isValidDirection(a.Direction)) pushErr(i, `${where} hướng ${a.Direction} sai`, { x: a.Position.X, y: a.Position.Y });
      checkOverlay(a.Position, oneWayCells, where);
    }
    const gateCells = new Set<string>();
    for (const g of w.DataObjectGates) {
      const where = `Wave ${i + 1}: cổng màu (${g.Position.X},${g.Position.Y})`;
      if (!isValidColor(g.IDColor)) pushErr(i, `${where} màu ${g.IDColor} không hợp lệ`, { x: g.Position.X, y: g.Position.Y });
      checkOverlay(g.Position, gateCells, where);
    }

    if (ids.size === 0 && pipeCells.size === 0 && spawnPipeCells.size === 0 && elevatorIds.size === 0) {
      pushErr(i, `Wave ${i + 1}: không có khối / ống nhả khối`);
    }
    if (w.DataBusQueue.length === 0) {
      pushErr(i, `Wave ${i + 1}: DataBusQueue rỗng`);
    }

    // Buses & BusMetas
    const busIds = new Set<number>();
    const metas = new Map<number, DataObjectBusMeta>();
    for (const m of w.DataObjectBusMetas) {
      if (metas.has(m.BusID)) pushErr(i, `Wave ${i + 1}: DataObjectBusMetas trùng BusID ${m.BusID}`, { busId: m.BusID });
      else metas.set(m.BusID, m);
      if (isBusMetaDefault(m)) pushErr(i, `Wave ${i + 1}: DataObjectBusMetas xe ${m.BusID} toàn mặc định, hãy bỏ đi`, { busId: m.BusID });
      if (m.IDColorSecondary !== 0 && !isValidColor(m.IDColorSecondary)) {
        pushErr(i, `Wave ${i + 1}: xe ${m.BusID} màu phụ ${m.IDColorSecondary} không hợp lệ`, { busId: m.BusID });
      }
      for (const c of m.ListIDColors) {
        if (!isValidColor(c)) pushErr(i, `Wave ${i + 1}: xe ${m.BusID} màu ghế ${c} không hợp lệ`, { busId: m.BusID });
      }
    }

    for (let bi = 0; bi < w.DataBusQueue.length; bi++) {
      const bus = convertDataBus(w.DataBusQueue[bi]);
      if (bus.id < 1 || bus.id > 999) {
        pushErr(i, `Wave ${i + 1}: xe thứ ${bi + 1} ID ${bus.id}, cần 1..999`);
      } else if (busIds.has(bus.id)) {
        pushErr(i, `Wave ${i + 1}: DataBusQueue trùng ID xe ${bus.id}`, { busId: bus.id });
      } else {
        busIds.add(bus.id);
      }
      if (bus.type !== BusType.Normal) pushErr(i, `Wave ${i + 1}: xe ${bus.id} Type ${bus.type} chưa hỗ trợ`, { busId: bus.id });
      if (bus.capacity <= 0) pushErr(i, `Wave ${i + 1}: xe ${bus.id} số ghế = ${bus.capacity}`, { busId: bus.id });
      if (!isValidColor(bus.idColor)) pushErr(i, `Wave ${i + 1}: xe ${bus.id} màu ${bus.idColor} không hợp lệ`, { busId: bus.id });
      if (!GAME_COMPAT.BUS_CAPACITIES.includes(bus.capacity)) {
        pushWarn(i, `Wave ${i + 1}: xe ${bus.id} cỡ ${bus.capacity} (Bus.prefab chuẩn là ${GAME_COMPAT.BUS_CAPACITIES.join('/')})`, { busId: bus.id });
      }
      const meta = metas.get(bus.id);
      if (meta) {
        if (meta.ListIDColors.length > 0 && meta.ListIDColors.length !== bus.capacity) {
          pushErr(i, `Wave ${i + 1}: xe ${bus.id} có ${meta.ListIDColors.length} màu ghế, cần ${bus.capacity}`, { busId: bus.id });
        }
        if (meta.PreSeatedCount < 0 || meta.PreSeatedCount > bus.capacity) {
          pushErr(i, `Wave ${i + 1}: xe ${bus.id} PreSeatedCount ${meta.PreSeatedCount} ngoài 0..${bus.capacity}`, { busId: bus.id });
        }
      }
    }
    for (const busId of metas.keys()) {
      if (!busIds.has(busId)) {
        pushErr(i, `Wave ${i + 1}: DataObjectBusMetas trỏ tới xe ${busId} không có trong DataBusQueue`, { busId });
      }
    }
  }

  // Total passenger == total free seats (hard error, matching C# DataLevelIO.Validate)
  if (balance.diff !== 0) {
    pushErr(0, `Tổng khách (${balance.totalPassengers}) khác tổng ghế trống của xe (${balance.totalBusSeats})`);
  }

  // Per-color mismatch (warning in tool so designers catch exact color imbalance immediately)
  for (const r of balance.rows) {
    if (r.diff !== 0) {
      pushWarn(
        0,
        `Màu #${r.colorId}: ${r.totalPassengers} khách vs ${r.busSeats} ghế (lệch ${r.diff > 0 ? `+${r.diff}` : r.diff})`,
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    balance,
  };
}
