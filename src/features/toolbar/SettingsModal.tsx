import React, { useState } from 'react';
import { Check, Copy, ExternalLink, FileCog, FolderOpen, RotateCcw, Trash2 } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { IS_WEB, openSettingsLocation } from '@/core/settings/UserSettings';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

export const SettingsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const settingsFilePath = useWorkspaceStore((s) => s.settingsFilePath);
  const sameAsRead = useWorkspaceStore((s) => s.sameAsRead);
  const setSameAsRead = useWorkspaceStore((s) => s.setSameAsRead);
  const persistSettings = useWorkspaceStore((s) => s.persistSettings);
  const resetAllSettings = useWorkspaceStore((s) => s.resetAllSettings);

  const showIds = useEditorStore((s) => s.showIds);
  const showCoords = useEditorStore((s) => s.showCoords);
  const showOverlays = useEditorStore((s) => s.showOverlays);
  const showKeyLinks = useEditorStore((s) => s.showKeyLinks);
  const toggleFlag = useEditorStore((s) => s.toggleFlag);
  const pushToast = useEditorStore((s) => s.pushToast);

  const [resetting, setResetting] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const [openingTarget, setOpeningTarget] = useState<'folder' | 'file' | null>(null);

  const displaySettingsPath = settingsFilePath || '~/.buspop-tool.settings.json';

  const handleCopyPath = async () => {
    try {
      await navigator.clipboard.writeText(displaySettingsPath);
      setCopiedPath(true);
      pushToast('success', 'Đã copy đường dẫn file settings');
      window.setTimeout(() => setCopiedPath(false), 1800);
    } catch {
      pushToast('error', 'Không thể copy đường dẫn vào clipboard');
    }
  };

  const handleOpenLocation = async (target: 'folder' | 'file') => {
    setOpeningTarget(target);
    try {
      await persistSettings();
      const ok = await openSettingsLocation(target);
      if (ok) {
        pushToast('info', target === 'folder' ? 'Đã mở thư mục chứa settings trong Explorer' : 'Đã mở file settings');
      } else {
        pushToast('warning', 'Không thể mở file local khi middleware dev server chưa chạy');
      }
    } finally {
      setOpeningTarget(null);
    }
  };

  const handleToggleDisplay = (flag: 'showIds' | 'showCoords' | 'showOverlays' | 'showKeyLinks') => {
    toggleFlag(flag);
    void persistSettings();
  };

  const handleClearAll = async () => {
    if (!window.confirm('Xoá toàn bộ cấu hình local và đường dẫn thư mục đã lưu?')) return;
    setResetting(true);
    try {
      await resetAllSettings();
      pushToast('success', 'Đã xoá sạch cấu hình local & đường dẫn đã lưu');
      onClose();
    } finally {
      setResetting(false);
    }
  };

  return (
    <Modal title="Cấu hình người dùng (Local Settings)" onClose={onClose} widthClass="max-w-lg">
      <div className="space-y-4">
        {/* Local settings file location */}
        <section
          className="space-y-2 p-3.5"
          style={{
            backgroundColor: 'var(--bg-raised)',
            border: '1px solid var(--border-default)',
            borderRadius: '12px',
          }}
        >
          <div className="flex items-center gap-2 text-[12.5px] font-semibold text-white">
            <FileCog className="h-4 w-4 text-[#0A84FF]" />
            <span>{IS_WEB ? 'Nơi lưu cấu hình' : 'File lưu cấu hình riêng từng máy (DataLevel V3)'}</span>
          </div>
          <div
            className="select-all break-all rounded-[8px] px-2.5 py-2 font-mono-num text-[11px] text-[#C4C9D6]"
            style={{
              backgroundColor: 'var(--bg-inset)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {displaySettingsPath}
          </div>
          <div className={IS_WEB ? 'hidden' : 'flex flex-wrap items-center gap-2 pt-0.5'}>
            <button
              type="button"
              onClick={() => void handleCopyPath()}
              className="ios-btn flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-[11.5px] font-medium"
              title="Copy đường dẫn đầy đủ"
            >
              {copiedPath ? (
                <Check className="h-3.5 w-3.5 text-[#30D158]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedPath ? 'Đã copy' : 'Copy path'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleOpenLocation('folder')}
              disabled={openingTarget !== null}
              className="ios-btn flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-[11.5px] font-medium disabled:opacity-50"
              title="Mở thư mục chứa .buspop-tool.settings.json trong Explorer"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>{openingTarget === 'folder' ? 'Đang mở…' : 'Open folder'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleOpenLocation('file')}
              disabled={openingTarget !== null}
              className="ios-btn flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-[11.5px] font-medium disabled:opacity-50"
              title="Mở trực tiếp file .buspop-tool.settings.json"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>{openingTarget === 'file' ? 'Đang mở…' : 'Open file'}</span>
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-[#7F8699]">
            {IS_WEB
              ? 'Trình duyệt nhớ thư mục Read/Export và tuỳ chọn hiển thị. Xoá dữ liệu trang web thì phải chọn lại thư mục.'
              : 'Lưu ngoài thư mục SVN/Git nên mỗi thành viên giữ riêng đường dẫn Read/Export và tuỳ chọn hiển thị mà không gây xung đột commit.'}
          </p>
        </section>

        {/* Export preferences */}
        <section
          className="space-y-2.5 p-3.5"
          style={{
            backgroundColor: 'var(--bg-raised)',
            border: '1px solid var(--border-default)',
            borderRadius: '12px',
          }}
        >
          <div className="text-[12.5px] font-semibold text-white">Cấu hình xuất file (Export)</div>
          <label className="flex items-center justify-between text-[12px] text-[#C4C9D6]">
            <span>Xuất chuẩn Level_{'{id}'}.json (DataLevel V3, 4-space, LF) — luôn bật</span>
            <input type="checkbox" checked disabled />
          </label>
          <label className="flex cursor-pointer items-center justify-between text-[12px] text-[#C4C9D6]">
            <span>Lưu trực tiếp vào thư mục Read (Same as read)</span>
            <input
              type="checkbox"
              checked={sameAsRead}
              onChange={(e) => void setSameAsRead(e.target.checked)}
            />
          </label>
        </section>

        {/* Board display preferences */}
        <section
          className="space-y-2.5 p-3.5"
          style={{
            backgroundColor: 'var(--bg-raised)',
            border: '1px solid var(--border-default)',
            borderRadius: '12px',
          }}
        >
          <div className="text-[12.5px] font-semibold text-white">Hiển thị bàn chơi (Board display)</div>
          <label className="flex cursor-pointer items-center justify-between text-[12px] text-[#C4C9D6]">
            <span>Hiện ID khối (#1, #2…)</span>
            <input
              type="checkbox"
              checked={showIds}
              onChange={() => handleToggleDisplay('showIds')}
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between text-[12px] text-[#C4C9D6]">
            <span>Hiện thước toạ độ cột & hàng (x, y)</span>
            <input
              type="checkbox"
              checked={showCoords}
              onChange={() => handleToggleDisplay('showCoords')}
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between text-[12px] text-[#C4C9D6]">
            <span>Hiện lớp Overlays (Elevator, Curtain, OneWay, Gate, MegaCrate)</span>
            <input
              type="checkbox"
              checked={showOverlays}
              onChange={() => handleToggleDisplay('showOverlays')}
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between text-[12px] text-[#C4C9D6]">
            <span>Hiện đường nối Chìa ↔ Ổ khoá & Connections</span>
            <input
              type="checkbox"
              checked={showKeyLinks}
              onChange={() => handleToggleDisplay('showKeyLinks')}
            />
          </label>
        </section>

        {/* Clear / Reset zone */}
        <div
          className="flex items-center justify-between gap-3 pt-3"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          <button
            type="button"
            disabled={resetting}
            onClick={() => void handleClearAll()}
            className="flex h-9 items-center gap-2 rounded-[10px] px-3.5 text-[12px] font-semibold disabled:opacity-50"
            style={{
              backgroundColor: 'var(--sem-error-bg)',
              border: '1px solid rgba(255, 69, 58, 0.42)',
              color: '#FF6961',
            }}
          >
            {resetting ? <RotateCcw className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            <span>{resetting ? 'Đang xoá…' : 'Xoá & reset toàn bộ settings'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="ios-btn h-9 rounded-[10px] px-4 text-[12.5px] font-semibold"
          >
            Xong
          </button>
        </div>
      </div>
    </Modal>
  );
};
