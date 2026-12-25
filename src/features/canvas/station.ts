/** The strip under the board, as in the game: sand with the waiting slots, then the road with the docks. */
import { getBusColorHex, getColorHex, getShadowColorHex } from '@/core/color/ColorManager';
import { DataObjectBusMeta } from '@/core/level/DataLevel';
import { convertDataBus } from '@/core/level/DataLevelConvert';
import { SimBus, SimState } from '@/core/solver/Simulator';
import { drawPassenger, roundRect } from './mechanicArt';

type Ctx = CanvasRenderingContext2D;

export interface StationBus {
  colorId: number;
  /** Color of the lower half, 0 = same. */
  secondaryId: number;
  capacity: number;
  /** Color wanted by each seat; empty = the bus color. */
  seatColors: readonly number[];
  seatTaken: readonly boolean[];
}

export interface Station {
  docks: ReadonlyArray<StationBus | null>;
  waiting: readonly number[];
  slots: number;
  openSlots: number;
  /** Passengers left without a slot: this is what loses the level. */
  overflow?: readonly number[];
  selectedDock?: number;
  /** Buses driving in or out: distance from their dock, per dock. */
  busOffsets?: readonly number[];
}

const ROAD_TOP = 88;
/** Height of the whole strip; `.station-band` in index.css continues it past the canvas with the same colors. */
export const STATION_H = 190;

const BUS_H = 90;
export const busWidth = (capacity: number) => 46 + capacity * 27;
export const BUS_HEIGHT = BUS_H;

export function busFromData(value: bigint, meta: DataObjectBusMeta | undefined): StationBus {
  const bus = convertDataBus(value);
  return {
    colorId: bus.idColor,
    secondaryId: meta?.IDColorSecondary ?? 0,
    capacity: bus.capacity,
    seatColors: meta?.ListIDColors ?? [],
    seatTaken: Array.from({ length: bus.capacity }, (_, i) => i < (meta?.PreSeatedCount ?? 0)),
  };
}

export function busFromSim(bus: SimBus): StationBus {
  return {
    colorId: bus.colorId,
    secondaryId: bus.secondaryColorId,
    capacity: bus.capacity,
    seatColors: bus.seatColorIds,
    seatTaken: [...bus.seatTaken],
  };
}

export function stationFromSim(state: SimState): Station {
  return {
    docks: state.docks.map((bus) => bus && busFromSim(bus)),
    waiting: state.waitingQueue.slice(0, state.openQueueSlots),
    overflow: state.waitingQueue.slice(state.openQueueSlots),
    slots: state.rules.queueCapacity,
    openSlots: state.openQueueSlots,
  };
}

/** Sand, curb and road. `openColumns` = columns whose bottom cell is floor, where the sand runs on into the board. */
export function drawStationGround(ctx: Ctx, width: number, top: number, boardX: number, cell: number, openColumns: number[]): void {
  ctx.fillStyle = '#FDCEA8';
  ctx.fillRect(0, top, width, ROAD_TOP);
  ctx.fillStyle = 'rgba(133, 82, 63, 0.18)';
  ctx.fillRect(0, top, width, 12);
  ctx.fillStyle = '#5F9A2C';
  ctx.fillRect(0, top, width, 6);
  ctx.fillStyle = '#FDCEA8';
  for (const x of openColumns) ctx.fillRect(boardX + x * cell, top - 0.5, cell, 13);

  ctx.fillStyle = '#A5744F';
  ctx.fillRect(0, top + ROAD_TOP - 7, width, 7);
  ctx.fillStyle = '#FFF0DC';
  ctx.fillRect(0, top + ROAD_TOP - 5, width, 4);
  ctx.fillStyle = '#566385';
  ctx.fillRect(0, top + ROAD_TOP, width, STATION_H - ROAD_TOP);
  // Lane dashes repeat every 80 around the middle, in step with .station-band
  ctx.fillStyle = '#BCC2CF';
  for (let x = (width / 2 + 40) % 80 - 80; x < width; x += 80) {
    roundRect(ctx, x - 21, top + ROAD_TOP + 90, 42, 5, 2.5);
    ctx.fill();
  }
}

export function dockRects(width: number, top: number, count: number): Array<{ x: number; y: number; w: number; h: number }> {
  const w = Math.min(230, (width - 12) / count);
  return Array.from({ length: count }, (_, i) => ({
    x: width / 2 + (i - count / 2) * w + 4,
    y: top + ROAD_TOP - 26,
    w: w - 8,
    h: 106,
  }));
}

const slotPitch = (width: number, slots: number) => Math.min(54, (width - 16) / slots);

/** Where a passenger stands in waiting slot `i`. */
export function slotPoint(width: number, top: number, slots: number, i: number): { x: number; y: number } {
  return { x: width / 2 + (i - slots / 2 + 0.5) * slotPitch(width, slots), y: top + 52 };
}

export function overflowPoint(width: number, top: number, i: number): { x: number; y: number } {
  return { x: width / 2 + ((i % 8) - 3.5) * 27, y: top + 20 };
}

/** Size and place of a bus inside its dock. */
function busPlace(r: { x: number; y: number; w: number; h: number }, capacity: number) {
  const w = busWidth(capacity);
  const scale = Math.min(1.04, (r.w - 12) / w);
  return { x: r.x + (r.w - w * scale) / 2, y: r.y + r.h - 6 - BUS_H * scale, scale };
}

const seatStep = (capacity: number) => (busWidth(capacity) - 43) / capacity;

export function seatPoint(width: number, top: number, docks: number, dock: number, capacity: number, seat: number): { x: number; y: number } {
  const place = busPlace(dockRects(width, top, docks)[dock], capacity);
  const step = seatStep(capacity);
  return { x: place.x + (11.5 + seat * step + step / 2 + 1) * place.scale, y: place.y + 39 * place.scale };
}

export function drawStation(ctx: Ctx, station: Station, width: number, top: number): void {
  const pitch = slotPitch(width, station.slots);
  const size = pitch - 8;
  for (let i = 0; i < station.slots; i++) {
    const x = width / 2 + (i - station.slots / 2) * pitch + 4;
    const y = top + 22;
    const locked = i >= station.openSlots;
    roundRect(ctx, x, y + 4, size, 34, 8);
    ctx.fillStyle = locked ? '#8F7A6A' : '#DDA57C';
    ctx.fill();
    roundRect(ctx, x, y, size, 34, 8);
    ctx.fillStyle = locked ? '#BCA48F' : '#FFF0D8';
    ctx.fill();
    if (locked) drawSlotLock(ctx, x + size / 2, y + 18);
    else if (station.waiting[i]) drawPassenger(ctx, x + size / 2, y + 30, station.waiting[i], 1.15);
  }

  station.overflow?.forEach((colorId, i) => {
    const p = overflowPoint(width, top, i);
    drawPassenger(ctx, p.x, p.y, colorId, 1.05);
  });

  dockRects(width, top, station.docks.length).forEach((r, i) => {
    const selected = station.selectedDock === i;
    ctx.save();
    ctx.setLineDash(selected ? [] : [9, 6]);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = selected ? 3.5 : 2;
    roundRect(ctx, r.x + 1, r.y + 34, r.w - 2, r.h - 34, 9);
    ctx.stroke();
    ctx.restore();
    const bus = station.docks[i];
    if (!bus) return;
    const place = busPlace(r, bus.capacity);
    ctx.save();
    // A bus on the move keeps to the lower lane, past the ones standing at the docks
    const drive = station.busOffsets?.[i] ?? 0;
    ctx.translate(place.x + drive, place.y + Math.min(13, Math.abs(drive) / 5));
    ctx.scale(place.scale, place.scale);
    drawBus(ctx, bus);
    ctx.restore();
  });
}

function drawSlotLock(ctx: Ctx, cx: number, cy: number): void {
  ctx.strokeStyle = '#6B5748';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy - 4, 5, Math.PI, 0);
  ctx.stroke();
  roundRect(ctx, cx - 8, cy - 4, 16, 12, 3);
  ctx.fillStyle = '#6B5748';
  ctx.fill();
}

/** Open-top bus heading right, one seat per passenger; busWidth × BUS_HEIGHT with its top-left at 0, 0. */
export function drawBus(ctx: Ctx, bus: StationBus): void {
  const w = busWidth(bus.capacity);
  const ink = '#2B3050';
  const hex = getBusColorHex(bus.colorId);
  const lower = bus.secondaryId > 0 ? getBusColorHex(bus.secondaryId) : hex;
  const lowerShadow = getShadowColorHex(bus.secondaryId > 0 ? bus.secondaryId : bus.colorId);
  const cabin = w - 25; // where the open deck ends and the bonnet starts

  ctx.fillStyle = 'rgba(20, 24, 48, 0.28)';
  ctx.beginPath();
  ctx.ellipse(w / 2, 84, w / 2 - 3, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Body
  ctx.beginPath();
  ctx.moveTo(12, 6);
  ctx.lineTo(cabin - 12, 6);
  ctx.quadraticCurveTo(cabin, 7, cabin + 5, 25);
  ctx.quadraticCurveTo(w - 5, 28, w - 4, 48);
  ctx.lineTo(w - 4, 69);
  ctx.quadraticCurveTo(w - 5, 78, w - 14, 78);
  ctx.lineTo(13, 78);
  ctx.quadraticCurveTo(4, 78, 4, 68);
  ctx.lineTo(4, 15);
  ctx.quadraticCurveTo(4, 6, 12, 6);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = hex;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = lower;
  ctx.fillRect(0, 45, w, 40);
  ctx.fillStyle = lowerShadow;
  ctx.fillRect(0, 70, w, 12);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(0, 46, w, 3);
  ctx.restore();

  // Open deck inside its yellow rim
  roundRect(ctx, 7, 8, cabin - 8, 36, [8, 14, 8, 8]);
  ctx.fillStyle = getShadowColorHex(bus.colorId);
  ctx.fill();
  const step = seatStep(bus.capacity);
  for (let i = 0; i < bus.capacity; i++) {
    const x = 11.5 + i * step;
    const wanted = bus.seatColors[i] ?? 0;
    roundRect(ctx, x + 2, 15, step - 4, 25, 3);
    ctx.fillStyle = '#DCEBFF';
    ctx.fill();
    roundRect(ctx, x, 11, 5, 29, 2.5);
    ctx.fillStyle = '#F7FBFF';
    ctx.fill();
    ctx.strokeStyle = '#A9B6D6';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (bus.seatTaken[i]) {
      drawPassenger(ctx, x + step / 2 + 1, 39, wanted || bus.colorId, 0.92);
    } else if (wanted > 0) {
      roundRect(ctx, x + 8, 27, step - 13, 10, 3);
      ctx.fillStyle = getColorHex(wanted);
      ctx.fill();
    }
  }
  roundRect(ctx, 6, 7, cabin - 6, 38, [9, 15, 9, 9]);
  ctx.strokeStyle = '#9C7A1E';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#F1D255';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Windows: two at the back, the driver's in front, and the windscreen; the seat count sits between them
  const windowFill = '#4A74DB';
  const pane = (x: number, pw: number) => {
    roundRect(ctx, x, 52, pw, 12, 3);
    ctx.fillStyle = windowFill;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  };
  pane(12, 14);
  pane(cabin - 18, 17);
  ctx.beginPath();
  ctx.ellipse(cabin + 7.5, 39, 4, 10, 0.12, 0, Math.PI * 2);
  ctx.fillStyle = windowFill;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  roundRect(ctx, w - 9, 46, 5, 13, 2.5);
  ctx.fillStyle = '#FFE36B';
  ctx.fill();
  ctx.stroke();

  for (const cx of [25, w - 30]) {
    ctx.beginPath();
    ctx.ellipse(cx, 77, 12, 9.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#3A3F5C';
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, 78, 6, 4.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#C9C3A8';
    ctx.fill();
  }

  const mid = (26 + cabin - 18) / 2;
  ctx.font = '900 19px Nunito, "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#2A2140';
  ctx.lineWidth = 4.5;
  ctx.strokeText(String(bus.capacity), mid, 60);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(String(bus.capacity), mid, 60);
}
