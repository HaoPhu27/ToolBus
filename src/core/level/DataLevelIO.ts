/**
 * Exact 1-to-1 port of DataLevelIO.cs (Version 3) with lossless BigInt JSON parsing
 * and byte-for-byte identical JSON serialization (4-space indent, LF, InlineWidth=180,
 * Spaced flat objects/arrays, every field written including 0/false/empty lists, no trailing newline).
 */
import pako from 'pako';
import { DataDirection } from '../constants/blockShapes';
import {
  CURRENT_LEVEL_VERSION,
  DataConnection,
  DataLevel,
  DataObjectOneWay,
  DataObjectMegaCrate,
  DataObjectBusMeta,
  DataObjectCurtain,
  DataObjectElevator,
  DataObjectGate,
  DataObjectPipe,
  DataObjectSpawnPipe,
  DataWave,
  ObjectInElevator,
  ObjectQueue,
  Row,
} from './DataLevel';

const INLINE_WIDTH = 180;

// ── Lossless JSON parser (integers stay BigInt until normalized) ──

type JsonVal =
  | null
  | boolean
  | bigint
  | number
  | string
  | JsonVal[]
  | { [k: string]: JsonVal };

function parseJsonLossless(src: string): JsonVal {
  const clean = src.charCodeAt(0) === 0xfeff ? src.slice(1) : src;
  let i = 0;
  const len = clean.length;

  function skipWs(): void {
    while (i < len) {
      const c = clean.charCodeAt(i);
      if (c === 32 || c === 9 || c === 10 || c === 13) i++;
      else break;
    }
  }

  function parseValue(): JsonVal {
    skipWs();
    if (i >= len) throw new SyntaxError('Unexpected end of JSON');
    const c = clean[i];
    if (c === '{') return parseObject();
    if (c === '[') return parseArray();
    if (c === '"') return parseString();
    if (c === 't') {
      if (clean.slice(i, i + 4) === 'true') {
        i += 4;
        return true;
      }
      throw new SyntaxError(`Invalid token at ${i}`);
    }
    if (c === 'f') {
      if (clean.slice(i, i + 5) === 'false') {
        i += 5;
        return false;
      }
      throw new SyntaxError(`Invalid token at ${i}`);
    }
    if (c === 'n') {
      if (clean.slice(i, i + 4) === 'null') {
        i += 4;
        return null;
      }
      throw new SyntaxError(`Invalid token at ${i}`);
    }
    return parseNumber();
  }

  function parseObject(): { [k: string]: JsonVal } {
    i++; // '{'
    const obj: { [k: string]: JsonVal } = {};
    skipWs();
    if (clean[i] === '}') {
      i++;
      return obj;
    }
    while (i < len) {
      skipWs();
      const key = parseString();
      skipWs();
      if (clean[i] !== ':') throw new SyntaxError(`Expected ':' at ${i}`);
      i++;
      obj[key] = parseValue();
      skipWs();
      if (clean[i] === ',') {
        i++;
        continue;
      }
      if (clean[i] === '}') {
        i++;
        return obj;
      }
      throw new SyntaxError(`Expected ',' or '}' at ${i}`);
    }
    throw new SyntaxError('Unterminated object');
  }

  function parseArray(): JsonVal[] {
    i++; // '['
    const arr: JsonVal[] = [];
    skipWs();
    if (clean[i] === ']') {
      i++;
      return arr;
    }
    while (i < len) {
      arr.push(parseValue());
      skipWs();
      if (clean[i] === ',') {
        i++;
        continue;
      }
      if (clean[i] === ']') {
        i++;
        return arr;
      }
      throw new SyntaxError(`Expected ',' or ']' at ${i}`);
    }
    throw new SyntaxError('Unterminated array');
  }

  function parseString(): string {
    const start = i;
    i++; // '"'
    while (i < len) {
      const ch = clean[i];
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === '"') {
        i++;
        return JSON.parse(clean.slice(start, i)) as string;
      }
      i++;
    }
    throw new SyntaxError('Unterminated string');
  }

  function parseNumber(): bigint | number {
    const start = i;
    let isFloat = false;
    if (clean[i] === '-') i++;
    while (i < len && clean.charCodeAt(i) >= 48 && clean.charCodeAt(i) <= 57) i++;
    if (clean[i] === '.') {
      isFloat = true;
      i++;
      while (i < len && clean.charCodeAt(i) >= 48 && clean.charCodeAt(i) <= 57) i++;
    }
    if (clean[i] === 'e' || clean[i] === 'E') {
      isFloat = true;
      i++;
      if (clean[i] === '+' || clean[i] === '-') i++;
      while (i < len && clean.charCodeAt(i) >= 48 && clean.charCodeAt(i) <= 57) i++;
    }
    const token = clean.slice(start, i);
    if (!token || token === '-') throw new SyntaxError(`Invalid number at ${start}`);
    return isFloat ? Number(token) : BigInt(token);
  }

  return parseValue();
}

function asInt(v: JsonVal | undefined, fallback = 0): number {
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
  return fallback;
}

function asBigInt(v: JsonVal | undefined, fallback = 0n): bigint {
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number' && Number.isFinite(v)) return BigInt(Math.trunc(v));
  return fallback;
}

function asBool(v: JsonVal | undefined, fallback = false): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

function asArray(v: JsonVal | undefined): JsonVal[] {
  return Array.isArray(v) ? v : [];
}

function asObj(v: JsonVal | undefined): Record<string, JsonVal> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, JsonVal>) : {};
}

function normalizeQueue(v: JsonVal | undefined): ObjectQueue[] {
  // The game plays the queue by Position, whatever the order in the file
  return asArray(v)
    .map((item) => {
      const io = asObj(item);
      return { Position: asInt(io.Position), Id: asBigInt(io.Id) };
    })
    .sort((a, b) => a.Position - b.Position);
}

function normalizeWave(raw: JsonVal): DataWave {
  const o = asObj(raw);
  return {
    DataBusQueue: asArray(o.DataBusQueue).map((v) => asBigInt(v)),
    DataObjectBusMetas: asArray(o.DataObjectBusMetas).map((m): DataObjectBusMeta => {
      const mo = asObj(m);
      return {
        BusID: asInt(mo.BusID),
        IDColorSecondary: asInt(mo.IDColorSecondary),
        ListIDColors: asArray(mo.ListIDColors).map((c) => asInt(c)),
        PreSeatedCount: asInt(mo.PreSeatedCount),
      };
    }),
    DataMapTanks: asArray(o.DataMapTanks).map((r): Row => {
      const ro = asObj(r);
      return { Values: asArray(ro.Values).map((v) => asBigInt(v)) };
    }),
    DataConnections: asArray(o.DataConnections).map((c): DataConnection => {
      const co = asObj(c);
      return { ListIDObjects: asArray(co.ListIDObjects).map((id) => asInt(id)) };
    }),
    DataObjectPipes: asArray(o.DataObjectPipes).map((p): DataObjectPipe => {
      const po = asObj(p);
      return {
        ID: asInt(po.ID),
        X: asInt(po.X),
        Y: asInt(po.Y),
        Direction: asInt(po.Direction) as DataDirection,
        Capacity: asInt(po.Capacity),
        ListObjects: normalizeQueue(po.ListObjects),
        Type: asInt(po.Type),
      };
    }),
    DataObjectSpawnPipes: asArray(o.DataObjectSpawnPipes).map((p): DataObjectSpawnPipe => {
      const po = asObj(p);
      return {
        ID: asInt(po.ID),
        X: asInt(po.X),
        Y: asInt(po.Y),
        Capacity: asInt(po.Capacity),
        ListObjects: normalizeQueue(po.ListObjects),
      };
    }),
    DataObjectOneWays: asArray(o.DataObjectOneWays).map((a): DataObjectOneWay => {
      const ao = asObj(a);
      const coord = asObj(ao.Position);
      return {
        Position: { X: asInt(coord.X), Y: asInt(coord.Y) },
        Direction: asInt(ao.Direction) as DataDirection,
      };
    }),
    DataObjectGates: asArray(o.DataObjectGates).map((g): DataObjectGate => {
      const go = asObj(g);
      const coord = asObj(go.Position);
      return {
        Position: { X: asInt(coord.X), Y: asInt(coord.Y) },
        IDColor: asInt(go.IDColor),
      };
    }),
    DataObjectElevators: asArray(o.DataObjectElevators).map((e): DataObjectElevator => {
      const eo = asObj(e);
      const pos = asObj(eo.Position);
      const arena = asObj(eo.Arena);
      return {
        ID: asInt(eo.ID),
        Position: { X: asInt(pos.X), Y: asInt(pos.Y) },
        Arena: { X: asInt(arena.X), Y: asInt(arena.Y) },
        HidePreview: asBool(eo.HidePreview),
        ListObjects: asArray(eo.ListObjects).map((item): ObjectInElevator => {
          const io = asObj(item);
          return {
            X: asInt(io.X),
            Y: asInt(io.Y),
            Order: asInt(io.Order),
            Id: asBigInt(io.Id),
          };
        }),
      };
    }),
    DataObjectMegaCrates: asArray(o.DataObjectMegaCrates).map((b): DataObjectMegaCrate => {
      const bo = asObj(b);
      const pos = asObj(bo.Position);
      const arena = asObj(bo.Arena);
      return {
        ID: asInt(bo.ID),
        Position: { X: asInt(pos.X), Y: asInt(pos.Y) },
        Arena: { X: asInt(arena.X), Y: asInt(arena.Y) },
        Count: asInt(bo.Count),
      };
    }),
    DataObjectCurtains: asArray(o.DataObjectCurtains).map((c): DataObjectCurtain => {
      const co = asObj(c);
      const pos = asObj(co.Position);
      const arena = asObj(co.Arena);
      return {
        ID: asInt(co.ID),
        Position: { X: asInt(pos.X), Y: asInt(pos.Y) },
        Arena: { X: asInt(arena.X), Y: asInt(arena.Y) },
        RequireScore: asInt(co.RequireScore),
      };
    }),
  };
}

export function fromJson(json: string): DataLevel {
  const parsed = parseJsonLossless(json);
  const o = asObj(parsed);
  const version = asInt(o.Version, 0);
  // Same as DataLevelIO.FromJson: names, directions and pipe objects changed, so an old file must not be half-read
  if (version > 0 && version !== CURRENT_LEVEL_VERSION) {
    throw new Error(
      `Level ${asInt(o.LevelId)} là Version ${version}, tool chỉ đọc Version ${CURRENT_LEVEL_VERSION}: cần xuất lại level`,
    );
  }
  return {
    Version: version <= 0 ? CURRENT_LEVEL_VERSION : version,
    LevelId: asInt(o.LevelId),
    IDMap: asInt(o.IDMap),
    DataWaves: asArray(o.DataWaves).map(normalizeWave),
  };
}

// ── Byte-identical Newtonsoft WriteSettings + WriteCompact Serializer ──

type SerialNode =
  | { kind: 'prim'; raw: string }
  | { kind: 'array'; items: SerialNode[] }
  | { kind: 'object'; props: Array<{ key: string; val: SerialNode }> };

function primInt(n: number): SerialNode {
  return { kind: 'prim', raw: String(Math.trunc(n)) };
}

function primBig(n: bigint): SerialNode {
  return { kind: 'prim', raw: n.toString() };
}

function primBool(b: boolean): SerialNode {
  return { kind: 'prim', raw: b ? 'true' : 'false' };
}

function obj(props: Record<string, SerialNode>): SerialNode {
  return { kind: 'object', props: Object.entries(props).map(([key, val]) => ({ key, val })) };
}

function list<T>(items: readonly T[], build: (item: T) => SerialNode): SerialNode {
  return { kind: 'array', items: items.map(build) };
}

function buildCoordsNode(c: { X: number; Y: number }): SerialNode {
  return obj({ X: primInt(c.X), Y: primInt(c.Y) });
}

function buildQueueNode(items: readonly ObjectQueue[]): SerialNode {
  return list(items, (o) => obj({ Position: primInt(o.Position), Id: primBig(o.Id) }));
}

/** Property order = declaration order in DataLevel.cs. */
function buildWaveNode(w: DataWave): SerialNode {
  return obj({
    DataBusQueue: list(w.DataBusQueue, primBig),
    DataObjectBusMetas: list(w.DataObjectBusMetas, (m) =>
      obj({
        BusID: primInt(m.BusID),
        IDColorSecondary: primInt(m.IDColorSecondary),
        ListIDColors: list(m.ListIDColors, primInt),
        PreSeatedCount: primInt(m.PreSeatedCount),
      }),
    ),
    DataMapTanks: list(w.DataMapTanks, (r) => obj({ Values: list(r.Values, primBig) })),
    DataConnections: list(w.DataConnections, (c) => obj({ ListIDObjects: list(c.ListIDObjects, primInt) })),
    DataObjectPipes: list(w.DataObjectPipes, (p) =>
      obj({
        ID: primInt(p.ID),
        X: primInt(p.X),
        Y: primInt(p.Y),
        Direction: primInt(p.Direction),
        Capacity: primInt(p.Capacity),
        ListObjects: buildQueueNode(p.ListObjects),
        Type: primInt(p.Type),
      }),
    ),
    DataObjectSpawnPipes: list(w.DataObjectSpawnPipes, (p) =>
      obj({
        ID: primInt(p.ID),
        X: primInt(p.X),
        Y: primInt(p.Y),
        Capacity: primInt(p.Capacity),
        ListObjects: buildQueueNode(p.ListObjects),
      }),
    ),
    DataObjectOneWays: list(w.DataObjectOneWays, (a) =>
      obj({ Position: buildCoordsNode(a.Position), Direction: primInt(a.Direction) }),
    ),
    DataObjectGates: list(w.DataObjectGates, (g) =>
      obj({ Position: buildCoordsNode(g.Position), IDColor: primInt(g.IDColor) }),
    ),
    DataObjectElevators: list(w.DataObjectElevators, (e) =>
      obj({
        ID: primInt(e.ID),
        Position: buildCoordsNode(e.Position),
        Arena: buildCoordsNode(e.Arena),
        HidePreview: primBool(e.HidePreview),
        ListObjects: list(e.ListObjects, (o) =>
          obj({ X: primInt(o.X), Y: primInt(o.Y), Order: primInt(o.Order), Id: primBig(o.Id) }),
        ),
      }),
    ),
    DataObjectMegaCrates: list(w.DataObjectMegaCrates, (b) =>
      obj({
        ID: primInt(b.ID),
        Position: buildCoordsNode(b.Position),
        Arena: buildCoordsNode(b.Arena),
        Count: primInt(b.Count),
      }),
    ),
    DataObjectCurtains: list(w.DataObjectCurtains, (c) =>
      obj({
        ID: primInt(c.ID),
        Position: buildCoordsNode(c.Position),
        Arena: buildCoordsNode(c.Arena),
        RequireScore: primInt(c.RequireScore),
      }),
    ),
  });
}

function buildLevelNode(data: DataLevel): SerialNode {
  return obj({
    Version: primInt(data.Version),
    LevelId: primInt(data.LevelId),
    IDMap: primInt(data.IDMap),
    DataWaves: list(data.DataWaves, buildWaveNode),
  });
}

function serializeFlat(node: SerialNode): string {
  if (node.kind === 'prim') return node.raw;
  if (node.kind === 'array') {
    return `[${node.items.map(serializeFlat).join(',')}]`;
  }
  return `{${node.props.map((p) => `${JSON.stringify(p.key)}:${serializeFlat(p.val)}`).join(',')}}`;
}

function spaced(flat: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < flat.length; i++) {
    const c = flat[i];
    out += c;
    if (c === '"' && (i === 0 || flat[i - 1] !== '\\')) {
      inString = !inString;
    } else if (!inString && (c === ':' || c === ',')) {
      out += ' ';
    }
  }
  return out;
}

function writeCompact(node: SerialNode, depth: number): string {
  const flat = serializeFlat(node);
  const isPrimitiveArray =
    node.kind === 'array' && node.items.every((item) => item.kind === 'prim');
  if (
    node.kind === 'prim' ||
    isPrimitiveArray ||
    (node.kind === 'object' && flat.length <= INLINE_WIDTH)
  ) {
    return spaced(flat);
  }
  const pad = ' '.repeat((depth + 1) * 4);
  const close = ' '.repeat(depth * 4);
  if (node.kind === 'object') {
    const lines = node.props.map(
      (p) => `${pad}${JSON.stringify(p.key)}: ${writeCompact(p.val, depth + 1)}`,
    );
    return `{\n${lines.join(',\n')}\n${close}}`;
  }
  const lines = node.items.map((item) => `${pad}${writeCompact(item, depth + 1)}`);
  return `[\n${lines.join(',\n')}\n${close}]`;
}

export function toJson(data: DataLevel, indented = true): string {
  const root = buildLevelNode(data);
  if (!indented) return serializeFlat(root);
  return writeCompact(root, 0);
}

// ── Bytes & GZip Base64 ──

function isGzip(bytes: Uint8Array): boolean {
  return bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

export function fromBytes(bytes: Uint8Array): DataLevel {
  const raw = isGzip(bytes) ? pako.ungzip(bytes) : bytes;
  const text = new TextDecoder('utf-8').decode(raw);
  return fromJson(text);
}

export function toBase64(data: DataLevel, gzip = true): string {
  const utf8 = new TextEncoder().encode(toJson(data, false));
  const payload = gzip ? pako.gzip(utf8) : utf8;
  let binary = '';
  for (let i = 0; i < payload.length; i++) binary += String.fromCharCode(payload[i]);
  return btoa(binary);
}

export function fromBase64(b64: string): DataLevel {
  const binary = atob(b64.trim());
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return fromBytes(bytes);
}
