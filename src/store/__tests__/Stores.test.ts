import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultBlockInfo, createEmptyLevel, MechanicObject } from '@/core/level/DataLevel';
import { toJson } from '@/core/level/DataLevelIO';
import { addBus, eraseAt, placeBlock } from '@/core/operations/LevelOperations';
import { brushFromBlock, useEditorStore } from '../useEditorStore';
import { useWorkspaceStore } from '../useWorkspaceStore';

const DIR = 'D:/Levels';
const FILE = 'D:\\Levels\\Level_5.json';
let disk: Map<string, string>;
const confirm = vi.fn();

function validLevel(id: number) {
  let lvl = createEmptyLevel(id, 4, 4);
  for (const x of [0, 2]) lvl = placeBlock(lvl, 0, x, 0, { Type: MechanicObject.Block, IDColor: 3 }).level;
  return addBus(lvl, 0, 3, 2);
}

beforeEach(() => {
  disk = new Map();
  confirm.mockReset().mockReturnValue(false);
  vi.stubGlobal('window', { confirm });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/fs/read')) {
      const text = disk.get(decodeURIComponent(url.split('file=')[1]).replace(/\\/g, '/'));
      return text === undefined ? new Response('{}', { status: 404 }) : new Response(text);
    }
    if (url === '/api/fs/write') {
      const { filename, content } = JSON.parse(String(init?.body));
      disk.set(`${DIR}/${filename}`, content);
      return Response.json({ ok: true, fullPath: `D:\\Levels\\${filename}` });
    }
    return Response.json({ ok: true, files: [] });
  });
  useWorkspaceStore.setState({ readDir: DIR, exportDir: DIR, sameAsRead: true, files: [], currentFilePath: null });
  useEditorStore.getState().loadLevel(validLevel(5));
});

describe('saving never overwrites silently', () => {
  const save = () => useWorkspaceStore.getState().saveCurrentLevel();

  it('asks before a new level replaces an existing file', async () => {
    disk.set(`${DIR}/Level_5.json`, 'other level');
    expect(await save()).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(disk.get(`${DIR}/Level_5.json`)).toBe('other level');
  });

  it('saves the opened file without asking, unless it changed on disk', async () => {
    disk.set(`${DIR}/Level_5.json`, toJson(validLevel(5), true));
    await useWorkspaceStore.getState().openLevelFile({ filename: 'Level_5.json', fullPath: FILE, levelId: 5 } as never);
    expect(await save()).toBe(true);
    expect(await save()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();

    disk.set(`${DIR}/Level_5.json`, 'edited by a teammate');
    expect(await save()).toBe(false);
    expect(disk.get(`${DIR}/Level_5.json`)).toBe('edited by a teammate');
  });
});

describe('editor state', () => {
  it('ignores erasing an empty cell and is clean again after undoing back to the saved level', () => {
    const { level } = useEditorStore.getState();
    expect(eraseAt(level, 0, 3, 3)).toBe(level);
    useEditorStore.getState().commitLevel(eraseAt(level, 0, 0, 0));
    expect(useEditorStore.getState().isDirty).toBe(true);
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().isDirty).toBe(false);
  });

  it('keeps the brush color when picking a Stone and copies every parameter', () => {
    const { brush } = useEditorStore.getState();
    const stone = createDefaultBlockInfo({ Type: MechanicObject.Stone, IDColor: 0 });
    expect(brushFromBlock(stone, brush).colorId).toBe(brush.colorId);
    const bomb = createDefaultBlockInfo({ Type: MechanicObject.Bomb, IDColor: 3, Bomb: 7 });
    expect(brushFromBlock(bomb, brush).turns).toBe(7);
  });
});
