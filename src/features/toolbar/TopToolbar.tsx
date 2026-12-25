import React, { useMemo, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Save,
  Undo2,
  Redo2,
  RotateCcw,
  FilePlus2,
  CopyPlus,
  Upload,
  SlidersHorizontal,
  Code2,
  Layers,
  Sparkles,
  Gamepad2,
  Keyboard,
  Settings,
  Hash,
  Grid,
  Eye,
  Link2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
} from 'lucide-react';
import { cloneLevel } from '@/core/level/DataLevel';
import { fromJson } from '@/core/level/DataLevelIO';
import { validateLevel } from '@/core/validator/LevelValidator';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

export const TopToolbar: React.FC = React.memo(() => {
  const level = useEditorStore((s) => s.level);
  const isDirty = useEditorStore((s) => s.isDirty);
  const historyLen = useEditorStore((s) => s.history.length);
  const futureLen = useEditorStore((s) => s.future.length);
  const showIds = useEditorStore((s) => s.showIds);
  const showCoords = useEditorStore((s) => s.showCoords);
  const showOverlays = useEditorStore((s) => s.showOverlays);
  const showKeyLinks = useEditorStore((s) => s.showKeyLinks);

  const commitLevel = useEditorStore((s) => s.commitLevel);
  const loadLevel = useEditorStore((s) => s.loadLevel);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const revertToBaseline = useEditorStore((s) => s.revertToBaseline);
  const toggleFlag = useEditorStore((s) => s.toggleFlag);
  const setActiveModal = useEditorStore((s) => s.setActiveModal);
  const setInspectorTab = useEditorStore((s) => s.setInspectorTab);
  const pushToast = useEditorStore((s) => s.pushToast);

  const files = useWorkspaceStore((s) => s.files);
  const clearCurrentFile = useWorkspaceStore((s) => s.clearCurrentFile);
  const openLevelFile = useWorkspaceStore((s) => s.openLevelFile);
  const saveCurrentLevel = useWorkspaceStore((s) => s.saveCurrentLevel);
  const persistSettings = useWorkspaceStore((s) => s.persistSettings);

  const handleToggleFlag = (flag: 'showIds' | 'showCoords' | 'showOverlays' | 'showKeyLinks') => {
    toggleFlag(flag);
    void persistSettings();
  };

  const validation = useMemo(() => validateLevel(level), [level]);
  const currentIdx = files.findIndex((f) => f.levelId === level.LevelId);

  const goPrev = () => {
    if (currentIdx > 0) void openLevelFile(files[currentIdx - 1]);
  };
  const goNext = () => {
    if (currentIdx >= 0 && currentIdx < files.length - 1) void openLevelFile(files[currentIdx + 1]);
  };

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (isDirty && !window.confirm(`Bạn có thay đổi chưa lưu. Bỏ thay đổi và mở ${file.name}?`)) return;
    try {
      const text = await file.text();
      const parsed = fromJson(text);
      clearCurrentFile();
      loadLevel(parsed, { dirty: true });
      pushToast('success', `Đã mở ${file.name} (Level_${parsed.LevelId})`);
    } catch (err) {
      pushToast('error', `Lỗi đọc ${file.name}: ${(err as Error).message}`);
    }
  };

  const handleDuplicate = () => {
    const maxId = files.reduce((m, f) => Math.max(m, f.levelId), level.LevelId);
    const dup = cloneLevel(level);
    dup.LevelId = maxId + 1;
    clearCurrentFile();
    commitLevel(dup);
    pushToast('info', `Đã nhân bản thành Level_${dup.LevelId} (chưa lưu)`);
  };

  return (
    <header
      className="glass-panel flex shrink-0 items-center justify-between gap-2 overflow-x-auto px-3"
      style={{ height: 'var(--topbar-h)', borderRadius: 'var(--radius-panel)' }}
    >
      {/* Left Cluster: Brand + Level Navigation + File Actions */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-2.5 pr-1">
          <img
            src={`${import.meta.env.BASE_URL}buspop-icon.jpg`}
            alt="BusPop Studio"
            className="h-9 w-9 shrink-0 rounded-[10px] object-cover ring-1 ring-white/20"
            style={{
              boxShadow: '0 2px 10px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255,255,255,0.25)',
            }}
          />
          <div className="hidden leading-tight xl:block">
            <div className="text-[13px] font-semibold tracking-tight text-white">BusPop Studio</div>
            <div className="font-mono-num text-[10px] text-[#7F8699]">DataLevel v{level.Version}</div>
          </div>
        </div>

        <Divider />

        {/* Level Stepper Pill */}
        <div className="inset-track flex items-center gap-0.5 rounded-[10px] p-0.5">
          <button
            onClick={goPrev}
            disabled={currentIdx <= 0}
            title="Level trước ([)"
            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[#C4C9D6] hover:bg-white/10 hover:text-white disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          {files.length > 0 ? (
            <select
              value={level.LevelId}
              onChange={(e) => {
                const target = files.find((f) => f.levelId === Number(e.target.value));
                if (target) void openLevelFile(target);
              }}
              className="h-8 cursor-pointer rounded-[7px] bg-transparent px-2.5 font-mono-num text-[12.5px] font-semibold text-white outline-none hover:bg-white/5"
            >
              {!files.some((f) => f.levelId === level.LevelId) && (
                <option value={level.LevelId} className="bg-[#181A21]">
                  Level_{level.LevelId} (unsaved)
                </option>
              )}
              {files.map((f) => (
                <option key={f.fullPath} value={f.levelId} className="bg-[#181A21]">
                  Level_{f.levelId}
                </option>
              ))}
            </select>
          ) : (
            <span className="px-2.5 font-mono-num text-[12.5px] font-semibold text-white">Level_{level.LevelId}</span>
          )}

          <button
            onClick={goNext}
            disabled={currentIdx < 0 || currentIdx >= files.length - 1}
            title="Level tiếp (])"
            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[#C4C9D6] hover:bg-white/10 hover:text-white disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Inline ID & IDMap Pill */}
        <div className="inset-track hidden h-9 items-center gap-1.5 rounded-[10px] px-2.5 text-xs 2xl:flex">
          <span className="text-[#7F8699]">ID</span>
          <input
            type="number"
            min={1}
            value={level.LevelId}
            onChange={(e) => {
              const id = Math.max(1, Number(e.target.value) || 1);
              const next = cloneLevel(level);
              next.LevelId = id;
              commitLevel(next);
            }}
            className="w-11 bg-transparent font-mono-num font-semibold text-white outline-none"
          />
          <span className="text-white/15">|</span>
          <span className="text-[#7F8699]">Map</span>
          <input
            type="number"
            min={0}
            value={level.IDMap}
            onChange={(e) => {
              const idMap = Math.max(0, Number(e.target.value) || 0);
              const next = cloneLevel(level);
              next.IDMap = idMap;
              commitLevel(next);
            }}
            className="w-7 bg-transparent font-mono-num font-semibold text-white outline-none"
          />
        </div>

        {/* File Actions */}
        <ToolbarBtn icon={FilePlus2} label="New" title="Tạo level mới" onClick={() => setActiveModal('newLevel')} />
        <ToolbarBtn icon={CopyPlus} label="Dup" title="Nhân bản level" onClick={handleDuplicate} />
        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={(e) => void handleImportFile(e)}
        />
        <ToolbarBtn
          icon={Upload}
          label="Import"
          title="Mở file Level_*.json bất kỳ từ máy"
          onClick={() => fileInputRef.current?.click()}
        />
        <button
          onClick={() => void saveCurrentLevel()}
          title="Lưu Level (Ctrl+S)"
          className={`flex h-9 items-center gap-1.5 rounded-[10px] px-3.5 text-[12.5px] font-semibold ${
            isDirty ? 'ios-btn-primary' : 'ios-btn'
          }`}
        >
          <Save className="h-4 w-4" />
          <span>Save</span>
          {isDirty && <span className="h-2 w-2 rounded-full bg-white shadow" />}
        </button>
        <ToolbarBtn
          icon={RotateCcw}
          title="Hoàn tác về bản đã lưu (Revert)"
          disabled={!isDirty}
          onClick={() => {
            if (window.confirm('Huỷ toàn bộ thay đổi chưa lưu và quay về bản gốc?')) revertToBaseline();
          }}
        />
      </div>

      {/* Center Cluster: Undo/Redo, Tools, Playtest & Solution Guide */}
      <div className="flex items-center gap-1.5">
        <div className="inset-track flex items-center gap-0.5 rounded-[10px] p-0.5">
          <button
            onClick={undo}
            disabled={historyLen === 0}
            title="Undo (Ctrl+Z)"
            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[#C4C9D6] hover:bg-white/10 hover:text-white disabled:opacity-30"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            onClick={redo}
            disabled={futureLen === 0}
            title="Redo (Ctrl+Y)"
            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[#C4C9D6] hover:bg-white/10 hover:text-white disabled:opacity-30"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>

        <ToolbarBtn icon={SlidersHorizontal} label="Tools" title="Mirror, Auto-Trim, Swap Color, Reassign IDs" onClick={() => setActiveModal('tools')} />
        <ToolbarBtn icon={Code2} label="JSON" title="JSON & Base64 GZip" onClick={() => setActiveModal('jsonBase64')} />
        <ToolbarBtn icon={Layers} label="Batch" title="Quét Validate & Solver hàng loạt" onClick={() => setActiveModal('batch')} />

        <Divider />

        {/* Studio Hero Action Pills */}
        <button
          onClick={() => setActiveModal('playtest')}
          title="Chơi thử kéo thả trực tiếp + Gợi ý bước tiếp theo"
          className="flex h-9 items-center gap-1.5 rounded-[10px] px-3.5 text-[12.5px] font-semibold text-[#64F089]"
          style={{
            background: 'linear-gradient(180deg, rgba(48, 209, 88, 0.24) 0%, rgba(48, 209, 88, 0.12) 100%)',
            border: '1px solid rgba(48, 209, 88, 0.45)',
            boxShadow: '0 2px 8px rgba(48, 209, 88, 0.16), inset 0 1px 0 rgba(255,255,255,0.12)',
          }}
        >
          <Gamepad2 className="h-4 w-4" />
          <span>Playtest</span>
        </button>

        <button
          onClick={() => setActiveModal('solver')}
          title="Giải & Hướng dẫn giải Level, Choke-points, Độ khó & Replay"
          className="flex h-9 items-center gap-1.5 rounded-[10px] px-3.5 text-[12.5px] font-semibold text-[#DFB2FF]"
          style={{
            background: 'linear-gradient(180deg, rgba(191, 90, 242, 0.28) 0%, rgba(155, 68, 232, 0.14) 100%)',
            border: '1px solid rgba(191, 90, 242, 0.5)',
            boxShadow: '0 2px 10px rgba(191, 90, 242, 0.2), inset 0 1px 0 rgba(255,255,255,0.14)',
          }}
        >
          <Sparkles className="h-4 w-4" />
          <span>Giải & Hướng dẫn</span>
        </button>
      </div>

      {/* Right Cluster: Live Validate Status Pill + Display Toggles */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => {
            setInspectorTab('validate');
            setActiveModal('details');
          }}
          title="Lỗi, cân màu, danh sách overlay và thống kê của level"
          className="flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-[11px] font-semibold tabular-nums"
          style={
            validation.errors.length > 0
              ? {
                  backgroundColor: 'var(--sem-error-bg)',
                  border: '1px solid rgba(255,69,58,0.45)',
                  color: '#FF867E',
                }
              : validation.warnings.length > 0
                ? {
                    backgroundColor: 'var(--sem-warn-bg)',
                    border: '1px solid rgba(255,159,10,0.45)',
                    color: '#FFC466',
                  }
                : {
                    backgroundColor: 'var(--sem-ok-bg)',
                    border: '1px solid rgba(48,209,88,0.42)',
                    color: '#5EE883',
                  }
          }
        >
          {validation.errors.length > 0 ? (
            <>
              <AlertCircle className="h-3.5 w-3.5" />
              <span>{validation.errors.length} lỗi</span>
            </>
          ) : validation.warnings.length > 0 ? (
            <>
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>{validation.warnings.length} cảnh báo</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Valid</span>
            </>
          )}
        </button>

        <div className="inset-track flex items-center gap-0.5 rounded-[10px] p-0.5">
          <ToggleBtn icon={Hash} active={showIds} title="Hiện ID khối" onClick={() => handleToggleFlag('showIds')} />
          <ToggleBtn icon={Grid} active={showCoords} title="Hiện toạ độ (x,y)" onClick={() => handleToggleFlag('showCoords')} />
          <ToggleBtn icon={Eye} active={showOverlays} title="Hiện Overlays" onClick={() => handleToggleFlag('showOverlays')} />
          <ToggleBtn icon={Link2} active={showKeyLinks} title="Hiện đường nối Chìa ↔ Ổ" onClick={() => handleToggleFlag('showKeyLinks')} />
        </div>

        <ToolbarBtn icon={Settings} title="Cấu hình người dùng & file settings (~/.buspop-tool.settings.json)" onClick={() => setActiveModal('settings')} />
        <ToolbarBtn icon={Keyboard} title="Phím tắt (F1 / ?)" onClick={() => setActiveModal('shortcuts')} />
      </div>
    </header>
  );
});

const Divider: React.FC = () => <div className="h-5 w-px bg-white/12" />;

const ToolbarBtn: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  label?: string;
  title?: string;
  disabled?: boolean;
  onClick: () => void;
}> = ({ icon: Icon, label, title, disabled, onClick }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    title={title}
    className="ios-btn flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] px-2.5 text-[12px] font-medium disabled:opacity-35"
  >
    <Icon className="h-4 w-4 shrink-0 text-[#C4C9D6]" />
    {label && <span className="hidden 2xl:inline">{label}</span>}
  </button>
);

const ToggleBtn: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
  title: string;
  onClick: () => void;
}> = ({ icon: Icon, active, title, onClick }) => (
  <button
    onClick={onClick}
    title={title}
    className="flex h-8 w-8 items-center justify-center rounded-[8px]"
    style={
      active
        ? {
            backgroundColor: 'var(--bg-active)',
            color: '#66B2FF',
            boxShadow: 'inset 0 0 0 1px rgba(10,132,255,0.45)',
          }
        : { color: 'var(--text-muted)' }
    }
  >
    <Icon className="h-4 w-4" />
  </button>
);
