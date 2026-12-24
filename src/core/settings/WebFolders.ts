import type { ScannedLevelFile, UserSettings } from './UserSettings';

/**
 * Storage for the static web build (GitHub Pages), where there is no Vite middleware.
 * Folders are File System Access handles kept in IndexedDB, addressed by a virtual path "/<folder name>",
 * so the rest of the tool handles them exactly like disk paths. Settings live in localStorage.
 */

interface FolderHandle extends FileSystemDirectoryHandle {
  values(): AsyncIterable<FileSystemHandle>;
  queryPermission(opts: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(opts: { mode: 'readwrite' }): Promise<PermissionState>;
}

const SETTINGS_KEY = 'buspop-tool.settings';
const DB_NAME = 'buspop_tool_handles';
const STORE = 'folders';
const RW = { mode: 'readwrite' } as const;

function idb<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => {
        db.close();
        resolve(req.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

const loadHandle = (dir: string) =>
  idb('readonly', (s) => s.get(dir) as IDBRequest<FolderHandle | undefined>);

/** Handle of a remembered folder, asking for access when the browser wants it again (needs a user gesture). */
async function getFolder(dir: string): Promise<FolderHandle> {
  const handle = await loadHandle(dir);
  if (!handle) throw new Error('Bản web không mở được đường dẫn gõ tay, hãy bấm Browse để chọn thư mục');
  if ((await handle.queryPermission(RW)) !== 'granted' && (await handle.requestPermission(RW)) !== 'granted') {
    throw new Error(`Chưa được cấp quyền truy cập thư mục "${handle.name}"`);
  }
  return handle;
}

function splitPath(fullPath: string): [dir: string, filename: string] {
  const cut = fullPath.lastIndexOf('/');
  return [fullPath.slice(0, cut), fullPath.slice(cut + 1)];
}

export function loadSettings(): UserSettings | null {
  const raw = localStorage.getItem(SETTINGS_KEY);
  return raw ? (JSON.parse(raw) as UserSettings) : null;
}

export function saveSettings(settings: UserSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export async function clearAll(): Promise<void> {
  localStorage.removeItem(SETTINGS_KEY);
  await idb('readwrite', (s) => s.clear());
}

export async function isRemembered(dir: string): Promise<boolean> {
  return Boolean(await loadHandle(dir));
}

export async function hasAccess(dir: string): Promise<boolean> {
  const handle = await loadHandle(dir);
  return handle ? (await handle.queryPermission(RW)) === 'granted' : false;
}

export async function requestAccess(dir: string): Promise<void> {
  await getFolder(dir);
}

/** Opens the browser folder picker and remembers the choice. Returns its virtual path, or null when cancelled. */
export async function pickFolder(): Promise<string | null> {
  const picker = (window as { showDirectoryPicker?: (opts: object) => Promise<FolderHandle> }).showDirectoryPicker;
  if (!picker) throw new Error('Trình duyệt này không hỗ trợ mở thư mục, hãy dùng Chrome hoặc Edge');
  let handle: FolderHandle;
  try {
    handle = await picker.call(window, { id: 'buspop-levels', ...RW });
  } catch (err) {
    if ((err as Error).name === 'AbortError') return null;
    throw err;
  }
  // Two different folders can share a name ("Levels"), so only the same folder may reuse a path
  let dir = `/${handle.name}`;
  for (let n = 2; ; n++) {
    const known = await loadHandle(dir);
    if (!known || (await known.isSameEntry(handle))) break;
    dir = `/${handle.name} (${n})`;
  }
  await idb('readwrite', (s) => s.put(handle, dir));
  return dir;
}

export async function listLevels(dir: string): Promise<ScannedLevelFile[]> {
  const files: ScannedLevelFile[] = [];
  for await (const entry of (await getFolder(dir)).values()) {
    const match = entry.kind === 'file' ? /^Level_(\d+)\.json$/i.exec(entry.name) : null;
    if (match) {
      files.push({ levelId: Number(match[1]), filename: entry.name, format: 'json', fullPath: `${dir}/${entry.name}` });
    }
  }
  return files.sort((a, b) => a.levelId - b.levelId);
}

/** The file on disk, or null when it does not exist. */
export async function readFile(fullPath: string): Promise<File | null> {
  const [dir, filename] = splitPath(fullPath);
  const folder = await getFolder(dir);
  try {
    return await (await folder.getFileHandle(filename)).getFile();
  } catch (err) {
    if ((err as Error).name === 'NotFoundError') return null;
    throw err;
  }
}

export async function writeFile(dir: string, filename: string, content: string): Promise<string> {
  const file = await (await getFolder(dir)).getFileHandle(filename, { create: true });
  const out = await file.createWritable();
  await out.write(content);
  await out.close();
  return `${dir}/${filename}`;
}
