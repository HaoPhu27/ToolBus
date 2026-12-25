import React, { useEffect, useRef } from 'react';
import { ToastHost } from '@/components/ToastHost';
import { BatchModal } from '@/features/batch/BatchModal';
import { BusQueueStrip } from '@/features/busbar/BusQueueStrip';
import { BoardCanvas } from '@/features/canvas/BoardCanvas';
import { ColorPanel } from '@/features/inspector/ColorPanel';
import { LevelDetailsModal } from '@/features/inspector/LevelDetailsModal';
import { ToolPalette } from '@/features/palette/ToolPalette';
import { PlaytestModal } from '@/features/playtest/PlaytestModal';
import { ShortcutFooterBar } from '@/features/shortcuts/ShortcutFooterBar';
import { ShortcutsModal } from '@/features/shortcuts/ShortcutsModal';
import { useKeyboardShortcuts } from '@/features/shortcuts/useKeyboardShortcuts';
import { SolverModal } from '@/features/solver/SolverModal';
import { FolderSetupModal } from '@/features/toolbar/FolderSetupModal';
import { JsonBase64Modal } from '@/features/toolbar/JsonBase64Modal';
import { NewLevelModal } from '@/features/toolbar/NewLevelModal';
import { PathBar } from '@/features/toolbar/PathBar';
import { SettingsModal } from '@/features/toolbar/SettingsModal';
import { ToolsModal } from '@/features/toolbar/ToolsModal';
import { TopToolbar } from '@/features/toolbar/TopToolbar';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

export const App: React.FC = () => {
  const activeModal = useEditorStore((s) => s.activeModal);
  const setActiveModal = useEditorStore((s) => s.setActiveModal);
  const isDirty = useEditorStore((s) => s.isDirty);
  const initWorkspace = useWorkspaceStore((s) => s.initWorkspace);
  const initialized = useWorkspaceStore((s) => s.initialized);
  const readDir = useWorkspaceStore((s) => s.readDir);
  const didPromptFolderRef = useRef(false);

  useKeyboardShortcuts();

  useEffect(() => {
    void initWorkspace();
  }, [initWorkspace]);

  useEffect(() => {
    if (initialized && !readDir && !didPromptFolderRef.current) {
      didPromptFolderRef.current = true;
      setActiveModal('folders');
    }
  }, [initialized, readDir, setActiveModal]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const closeModal = () => setActiveModal(null);

  return (
    <div className="studio-backdrop flex h-full w-full flex-col gap-2 p-2 overflow-hidden">
      <TopToolbar />
      <PathBar />

      <main className="flex min-h-0 flex-1 gap-2.5 overflow-hidden">
        <ToolPalette />
        {/* Bus queue on the left, board on the right; stacked when there is no room side by side */}
        <div className="@container min-w-0 flex-1">
          <div className="flex h-full flex-col-reverse gap-2.5 @min-[440px]:flex-row">
            <BusQueueStrip />
            <BoardCanvas />
          </div>
        </div>
        <ColorPanel />
      </main>

      <ShortcutFooterBar />
      <ToastHost />

      {/* Lazy-mounted modals so closed modals hold zero subscriptions */}
      {activeModal === 'folders' && <FolderSetupModal onClose={closeModal} />}
      {activeModal === 'details' && <LevelDetailsModal onClose={closeModal} />}
      {activeModal === 'settings' && <SettingsModal onClose={closeModal} />}
      {activeModal === 'newLevel' && <NewLevelModal onClose={closeModal} />}
      {activeModal === 'tools' && <ToolsModal onClose={closeModal} />}
      {activeModal === 'jsonBase64' && <JsonBase64Modal onClose={closeModal} />}
      {activeModal === 'batch' && <BatchModal onClose={closeModal} />}
      {activeModal === 'solver' && <SolverModal onClose={closeModal} />}
      {activeModal === 'playtest' && <PlaytestModal onClose={closeModal} />}
      {activeModal === 'shortcuts' && <ShortcutsModal onClose={closeModal} />}
    </div>
  );
};

export default App;
