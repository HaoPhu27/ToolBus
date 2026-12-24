import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderInput,
  FolderOpen,
  FolderOutput,
  RefreshCw,
  Save,
} from 'lucide-react';
import { Modal } from '@/components/Modal';
import {
  IS_WEB,
  isAbsoluteDiskPath,
  openFolderInExplorer,
} from '@/core/settings/UserSettings';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

export const FolderSetupModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const readDir = useWorkspaceStore((s) => s.readDir);
  const exportDir = useWorkspaceStore((s) => s.exportDir);
  const sameAsRead = useWorkspaceStore((s) => s.sameAsRead);
  const files = useWorkspaceStore((s) => s.files);
  const isPickingFolder = useWorkspaceStore((s) => s.isPickingFolder);
  const error = useWorkspaceStore((s) => s.error);

  const browseReadFolder = useWorkspaceStore((s) => s.browseReadFolder);
  const browseExportFolder = useWorkspaceStore((s) => s.browseExportFolder);
  const applyReadPath = useWorkspaceStore((s) => s.applyReadPath);
  const applyExportPath = useWorkspaceStore((s) => s.applyExportPath);
  const setSameAsRead = useWorkspaceStore((s) => s.setSameAsRead);
  const disconnectReadFolder = useWorkspaceStore((s) => s.disconnectReadFolder);
  const disconnectExportFolder = useWorkspaceStore((s) => s.disconnectExportFolder);
  const refreshCatalog = useWorkspaceStore((s) => s.refreshCatalog);
  const pushToast = useEditorStore((s) => s.pushToast);

  const [manualRead, setManualRead] = useState(readDir);
  const [manualExport, setManualExport] = useState(exportDir);
  const [copiedTarget, setCopiedTarget] = useState<'read' | 'export' | null>(null);

  useEffect(() => {
    setManualRead(readDir);
  }, [readDir]);

  useEffect(() => {
    setManualExport(exportDir);
  }, [exportDir]);

  const readConnected = isAbsoluteDiskPath(readDir) && !error;
  const effExportDir = sameAsRead ? readDir : exportDir;
  const exportConnected = sameAsRead ? readConnected : isAbsoluteDiskPath(effExportDir);
  const bothReady = readConnected && exportConnected;

  const handleCopy = async (target: 'read' | 'export', text: string) => {
    if (!text.trim()) return;
    await navigator.clipboard.writeText(text);
    setCopiedTarget(target);
    pushToast('success', `Đã copy đường dẫn ${target === 'read' ? 'Read' : 'Export'}`);
    window.setTimeout(() => setCopiedTarget((cur) => (cur === target ? null : cur)), 1600);
  };

  const handleOpenFolder = async (dir: string) => {
    const ok = await openFolderInExplorer(dir);
    if (!ok) pushToast('warning', 'Không mở được thư mục trong Explorer');
  };

  const handlePickRead = async () => {
    const ok = await browseReadFolder();
    if (!ok) return;
    const count = useWorkspaceStore.getState().files.length;
    pushToast('success', `Đã chọn Read folder (${count} level)`);
  };

  const handlePickExport = async () => {
    const ok = await browseExportFolder();
    if (ok) pushToast('success', 'Đã chọn Export folder');
  };

  const handleApplyRead = async () => {
    const list = await applyReadPath(manualRead);
    const err = useWorkspaceStore.getState().error;
    if (err) pushToast('error', err);
    else pushToast('success', `Đã kết nối Read folder (${list.length} level)`);
  };

  const handleApplyExport = async () => {
    const ok = await applyExportPath(manualExport);
    if (ok) pushToast('success', 'Đã kết nối Export folder');
    else pushToast('warning', 'Vui lòng dán đường dẫn đầy đủ (VD: D:\\Projects\\...\\Levels)');
  };

  return (
    <Modal
      title="Cấu hình thư mục Level (Read / Export)"
      subtitle={
        IS_WEB
          ? 'Chọn thư mục đọc & xuất Level_{id}.json. Trình duyệt này sẽ nhớ thư mục cho lần mở sau.'
          : 'Chọn thư mục đọc & xuất Level_{id}.json bằng hộp thoại Windows Explorer và tự động lưu tại ~/.buspop-tool.settings.json'
      }
      onClose={onClose}
      widthClass="max-w-xl"
    >
      <div className="space-y-4">
        {!bothReady && (
          <div
            className="flex items-center gap-2.5 rounded-[10px] px-3.5 py-2.5 text-[12px]"
            style={{
              backgroundColor: 'var(--sem-warn-bg)',
              border: '1px solid rgba(255, 159, 10, 0.4)',
              color: '#FFC466',
            }}
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Hãy chọn đủ thư mục Read và Export để lưu/đọc trực tiếp lên máy.</span>
          </div>
        )}

        {/* Card 1: Read Folder */}
        <section
          className="space-y-3 rounded-[12px] p-3.5"
          style={{
            backgroundColor: 'var(--bg-raised)',
            border: '1px solid var(--border-default)',
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <FolderInput className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#0A84FF]" />
              <div>
                <div className="text-[13px] font-semibold text-white">Read folder (Thư mục đọc Levels)</div>
                <div className="text-[11.5px] text-[#7F8699]">
                  Quét toàn bộ <code className="font-mono-num text-[#C4C9D6]">Level_*.json</code> trong thư mục này.
                </div>
              </div>
            </div>
            {readConnected && (
              <span
                className="flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ backgroundColor: 'var(--sem-ok-bg)', color: '#5EE883' }}
              >
                <CheckCircle2 className="h-3 w-3" />
                <span>Connected</span>
              </span>
            )}
          </div>

          {!readConnected ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handlePickRead()}
                disabled={isPickingFolder}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-[10px] text-[13px] font-semibold disabled:opacity-60"
                style={{
                  backgroundColor: 'rgba(10, 132, 255, 0.16)',
                  border: '1px solid rgba(10, 132, 255, 0.45)',
                  color: '#64D2FF',
                }}
              >
                <FolderOpen className="h-4 w-4" />
                <span>{isPickingFolder ? 'Đang mở Explorer…' : 'Chọn Read folder…'}</span>
              </button>
              {!IS_WEB && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={manualRead}
                    onChange={(e) => setManualRead(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleApplyRead();
                    }}
                    placeholder="Hoặc dán đường dẫn đầy đủ (VD: D:\Projects\...\Levels)"
                    className="h-9 min-w-0 flex-1 rounded-[8px] px-2.5 font-mono-num text-[11.5px] text-white outline-none"
                    style={{
                      backgroundColor: 'var(--bg-inset)',
                      border: error ? '1px solid var(--sem-error)' : '1px solid var(--border-default)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => void handleApplyRead()}
                    className="ios-btn h-9 shrink-0 rounded-[8px] px-3 text-[12px] font-medium"
                  >
                    Áp dụng
                  </button>
                </div>
              )}
              {error && <div className="text-[11px] text-[#FF6961]">{error}</div>}
            </div>
          ) : (
            <div
              className="space-y-2 rounded-[10px] px-3 py-2.5"
              style={{
                backgroundColor: 'var(--bg-inset)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="select-all break-all font-mono-num text-[12px] font-semibold text-white">
                {readDir}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono-num text-[11px] text-[#7F8699]">
                  Tìm thấy {files.length} file Level_*.json
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy('read', readDir)}
                    className="ios-btn-ghost flex h-8 items-center gap-1 rounded-[7px] px-2 text-[11px]"
                  >
                    {copiedTarget === 'read' ? (
                      <Check className="h-3.5 w-3.5 text-[#30D158]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedTarget === 'read' ? 'Copied' : 'Copy'}</span>
                  </button>
                  {!IS_WEB && (
                    <button
                      type="button"
                      onClick={() => void handleOpenFolder(readDir)}
                      title="Mở trong Explorer"
                      className="ios-btn-ghost flex h-8 w-8 items-center justify-center rounded-[7px]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void refreshCatalog()}
                    title="Quét lại thư mục"
                    className="ios-btn-ghost flex h-8 w-8 items-center justify-center rounded-[7px]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePickRead()}
                    disabled={isPickingFolder}
                    className="ios-btn h-8 rounded-[7px] px-2.5 text-[11.5px] font-medium disabled:opacity-50"
                  >
                    Đổi
                  </button>
                  <button
                    type="button"
                    onClick={() => void disconnectReadFolder()}
                    className="h-8 rounded-[7px] px-2.5 text-[11.5px] font-medium"
                    style={{
                      backgroundColor: 'var(--sem-error-bg)',
                      border: '1px solid rgba(255, 69, 58, 0.35)',
                      color: '#FF6961',
                    }}
                  >
                    Ngắt
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Card 2: Export Folder */}
        <section
          className="space-y-3 rounded-[12px] p-3.5"
          style={{
            backgroundColor: 'var(--bg-raised)',
            border: '1px solid var(--border-default)',
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <FolderOutput className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#30D158]" />
              <div>
                <div className="text-[13px] font-semibold text-white">Export folder (Thư mục lưu)</div>
                <div className="text-[11.5px] text-[#7F8699]">
                  Bấm <code className="font-mono-num text-[#C4C9D6]">Ctrl+S</code> sẽ ghi thẳng file <code className="font-mono-num text-[#C4C9D6]">Level_{'{id}'}.json</code> vào đây.
                </div>
              </div>
            </div>
            {exportConnected && (
              <span
                className="flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ backgroundColor: 'var(--sem-ok-bg)', color: '#5EE883' }}
              >
                <CheckCircle2 className="h-3 w-3" />
                <span>Connected</span>
              </span>
            )}
          </div>

          {!exportConnected ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handlePickExport()}
                disabled={isPickingFolder}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-[10px] text-[13px] font-semibold disabled:opacity-60"
                style={{
                  backgroundColor: 'rgba(48, 209, 88, 0.14)',
                  border: '1px solid rgba(48, 209, 88, 0.42)',
                  color: '#5EE883',
                }}
              >
                <Save className="h-4 w-4" />
                <span>{isPickingFolder ? 'Đang mở Explorer…' : 'Chọn Export folder…'}</span>
              </button>
              {!IS_WEB && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={manualExport}
                    onChange={(e) => setManualExport(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleApplyExport();
                    }}
                    placeholder="Hoặc dán đường dẫn đầy đủ (VD: D:\Projects\...\Levels)"
                    className="h-9 min-w-0 flex-1 rounded-[8px] px-2.5 font-mono-num text-[11.5px] text-white outline-none"
                    style={{
                      backgroundColor: 'var(--bg-inset)',
                      border: '1px solid var(--border-default)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => void handleApplyExport()}
                    className="ios-btn h-9 shrink-0 rounded-[8px] px-3 text-[12px] font-medium"
                  >
                    Áp dụng
                  </button>
                </div>
              )}
              {readConnected && (
                <button
                  type="button"
                  onClick={() => {
                    void setSameAsRead(true);
                    pushToast('success', 'Đã liên kết Export cùng thư mục với Read');
                  }}
                  className="ios-btn-ghost flex w-full flex-col items-center gap-0.5 rounded-[9px] px-3 py-2 text-[12px] font-medium"
                >
                  <span>Dùng chung thư mục với Read</span>
                  <span className="break-all font-mono-num text-[11px] text-[#7F8699]">{readDir}</span>
                </button>
              )}
            </div>
          ) : (
            <div
              className="space-y-2 rounded-[10px] px-3 py-2.5"
              style={{
                backgroundColor: 'var(--bg-inset)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="select-all break-all font-mono-num text-[12px] font-semibold text-white">
                {effExportDir}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] text-[#7F8699]">
                  {sameAsRead ? 'Đang dùng chung với Read folder' : 'Thư mục Export riêng'}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy('export', effExportDir)}
                    className="ios-btn-ghost flex h-8 items-center gap-1 rounded-[7px] px-2 text-[11px]"
                  >
                    {copiedTarget === 'export' ? (
                      <Check className="h-3.5 w-3.5 text-[#30D158]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedTarget === 'export' ? 'Copied' : 'Copy'}</span>
                  </button>
                  {!IS_WEB && (
                    <button
                      type="button"
                      onClick={() => void handleOpenFolder(effExportDir)}
                      title="Mở trong Explorer"
                      className="ios-btn-ghost flex h-8 w-8 items-center justify-center rounded-[7px]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handlePickExport()}
                    disabled={isPickingFolder}
                    className="ios-btn h-8 rounded-[7px] px-2.5 text-[11.5px] font-medium disabled:opacity-50"
                  >
                    Đổi
                  </button>
                  <button
                    type="button"
                    onClick={() => void disconnectExportFolder()}
                    className="h-8 rounded-[7px] px-2.5 text-[11.5px] font-medium"
                    style={{
                      backgroundColor: 'var(--sem-error-bg)',
                      border: '1px solid rgba(255, 69, 58, 0.35)',
                      color: '#FF6961',
                    }}
                  >
                    Ngắt
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Footer */}
        <div
          className="flex items-center justify-between pt-2"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 text-[12px] text-[#7F8699] hover:text-white"
          >
            {bothReady ? 'Đóng' : 'Bỏ qua tạm thời'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-[10px] px-4 text-[12.5px] font-semibold text-white"
            style={{ background: 'linear-gradient(180deg, #2494FF 0%, #0A84FF 100%)' }}
          >
            Bắt đầu chỉnh sửa
          </button>
        </div>
      </div>
    </Modal>
  );
};
