/**
 * Turns one simulated move into a sequence of short scenes, one thing at a time: the block slides along its path, the
 * pair pops, its passengers run to a bus or a slot, chained pairs follow, full buses leave and the next ones drive in.
 */
import { DataWave } from '@/core/level/DataLevel';
import { applyMove, Rider, SimEvent, SimState, simStateToDataWave } from '@/core/solver/Simulator';
import { SimMove } from '@/core/solver/types';
import { BlockPose, BOARD_PAD, boardCanvasSize, CELL_SIZE, dataToScreen } from '@/features/canvas/boardRenderer';
import { busFromSim, overflowPoint, seatPoint, slotPoint, Station, stationFromSim } from '@/features/canvas/station';

export interface Flyer {
  colorId: number;
  /** Where its feet are, in board units. */
  x: number;
  y: number;
  scale: number;
}

export interface Burst {
  colorId: number;
  /** Center of a popped cell, in board units. */
  x: number;
  y: number;
  /** 0 = just popped, 1 = gone. */
  t: number;
}

export interface Scene {
  wave: DataWave;
  station: Station;
  poses?: Map<number, BlockPose>;
  flyers?: Flyer[];
  bursts?: Burst[];
}

export interface Segment {
  /** What is going on, for the caption. */
  label: string;
  /** Milliseconds at normal speed. */
  duration: number;
  sceneAt: (t: number) => Scene;
}

export interface MoveAnimation {
  segments: Segment[];
  after: SimState;
  /** Station once everything has been shown; must equal the one of `after`. */
  endStation: Station;
}

const SLIDE_PER_CELL = 170;
const POP = 420;
const FLY = 480;
const FLY_GAP = 80;
const DRIVE = 620;

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const easeOutBack = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

interface Point {
  x: number;
  y: number;
}

interface Flight {
  colorId: number;
  from: Point;
  to: Point;
  /** Updates the station once the passenger has arrived. */
  land: (s: Station) => Station;
}

function flySegment(label: string, wave: DataWave, start: Station, flights: Flight[]): { segment: Segment; end: Station } {
  const stations = [start];
  for (const f of flights) stations.push(f.land(stations[stations.length - 1]));
  const duration = FLY + FLY_GAP * (flights.length - 1);
  return {
    end: stations[stations.length - 1],
    segment: {
      label,
      duration,
      sceneAt: (t) => {
        const now = t * duration;
        const landed = flights.filter((_, i) => now >= i * FLY_GAP + FLY).length;
        const flyers = flights.slice(landed).map((f, k): Flyer => {
          const p = easeInOut(clamp01((now - (landed + k) * FLY_GAP) / FLY));
          return {
            colorId: f.colorId,
            x: f.from.x + (f.to.x - f.from.x) * p,
            y: f.from.y + (f.to.y - f.from.y) * p - Math.sin(p * Math.PI) * 34,
            scale: 1.1,
          };
        });
        return { wave, station: stations[landed], flyers };
      },
    },
  };
}

const withSeat = (s: Station, dock: number, seat: number): Station => ({
  ...s,
  docks: s.docks.map((bus, i) =>
    bus && i === dock ? { ...bus, seatTaken: bus.seatTaken.map((taken, k) => taken || k === seat) } : bus,
  ),
});

const withWaiting = (s: Station, colorId: number): Station => ({ ...s, waiting: [...s.waiting, colorId] });

export function animateMove(before: SimState, move: SimMove): MoveAnimation {
  const trace: SimEvent[] = [];
  const after = applyMove(before, move, trace);
  const segments: Segment[] = [];

  const startWave = before.waves[before.waveIndex];
  const { rows } = startWave;
  const { width } = boardCanvasSize(startWave.columns, rows);
  const top = BOARD_PAD + rows * CELL_SIZE;
  const footAt = (r: { x: number; y: number }): Point => {
    const { px, py } = dataToScreen(r.x, r.y, rows);
    return { x: px + CELL_SIZE / 2, y: py + CELL_SIZE - 14 };
  };

  let wave = simStateToDataWave(before);
  let blockIds = new Set(startWave.blocks.map((b) => b.id));
  let station = stationFromSim(before);
  const riders: Rider[] = trace.flatMap((e) => (e.kind === 'pop' || e.kind === 'drain' ? e.riders : []));
  /** Riders standing in the overflow row. */
  let stranded: number[] = [];
  const syncOverflow = (s: Station): Station => ({ ...s, overflow: stranded.map((r) => riders[r].colorId) });
  const strandedPoint = (rider: number) => overflowPoint(width, top, Math.max(0, stranded.indexOf(rider)));

  /** Shows a new board and returns the blocks that were not there before. */
  const showBoard = (state: SimState): number[] => {
    wave = simStateToDataWave(state);
    const ids = state.waves[state.waveIndex].blocks.map((b) => b.id);
    const fresh = ids.filter((id) => !blockIds.has(id));
    blockIds = new Set(ids);
    station = { ...station, openSlots: state.openQueueSlots };
    return fresh;
  };
  const growing = (ids: number[], t: number) =>
    new Map(ids.map((id): [number, BlockPose] => [id, { dx: 0, dy: 0, scale: Math.max(0.01, easeOutBack(t)), alpha: clamp01(t * 3) }]));
  const fly = (label: string, flights: Flight[]) => {
    if (flights.length === 0) return;
    const { segment, end } = flySegment(label, wave, station, flights);
    segments.push(segment);
    station = end;
  };

  /**
   * Seats are given out once the whole chain has popped, but every pair's passengers are shown running off right after
   * it pops. Their places are looked up in the trace, up to the first bus leaving.
   */
  const sendOff = (at: number, first: number, count: number) => {
    const flights: Flight[] = [];
    let waiting = station.waiting.length;
    for (let i = at; i < trace.length; i++) {
      const e = trace[i];
      if (e.kind === 'depart') break;
      if ((e.kind !== 'seat' && e.kind !== 'wait' && e.kind !== 'overflow') || e.rider < first || e.rider >= first + count) continue;
      const { colorId } = riders[e.rider];
      const from = footAt(riders[e.rider]);
      if (e.kind === 'seat') {
        const to = seatPoint(width, top, station.docks.length, e.dock, station.docks[e.dock]?.capacity ?? 1, e.seat);
        flights.push({ colorId, from, to, land: (s) => withSeat(s, e.dock, e.seat) });
      } else if (e.kind === 'wait') {
        flights.push({ colorId, from, to: slotPoint(width, top, station.slots, waiting++), land: (s) => withWaiting(s, colorId) });
      } else {
        stranded.push(e.rider);
        flights.push({ colorId, from, to: strandedPoint(e.rider), land: (s) => ({ ...s, overflow: [...(s.overflow ?? []), colorId] }) });
      }
    }
    fly(stranded.length > 0 ? 'Hàng chờ hết chỗ, khách bị tràn!' : 'Khách chạy ra xe và hàng chờ', flights);
  };

  let sent = 0;
  let pops = 0;
  /** A bus has left since the last passengers came out, so seat and wait events are about stranded ones. */
  let busLeft = false;
  trace.forEach((e, index) => {
    switch (e.kind) {
      case 'moved': {
        const block = startWave.blocks.find((b) => b.id === move.moveBlockId);
        const path = move.path ?? [];
        if (block && path.length > 1) {
          const ids = startWave.blocks
            .filter((b) => b.id === block.id || (block.connGroup >= 0 && b.connGroup === block.connGroup))
            .map((b) => b.id);
          const [from, still] = [wave, station];
          segments.push({
            label: ids.length > 1 ? `Kéo khối #${block.id} (khối dính cùng đi theo)` : `Kéo khối #${block.id}`,
            duration: Math.max(380, Math.min(1700, (path.length - 1) * SLIDE_PER_CELL)),
            sceneAt: (t) => {
              const at = easeInOut(t) * (path.length - 1);
              const i = Math.min(path.length - 2, Math.floor(at));
              const pose = {
                dx: path[i].x + (path[i + 1].x - path[i].x) * (at - i) - path[0].x,
                dy: path[i].y + (path[i + 1].y - path[i].y) * (at - i) - path[0].y,
                scale: 1 + 0.07 * Math.min(1, Math.min(t, 1 - t) * 8),
                alpha: 1,
              };
              return { wave: from, station: still, poses: new Map(ids.map((id) => [id, pose])) };
            },
          });
        }
        showBoard(e.state);
        break;
      }
      case 'spawn': {
        const fresh = showBoard(e.state);
        const [shown, still] = [wave, station];
        segments.push({ label: 'Khối mới ra bàn', duration: 360, sceneAt: (t) => ({ wave: shown, station: still, poses: growing(fresh, t) }) });
        break;
      }
      case 'pop': {
        pops++;
        const [old, still] = [wave, station];
        const fresh = showBoard(e.state);
        const [shown, next] = [wave, station];
        const feet = e.riders.map(footAt);
        segments.push({
          label: `${pops === 1 ? 'Nổ cặp' : 'Nổ dây chuyền'} #${e.ids[0]} + #${e.ids[1]}`,
          duration: POP,
          sceneAt: (t) => {
            if (t < 0.4) {
              const pose = { dx: 0, dy: 0, scale: 1 + 0.16 * Math.sin((t / 0.4) * Math.PI * 0.5), alpha: 1 };
              return { wave: old, station: still, poses: new Map(e.ids.map((id) => [id, pose])) };
            }
            const u = (t - 0.4) / 0.6;
            const scale = 1.1 * Math.max(0.01, easeOutBack(u));
            return {
              wave: shown,
              station: next,
              poses: growing(fresh, u),
              bursts: feet.map((p) => ({ colorId: e.colorId, x: p.x, y: p.y + 14 - CELL_SIZE / 2, t: u })),
              flyers: e.riders.map((r, i) => ({ colorId: r.colorId, ...feet[i], scale })),
            };
          },
        });
        sendOff(index, sent, e.riders.length);
        sent += e.riders.length;
        break;
      }
      case 'drain':
        busLeft = false;
        sendOff(index, sent, e.riders.length);
        sent += e.riders.length;
        break;
      case 'depart': {
        busLeft = true;
        const [shown, full] = [wave, station];
        segments.push({
          label: 'Xe đủ khách rời bến',
          duration: DRIVE,
          sceneAt: (t) => ({ wave: shown, station: { ...full, busOffsets: full.docks.map((_, i) => (i === e.dock ? t * t * (width + 160) : 0)) } }),
        });
        station = { ...station, docks: station.docks.map((bus, i) => (i === e.dock ? null : bus)) };
        break;
      }
      case 'arrive': {
        station = { ...station, docks: station.docks.map((bus, i) => (i === e.dock ? busFromSim(e.bus) : bus)) };
        const [shown, coming] = [wave, station];
        segments.push({
          label: 'Xe tiếp theo vào bến',
          duration: DRIVE,
          sceneAt: (t) => ({
            wave: shown,
            station: { ...coming, busOffsets: coming.docks.map((_, i) => (i === e.dock ? -((1 - t) ** 2) * (width + 160) : 0)) },
          }),
        });
        // Everyone getting on leaves their place first, then the rest close ranks
        const from = e.pulled.map((p) => (p.slot >= 0 ? slotPoint(width, top, station.slots, p.slot) : strandedPoint(p.rider)));
        const slots = new Set(e.pulled.map((p) => p.slot));
        const gone = new Set(e.pulled.map((p) => p.rider));
        stranded = stranded.filter((r) => !gone.has(r));
        station = syncOverflow({ ...station, waiting: station.waiting.filter((_, i) => !slots.has(i)) });
        fly('Khách đang chờ lên xe', e.pulled.map((p, i) => ({
          colorId: p.colorId,
          from: from[i],
          to: seatPoint(width, top, station.docks.length, e.dock, e.bus.capacity, p.seat),
          land: (s) => withSeat(s, e.dock, p.seat),
        })));
        break;
      }
      case 'seat':
      case 'wait': {
        if (!busLeft) break;
        const { colorId } = riders[e.rider];
        const from = strandedPoint(e.rider);
        stranded = stranded.filter((r) => r !== e.rider);
        station = syncOverflow(station);
        fly('Khách bị tràn đã có chỗ', [
          e.kind === 'seat'
            ? {
                colorId,
                from,
                to: seatPoint(width, top, station.docks.length, e.dock, station.docks[e.dock]?.capacity ?? 1, e.seat),
                land: (s) => withSeat(s, e.dock, e.seat),
              }
            : { colorId, from, to: slotPoint(width, top, station.slots, station.waiting.length), land: (s) => withWaiting(s, colorId) },
        ]);
        break;
      }
      case 'overflow':
        break;
      case 'wave': {
        const fresh = showBoard(e.state);
        const [shown, still] = [wave, station];
        segments.push({
          label: `Sang wave ${e.state.waveIndex + 1}`,
          duration: 700,
          sceneAt: (t) => ({ wave: shown, station: still, poses: growing(fresh, t) }),
        });
        break;
      }
    }
  });
  return { segments, after, endStation: station };
}
