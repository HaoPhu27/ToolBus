import rawColors from './colors.json';

export enum BlockColor {
  None = 0,
  Beige = 1,
  Black = 2,
  Blue = 3,
  Brown = 4,
  DarkGreen = 5,
  Green = 6,
  Orange = 7,
  Pink = 8,
  Purple = 9,
  Red = 10,
  Turquoise = 11,
  Yellow = 12,
  White = 13,
  Gray = 14,
  DarkGray = 15,
  Lilac = 16,
  Champagne = 17,
  DarkRed = 18,
  Greenish = 19,
  Orangish = 20,
  Golden = 21,
  DarkBlue = 22,
  DarkPurple = 23,
  Emerald = 24,
  Gypsy = 25,
  Lavender = 26,
  PowderPink = 27,
  Salmon = 28,
  Terracotta = 29,
  Ice = 30,
}

export interface ColorEntry {
  id: number;
  name: string;
  hex: string;
  busHex: string;
  shadowHex: string;
  hat: number;
}

export const ART_COLORS = {
  MYSTERY: '#5B6479',
  ICE: '#BCEFFF',
  WALL_BG: '#12151C',
  ROCK: '#4B5263',
  BRICK: '#B45338',
  BIG_BOX: '#C28240',
} as const;

export const ALL_COLORS: readonly ColorEntry[] = rawColors as ColorEntry[];

const COLOR_MAP = new Map<number, ColorEntry>(ALL_COLORS.map((c) => [c.id, c]));

export function isValidColor(id: number): boolean {
  return Number.isInteger(id) && COLOR_MAP.has(id);
}

export function getColor(id: number): ColorEntry | undefined {
  return COLOR_MAP.get(id);
}

export function getColorHex(id: number): string {
  return COLOR_MAP.get(id)?.hex ?? '#888888';
}

export function getBusColorHex(id: number): string {
  return COLOR_MAP.get(id)?.busHex ?? getColorHex(id);
}

export function getShadowColorHex(id: number): string {
  return COLOR_MAP.get(id)?.shadowHex ?? '#444444';
}

export function getColorName(id: number): string {
  return COLOR_MAP.get(id)?.name ?? `Color #${id}`;
}

export function getContrastText(hex: string): '#0B0D12' | '#FFFFFF' {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0B0D12' : '#FFFFFF';
}
