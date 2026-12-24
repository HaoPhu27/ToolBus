import { GameLevelConfig, parseLevelConfig, parseMinBuses } from '@/core/config/LevelConfig';
import * as web from './WebFolders';

/**
 * Local-FS & per-user settings API client communicating with Vite's localFsPlugin,
 * or with the browser's own folder access (WebFolders) in the static web build.
 */
export const IS_WEB = import.meta.env.MODE === 'web';

let warnedNoLevelConfig = false;

export interface UserSettings {
  readDir: string;
  exportDir: string;
  sameAsRead: boolean;
  lastLevelId?: number;
  showIds?: boolean;
  showCoords?: boolean;
  showOverlays?: boolean;
  showKeyLinks?: boolean;
}

export function isAbsoluteDiskPath(p: string): boolean {
  const s = p.trim();
  if (!s) return false;
  return /^[a-zA-Z]:[\\/]/.test(s) || s.startsWith('/') || s.startsWith('\\\\');
}

export interface ScannedLevelFile {
  levelId: number;
  filename: string;
  format: 'json';
  fullPath: string;
}

export async function loadUserSettings(): Promise<{ path: string; settings: UserSettings | null }> {
  try {
    if (IS_WEB) return { path: 'Bộ nhớ của trình duyệt này (localStorage + IndexedDB)', settings: web.loadSettings() };
    const res = await fetch('/api/settings');
    if (!res.ok) return { path: '', settings: null };
    const data = (await res.json()) as { ok: boolean; path?: string; settings?: UserSettings | null };
    return { path: data.path ?? '', settings: data.settings ?? null };
  } catch {
    return { path: '', settings: null };
  }
}

export async function saveUserSettings(settings: UserSettings): Promise<boolean> {
  try {
    if (IS_WEB) {
      web.saveSettings(settings);
      return true;
    }
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function checkDirExists(dir: string): Promise<boolean> {
  try {
    if (IS_WEB) return await web.isRemembered(dir);
    const res = await fetch(`/api/fs/exists?dir=${encodeURIComponent(dir)}`);
    if (!res.ok) return false;
    const data = (await res.json()) as { ok: boolean; exists?: boolean };
    return Boolean(data.exists);
  } catch {
    return false;
  }
}

/** False when the browser wants the user to confirm access to a remembered folder again. */
export async function hasFolderAccess(dir: string): Promise<boolean> {
  return !IS_WEB || web.hasAccess(dir);
}

export async function requestFolderAccess(dir: string): Promise<void> {
  if (IS_WEB) await web.requestAccess(dir);
}

export async function listLevelFiles(dir: string): Promise<{ ok: boolean; files: ScannedLevelFile[]; error?: string }> {
  try {
    if (IS_WEB) return { ok: true, files: await web.listLevels(dir) };
    const res = await fetch(`/api/fs/list?dir=${encodeURIComponent(dir)}`);
    const data = (await res.json()) as { ok: boolean; files?: ScannedLevelFile[]; error?: string };
    return { ok: data.ok, files: data.files ?? [], error: data.error };
  } catch (err) {
    return { ok: false, files: [], error: (err as Error).message };
  }
}

export async function readLevelFileBytes(fullPath: string): Promise<Uint8Array> {
  if (IS_WEB) {
    const file = await web.readFile(fullPath);
    if (!file) throw new Error(`Không tìm thấy file: ${fullPath}`);
    return new Uint8Array(await file.arrayBuffer());
  }
  const res = await fetch(`/api/fs/read?file=${encodeURIComponent(fullPath)}`);
  if (!res.ok) throw new Error(`Read failed (${res.status}): ${fullPath}`);
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

/** LevelConfig files of the game project containing `dir`; empty when the folder is outside the project. */
export async function loadGameLevelConfigs(dir: string): Promise<{ configs: GameLevelConfig[]; minBuses: number }> {
  if (IS_WEB) {
    if (warnedNoLevelConfig) return { configs: [], minBuses: 0 };
    warnedNoLevelConfig = true;
    throw new Error('Bản web không đọc được LevelConfig của game, nên không cảnh báo màn bị đảo thứ tự xe');
  }
  const res = await fetch(`/api/game/level-config?dir=${encodeURIComponent(dir)}`);
  if (!res.ok) throw new Error(`Không đọc được LevelConfig (${res.status})`);
  const data = (await res.json()) as { configs: Array<{ name: string; text: string }>; difficulty: string | null };
  return {
    configs: data.configs.map((c) => ({ name: c.name, entries: parseLevelConfig(c.text) })),
    minBuses: parseMinBuses(data.difficulty),
  };
}

/** Current text of a level file on disk, or null when it does not exist. Throws when it cannot be checked. */
export async function readLevelFileTextIfExists(fullPath: string): Promise<string | null> {
  if (IS_WEB) return (await web.readFile(fullPath))?.text() ?? null;
  const res = await fetch(`/api/fs/read?file=${encodeURIComponent(fullPath)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Read failed (${res.status}): ${fullPath}`);
  return res.text();
}

export async function writeLevelFileText(
  dir: string,
  filename: string,
  content: string,
): Promise<{ ok: boolean; fullPath?: string; error?: string }> {
  try {
    if (IS_WEB) return { ok: true, fullPath: await web.writeFile(dir, filename, content) };
    const res = await fetch('/api/fs/write', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir, filename, encoding: 'utf8', content }),
    });
    return (await res.json()) as { ok: boolean; fullPath?: string; error?: string };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export async function pickLocalFolder(initial?: string): Promise<string | null> {
  if (IS_WEB) return web.pickFolder();
  try {
    const qs = initial ? `?initial=${encodeURIComponent(initial)}` : '';
    const res = await fetch(`/api/fs/pick-folder${qs}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { ok: boolean; path?: string | null };
    return data.path ?? null;
  } catch {
    return null;
  }
}

export async function openFolderInExplorer(dir: string): Promise<boolean> {
  try {
    const res = await fetch('/api/fs/open-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function openSettingsLocation(target: 'folder' | 'file'): Promise<boolean> {
  try {
    const res = await fetch('/api/settings/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteUserSettings(): Promise<boolean> {
  try {
    if (IS_WEB) {
      await web.clearAll();
      return true;
    }
    const res = await fetch('/api/settings', { method: 'DELETE' });
    return res.ok;
  } catch {
    return false;
  }
}
