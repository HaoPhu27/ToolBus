import React, { useEffect, useState } from 'react';
import { FlipHorizontal2, Scissors, Hash, ArrowLeftRight } from 'lucide-react';
import { ColorPickerGrid } from '@/components/ColorPickerGrid';
import { Modal } from '@/components/Modal';
import { GAME_COMPAT } from '@/core/constants/mechanics';
import { getLevelDimensions } from '@/core/level/DataLevel';
import { EMPTY, WALL } from '@/core/level/DataLevelConvert';
import {
  autoTrimWalls,
  mirrorHorizontal,
  reassignAllIds,
  resizeGridEdge,
  swapColors,
} from '@/core/operations/LevelOperations';
import { useEditorStore } from '@/store/useEditorStore';

type ResizeEdge = 'top' | 'bottom' | 'left' | 'right';

export const ToolsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const level = useEditorStore((s) => s.level);
  const commitLevel = useEditorStore((s) => s.commitLevel);
  const pushToast = useEditorStore((s) => s.pushToast);

  const dims = getLevelDimensions(level);
  const [fillMode, setFillMode] = useState<'empty' | 'wall'>('empty');
  const [targetCols, setTargetCols] = useState(dims.columns);
  const [targetRows, setTargetRows] = useState(dims.rows);

  const [fromColor, setFromColor] = useState(3);
  const [toColor, setToColor] = useState(10);
  const [bidirectional, setBidirectional] = useState(true);

  useEffect(() => {
    setTargetCols(dims.columns);
    setTargetRows(dims.rows);
  }, [dims.columns, dims.rows]);

  const fillVal = fillMode === 'wall' ? WALL : EMPTY;

  const handleSetSize = () => {
    let cur = level;
    const curDims = getLevelDimensions(cur);
    const colDiff = targetCols - curDims.columns;
    const rowDiff = targetRows - curDims.rows;
    if (colDiff === 0 && rowDiff === 0) return;

    for (let i = 0; i < Math.abs(colDiff); i++) {
      cur = resizeGridEdge(cur, 'right', colDiff > 0 ? 1 : -1, fillVal);
    }
    for (let i = 0; i < Math.abs(rowDiff); i++) {
      cur = resizeGridEdge(cur, 'top', rowDiff > 0 ? 1 : -1, fillVal);
    }
    commitLevel(cur);
    pushToast('success', `Đã đổi kích thước lưới thành ${targetCols}×${targetRows}`);
  };

  const handleEdgeResize = (edge: ResizeEdge, delta: 1 | -1) => {
    const next = resizeGridEdge(level, edge, delta, fillVal);
    if (next !== level) {
      commitLevel(next);
    }
  };

  const edges: Array<{ edge: ResizeEdge; label: string }> = [
    { edge: 'top', label: 'Hàng trên (Top)' },
    { edge: 'bottom', label: 'Hàng dưới (Bottom)' },
    { edge: 'left', label: 'Cột trái (Left)' },
    { edge: 'right', label: 'Cột phải (Right)' },
  ];

  return (
    <Modal title="Công cụ biến đổi Level (Board Tools)" onClose={onClose} widthClass="max-w-2xl">
      <div className="space-y-4 text-xs">
        {/* 1. Resize Grid (HungryFrog parity) */}
        <section
          className="space-y-2.5 rounded-xl p-3.5"
          style={{ backgroundColor: 'var(--bg-raised)', border: '1px solid var(--border-default)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-white">
              Kích thước lưới ({dims.columns}×{dims.rows})
            </span>
            <select
              value={fillMode}
              onChange={(e) => setFillMode(e.target.value as 'empty' | 'wall')}
              className="h-9 rounded-[9px] px-3 text-[12px] text-white outline-none"
              style={{ backgroundColor: 'var(--bg-inset)', border: '1px solid var(--border-default)' }}
            >
              <option value="empty">Điền ô trống (0)</option>
              <option value="wall">Điền tường Wall (-1)</option>
            </select>
          </div>

          <div className="flex items-center gap-2.5">
            <label className="flex items-center gap-1.5 text-[12.5px] text-[#C4C9D6]">
              <span>Cols</span>
              <input
                type="number"
                min={GAME_COMPAT.MIN_GRID_SIZE}
                max={GAME_COMPAT.MAX_GRID_SIZE}
                value={targetCols}
                onChange={(e) =>
                  setTargetCols(
                    Math.max(
                      GAME_COMPAT.MIN_GRID_SIZE,
                      Math.min(GAME_COMPAT.MAX_GRID_SIZE, Number(e.target.value) || GAME_COMPAT.MIN_GRID_SIZE),
                    ),
                  )
                }
                className="h-9 w-20 rounded-[9px] px-2 text-center font-mono-num text-[13px] font-semibold text-white outline-none"
                style={{ backgroundColor: 'var(--bg-inset)', border: '1px solid var(--border-default)' }}
              />
            </label>
            <span className="text-[#7F8699]">×</span>
            <label className="flex items-center gap-1.5 text-[12.5px] text-[#C4C9D6]">
              <span>Rows</span>
              <input
                type="number"
                min={GAME_COMPAT.MIN_GRID_SIZE}
                max={GAME_COMPAT.MAX_GRID_SIZE}
                value={targetRows}
                onChange={(e) =>
                  setTargetRows(
                    Math.max(
                      GAME_COMPAT.MIN_GRID_SIZE,
                      Math.min(GAME_COMPAT.MAX_GRID_SIZE, Number(e.target.value) || GAME_COMPAT.MIN_GRID_SIZE),
                    ),
                  )
                }
                className="h-9 w-20 rounded-[9px] px-2 text-center font-mono-num text-[13px] font-semibold text-white outline-none"
                style={{ backgroundColor: 'var(--bg-inset)', border: '1px solid var(--border-default)' }}
              />
            </label>
            <button
              type="button"
              onClick={handleSetSize}
              disabled={targetCols === dims.columns && targetRows === dims.rows}
              className="ml-auto h-9 rounded-[9px] px-4 text-[12.5px] font-semibold text-white disabled:opacity-40"
              style={{ background: 'linear-gradient(180deg, #2494FF 0%, #0A84FF 100%)' }}
            >
              Đặt kích thước
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {edges.map((item) => {
              const isRow = item.edge === 'top' || item.edge === 'bottom';
              const curDim = isRow ? dims.rows : dims.columns;
              return (
                <div
                  key={item.edge}
                  className="flex items-center justify-between rounded-[10px] px-3 py-2"
                  style={{ backgroundColor: 'var(--bg-inset)', border: '1px solid var(--border-subtle)' }}
                >
                  <span className="text-[12px] font-medium text-[#C4C9D6]">{item.label}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={curDim <= GAME_COMPAT.MIN_GRID_SIZE}
                      onClick={() => handleEdgeResize(item.edge, -1)}
                      className="ios-btn h-8 w-10 rounded-[7px] font-mono-num text-[13px] font-semibold disabled:opacity-35"
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      disabled={curDim >= GAME_COMPAT.MAX_GRID_SIZE}
                      onClick={() => handleEdgeResize(item.edge, 1)}
                      className="ios-btn h-8 w-10 rounded-[7px] font-mono-num text-[13px] font-semibold disabled:opacity-35"
                    >
                      +1
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 2. Quick Transform Actions */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => {
              commitLevel(mirrorHorizontal(level));
              pushToast('success', 'Đã lật ngang toàn bộ các Wave');
            }}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-white/10 bg-[#14161D] p-3 hover:border-[#0A84FF]"
          >
            <FlipHorizontal2 className="h-5 w-5 text-[#0A84FF]" />
            <span className="font-semibold text-white">Mirror ngang</span>
          </button>

          <button
            type="button"
            onClick={() => {
              commitLevel(autoTrimWalls(level));
              pushToast('success', 'Đã cắt viền Wall (-1) thừa');
            }}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-white/10 bg-[#14161D] p-3 hover:border-[#0A84FF]"
          >
            <Scissors className="h-5 w-5 text-[#30D158]" />
            <span className="font-semibold text-white">Auto-Trim Wall</span>
          </button>

          <button
            type="button"
            onClick={() => {
              commitLevel(reassignAllIds(level));
              pushToast('success', 'Đã đánh lại toàn bộ ID sạch sẽ (Block/SpawnPipe/Pipe/Bus)');
            }}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-white/10 bg-[#14161D] p-3 hover:border-[#0A84FF]"
          >
            <Hash className="h-5 w-5 text-[#FFD60A]" />
            <span className="font-semibold text-white">Reassign IDs</span>
          </button>
        </div>

        {/* 3. Global Color Swap */}
        <div className="rounded-xl border border-white/10 bg-[#14161D] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-semibold text-white">Đổi màu toàn màn (Global Color Swap)</span>
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#A1A8B8]">
              <input
                type="checkbox"
                checked={bidirectional}
                onChange={(e) => setBidirectional(e.target.checked)}
              />
              <span>Hoán đổi 2 chiều</span>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="mb-1.5 text-[12px] font-medium text-[#C4C9D6]">Từ màu #{fromColor}</div>
              <ColorPickerGrid value={fromColor} onChange={setFromColor} />
            </div>
            <div>
              <div className="mb-1.5 text-[12px] font-medium text-[#C4C9D6]">Sang màu #{toColor}</div>
              <ColorPickerGrid value={toColor} onChange={setToColor} />
            </div>
          </div>
          <button
            type="button"
            disabled={fromColor === toColor}
            onClick={() => {
              commitLevel(swapColors(level, fromColor, toColor, bidirectional));
              pushToast('success', `Đã đổi màu #${fromColor} ${bidirectional ? '↔' : '→'} #${toColor}`);
            }}
            className="mt-3.5 flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[#0A84FF] text-[13px] font-semibold text-white hover:bg-[#3199FF] disabled:opacity-40"
          >
            <ArrowLeftRight className="h-4 w-4" /> Thực hiện đổi màu
          </button>
        </div>
      </div>
    </Modal>
  );
};
