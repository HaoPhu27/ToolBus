import React, { useState } from 'react';
import { Link2, Palette, Shapes, Trash2, X } from 'lucide-react';
import { ColorPickerGrid } from '@/components/ColorPickerGrid';
import { MechanicIcon } from '@/components/MechanicIcon';
import { MECHANIC_METAS } from '@/core/constants/mechanics';
import { MechanicObject } from '@/core/level/DataLevel';
import { addConnection, deleteBlocks, updateBlocks } from '@/core/operations/LevelOperations';
import { brushToBlock, useEditorStore } from '@/store/useEditorStore';

const BLOCK_TYPES = MECHANIC_METAS.filter((m) => m.category === 'block').map((m) => m.type);

/** Actions for everything selected at once; shown while several blocks are selected or the Link tool is on. */
export const SelectionBar: React.FC = () => {
  const level = useEditorStore((s) => s.level);
  const waveIndex = useEditorStore((s) => s.activeWaveIndex);
  const toolMode = useEditorStore((s) => s.toolMode);
  const brush = useEditorStore((s) => s.brush);
  const ids = useEditorStore((s) => s.selectedBlockIds);
  const commitLevel = useEditorStore((s) => s.commitLevel);
  const clear = useEditorStore((s) => s.clearSelectedBlockIds);
  const pushToast = useEditorStore((s) => s.pushToast);
  const [panel, setPanel] = useState<'color' | 'type' | null>(null);

  if (toolMode !== 'connect' && ids.length < 2) return null;

  const button = 'ios-btn flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold';
  return (
    <div className="absolute bottom-14 left-1/2 z-20 flex w-max max-w-[96%] -translate-x-1/2 flex-col items-center gap-2">
      {panel && ids.length > 0 && (
        <div className="glass-panel w-[320px] max-w-full rounded-[14px] p-3">
          <div className="mb-2 text-[12.5px] font-semibold text-white">
            {panel === 'color' ? `Đổi màu ${ids.length} khối` : `Đổi loại ${ids.length} khối (theo thông số Brush)`}
          </div>
          {panel === 'color' ? (
            <ColorPickerGrid
              value={0}
              compact
              onChange={(colorId) => {
                commitLevel(
                  updateBlocks(level, waveIndex, ids, (info) => (info.IDColor > 0 ? { ...info, IDColor: colorId } : info)),
                );
                setPanel(null);
              }}
            />
          ) : (
            <div className="grid grid-cols-5 gap-1.5">
              {BLOCK_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  title={MechanicObject[type]}
                  onClick={() => {
                    commitLevel(
                      updateBlocks(level, waveIndex, ids, (info) => ({
                        ...brushToBlock({ ...brush, mechanic: type, colorId: info.IDColor || brush.colorId }),
                        ID: info.ID,
                        BlockType: info.BlockType,
                        Direction: info.Direction,
                      })),
                    );
                    setPanel(null);
                  }}
                  className="ios-btn flex items-center justify-center rounded-[10px] p-1"
                >
                  <MechanicIcon type={type} className="h-10 w-10" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="glass-panel flex flex-wrap items-center justify-center gap-1.5 rounded-[18px] px-2.5 py-1.5">
        <span className="px-1 text-[12.5px] font-semibold text-white">
          {ids.length === 0 ? 'Bấm 2 khối kề nhau để nối' : `${ids.length} khối`}
        </span>
        {ids.length > 0 && (
          <>
            <button type="button" className={button} onClick={() => setPanel(panel === 'color' ? null : 'color')}>
              <Palette className="h-3.5 w-3.5" /> Đổi màu
            </button>
            <button type="button" className={button} onClick={() => setPanel(panel === 'type' ? null : 'type')}>
              <Shapes className="h-3.5 w-3.5" /> Đổi loại
            </button>
            {ids.length === 2 && (
              <button
                type="button"
                className={button}
                onClick={() => {
                  commitLevel(addConnection(level, waveIndex, ids));
                  clear();
                  pushToast('success', 'Đã nối cặp khối');
                }}
              >
                <Link2 className="h-3.5 w-3.5" /> Nối
              </button>
            )}
            <button
              type="button"
              className={button}
              style={{ color: '#FF9B95' }}
              onClick={() => {
                commitLevel(deleteBlocks(level, waveIndex, ids));
                clear();
              }}
            >
              <Trash2 className="h-3.5 w-3.5" /> Xoá
            </button>
            <button type="button" className={button} title="Bỏ chọn (Esc)" onClick={clear}>
              <X className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};
