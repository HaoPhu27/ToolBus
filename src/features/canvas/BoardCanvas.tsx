import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw, Maximize2 } from 'lucide-react';
import { getColorHex, getColorName } from '@/core/color/ColorManager';
import { directionLabel, rotateDirectionCW } from '@/core/constants/blockShapes';
import { DataWave, getWaveDimensions, MechanicObject } from '@/core/level/DataLevel';
import { convertDataBlockInfo, convertDataBus, isBlockType } from '@/core/level/DataLevelConvert';
import { GAME_COMPAT } from '@/core/constants/mechanics';
import {
  eraseAt,
  findCellOwner,
  moveObjects,
  moveRegion,
  placeMegaCrateAt,
  placeBlock,
  placeCellMechanic,
  placeCurtain,
  placeElevator,
  resizeGridEdge,
  rotateBlockAt,
  rotatePipeAt,
  setOneWayAt,
  setGateAt,
  splitObjects,
  updateBlocks,
} from '@/core/operations/LevelOperations';
import { brushFromBlock, brushToBlock, SelectedTarget, useEditorStore } from '@/store/useEditorStore';
import {
  BOARD_PAD,
  boardCanvasSize,
  CELL_SIZE,
  dataToScreen,
  getGhostBlockCells,
  renderBoard,
  screenToData,
} from './boardRenderer';
import { BalanceStrip } from './BalanceStrip';
import { drawGrass, drawGrassTuft } from './mechanicArt';
import { PipeLanes } from './PipeLanes';
import { MechanicPopover } from './MechanicPopover';
import { laneOverflow, layoutPipeLanes } from './laneLayout';
import { SelectionBar } from './SelectionBar';
import { busFromData, dockRects, Station } from './station';

interface Drag {
  x: number;
  y: number;
  cells: Array<{ x: number; y: number }>;
  walls: boolean;
  region?: { kind: 'elevator' | 'curtain'; id: number };
}

/** Sent by the F shortcut. */
export const FIT_BOARD_EVENT = 'buspop:fit-board';

export const BoardCanvas: React.FC = React.memo(() => {
  const level = useEditorStore((s) => s.level);
  const activeWaveIndex = useEditorStore((s) => s.activeWaveIndex);
  const toolMode = useEditorStore((s) => s.toolMode);
  const brush = useEditorStore((s) => s.brush);
  const selectedTarget = useEditorStore((s) => s.selectedTarget);
  const selectedBlockIds = useEditorStore((s) => s.selectedBlockIds);
  const highlightColorId = useEditorStore((s) => s.highlightColorId);
  const camera = useEditorStore((s) => s.camera);
  const showIds = useEditorStore((s) => s.showIds);
  const showCoords = useEditorStore((s) => s.showCoords);
  const showOverlays = useEditorStore((s) => s.showOverlays);
  const showKeyLinks = useEditorStore((s) => s.showKeyLinks);
  const activeModal = useEditorStore((s) => s.activeModal);

  const commitLevel = useEditorStore((s) => s.commitLevel);
  const setSelectedTarget = useEditorStore((s) => s.setSelectedTarget);
  const simRules = useEditorStore((s) => s.simRules);
  const toggleSelectedBlockId = useEditorStore((s) => s.toggleSelectedBlockId);
  const clearSelectedBlockIds = useEditorStore((s) => s.clearSelectedBlockIds);
  const patchBrush = useEditorStore((s) => s.patchBrush);
  const setCamera = useEditorStore((s) => s.setCamera);
  const resetCamera = useEditorStore((s) => s.resetCamera);
  const pushToast = useEditorStore((s) => s.pushToast);

  const wave = level.DataWaves[activeWaveIndex];
  const { columns, rows } = getWaveDimensions(wave);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(null);
  /** Objects being dragged: `cells` = one cell of each; `x`, `y` = where the pointer went down. */
  const [dragging, setDragging] = useState<Drag | null>(null);
  /** Whole cells the drag has moved so far. */
  const [dragShift, setDragShift] = useState({ dx: 0, dy: 0 });
  const liftedRef = useRef<HTMLCanvasElement>(null);
  const [elevDragStart, setElevDragStart] = useState<{ x: number; y: number } | null>(null);
  const [isPainting, setIsPainting] = useState<'paint' | 'erase' | 'wall' | 'unwall' | null>(null);
  const [panStart, setPanStart] = useState<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const spaceHeldRef = useRef(false);

  const { width: canvasLogicalW, height: canvasLogicalH } = boardCanvasSize(columns, rows);
  const stationTop = BOARD_PAD + rows * CELL_SIZE;
  const gridMiddle = BOARD_PAD + (rows * CELL_SIZE) / 2;
  const station = useMemo<Station>(() => {
    const metas = new Map((wave?.DataObjectBusMetas ?? []).map((m) => [m.BusID, m]));
    return {
      docks: Array.from({ length: GAME_COMPAT.DEFAULT_DOCK_COUNT }, (_, i) => {
        const v = wave?.DataBusQueue[i];
        return v === undefined ? null : busFromData(v, metas.get(convertDataBus(v).id));
      }),
      waiting: [],
      slots: simRules.queueCapacity,
      openSlots: Math.max(1, simRules.queueCapacity - simRules.lockedQueueSlots),
      selectedDock: selectedTarget?.kind === 'bus' ? selectedTarget.index : undefined,
    };
  }, [wave, simRules, selectedTarget]);

  /** Room the pipe niches need around the canvas, read when fitting. */
  const overflowRef = useRef({ left: 0, right: 0, top: 0 });
  /** Camera set by the last fit; while it is still in use, the board refits by itself. */
  const fittedRef = useRef<typeof camera | null>(null);

  const fitToBoard = useCallback(() => {
    const el = containerRef.current;
    if (!el || canvasLogicalW <= 0 || canvasLogicalH <= 0) return;
    // The +/- buttons beside the board scale with it; the balance strip on top does not
    const strip = 48;
    const { left, right, top } = overflowRef.current;
    const zoomW = (el.clientWidth - 16) / (canvasLogicalW + 116 + left + right);
    const zoomH = (el.clientHeight - strip - 40) / (canvasLogicalH + top);
    const zoom = Math.max(0.42, Math.min(1.5, zoomW, zoomH));
    fittedRef.current = {
      zoom: Math.floor(zoom * 100) / 100,
      panX: ((left - right) / 2) * zoom,
      panY: (strip + 40) / 2 - 4 + (top / 2) * zoom,
    };
    setCamera(fittedRef.current);
  }, [canvasLogicalW, canvasLogicalH, rows, setCamera]);

  useEffect(() => {
    window.addEventListener(FIT_BOARD_EVENT, fitToBoard);
    return () => window.removeEventListener(FIT_BOARD_EVENT, fitToBoard);
  }, [fitToBoard]);

  // Auto-fit cleanly whenever Level ID, grid dimensions, or container size change
  useEffect(() => {
    fitToBoard();
  }, [level.LevelId, columns, rows, fitToBoard]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => fitToBoard());
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitToBoard]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && document.activeElement?.tagName !== 'INPUT') {
        spaceHeldRef.current = true;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceHeldRef.current = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const getCellFromEvent = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const localX = ((e.clientX - rect.left) / rect.width) * canvasLogicalW;
      const localY = ((e.clientY - rect.top) / rect.height) * canvasLogicalH;
      return screenToData(localX, localY, columns, rows);
    },
    [canvasLogicalW, canvasLogicalH, columns, rows],
  );

  const dropBy = (drag: Drag, { dx, dy }: { dx: number; dy: number }) =>
    drag.region
      ? moveRegion(level, activeWaveIndex, drag.region.kind, drag.region.id, dx, dy)
      : moveObjects(level, activeWaveIndex, drag.cells, dx, dy, { walls: drag.walls });

  /** The picked-up objects on their own, drawn once per drag. */
  const lift = useMemo(() => {
    if (!dragging || !wave) return null;
    const { rest, lifted } = splitObjects(wave, dragging.cells, dragging.region);
    const canvas = document.createElement('canvas');
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvasLogicalW * dpr);
    canvas.height = Math.round(canvasLogicalH * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(dpr, dpr);
    if (dragging.walls) {
      for (const c of dragging.cells) {
        const { px, py } = dataToScreen(c.x, c.y, rows);
        drawGrass(ctx, px, py, CELL_SIZE, CELL_SIZE, 10);
        drawGrassTuft(ctx, px, py, c.x, c.y);
      }
    } else {
      renderBoard(ctx, { wave: lifted, station, objectsOnly: true, hidePipeQueues: true, showIds, showCoords: false, showOverlays: true, showKeyLinks: false });
    }
    return { rest, canvas };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging]);

  const dropCells = useMemo(() => {
    if (!dragging || !wave || (dragShift.dx === 0 && dragShift.dy === 0)) return null;
    const result = dropBy(dragging, dragShift);
    const { dx, dy } = result ?? dragShift;
    const covered = dragging.region
      ? regionCells(wave, dragging.region)
      : dragging.cells.flatMap((c) => {
          const owner = findCellOwner(wave, c.x, c.y);
          if (owner?.kind === 'block') return owner.cells;
          if (owner?.kind === 'megacrate') return areaCells(owner.megaCrate);
          return [c];
        });
    return { cells: covered.map((c) => ({ x: c.x + dx, y: c.y + dy })), valid: result !== null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging, dragShift, level]);

  // A drag follows the pointer on the whole window, so leaving the board does not drop the object
  useEffect(() => {
    if (!dragging) return;
    let shift = { dx: 0, dy: 0 };
    const travel = (e: MouseEvent) => {
      const scale = (canvasRef.current?.getBoundingClientRect().width ?? canvasLogicalW) / canvasLogicalW;
      return { x: (e.clientX - dragging.x) / scale, y: (e.clientY - dragging.y) / scale };
    };
    const onMove = (e: MouseEvent) => {
      const t = travel(e);
      if (liftedRef.current) liftedRef.current.style.transform = `translate(${t.x}px, ${t.y}px)`;
      const next = { dx: Math.round(t.x / CELL_SIZE), dy: -Math.round(t.y / CELL_SIZE) };
      if (next.dx !== shift.dx || next.dy !== shift.dy) {
        shift = next;
        setDragShift(next);
      }
    };
    const stop = () => {
      setDragging(null);
      setDragShift({ dx: 0, dy: 0 });
    };
    const onUp = (e: MouseEvent) => {
      onMove(e);
      finishDrag(dragging, shift);
      stop();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stop();
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging]);

  // The moving copy
  useEffect(() => {
    const target = liftedRef.current;
    if (!target || !lift) return;
    target.width = lift.canvas.width;
    target.height = lift.canvas.height;
    target.getContext('2d')?.drawImage(lift.canvas, 0, 0);
  }, [lift]);

  const lanes = useMemo(
    () => (showOverlays && wave ? layoutPipeLanes(lift?.rest ?? wave) : []),
    [showOverlays, wave, lift],
  );
  const overflow = laneOverflow(lanes, canvasLogicalW);
  if (!dragging) overflowRef.current = overflow;
  useEffect(() => {
    const [cur, fitted] = [useEditorStore.getState().camera, fittedRef.current];
    const untouched = fitted && cur.zoom === fitted.zoom && cur.panX === fitted.panX && cur.panY === fitted.panY;
    if (!dragging && untouched) fitToBoard();
  }, [dragging, overflow.left, overflow.right, overflow.top, fitToBoard]);

  const isCellFreeForPlacement = useCallback(
    (x: number, y: number): boolean => {
      if (!wave || x < 0 || y < 0 || x >= columns || y >= rows) return false;
      const owner = findCellOwner(wave, x, y);
      if (!owner) return false;
      return owner.kind === 'cell' && owner.mechanic === MechanicObject.Empty;
    },
    [wave, columns, rows],
  );

  const applyBrushAt = useCallback(
    (x: number, y: number, recordHistory = true) => {
      const curLevel = useEditorStore.getState().level;
      if (isBlockType(brush.mechanic)) {
        const res = placeBlock(
          curLevel,
          activeWaveIndex,
          x,
          y,
          { ...brushToBlock(brush), ID: 0 },
          false,
        );
        if (res.placed) {
          commitLevel(res.level, recordHistory);
          setSelectedTarget({ kind: 'cell', x, y });
        } else {
          pushToast('warning', 'Không thể đặt ở đây (bị chặn hoặc tràn bàn) — chuột phải để xoay hướng');
        }
      } else if (brush.mechanic === MechanicObject.MegaCrate) {
        const res = placeMegaCrateAt(curLevel, activeWaveIndex, x, y, brush.megaCrateCount, false);
        if (res.placed) commitLevel(res.level, recordHistory);
        else pushToast('warning', 'MegaCrate 2×2 cần 4 ô trống liên tiếp');
      } else if (brush.mechanic === MechanicObject.Empty) {
        commitLevel(eraseAt(curLevel, activeWaveIndex, x, y), recordHistory);
        setSelectedTarget({ kind: 'cell', x, y });
      } else {
        if (!isCellFreeForPlacement(x, y)) {
          pushToast('warning', 'Ô này là wall — dùng công cụ Wall để dời hoặc xoá');
          return;
        }
        const next = placeCellMechanic(curLevel, activeWaveIndex, x, y, brush.mechanic, {
          keyId: brush.keyId,
          hp: brush.hp,
          direction: brush.direction,
          defaultColor: brush.colorId,
        });
        commitLevel(next, recordHistory);
        setSelectedTarget({ kind: 'cell', x, y });
      }
    },
    [activeWaveIndex, brush, commitLevel, setSelectedTarget, isCellFreeForPlacement, pushToast],
  );

  /**
   * What the tool in hand would edit on this cell instead of placing something new. `plain-block` = a block without a
   * mechanic, which takes the one in hand.
   */
  const placedAt = (cell: { x: number; y: number }): NonNullable<SelectedTarget> | 'plain-block' | null => {
    if (!wave) return null;
    const inside = ({ Position, Arena }: Area) =>
      cell.x >= Position.X && cell.x < Position.X + Arena.X && cell.y >= Position.Y && cell.y < Position.Y + Arena.Y;
    const onCell = ({ Position }: { Position: { X: number; Y: number } }) => Position.X === cell.x && Position.Y === cell.y;
    if (toolMode === 'curtain' || toolMode === 'elevator') {
      const list: Array<Area & { ID: number }> = toolMode === 'curtain' ? wave.DataObjectCurtains : wave.DataObjectElevators;
      const region = list.find(inside);
      return region ? { kind: toolMode, id: region.ID } : null;
    }
    if (toolMode === 'gate' || toolMode === 'oneway') {
      return (toolMode === 'gate' ? wave.DataObjectGates : wave.DataObjectOneWays).some(onCell) ? { kind: toolMode, ...cell } : null;
    }
    if (toolMode !== 'megacrate' && (toolMode !== 'paint' || brush.mechanic === MechanicObject.Empty)) return null;
    const owner = findCellOwner(wave, cell.x, cell.y);
    if (owner?.kind === 'megacrate') return { kind: 'megacrate', id: owner.megaCrate.ID };
    if (owner?.kind === 'block') {
      const takesBrush =
        toolMode === 'paint' &&
        owner.info.Type === MechanicObject.Block &&
        isBlockType(brush.mechanic) &&
        brush.mechanic !== MechanicObject.Block;
      return takesBrush ? 'plain-block' : { kind: 'cell', x: owner.originX, y: owner.originY };
    }
    const taken = owner && owner.mechanic !== MechanicObject.Empty && owner.mechanic !== MechanicObject.Wall;
    return taken ? { kind: 'cell', ...cell } : null;
  };

  /** Cells covered by an object, for outlining it and placing its editor. */
  const cellsOf = (target: NonNullable<SelectedTarget>): Array<{ x: number; y: number }> => {
    if (!wave || target.kind === 'bus') return [];
    if (target.kind === 'curtain' || target.kind === 'elevator') return regionCells(wave, target);
    if (target.kind === 'megacrate') {
      const crate = wave.DataObjectMegaCrates.find((m) => m.ID === target.id);
      return crate ? areaCells(crate) : [];
    }
    const owner = target.kind === 'cell' ? findCellOwner(wave, target.x, target.y) : null;
    return owner?.kind === 'block' ? owner.cells : [{ x: target.x, y: target.y }];
  };

  const measureSelection = (): DOMRect | null => {
    const canvas = canvasRef.current;
    const cells = selectedTarget ? cellsOf(selectedTarget) : [];
    if (!canvas || cells.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    const k = rect.width / canvasLogicalW;
    const spots = cells.map((p) => dataToScreen(p.x, p.y, rows));
    const [x0, y0] = [Math.min(...spots.map((p) => p.px)), Math.min(...spots.map((p) => p.py))];
    const [x1, y1] = [Math.max(...spots.map((p) => p.px)) + CELL_SIZE, Math.max(...spots.map((p) => p.py)) + CELL_SIZE];
    return new DOMRect(rect.left + x0 * k, rect.top + y0 * k, (x1 - x0) * k, (y1 - y0) * k);
  };

  // Hovering something this tool would edit outlines it instead of showing a blocked ghost
  const editable = hoverCell && !dragging && !elevDragStart ? placedAt(hoverCell) : null;
  const editableCells =
    editable && hoverCell ? cellsOf(editable === 'plain-block' ? { kind: 'cell', ...hoverCell } : editable) : null;

  const ghostCells = useMemo(() => {
    if (!hoverCell || !wave) return null;
    if (dragging) return null;
    if (toolMode === 'wall') {
      const owner = findCellOwner(wave, hoverCell.x, hoverCell.y);
      const isWall = owner?.kind === 'cell' && owner.mechanic === MechanicObject.Wall;
      return { cells: [hoverCell], colorHex: '#5F9A2C', valid: isWall || isCellFreeForPlacement(hoverCell.x, hoverCell.y) };
    }
    if ((toolMode === 'elevator' || toolMode === 'curtain') && elevDragStart) {
      const minX = Math.min(elevDragStart.x, hoverCell.x);
      const maxX = Math.max(elevDragStart.x, hoverCell.x);
      const minY = Math.min(elevDragStart.y, hoverCell.y);
      const maxY = Math.max(elevDragStart.y, hoverCell.y);
      const cells: Array<{ x: number; y: number }> = [];
      for (let yy = minY; yy <= maxY; yy++) {
        for (let xx = minX; xx <= maxX; xx++) cells.push({ x: xx, y: yy });
      }
      return { cells, colorHex: toolMode === 'curtain' ? '#C79BF2' : '#14D9B4', valid: true };
    }
    if (toolMode === 'megacrate' || (toolMode === 'paint' && brush.mechanic === MechanicObject.MegaCrate)) {
      const cells = [
        { x: hoverCell.x, y: hoverCell.y },
        { x: hoverCell.x + 1, y: hoverCell.y },
        { x: hoverCell.x, y: hoverCell.y + 1 },
        { x: hoverCell.x + 1, y: hoverCell.y + 1 },
      ];
      const valid = cells.every((c) => isCellFreeForPlacement(c.x, c.y));
      return { cells, colorHex: '#C28240', valid };
    }
    if (toolMode === 'paint') {
      if (isBlockType(brush.mechanic)) {
        const cells = getGhostBlockCells(hoverCell, brush.blockType, brush.direction);
        const valid = cells.every((c) => isCellFreeForPlacement(c.x, c.y));
        const hex = brush.mechanic === MechanicObject.Stone ? '#7B8498' : getColorHex(brush.colorId);
        return { cells, colorHex: hex, valid };
      }
      const isTerrain = brush.mechanic === MechanicObject.Empty;
      const valid = isTerrain || isCellFreeForPlacement(hoverCell.x, hoverCell.y);
      const isDir =
        brush.mechanic === MechanicObject.GlassPipe || brush.mechanic === MechanicObject.Pipe;
      return {
        cells: [hoverCell],
        colorHex: getColorHex(brush.colorId),
        valid,
        direction: isDir ? brush.direction : undefined,
      };
    }
    if (toolMode === 'oneway' || toolMode === 'gate' || toolMode === 'elevator' || toolMode === 'curtain') {
      return {
        cells: [hoverCell],
        colorHex: toolMode === 'curtain' ? '#C79BF2' : toolMode === 'elevator' ? '#14D9B4' : getColorHex(brush.colorId),
        valid: true,
        direction: toolMode === 'oneway' ? brush.direction : undefined,
      };
    }
    return null;
  }, [hoverCell, wave, dragging, toolMode, elevDragStart, brush, isCellFreeForPlacement]);

  // Draw canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !wave) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvasLogicalW * dpr);
    canvas.height = Math.round(canvasLogicalH * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, canvasLogicalW, canvasLogicalH);

    renderBoard(ctx, {
      wave: lift?.rest ?? wave,
      hidePipeQueues: showOverlays,
      dropCells: dropCells ?? (editableCells && { cells: editableCells, valid: true }),
      station,
      showIds,
      showCoords,
      showOverlays,
      showKeyLinks,
      selectedCell: selectedTarget && 'x' in selectedTarget && !dragging ? { x: selectedTarget.x, y: selectedTarget.y } : null,
      selectedMegaCrateId: selectedTarget?.kind === 'megacrate' ? selectedTarget.id : null,
      selectedElevatorId: selectedTarget?.kind === 'elevator' ? selectedTarget.id : null,
      selectedCurtainId: selectedTarget?.kind === 'curtain' ? selectedTarget.id : null,
      selectedBlockIds,
      highlightColorId,
      hoverCell: dragging ? null : hoverCell,
      ghostCells: editableCells ? null : ghostCells,
    });
    if (lift) {
      // What was picked up stays faintly visible where it came from
      ctx.globalAlpha = 0.3;
      ctx.drawImage(lift.canvas, 0, 0, canvasLogicalW, canvasLogicalH);
    }
    ctx.restore();
  }, [
    wave,
    dragging,
    lift,
    dropCells,
    station,
    canvasLogicalW,
    canvasLogicalH,
    showIds,
    showCoords,
    showOverlays,
    showKeyLinks,
    selectedTarget,
    selectedBlockIds,
    highlightColorId,
    hoverCell,
    ghostCells,
    // editableCells is derived from these and from hoverCell and wave
    toolMode,
    brush.mechanic,
    elevDragStart,
  ]);

  const eraseWall = (from: typeof level, cell: { x: number; y: number }) => {
    const owner = findCellOwner(from.DataWaves[activeWaveIndex], cell.x, cell.y);
    const isWall = owner?.kind === 'cell' && owner.mechanic === MechanicObject.Wall;
    return isWall ? eraseAt(from, activeWaveIndex, cell.x, cell.y, { walls: true }) : from;
  };

  const finishDrag = (drag: Drag, shift: { dx: number; dy: number }) => {
    if (shift.dx === 0 && shift.dy === 0) {
      // A plain click: the Wall tool takes the wall away, Select keeps just this block selected
      if (drag.walls) commitLevel(eraseWall(level, drag.cells[0]));
      else if (drag.cells.length > 1) clearSelectedBlockIds();
      return;
    }
    const moved = dropBy(drag, shift);
    if (!moved) {
      pushToast('warning', drag.walls ? 'Không đủ chỗ để đổi' : 'Không đặt được lên wall. Muốn sửa wall, chọn công cụ Wall (W)');
    } else if (moved.level !== level) {
      commitLevel(moved.level);
      if (selectedTarget?.kind === 'cell') {
        setSelectedTarget({ kind: 'cell', x: selectedTarget.x + moved.dx, y: selectedTarget.y + moved.dy });
      }
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button === 1 || (e.button === 0 && spaceHeldRef.current)) {
      e.preventDefault();
      setPanStart({ x: e.clientX, y: e.clientY, panX: camera.panX, panY: camera.panY });
      return;
    }

    const cell = getCellFromEvent(e);
    if (!cell && e.button === 0) {
      // A bus standing at a dock can be picked right here
      const rect = e.currentTarget.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * canvasLogicalW;
      const y = ((e.clientY - rect.top) / rect.height) * canvasLogicalH;
      const dock = dockRects(canvasLogicalW, stationTop, station.docks.length).findIndex(
        (r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h,
      );
      if (dock >= 0 && station.docks[dock]) {
        useEditorStore.getState().setToolMode('select');
        setSelectedTarget({ kind: 'bus', index: dock });
      }
    }
    if (!cell || !wave) return;

    if (toolMode === 'wall') {
      e.preventDefault();
      const owner = findCellOwner(wave, cell.x, cell.y);
      const isWall = owner?.kind === 'cell' && owner.mechanic === MechanicObject.Wall;
      if (e.button === 2) {
        commitLevel(eraseWall(level, cell));
        setIsPainting('unwall');
      } else if (e.button === 0 && isWall) {
        setDragging({ x: e.clientX, y: e.clientY, cells: [cell], walls: true });
      } else if (e.button === 0) {
        if (!isCellFreeForPlacement(cell.x, cell.y)) {
          pushToast('warning', 'Ô đang có vật khác, hãy dời vật đó trước khi đặt wall');
          return;
        }
        commitLevel(placeCellMechanic(level, activeWaveIndex, cell.x, cell.y, MechanicObject.Wall));
        setIsPainting('wall');
      }
      return;
    }

    // Right click: Shift+Right erases; Right-Click ROTATES direction CW 90°!
    if (e.button === 2) {
      e.preventDefault();
      if (e.shiftKey) {
        commitLevel(eraseAt(level, activeWaveIndex, cell.x, cell.y));
        setIsPainting('erase');
        return;
      }
      if (toolMode === 'select') {
        const owner = findCellOwner(wave, cell.x, cell.y);
        if (owner?.kind === 'block') {
          const rotated = rotateBlockAt(level, activeWaveIndex, cell.x, cell.y);
          if (rotated) commitLevel(rotated);
          else pushToast('warning', 'Không thể xoay khối (bị chặn hoặc tràn bàn)');
          return;
        }
        if (
          owner?.kind === 'cell' &&
          (owner.mechanic === MechanicObject.GlassPipe || owner.mechanic === MechanicObject.Pipe)
        ) {
          commitLevel(rotatePipeAt(level, activeWaveIndex, cell.x, cell.y));
          return;
        }
        const existingOneWay = wave.DataObjectOneWays.find(
          (a) => a.Position.X === cell.x && a.Position.Y === cell.y,
        );
        if (existingOneWay) {
          commitLevel(setOneWayAt(level, activeWaveIndex, cell.x, cell.y, rotateDirectionCW(existingOneWay.Direction)));
          return;
        }
      }
      // Rotate held brush direction live on the map!
      patchBrush({ direction: rotateDirectionCW(brush.direction) });
      return;
    }

    if (e.button !== 0) return;

    // Alt+Left: Eyedropper
    if (e.altKey || toolMode === 'eyedropper') {
      const owner = findCellOwner(wave, cell.x, cell.y);
      if (owner?.kind === 'block') {
        patchBrush(brushFromBlock(owner.info, brush));
        pushToast('info', `Đã hút màu #${owner.info.IDColor} (${MechanicObject[owner.info.Type]})`);
      }
      return;
    }

    // Whatever tool is in hand, a click on something already placed there picks it up for editing
    const found = placedAt(cell);
    if (found === 'plain-block') {
      const owner = findCellOwner(wave, cell.x, cell.y);
      if (owner?.kind !== 'block') return;
      commitLevel(
        updateBlocks(level, activeWaveIndex, [owner.info.ID], ({ ID, IDColor, BlockType, Direction }) => ({
          ...brushToBlock({ ...brush, colorId: IDColor }),
          ID,
          BlockType,
          Direction,
        })),
      );
      setSelectedTarget({ kind: 'cell', x: owner.originX, y: owner.originY });
      return;
    }
    if (found) {
      useEditorStore.getState().setToolMode('select');
      clearSelectedBlockIds();
      setSelectedTarget(found);
      if (found.kind === 'gate' || found.kind === 'oneway') return;
      const region = found.kind === 'curtain' || found.kind === 'elevator' ? found : undefined;
      setDragging({ x: e.clientX, y: e.clientY, walls: false, cells: region ? [] : [cell], region });
      return;
    }

    if (toolMode === 'paint') {
      applyBrushAt(cell.x, cell.y);
      if (!isBlockType(brush.mechanic)) setIsPainting('paint');
      return;
    }

    if (toolMode === 'erase') {
      commitLevel(eraseAt(level, activeWaveIndex, cell.x, cell.y));
      setIsPainting('erase');
      return;
    }

    if (toolMode === 'oneway') {
      commitLevel(setOneWayAt(level, activeWaveIndex, cell.x, cell.y, brush.direction));
      setSelectedTarget({ kind: 'oneway', x: cell.x, y: cell.y });
      return;
    }

    if (toolMode === 'gate') {
      commitLevel(setGateAt(level, activeWaveIndex, cell.x, cell.y, brush.colorId));
      setSelectedTarget({ kind: 'gate', x: cell.x, y: cell.y });
      return;
    }

    if (toolMode === 'megacrate') {
      const res = placeMegaCrateAt(level, activeWaveIndex, cell.x, cell.y, brush.megaCrateCount, false);
      if (res.placed) commitLevel(res.level);
      else pushToast('warning', 'MegaCrate 2×2 cần 4 ô trống liên tiếp trong bàn');
      return;
    }

    if (toolMode === 'elevator' || toolMode === 'curtain') {
      setElevDragStart(cell);
      return;
    }

    if (toolMode === 'connect') {
      const owner = findCellOwner(wave, cell.x, cell.y);
      if (owner?.kind === 'block') {
        toggleSelectedBlockId(owner.info.ID);
      }
      return;
    }

    // Default Select mode
    const owner = findCellOwner(wave, cell.x, cell.y);
    if (owner?.kind === 'megacrate') {
      setSelectedTarget({ kind: 'megacrate', id: owner.megaCrate.ID });
      setDragging({ x: e.clientX, y: e.clientY, cells: [cell], walls: false });
      return;
    }
    if (owner?.kind === 'block') {
      if (e.shiftKey) {
        toggleSelectedBlockId(owner.info.ID);
        return;
      }
      setSelectedTarget({ kind: 'cell', x: owner.originX, y: owner.originY });
      // Dragging one block of a selection takes the whole selection along
      const group = selectedBlockIds.length > 1 && selectedBlockIds.includes(owner.info.ID);
      if (!group) clearSelectedBlockIds();
      const cells = group
        ? wave.DataMapTanks.flatMap((row, y) =>
            row.Values.flatMap((v, x) => {
              const info = convertDataBlockInfo(v);
              return info && selectedBlockIds.includes(info.ID) ? [{ x, y }] : [];
            }),
          )
        : [cell];
      setDragging({ x: e.clientX, y: e.clientY, cells, walls: false });
      return;
    }
    if (owner?.kind === 'cell' && owner.mechanic !== MechanicObject.Empty && owner.mechanic !== MechanicObject.Wall) {
      clearSelectedBlockIds();
      setSelectedTarget({ kind: 'cell', x: cell.x, y: cell.y });
      setDragging({ x: e.clientX, y: e.clientY, cells: [cell], walls: false });
      return;
    }

    // Check if clicking an elevator floor
    const elev = wave.DataObjectElevators.find(
      (el) =>
        cell.x >= el.Position.X &&
        cell.x < el.Position.X + el.Arena.X &&
        cell.y >= el.Position.Y &&
        cell.y < el.Position.Y + el.Arena.Y,
    );
    if (elev && owner?.kind === 'cell' && owner.mechanic === MechanicObject.Empty) {
      setSelectedTarget({ kind: 'elevator', id: elev.ID });
      setDragging({ x: e.clientX, y: e.clientY, cells: [], walls: false, region: { kind: 'elevator', id: elev.ID } });
      return;
    }
    const curtain = wave.DataObjectCurtains.find(
      (c) =>
        cell.x >= c.Position.X &&
        cell.x < c.Position.X + c.Arena.X &&
        cell.y >= c.Position.Y &&
        cell.y < c.Position.Y + c.Arena.Y,
    );
    if (curtain && owner?.kind === 'cell' && owner.mechanic === MechanicObject.Empty) {
      setSelectedTarget({ kind: 'curtain', id: curtain.ID });
      setDragging({ x: e.clientX, y: e.clientY, cells: [], walls: false, region: { kind: 'curtain', id: curtain.ID } });
      return;
    }

    clearSelectedBlockIds();
    const onCell = ({ Position }: { Position: { X: number; Y: number } }) => Position.X === cell.x && Position.Y === cell.y;
    const kind = wave.DataObjectGates.some(onCell) ? 'gate' : wave.DataObjectOneWays.some(onCell) ? 'oneway' : 'cell';
    setSelectedTarget({ kind, x: cell.x, y: cell.y });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (panStart) {
      setCamera({
        panX: panStart.panX + (e.clientX - panStart.x),
        panY: panStart.panY + (e.clientY - panStart.y),
      });
      return;
    }

    const cell = getCellFromEvent(e);
    setHoverCell(cell);
    if (!cell) return;

    if (isPainting === 'erase') {
      commitLevel(eraseAt(useEditorStore.getState().level, activeWaveIndex, cell.x, cell.y), false);
    } else if (isPainting === 'wall') {
      if (isCellFreeForPlacement(cell.x, cell.y)) {
        const cur = useEditorStore.getState().level;
        commitLevel(placeCellMechanic(cur, activeWaveIndex, cell.x, cell.y, MechanicObject.Wall), false);
      }
    } else if (isPainting === 'unwall') {
      commitLevel(eraseWall(useEditorStore.getState().level, cell), false);
    } else if (isPainting === 'paint' && brush.mechanic === MechanicObject.Empty) {
      applyBrushAt(cell.x, cell.y, false);
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (panStart) {
      setPanStart(null);
      return;
    }
    setIsPainting(null);

    const cell = getCellFromEvent(e);

    if (elevDragStart && cell) {
      const minX = Math.min(elevDragStart.x, cell.x);
      const minY = Math.min(elevDragStart.y, cell.y);
      const w = Math.abs(cell.x - elevDragStart.x) + 1;
      const h = Math.abs(cell.y - elevDragStart.y) + 1;
      const next =
        toolMode === 'curtain'
          ? placeCurtain(level, activeWaveIndex, minX, minY, w, h, brush.curtainScore)
          : placeElevator(level, activeWaveIndex, minX, minY, w, h, brush.colorId);
      commitLevel(next);
      setElevDragStart(null);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const cell = getCellFromEvent(e);
    if (!cell) return;
    const rotated = rotateBlockAt(level, activeWaveIndex, cell.x, cell.y);
    if (rotated) {
      commitLevel(rotated);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const cur = useEditorStore.getState().camera;
    const nextZoom = Math.max(0.42, Math.min(2.4, Number((cur.zoom * factor).toFixed(3))));
    // Keep the point under the cursor in place
    const rect = e.currentTarget.getBoundingClientRect();
    const [cx, cy] = [e.clientX - rect.left - rect.width / 2, e.clientY - rect.top - rect.height / 2];
    const ratio = nextZoom / cur.zoom;
    setCamera({ zoom: nextZoom, panX: cx - (cx - cur.panX) * ratio, panY: cy - (cy - cur.panY) * ratio });
  };

  const handleResize = (edge: 'top' | 'bottom' | 'left' | 'right', delta: 1 | -1) => {
    commitLevel(resizeGridEdge(level, edge, delta));
  };

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      className="board-stage relative flex min-h-0 min-w-0 flex-1 basis-0 flex-col items-center justify-center overflow-hidden select-none"
      style={{ borderRadius: 'var(--radius-panel)' }}
    >
      <BalanceStrip />
      <SelectionBar />
      {selectedTarget && selectedTarget.kind !== 'bus' && toolMode === 'select' && selectedBlockIds.length < 2 && !dragging && !panStart && !activeModal && (
        <MechanicPopover key={JSON.stringify(selectedTarget)} target={selectedTarget} measure={measureSelection} />
      )}

      {/* Floating Bottom-Left Live Cursor / Held Piece HUD */}
      <div
        className="glass-panel absolute bottom-3 left-3 z-20 flex items-center gap-2 px-2.5 py-1.5 text-[11px] text-[#C4C9D6]"
        style={{ borderRadius: '11px', boxShadow: 'var(--shadow-pill)' }}
      >
        {hoverCell && (
          <span className="font-mono-num font-semibold text-white">
            ({hoverCell.x}, {hoverCell.y})
          </span>
        )}
        {toolMode === 'paint' ? (
          <span>
            Đang cầm <strong className="text-white">{MechanicObject[brush.mechanic]}</strong>{' '}
            <span className="text-[#7F8699]">({directionLabel(brush.direction)})</span> •{' '}
            <span className="text-[#66B2FF]">Chuột phải xoay</span> •{' '}
            <span className="text-[#7F8699]">Esc thả</span>
          </span>
        ) : hoverCell && wave ? (
          (() => {
            const owner = findCellOwner(wave, hoverCell.x, hoverCell.y);
            if (!owner) return null;
            if (owner.kind === 'block') {
              return (
                <span>
                  Khối <strong className="text-white">#{owner.info.ID}</strong> ({MechanicObject[owner.info.Type]} •{' '}
                  {owner.info.IDColor > 0 ? getColorName(owner.info.IDColor) : 'Stone'})
                </span>
              );
            }
            if (owner.kind === 'megacrate') {
              return (
                <span>
                  MegaCrate <strong className="text-white">#{owner.megaCrate.ID}</strong> (Count {owner.megaCrate.Count})
                </span>
              );
            }
            return <span className="text-[#7F8699]">{MechanicObject[owner.mechanic]}</span>;
          })()
        ) : (
          <span className="text-[#7F8699]">Chế độ: {toolMode}</span>
        )}
      </div>

      {/* Floating Zoom & Grid Size HUD Pill */}
      <div
        className="glass-panel absolute right-3 bottom-3 z-20 flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#C4C9D6]"
        style={{ borderRadius: '11px', boxShadow: 'var(--shadow-pill)' }}
      >
        <span className="tabular-nums font-medium text-white">
          {columns}×{rows}
        </span>
        <span className="text-white/20">|</span>
        <button
          onClick={() => setCamera({ zoom: Math.max(0.45, camera.zoom - 0.15) })}
          className="rounded p-0.5 hover:bg-white/10 hover:text-white"
          title="Thu nhỏ"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="w-10 text-center tabular-nums">{Math.round(camera.zoom * 100)}%</span>
        <button
          onClick={() => setCamera({ zoom: Math.min(2.4, camera.zoom + 0.15) })}
          className="rounded p-0.5 hover:bg-white/10 hover:text-white"
          title="Phóng to"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={fitToBoard}
          className="ml-0.5 rounded p-0.5 hover:bg-white/10 hover:text-white"
          title="Vừa khung hình (Fit)"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={resetCamera}
          className="rounded p-0.5 hover:bg-white/10 hover:text-white"
          title="Reset 100%"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Transformed Canvas + 4-Edge Resize Controls */}
      <div
        className="relative flex items-center justify-center"
        style={{
          transform: `translate(${camera.panX}px, ${camera.panY}px) scale(${camera.zoom})`,
          transformOrigin: 'center center',
        }}
      >
        <div className="station-band" style={{ top: stationTop }} />
        {/* Resize buttons at each edge of the grid */}
        <EdgeControl name="Hàng trên" edge="top" onResize={handleResize} horizontal style={{ bottom: canvasLogicalH + overflow.top, left: '50%', transform: 'translateX(-50%)' }} />
        <EdgeControl name="Hàng dưới" edge="bottom" onResize={handleResize} style={{ right: canvasLogicalW + (overflow.left ? overflow.left + 4 : 0), top: stationTop - 6 }} />
        <EdgeControl name="Cột trái" edge="left" onResize={handleResize} style={{ right: canvasLogicalW + (overflow.left ? overflow.left + 4 : 0), top: gridMiddle, transform: 'translateY(-50%)' }} />
        <EdgeControl name="Cột phải" edge="right" onResize={handleResize} style={{ left: canvasLogicalW + (overflow.right ? overflow.right + 4 : 0), top: gridMiddle, transform: 'translateY(-50%)' }} />

        <canvas
          ref={canvasRef}
          style={{ width: canvasLogicalW, height: canvasLogicalH }}
          className="relative cursor-crosshair"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            setHoverCell(null);
            setIsPainting(null);
            setPanStart(null);
            setElevDragStart(null);
          }}
          onDoubleClick={handleDoubleClick}
          onContextMenu={(e) => e.preventDefault()}
        />
        <PipeLanes lanes={lanes} />
        {dragging && (
          <canvas
            ref={liftedRef}
            className="pointer-events-none absolute top-0 left-0 z-20 opacity-75"
            style={{ width: canvasLogicalW, height: canvasLogicalH, filter: 'drop-shadow(0 9px 7px rgba(0,0,0,0.45))' }}
          />
        )}
      </div>
    </div>
  );
});

type Area = { Position: { X: number; Y: number }; Arena: { X: number; Y: number } };

function areaCells({ Position, Arena }: Area): Array<{ x: number; y: number }> {
  return Array.from({ length: Arena.X * Arena.Y }, (_, i) => ({
    x: Position.X + (i % Arena.X),
    y: Position.Y + Math.floor(i / Arena.X),
  }));
}

function regionCells(wave: DataWave, region: { kind: 'elevator' | 'curtain'; id: number }) {
  const list: Array<Area & { ID: number }> = region.kind === 'elevator' ? wave.DataObjectElevators : wave.DataObjectCurtains;
  const area = list.find((r) => r.ID === region.id);
  return area ? areaCells(area) : [];
}

type Edge = 'top' | 'bottom' | 'left' | 'right';

const EdgeControl: React.FC<{
  name: string;
  edge: Edge;
  onResize: (edge: Edge, delta: 1 | -1) => void;
  horizontal?: boolean;
  style: React.CSSProperties;
}> = ({ name, edge, onResize, horizontal, style }) => (
  <div className={`absolute flex items-center gap-1 ${horizontal ? '' : 'w-[54px] flex-col'}`} style={style}>
    <span className="text-[11px] leading-tight font-bold whitespace-nowrap text-[#2F5210]">{name}</span>
    {([1, -1] as const).map((delta) => (
      <button
        key={delta}
        type="button"
        onClick={() => onResize(edge, delta)}
        title={`${delta === 1 ? 'Thêm' : 'Xoá'} ${name.toLowerCase()}`}
        className="ios-btn flex h-8 w-10 items-center justify-center rounded-[9px] text-[17px] font-bold"
        style={{ color: delta === 1 ? '#7CE89A' : '#FF9B95' }}
      >
        {delta === 1 ? '+' : '−'}
      </button>
    ))}
  </div>
);
