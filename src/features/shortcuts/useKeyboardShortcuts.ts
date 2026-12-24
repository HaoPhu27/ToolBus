import { useEffect } from 'react';
import { rotateDirectionCW } from '@/core/constants/blockShapes';
import { eraseAt, findCellOwner, moveBlock, rotateBlockAt } from '@/core/operations/LevelOperations';
import { brushFromBlock, useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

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

      // Arrow keys: nudge selected block 1 cell
      if (
        (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
        editor.selectedTarget?.kind === 'cell'
      ) {
        const wave = editor.level.DataWaves[editor.activeWaveIndex];
        const owner = wave ? findCellOwner(wave, editor.selectedTarget.x, editor.selectedTarget.y) : null;
        if (owner?.kind === 'block') {
          e.preventDefault();
          const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          const dy = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0; // Y up!
          const moved = moveBlock(
            editor.level,
            editor.activeWaveIndex,
            owner.originX,
            owner.originY,
            owner.originX + dx,
            owner.originY + dy,
          );
          if (moved) {
            editor.commitLevel(moved);
            editor.setSelectedTarget({ kind: 'cell', x: owner.originX + dx, y: owner.originY + dy });
          }
          return;
        }
      }

      const k = e.key.toLowerCase();
      if (k === 'v') editor.setToolMode('select');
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
        if (editor.selectedTarget?.kind === 'cell') {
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
