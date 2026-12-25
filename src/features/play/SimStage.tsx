import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SimState, simStateToDataWave } from '@/core/solver/Simulator';
import { SimMove } from '@/core/solver/types';
import { BlockPose, BOARD_PAD, boardCanvasSize, CELL_SIZE, renderBoard } from '@/features/canvas/boardRenderer';
import { drawPassenger } from '@/features/canvas/mechanicArt';
import { drawStationGround, stationFromSim } from '@/features/canvas/station';
import { getColorHex } from '@/core/color/ColorManager';
import { MoveAnimation, Scene } from './moveAnimation';

export interface StagePointer {
  /** Position in cells, y up; (0, 0) is the bottom-left corner of the grid. */
  x: number;
  y: number;
}

interface SimStageProps {
  /** Board shown while nothing is moving. */
  state: SimState;
  animation: MoveAnimation | null;
  speed: number;
  onFinished?: () => void;
  onCaption?: (label: string | null) => void;
  /** Marks for the resting board. */
  poses?: ReadonlyMap<number, BlockPose>;
  highlightBlockIds?: Set<number>;
  stepBadges?: Map<number, number[]>;
  nextMove?: SimMove | null;
  onPointerDown?: (p: StagePointer) => void;
  onPointerMove?: (p: StagePointer) => void;
  onPointerUp?: (p: StagePointer) => void;
  className?: string;
}

const EMPTY_COLUMNS: number[] = [];

function drawEffects(ctx: CanvasRenderingContext2D, scene: Scene): void {
  for (const b of scene.bursts ?? []) {
    ctx.save();
    ctx.globalAlpha = 1 - b.t;
    ctx.fillStyle = getColorHex(b.colorId);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + 0.3;
      const reach = 12 + 34 * Math.sqrt(b.t);
      ctx.beginPath();
      ctx.arc(b.x + Math.cos(angle) * reach, b.y + Math.sin(angle) * reach, 6 * (1 - b.t) + 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 5 * (1 - b.t);
    ctx.beginPath();
    ctx.arc(b.x, b.y, 14 + 26 * b.t, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  for (const f of scene.flyers ?? []) drawPassenger(ctx, f.x, f.y, f.colorId, f.scale);
}

/** Board, waiting slots and docks of a simulated game; plays a move animation when given one. */
export const SimStage: React.FC<SimStageProps> = (props) => {
  const { state, animation, className } = props;
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  // The frame loop always reads the latest props without restarting
  const latest = useRef(props);
  latest.current = props;

  const { columns, rows } = state.waves[state.waveIndex];
  const size = boardCanvasSize(columns, rows);
  const scale = Math.min(1.6, box.w / size.width, box.h / size.height);
  const offsetX = (box.w - size.width * scale) / 2;
  const offsetY = box.h - size.height * scale; // the road runs to the bottom edge

  const rest = useMemo<Scene>(() => ({ wave: simStateToDataWave(state), station: stationFromSim(state) }), [state]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const draw = (scene: Scene, resting: boolean) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || box.w === 0) return;
    const dpr = window.devicePixelRatio || 1;
    const [w, h] = [Math.round(box.w * dpr), Math.round(box.h * dpr)];
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, box.w, box.h);
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // Sand and road run on to both sides of the board
    const side = offsetX / scale;
    ctx.save();
    ctx.translate(-side, 0);
    drawStationGround(ctx, size.width + side * 2, BOARD_PAD + rows * CELL_SIZE, 0, CELL_SIZE, EMPTY_COLUMNS);
    ctx.restore();

    const { highlightBlockIds, stepBadges, nextMove, poses } = latest.current;
    renderBoard(ctx, {
      wave: scene.wave,
      station: scene.station,
      showIds: true,
      showCoords: false,
      showOverlays: true,
      showKeyLinks: resting,
      poses: resting ? poses : scene.poses,
      highlightBlockIds: resting ? highlightBlockIds : undefined,
      stepBadges: resting ? stepBadges : undefined,
      activeMoveOverlay: resting ? (nextMove ?? null) : null,
    });
    drawEffects(ctx, scene);
  };
  const drawRef = useRef(draw);
  drawRef.current = draw;

  // At rest
  useEffect(() => {
    if (!animation) drawRef.current(rest, true);
  }, [animation, rest, box, props.poses, props.highlightBlockIds, props.stepBadges, props.nextMove]);

  // Moving
  useEffect(() => {
    if (!animation) return;
    let frame = 0;
    let index = 0;
    let elapsed = 0;
    let previous = performance.now();
    latest.current.onCaption?.(animation.segments[0]?.label ?? null);
    const tick = (now: number) => {
      const { speed, onCaption, onFinished } = latest.current;
      // A tab coming back from the background must not skip ahead
      elapsed += Math.min(100, now - previous) * speed;
      previous = now;
      while (index < animation.segments.length && elapsed >= animation.segments[index].duration) {
        elapsed -= animation.segments[index].duration;
        index++;
        const next = animation.segments[index];
        if (next) onCaption?.(next.label);
      }
      const segment = animation.segments[index];
      if (!segment) {
        onCaption?.(null);
        onFinished?.();
        return;
      }
      drawRef.current(segment.sceneAt(elapsed / segment.duration), false);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [animation]);

  const toCells = (e: { clientX: number; clientY: number }): StagePointer => {
    const r = canvasRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left - offsetX) / scale - BOARD_PAD) / CELL_SIZE,
      y: rows - ((e.clientY - r.top - offsetY) / scale - BOARD_PAD) / CELL_SIZE,
    };
  };

  return (
    <div ref={boxRef} className={`board-stage relative overflow-hidden rounded-xl ${className ?? ''}`}>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        style={{ cursor: props.onPointerDown ? 'grab' : undefined }}
        onPointerDown={(e) => {
          if (e.button !== 0 || !props.onPointerDown) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          props.onPointerDown(toCells(e));
        }}
        onPointerMove={(e) => props.onPointerMove?.(toCells(e))}
        onPointerUp={(e) => props.onPointerUp?.(toCells(e))}
      />
    </div>
  );
};
