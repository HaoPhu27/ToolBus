import React, { useState } from 'react';
import { FilePlus2 } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { BlockType, DataDirection } from '@/core/constants/blockShapes';
import { BusType, createEmptyLevel } from '@/core/level/DataLevel';
import { EMPTY, getDataBus, getDataItem, WALL } from '@/core/level/DataLevelConvert';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

type InitTemplate = 'empty' | 'wall' | 'starter';

export const NewLevelModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const level = useEditorStore((s) => s.level);
  const isDirty = useEditorStore((s) => s.isDirty);
  const loadLevel = useEditorStore((s) => s.loadLevel);
  const pushToast = useEditorStore((s) => s.pushToast);
  const files = useWorkspaceStore((s) => s.files);
  const clearCurrentFile = useWorkspaceStore((s) => s.clearCurrentFile);

  const suggestedId = files.reduce((m, f) => Math.max(m, f.levelId), level.LevelId) + 1;
  const [levelId, setLevelId] = useState(suggestedId);
  const [idMap, setIdMap] = useState(level.IDMap);
  const [cols, setCols] = useState(6);
  const [rows, setRows] = useState(8);
  const [template, setTemplate] = useState<InitTemplate>('empty');

  const idExists = files.some((f) => f.levelId === levelId);

  const handleCreate = () => {
    if (isDirty && !window.confirm('Bạn có thay đổi chưa lưu. Bỏ thay đổi và tạo level mới?')) {
      return;
    }
    const safeCols = template === 'starter' ? Math.max(4, cols) : cols;
    const safeRows = template === 'starter' ? Math.max(4, rows) : rows;
    const lvl = createEmptyLevel(levelId, safeCols, safeRows, template === 'wall' ? WALL : EMPTY);
    lvl.IDMap = Math.max(0, idMap);

    if (template === 'starter') {
      const w = lvl.DataWaves[0];
      // 3 balanced pairs: 2x Blue (#3 -> 2 pass), 2x Red (#10 -> 2 pass), 2x Yellow (#12 -> 2 pass)
      const pairs: Array<[number, number, number, number]> = [
        [0, 1, 3, 1],
        [3, 1, 3, 2],
        [0, 2, 10, 3],
        [3, 2, 10, 4],
        [1, 3, 12, 5],
        [2, 3, 12, 6],
      ];
      for (const [x, y, colorId, id] of pairs) {
        w.DataMapTanks[y].Values[x] = getDataItem(colorId, BlockType.Block1x1, DataDirection.Up, id);
      }
      w.DataBusQueue = [
        getDataBus(2, 3, 1, BusType.Normal),
        getDataBus(2, 10, 2, BusType.Normal),
        getDataBus(2, 12, 3, BusType.Normal),
      ];
    }

    clearCurrentFile();
    loadLevel(lvl, { dirty: true });
    pushToast('success', `Đã tạo Level_${levelId} (${safeCols}×${safeRows})`);
    onClose();
  };

  return (
    <Modal
      title="Tạo Level mới (Version 3)"
      onClose={onClose}
      widthClass="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="ios-btn-ghost h-9 rounded-[10px] px-3 text-xs font-medium"
          >
            Huỷ
          </button>
          <button
            type="button"
            onClick={handleCreate}
            className="flex h-9 items-center gap-1.5 rounded-[10px] bg-[#0A84FF] px-4 text-xs font-semibold text-white hover:bg-[#3199FF]"
          >
            <FilePlus2 className="h-3.5 w-3.5" /> Tạo Level
          </button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 flex items-center justify-between text-[#A1A8B8]">
              <span>Level ID</span>
              {idExists && <span className="text-[10px] font-semibold text-[#FF9F0A]">Đã tồn tại</span>}
            </span>
            <input
              type="number"
              min={1}
              value={levelId}
              onChange={(e) => setLevelId(Math.max(1, Number(e.target.value) || 1))}
              className="h-9 w-full rounded-[9px] border border-white/15 bg-[#14161D] px-2.5 font-mono-num text-sm font-semibold text-white outline-none focus:border-[#0A84FF]"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[#A1A8B8]">IDMap (Theme)</span>
            <input
              type="number"
              min={0}
              value={idMap}
              onChange={(e) => setIdMap(Math.max(0, Number(e.target.value) || 0))}
              className="h-9 w-full rounded-[9px] border border-white/15 bg-[#14161D] px-2.5 font-mono-num text-sm text-white outline-none focus:border-[#0A84FF]"
            />
          </label>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">Kích thước bàn chơi (2–16)</span>
            <span className="font-mono-num text-[11px] text-[#7F8699]">
              {cols}×{rows} ({cols * rows} ô)
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-[#A1A8B8]">Số cột (Columns)</span>
              <input
                type="number"
                min={2}
                max={16}
                value={cols}
                onChange={(e) => setCols(Math.max(2, Math.min(16, Number(e.target.value) || 6)))}
                className="h-9 w-full rounded-[9px] border border-white/15 bg-[#14161D] px-2.5 font-mono-num text-sm text-white outline-none focus:border-[#0A84FF]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[#A1A8B8]">Số hàng (Rows)</span>
              <input
                type="number"
                min={2}
                max={16}
                value={rows}
                onChange={(e) => setRows(Math.max(2, Math.min(16, Number(e.target.value) || 8)))}
                className="h-9 w-full rounded-[9px] border border-white/15 bg-[#14161D] px-2.5 font-mono-num text-sm text-white outline-none focus:border-[#0A84FF]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[11px] text-[#7F8699]">Presets:</span>
            {[
              [5, 6],
              [5, 8],
              [6, 8],
              [7, 9],
              [8, 10],
            ].map(([c, r]) => {
              const active = cols === c && rows === r;
              return (
                <button
                  key={`${c}x${r}`}
                  type="button"
                  onClick={() => {
                    setCols(c);
                    setRows(r);
                  }}
                  className="h-7.5 rounded-[7px] px-2.5 font-mono-num text-[11.5px] font-medium"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--bg-active)',
                          border: '1px solid var(--accent)',
                          color: '#FFFFFF',
                        }
                      : {
                          backgroundColor: '#14161D',
                          border: '1px solid rgba(255,255,255,0.1)',
                          color: '#A1A8B8',
                        }
                  }
                >
                  {c}×{r}
                </button>
              );
            })}
          </div>
        </div>

        {/* Initial Fill Template */}
        <div className="space-y-1.5">
          <span className="font-semibold text-white">Mẫu khởi tạo (Initial fill)</span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'empty', label: 'Empty (0)', desc: 'Bàn trống' },
                { id: 'wall', label: 'Wall (-1)', desc: 'Phủ tường kín' },
                { id: 'starter', label: 'Starter', desc: '3 cặp + 3 xe mẫu' },
              ] as const
            ).map((opt) => {
              const active = template === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTemplate(opt.id)}
                  className="rounded-[9px] p-2.5 text-left"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--bg-active)',
                          border: '1px solid var(--accent)',
                        }
                      : {
                          backgroundColor: '#14161D',
                          border: '1px solid rgba(255,255,255,0.1)',
                        }
                  }
                >
                  <div className="text-[12px] font-semibold text-white">{opt.label}</div>
                  <div className="text-[10.5px] text-[#7F8699]">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
};
