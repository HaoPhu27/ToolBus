import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw, Maximize2 } from 'lucide-react';
import { getColorHex, getColorName } from '@/core/color/ColorManager';
import { directionLabel, rotateDirectionCW } from '@/core/constants/blockShapes';
import { getWaveDimensions, MechanicObject } from '@/core/level/DataLevel';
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
} from '@/core/operations/LevelOperations';
import { brushFromBlock, brushToBlock, useEditorStore } from '@/store/useEditorStore';
import {
  BOARD_PAD,
  boardCanvasSize,
  CELL_SIZE,
  getGhostBlockCells,
  renderBoard,
  screenToData,
} from './boardRenderer';
import { BalanceStrip } from './BalanceStrip';
import { SelectionBar } from './SelectionBar';
import { busFromData, dockRects, Station } from './station';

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

  const commitLevel = useEditorStore((s) => s.commitLevel);
  const setSelectedTarget = useEditorStore((s) => s.setSelectedTarget);
  const setInspectorTab = useEditorStore((s) => s.setInspectorTab);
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
  /** Objects being dragged: `grab` = cell under the pointer when it went down, `cells` = one cell of each object. */
  const [dragging, setDragging] = useState<{
    grab: { x: number; y: number };
    cells: Array<{ x: number; y: number }>;
    walls: boolean;
    region?: { kind: 'elevator' | 'curtain'; id: number };
  } | null>(null);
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

  const fitToBoard = useCallback(() => {
    const el = containerRef.current;
    if (!el || canvasLogicalW <= 0 || canvasLogicalH <= 0) return;
    // The +/- buttons beside the board scale with it; the balance strip on top does not
    const strip = 48;
    const zoomW = (el.clientWidth - 16) / (canvasLogicalW + 116);
    const zoomH = (el.clientHeight - strip - 40) / canvasLogicalH;
    const zoom = Math.max(0.42, Math.min(1.5, zoomW, zoomH));
    setCamera({ zoom: Math.floor(zoom * 100) / 100, panX: 0, panY: (strip + 40) / 2 - 4 });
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

  // What the board becomes if the dragged objects are dropped at `to`
  const dropAt = useCallback(
    (drag: NonNullable<typeof dragging>, to: { x: number; y: number }) => {
      const [dx, dy] = [to.x - drag.grab.x, to.y - drag.grab.y];
      return drag.region
        ? moveRegion(level, activeWaveIndex, drag.region.kind, drag.region.id, dx, dy)
        : moveObjects(level, activeWaveIndex, drag.cells, dx, dy, { walls: drag.walls });
    },
    [level, activeWaveIndex],
  );
  const dragResult = useMemo(
    () => (dragging && hoverCell ? dropAt(dragging, hoverCell) : null),
    [dragging, hoverCell, dropAt],
  );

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
    if (dragging) {
      const shift = dragResult ?? { dx: hoverCell.x - dragging.grab.x, dy: hoverCell.y - dragging.grab.y };
      const cells = dragging.cells.flatMap((c) => {
        const owner = findCellOwner(wave, c.x, c.y);
        const own =
          owner?.kind === 'block'
            ? owner.cells
            : owner?.kind === 'megacrate'
              ? [0, 1, 2, 3].map((i) => ({ x: owner.megaCrate.Position.X + (i % 2), y: owner.megaCrate.Position.Y + (i >> 1) }))
              : [c];
        return own.map((o) => ({ x: o.x + shift.dx, y: o.y + shift.dy }));
      });
      // The result itself is on screen, so only a move that cannot be made needs a mark
      return dragResult ? null : { cells, colorHex: '#FF453A', valid: false };
    }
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
  }, [hoverCell, wave, dragging, dragResult, toolMode, elevDragStart, brush, isCellFreeForPlacement]);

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
      wave: dragResult?.level.DataWaves[activeWaveIndex] ?? wave,
      station,
      showIds,
      showCoords,
      showOverlays,
      showKeyLinks,
      selectedCell: selectedTarget?.kind === 'cell' && !dragging ? { x: selectedTarget.x, y: selectedTarget.y } : null,
      selectedMegaCrateId: selectedTarget?.kind === 'megacrate' ? selectedTarget.id : null,
      selectedElevatorId: selectedTarget?.kind === 'elevator' ? selectedTarget.id : null,
      selectedBlockIds,
      highlightColorId,
      hoverCell: dragging ? null : hoverCell,
      ghostCells,
    });
    ctx.restore();
  }, [
    wave,
    dragging,
    dragResult,
    activeWaveIndex,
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

  const eraseWall = (from: typeof level, cell: { x: number; y: number }) => {
    const owner = findCellOwner(from.DataWaves[activeWaveIndex], cell.x, cell.y);
    const isWall = owner?.kind === 'cell' && owner.mechanic === MechanicObject.Wall;
    return isWall ? eraseAt(from, activeWaveIndex, cell.x, cell.y, { walls: true }) : from;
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
        setSelectedTarget({ kind: 'bus', index: dock });
        setInspectorTab('inspect');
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
        setDragging({ grab: cell, cells: [cell], walls: true });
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
      setDragging({ grab: cell, cells: [cell], walls: false });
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
      setDragging({ grab: cell, cells, walls: false });
      return;
    }
    if (owner?.kind === 'cell' && owner.mechanic !== MechanicObject.Empty && owner.mechanic !== MechanicObject.Wall) {
      clearSelectedBlockIds();
      setSelectedTarget({ kind: 'cell', x: cell.x, y: cell.y });
      setDragging({ grab: cell, cells: [cell], walls: false });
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
      setDragging({ grab: cell, cells: [], walls: false, region: { kind: 'elevator', id: elev.ID } });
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
      setInspectorTab('overlays');
      setDragging({ grab: cell, cells: [], walls: false, region: { kind: 'curtain', id: curtain.ID } });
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

    if (dragging && cell) {
      const { grab, cells, walls } = dragging;
      if (cell.x === grab.x && cell.y === grab.y) {
        // A plain click: the Wall tool takes the wall away, Select keeps just this block selected
        if (walls) commitLevel(eraseWall(level, cell));
        else if (cells.length > 1) clearSelectedBlockIds();
      } else {
        const moved = dropAt(dragging, cell);
        if (!moved) {
          pushToast('warning', walls ? 'Không đủ chỗ để đổi' : 'Không đặt được lên wall. Muốn sửa wall, chọn công cụ Wall (W)');
        } else if (moved.level !== level) {
          commitLevel(moved.level);
          if (selectedTarget?.kind === 'cell') {
            setSelectedTarget({ kind: 'cell', x: selectedTarget.x + moved.dx, y: selectedTarget.y + moved.dy });
          }
        }
      }
    }
    setDragging(null);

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
        <EdgeControl name="Hàng trên" edge="top" onResize={handleResize} horizontal style={{ bottom: '100%', left: '50%', transform: 'translateX(-50%)' }} />
        <EdgeControl name="Hàng dưới" edge="bottom" onResize={handleResize} style={{ right: '100%', top: stationTop - 6 }} />
        <EdgeControl name="Cột trái" edge="left" onResize={handleResize} style={{ right: '100%', top: gridMiddle, transform: 'translateY(-50%)' }} />
        <EdgeControl name="Cột phải" edge="right" onResize={handleResize} style={{ left: '100%', top: gridMiddle, transform: 'translateY(-50%)' }} />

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
            setDragging(null);
            setElevDragStart(null);
          }}
          onDoubleClick={handleDoubleClick}
          onContextMenu={(e) => e.preventDefault()}
        />
      </div>
    </div>
  );
});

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
