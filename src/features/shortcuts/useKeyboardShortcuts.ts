import { useEffect } from 'react';
import { rotateDirectionCW } from '@/core/constants/blockShapes';
import { deleteBlocks, eraseAt, findCellOwner, moveObjects, rotateBlockAt, updateBlocks } from '@/core/operations/LevelOperations';
import { MechanicObject } from '@/core/level/DataLevel';
import { convertDataBlockInfo } from '@/core/level/DataLevelConvert';
import { FIT_BOARD_EVENT } from '@/features/canvas/BoardCanvas';
import { brushFromBlock, useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

/** Number keys pick a mechanic to paint. */
export const QUICK_BRUSHES: readonly MechanicObject[] = [
  MechanicObject.Empty,
  MechanicObject.Block,
  MechanicObject.Ice,
  MechanicObject.TwoLayer,
  MechanicObject.AxisBlock,
  MechanicObject.Hidden,
  MechanicObject.Bomb,
  MechanicObject.GlassPipe,
  MechanicObject.Pipe,
  MechanicObject.StaticRock,
];

type Editor = ReturnType<typeof useEditorStore.getState>;

/** Origins of the selected blocks: the multi-selection, or the one block under the selected cell. */
function selectedBlocks(editor: Editor): Array<{ x: number; y: number; id: number }> {
  const wave = editor.level.DataWaves[editor.activeWaveIndex];
  if (!wave) return [];
  if (editor.selectedBlockIds.length > 1) {
    return wave.DataMapTanks.flatMap((row, y) =>
      row.Values.flatMap((v, x) => {
        const info = convertDataBlockInfo(v);
        return info && editor.selectedBlockIds.includes(info.ID) ? [{ x, y, id: info.ID }] : [];
      }),
    );
  }
  const target = editor.selectedTarget;
  const owner = target?.kind === 'cell' ? findCellOwner(wave, target.x, target.y) : null;
  return owner?.kind === 'block' ? [{ x: owner.originX, y: owner.originY, id: owner.info.ID }] : [];
}

/** Hidden ↔ plain block for the selection; other mechanics are left alone. */
function toggleHidden(editor: Editor): void {
  const wave = editor.level.DataWaves[editor.activeWaveIndex];
  const ids = selectedBlocks(editor)
    .filter(({ x, y }) => {
      const type = convertDataBlockInfo(wave.DataMapTanks[y].Values[x])?.Type;
      return type === MechanicObject.Block || type === MechanicObject.Hidden;
    })
    .map((b) => b.id);
  if (ids.length === 0) {
    editor.pushToast('info', 'H chỉ đổi qua lại giữa Block thường và Hidden');
    return;
  }
  editor.commitLevel(
    updateBlocks(editor.level, editor.activeWaveIndex, ids, (info) =>
      info.Type === MechanicObject.Block
        ? { ...info, Type: MechanicObject.Hidden, Hidden: editor.brush.turns }
        : { ...info, Type: MechanicObject.Block, Hidden: 0 },
    ),
  );
}

export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const editor = useEditorStore.getState();
      const ws = useWorkspaceStore.getState();

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void ws.saveCurrentLevel();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        editor.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        editor.redo();
        return;
      }

      if (editor.activeModal) return;

      // Esc: drop held piece & return to Select mode
      if (e.key === 'Escape') {
        editor.setToolMode('select');
        editor.clearSelectedBlockIds();
        return;
      }

      // Ctrl+C: copy selected block into Brush and hold it ready to place
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        if (editor.selectedTarget?.kind === 'cell') {
          const wave = editor.level.DataWaves[editor.activeWaveIndex];
          const owner = wave ? findCellOwner(wave, editor.selectedTarget.x, editor.selectedTarget.y) : null;
          if (owner?.kind === 'block') {
            e.preventDefault();
            editor.patchBrush(brushFromBlock(owner.info, editor.brush));
            editor.setToolMode('paint');
            editor.pushToast('info', `Đã copy khối #${owner.info.ID} — di chuột lên bàn để đặt`);
          }
        }
        return;
      }

      // Arrow keys: nudge the selection 1 cell, trading places with what is in the way
      const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      const dy = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0; // Y up!
      if (dx !== 0 || dy !== 0) {
        const target = editor.selectedTarget;
        const blocks = selectedBlocks(editor);
        const cells = blocks.length > 0 ? blocks : target?.kind === 'cell' ? [target] : [];
        if (cells.length === 0) return;
        e.preventDefault();
        const moved = moveObjects(editor.level, editor.activeWaveIndex, cells, dx, dy);
        if (moved && moved.level !== editor.level) {
          editor.commitLevel(moved.level);
          if (target?.kind === 'cell') {
            editor.setSelectedTarget({ kind: 'cell', x: target.x + moved.dx, y: target.y + moved.dy });
          }
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (/^[0-9]$/.test(k)) {
        editor.patchBrush({ mechanic: QUICK_BRUSHES[Number(k)] });
        editor.setToolMode('paint');
      } else if (k === 'f') window.dispatchEvent(new Event(FIT_BOARD_EVENT));
      else if (k === 'h') toggleHidden(editor);
      else if (k === 'v') editor.setToolMode('select');
      else if (k === 'w') editor.setToolMode('wall');
      else if (k === 'b') editor.setToolMode('paint');
      else if (k === 'e') editor.setToolMode('erase');
      else if (k === 'i') editor.setToolMode('eyedropper');
      else if (k === 'c') editor.setToolMode('connect');
      else if (k === 'r') {
        if (editor.toolMode === 'select' && editor.selectedTarget?.kind === 'cell') {
          const rotated = rotateBlockAt(
            editor.level,
            editor.activeWaveIndex,
            editor.selectedTarget.x,
            editor.selectedTarget.y,
          );
          if (rotated) {
            editor.commitLevel(rotated);
            return;
          }
        }
        editor.patchBrush({ direction: rotateDirectionCW(editor.brush.direction) });
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (editor.selectedBlockIds.length > 1) {
          editor.commitLevel(deleteBlocks(editor.level, editor.activeWaveIndex, editor.selectedBlockIds));
          editor.clearSelectedBlockIds();
        } else if (editor.selectedTarget?.kind === 'cell') {
          editor.commitLevel(
            eraseAt(editor.level, editor.activeWaveIndex, editor.selectedTarget.x, editor.selectedTarget.y),
          );
          editor.setSelectedTarget(null);
        }
      } else if (e.key === '[') {
        const idx = ws.files.findIndex((f) => f.levelId === editor.level.LevelId);
        if (idx > 0) void ws.openLevelFile(ws.files[idx - 1]);
      } else if (e.key === ']') {
        const idx = ws.files.findIndex((f) => f.levelId === editor.level.LevelId);
        if (idx >= 0 && idx < ws.files.length - 1) void ws.openLevelFile(ws.files[idx + 1]);
      } else if (e.key === 'F1' || e.key === '?') {
        e.preventDefault();
        editor.setActiveModal('shortcuts');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
