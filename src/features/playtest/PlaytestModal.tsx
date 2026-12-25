import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, FastForward, HelpCircle, Lightbulb, Loader2, RotateCcw, Trophy, Undo2, XCircle } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { getColorHex, getColorName } from '@/core/color/ColorManager';
import { getBlockCells } from '@/core/constants/blockShapes';
import { SolveCancelled, SolverClient } from '@/core/solver/solverClient';
import { beginBlockDrag, BlockDrag, createSimState, findPopMoves, SimState, tryDragBlockTo } from '@/core/solver/Simulator';
import { PlayPlan, SimMove } from '@/core/solver/types';
import { BlockPose } from '@/features/canvas/boardRenderer';
import { animateMove, MoveAnimation } from '@/features/play/moveAnimation';
import { LOSE_TEXT, SpeedPicker, UpcomingBuses } from '@/features/play/PlayWidgets';
import { SimStage, StagePointer } from '@/features/play/SimStage';
import { useEditorStore } from '@/store/useEditorStore';

/** Time the background check gets after every move. */
const PLAN_BUDGET_MS = 6000;

interface Held {
  drag: BlockDrag;
  blockId: number;
  grab: StagePointer;
  /** Whole cells moved so far, and where the block is drawn (it leans toward the pointer). */
  at: { dx: number; dy: number };
  shown: { dx: number; dy: number };
}

export const PlaytestModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const level = useEditorStore((s) => s.level);
  const simRules = useEditorStore((s) => s.simRules);
  const [history, setHistory] = useState<SimState[]>(() => [createSimState(level, simRules)]);
  const [animation, setAnimation] = useState<MoveAnimation | null>(null);
  const [caption, setCaption] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [held, setHeld] = useState<Held | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [plan, setPlan] = useState<PlayPlan | null>(null);

  const state = history[history.length - 1];
  const playing = state.status === 'playing';
  const moves = useMemo(() => findPopMoves(state), [state]);
  const hint = showHint && !animation ? (plan?.moves[0] ?? null) : null;

  // After every move, look in the background for a way to win from here
  const clientRef = useRef<SolverClient | null>(null);
  /** Remainder of a known solution, so following the hints needs no new search. */
  const followRef = useRef<PlayPlan | null>(null);
  useEffect(() => {
    if (followRef.current) {
      setPlan(followRef.current);
      followRef.current = null;
      return;
    }
    setPlan(null);
    if (state.status !== 'playing') return;
    const client = (clientRef.current ??= new SolverClient());
    let current = true;
    client
      .plan(state, PLAN_BUDGET_MS)
      .then((p) => current && setPlan(p))
      .catch((err) => {
        if (!(err instanceof SolveCancelled) && current) setPlan({ outcome: 'unknown', moves: [] });
      });
    return () => {
      current = false;
      client.cancel();
    };
  }, [state]);

  const play = (move: SimMove) => {
    const isPlanned =
      plan?.outcome === 'solvable' &&
      plan.moves[0]?.moveBlockId === move.moveBlockId &&
      plan.moves[0].blockBId === move.blockBId &&
      plan.moves[0].blockAId === move.blockAId;
    followRef.current = isPlanned ? { outcome: 'solvable', moves: plan.moves.slice(1) } : null;
    setShowHint(false);
    setNotice(null);
    setAnimation(animateMove(state, move));
  };

  const finish = () => {
    if (!animation) return;
    setHistory((h) => [...h, animation.after]);
    setAnimation(null);
    setCaption(null);
  };

  const jump = (next: SimState[]) => {
    followRef.current = null;
    setAnimation(null);
    setCaption(null);
    setNotice(null);
    setHeld(null);
    setShowHint(false);
    setHistory(next);
  };

  const pick = (p: StagePointer) => {
    if (animation) {
      finish(); // a click while things move skips to the result
      return;
    }
    if (!playing) return;
    const [x, y] = [Math.floor(p.x), Math.floor(p.y)];
    const block = state.waves[state.waveIndex].blocks.find((b) =>
      getBlockCells(b.x, b.y, b.blockType, b.direction).some((c) => c.x === x && c.y === y),
    );
    if (!block) return;
    const drag = beginBlockDrag(state, block.id);
    if (!drag) {
      setNotice(`Khối #${block.id} đang bị khoá, chưa kéo được`);
      return;
    }
    setNotice(null);
    setShowHint(false);
    setHeld({ drag, blockId: block.id, grab: p, at: { dx: 0, dy: 0 }, shown: { dx: 0, dy: 0 } });
  };

  const drag = (p: StagePointer) => {
    if (!held) return;
    const target = { dx: p.x - held.grab.x, dy: p.y - held.grab.y };
    const at = held.drag.steer(held.at, target);
    // Between cells the block leans toward the pointer, along one axis and only where it could go on
    const [ex, ey] = [target.dx - at.dx, target.dy - at.dy];
    const alongX = Math.abs(ex) >= Math.abs(ey);
    const lean = Math.max(-0.5, Math.min(0.5, alongX ? ex : ey));
    const free = lean !== 0 && held.drag.canStep(at, alongX ? Math.sign(lean) : 0, alongX ? 0 : Math.sign(lean));
    const shown = { dx: at.dx + (free && alongX ? lean : 0), dy: at.dy + (free && !alongX ? lean : 0) };
    setHeld({ ...held, at, shown });
  };

  const drop = () => {
    if (!held) return;
    setHeld(null);
    const block = state.waves[state.waveIndex].blocks.find((b) => b.id === held.blockId)!;
    const result = tryDragBlockTo(state, held.blockId, block.x + held.at.dx, block.y + held.at.dy);
    if (result.kind === 'pop') {
      play({ ...result.move, path: undefined }); // it is already under the player's hand
    } else if (result.kind === 'moved' && (held.at.dx !== 0 || held.at.dy !== 0)) {
      play({
        waveIndex: state.waveIndex,
        blockAId: block.id,
        blockBId: -1,
        moveBlockId: block.id,
        targetX: block.x + held.at.dx,
        targetY: block.y + held.at.dy,
        colorId: block.colorId,
        spawnedCount: 0,
      });
    }
  };

  const mate = useMemo(() => {
    if (!held) return null;
    const block = state.waves[state.waveIndex].blocks.find((b) => b.id === held.blockId)!;
    const result = tryDragBlockTo(state, held.blockId, block.x + held.at.dx, block.y + held.at.dy);
    return result.kind === 'pop' ? new Set([result.move.blockAId, result.move.blockBId]) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held?.blockId, held?.at.dx, held?.at.dy, state]);

  const poses = useMemo(() => {
    if (!held) return undefined;
    const pose: BlockPose = { ...held.shown, scale: 1.07, alpha: 1 };
    return new Map(held.drag.ids.map((id) => [id, pose]));
  }, [held]);

  const status = !playing
    ? null
    : !plan
      ? { icon: <Loader2 className="h-4 w-4 animate-spin" />, color: '#C4C9D6', text: 'Đang kiểm tra còn thắng được không…' }
      : plan.outcome === 'solvable'
        ? { icon: <CheckCircle2 className="h-4 w-4" />, color: '#5EE883', text: `Vẫn thắng được, còn ${plan.moves.length} bước` }
        : plan.outcome === 'dead'
          ? { icon: <XCircle className="h-4 w-4" />, color: '#FF867E', text: history.length > 1 ? 'Từ đây không thắng được nữa, hãy Undo' : 'Màn này không thể thắng, xem lý do ở mục Giải' }
          : { icon: <HelpCircle className="h-4 w-4" />, color: '#FFC466', text: 'Chưa tìm ra cách thắng từ đây' };

  const button = 'ios-btn flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold disabled:opacity-40';

  return (
    <Modal
      title={`Playtest — Level ${level.LevelId}`}
      subtitle="Kéo khối tới cạnh khối cùng màu rồi thả để nổ. Luật giống trong game."
      onClose={onClose}
      widthClass="max-w-5xl"
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className={button} disabled={history.length <= 1 && !animation} onClick={() => jump(animation ? history : history.slice(0, -1))}>
          <Undo2 className="h-4 w-4" /> Undo
        </button>
        <button type="button" className={button} onClick={() => jump([createSimState(level, simRules)])}>
          <RotateCcw className="h-4 w-4" /> Chơi lại
        </button>
        <button
          type="button"
          className={button}
          style={{ color: '#FFD60A' }}
          disabled={!playing || !!animation || !plan?.moves.length}
          onClick={() => setShowHint((v) => !v)}
        >
          <Lightbulb className="h-4 w-4" /> Gợi ý
        </button>
        <button
          type="button"
          className={button}
          disabled={!playing || !!animation || !plan?.moves.length}
          onClick={() => plan && play(plan.moves[0])}
        >
          <FastForward className="h-4 w-4" /> Đi bước gợi ý
        </button>
        <SpeedPicker value={speed} onChange={setSpeed} />
        <span className="ml-auto text-[13px] font-semibold text-white">Bước {history.length - 1}</span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_270px]">
        <div className="min-w-0">
          <div className="relative">
            <SimStage
              className="h-[60vh] min-h-[320px]"
              state={state}
              animation={animation}
              speed={speed}
              onFinished={finish}
              onCaption={setCaption}
              poses={poses}
              highlightBlockIds={mate ?? undefined}
              nextMove={hint}
              onPointerDown={pick}
              onPointerMove={drag}
              onPointerUp={drop}
            />
            {!playing && !animation && (
              <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/45">
                <div className="glass-panel flex flex-col items-center gap-2 rounded-2xl px-8 py-5 text-center">
                  {state.status === 'won' ? (
                    <Trophy className="h-9 w-9 text-[#5EE883]" />
                  ) : (
                    <XCircle className="h-9 w-9 text-[#FF867E]" />
                  )}
                  <strong className="text-[20px] text-white">{state.status === 'won' ? 'Thắng!' : 'Thua'}</strong>
                  <span className="text-[13px] text-[#C4C9D6]">
                    {state.status === 'won'
                      ? `${history.length - 1} bước, hàng chờ đông nhất ${state.peakQueue}/${state.openQueueSlots}`
                      : state.loseReason && LOSE_TEXT[state.loseReason]}
                  </span>
                </div>
              </div>
            )}
          </div>
          <div className="mt-2 flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-1" aria-live="polite">
            <span className="text-[13.5px] font-semibold text-white">
              {caption ?? notice ?? (mate ? 'Thả tay để nổ cặp này' : hint ? 'Kéo theo đường gợi ý' : '')}
            </span>
            <UpcomingBuses state={state} />
          </div>
        </div>

        <div className="flex min-h-0 flex-col gap-3">
          {status && (
            <div className="inset-track flex items-center gap-2 rounded-[11px] px-3 py-2.5 text-[13px] font-semibold" style={{ color: status.color }}>
              {status.icon}
              <span>{status.text}</span>
            </div>
          )}
          <div className="inset-track min-h-0 flex-1 rounded-[11px] p-2.5">
            <div className="mb-2 text-[12.5px] font-semibold text-[#C4C9D6]">Cặp nổ được ngay ({moves.length})</div>
            <div className="max-h-[46vh] space-y-1 overflow-y-auto">
              {moves.length === 0 && playing && (
                <p className="text-[12.5px] text-[#9AA3B8]">Không có cặp nào. Hãy dời khối khác để mở đường.</p>
              )}
              {moves.map((mv) => (
                <button
                  key={`${mv.blockAId}:${mv.blockBId}`}
                  type="button"
                  disabled={!!animation}
                  onClick={() => play(mv)}
                  className="ios-btn flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12.5px]"
                >
                  <span className="h-4 w-4 shrink-0 rounded" style={{ backgroundColor: getColorHex(mv.colorId) }} />
                  <span className="flex-1">
                    #{mv.blockAId} + #{mv.blockBId} <span className="text-[#9AA3B8]">{getColorName(mv.colorId)}</span>
                  </span>
                  <span className="text-[#9AA3B8]">{mv.spawnedCount} khách</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};
