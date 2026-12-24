/**
 * Syncs canonical 30-color palette from Unity BusPopGame:
 *   ../BusPopGame/Assets/_JellyJamBusEscape/Data/Colors/ColorMaterial *.asset
 * into:
 *   src/core/color/colors.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const COLORS_DIR = path.resolve(ROOT, '../BusPopGame/Assets/_JellyJamBusEscape/Data/Colors');
const OUT_FILE = path.resolve(ROOT, 'src/core/color/colors.json');

function floatToByte(v) {
  const n = Math.max(0, Math.min(1, Number(v)));
  return Math.round(n * 255);
}

function rgbaToHex(r, g, b) {
  const hex = (x) => floatToByte(x).toString(16).padStart(2, '0').toUpperCase();
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function parseColorLine(yaml, key) {
  const re = new RegExp(`^\\s*${key}:\\s*\\{r:\\s*([^,]+),\\s*g:\\s*([^,]+),\\s*b:\\s*([^,]+),\\s*a:\\s*([^}]+)\\}`, 'm');
  const m = re.exec(yaml);
  if (!m) return null;
  return rgbaToHex(m[1], m[2], m[3]);
}

function parseIntLine(yaml, key) {
  const re = new RegExp(`^\\s*${key}:\\s*(-?\\d+)`, 'm');
  const m = re.exec(yaml);
  return m ? Number(m[1]) : 0;
}

function parseName(yaml, filename) {
  const m = /^\s*m_Name:\s*(.+)$/m.exec(yaml);
  const raw = (m ? m[1] : filename).trim();
  const dash = raw.indexOf('-');
  if (dash >= 0) return raw.slice(dash + 1).trim();
  return raw.replace(/\.asset$/i, '');
}

if (!fs.existsSync(COLORS_DIR)) {
  console.error(`[sync:colors] Directory not found: ${COLORS_DIR}`);
  process.exit(1);
}

const files = fs.readdirSync(COLORS_DIR).filter((f) => /^ColorMaterial\s+\d+.*\.asset$/i.test(f));
const entries = [];

for (const file of files) {
  const yaml = fs.readFileSync(path.join(COLORS_DIR, file), 'utf-8');
  const id = parseIntLine(yaml, 'id');
  const name = parseName(yaml, file);
  const hex = parseColorLine(yaml, 'color') ?? '#CCCCCC';
  const busHex = parseColorLine(yaml, 'busColor') ?? hex;
  const shadowHex = parseColorLine(yaml, 'shadowColor') ?? hex;
  const hat = parseIntLine(yaml, 'hat');
  if (id > 0) {
    entries.push({ id, name, hex, busHex, shadowHex, hat });
  }
}

entries.sort((a, b) => a.id - b.id);

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(entries, null, 2) + '\n', 'utf-8');
console.log(`[sync:colors] Wrote ${entries.length} colors to ${OUT_FILE}`);
