import { create } from 'zustand';
import { BlockType, DataDirection } from '@/core/constants/blockShapes';
import {
  BlockAxis,
  cloneLevel,
  createDefaultBlockInfo,
  createEmptyLevel,
  DataBlockInfo,
  DataLevel,
  MechanicObject,
} from '@/core/level/DataLevel';
import { convertDataBlockInfo } from '@/core/level/DataLevelConvert';
import { toJson } from '@/core/level/DataLevelIO';
import { findCellOwner } from '@/core/operations/LevelOperations';
import { DEFAULT_SIM_RULES } from '@/core/solver/types';

export type ToolMode =
  | 'select'
  | 'wall'
  | 'paint'
  | 'erase'
  | 'eyedropper'
  | 'connect'
  | 'oneway'
  | 'gate'
  | 'megacrate'
  | 'elevator'
  | 'curtain';

export type SelectedTarget =
  | { kind: 'cell'; x: number; y: number }
  | { kind: 'megacrate'; id: number }
  | { kind: 'elevator'; id: number }
  | { kind: 'curtain'; id: number }
  | { kind: 'gate'; x: number; y: number }
  | { kind: 'oneway'; x: number; y: number }
  | { kind: 'bus'; index: number }
  | null;

export interface ToastItem {
  id: number;
  kind: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export type ActiveModal =
  | null
  | 'folders'
  | 'details'
  | 'settings'
  | 'newLevel'
  | 'tools'
  | 'jsonBase64'
  | 'batch'
  | 'solver'
  | 'playtest'
  | 'shortcuts';

/** Brush that paints a copy of `info`; fields the block does not use keep their current value. */
export function brushFromBlock(info: DataBlockInfo, brush: BrushConfig): Partial<BrushConfig> {
  return {
    mechanic: info.Type,
    colorId: info.IDColor > 0 ? info.IDColor : brush.colorId, // Stone has color 0, which no other block may use
    blockType: info.BlockType,
    direction: info.Direction,
    innerColorId: info.InnerColor || info.LockColor || info.CrateColor || brush.innerColorId,
    iceLayers: info.Ice || brush.iceLayers,
    iceInnerType: info.InnerType || brush.iceInnerType,
    keyId: info.KeyId || brush.keyId,
    chainKeyId: info.ChainKeyId || brush.chainKeyId,
    chainKeyCount: info.ChainKeyCount || brush.chainKeyCount,
    turns: info.Hidden || info.Bomb || brush.turns,
    axis: info.Axis || brush.axis,
  };
}

export interface BrushConfig {
  mechanic: MechanicObject;
  colorId: number;
  innerColorId: number;
  blockType: BlockType;
  direction: DataDirection;
  iceLayers: number;
  iceInnerType: MechanicObject;
  keyId: number;
  chainKeyId: number;
  chainKeyCount: number;
  curtainScore: number;
  hp: number;
  turns: number;
  axis: BlockAxis;
  megaCrateCount: number;
}

/** The block this brush paints (ID left at its default). */
export function brushToBlock(brush: BrushConfig): DataBlockInfo {
  const { mechanic } = brush;
  const isWrap = mechanic === MechanicObject.Ice || mechanic === MechanicObject.ChainLock;
  const isChain = mechanic === MechanicObject.ChainLock;
  const isStone = mechanic === MechanicObject.Stone || (isWrap && brush.iceInnerType === MechanicObject.Stone);
  return createDefaultBlockInfo({
    Type: mechanic,
    IDColor: isStone ? 0 : brush.colorId,
    InnerColor: brush.innerColorId,
    BlockType: brush.blockType,
    Direction: brush.direction,
    Ice: mechanic === MechanicObject.Ice ? brush.iceLayers : 0,
    InnerType: isWrap ? brush.iceInnerType : MechanicObject.Empty,
    KeyId: brush.keyId,
    ChainKeyId: isChain ? brush.chainKeyId : 0,
    ChainKeyCount: isChain ? brush.chainKeyCount : 0,
    Hidden: brush.turns,
    Bomb: brush.turns,
    Axis: brush.axis,
    LockColor: brush.innerColorId,
    CrateColor: brush.innerColorId,
    QueueKey: mechanic === MechanicObject.QueueKey,
  });
}

/** The selected blocks with their origins: the multi-selection, or the one block under the selected cell. */
export function selectedBlocks({
  level,
  activeWaveIndex,
  selectedTarget,
  selectedBlockIds,
}: Pick<EditorState, 'level' | 'activeWaveIndex' | 'selectedTarget' | 'selectedBlockIds'>): Array<{
  x: number;
  y: number;
  id: number;
  info: DataBlockInfo;
}> {
  const wave = level.DataWaves[activeWaveIndex];
  if (!wave) return [];
  if (selectedBlockIds.length > 1 || (selectedBlockIds.length === 1 && !selectedTarget)) {
    return wave.DataMapTanks.flatMap((row, y) =>
      row.Values.flatMap((v, x) => {
        const info = convertDataBlockInfo(v);
        return info && selectedBlockIds.includes(info.ID) ? [{ x, y, id: info.ID, info }] : [];
      }),
    );
  }
  const owner = selectedTarget?.kind === 'cell' ? findCellOwner(wave, selectedTarget.x, selectedTarget.y) : null;
  return owner?.kind === 'block' ? [{ x: owner.originX, y: owner.originY, id: owner.info.ID, info: owner.info }] : [];
}

const MAX_HISTORY = 60;
let toastSeq = 1;

interface EditorState {
  level: DataLevel;
  baselineLevel: DataLevel;
  activeWaveIndex: number;
  history: DataLevel[];
  future: DataLevel[];
  isDirty: boolean;
  /** Queue rules shared by Solver and Playtest (LevelConfig values, not stored in the level file). */
  simRules: { queueCapacity: number; lockedQueueSlots: number };

  toolMode: ToolMode;
  brush: BrushConfig;
  selectedTarget: SelectedTarget;
  selectedBlockIds: number[];
  highlightColorId: number | null;
  /** Tab of the level details dialog. */
  inspectorTab: 'balance' | 'overlays' | 'validate' | 'stats';

  camera: { zoom: number; panX: number; panY: number };
  showIds: boolean;
  showCoords: boolean;
  showOverlays: boolean;
  showKeyLinks: boolean;

  activeModal: ActiveModal;
  toasts: ToastItem[];

  // Actions
  loadLevel: (level: DataLevel, opts?: { dirty?: boolean }) => void;
  commitLevel: (next: DataLevel, recordHistory?: boolean) => void;
  markSaved: () => void;
  revertToBaseline: () => void;
  undo: () => void;
  redo: () => void;

  setSimRules: (patch: Partial<EditorState['simRules']>) => void;
  setActiveWaveIndex: (index: number) => void;
  setToolMode: (mode: ToolMode) => void;
  patchBrush: (patch: Partial<BrushConfig>) => void;
  setSelectedTarget: (target: SelectedTarget) => void;
  toggleSelectedBlockId: (id: number) => void;
  clearSelectedBlockIds: () => void;
  setSelectedBlockIds: (ids: number[]) => void;
  setHighlightColorId: (colorId: number | null) => void;
  setInspectorTab: (tab: EditorState['inspectorTab']) => void;

  setCamera: (patch: Partial<{ zoom: number; panX: number; panY: number }>) => void;
  resetCamera: () => void;
  toggleFlag: (flag: 'showIds' | 'showCoords' | 'showOverlays' | 'showKeyLinks') => void;
  setDisplayFlags: (flags: Partial<{ showIds: boolean; showCoords: boolean; showOverlays: boolean; showKeyLinks: boolean }>) => void;
  setActiveModal: (modal: ActiveModal) => void;

  pushToast: (kind: ToastItem['kind'], message: string) => void;
  dismissToast: (id: number) => void;
}

const INITIAL_LEVEL = createEmptyLevel(1, 6, 6);

const sameLevel = (a: DataLevel, b: DataLevel) => toJson(a, false) === toJson(b, false);

export const useEditorStore = create<EditorState>((set, get) => ({
  level: INITIAL_LEVEL,
  baselineLevel: cloneLevel(INITIAL_LEVEL),
  activeWaveIndex: 0,
  history: [],
  future: [],
  isDirty: false,
  simRules: {
    queueCapacity: DEFAULT_SIM_RULES.queueCapacity,
    lockedQueueSlots: DEFAULT_SIM_RULES.lockedQueueSlots,
  },

  toolMode: 'select',
  brush: {
    mechanic: MechanicObject.Block,
    colorId: 3, // Blue
    innerColorId: 10, // Red
    blockType: BlockType.Block1x1,
    direction: DataDirection.Up,
    iceLayers: 2,
    iceInnerType: MechanicObject.Block,
    keyId: 1,
    chainKeyId: 1,
    chainKeyCount: 1,
    curtainScore: 2,
    hp: 2,
    turns: 3,
    axis: BlockAxis.Horizontal,
    megaCrateCount: 3,
  },
  selectedTarget: null,
  selectedBlockIds: [],
  highlightColorId: null,
  inspectorTab: 'validate',

  camera: { zoom: 1, panX: 0, panY: 0 },
  showIds: true,
  showCoords: false,
  showOverlays: true,
  showKeyLinks: true,

  activeModal: null,
  toasts: [],

  loadLevel: (level, opts) => {
    set({
      level,
      baselineLevel: cloneLevel(level),
      activeWaveIndex: 0,
      history: [],
      future: [],
      isDirty: Boolean(opts?.dirty),
      selectedTarget: null,
      selectedBlockIds: [],
      highlightColorId: null,
    });
  },

  commitLevel: (next, recordHistory = true) => {
    const { level, history, activeWaveIndex } = get();
    if (next === level) return;
    const nextHistory = recordHistory
      ? [...history.slice(-(MAX_HISTORY - 1)), level]
      : history;
    const clampedWave = Math.max(0, Math.min(activeWaveIndex, next.DataWaves.length - 1));
    set({
      level: next,
      activeWaveIndex: clampedWave,
      history: nextHistory,
      future: [],
      isDirty: true,
    });
  },

  markSaved: () => {
    const { level } = get();
    set({ baselineLevel: cloneLevel(level), isDirty: false });
  },

  revertToBaseline: () => {
    const { baselineLevel } = get();
    set({
      level: cloneLevel(baselineLevel),
      activeWaveIndex: 0,
      history: [],
      future: [],
      isDirty: false,
      selectedTarget: null,
      selectedBlockIds: [],
    });
  },

  undo: () => {
    const { history, future, level } = get();
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    set({
      level: prev,
      activeWaveIndex: Math.min(get().activeWaveIndex, prev.DataWaves.length - 1),
      history: history.slice(0, -1),
      future: [level, ...future.slice(0, MAX_HISTORY - 1)],
      isDirty: !sameLevel(prev, get().baselineLevel),
    });
  },

  redo: () => {
    const { history, future, level } = get();
    if (future.length === 0) return;
    const next = future[0];
    set({
      level: next,
      activeWaveIndex: Math.min(get().activeWaveIndex, next.DataWaves.length - 1),
      history: [...history.slice(-(MAX_HISTORY - 1)), level],
      future: future.slice(1),
      isDirty: !sameLevel(next, get().baselineLevel),
    });
  },

  setSimRules: (patch) => set((s) => ({ simRules: { ...s.simRules, ...patch } })),

  setActiveWaveIndex: (index) => {
    const max = Math.max(0, get().level.DataWaves.length - 1);
    set({
      activeWaveIndex: Math.max(0, Math.min(index, max)),
      selectedTarget: null,
      selectedBlockIds: [],
    });
  },

  setToolMode: (toolMode) => set({ toolMode }),

  patchBrush: (patch) => set((s) => ({ brush: { ...s.brush, ...patch } })),

  setSelectedTarget: (selectedTarget) => set({ selectedTarget }),

  toggleSelectedBlockId: (id) =>
    set((s) => ({
      selectedBlockIds: s.selectedBlockIds.includes(id)
        ? s.selectedBlockIds.filter((x) => x !== id)
        : [...s.selectedBlockIds, id],
    })),

  clearSelectedBlockIds: () => set({ selectedBlockIds: [] }),

  setHighlightColorId: (highlightColorId) => set({ highlightColorId }),

  setInspectorTab: (inspectorTab) => set({ inspectorTab }),

  setCamera: (patch) => set((s) => ({ camera: { ...s.camera, ...patch } })),

  resetCamera: () => set({ camera: { zoom: 1, panX: 0, panY: 0 } }),

  setSelectedBlockIds: (selectedBlockIds) => set({ selectedBlockIds }),

  toggleFlag: (flag) => set((s) => ({ [flag]: !s[flag] })),

  setDisplayFlags: (flags) => set((s) => ({ ...s, ...flags })),

  setActiveModal: (activeModal) => set({ activeModal }),

  pushToast: (kind, message) => {
    const id = toastSeq++;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, message }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 3400);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
