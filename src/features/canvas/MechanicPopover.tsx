import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import { ColorPickerGrid } from '@/components/ColorPickerGrid';
import { getColorHex, getColorName } from '@/core/color/ColorManager';
import { DataDirection } from '@/core/constants/blockShapes';
import { BlockAxis, DataBlockInfo, DataLevel, MechanicObject } from '@/core/level/DataLevel';
import {
  convertDataBrickWall,
  convertDataItem,
  convertDataLock,
  convertDataPipe,
  convertDataSpawnPipe,
  getCoreType,
  getDataBrickWall,
  getDataItem,
  getDataLock,
} from '@/core/level/DataLevelConvert';
import {
  eraseAt,
  findCellOwner,
  removeCurtain,
  removeElevator,
  removeMegaCrate,
  resizeRegion,
  setCellValue,
  setGateAt,
  setOneWayAt,
  setPipeDirection,
  updateBlocks,
  updateCurtain,
  updateElevator,
  updateMegaCrate,
  updatePipeQueue,
} from '@/core/operations/LevelOperations';
import { SelectedTarget, useEditorStore } from '@/store/useEditorStore';

/** Cells of the selected object, in data coordinates. */
export interface AnchorArea {
  x: number;
  y: number;
  w: number;
  h: number;
}

const ARROWS: Array<[DataDirection, string, string]> = [
  [DataDirection.Up, '↑', 'Lên'],
  [DataDirection.Down, '↓', 'Xuống'],
  [DataDirection.Left, '←', 'Trái'],
  [DataDirection.Right, '→', 'Phải'],
];

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="text-[13px] text-[#C4C9D6]">{label}</span>
    {children}
  </div>
);

const Stepper: React.FC<{ label: string; value: number; max?: number; onChange: (v: number) => void }> = ({
  label,
  value,
  max = 99,
  onChange,
}) => {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = (v: number) => {
    const next = Math.max(1, Math.min(max, v));
    if (next !== value) onChange(next);
    setText(String(next));
  };
  return (
    <Row label={label}>
      <div className="flex items-center gap-1">
        <button type="button" title={`Giảm ${label.toLowerCase()}`} disabled={value <= 1} onClick={() => commit(value - 1)} className="ios-btn flex h-8 w-8 items-center justify-center rounded-[8px] disabled:opacity-40">
          <Minus className="h-4 w-4" />
        </button>
        <input
          type="number"
          aria-label={label}
          min={1}
          max={max}
          value={text}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setText(e.target.value);
            const v = Number(e.target.value);
            if (Number.isInteger(v) && v >= 1 && v <= max) onChange(v);
          }}
          onBlur={() => commit(Number(text) || value)}
          className="inset-track h-8 w-12 rounded-[8px] text-center font-mono-num text-[15px] font-bold text-white outline-none"
        />
        <button type="button" title={`Tăng ${label.toLowerCase()}`} disabled={value >= max} onClick={() => commit(value + 1)} className="ios-btn flex h-8 w-8 items-center justify-center rounded-[8px] disabled:opacity-40">
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </Row>
  );
};

const Choice: React.FC<{ label: string; options: Array<{ key: string | number; text: string; hint?: string; active: boolean; pick: () => void }> }> = ({ label, options }) => (
  <Row label={label}>
    <div className="flex gap-1">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          title={o.hint}
          aria-pressed={o.active}
          onClick={o.pick}
          className="ios-btn h-8 min-w-8 rounded-[8px] px-2 text-[14px] font-bold"
          style={o.active ? { background: '#0A84FF', borderColor: '#0A84FF' } : undefined}
        >
          {o.text}
        </button>
      ))}
    </div>
  </Row>
);

const ColorRow: React.FC<{ label: string; value: number; onChange: (colorId: number) => void }> = ({ label, value, onChange }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <Row label={label}>
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="ios-btn flex h-8 items-center gap-2 rounded-[8px] px-2.5 text-[13px] font-semibold">
          <span className="h-4 w-4 rounded border border-white/50" style={{ backgroundColor: getColorHex(value) }} />
          {getColorName(value)}
        </button>
      </Row>
      {open && (
        <ColorPickerGrid
          value={value}
          compact
          onChange={(c) => {
            onChange(c);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
};

/** Width × height of an elevator or curtain. */
const SizeSteppers: React.FC<{ w: number; h: number; maxW: number; maxH: number; onChange: (w: number, h: number) => void }> = ({ w, h, maxW, maxH, onChange }) => (
  <>
    <Stepper label="Rộng (ô)" value={w} max={maxW} onChange={(v) => onChange(v, h)} />
    <Stepper label="Cao (ô)" value={h} max={maxH} onChange={(v) => onChange(w, v)} />
  </>
);

interface Editor {
  title: string;
  fields: React.ReactNode;
  remove: () => DataLevel;
  /** Takes the mechanic off but keeps the block. */
  strip?: () => DataLevel;
}

function editorFor(target: NonNullable<SelectedTarget>, level: DataLevel, waveIndex: number, commit: (l: DataLevel) => void, notify: (msg: string) => void): Editor | null {
  const wave = level.DataWaves[waveIndex];
  const rows = wave.DataMapTanks.length;
  const columns = wave.DataMapTanks[0].Values.length;

  if (target.kind === 'megacrate') {
    const crate = wave.DataObjectMegaCrates.find((c) => c.ID === target.id);
    if (!crate) return null;
    return {
      title: `MegaCrate #${crate.ID} (luôn 2×2)`,
      fields: <Stepper label="Máu" value={crate.Count} onChange={(v) => commit(updateMegaCrate(level, waveIndex, crate.ID, v))} />,
      remove: () => removeMegaCrate(level, waveIndex, crate.ID),
    };
  }

  if (target.kind === 'curtain') {
    const curtain = wave.DataObjectCurtains.find((c) => c.ID === target.id);
    if (!curtain) return null;
    return {
      title: `Curtain #${curtain.ID}`,
      fields: (
        <>
          <Stepper label="Số cặp nổ để mở" value={curtain.RequireScore} onChange={(v) => commit(updateCurtain(level, waveIndex, curtain.ID, v))} />
          <SizeSteppers
            w={curtain.Arena.X}
            h={curtain.Arena.Y}
            maxW={columns}
            maxH={rows}
            onChange={(w, h) => commit(resizeRegion(level, waveIndex, 'curtain', curtain.ID, w, h).level)}
          />
        </>
      ),
      remove: () => removeCurtain(level, waveIndex, curtain.ID),
    };
  }

  if (target.kind === 'elevator') {
    const elevator = wave.DataObjectElevators.find((e) => e.ID === target.id);
    if (!elevator) return null;
    return {
      title: `Elevator #${elevator.ID}`,
      fields: (
        <>
          <Choice
            label="Kích thước"
            options={[1, 2].map((n) => ({
              key: n,
              text: `${n}×${n}`,
              active: elevator.Arena.X === n && elevator.Arena.Y === n,
              pick: () => {
                const { level: next, dropped } = resizeRegion(level, waveIndex, 'elevator', elevator.ID, n, n);
                commit(next);
                if (dropped > 0) notify(`Đã bỏ ${dropped} khối trong thang không còn vừa sàn ${n}×${n}`);
              },
            }))}
          />
          <Choice
            label="Khối sắp lên"
            options={[false, true].map((hide) => ({
              key: String(hide),
              text: hide ? 'Giấu' : 'Hiện',
              active: elevator.HidePreview === hide,
              pick: () => commit(updateElevator(level, waveIndex, { ...elevator, HidePreview: hide })),
            }))}
          />
          <p className="text-[12.5px] text-[#9AA3B8]">Khối ở từng tầng sửa trong bảng bên phải.</p>
        </>
      ),
      remove: () => removeElevator(level, waveIndex, elevator.ID),
    };
  }

  if (target.kind === 'gate') {
    const gate = wave.DataObjectGates.find((g) => g.Position.X === target.x && g.Position.Y === target.y);
    if (!gate) return null;
    return {
      title: 'Cổng màu',
      fields: <ColorRow label="Màu cổng" value={gate.IDColor} onChange={(c) => commit(setGateAt(level, waveIndex, target.x, target.y, c))} />,
      remove: () => setGateAt(level, waveIndex, target.x, target.y, null),
    };
  }

  if (target.kind === 'oneway') {
    const oneWay = wave.DataObjectOneWays.find((a) => a.Position.X === target.x && a.Position.Y === target.y);
    if (!oneWay) return null;
    return {
      title: 'Ô một chiều',
      fields: (
        <Choice
          label="Hướng"
          options={ARROWS.map(([d, text, hint]) => ({
            key: d,
            text,
            hint,
            active: oneWay.Direction === d,
            pick: () => commit(setOneWayAt(level, waveIndex, target.x, target.y, d)),
          }))}
        />
      ),
      remove: () => setOneWayAt(level, waveIndex, target.x, target.y, null),
    };
  }

  if (target.kind !== 'cell') return null;
  const owner = findCellOwner(wave, target.x, target.y);

  if (owner?.kind === 'block') {
    const { info } = owner;
    if (info.Type === MechanicObject.Block) return null; // plain block: color and shape panels are enough
    const patch = (change: Partial<DataBlockInfo>) =>
      commit(updateBlocks(level, waveIndex, [info.ID], (b) => ({ ...b, ...change })));
    const core = getCoreType(info);
    const has = (...types: MechanicObject[]) => types.includes(core);
    const wrapped = info.Type !== core;
    return {
      title: `${MechanicObject[info.Type]}${wrapped && core !== MechanicObject.Block ? ` + ${MechanicObject[core]}` : ''} #${info.ID}`,
      fields: (
        <>
          {info.Type === MechanicObject.Ice && <Stepper label="Lớp băng" value={info.Ice} onChange={(Ice) => patch({ Ice })} />}
          {info.Type === MechanicObject.ChainLock && (
            <>
              <Stepper label="Số chìa cần" value={info.ChainKeyCount} onChange={(ChainKeyCount) => patch({ ChainKeyCount })} />
              <Stepper label="KeyId của xích" value={info.ChainKeyId} onChange={(ChainKeyId) => patch({ ChainKeyId })} />
            </>
          )}
          {has(MechanicObject.Hidden) && <Stepper label="Số lượt để lộ màu" value={info.Hidden} onChange={(Hidden) => patch({ Hidden })} />}
          {has(MechanicObject.Bomb) && <Stepper label="Số lượt nổ bom" value={info.Bomb} onChange={(Bomb) => patch({ Bomb })} />}
          {has(MechanicObject.KeyBlock, MechanicObject.KeyTwoLayer) && (
            <Stepper label="KeyId của chìa" value={info.KeyId} onChange={(KeyId) => patch({ KeyId })} />
          )}
          {has(MechanicObject.AxisBlock) && (
            <Choice
              label="Trục trượt"
              options={[
                { key: 'h', text: '↔', hint: 'Ngang', active: info.Axis === BlockAxis.Horizontal, pick: () => patch({ Axis: BlockAxis.Horizontal }) },
                { key: 'v', text: '↕', hint: 'Dọc', active: info.Axis === BlockAxis.Vertical, pick: () => patch({ Axis: BlockAxis.Vertical }) },
              ]}
            />
          )}
          {!has(MechanicObject.Stone) && <ColorRow label="Màu khối" value={info.IDColor} onChange={(IDColor) => patch({ IDColor })} />}
          {has(MechanicObject.TwoLayer, MechanicObject.KeyTwoLayer) && (
            <ColorRow label="Lớp trong" value={info.InnerColor} onChange={(InnerColor) => patch({ InnerColor })} />
          )}
          {has(MechanicObject.ColorLock) && <ColorRow label="Màu mở khoá" value={info.LockColor} onChange={(LockColor) => patch({ LockColor })} />}
          {has(MechanicObject.Crate) && <ColorRow label="Màu phá thùng" value={info.CrateColor} onChange={(CrateColor) => patch({ CrateColor })} />}
          <p className="text-[12.5px] text-[#9AA3B8]">Kích thước và hình: chọn ở Block Shape bên trái.</p>
        </>
      ),
      strip:
        core === MechanicObject.Stone && !wrapped
          ? undefined
          : () =>
              updateBlocks(level, waveIndex, [info.ID], (b) => ({
                ...b,
                // Ice and chains come off first and leave what they covered
                Type: wrapped ? core : MechanicObject.Block,
                InnerType: MechanicObject.Empty,
                Ice: 0,
                ChainKeyId: 0,
                ChainKeyCount: 0,
                QueueKey: wrapped && core === MechanicObject.QueueKey,
              })),
      remove: () => eraseAt(level, waveIndex, owner.originX, owner.originY),
    };
  }

  if (owner?.kind !== 'cell') return null;
  const { x, y } = target;
  const remove = () => eraseAt(level, waveIndex, x, y);
  switch (owner.mechanic) {
    case MechanicObject.BrickWall:
      return {
        title: 'Tường gạch',
        fields: <Stepper label="Máu" value={convertDataBrickWall(owner.value)} onChange={(hp) => commit(setCellValue(level, waveIndex, x, y, getDataBrickWall(hp)))} />,
        remove,
      };
    case MechanicObject.Lock:
      return {
        title: 'Ổ khoá',
        fields: <Stepper label="KeyId" value={convertDataLock(owner.value)} onChange={(id) => commit(setCellValue(level, waveIndex, x, y, getDataLock(id)))} />,
        remove,
      };
    case MechanicObject.StaticRock:
      return { title: 'Đá tĩnh', fields: <p className="text-[13px] text-[#9AA3B8]">Đá tĩnh không có thông số.</p>, remove };
    case MechanicObject.GlassPipe:
    case MechanicObject.Pipe: {
      const { id, direction } = convertDataPipe(owner.value);
      return {
        title: `${MechanicObject[owner.mechanic]} #${id}`,
        fields: (
          <>
            <Choice
              label="Hướng nhả"
              options={ARROWS.map(([d, text, hint]) => ({
                key: d,
                text,
                hint,
                active: direction === d,
                pick: () => commit(setPipeDirection(level, waveIndex, x, y, d)),
              }))}
            />
            <p className="text-[12.5px] text-[#9AA3B8]">Màu và số ô của từng khối sửa trong ngách sau ống.</p>
          </>
        ),
        remove,
      };
    }
    case MechanicObject.SpawnPipe: {
      const id = convertDataSpawnPipe(owner.value);
      const queue = (wave.DataObjectSpawnPipes.find((p) => p.ID === id)?.ListObjects ?? []).map((o) => o.Id);
      const save = (items: bigint[]) => commit(updatePipeQueue(level, waveIndex, 'spawnPipe', id, items));
      return {
        title: `SpawnPipe #${id}`,
        fields: <PassengerQueue colors={queue.map((v) => convertDataItem(v).idColor)} onChange={(colors) => save(colors.map((c) => getDataItem(c)))} />,
        remove,
      };
    }
    default:
      return null;
  }
}

/** Passengers waiting in a SpawnPipe, first out first. */
const PassengerQueue: React.FC<{ colors: number[]; onChange: (colors: number[]) => void }> = ({ colors, onChange }) => {
  const brushColor = useEditorStore((s) => s.brush.colorId);
  const [picked, setPicked] = useState<number | null>(null);
  const index = picked !== null && picked < colors.length ? picked : null;
  return (
    <div className="space-y-2">
      <div className="text-[13px] text-[#C4C9D6]">Khách trong ống ({colors.length}), bấm để sửa</div>
      <div className="flex flex-wrap gap-1.5">
        {colors.map((c, i) => (
          <button
            key={i}
            type="button"
            title={`Khách ${i + 1}: ${getColorName(c)}`}
            aria-pressed={index === i}
            onClick={() => setPicked(index === i ? null : i)}
            className="h-8 w-8 rounded-[8px] text-[13px] font-black text-white"
            style={{ backgroundColor: getColorHex(c), outline: index === i ? '3px solid #FFFFFF' : '1.5px solid #25293F', textShadow: '0 0 3px #000' }}
          >
            {i + 1}
          </button>
        ))}
        <button type="button" title={`Thêm khách ${getColorName(brushColor)}`} onClick={() => onChange([...colors, brushColor])} className="ios-btn flex h-8 w-8 items-center justify-center rounded-[8px]">
          <Plus className="h-4 w-4" />
        </button>
      </div>
      {index !== null && (
        <>
          <ColorPickerGrid value={colors[index]} compact onChange={(c) => onChange(colors.map((v, i) => (i === index ? c : v)))} />
          <button
            type="button"
            onClick={() => {
              onChange(colors.filter((_, i) => i !== index));
              setPicked(null);
            }}
            className="ios-btn h-8 w-full rounded-[8px] text-[13px] font-semibold"
          >
            Bỏ khách {index + 1}
          </button>
        </>
      )}
    </div>
  );
};

const WIDTH = 268;

/** Settings of the selected mechanic, right beside it on the board. */
export const MechanicPopover: React.FC<{
  target: NonNullable<SelectedTarget>;
  /** Screen rectangle of the object; read again whenever the popover renders. */
  measure: () => DOMRect | null;
}> = ({ target, measure }) => {
  const level = useEditorStore((s) => s.level);
  const waveIndex = useEditorStore((s) => s.activeWaveIndex);
  const commitLevel = useEditorStore((s) => s.commitLevel);
  const setSelectedTarget = useEditorStore((s) => s.setSelectedTarget);
  const pushToast = useEditorStore((s) => s.pushToast);
  useEditorStore((s) => s.camera); // follow zoom and pan

  const boxRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const editor = editorFor(target, level, waveIndex, commitLevel, (msg) => pushToast('info', msg));

  useLayoutEffect(() => {
    const update = () => {
      const r = measure();
      const box = boxRef.current;
      if (!r || !box) return;
      const right = r.right + 14;
      const left = right + WIDTH <= window.innerWidth - 8 ? right : r.left - 14 - WIDTH;
      const top = Math.max(8, Math.min(window.innerHeight - box.offsetHeight - 8, r.top - 12));
      setPlace((p) => (p && Math.abs(p.left - left) < 0.5 && Math.abs(p.top - top) < 0.5 ? p : { left: Math.max(8, left), top }));
    };
    update();
    const ro = new ResizeObserver(update);
    if (boxRef.current) ro.observe(boxRef.current);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  });

  if (!editor) return null;
  const close = () => setSelectedTarget(null);

  return createPortal(
    <div
      ref={boxRef}
      role="group"
      aria-label={`Sửa ${editor.title}`}
      className="glass-panel fixed z-40 max-h-[80vh] space-y-3 overflow-y-auto rounded-[14px] p-3"
      style={{ width: WIDTH, left: place?.left ?? -9999, top: place?.top ?? 0, boxShadow: 'var(--shadow-modal)' }}
    >
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-[14px] font-bold text-white">{editor.title}</h3>
        <button type="button" title="Đóng (Esc)" onClick={close} className="rounded p-1 text-[#C4C9D6] hover:bg-white/10 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>
      {editor.fields}
      <div className="flex gap-2">
        {editor.strip && (
          <button type="button" onClick={() => commitLevel(editor.strip!())} className="ios-btn h-9 flex-1 rounded-[9px] text-[13px] font-semibold">
            Gỡ mechanic
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            commitLevel(editor.remove());
            close();
          }}
          className="ios-btn flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[9px] text-[13px] font-semibold"
          style={{ color: '#FF9B95' }}
        >
          <Trash2 className="h-4 w-4" /> Xoá
        </button>
      </div>
    </div>,
    document.body,
  );
};
