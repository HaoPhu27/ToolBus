import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Undo2, Lightbulb, FastForward, Trophy, XCircle } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { getColorHex, getColorName } from '@/core/color/ColorManager';
import { getBlockCells } from '@/core/constants/blockShapes';
import { getWaveDimensions } from '@/core/level/DataLevel';
import { getNextHint } from '@/core/solver/Scanner';
import {
  applyMove,
  createSimState,
  findPopMoves,
  SimState,
  simStateToDataWave,
  tryDragBlockTo,
} from '@/core/solver/Simulator';
import { SimMove } from '@/core/solver/types';
import { boardCanvasSize, renderBoard, screenToData } from '@/features/canvas/boardRenderer';
import { stationFromSim } from '@/features/canvas/station';
import { SimHudBar } from '@/features/solver/SolverModal';
import { useEditorStore } from '@/store/useEditorStore';

export const PlaytestModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const level = useEditorStore((s) => s.level);
  const simRules = useEditorStore((s) => s.simRules);
  const [history, setHistory] = useState<SimState[]>(() => [createSimState(level, simRules)]);
  const [hintMove, setHintMove] = useState<SimMove | null>(null);
  const [drag, setDrag] = useState<{
    blockId: number;
    offsetX: number;
    offsetY: number;
    hoverX: number;
    hoverY: number;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const state = history[history.length - 1];
  const wave = useMemo(() => simStateToDataWave(state), [state]);
  const { columns, rows } = getWaveDimensions(wave);
  const { width: logicalW, height: logicalH } = boardCanvasSize(columns, rows);

  const availableMoves = useMemo(() => findPopMoves(state), [state]);

  const pushState = (next: SimState) => {
    setHistory((h) => [...h, next]);
    setHintMove(null);
  };

  const handleReset = () => {
    setHistory([createSimState(level, simRules)]);
    setHintMove(null);
  };

  const handleUndo = () => {
    if (history.length > 1) {
      setHistory((h) => h.slice(0, -1));
      setHintMove(null);
    }
  };

  const handleHint = () => {
    const h = getNextHint(state);
    setHintMove(h);
  };

  const handleAutoStep = () => {
    const mv = hintMove ?? getNextHint(state);
    if (mv) pushState(applyMove(state, mv));
  };

  const getCell = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const lx = ((e.clientX - rect.left) / rect.width) * logicalW;
    const ly = ((e.clientY - rect.top) / rect.height) * logicalH;
    return screenToData(lx, ly, columns, rows);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(logicalW * dpr);
    canvas.height = Math.round(logicalH * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let ghostCells = null;
    if (drag) {
      const sw = state.waves[state.waveIndex];
      const b = sw.blocks.find((x) => x.id === drag.blockId);
      if (b) {
        const nx = drag.hoverX - drag.offsetX;
        const ny = drag.hoverY - drag.offsetY;
        const cells = getBlockCells(nx, ny, b.blockType, b.direction);
        ghostCells = {
          cells,
          colorHex: getColorHex(b.colorId),
          valid: cells.every((c) => c.x >= 0 && c.y >= 0 && c.x < columns && c.y < rows),
        };
      }
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, logicalW, logicalH);
    renderBoard(ctx, {
      wave,
      station: stationFromSim(state),
      showIds: true,
      showCoords: false,
      showOverlays: true,
      showKeyLinks: true,
      ghostCells,
      highlightBlockIds: hintMove
        ? new Set(hintMove.blockBId >= 0 ? [hintMove.blockAId, hintMove.blockBId] : [hintMove.blockAId])
        : undefined,
      activeMoveOverlay: hintMove ?? null,
    });
    ctx.restore();
  }, [wave, logicalW, logicalH, drag, state, columns, rows, hintMove]);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (state.status !== 'playing') return;
    const cell = getCell(e);
    if (!cell) return;
    const sw = state.waves[state.waveIndex];
    for (const b of sw.blocks) {
      const cells = getBlockCells(b.x, b.y, b.blockType, b.direction);
      if (cells.some((c) => c.x === cell.x && c.y === cell.y)) {
        setDrag({
          blockId: b.id,
          offsetX: cell.x - b.x,
          offsetY: cell.y - b.y,
          hoverX: cell.x,
          hoverY: cell.y,
        });
        return;
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drag) return;
    const cell = getCell(e);
    if (cell) setDrag((d) => (d ? { ...d, hoverX: cell.x, hoverY: cell.y } : null));
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drag) return;
    const cell = getCell(e);
    if (cell) {
      const nx = cell.x - drag.offsetX;
      const ny = cell.y - drag.offsetY;
      const res = tryDragBlockTo(state, drag.blockId, nx, ny);
      if (res.kind === 'pop' || res.kind === 'moved') {
        pushState(res.next);
      }
    }
    setDrag(null);
  };

  return (
    <Modal
      title={`Playtest trực tiếp — Level ${level.LevelId}`}
      subtitle="Kéo thả khối cùng màu chạm nhau để nổ, hoặc bấm Gợi ý / chọn nhanh cặp ghép bên phải"
      onClose={onClose}
      widthClass="max-w-5xl"
    >
      {/* Controls */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#14161D] px-3 py-2 text-xs">
        <div className="flex items-center gap-2">
          <button
            onClick={handleUndo}
            disabled={history.length <= 1}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#181A21] px-2.5 py-1.5 text-[#D0D6E4] hover:text-white disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" /> Undo
          </button>
          <button
            onClick={handleReset}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#181A21] px-2.5 py-1.5 text-[#D0D6E4] hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Chơi lại
          </button>
          <button
            onClick={handleHint}
            disabled={state.status !== 'playing'}
            className="flex items-center gap-1 rounded-lg border border-[#FFD60A]/40 bg-[#FFD60A]/15 px-2.5 py-1.5 font-semibold text-[#FFD60A] hover:bg-[#FFD60A]/25 disabled:opacity-40"
          >
            <Lightbulb className="h-3.5 w-3.5" /> Gợi ý (Hint)
          </button>
          <button
            onClick={handleAutoStep}
            disabled={state.status !== 'playing'}
            className="flex items-center gap-1 rounded-lg bg-[#0A84FF] px-3 py-1.5 font-semibold text-white hover:bg-[#3199FF] disabled:opacity-40"
          >
            <FastForward className="h-3.5 w-3.5" /> Đi bước gợi ý
          </button>
        </div>

        <div className="flex items-center gap-2 font-semibold">
          <span className="text-[#A1A8B8]">Bước: {state.steps}</span>
          {state.status === 'won' && (
            <span className="flex items-center gap-1 rounded-full bg-[#30D158]/20 px-3 py-1 text-[#30D158]">
              <Trophy className="h-3.5 w-3.5" /> THẮNG!
            </span>
          )}
          {state.status === 'lost' && (
            <span className="flex items-center gap-1 rounded-full bg-[#FF453A]/20 px-3 py-1 text-[#FF6961]">
              <XCircle className="h-3.5 w-3.5" /> THUA ({state.loseReason})
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col items-center rounded-xl border border-white/10 bg-[#0B0D12] p-3 lg:col-span-8">
          <div className="board-stage flex max-h-[62vh] w-full items-center justify-center overflow-auto rounded-xl">
            <canvas
              ref={canvasRef}
              className="max-h-[61vh] w-auto cursor-grab object-contain active:cursor-grabbing"
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={() => setDrag(null)}
            />
          </div>
          <SimHudBar state={state} />
        </div>

        {/* Right: Quick clickable valid moves */}
        <div className="flex flex-col rounded-xl border border-white/10 bg-[#14161D] p-3 text-xs lg:col-span-4">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6E7689]">
            Cặp ghép hợp lệ hiện tại ({availableMoves.length})
          </div>
          {hintMove && (
            <div className="mb-2 rounded-lg border border-[#30D158]/40 bg-[#30D158]/10 p-2 text-[11px] text-[#5EE883]">
              💡 Gợi ý: Ghép <strong>ID {hintMove.blockAId}</strong> + <strong>ID {hintMove.blockBId}</strong> (
              {getColorName(hintMove.colorId)})
            </div>
          )}
          <div className="flex-1 space-y-1 overflow-y-auto" style={{ maxHeight: 380 }}>
            {availableMoves.length === 0 ? (
              <div className="p-3 text-center text-[#6E7689]">Không còn cặp ghép trực tiếp nào.</div>
            ) : (
              availableMoves.map((mv, idx) => {
                const isHint =
                  hintMove && hintMove.blockAId === mv.blockAId && hintMove.blockBId === mv.blockBId;
                return (
                  <button
                    key={idx}
                    onClick={() => pushState(applyMove(state, mv))}
                    className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left transition ${
                      isHint
                        ? 'border-[#30D158] bg-[#30D158]/15 text-white'
                        : 'border-white/5 bg-[#181A21] text-[#D0D6E4] hover:border-[#0A84FF]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="inline-block h-3.5 w-3.5 rounded"
                        style={{ backgroundColor: getColorHex(mv.colorId) }}
                      />
                      <span>
                        ID {mv.blockAId} + ID {mv.blockBId}
                      </span>
                    </span>
                    <span className="text-[10px] text-[#A1A8B8]">+{mv.spawnedCount} khách</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
