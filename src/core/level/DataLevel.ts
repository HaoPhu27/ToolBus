import { BlockType, DataDirection } from '../constants/blockShapes';

export enum MechanicObject {
  Wall = -1,
  Empty = 0,
  Block = 1,
  Ice = 2,
  StaticRock = 3,
  Lock = 4,
  BrickWall = 5,
  SpawnPipe = 6,
  GlassPipe = 7,
  MegaCrate = 8,
  TwoLayer = 9,
  KeyBlock = 10,
  KeyTwoLayer = 11,
  AxisBlock = 12,
  Hidden = 13,
  QueueKey = 14,
  Bomb = 15,
  ColorLock = 16,
  Crate = 17,
  Pipe = 18,
  Stone = 19,
  ChainLock = 20,
  Curtain = 21,
}

export enum BusType {
  Normal = 1,
}

/** Must agree with the grid cell: Normal = `Pipe` (hidden colors), Glass = `GlassPipe`. */
export enum PipeType {
  Normal = 0,
  Glass = 1,
}

export enum BlockAxis {
  None = 0,
  Vertical = 1,
  Horizontal = 2,
}

export interface DataBlockInfo {
  Type: MechanicObject;
  ID: number;
  IDColor: number;
  BlockType: BlockType;
  Direction: DataDirection;
  HasUnknownShape: boolean;
  Ice: number;
  InnerColor: number;
  KeyId: number;
  Hidden: number;
  Bomb: number;
  LockColor: number;
  CrateColor: number;
  Axis: BlockAxis;
  QueueKey: boolean;
  ChainKeyId: number;
  ChainKeyCount: number;
  InnerType: MechanicObject;
}

export interface Row {
  Values: bigint[];
}

export interface Coordinates {
  X: number;
  Y: number;
}

export interface ObjectInElevator {
  X: number;
  Y: number;
  /** 0 = first floor to rise; must be contiguous. */
  Order: number;
  Id: bigint;
}

export interface DataObjectBusMeta {
  BusID: number;
  IDColorSecondary: number;
  ListIDColors: number[];
  PreSeatedCount: number;
}

export interface DataObjectElevator {
  ID: number;
  Position: Coordinates;
  Arena: Coordinates;
  HidePreview: boolean;
  ListObjects: ObjectInElevator[];
}

export interface DataObjectMegaCrate {
  ID: number;
  Position: Coordinates;
  Arena: Coordinates;
  Count: number;
}

export interface DataObjectCurtain {
  ID: number;
  Position: Coordinates;
  Arena: Coordinates;
  RequireScore: number;
}

export interface DataConnection {
  ListIDObjects: number[];
}

export interface DataObjectGate {
  Position: Coordinates;
  IDColor: number;
}

/** One item of a pipe queue: `Position` = 0, 1, 2…; `Id` = packed Block with ID part 0. */
export interface ObjectQueue {
  Position: number;
  Id: bigint;
}

/** Passenger pipe; its grid cell is `SpawnPipe` with the same ID. */
export interface DataObjectSpawnPipe {
  ID: number;
  X: number;
  Y: number;
  Capacity: number;
  ListObjects: ObjectQueue[];
}

/** Block pipe; its grid cell is `Pipe` / `GlassPipe` with the same ID and Direction. */
export interface DataObjectPipe {
  ID: number;
  X: number;
  Y: number;
  Direction: DataDirection;
  Capacity: number;
  ListObjects: ObjectQueue[];
  Type: PipeType;
}

export interface DataObjectOneWay {
  Position: Coordinates;
  Direction: DataDirection;
}

export interface DataWave {
  DataBusQueue: bigint[];
  DataObjectBusMetas: DataObjectBusMeta[];
  DataMapTanks: Row[];
  DataConnections: DataConnection[];
  DataObjectPipes: DataObjectPipe[];
  DataObjectSpawnPipes: DataObjectSpawnPipe[];
  DataObjectOneWays: DataObjectOneWay[];
  DataObjectGates: DataObjectGate[];
  DataObjectElevators: DataObjectElevator[];
  DataObjectMegaCrates: DataObjectMegaCrate[];
  DataObjectCurtains: DataObjectCurtain[];
}

export interface DataLevel {
  Version: number;
  LevelId: number;
  IDMap: number;
  DataWaves: DataWave[];
}

export const CURRENT_LEVEL_VERSION = 3;

export function createEmptyWave(columns: number, rows: number, fill: bigint = 0n): DataWave {
  const DataMapTanks: Row[] = [];
  for (let r = 0; r < rows; r++) {
    DataMapTanks.push({ Values: new Array<bigint>(columns).fill(fill) });
  }
  return {
    DataBusQueue: [],
    DataObjectBusMetas: [],
    DataMapTanks,
    DataConnections: [],
    DataObjectPipes: [],
    DataObjectSpawnPipes: [],
    DataObjectOneWays: [],
    DataObjectGates: [],
    DataObjectElevators: [],
    DataObjectMegaCrates: [],
    DataObjectCurtains: [],
  };
}

export function createEmptyLevel(levelId: number, columns = 6, rows = 6, fill: bigint = 0n): DataLevel {
  return {
    Version: CURRENT_LEVEL_VERSION,
    LevelId: levelId,
    IDMap: 0,
    DataWaves: [createEmptyWave(columns, rows, fill)],
  };
}

export function getWaveDimensions(wave: DataWave | undefined): { columns: number; rows: number } {
  if (!wave || !wave.DataMapTanks || wave.DataMapTanks.length === 0) {
    return { columns: 0, rows: 0 };
  }
  return {
    rows: wave.DataMapTanks.length,
    columns: wave.DataMapTanks[0]?.Values?.length ?? 0,
  };
}

export function getLevelDimensions(level: DataLevel): { columns: number; rows: number } {
  return getWaveDimensions(level.DataWaves[0]);
}

export function isBusMetaDefault(m: DataObjectBusMeta): boolean {
  return (
    (m.IDColorSecondary ?? 0) === 0 &&
    (!m.ListIDColors || m.ListIDColors.length === 0) &&
    (m.PreSeatedCount ?? 0) <= 0
  );
}

export function createDefaultBlockInfo(partial: Partial<DataBlockInfo> = {}): DataBlockInfo {
  return {
    Type: MechanicObject.Block,
    ID: 1,
    IDColor: 3,
    BlockType: BlockType.Block1x1,
    Direction: DataDirection.Up,
    HasUnknownShape: false,
    Ice: 0,
    InnerColor: 0,
    KeyId: 0,
    Hidden: 0,
    Bomb: 0,
    LockColor: 0,
    CrateColor: 0,
    Axis: BlockAxis.None,
    QueueKey: false,
    ChainKeyId: 0,
    ChainKeyCount: 0,
    InnerType: MechanicObject.Empty,
    ...partial,
  };
}

/** Replaces the queue of a pipe, keeping Position and Capacity consistent. */
export function setPipeQueue(pipe: DataObjectPipe | DataObjectSpawnPipe, items: readonly bigint[]): void {
  pipe.ListObjects = items.map((Id, Position) => ({ Position, Id }));
  pipe.Capacity = items.length;
}

export function cloneWave(w: DataWave): DataWave {
  return {
    DataBusQueue: [...w.DataBusQueue],
    DataObjectBusMetas: w.DataObjectBusMetas.map((m) => ({
      ...m,
      ListIDColors: [...m.ListIDColors],
    })),
    DataMapTanks: w.DataMapTanks.map((r) => ({ Values: [...r.Values] })),
    DataConnections: w.DataConnections.map((c) => ({ ListIDObjects: [...c.ListIDObjects] })),
    DataObjectPipes: w.DataObjectPipes.map((p) => ({ ...p, ListObjects: p.ListObjects.map((o) => ({ ...o })) })),
    DataObjectSpawnPipes: w.DataObjectSpawnPipes.map((p) => ({ ...p, ListObjects: p.ListObjects.map((o) => ({ ...o })) })),
    DataObjectOneWays: w.DataObjectOneWays.map((a) => ({
      Position: { ...a.Position },
      Direction: a.Direction,
    })),
    DataObjectGates: w.DataObjectGates.map((g) => ({
      Position: { ...g.Position },
      IDColor: g.IDColor,
    })),
    DataObjectElevators: w.DataObjectElevators.map((e) => ({
      ID: e.ID,
      Position: { ...e.Position },
      Arena: { ...e.Arena },
      HidePreview: e.HidePreview,
      ListObjects: e.ListObjects.map((o) => ({ ...o })),
    })),
    DataObjectMegaCrates: w.DataObjectMegaCrates.map((b) => ({
      ID: b.ID,
      Position: { ...b.Position },
      Arena: { ...b.Arena },
      Count: b.Count,
    })),
    DataObjectCurtains: w.DataObjectCurtains.map((c) => ({
      ID: c.ID,
      Position: { ...c.Position },
      Arena: { ...c.Arena },
      RequireScore: c.RequireScore,
    })),
  };
}

export function cloneLevel(level: DataLevel): DataLevel {
  return {
    Version: level.Version,
    LevelId: level.LevelId,
    IDMap: level.IDMap,
    DataWaves: level.DataWaves.map(cloneWave),
  };
}
