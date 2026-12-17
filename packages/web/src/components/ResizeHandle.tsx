import type { KeyboardEvent, PointerEvent } from 'react';
import { useRef } from 'react';
import { MIN_CHAT_WIDTH, type WidthLimits } from '../chat/useResizableWidth.ts';

interface ResizeHandleProps {
  label: string;
  width: number;
  limits: WidthLimits;
  /** The panel's edge the handle sits on: dragging away from the panel widens it. */
  edge: 'left' | 'right';
  onChange: (width: number) => void;
}

const KEY_STEP = 16;

/** The widest the panel may get now: the chat keeps `MIN_CHAT_WIDTH`. */
function maxNow(width: number, limits: WidthLimits): number {
  const chat = document.querySelector('.app')?.clientWidth;
  if (chat === undefined) return limits.max;
  return Math.max(width, Math.min(limits.max, width + chat - MIN_CHAT_WIDTH));
}

/**
 * A panel edge to drag (or move with the arrow keys) to change its width.
 * A double click gives back the default width.
 */
export function ResizeHandle({ label, width, limits, edge, onChange }: ResizeHandleProps) {
  const drag = useRef<{ x: number; width: number; max: number } | null>(null);
  const direction = edge === 'right' ? 1 : -1;
  const fit = (value: number, max: number) => Math.max(limits.min, Math.min(value, max));
  const stop = () => {
    drag.current = null;
    delete document.body.dataset.resizing;
  };
  return (
    <div
      className={`resize-handle resize-handle-${edge}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
      tabIndex={0}
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, width, max: maxNow(width, limits) };
        document.body.dataset.resizing = 'true';
      }}
      onPointerMove={(e: PointerEvent<HTMLDivElement>) => {
        const start = drag.current;
        if (!start) return;
        onChange(fit(start.width + (e.clientX - start.x) * direction, start.max));
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onDoubleClick={() => {
        onChange(fit(limits.initial, maxNow(width, limits)));
      }}
      onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
        const step = e.key === 'ArrowRight' ? KEY_STEP : e.key === 'ArrowLeft' ? -KEY_STEP : null;
        if (step === null) return;
        e.preventDefault();
        onChange(fit(width + step * direction, maxNow(width, limits)));
      }}
    />
  );
}
