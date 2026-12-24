import { MechanicObject } from '../level/DataLevel';

export const GAME_COMPAT = {
  CURRENT_VERSION: 3,
  MAX_ID: 999,
  MAX_KEY_ID: 99,
  MAX_BAR_LENGTH: 4,
  MEGA_CRATE_SIZE: 2,
  DEFAULT_QUEUE_CAPACITY: 5,
  DEFAULT_DOCK_COUNT: 2,
  BUS_CAPACITIES: [2, 3, 4, 5, 6] as readonly number[],
  MIN_GRID_SIZE: 2,
  MAX_GRID_SIZE: 16,
} as const;

export type MechanicCategory = 'cell' | 'block' | 'obstacle' | 'spawner' | 'overlay';

/** The displayed name is always the enum name, `MechanicObject[type]`, so tool, game code and docs use one name. */
export interface MechanicMeta {
  type: MechanicObject;
  key: string;
  category: MechanicCategory;
  description: string;
  needsColor: boolean;
  hasParam?: string;
}

export const MECHANIC_METAS: readonly MechanicMeta[] = [
  { type: MechanicObject.Empty, key: 'empty', category: 'cell', description: 'Ô bàn trống', needsColor: false },
  { type: MechanicObject.Wall, key: 'wall', category: 'cell', description: 'Ô ngoài bàn (vách cỏ)', needsColor: false },
  { type: MechanicObject.Block, key: 'block', category: 'block', description: 'Khối màu thường', needsColor: true },
  { type: MechanicObject.Ice, key: 'ice', category: 'block', description: 'Băng bọc khối (giảm 1 lớp mỗi lần nổ cặp)', needsColor: true, hasParam: 'Ice Layers' },
  { type: MechanicObject.TwoLayer, key: 'twoLayer', category: 'block', description: 'Khối 2 lớp (nổ lớp ngoài lộ lớp trong)', needsColor: true, hasParam: 'Inner Color' },
  { type: MechanicObject.KeyBlock, key: 'keyBlock', category: 'block', description: 'Khối mang chìa mở ô Lock cùng KeyId', needsColor: true, hasParam: 'KeyId' },
  { type: MechanicObject.KeyTwoLayer, key: 'keyTwoLayer', category: 'block', description: 'Khối 2 lớp mang chìa', needsColor: true, hasParam: 'KeyId + Inner' },
  { type: MechanicObject.AxisBlock, key: 'axisBlock', category: 'block', description: 'Chỉ trượt theo 1 trục (Dọc / Ngang)', needsColor: true, hasParam: 'Axis' },
  { type: MechanicObject.Hidden, key: 'hidden', category: 'block', description: 'Ẩn màu đến khi đủ số lượt nổ', needsColor: true, hasParam: 'Turns' },
  { type: MechanicObject.QueueKey, key: 'queueKey', category: 'block', description: 'Mở khoá ô hàng chờ bị khoá', needsColor: true },
  { type: MechanicObject.Bomb, key: 'bomb', category: 'block', description: 'Bom đếm ngược (về 0 = Thua)', needsColor: true, hasParam: 'Turns' },
  { type: MechanicObject.ColorLock, key: 'colorLock', category: 'block', description: 'Khoá đến khi nổ cặp đúng màu khoá', needsColor: true, hasParam: 'Lock Color' },
  { type: MechanicObject.Crate, key: 'crate', category: 'block', description: 'Thùng phủ (vỡ khi nổ màu thùng hoặc kề bên)', needsColor: true, hasParam: 'Crate Color' },
  { type: MechanicObject.Stone, key: 'stone', category: 'block', description: 'Khối đá kéo được, không ghép được, không ra khách (màu = 0)', needsColor: false },
  { type: MechanicObject.ChainLock, key: 'chainLock', category: 'block', description: 'Khối bị xích (mở bằng KeyCount chìa cùng KeyId)', needsColor: true, hasParam: 'KeyId + Count' },
  { type: MechanicObject.StaticRock, key: 'staticRock', category: 'obstacle', description: 'Đá chặn cố định không phá được', needsColor: false },
  { type: MechanicObject.Lock, key: 'lock', category: 'obstacle', description: 'Ổ khoá chặn ô (mở bằng KeyBlock cùng KeyId)', needsColor: false, hasParam: 'KeyId' },
  { type: MechanicObject.BrickWall, key: 'brickWall', category: 'obstacle', description: 'Tường gạch có HP (nổ kề bên -1 HP)', needsColor: false, hasParam: 'HP' },
  { type: MechanicObject.SpawnPipe, key: 'spawnPipe', category: 'spawner', description: 'Ống nhả khách theo hàng đợi', needsColor: false },
  { type: MechanicObject.GlassPipe, key: 'glassPipe', category: 'spawner', description: 'Ống kính nhả khối, lộ màu, theo hướng', needsColor: false },
  { type: MechanicObject.Pipe, key: 'pipe', category: 'spawner', description: 'Ống kín nhả khối, ẩn màu, theo hướng', needsColor: false },
  { type: MechanicObject.MegaCrate, key: 'megaCrate', category: 'overlay', description: 'Thùng lớn 2×2 có số lần đập (Count) (ô dưới = Empty)', needsColor: false },
  { type: MechanicObject.Curtain, key: 'curtain', category: 'overlay', description: 'Rèm phủ vùng (mở sau RequireScore cặp nổ)', needsColor: false, hasParam: 'RequireScore' },
];

export const MECHANIC_META_MAP = new Map<MechanicObject, MechanicMeta>(
  MECHANIC_METAS.map((m) => [m.type, m]),
);
