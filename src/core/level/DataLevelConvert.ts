/**
 * Exact 1-to-1 BigInt port of DataLevelConvert.cs (Version 3).
 *
 * Uses BigInt for all packed cell/bus/item values so 16-digit Ice-wrapped mechanic blocks
 * (including edge-case InnerParam 90..99 exceeding Number.MAX_SAFE_INTEGER) never lose precision.
 */
import {
  BlockType,
  DataDirection,
  getShapeSize,
  isValidBlockType,
  isValidDirection,
} from '../constants/blockShapes';
import {
  BlockAxis,
  BusType,
  createDefaultBlockInfo,
  DataBlockInfo,
  MechanicObject,
} from './DataLevel';

export const WALL = -1n;
export const EMPTY = 0n;
export const STATIC_ROCK = 3n;

export function getMechanicObject(value: bigint): MechanicObject {
  if (value < 0n) return MechanicObject.Wall;
  return Number(value % 100n) as MechanicObject;
}

export function isBlockType(m: MechanicObject): boolean {
  switch (m) {
    case MechanicObject.Block:
    case MechanicObject.Ice:
    case MechanicObject.TwoLayer:
    case MechanicObject.KeyBlock:
    case MechanicObject.KeyTwoLayer:
    case MechanicObject.AxisBlock:
    case MechanicObject.Hidden:
    case MechanicObject.QueueKey:
    case MechanicObject.Bomb:
    case MechanicObject.ColorLock:
    case MechanicObject.Crate:
    case MechanicObject.Stone:
    case MechanicObject.ChainLock:
      return true;
    default:
      return false;
  }
}

export function getCoreType(info: DataBlockInfo): MechanicObject {
  return info.Type === MechanicObject.Ice || info.Type === MechanicObject.ChainLock
    ? info.InnerType
    : info.Type;
}

export function isBlock(value: bigint): boolean {
  return isBlockType(getMechanicObject(value));
}

export function isSimpleBlock(m: MechanicObject): boolean {
  return m === MechanicObject.Block || m === MechanicObject.QueueKey || m === MechanicObject.Stone;
}

export function isParamBlock(m: MechanicObject): boolean {
  return (
    m === MechanicObject.TwoLayer ||
    m === MechanicObject.KeyBlock ||
    m === MechanicObject.AxisBlock ||
    m === MechanicObject.Hidden ||
    m === MechanicObject.Bomb ||
    m === MechanicObject.ColorLock ||
    m === MechanicObject.Crate
  );
}

function pack2(...fields: number[]): bigint {
  let value = 0n;
  for (const field of fields) {
    value = value * 100n + BigInt(Math.trunc(field) % 100);
  }
  return value;
}

function takeDigits(state: { value: bigint }, digits: number): number {
  const unit = 10n ** BigInt(digits);
  const field = Number(state.value % unit);
  state.value = state.value / unit;
  return field;
}

function paramOf(type: MechanicObject, info: DataBlockInfo): number {
  switch (type) {
    case MechanicObject.TwoLayer:
      return info.InnerColor;
    case MechanicObject.KeyBlock:
      return info.KeyId;
    case MechanicObject.AxisBlock:
      return info.Axis;
    case MechanicObject.Hidden:
      return info.Hidden;
    case MechanicObject.Bomb:
      return info.Bomb;
    case MechanicObject.ColorLock:
      return info.LockColor;
    case MechanicObject.Crate:
      return info.CrateColor;
    default:
      return 0;
  }
}

function applyParam(type: MechanicObject, param: number, info: DataBlockInfo): void {
  switch (type) {
    case MechanicObject.TwoLayer:
      info.InnerColor = param;
      break;
    case MechanicObject.KeyBlock:
      info.KeyId = param;
      break;
    case MechanicObject.AxisBlock:
      info.Axis = param as BlockAxis;
      break;
    case MechanicObject.Hidden:
      info.Hidden = param;
      break;
    case MechanicObject.Bomb:
      info.Bomb = param;
      break;
    case MechanicObject.ColorLock:
      info.LockColor = param;
      break;
    case MechanicObject.Crate:
      info.CrateColor = param;
      break;
    case MechanicObject.QueueKey:
      info.QueueKey = true;
      break;
  }
}

function packInner(info: DataBlockInfo): bigint {
  const isPlain = info.InnerType === MechanicObject.Empty || info.InnerType === MechanicObject.Block;
  return isPlain ? 0n : pack2(paramOf(info.InnerType, info), info.InnerType);
}

function getDataMechanicParams(info: DataBlockInfo): bigint {
  switch (info.Type) {
    case MechanicObject.KeyTwoLayer:
      return pack2(info.KeyId, info.InnerColor);
    case MechanicObject.Ice:
      return packInner(info) * 100n + pack2(info.Ice);
    case MechanicObject.ChainLock:
      return packInner(info) * 10000n + pack2(info.ChainKeyCount, info.ChainKeyId);
    default:
      return pack2(paramOf(info.Type, info));
  }
}

/** Packs a block into its Version 3 decimal-packed BigInt. */
export function getDataBlockInfo(info: DataBlockInfo): bigint {
  if (!isBlockType(info.Type)) {
    throw new Error(`[DataLevelConvert] ${info.Type} is not a block MechanicObject`);
  }
  let value = getDataMechanicParams(info);
  value = value * 10n + BigInt(info.Direction);
  value = value * 100n + BigInt(info.BlockType);
  value = value * 1000n + BigInt(info.ID % 1000);
  value = value * 100n + BigInt(info.IDColor % 100);
  return value * 100n + BigInt(info.Type);
}

/** Unpacks a block cell value into DataBlockInfo, or returns null if not a block. */
export function convertDataBlockInfo(value: bigint): DataBlockInfo | null {
  const m = getMechanicObject(value);
  if (!isBlockType(m)) return null;

  const info = createDefaultBlockInfo({ Type: m, ID: 0, IDColor: 0 });
  const state = { value: value / 100n };

  info.IDColor = takeDigits(state, 2);
  info.ID = takeDigits(state, 3);
  const rawType = takeDigits(state, 2);
  const rawDir = takeDigits(state, 1);

  info.HasUnknownShape = !isValidBlockType(rawType) || !isValidDirection(rawDir);
  if (!info.HasUnknownShape) {
    info.BlockType = rawType as BlockType;
    info.Direction = rawDir as DataDirection;
  }

  switch (info.Type) {
    case MechanicObject.KeyTwoLayer:
      info.InnerColor = takeDigits(state, 2);
      info.KeyId = takeDigits(state, 2);
      break;
    case MechanicObject.Ice:
      info.Ice = takeDigits(state, 2);
      info.InnerType = takeDigits(state, 2) as MechanicObject;
      if (info.InnerType === MechanicObject.Empty) info.InnerType = MechanicObject.Block;
      applyParam(info.InnerType, takeDigits(state, 2), info);
      break;
    case MechanicObject.ChainLock:
      info.ChainKeyId = takeDigits(state, 2);
      info.ChainKeyCount = takeDigits(state, 2);
      info.InnerType = takeDigits(state, 2) as MechanicObject;
      if (info.InnerType === MechanicObject.Empty) info.InnerType = MechanicObject.Block;
      applyParam(info.InnerType, takeDigits(state, 2), info);
      break;
    default:
      applyParam(info.Type, takeDigits(state, 2), info);
      break;
  }
  return info;
}

export function getBlockID(value: bigint): number {
  const info = convertDataBlockInfo(value);
  return info ? info.ID : -1;
}

export function getObjectID(value: bigint): number {
  const m = getMechanicObject(value);
  if (m === MechanicObject.SpawnPipe) return convertDataSpawnPipe(value);
  if (m === MechanicObject.GlassPipe || m === MechanicObject.Pipe) {
    return convertDataPipe(value).id;
  }
  return getBlockID(value);
}

// ── Obstacles & Spawners ──

export function getDataLock(keyId: number): bigint {
  return BigInt(keyId % 100) * 100n + BigInt(MechanicObject.Lock);
}

export function convertDataLock(value: bigint): number {
  return Number((value / 100n) % 100n);
}

export function getDataBrickWall(hp: number): bigint {
  return BigInt(hp % 100) * 100n + BigInt(MechanicObject.BrickWall);
}

export function convertDataBrickWall(value: bigint): number {
  return Number((value / 100n) % 100n);
}

export function getDataSpawnPipe(id: number): bigint {
  return BigInt(id % 1000) * 100n + BigInt(MechanicObject.SpawnPipe);
}

export function convertDataSpawnPipe(value: bigint): number {
  return Number((value / 100n) % 1000n);
}

export function getDataPipe(id: number, direction: DataDirection, hidePreview = false): bigint {
  let v = BigInt(id % 1000);
  v = v * 100n + BigInt(direction);
  v = v * 100n + BigInt(hidePreview ? MechanicObject.Pipe : MechanicObject.GlassPipe);
  return v;
}

export function convertDataPipe(value: bigint): { id: number; direction: DataDirection } {
  const other = value / 100n;
  const direction = Number(other % 100n) as DataDirection;
  const id = Number((other / 100n) % 1000n);
  return { id, direction };
}

// ── Queue Items (Pipe / SpawnPipe / Elevator) ──

export function getDataItem(
  idColor: number,
  type: BlockType = BlockType.Block1x1,
  direction: DataDirection = DataDirection.Up,
  id = 0,
): bigint {
  if (idColor <= 0) return EMPTY;
  return getDataBlockInfo(
    createDefaultBlockInfo({
      Type: MechanicObject.Block,
      ID: id,
      IDColor: idColor,
      BlockType: type,
      Direction: direction,
    }),
  );
}

export function convertDataItem(value: bigint): {
  idColor: number;
  width: number;
  height: number;
  id: number;
  blockType: BlockType;
  direction: DataDirection;
  valid: boolean;
} {
  if (value <= 0n) {
    return {
      idColor: 0,
      width: 0,
      height: 0,
      id: 0,
      blockType: BlockType.Block1x1,
      direction: DataDirection.Up,
      valid: false,
    };
  }
  const info = convertDataBlockInfo(value);
  if (!info || info.HasUnknownShape) {
    return {
      idColor: 0,
      width: 0,
      height: 0,
      id: 0,
      blockType: BlockType.Block1x1,
      direction: DataDirection.Up,
      valid: false,
    };
  }
  const { width, height } = getShapeSize(info.BlockType, info.Direction);
  return {
    idColor: info.IDColor,
    width,
    height,
    id: info.ID,
    blockType: info.BlockType,
    direction: info.Direction,
    valid: true,
  };
}

// ── Bus Queue ──

export function getDataBus(
  capacity: number,
  idColor: number,
  id: number,
  type: BusType = BusType.Normal,
): bigint {
  let v = BigInt(id % 1000);
  v = v * 100n + BigInt(capacity % 100);
  v = v * 100n + BigInt(idColor % 100);
  v = v * 100n + BigInt(type);
  return v;
}

export function convertDataBus(value: bigint): {
  type: BusType;
  capacity: number;
  idColor: number;
  id: number;
} {
  const type = Number(value % 100n) as BusType;
  let other = value / 100n;
  const idColor = Number(other % 100n);
  other = other / 100n;
  const capacity = Number(other % 100n);
  const id = Number((other / 100n) % 1000n);
  return { type, capacity, idColor, id };
}
