import React, { useState } from 'react';
import {
  FolderInput,
  FolderOutput,
  ExternalLink,
  Plus,
  Copy,
  Check,
  Trash2,
  RefreshCw,
  X,
} from 'lucide-react';
import { IS_WEB, isAbsoluteDiskPath, openFolderInExplorer } from '@/core/settings/UserSettings';
import { addWave, deleteWave, duplicateWave } from '@/core/operations/LevelOperations';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

export const PathBar: React.FC = React.memo(() => {
  const level = useEditorStore((s) => s.level);
  const activeWaveIndex = useEditorStore((s) => s.activeWaveIndex);
  const setActiveWaveIndex = useEditorStore((s) => s.setActiveWaveIndex);
  const commitLevel = useEditorStore((s) => s.commitLevel);
  const setActiveModal = useEditorStore((s) => s.setActiveModal);
  const pushToast = useEditorStore((s) => s.pushToast);

  const readDir = useWorkspaceStore((s) => s.readDir);
  const exportDir = useWorkspaceStore((s) => s.exportDir);
  const sameAsRead = useWorkspaceStore((s) => s.sameAsRead);
  const filesCount = useWorkspaceStore((s) => s.files.length);
  const isPickingFolder = useWorkspaceStore((s) => s.isPickingFolder);
  const error = useWorkspaceStore((s) => s.error);
  const needsReconnect = useWorkspaceStore((s) => s.needsReconnect);
  const reconnectFolders = useWorkspaceStore((s) => s.reconnectFolders);

  const setReadDir = useWorkspaceStore((s) => s.setReadDir);
  const setExportDir = useWorkspaceStore((s) => s.setExportDir);
  const setSameAsRead = useWorkspaceStore((s) => s.setSameAsRead);
  const disconnectReadFolder = useWorkspaceStore((s) => s.disconnectReadFolder);
  const disconnectExportFolder = useWorkspaceStore((s) => s.disconnectExportFolder);
  const browseReadFolder = useWorkspaceStore((s) => s.browseReadFolder);
  const browseExportFolder = useWorkspaceStore((s) => s.browseExportFolder);
  const applyReadPath = useWorkspaceStore((s) => s.applyReadPath);
  const applyExportPath = useWorkspaceStore((s) => s.applyExportPath);
  const refreshCatalog = useWorkspaceStore((s) => s.refreshCatalog);

  const [copiedTarget, setCopiedTarget] = useState<'read' | 'export' | null>(null);

  const effExportDir = sameAsRead ? readDir : exportDir;

  const handleCopy = async (target: 'read' | 'export', dir: string) => {
    if (!dir.trim()) return;
    await navigator.clipboard.writeText(dir);
    setCopiedTarget(target);
    pushToast('info', `Đã copy đường dẫn ${target === 'read' ? 'Read' : 'Export'}`);
    window.setTimeout(() => setCopiedTarget((cur) => (cur === target ? null : cur)), 1500);
  };

  const handleOpenFolder = async (dir: string) => {
    if (!dir.trim()) return;
    const ok = await openFolderInExplorer(dir);
    if (!ok) pushToast('warning', 'Không mở được thư mục (cần đường dẫn đầy đủ trên máy)');
  };

  const handleBrowseRead = async () => {
    const ok = await browseReadFolder();
    if (!ok) return;
    const count = useWorkspaceStore.getState().files.length;
    pushToast('success', `Đã kết nối Read folder (${count} level)`);
  };

  const handleBrowseExport = async () => {
    const ok = await browseExportFolder();
    if (ok) pushToast('success', 'Đã cập nhật Export folder');
  };

  const handleCommitReadInput = async () => {
    const list = await applyReadPath();
    const err = useWorkspaceStore.getState().error;
    if (err) pushToast('error', err);
    else pushToast('success', `Đã quét ${list.length} level từ Read folder`);
  };

  const handleCommitExportInput = async () => {
    const ok = await applyExportPath();
    if (ok) pushToast('success', 'Đã lưu đường dẫn Export folder');
    else pushToast('warning', 'Cần đường dẫn đầy đủ (VD: D:\\Projects\\...\\Levels)');
  };

  const handleRescan = async () => {
    const list = await refreshCatalog();
    const err = useWorkspaceStore.getState().error;
    if (err) pushToast('error', err);
    else pushToast('info', `Đã quét lại thư mục (${list.length} level)`);
  };

  return (
    <div
      className="glass-panel flex shrink-0 items-center gap-2.5 overflow-x-auto px-3 text-xs"
      style={{ height: 'var(--pathbar-h)', borderRadius: '13px' }}
    >
      {/* Read Folder Cluster */}
      <div className="flex min-w-[260px] flex-1 items-center gap-1.5">
        <button
          type="button"
          onClick={() => setActiveModal('folders')}
          title="Mở cửa sổ cấu hình thư mục Read / Export"
          className="ios-btn flex h-8 shrink-0 items-center gap-1.5 rounded-[9px] px-2.5 text-[12px] font-semibold"
        >
          <FolderInput className="h-4 w-4 text-[#0A84FF]" />
          <span>Folders</span>
        </button>

        <span className="shrink-0 text-[11px] font-medium text-[#7F8699]">Read</span>

        <div
          className="inset-track flex h-8 min-w-0 flex-1 items-center gap-1 rounded-[9px] px-2.5"
          style={{ borderColor: error ? 'var(--sem-error)' : undefined }}
        >
          <input
            type="text"
            value={readDir}
            readOnly={IS_WEB}
            onChange={(e) => setReadDir(e.target.value)}
            onKeyDown={(e) => {
              if (!IS_WEB && e.key === 'Enter') void handleCommitReadInput();
            }}
            placeholder={IS_WEB ? 'Bấm Browse để chọn thư mục Levels...' : 'Chọn hoặc dán đường dẫn thư mục Levels...'}
            title={readDir || 'Chưa chọn thư mục Read'}
            className="min-w-0 flex-1 bg-transparent font-mono-num text-[11.5px] text-white outline-none placeholder:text-[#6E7689]"
          />
          {readDir && (
            <>
              <button
                type="button"
                onClick={() => void handleCopy('read', readDir)}
                title="Copy đường dẫn Read"
                className="rounded p-1 text-[#7F8699] hover:bg-white/10 hover:text-white"
              >
                {copiedTarget === 'read' ? (
                  <Check className="h-3.5 w-3.5 text-[#30D158]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
              {!IS_WEB && isAbsoluteDiskPath(readDir) && (
                <button
                  type="button"
                  onClick={() => void handleOpenFolder(readDir)}
                  title="Mở thư mục Read trong Explorer"
                  className="rounded p-1 text-[#7F8699] hover:bg-white/10 hover:text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => void disconnectReadFolder()}
                title="Ngắt kết nối thư mục Read"
                className="rounded p-1 text-[#7F8699] hover:bg-white/10 hover:text-[#FF6961]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>

        {needsReconnect && (
          <button
            type="button"
            onClick={() => void reconnectFolders()}
            title="Trình duyệt cần bạn xác nhận lại quyền truy cập thư mục đã lưu"
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-[9px] px-3 text-[12px] font-semibold text-white"
            style={{ background: 'linear-gradient(180deg, #2494FF 0%, #0A84FF 100%)' }}
          >
            <FolderInput className="h-4 w-4" />
            <span>Mở lại thư mục</span>
          </button>
        )}

        <button
          type="button"
          disabled={isPickingFolder}
          onClick={() => void handleBrowseRead()}
          className="ios-btn h-8 shrink-0 rounded-[9px] px-3 text-[12px] font-medium disabled:opacity-50"
        >
          Browse
        </button>

        <button
          type="button"
          onClick={() => void handleRescan()}
          title="Quét lại danh sách Level_*.json"
          className="ios-btn-ghost flex h-8 shrink-0 items-center gap-1.5 rounded-[9px] px-2 text-[11.5px]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span className="font-mono-num font-semibold text-[#7CC0FF]">{filesCount}</span>
        </button>
      </div>

      <div className="h-4 w-px shrink-0 bg-white/12" />

      {/* Export Folder Cluster */}
      <div className="flex min-w-[260px] flex-1 items-center gap-1.5">
        <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#7F8699]">
          <FolderOutput className="h-3.5 w-3.5 text-[#30D158]" />
          <span>Export</span>
        </span>

        <div
          className="inset-track flex h-8 min-w-0 flex-1 items-center gap-1 rounded-[9px] px-2.5"
          style={{ opacity: sameAsRead ? 0.65 : 1 }}
        >
          <input
            type="text"
            value={effExportDir}
            readOnly={IS_WEB}
            disabled={sameAsRead}
            onChange={(e) => setExportDir(e.target.value)}
            onKeyDown={(e) => {
              if (!IS_WEB && e.key === 'Enter') void handleCommitExportInput();
            }}
            placeholder={IS_WEB ? 'Bấm Browse để chọn thư mục Export...' : 'Chọn hoặc dán đường dẫn Export...'}
            title={effExportDir || 'Chưa chọn thư mục Export'}
            className="min-w-0 flex-1 bg-transparent font-mono-num text-[11.5px] text-white outline-none placeholder:text-[#6E7689]"
          />
          {effExportDir && (
            <>
              <button
                type="button"
                onClick={() => void handleCopy('export', effExportDir)}
                title="Copy đường dẫn Export"
                className="rounded p-1 text-[#7F8699] hover:bg-white/10 hover:text-white"
              >
                {copiedTarget === 'export' ? (
                  <Check className="h-3.5 w-3.5 text-[#30D158]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
              {!IS_WEB && isAbsoluteDiskPath(effExportDir) && (
                <button
                  type="button"
                  onClick={() => void handleOpenFolder(effExportDir)}
                  title="Mở thư mục Export trong Explorer"
                  className="rounded p-1 text-[#7F8699] hover:bg-white/10 hover:text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )}
          {!sameAsRead && exportDir && (
            <button
              type="button"
              onClick={() => void disconnectExportFolder()}
              title="Ngắt kết nối thư mục Export"
              className="rounded p-1 text-[#7F8699] hover:bg-white/10 hover:text-[#FF6961]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={isPickingFolder}
          onClick={() => void handleBrowseExport()}
          className="ios-btn h-8 shrink-0 rounded-[9px] px-3 text-[12px] font-medium disabled:opacity-50"
        >
          Browse
        </button>

        <label className="flex shrink-0 cursor-pointer select-none items-center gap-1.5 text-[11px] text-[#A1A8B8]">
          <input
            type="checkbox"
            checked={sameAsRead}
            onChange={(e) => void setSameAsRead(e.target.checked)}
          />
          <span>Same as read</span>
        </label>
      </div>

      <div className="h-4 w-px shrink-0 bg-white/12" />

      {/* Right: Multi-Wave Segmented Control */}
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="hidden text-[10px] font-semibold uppercase tracking-wider text-[#7F8699] 2xl:inline">
          Waves
        </span>
        <div className="inset-track flex items-center gap-0.5 rounded-[9px] p-0.5">
          {level.DataWaves.map((_, idx) => {
            const active = idx === activeWaveIndex;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveWaveIndex(idx)}
                className="rounded-[7px] px-2.5 py-0.5 font-mono-num text-[11px] font-semibold"
                style={
                  active
                    ? {
                        background: 'linear-gradient(180deg, #2494FF 0%, #0A84FF 100%)',
                        color: '#FFFFFF',
                        boxShadow: '0 1px 4px rgba(10,132,255,0.4)',
                      }
                    : { color: 'var(--text-secondary)' }
                }
              >
                W{idx + 1}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            const next = addWave(level);
            commitLevel(next);
            setActiveWaveIndex(next.DataWaves.length - 1);
            pushToast('info', `Đã thêm Wave ${next.DataWaves.length}`);
          }}
          title="Thêm Wave mới"
          className="ios-btn flex h-8 w-8 items-center justify-center rounded-[9px]"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            const next = duplicateWave(level, activeWaveIndex);
            commitLevel(next);
            setActiveWaveIndex(activeWaveIndex + 1);
            pushToast('info', `Đã nhân bản Wave ${activeWaveIndex + 1}`);
          }}
          title="Nhân bản Wave hiện tại"
          className="ios-btn flex h-8 w-8 items-center justify-center rounded-[9px]"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
        {level.DataWaves.length > 1 && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm(`Xoá Wave ${activeWaveIndex + 1}?`)) {
                commitLevel(deleteWave(level, activeWaveIndex));
              }
            }}
            title="Xoá Wave hiện tại"
            className="ios-btn-ghost flex h-8 w-8 items-center justify-center rounded-[9px] text-[#FF453A] hover:bg-[#FF453A]/15"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
});
