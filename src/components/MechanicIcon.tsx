import React, { useEffect, useRef } from 'react';
import { DataDirection } from '@/core/constants/blockShapes';
import { BlockAxis, createDefaultBlockInfo, DataBlockInfo, MechanicObject } from '@/core/level/DataLevel';
import { isBlockType } from '@/core/level/DataLevelConvert';
import { drawBlock } from '@/features/canvas/boardRenderer';
import * as art from '@/features/canvas/mechanicArt';

const S = art.CELL_SIZE;
const YELLOW = 12;
const RED = 10;

const SAMPLE_BLOCK: Partial<Record<MechanicObject, Partial<DataBlockInfo>>> = {
  [MechanicObject.Ice]: { Ice: 3, InnerType: MechanicObject.Block },
  [MechanicObject.TwoLayer]: { InnerColor: YELLOW },
  [MechanicObject.KeyBlock]: { KeyId: 2 },
  [MechanicObject.KeyTwoLayer]: { KeyId: 2, InnerColor: YELLOW },
  [MechanicObject.AxisBlock]: { Axis: BlockAxis.Horizontal },
  [MechanicObject.Hidden]: { Hidden: 3 },
  [MechanicObject.QueueKey]: { QueueKey: true },
  [MechanicObject.Bomb]: { Bomb: 5 },
  [MechanicObject.ColorLock]: { LockColor: RED },
  [MechanicObject.Crate]: { CrateColor: RED },
  [MechanicObject.Stone]: { IDColor: 0 },
  [MechanicObject.ChainLock]: { ChainKeyId: 2, ChainKeyCount: 1, InnerType: MechanicObject.Block },
};

/** Things that are not a cell type but share the board drawings. */
export type OverlayIcon = 'oneway' | 'gate' | 'elevator';

function drawSample(ctx: CanvasRenderingContext2D, type: MechanicObject | OverlayIcon, colorId: number): void {
  const grass = type === MechanicObject.Wall;
  if (grass) {
    art.drawGrass(ctx, 0, 0, S, S, 12);
    art.drawGrassTuft(ctx, 0, 0, 0, 0);
    return;
  }
  art.drawFloor(ctx, 0, 0, false, [12, 12, 12, 12]);
  const sampleQueue = [{ colorId, cells: 1 }, { colorId: YELLOW, cells: 1 }, { colorId: RED, cells: 1 }];
  switch (type) {
    case MechanicObject.Empty:
      return;
    case MechanicObject.StaticRock:
      return art.drawRock(ctx, 0, 0);
    case MechanicObject.Lock:
      return art.drawLockCell(ctx, 0, 0, 2);
    case MechanicObject.BrickWall:
      return art.drawBrickWall(ctx, 0, 0, 3);
    case MechanicObject.SpawnPipe:
      return art.drawSpawnPipe(ctx, 0, 0, sampleQueue.map((q) => q.colorId));
    case MechanicObject.GlassPipe:
    case MechanicObject.Pipe:
      return art.drawBlockPipe(ctx, 0, 0, DataDirection.Right, type === MechanicObject.GlassPipe, sampleQueue);
    case MechanicObject.MegaCrate:
      ctx.scale(0.5, 0.5);
      return art.drawMegaCrate(ctx, 0, 0, S * 2, S * 2, 3, false);
    case MechanicObject.Curtain:
      return art.drawCurtain(ctx, 0, 0, S, S, 3, false);
    case 'oneway':
      return art.drawOneWay(ctx, 0, 0, DataDirection.Right);
    case 'gate':
      art.drawGatePad(ctx, 0, 0, colorId);
      return art.drawGateFrame(ctx, 0, 0, colorId);
    case 'elevator':
      return art.drawElevator(ctx, 0, 0, S, S, false, false);
    default:
      if (!isBlockType(type)) return;
      drawBlock(
        ctx,
        createDefaultBlockInfo({ IDColor: colorId, ...SAMPLE_BLOCK[type], Type: type }),
        art.cellGeoms([{ x: 0, y: 0 }], () => ({ px: 0, py: 0 })),
      );
  }
}

/** Palette icon drawn by the same code as the board, so both always look alike. */
export const MechanicIcon: React.FC<{ type: MechanicObject | OverlayIcon; colorId?: number; className?: string }> = ({
  type,
  colorId = 3,
  className = 'w-6 h-6',
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const size = Math.round((canvas.clientWidth || 40) * (window.devicePixelRatio || 1) * 2);
    canvas.width = canvas.height = size;
    ctx.scale(size / S, size / S);
    drawSample(ctx, type, colorId);
  }, [type, colorId]);
  return <canvas ref={ref} className={className} />;
};
