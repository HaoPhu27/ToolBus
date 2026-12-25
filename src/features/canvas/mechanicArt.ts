/**
 * Canvas drawings of every BusPop mechanic, matched to the prefabs and materials in BusPopGame.
 * All functions draw in board units where one cell is CELL_SIZE wide; (px, py) is the top-left of a cell.
 */
import { getColorHex, getShadowColorHex } from '@/core/color/ColorManager';
import { DataDirection, quarterTurns } from '@/core/constants/blockShapes';
import { BlockAxis } from '@/core/level/DataLevel';

export const CELL_SIZE = 60;
const S = CELL_SIZE;
const HALF = S / 2;
const FONT = 'Nunito, "Baloo 2", "Segoe UI", system-ui, sans-serif';

type Ctx = CanvasRenderingContext2D;

/** Colors of the game materials (Materials/Mechanics, Materials/Blocks). */
const ART = {
  ink: '#25293F',
  hidden: '#5B6479',
  hiddenShadow: '#323E5B',
  stone: '#999691',
  stoneShadow: '#736B5B',
  rock: '#737A9E',
  rockShadow: '#3E4776',
  brick: '#9A95AE',
  brickBase: '#6B647D',
  brickInk: '#241C31',
  wood: ['#CE8C44', '#DB9C50', '#A5652A', '#CB8740'],
  brace: '#DFA15C',
  woodInk: '#481C0A',
  bolt: '#53616B',
  pipe: '#4468B8',
  pipeDark: '#263F80',
  spawnPipe: '#5D7BE0',
  spawnPipeDark: '#193AA8',
  gateFoot: '#535B73',
} as const;

/** The four padlock / key looks; the game picks one by KeyId % 4. */
const LOCK_SKINS = [
  { metal: '#C6D6E8', dark: '#7F92AD', ink: '#1E2337' },
  { metal: '#CF7A4C', dark: '#8E4526', ink: '#2E0D08' },
  { metal: '#FFC337', dark: '#C98312', ink: '#3E1D02' },
  { metal: '#60F0DE', dark: '#17B4A0', ink: '#04666A' },
] as const;

const lockSkin = (keyId: number) => LOCK_SKINS[((keyId % 4) + 4) % 4];

/** Mixes a hex color toward black (amount < 0) or white (amount > 0). */
function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const to = amount < 0 ? 0 : 255;
  const mix = (c: number) => Math.round(c + (to - c) * Math.abs(amount));
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number | number[]): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Fills a shape with an ink outline around it. */
function inked(ctx: Ctx, fill: string | CanvasGradient, ink: string, width: number): void {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ink;
  ctx.lineWidth = width * 2;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** White number with a dark outline, the way the game shows every counter. */
export function drawCount(ctx: Ctx, text: string | number, cx: number, cy: number, size = 24, color = '#FFFFFF'): void {
  ctx.save();
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, size * 0.24);
  ctx.strokeStyle = '#2A2140';
  ctx.strokeText(String(text), cx, cy + 1);
  ctx.fillStyle = color;
  ctx.fillText(String(text), cx, cy + 1);
  ctx.restore();
}

/** Small label for data the game does not show but a designer needs (KeyId, object ID). */
export function drawTag(ctx: Ctx, text: string, cx: number, cy: number, size = 10): void {
  ctx.save();
  ctx.font = `800 ${size}px ${FONT}`;
  const w = ctx.measureText(text).width + 7;
  roundRect(ctx, cx - w / 2, cy - size / 2 - 2, w, size + 4, 4);
  ctx.fillStyle = 'rgba(20, 18, 34, 0.82)';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 0.5);
  ctx.restore();
}

/** True color of something the game hides from the player. */
export function drawColorDot(ctx: Ctx, colorId: number, cx: number, cy: number, r = 6): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = getColorHex(colorId);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** Upcoming colors of a pipe, first out on the left. */
function drawQueueDots(ctx: Ctx, colors: number[], cx: number, cy: number): void {
  const shown = colors.slice(0, 5);
  const more = colors.length > shown.length;
  const step = 9;
  const w = shown.length * step + (more ? 6 : 0);
  roundRect(ctx, cx - w / 2 - 2.5, cy - 6, w + 5, 12, 6);
  ctx.fillStyle = 'rgba(20, 18, 34, 0.82)';
  ctx.fill();
  shown.forEach((c, i) => {
    roundRect(ctx, cx - w / 2 + i * step + 1, cy - 3.5, 7, 7, 2);
    ctx.fillStyle = getColorHex(c);
    ctx.fill();
  });
  if (more) {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 9px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('+', cx + w / 2 - 2, cy + 0.5);
  }
}

// ───────────────────────── Board floor ─────────────────────────

/** Same green as `.board-stage` in index.css, so the board sits in one continuous lawn. */
const GRASS = '#A6D862';

export function drawGrass(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = GRASS;
  ctx.fill();
}

/** Little tufts so `Wall` cells read as grass, not as an empty floor. */
export function drawGrassTuft(ctx: Ctx, px: number, py: number, x: number, y: number): void {
  const spots = (x * 7 + y * 13) % 2 === 0 ? [[17, 22], [41, 42]] : [[40, 19], [19, 43]];
  ctx.strokeStyle = '#74B235';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [tx, ty] of spots) {
    for (const lean of [-4, 0, 4]) {
      ctx.moveTo(px + tx, py + ty);
      ctx.lineTo(px + tx + lean, py + ty - (lean ? 5 : 7));
    }
  }
  ctx.stroke();
}

/** Edge of the lawn around one floor cell; draw it for every floor cell before the floor itself. */
export function drawGrassLip(ctx: Ctx, px: number, py: number, radii: number[]): void {
  roundRect(ctx, px - 5, py - 5, S + 10, S + 10, radii.map((r) => (r ? r + 4 : 0)));
  ctx.fillStyle = '#84BD3F';
  ctx.fill();
}

/** `radii` = [top-left, top-right, bottom-right, bottom-left]; round where two sides touch grass. */
export function drawFloor(ctx: Ctx, px: number, py: number, dark: boolean, radii: number[]): void {
  roundRect(ctx, px, py, S + 0.5, S + 0.5, radii);
  ctx.fillStyle = dark ? '#F1CFA0' : '#F9DDB4';
  ctx.fill();
}

/** The lawn stands higher than the sand: its earth side and shadow show on floor cells right below grass. */
export function drawBank(ctx: Ctx, px: number, py: number, topLeft: number, topRight: number): void {
  roundRect(ctx, px, py, S + 0.5, 14, [topLeft, topRight, 0, 0]);
  ctx.fillStyle = 'rgba(133, 82, 63, 0.18)';
  ctx.fill();
  roundRect(ctx, px, py, S + 0.5, 8, [Math.min(topLeft, 8), Math.min(topRight, 8), 0, 0]);
  ctx.fillStyle = '#5F9A2C';
  ctx.fill();
}

// ───────────────────────── Block body ─────────────────────────

export interface BlockCellGeom {
  /** Top-left of the cell on screen. */
  x: number;
  y: number;
  hasTop: boolean;
  hasRight: boolean;
  hasBottom: boolean;
  hasLeft: boolean;
  /** Cell diagonally down-right, to tell a solid 2×2 from an inner corner. */
  hasBottomRight: boolean;
}

export function cellGeoms(cells: ReadonlyArray<{ x: number; y: number }>, toScreen: (x: number, y: number) => { px: number; py: number }): BlockCellGeom[] {
  const own = new Set(cells.map((c) => `${c.x},${c.y}`));
  return cells.map((c) => {
    const { px, py } = toScreen(c.x, c.y);
    return {
      x: px,
      y: py,
      hasTop: own.has(`${c.x},${c.y + 1}`),
      hasBottom: own.has(`${c.x},${c.y - 1}`),
      hasLeft: own.has(`${c.x - 1},${c.y}`),
      hasRight: own.has(`${c.x + 1},${c.y}`),
      hasBottomRight: own.has(`${c.x + 1},${c.y - 1}`),
    };
  });
}

/** One path covering the whole polyomino, `inset` from its outline; `raise` lifts the bottom edge, `dy` moves it all. */
function shapePath(ctx: Ctx, geoms: BlockCellGeom[], inset: number, r: number, raise = 0, dy = 0): void {
  const lap = 0.6; // hides hairlines between touching rectangles
  ctx.beginPath();
  for (const g of geoms) {
    const x = g.x + inset;
    const y = g.y + inset + dy;
    const size = S - inset * 2;
    const bottom = g.hasBottom ? 0 : raise;
    ctx.roundRect(x, y, size, size - bottom, [
      g.hasTop || g.hasLeft ? 0 : r,
      g.hasTop || g.hasRight ? 0 : r,
      g.hasBottom || g.hasRight ? 0 : r,
      g.hasBottom || g.hasLeft ? 0 : r,
    ]);
    // Bridges to the next cells keep inner corners square whatever the inset
    const bridge = inset * 2 + lap * 2;
    if (g.hasRight) ctx.rect(x + size - lap, y, bridge, size - (g.hasBottom && g.hasBottomRight ? 0 : raise));
    if (g.hasBottom) ctx.rect(x, y + size - lap, size, bridge);
    if (g.hasRight && g.hasBottom && g.hasBottomRight) ctx.rect(x + size - lap, y + size - lap, bridge, bridge);
  }
}

function fillShape(ctx: Ctx, geoms: BlockCellGeom[], color: string, inset: number, r: number, raise = 0, dy = 0): void {
  shapePath(ctx, geoms, inset, r, raise, dy);
  ctx.fillStyle = color;
  ctx.fill();
}

/** Glow around a block: selection, color highlight, hint. */
export function drawBlockHalo(ctx: Ctx, geoms: BlockCellGeom[], color: string): void {
  fillShape(ctx, geoms, color, -2.5, 14);
}

function drawJelly(ctx: Ctx, geoms: BlockCellGeom[], color: string, shadow: string, inset: number, r: number, side: number, dy: number): void {
  fillShape(ctx, geoms, shade(shadow, -0.42), inset - 1.8, r + 1.5, 0, dy);
  fillShape(ctx, geoms, shadow, inset, r, 0, dy);
  fillShape(ctx, geoms, color, inset, r, side, dy);
  ctx.fillStyle = 'rgba(255,255,255,0.32)';
  for (const g of geoms) {
    if (g.hasTop) continue;
    const x0 = g.x + (g.hasLeft ? 0 : inset + 5);
    const x1 = g.x + S - (g.hasRight ? 0 : inset + 5);
    roundRect(ctx, x0, g.y + inset + 2.5 + dy, x1 - x0, 3.5, g.hasLeft || g.hasRight ? 0 : 2);
    ctx.fill();
  }
}

export type BlockSkin =
  | { kind: 'color'; colorId: number; innerColorId: number }
  | { kind: 'hidden' }
  | { kind: 'stone' }
  | { kind: 'crate'; colorId: number };

export function drawBlockBody(ctx: Ctx, geoms: BlockCellGeom[], skin: BlockSkin, noFace: boolean): void {
  if (skin.kind === 'crate') {
    drawWoodBox(ctx, geoms);
    return;
  }
  if (skin.kind === 'stone') {
    drawJelly(ctx, geoms, ART.stone, ART.stoneShadow, 4, 10, 6, 0);
    for (const g of geoms) drawCracks(ctx, g.x + HALF, g.y + HALF - 3);
    return;
  }
  if (skin.kind === 'hidden') {
    drawJelly(ctx, geoms, ART.hidden, ART.hiddenShadow, 4, 12, 6, 0);
    if (!noFace) {
      for (const g of geoms) drawQuestion(ctx, g.x + HALF, g.y + HALF - 3);
    }
    return;
  }
  drawJelly(ctx, geoms, getColorHex(skin.colorId), getShadowColorHex(skin.colorId), 4, 12, 6, 0);
  const twoLayer = skin.innerColorId > 0;
  if (twoLayer) {
    drawJelly(ctx, geoms, getColorHex(skin.innerColorId), getShadowColorHex(skin.innerColorId), 12, 8, 5, -5);
  }
  if (!noFace) {
    for (const g of geoms) drawFace(ctx, g.x + HALF, g.y + HALF - (twoLayer ? 6 : 1), twoLayer ? 0.72 : 1);
  }
}

/** Sleeping face the game prints on every cell. */
export function drawFace(ctx: Ctx, cx: number, cy: number, scale = 1): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(240, 110, 120, 0.6)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * 15, 4, 4.2, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#3A2B4A';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * 10, -5.5, 4.6, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
  }
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 5.5, 2.1, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawQuestion(ctx: Ctx, cx: number, cy: number): void {
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = `900 34px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', cx, cy + 1);
}

function drawCracks(ctx: Ctx, cx: number, cy: number): void {
  ctx.strokeStyle = 'rgba(70, 62, 52, 0.6)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 17, cy - 11);
  ctx.lineTo(cx - 8, cy - 5);
  ctx.lineTo(cx - 10, cy + 4);
  ctx.moveTo(cx + 16, cy + 1);
  ctx.lineTo(cx + 7, cy + 6);
  ctx.lineTo(cx + 9, cy + 14);
  ctx.moveTo(cx + 7, cy + 6);
  ctx.lineTo(cx + 1, cy + 4);
  ctx.stroke();
}

// ───────────────────────── Crates ─────────────────────────

function fillPlanks(ctx: Ctx, x: number, y: number, w: number, h: number, plank: number): void {
  for (let i = 0; i * plank < h; i++) {
    const py = y + i * plank;
    const ph = Math.min(plank, y + h - py);
    ctx.fillStyle = ART.wood[i % 4];
    ctx.fillRect(x, py, w, ph);
    ctx.fillStyle = 'rgba(72, 28, 10, 0.45)';
    ctx.fillRect(x, py + ph - 1.8, w, 1.8);
  }
}

function drawBrace(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, width: number): void {
  ctx.lineCap = 'round';
  for (const [color, w] of [[ART.woodInk, width + 3], [ART.brace, width]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
}

function drawBolt(ctx: Ctx, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  inked(ctx, '#8896A2', ART.bolt, 1);
}

/** Wooden crate over one block of any shape. */
function drawWoodBox(ctx: Ctx, geoms: BlockCellGeom[]): void {
  fillShape(ctx, geoms, ART.woodInk, 1.5, 9);
  ctx.save();
  shapePath(ctx, geoms, 4, 7);
  ctx.clip();
  for (const g of geoms) fillPlanks(ctx, g.x, g.y, S + 0.6, S + 0.6, 15);
  ctx.restore();
  for (const g of geoms) {
    drawBrace(ctx, g.x + 13, g.y + 13, g.x + S - 13, g.y + S - 13, 6);
    drawBrace(ctx, g.x + S - 13, g.y + 13, g.x + 13, g.y + S - 13, 6);
    for (const [bx, by] of [[11, 11], [S - 11, 11], [11, S - 11], [S - 11, S - 11]]) drawBolt(ctx, g.x + bx, g.y + by, 2.2);
  }
}

export function drawMegaCrate(ctx: Ctx, x: number, y: number, w: number, h: number, count: number, selected: boolean): void {
  roundRect(ctx, x + 2, y + 2, w - 4, h - 4, 14);
  ctx.fillStyle = selected ? '#FFFFFF' : ART.woodInk;
  ctx.fill();
  ctx.save();
  roundRect(ctx, x + 5, y + 5, w - 10, h - 10, 11);
  ctx.clip();
  fillPlanks(ctx, x, y, w, h, 20);
  ctx.restore();
  drawBrace(ctx, x + 22, y + 22, x + w - 22, y + h - 22, 13);
  drawBrace(ctx, x + w - 22, y + 22, x + 22, y + h - 22, 13);
  roundRect(ctx, x + 10, y + 10, w - 20, h - 20, 7);
  ctx.strokeStyle = ART.woodInk;
  ctx.lineWidth = 13;
  ctx.stroke();
  ctx.strokeStyle = '#E29F54';
  ctx.lineWidth = 9.5;
  ctx.stroke();
  for (const [bx, by] of [[11, 11], [w - 11, 11], [11, h - 11], [w - 11, h - 11]]) drawBolt(ctx, x + bx, y + by, 3.2);
  drawCount(ctx, count, x + w / 2, y + h / 2, 42);
}

/** Round badge on a crate lid: the color that breaks it. */
export function drawCrateBadge(ctx: Ctx, cx: number, cy: number, colorId: number): void {
  const hex = getColorHex(colorId);
  ctx.beginPath();
  ctx.arc(cx, cy, 14, 0, Math.PI * 2);
  ctx.fillStyle = ART.woodInk;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 12.4, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 9.6, 0, Math.PI * 2);
  ctx.fillStyle = hex;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx - 3.5, cy - 4.5, 3.2, 1.9, -0.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fill();
}

// ───────────────────────── Covers and badges on blocks ─────────────────────────

/** Ice shell over the finished block. */
export function drawIceShell(ctx: Ctx, geoms: BlockCellGeom[]): void {
  fillShape(ctx, geoms, 'rgba(150, 226, 255, 0.42)', 1.5, 12);
  ctx.save();
  shapePath(ctx, geoms, 1.5, 12);
  ctx.clip();
  for (const g of geoms) {
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.beginPath();
    ctx.moveTo(g.x + 8, g.y + S);
    ctx.lineTo(g.x + 34, g.y);
    ctx.lineTo(g.x + 46, g.y);
    ctx.lineTo(g.x + 20, g.y + S);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(g.x + 38, g.y + 10);
    ctx.lineTo(g.x + 44, g.y + 17);
    ctx.lineTo(g.x + 52, g.y + 16);
    ctx.moveTo(g.x + 44, g.y + 17);
    ctx.lineTo(g.x + 42, g.y + 25);
    ctx.stroke();
  }
  ctx.restore();
  // Rim only along the outside of the shape
  ctx.strokeStyle = '#E9FBFF';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const g of geoms) {
    const [x0, y0, x1, y1] = [g.x + 3, g.y + 3, g.x + S - 3, g.y + S - 3];
    const r = 10;
    if (!g.hasTop) {
      ctx.moveTo(g.hasLeft ? g.x : x0 + r, y0);
      ctx.lineTo(g.hasRight ? g.x + S : x1 - r, y0);
      if (!g.hasRight) ctx.arcTo(x1, y0, x1, y0 + r, r);
    }
    if (!g.hasRight) {
      ctx.moveTo(x1, g.hasTop ? g.y : y0 + r);
      ctx.lineTo(x1, g.hasBottom ? g.y + S : y1 - r);
      if (!g.hasBottom) ctx.arcTo(x1, y1, x1 - r, y1, r);
    }
    if (!g.hasBottom) {
      ctx.moveTo(g.hasRight ? g.x + S : x1 - r, y1);
      ctx.lineTo(g.hasLeft ? g.x : x0 + r, y1);
      if (!g.hasLeft) ctx.arcTo(x0, y1, x0, y1 - r, r);
    }
    if (!g.hasLeft) {
      ctx.moveTo(x0, g.hasBottom ? g.y + S : y1 - r);
      ctx.lineTo(x0, g.hasTop ? g.y : y0 + r);
      if (!g.hasTop) ctx.arcTo(x0, y0, x0 + r, y0, r);
    }
  }
  ctx.stroke();
}

export function drawAxisArrow(ctx: Ctx, cx: number, cy: number, axis: BlockAxis, betweenCells: boolean): void {
  const half = betweenCells ? 40 : 25;
  const head = betweenCells ? 17 : 13;
  const wing = betweenCells ? 17 : 13.5;
  const bar = betweenCells ? 7.5 : 5.5;
  ctx.save();
  ctx.translate(cx, cy);
  if (axis === BlockAxis.Vertical) ctx.rotate(Math.PI / 2);
  ctx.beginPath();
  ctx.moveTo(-half, 0);
  ctx.lineTo(-half + head, -wing);
  ctx.lineTo(-half + head, -bar);
  ctx.lineTo(half - head, -bar);
  ctx.lineTo(half - head, -wing);
  ctx.lineTo(half, 0);
  ctx.lineTo(half - head, wing);
  ctx.lineTo(half - head, bar);
  ctx.lineTo(-half + head, bar);
  ctx.lineTo(-half + head, wing);
  ctx.closePath();
  inked(ctx, '#FFFFFF', '#3A3558', 2);
  ctx.restore();
}

export function drawBomb(ctx: Ctx, cx: number, cy: number, turns: number, scale = 1): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#8A6238';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(10, -11);
  ctx.lineTo(18, -18);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(20, -20, 4.5, 0, Math.PI * 2);
  inked(ctx, '#FFD23E', '#F08A1D', 1.2);
  ctx.beginPath();
  ctx.arc(0, 2, 18.5, 0, Math.PI * 2);
  inked(ctx, '#3D3554', '#1B1630', 1.5);
  ctx.beginPath();
  ctx.ellipse(-8, -7, 4.5, 2.6, -0.7, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fill();
  // The game turns the number red for the last two moves
  drawCount(ctx, turns, 0, 3, 23, turns <= 2 ? '#FF5A4A' : '#FFFFFF');
  ctx.restore();
}

function keyPath(ctx: Ctx): void {
  ctx.beginPath();
  ctx.arc(-9, 0, 7.5, 0, Math.PI * 2);
  ctx.roundRect(-3, -2.8, 21, 5.6, 1.5);
  ctx.rect(8.5, 1, 3.6, 7.5);
  ctx.rect(14, 1, 3.6, 6);
}

/** Key carried by a block, in the look of its KeyId. */
export function drawKey(ctx: Ctx, cx: number, cy: number, keyId: number, scale = 1): void {
  const skin = lockSkin(keyId);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.42);
  ctx.scale(scale * 1.15, scale * 1.15);
  keyPath(ctx);
  inked(ctx, skin.metal, skin.ink, 2);
  ctx.beginPath();
  ctx.arc(-9, 0, 3, 0, Math.PI * 2);
  ctx.fillStyle = skin.ink;
  ctx.fill();
  ctx.restore();
}

/** Cream medal with a gold key: opens a locked waiting slot. */
export function drawQueueKeyBadge(ctx: Ctx, cx: number, cy: number, scale = 1): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.arc(0, 0, 20, 0, Math.PI * 2);
  inked(ctx, '#FFF1CF', '#C9861A', 2.2);
  ctx.scale(0.86, 0.86);
  ctx.translate(-1, 0);
  keyPath(ctx);
  ctx.fillStyle = '#F2B01E';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-9, 0, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#FFF1CF';
  ctx.fill();
  ctx.restore();
}

/** Metal bars plus a badge in the color that opens the lock. */
export function drawColorLock(ctx: Ctx, geoms: BlockCellGeom[], cx: number, cy: number, colorId: number): void {
  for (const g of geoms) {
    for (const bx of [15, S - 15]) {
      roundRect(ctx, g.x + bx - 3.5, g.y + (g.hasTop ? 0 : 5), 7, S - (g.hasTop ? 0 : 5) - (g.hasBottom ? 0 : 7), 2);
      inked(ctx, '#A9A6BC', '#3B3658', 1.5);
    }
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 16, 0, Math.PI * 2);
  ctx.fillStyle = '#3B3658';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 14.2, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.fillStyle = getColorHex(colorId);
  ctx.fill();
  ctx.strokeStyle = '#2A2140';
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.arc(cx, cy - 2, 4, Math.PI, 0);
  ctx.stroke();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  roundRect(ctx, cx - 6, cy - 2, 12, 9, 2);
  inked(ctx, '#FFFFFF', '#2A2140', 1.1);
}

/** Padlock in the look of its KeyId. */
export function drawPadlock(ctx: Ctx, cx: number, cy: number, keyId: number, scale = 1): void {
  const skin = lockSkin(keyId);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.lineCap = 'butt';
  for (const [color, w] of [[skin.ink, 9.5], [skin.metal, 5.5]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(-8.5, 1);
    ctx.lineTo(-8.5, -8);
    ctx.arc(0, -8, 8.5, Math.PI, 0);
    ctx.lineTo(8.5, 1);
    ctx.stroke();
  }
  roundRect(ctx, -15, -3, 30, 23, 7);
  const body = ctx.createLinearGradient(0, -3, 0, 20);
  body.addColorStop(0, skin.metal);
  body.addColorStop(1, skin.dark);
  inked(ctx, body, skin.ink, 2);
  ctx.fillStyle = skin.ink;
  ctx.beginPath();
  ctx.arc(0, 6, 3.8, 0, Math.PI * 2);
  ctx.moveTo(-1.8, 7);
  ctx.lineTo(1.8, 7);
  ctx.lineTo(3.4, 15);
  ctx.lineTo(-3.4, 15);
  ctx.fill();
  ctx.restore();
}

/** One straight chain from (x1, y1) to (x2, y2). */
export function drawChain(ctx: Ctx, x1: number, y1: number, x2: number, y2: number): void {
  const length = Math.hypot(x2 - x1, y2 - y1);
  const links = Math.max(2, Math.round(length / 9));
  const step = length / links;
  ctx.save();
  ctx.translate(x1, y1);
  ctx.rotate(Math.atan2(y2 - y1, x2 - x1));
  for (let i = 0; i < links; i++) {
    const cx = (i + 0.5) * step;
    if (i % 2 === 0) roundRect(ctx, cx - step * 0.72, -5, step * 1.44, 10, 5);
    else roundRect(ctx, cx - step * 0.72, -2, step * 1.44, 4, 2);
    ctx.strokeStyle = '#2B3040';
    ctx.lineWidth = 5.4;
    ctx.stroke();
    ctx.strokeStyle = '#B4BCCB';
    ctx.lineWidth = 2.8;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Clip joining two stuck blocks: one strap in each block's color across the seam, side by side.
 * (cx, cy) = middle of the seam, `length` = seam length in cells, `horizontal` = the blocks sit left / right.
 */
export function drawClip(ctx: Ctx, cx: number, cy: number, length: number, horizontal: boolean, colorA: string, colorB: string): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (!horizontal) ctx.rotate(Math.PI / 2);
  const offset = Math.max(12, 0.2 * length * S);
  for (const [color, side] of [[colorA, -1], [colorB, 1]] as const) {
    roundRect(ctx, -15, side * offset - 8, 30, 16, 6);
    inked(ctx, color, '#2A2140', 2.2);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    roundRect(ctx, -10, side * offset - 5, 20, 3, 1.5);
    ctx.fill();
  }
  ctx.restore();
}

// ───────────────────────── Obstacles and spawners ─────────────────────────

export function drawRock(ctx: Ctx, px: number, py: number): void {
  const outline = (dy: number) => {
    ctx.beginPath();
    ctx.moveTo(px + 9, py + 44 + dy);
    ctx.lineTo(px + 7, py + 27 + dy);
    ctx.lineTo(px + 19, py + 10 + dy);
    ctx.lineTo(px + 38, py + 8 + dy);
    ctx.lineTo(px + 52, py + 22 + dy);
    ctx.lineTo(px + 53, py + 42 + dy);
    ctx.lineTo(px + 42, py + 50 + dy);
    ctx.lineTo(px + 17, py + 50 + dy);
    ctx.closePath();
  };
  outline(3);
  inked(ctx, ART.rockShadow, '#1E1E3A', 3);
  outline(-2);
  ctx.fillStyle = ART.rock;
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.moveTo(px + 12, py + 26);
  ctx.lineTo(px + 21, py + 12);
  ctx.lineTo(px + 36, py + 10);
  ctx.lineTo(px + 28, py + 23);
  ctx.closePath();
  ctx.fill();
}

export function drawBrickWall(ctx: Ctx, px: number, py: number, hp: number): void {
  roundRect(ctx, px + 4, py + 4, S - 8, S - 8, 8);
  inked(ctx, ART.brickBase, ART.brickInk, 2);
  ctx.save();
  roundRect(ctx, px + 4, py + 4, S - 8, S - 8, 8);
  ctx.clip();
  const rowH = 16;
  for (let r = 0; r < 4; r++) {
    for (let c = -1; c < 3; c++) {
      roundRect(ctx, px + 5 + c * 25 + (r % 2 ? 12 : 0), py + 5 + r * rowH, 23, rowH - 3.5, 3);
      ctx.fillStyle = ART.brick;
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(px + 7 + c * 25 + (r % 2 ? 12 : 0), py + 6.5 + r * rowH, 19, 2);
    }
  }
  ctx.restore();
  drawCount(ctx, hp, px + HALF, py + HALF, 28);
}

export function drawLockCell(ctx: Ctx, px: number, py: number, keyId: number): void {
  const skin = lockSkin(keyId);
  roundRect(ctx, px + 4, py + 4, S - 8, S - 8, 10);
  inked(ctx, shade(skin.metal, -0.45), skin.ink, 2);
  roundRect(ctx, px + 9, py + 9, S - 18, S - 18, 7);
  ctx.fillStyle = shade(skin.metal, -0.25);
  ctx.fill();
  drawPadlock(ctx, px + HALF, py + HALF - 1, keyId, 1.1);
  drawTag(ctx, `K${keyId}`, px + S - 13, py + 11);
}

/** Block pipe. `glass` shows the next block (color, 1–3 cells); a closed pipe only shows the count. */
export function drawBlockPipe(
  ctx: Ctx,
  px: number,
  py: number,
  direction: DataDirection,
  glass: boolean,
  queue: ReadonlyArray<{ colorId: number; cells: number }>,
  showQueue = true,
): void {
  const cx = px + HALF;
  const cy = py + HALF;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((quarterTurns(direction) * Math.PI) / 2);
  // Mouth collar at the side the block leaves from
  roundRect(ctx, -25, -29, 50, 14, 5);
  inked(ctx, ART.pipeDark, ART.ink, 2);
  roundRect(ctx, -22, -27, 44, 4.5, 2);
  ctx.fillStyle = '#6F93E0';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 4, 22, 0, Math.PI * 2);
  inked(ctx, ART.pipe, ART.ink, 2);
  ctx.beginPath();
  ctx.arc(0, 4, 16.5, 0, Math.PI * 2);
  ctx.fillStyle = glass ? '#BFE9F7' : ART.pipeDark;
  ctx.fill();
  // Way out
  ctx.beginPath();
  ctx.moveTo(-6, -17.5);
  ctx.lineTo(0, -24);
  ctx.lineTo(6, -17.5);
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  const next = queue[0];
  if (glass && next) {
    const n = Math.min(3, next.cells);
    const size = n === 1 ? 17 : n === 2 ? 12.5 : 9.5;
    roundRect(ctx, -size / 2, 4 - (size * n) / 2, size, size * n, 4);
    inked(ctx, getColorHex(next.colorId), shade(getShadowColorHex(next.colorId), -0.4), 1.4);
  }
  if (glass) {
    ctx.beginPath();
    ctx.arc(0, 4, 13, Math.PI * 1.1, Math.PI * 1.45);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
  // A glass pipe keeps the number off its preview block, away from the mouth
  const [dx, dy] = glass
    ? [[17, 9], [-15, -17], [0, -20], [15, -17]][quarterTurns(direction)]
    : [[0, 5], [-4, 0], [0, -5], [4, 0]][quarterTurns(direction)];
  drawCount(ctx, queue.length, cx + dx, cy + dy, glass ? 20 : 26);
  if (showQueue && queue.length > 0) drawQueueDots(ctx, queue.map((q) => q.colorId), cx, py + S - 6);
}

/** Passenger seen from the front, standing on `bottom`. */
export function drawPassenger(ctx: Ctx, cx: number, bottom: number, colorId: number, scale = 1): void {
  ctx.save();
  ctx.translate(cx, bottom);
  ctx.scale(scale, scale);
  roundRect(ctx, -11, -23, 22, 23, [11, 11, 5, 5]);
  inked(ctx, getColorHex(colorId), shade(getShadowColorHex(colorId), -0.42), 1.6);
  drawFace(ctx, 0, -11, 0.52);
  ctx.restore();
}

/** Passenger pipe: cap and passenger in the next color. */
export function drawSpawnPipe(ctx: Ctx, px: number, py: number, queue: number[]): void {
  const cx = px + HALF;
  const next = queue[0];
  roundRect(ctx, px + 9, py + 27, S - 18, 26, 8);
  inked(ctx, ART.spawnPipe, '#151755', 2);
  ctx.beginPath();
  ctx.ellipse(cx, py + 28, 24, 10, 0, 0, Math.PI * 2);
  inked(ctx, next ? getColorHex(next) : ART.hidden, '#151755', 2);
  ctx.beginPath();
  ctx.ellipse(cx, py + 28, 17, 6, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#1D1838';
  ctx.fill();
  if (next) {
    drawPassenger(ctx, cx, py + 29, next, 1.1);
    drawQueueDots(ctx, queue, cx, py + S - 6);
  }
  drawCount(ctx, queue.length, px + S - 13, py + 38, 21);
}

// ───────────────────────── Floor objects and covers ─────────────────────────

export function drawOneWay(ctx: Ctx, px: number, py: number, direction: DataDirection): void {
  roundRect(ctx, px + 5, py + 5, S - 10, S - 10, 9);
  ctx.fillStyle = 'rgba(84, 134, 190, 0.55)';
  ctx.fill();
  ctx.save();
  ctx.translate(px + HALF, py + HALF);
  ctx.rotate((quarterTurns(direction) * Math.PI) / 2);
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(17, -3);
  ctx.lineTo(7.5, -3);
  ctx.lineTo(7.5, 19);
  ctx.lineTo(-7.5, 19);
  ctx.lineTo(-7.5, -3);
  ctx.lineTo(-17, -3);
  ctx.closePath();
  inked(ctx, '#FFFFFF', '#3A3558', 2);
  ctx.restore();
}

/** Color gate: tinted floor pad, two pillars and the beam between them. */
export function drawGatePad(ctx: Ctx, px: number, py: number, colorId: number): void {
  const hex = getColorHex(colorId);
  roundRect(ctx, px + 3, py + 3, S - 6, S - 6, 9);
  ctx.fillStyle = hex;
  ctx.fill();
  roundRect(ctx, px + 9, py + 9, S - 18, S - 18, 6);
  ctx.fillStyle = shade(hex, 0.45);
  ctx.fill();
}

export function drawGateFrame(ctx: Ctx, px: number, py: number, colorId: number): void {
  const hex = getColorHex(colorId);
  const ink = shade(getShadowColorHex(colorId), -0.45);
  for (const x of [px + 1, px + S - 11]) {
    roundRect(ctx, x - 1, py + S - 14, 12, 11, 3);
    inked(ctx, ART.gateFoot, ART.ink, 1.4);
    roundRect(ctx, x, py + 6, 10, S - 17, 4);
    inked(ctx, hex, ink, 1.6);
  }
  roundRect(ctx, px - 1, py + 1, S + 2, 12, 5);
  inked(ctx, hex, ink, 1.8);
  roundRect(ctx, px + 5, py + 3.5, S - 10, 3, 1.5);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fill();
}

/** Elevator: teal frame; doors stay shut while its floor is empty, otherwise the raised deck shows. */
export function drawElevator(ctx: Ctx, x: number, y: number, w: number, h: number, occupied: boolean, selected: boolean): void {
  roundRect(ctx, x + 2, y + 2, w - 4, h - 4, 12);
  inked(ctx, '#64C9DA', selected ? '#FFFFFF' : '#1A2D3A', 2);
  roundRect(ctx, x + 5, y + 4.5, w - 10, 3, 1.5);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fill();
  roundRect(ctx, x + 8, y + 8, w - 16, h - 16, 7);
  inked(ctx, '#1A2D3A', '#B4501A', 1.5);
  ctx.save();
  roundRect(ctx, x + 9, y + 9, w - 18, h - 18, 6);
  ctx.clip();
  ctx.fillStyle = occupied ? '#F5E2BA' : '#E9B04A';
  ctx.fillRect(x, y, w, h);
  if (occupied) {
    ctx.strokeStyle = '#B28145';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let gx = x + S; gx < x + w - 1; gx += S) {
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + h);
    }
    for (let gy = y + S; gy < y + h - 1; gy += S) {
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w, gy);
    }
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(150, 90, 20, 0.5)';
    for (let r = 0; r * 11 < h; r++) {
      for (let c = 0; c * 15 < w; c++) {
        ctx.beginPath();
        ctx.ellipse(x + 14 + c * 15 + (r % 2 ? 7.5 : 0), y + 15 + r * 11, 2.6, 1.9, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#FFD75E';
    ctx.fillRect(x + w / 2 - 5, y, 10, h);
    ctx.fillStyle = '#7A3208';
    ctx.fillRect(x + w / 2 - 1.2, y, 2.4, h);
  }
  ctx.restore();
}

/** Blocks still waiting below, first floor on top. */
export function drawElevatorQueue(ctx: Ctx, x: number, y: number, w: number, floors: number[][]): void {
  const total = floors.reduce((n, f) => n + f.length, 0);
  if (total === 0) return;
  const colors = floors.flat();
  drawQueueDots(ctx, colors, x + w / 2, y + 1);
  drawTag(ctx, `${floors.length} tầng`, x + w / 2, y - 12, 10);
}

/** Purple drapes in a gold frame. See-through here so the designer still sees what is underneath. */
export function drawCurtain(ctx: Ctx, x: number, y: number, w: number, h: number, score: number, selected: boolean): void {
  ctx.save();
  roundRect(ctx, x + 3, y + 3, w - 6, h - 6, 10);
  ctx.clip();
  const folds = Math.max(4, Math.round(w / 20));
  const fw = w / folds;
  ctx.globalAlpha = 0.72;
  for (let i = 0; i < folds; i++) {
    const g = ctx.createLinearGradient(x + i * fw, 0, x + (i + 1) * fw, 0);
    g.addColorStop(0, '#3F1C9E');
    g.addColorStop(0.45, '#7B45E8');
    g.addColorStop(1, '#4A22B4');
    ctx.fillStyle = g;
    ctx.fillRect(x + i * fw, y, fw + 0.5, h);
  }
  ctx.restore();
  roundRect(ctx, x + 4, y + 4, w - 8, h - 8, 9);
  ctx.strokeStyle = selected ? '#FFFFFF' : '#7A2E06';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.strokeStyle = '#F39A1F';
  ctx.lineWidth = 4.6;
  ctx.stroke();
  roundRect(ctx, x, y + 1, w, 11, 5);
  inked(ctx, '#FFB52E', '#7A2E06', 1.6);
  drawCount(ctx, score, x + w / 2, y + h / 2 + 3, Math.min(44, 20 + Math.min(w, h) / 5));
}
