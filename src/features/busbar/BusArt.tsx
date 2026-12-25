import React, { useEffect, useRef } from 'react';
import { BUS_HEIGHT, busWidth, drawBus, StationBus } from '@/features/canvas/station';

/** One bus drawn by the same code as the docks under the board. */
export const BusArt: React.FC<{ bus: StationBus }> = React.memo(({ bus }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const width = busWidth(bus.capacity);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const scale = Math.max(2, window.devicePixelRatio || 1);
    canvas.width = width * scale;
    canvas.height = BUS_HEIGHT * scale;
    ctx.scale(scale, scale);
    drawBus(ctx, bus);
  }, [bus, width]);
  return <canvas ref={ref} style={{ width, height: BUS_HEIGHT }} className="block" />;
});
