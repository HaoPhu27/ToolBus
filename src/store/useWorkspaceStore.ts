import { create } from 'zustand';
import { fromBytes, toJson } from '@/core/level/DataLevelIO';
import { validateLevel } from '@/core/validator/LevelValidator';
import {
  checkDirExists,
  deleteUserSettings,
  hasFolderAccess,
  isAbsoluteDiskPath,
  listLevelFiles,
  loadUserSettings,
  pickLocalFolder,
  readLevelFileBytes,
  readLevelFileTextIfExists,
  requestFolderAccess,
  saveUserSettings,
  ScannedLevelFile,
  writeLevelFileText,
} from '@/core/settings/UserSettings';
import { useEditorStore } from './useEditorStore';

interface WorkspaceState {
  settingsFilePath: string;
  readDir: string;
  exportDir: string;
  sameAsRead: boolean;
  files: ScannedLevelFile[];
  currentFilePath: string | null;
  loading: boolean;
  isPickingFolder: boolean;
  initialized: boolean;
  error: string | null;
  /** Web build: folders are remembered, but the browser wants one click before opening them again. */
  needsReconnect: boolean;

  initWorkspace: () => Promise<void>;
  reconnectFolders: () => Promise<void>;
  setFolders: (readDir: string, exportDir: string, sameAsRead: boolean) => Promise<void>;
  setReadDir: (dir: string) => void;
  setExportDir: (dir: string) => void;
  setSameAsRead: (same: boolean) => Promise<void>;
  disconnectReadFolder: () => Promise<void>;
  disconnectExportFolder: () => Promise<void>;
  browseFolder: (target: 'read' | 'export') => Promise<string | null>;
  browseReadFolder: () => Promise<boolean>;
  browseExportFolder: () => Promise<boolean>;
  applyReadPath: (dir?: string) => Promise<ScannedLevelFile[]>;
  applyExportPath: (dir?: string) => Promise<boolean>;
  refreshCatalog: (overrideDir?: string) => Promise<ScannedLevelFile[]>;
  clearCurrentFile: () => void;
  openLevelFile: (file: ScannedLevelFile) => Promise<boolean>;
  openLevelById: (levelId: number) => Promise<boolean>;
  saveCurrentLevel: () => Promise<boolean>;
  persistSettings: () => Promise<void>;
  resetAllSettings: () => Promise<void>;
}

let loadSeq = 0;

/** Level to reopen once the remembered folder is accessible. */
let lastLevelId: number | undefined;

/** Text of `currentFilePath` when it was last opened or saved here; anything else on disk is someone else's work. */
let currentFileText: string | null = null;

const samePath = (a: string, b: string) => {
  const norm = (p: string) => p.replace(/[\\/]+/g, '/').toLowerCase();
  return norm(a) === norm(b);
};

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  settingsFilePath: '',
  readDir: '',
  exportDir: '',
  sameAsRead: true,
  files: [],
  currentFilePath: null,
  loading: false,
  isPickingFolder: false,
  initialized: false,
  error: null,
  needsReconnect: false,

  initWorkspace: async () => {
    if (get().initialized) return;
    set({ loading: true });
    try {
      const { path: settingsFilePath, settings } = await loadUserSettings();
      let readDir = settings?.readDir ?? '';
      let exportDir = settings?.exportDir ?? '';
      const sameAsRead = settings?.sameAsRead ?? true;

      if (readDir) {
        const exists = await checkDirExists(readDir);
        if (!exists) {
          readDir = '';
        }
      }
      if (!sameAsRead && exportDir) {
        const exists = await checkDirExists(exportDir);
        if (!exists) {
          exportDir = '';
        }
      }

      if (settings) {
        useEditorStore.getState().setDisplayFlags({
          showIds: settings.showIds ?? true,
          showCoords: settings.showCoords ?? true,
          showOverlays: settings.showOverlays ?? true,
          showKeyLinks: settings.showKeyLinks ?? true,
        });
      }

      set({
        settingsFilePath,
        readDir,
        exportDir: sameAsRead ? readDir : exportDir,
        sameAsRead,
        initialized: true,
      });

      lastLevelId = settings?.lastLevelId;
      const dirs = [readDir, sameAsRead ? '' : exportDir].filter(Boolean);
      const access = await Promise.all(dirs.map(hasFolderAccess));
      if (access.includes(false)) set({ needsReconnect: true });
      else if (readDir) await get().reconnectFolders();
    } finally {
      set({ loading: false, initialized: true });
    }
  },

  reconnectFolders: async () => {
    const { readDir, exportDir, sameAsRead } = get();
    try {
      for (const dir of [readDir, sameAsRead ? '' : exportDir]) {
        if (dir) await requestFolderAccess(dir);
      }
    } catch (err) {
      useEditorStore.getState().pushToast('warning', (err as Error).message);
      return;
    }
    set({ needsReconnect: false });
    const files = await get().refreshCatalog();
    if (files.length > 0) {
      await get().openLevelFile(files.find((f) => f.levelId === lastLevelId) ?? files[0]);
    }
  },

  setFolders: async (readDir, exportDir, sameAsRead) => {
    const resolvedExport = sameAsRead ? readDir : exportDir;
    set({ readDir, exportDir: resolvedExport, sameAsRead, error: null });
    await get().persistSettings();
    const files = await get().refreshCatalog();
    if (files.length > 0) {
      await get().openLevelFile(files[0]);
    }
  },

  setReadDir: (readDir) => set({ readDir, error: null }),

  setExportDir: (exportDir) => set({ exportDir }),

  setSameAsRead: async (sameAsRead) => {
    const { readDir, exportDir } = get();
    set({ sameAsRead, exportDir: sameAsRead ? readDir : exportDir });
    await get().persistSettings();
  },

  disconnectReadFolder: async () => {
    set({ readDir: '', files: [], currentFilePath: null, error: null, needsReconnect: false });
    await get().persistSettings();
  },

  disconnectExportFolder: async () => {
    set({ exportDir: '', sameAsRead: false });
    await get().persistSettings();
  },

  browseFolder: async (target) => {
    set({ isPickingFolder: true });
    try {
      const initial = target === 'read' ? get().readDir : get().exportDir || get().readDir;
      return await pickLocalFolder(initial || undefined);
    } catch (err) {
      useEditorStore.getState().pushToast('error', (err as Error).message);
      return null;
    } finally {
      set({ isPickingFolder: false });
    }
  },

  browseReadFolder: async () => {
    const picked = await get().browseFolder('read');
    if (!picked) return false;
    const { sameAsRead } = get();
    set({
      readDir: picked,
      exportDir: sameAsRead ? picked : get().exportDir,
      error: null,
      needsReconnect: false,
    });
    await get().persistSettings();
    const files = await get().refreshCatalog(picked);
    if (files.length > 0) {
      await get().openLevelFile(files[0]);
    }
    return true;
  },

  browseExportFolder: async () => {
    const picked = await get().browseFolder('export');
    if (!picked) return false;
    const isSame = picked.toLowerCase() === get().readDir.toLowerCase();
    set({ exportDir: picked, sameAsRead: isSame });
    await get().persistSettings();
    return true;
  },

  applyReadPath: async (overrideDir) => {
    const target = (overrideDir ?? get().readDir).trim();
    if (!isAbsoluteDiskPath(target)) {
      set({ error: 'Cần đường dẫn đầy đủ (VD: D:\\Projects\\...\\Levels)' });
      return [];
    }
    const { sameAsRead } = get();
    set({ readDir: target, exportDir: sameAsRead ? target : get().exportDir, error: null });
    const files = await get().refreshCatalog(target);
    if (!get().error) {
      await get().persistSettings();
      if (files.length > 0) {
        await get().openLevelFile(files[0]);
      }
    }
    return files;
  },

  applyExportPath: async (overrideDir) => {
    const target = (overrideDir ?? get().exportDir).trim();
    if (!isAbsoluteDiskPath(target)) {
      return false;
    }
    const isSame = target.toLowerCase() === get().readDir.toLowerCase();
    set({ exportDir: target, sameAsRead: isSame });
    await get().persistSettings();
    return true;
  },

  refreshCatalog: async (overrideDir) => {
    const dir = (overrideDir ?? get().readDir).trim();
    if (!dir) {
      set({ files: [], error: null });
      return [];
    }
    const res = await listLevelFiles(dir);
    if (!res.ok) {
      set({ files: [], error: res.error ?? 'Failed to list directory' });
      return [];
    }
    set({ files: res.files, error: null });
    return res.files;
  },

  clearCurrentFile: () => set({ currentFilePath: null }),

  openLevelFile: async (file) => {
    const editor = useEditorStore.getState();
    if (editor.isDirty) {
      const ok = window.confirm('Bạn có thay đổi chưa lưu. Bỏ thay đổi và mở level khác?');
      if (!ok) return false;
    }
    const seq = ++loadSeq;
    set({ loading: true, error: null });
    try {
      const bytes = await readLevelFileBytes(file.fullPath);
      if (seq !== loadSeq) return false;
      const level = fromBytes(bytes);
      useEditorStore.getState().loadLevel(level);
      currentFileText = new TextDecoder().decode(bytes);
      set({ currentFilePath: file.fullPath, loading: false });
      await get().persistSettings();
      return true;
    } catch (err) {
      if (seq !== loadSeq) return false;
      const msg = (err as Error).message;
      set({ loading: false, error: msg });
      useEditorStore.getState().pushToast('error', `Lỗi mở ${file.filename}: ${msg}`);
      return false;
    }
  },

  openLevelById: async (levelId) => {
    const found = get().files.find((f) => f.levelId === levelId);
    if (!found) {
      useEditorStore.getState().pushToast('warning', `Không tìm thấy Level_${levelId}.json`);
      return false;
    }
    return get().openLevelFile(found);
  },

  saveCurrentLevel: async () => {
    const editor = useEditorStore.getState();
    const { exportDir, readDir, sameAsRead, currentFilePath } = get();
    const targetDir = sameAsRead ? readDir : exportDir;
    const filename = `Level_${editor.level.LevelId}.json`;

    if (editor.level.LevelId <= 0) {
      editor.pushToast('error', 'LevelId phải >= 1 trước khi lưu');
      return false;
    }

    const validation = validateLevel(editor.level);
    if (!validation.valid) {
      const preview = validation.errors
        .slice(0, 3)
        .map((e) => `• ${e.message}`)
        .join('\n');
      const ok = window.confirm(
        `${filename} đang có ${validation.errors.length} lỗi schema:\n${preview}\n\nUnity có thể từ chối file này. Bạn vẫn muốn lưu?`,
      );
      if (!ok) return false;
    }

    const json = toJson(editor.level, true);

    if (!targetDir) {
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      editor.markSaved();
      editor.pushToast('success', `Đã tải xuống ${filename}`);
      return true;
    }

    // Check the file on disk, not the catalog: it may be in the Export folder or have changed since it was opened
    const targetPath = `${targetDir.replace(/[\\/]+$/, '')}/${filename}`;
    let onDisk: string | null;
    try {
      onDisk = await readLevelFileTextIfExists(targetPath);
    } catch (err) {
      editor.pushToast('error', `Chưa lưu: không kiểm tra được file đích (${(err as Error).message})`);
      return false;
    }
    if (onDisk !== null) {
      const isCurrentFile = currentFilePath !== null && samePath(targetPath, currentFilePath);
      const question = !isCurrentFile
        ? `File ${filename} đã tồn tại trong ${targetDir}. Ghi đè?`
        : onDisk.replace(/^\uFEFF/, '') !== currentFileText
          ? `${filename} trên đĩa đã bị thay đổi từ lúc bạn mở (SVN update hoặc người khác sửa). Ghi đè bản đó?`
          : null;
      if (question && !window.confirm(question)) return false;
    }

    const res = await writeLevelFileText(targetDir, filename, json);
    if (!res.ok) {
      editor.pushToast('error', `Lưu thất bại: ${res.error ?? 'Unknown error'}`);
      return false;
    }
    editor.markSaved();
    currentFileText = json;
    set({ currentFilePath: res.fullPath ?? currentFilePath });
    await get().refreshCatalog();
    await get().persistSettings();
    editor.pushToast('success', `Đã lưu ${filename} → ${targetDir}`);
    return true;
  },

  persistSettings: async () => {
    const { readDir, exportDir, sameAsRead } = get();
    const editor = useEditorStore.getState();
    await saveUserSettings({
      readDir,
      exportDir,
      sameAsRead,
      lastLevelId: editor.level.LevelId,
      showIds: editor.showIds,
      showCoords: editor.showCoords,
      showOverlays: editor.showOverlays,
      showKeyLinks: editor.showKeyLinks,
    });
  },

  resetAllSettings: async () => {
    await deleteUserSettings();
    set({
      readDir: '',
      exportDir: '',
      sameAsRead: true,
      files: [],
      currentFilePath: null,
      error: null,
      needsReconnect: false,
    });
    useEditorStore.getState().setDisplayFlags({
      showIds: true,
      showCoords: true,
      showOverlays: true,
      showKeyLinks: true,
    });
  },
}));
