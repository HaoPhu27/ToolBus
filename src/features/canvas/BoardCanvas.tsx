import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw, Maximize2 } from 'lucide-react';
import { getColorHex, getColorName, getContrastText } from '@/core/color/ColorManager';
import { computePassengerBalance } from '@/core/validator/LevelValidator';
import { directionLabel, getBlockCells, rotateDirectionCW } from '@/core/constants/blockShapes';
import { DataBlockInfo, getWaveDimensions, MechanicObject } from '@/core/level/DataLevel';
import { convertDataBus, isBlockType } from '@/core/level/DataLevelConvert';
import { GAME_COMPAT } from '@/core/constants/mechanics';
import {
  addConnection,
  eraseAt,
  findCellOwner,
  moveBlock,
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
} from '@/core/operations/LevelOperations';
import { brushFromBlock, useEditorStore } from '@/store/useEditorStore';
import {
  BOARD_PAD,
  boardCanvasSize,
  CELL_SIZE,
  getGhostBlockCells,
  renderBoard,
  screenToData,
} from './boardRenderer';
import { busFromData, dockRects, Station } from './station';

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

  const commitLevel = useEditorStore((s) => s.commitLevel);
  const setSelectedTarget = useEditorStore((s) => s.setSelectedTarget);
  const setInspectorTab = useEditorStore((s) => s.setInspectorTab);
  const simRules = useEditorStore((s) => s.simRules);
  const setHighlightColorId = useEditorStore((s) => s.setHighlightColorId);
  const toggleSelectedBlockId = useEditorStore((s) => s.toggleSelectedBlockId);
  const clearSelectedBlockIds = useEditorStore((s) => s.clearSelectedBlockIds);
  const patchBrush = useEditorStore((s) => s.patchBrush);
  const setCamera = useEditorStore((s) => s.setCamera);
  const resetCamera = useEditorStore((s) => s.resetCamera);
  const pushToast = useEditorStore((s) => s.pushToast);

  const wave = level.DataWaves[activeWaveIndex];
  const { columns, rows } = getWaveDimensions(wave);
  const balance = useMemo(() => computePassengerBalance(level, activeWaveIndex), [level, activeWaveIndex]);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(null);
  const [draggingBlock, setDraggingBlock] = useState<{
    originX: number;
    originY: number;
    offsetX: number;
    offsetY: number;
    info: DataBlockInfo;
  } | null>(null);
  const [elevDragStart, setElevDragStart] = useState<{ x: number; y: number } | null>(null);
  const [isPainting, setIsPainting] = useState<'paint' | 'erase' | null>(null);
  const [panStart, setPanStart] = useState<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const spaceHeldRef = useRef(false);

  const { width: canvasLogicalW, height: canvasLogicalH } = boardCanvasSize(columns, rows);
  const stationTop = BOARD_PAD + rows * CELL_SIZE;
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

  const fitToBoard = useCallback(() => {
    const el = containerRef.current;
    if (!el || canvasLogicalW <= 0 || canvasLogicalH <= 0) return;
    // The +/- buttons beside the board scale with it; the balance strip on top does not
    const strip = 48;
    const zoomW = (el.clientWidth - 16) / (canvasLogicalW + (rows < 5 ? 400 : 210));
    const zoomH = (el.clientHeight - strip) / canvasLogicalH;
    const zoom = Math.max(0.42, Math.min(1.5, zoomW, zoomH));
    setCamera({ zoom: Math.floor(zoom * 100) / 100, panX: 0, panY: strip / 2 });
  }, [canvasLogicalW, canvasLogicalH, rows, setCamera]);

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

  const isCellFreeForPlacement = useCallback(
    (x: number, y: number, ignoreBlockId?: number): boolean => {
      if (!wave || x < 0 || y < 0 || x >= columns || y >= rows) return false;
      const owner = findCellOwner(wave, x, y);
      if (!owner) return false;
      if (owner.kind === 'cell' && owner.mechanic === MechanicObject.Empty) return true;
      if (ignoreBlockId !== undefined && owner.kind === 'block' && owner.info.ID === ignoreBlockId) return true;
      return false;
    },
    [wave, columns, rows],
  );

  const applyBrushAt = useCallback(
    (x: number, y: number, recordHistory = true) => {
      const curLevel = useEditorStore.getState().level;
      if (isBlockType(brush.mechanic)) {
        const isWrap = brush.mechanic === MechanicObject.Ice || brush.mechanic === MechanicObject.ChainLock;
        const isStone =
          brush.mechanic === MechanicObject.Stone || (isWrap && brush.iceInnerType === MechanicObject.Stone);
        const res = placeBlock(
          curLevel,
          activeWaveIndex,
          x,
          y,
          {
            Type: brush.mechanic,
            IDColor: isStone ? 0 : brush.colorId,
            InnerColor: brush.innerColorId,
            BlockType: brush.blockType,
            Direction: brush.direction,
            Ice: brush.mechanic === MechanicObject.Ice ? brush.iceLayers : 0,
            InnerType: isWrap ? brush.iceInnerType : MechanicObject.Empty,
            KeyId: brush.keyId,
            ChainKeyId: brush.mechanic === MechanicObject.ChainLock ? brush.chainKeyId : 0,
            ChainKeyCount: brush.mechanic === MechanicObject.ChainLock ? brush.chainKeyCount : 0,
            Hidden: brush.turns,
            Bomb: brush.turns,
            Axis: brush.axis,
            LockColor: brush.innerColorId,
            CrateColor: brush.innerColorId,
            QueueKey: brush.mechanic === MechanicObject.QueueKey,
          },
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
      } else if (brush.mechanic === MechanicObject.Empty || brush.mechanic === MechanicObject.Wall) {
        const next = placeCellMechanic(curLevel, activeWaveIndex, x, y, brush.mechanic, {
          keyId: brush.keyId,
          hp: brush.hp,
          direction: brush.direction,
          defaultColor: brush.colorId,
        });
        commitLevel(next, recordHistory);
        setSelectedTarget({ kind: 'cell', x, y });
      } else {
        if (!isCellFreeForPlacement(x, y)) {
          pushToast('warning', 'Ô đã có vật khác — hãy xoá trước khi đặt');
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

  const ghostCells = useMemo(() => {
    if (!hoverCell || !wave) return null;
    if (draggingBlock) {
      const newOx = hoverCell.x - draggingBlock.offsetX;
      const newOy = hoverCell.y - draggingBlock.offsetY;
      const cells = getBlockCells(newOx, newOy, draggingBlock.info.BlockType, draggingBlock.info.Direction);
      const valid = cells.every((c) => isCellFreeForPlacement(c.x, c.y, draggingBlock.info.ID));
      return { cells, colorHex: getColorHex(draggingBlock.info.IDColor), valid };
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
      const isTerrain = brush.mechanic === MechanicObject.Empty || brush.mechanic === MechanicObject.Wall;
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
  }, [hoverCell, wave, draggingBlock, toolMode, elevDragStart, brush, isCellFreeForPlacement]);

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
      wave,
      station,
      showIds,
      showCoords,
      showOverlays,
      showKeyLinks,
      selectedCell: selectedTarget?.kind === 'cell' ? { x: selectedTarget.x, y: selectedTarget.y } : null,
      selectedMegaCrateId: selectedTarget?.kind === 'megacrate' ? selectedTarget.id : null,
      selectedElevatorId: selectedTarget?.kind === 'elevator' ? selectedTarget.id : null,
      selectedBlockIds,
      highlightColorId,
      hoverCell,
      ghostCells,
    });
    ctx.restore();
  }, [
    wave,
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
  ]);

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
        setSelectedTarget({ kind: 'bus', index: dock });
        setInspectorTab('inspect');
      }
    }
    if (!cell || !wave) return;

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
      const existing = wave.DataObjectOneWays.find((a) => a.Position.X === cell.x && a.Position.Y === cell.y);
      const nextDir = existing ? rotateDirectionCW(existing.Direction) : brush.direction;
      commitLevel(setOneWayAt(level, activeWaveIndex, cell.x, cell.y, nextDir));
      setSelectedTarget({ kind: 'cell', x: cell.x, y: cell.y });
      return;
    }

    if (toolMode === 'gate') {
      const existing = wave.DataObjectGates.find((g) => g.Position.X === cell.x && g.Position.Y === cell.y);
      commitLevel(
        setGateAt(level, activeWaveIndex, cell.x, cell.y, existing?.IDColor === brush.colorId ? null : brush.colorId),
      );
      setSelectedTarget({ kind: 'cell', x: cell.x, y: cell.y });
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
      return;
    }
    if (owner?.kind === 'block') {
      if (e.shiftKey) {
        toggleSelectedBlockId(owner.info.ID);
      } else {
        clearSelectedBlockIds();
        setSelectedTarget({ kind: 'cell', x: owner.originX, y: owner.originY });
        setDraggingBlock({
          originX: owner.originX,
          originY: owner.originY,
          offsetX: cell.x - owner.originX,
          offsetY: cell.y - owner.originY,
          info: owner.info,
        });
      }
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
      return;
    }

    clearSelectedBlockIds();
    setSelectedTarget({ kind: 'cell', x: cell.x, y: cell.y });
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
    } else if (isPainting === 'paint' && (brush.mechanic === MechanicObject.Empty || brush.mechanic === MechanicObject.Wall)) {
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

    if (draggingBlock && cell) {
      const newOx = cell.x - draggingBlock.offsetX;
      const newOy = cell.y - draggingBlock.offsetY;
      if (newOx !== draggingBlock.originX || newOy !== draggingBlock.originY) {
        const moved = moveBlock(level, activeWaveIndex, draggingBlock.originX, draggingBlock.originY, newOx, newOy);
        if (moved) {
          commitLevel(moved);
          setSelectedTarget({ kind: 'cell', x: newOx, y: newOy });
        } else {
          pushToast('warning', 'Không thể di chuyển khối (bị chặn hoặc tràn bàn)');
        }
      }
      setDraggingBlock(null);
    }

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
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const nextZoom = Math.max(0.45, Math.min(2.4, Number((camera.zoom * factor).toFixed(3))));
    setCamera({ zoom: nextZoom });
  };

  const handleResize = (edge: 'top' | 'bottom' | 'left' | 'right', delta: 1 | -1) => {
    commitLevel(resizeGridEdge(level, edge, delta));
  };

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      className="board-stage relative flex flex-1 flex-col items-center justify-center overflow-hidden select-none"
      style={{ borderRadius: 'var(--radius-panel)' }}
    >
      {/* Floating Live Per-Color Balance Strip (top-center, click any pill to highlight color on board) */}
      {balance.rows.length > 0 && (
        <div
          className="glass-panel absolute top-3 left-1/2 z-20 flex max-w-[92%] -translate-x-1/2 items-center gap-1.5 overflow-x-auto px-2.5 py-1.5"
          style={{ borderRadius: '999px', boxShadow: 'var(--shadow-pill)' }}
        >
          {balance.rows.map((r) => {
            const hex = getColorHex(r.colorId);
            const active = highlightColorId === r.colorId;
            return (
              <button
                key={r.colorId}
                onClick={() => setHighlightColorId(active ? null : r.colorId)}
                title={`#${r.colorId} ${getColorName(r.colorId)}: ${r.totalPassengers} khách / ${r.busSeats} ghế`}
                className="flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 font-mono-num text-[11px] font-bold transition"
                style={{
                  backgroundColor: active ? hex : r.diff !== 0 ? 'rgba(255,69,58,0.18)' : 'rgba(255,255,255,0.06)',
                  color: active ? getContrastText(hex) : r.diff !== 0 ? '#FF867E' : '#E5E9F0',
                  border: active
                    ? '1px solid #FFFFFF'
                    : r.diff !== 0
                      ? '1px solid rgba(255,69,58,0.5)'
                      : '1px solid rgba(255,255,255,0.12)',
                }}
              >
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full border border-black/40"
                  style={{ backgroundColor: hex }}
                />
                <span>
                  {r.totalPassengers}/{r.busSeats}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Floating Connection Action Bar when blocks are multi-selected */}
      {(toolMode === 'connect' || selectedBlockIds.length >= 2) && (
        <div
          className="glass-panel absolute top-14 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-1.5 text-xs"
          style={{ borderColor: 'rgba(10,132,255,0.5)', boxShadow: 'var(--shadow-pill)' }}
        >
          <span className="text-[#A1A8B8]">
            Nối thanh gỗ (chọn đúng 2 khối): <strong className="text-white">{selectedBlockIds.join(', ') || 'Click 2 khối'}</strong>
          </span>
          {selectedBlockIds.length === 2 && (
            <button
              onClick={() => {
                commitLevel(addConnection(level, activeWaveIndex, selectedBlockIds));
                clearSelectedBlockIds();
                pushToast('success', 'Đã nối cặp khối (DataConnections)');
              }}
              className="rounded-full bg-[#0A84FF] px-3 py-0.5 font-medium text-white hover:bg-[#3199FF]"
            >
              Nối 2 khối
            </button>
          )}
          {selectedBlockIds.length > 2 && (
            <span className="text-[#FFD60A]">Chỉ chọn tối đa 2 khối</span>
          )}
          {selectedBlockIds.length > 0 && (
            <button
              onClick={clearSelectedBlockIds}
              className="rounded-full bg-white/10 px-2.5 py-0.5 text-[#A1A8B8] hover:text-white"
            >
              Bỏ chọn
            </button>
          )}
        </div>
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
        {/* Top Resize */}
        <div className={`absolute right-full mr-3 flex gap-2 ${rows < 5 ? '' : 'flex-col'}`} style={{ top: BOARD_PAD }}>
          <EdgeBtn onClick={() => handleResize('top', 1)} title="Thêm hàng trên (+Top)" label="+ Row" variant="add" />
          <EdgeBtn onClick={() => handleResize('top', -1)} title="Xoá hàng trên (-Top)" label="− Row" variant="remove" />
        </div>
        {/* Bottom Resize */}
        <div className={`absolute right-full mr-3 flex gap-2 ${rows < 5 ? '' : 'flex-col'}`} style={{ bottom: canvasLogicalH - stationTop }}>
          <EdgeBtn onClick={() => handleResize('bottom', 1)} title="Thêm hàng đáy (+Bottom)" label="+ Row" variant="add" />
          <EdgeBtn onClick={() => handleResize('bottom', -1)} title="Xoá hàng đáy (-Bottom)" label="− Row" variant="remove" />
        </div>
        {/* Left Resize */}
        <div className="absolute -left-24 flex -translate-y-1/2 flex-col gap-2" style={{ top: BOARD_PAD + (rows * CELL_SIZE) / 2 }}>
          <EdgeBtn onClick={() => handleResize('left', 1)} title="Thêm cột trái (+Left)" label="+ Col" variant="add" />
          <EdgeBtn onClick={() => handleResize('left', -1)} title="Xoá cột trái (-Left)" label="− Col" variant="remove" />
        </div>
        {/* Right Resize */}
        <div className="absolute -right-24 flex -translate-y-1/2 flex-col gap-2" style={{ top: BOARD_PAD + (rows * CELL_SIZE) / 2 }}>
          <EdgeBtn onClick={() => handleResize('right', 1)} title="Thêm cột phải (+Right)" label="+ Col" variant="add" />
          <EdgeBtn onClick={() => handleResize('right', -1)} title="Xoá cột phải (-Right)" label="− Col" variant="remove" />
        </div>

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
            setDraggingBlock(null);
            setElevDragStart(null);
          }}
          onDoubleClick={handleDoubleClick}
          onContextMenu={(e) => e.preventDefault()}
        />
      </div>
    </div>
  );
});

const EdgeBtn: React.FC<{
  onClick: () => void;
  title: string;
  label: string;
  variant: 'add' | 'remove';
}> = ({ onClick, title, label, variant }) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    className="ios-btn flex h-10 min-w-[82px] items-center justify-center rounded-[11px] px-3.5 font-mono-num text-[13px] font-bold whitespace-nowrap transition-transform hover:scale-[1.04] active:scale-[0.97]"
    style={
      variant === 'add'
        ? {
            borderColor: 'rgba(48, 209, 88, 0.38)',
            color: '#7CE89A',
          }
        : {
            borderColor: 'rgba(255, 69, 58, 0.34)',
            color: '#FF9B95',
          }
    }
  >
    {label}
  </button>
);
