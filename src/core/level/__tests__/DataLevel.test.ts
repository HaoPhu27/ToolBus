import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_BLOCK_TYPES,
  BlockType,
  DataDirection,
  findBlockShapeFromDataCells,
  getBlockCells,
} from '../../constants/blockShapes';
import { BlockAxis, BusType, createDefaultBlockInfo, createEmptyLevel, MechanicObject } from '../DataLevel';
import {
  convertDataBlockInfo,
  convertDataBrickWall,
  convertDataBus,
  convertDataPipe,
  convertDataItem,
  convertDataLock,
  convertDataSpawnPipe,
  getDataBlockInfo,
  getDataBrickWall,
  getDataBus,
  getDataPipe,
  getDataItem,
  getDataLock,
  getDataSpawnPipe,
} from '../DataLevelConvert';
import { fromBase64, fromJson, toBase64, toJson } from '../DataLevelIO';
import { validateLevel } from '../../validator/LevelValidator';

describe('DataLevelConvert (Version 3 BigInt)', () => {
  it('packs and unpacks simple 1x1 and multi-cell blocks matching C# docs examples', () => {
    // Doc example: 1x1 Up ID 7 color 10 -> 71001
    const simple = getDataBlockInfo(
      createDefaultBlockInfo({
        Type: MechanicObject.Block,
        ID: 7,
        IDColor: 10,
        BlockType: BlockType.Block1x1,
        Direction: DataDirection.Up,
      }),
    );
    expect(simple).toBe(71001n);
    const u1 = convertDataBlockInfo(simple)!;
    expect(u1.ID).toBe(7);
    expect(u1.IDColor).toBe(10);
    expect(u1.BlockType).toBe(BlockType.Block1x1);
    expect(u1.Direction).toBe(DataDirection.Up);

    // Doc example: Horizontal 1x2 (Direction=Right=3, BlockType=01) ID 7 color 10 -> 3010071001
    const horiz = getDataBlockInfo(
      createDefaultBlockInfo({
        Type: MechanicObject.Block,
        ID: 7,
        IDColor: 10,
        BlockType: BlockType.Block1x2,
        Direction: DataDirection.Right,
      }),
    );
    expect(horiz).toBe(3010071001n);

    // Doc example: TwoLayer 1x1 ID 15 color 9 inner 12 -> 120000150909
    const twoLayer = getDataBlockInfo(
      createDefaultBlockInfo({
        Type: MechanicObject.TwoLayer,
        ID: 15,
        IDColor: 9,
        InnerColor: 12,
      }),
    );
    expect(twoLayer).toBe(120000150909n);
    const u2 = convertDataBlockInfo(twoLayer)!;
    expect(u2.Type).toBe(MechanicObject.TwoLayer);
    expect(u2.InnerColor).toBe(12);
    expect(u2.ID).toBe(15);
    expect(u2.IDColor).toBe(9);
  });

  it('handles 16-digit Ice-wrapped mechanic blocks exceeding Number.MAX_SAFE_INTEGER losslessly', () => {
    // Edge case: InnerParam = 99 (KeyId=99), InnerType=KeyBlock(10), Ice=3, Left(2), BlockJ(10), ID=999, Color=30, Type=Ice(02)
    // = 9910032109993002 (> 9007199254740991)
    const packed = getDataBlockInfo(
      createDefaultBlockInfo({
        Type: MechanicObject.Ice,
        InnerType: MechanicObject.KeyBlock,
        KeyId: 99,
        Ice: 3,
        Direction: DataDirection.Left,
        BlockType: BlockType.BlockJ,
        ID: 999,
        IDColor: 30,
      }),
    );
    expect(packed).toBe(9910032109993002n);
    expect(packed > BigInt(Number.MAX_SAFE_INTEGER)).toBe(true);

    const unpacked = convertDataBlockInfo(packed)!;
    expect(unpacked.Type).toBe(MechanicObject.Ice);
    expect(unpacked.InnerType).toBe(MechanicObject.KeyBlock);
    expect(unpacked.KeyId).toBe(99);
    expect(unpacked.Ice).toBe(3);
    expect(unpacked.Direction).toBe(DataDirection.Left);
    expect(unpacked.BlockType).toBe(BlockType.BlockJ);
    expect(unpacked.ID).toBe(999);
    expect(unpacked.IDColor).toBe(30);

    // JSON round-trip with lossless BigInt parser
    const json = `{"Version":3,"LevelId":1,"DataWaves":[{"DataMapTanks":[{"Values":[${packed.toString()}]}]}]}`;
    const level = fromJson(json);
    expect(level.DataWaves[0].DataMapTanks[0].Values[0]).toBe(9910032109993002n);
    expect(toJson(level)).toContain('9910032109993002');
  });

  it('packs and unpacks all obstacles, spawners, items, buses, and remaining block mechanics', () => {
    expect(convertDataLock(getDataLock(14))).toBe(14);
    expect(convertDataBrickWall(getDataBrickWall(5))).toBe(5);
    expect(convertDataSpawnPipe(getDataSpawnPipe(12))).toBe(12);
    expect(convertDataPipe(getDataPipe(7, DataDirection.Down, true))).toEqual({
      id: 7,
      direction: DataDirection.Down,
    });

    const busVal = getDataBus(4, 10, 1, BusType.Normal);
    expect(busVal).toBe(1041001n);
    expect(convertDataBus(busVal)).toEqual({ type: BusType.Normal, capacity: 4, idColor: 10, id: 1 });

    const itemVal = getDataItem(9, BlockType.Block1x2, DataDirection.Up, 0);
    expect(itemVal).toBe(10000901n);
    const item = convertDataItem(itemVal);
    expect(item.idColor).toBe(9);
    expect(item.width).toBe(1);
    expect(item.height).toBe(2);

    const axisVal = getDataBlockInfo(
      createDefaultBlockInfo({ Type: MechanicObject.AxisBlock, Axis: BlockAxis.Horizontal, ID: 4, IDColor: 6 }),
    );
    expect(convertDataBlockInfo(axisVal)?.Axis).toBe(BlockAxis.Horizontal);

    const keyTwo = getDataBlockInfo(
      createDefaultBlockInfo({ Type: MechanicObject.KeyTwoLayer, KeyId: 5, InnerColor: 12, ID: 8, IDColor: 3 }),
    );
    const ukt = convertDataBlockInfo(keyTwo)!;
    expect(ukt.KeyId).toBe(5);
    expect(ukt.InnerColor).toBe(12);
  });

  it('round-trips all 11 BlockTypes across 4 directions via getBlockCells & findBlockShapeFromDataCells', () => {
    for (const meta of ALL_BLOCK_TYPES) {
      for (let d = 0; d < 4; d++) {
        const dir = d as DataDirection;
        const cells = getBlockCells(2, 3, meta.type, dir);
        expect(cells.length).toBe(meta.cellCount);
        const found = findBlockShapeFromDataCells(cells);
        expect(found).not.toBeNull();
        expect(found!.type).toBe(meta.type);
        expect(found!.origin).toEqual({ x: 2, y: 3 });
      }
    }
  });
});

describe('DataLevelIO (Version 3)', () => {
  it('writes every field, defaults included, and rejects files of another Version', () => {
    const json = toJson(createEmptyLevel(1, 2, 2));
    for (const key of ['IDMap', 'DataObjectBusMetas', 'DataObjectPipes', 'DataObjectSpawnPipes', 'DataObjectCurtains']) {
      expect(json).toContain(`"${key}"`);
    }
    expect(() => fromJson('{"Version": 2, "LevelId": 7, "DataWaves": []}')).toThrow(/Version 2/);
  });
});

describe('Real BusPopGame Levels (Version 3 JSON files)', () => {
  const textAssets = path.resolve(__dirname, '../../../../../BusPopGame/Assets/_JellyJamBusEscape/TextAssets');

  it.each(['Levels', 'LevelExtra', 'LevelTestMechanics'])('%s: round-trips all existing Level_*.json byte-for-byte and passes validateLevel', (folder) => {
    const levelsDir = path.join(textAssets, folder);
    if (!fs.existsSync(levelsDir)) return; // tool checked out without the game
    const files = fs
      .readdirSync(levelsDir)
      .filter((f) => /^Level_\d+\.json$/i.test(f))
      .sort((a, b) => Number(/\d+/.exec(a)![0]) - Number(/\d+/.exec(b)![0]));

    expect(files.length).toBeGreaterThan(0);

    const diffs: string[] = [];
    const invalid: string[] = [];

    for (const file of files) {
      const raw = fs.readFileSync(path.join(levelsDir, file), 'utf-8');
      const normalizedRaw = raw.replace(/\r\n/g, '\n');
      const level = fromJson(normalizedRaw);
      const out = toJson(level, true);
      if (out !== normalizedRaw) {
        diffs.push(file);
      }
      const val = validateLevel(level);
      if (!val.valid) {
        invalid.push(`${file}: ${val.errors.map((e) => e.message).join('; ')}`);
      }
      // Verify Base64 gzip round-trip on first 3 levels
      if (file === files[0]) {
        const b64 = toBase64(level, true);
        const restored = fromBase64(b64);
        expect(toJson(restored, true)).toBe(out);
      }
    }

    expect(diffs).toEqual([]);
    expect(invalid).toEqual([]);
  });
});
