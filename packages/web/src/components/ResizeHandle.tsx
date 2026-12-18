import type { KeyboardEvent, PointerEvent } from 'react';
import { useRef, useState } from 'react';
import { MIN_CHAT_WIDTH, type WidthLimits } from '../chat/useResizableWidth.ts';

interface Bounds {
  min: number;
  max: number;
}

interface ResizeHandleProps {
  label: string;
  /** The size it sets now (a width, or a height for the top edge). */
  size: number;
  limits: WidthLimits;
  /**
   * The element's edge the handle sits on: dragging away from the element
   * makes it bigger (left or right for a panel's width, top for a height).
   */
  edge: 'left' | 'right' | 'top';
  onChange: (size: number) => void;
  /** The limits now, given the size when the drag starts (default: `limits`, the chat keeping `MIN_CHAT_WIDTH`). */
  bounds?: (size: number) => Bounds;
  /** The size shown when a drag starts, when it may differ from `size` (default `size`). */
  measure?: () => number;
  /** On a double click (default: `onChange` with `limits.initial`). */
  onReset?: () => void;
}

const KEY_STEP = 16;

/** The widest a side panel may get now: the chat keeps `MIN_CHAT_WIDTH`. */
function panelBounds(width: number, limits: WidthLimits): Bounds {
  const chat = document.querySelector('.app')?.clientWidth;
  if (chat === undefined) return { min: limits.min, max: limits.max };
  return {
    min: limits.min,
    max: Math.max(width, Math.min(limits.max, width + chat - MIN_CHAT_WIDTH)),
  };
}

/**
 * An edge to drag (or move with the arrow keys) to change a panel's width or
 * the composer's height. A double click gives back the default size.
 */
export function ResizeHandle({
  label,
  size,
  limits,
  edge,
  onChange,
  bounds,
  measure,
  onReset,
}: ResizeHandleProps) {
  const drag = useRef<{ at: number; size: number; bounds: Bounds } | null>(null);
  const [dragging, setDragging] = useState(false);
  const vertical = edge === 'top';
  const direction = edge === 'right' ? 1 : -1;
  const boundsNow = (from: number) => (bounds ? bounds(from) : panelBounds(from, limits));
  const fit = (value: number, b: Bounds) => Math.max(b.min, Math.min(value, b.max));
  const current = () => (measure ? measure() : size);
  const stop = () => {
    drag.current = null;
    setDragging(false);
    delete document.body.dataset.resizing;
  };
  return (
    <div
      className={`resize-handle resize-handle-${edge}`}
      data-dragging={dragging || undefined}
      role="separator"
      aria-orientation={vertical ? 'horizontal' : 'vertical'}
      aria-label={label}
      aria-valuenow={size}
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
      tabIndex={0}
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const from = current();
        drag.current = {
          at: vertical ? e.clientY : e.clientX,
          size: from,
          bounds: boundsNow(from),
        };
        document.body.dataset.resizing = vertical ? 'row' : 'true';
        setDragging(true);
      }}
      onPointerMove={(e: PointerEvent<HTMLDivElement>) => {
        const start = drag.current;
        if (!start) return;
        const moved = (vertical ? e.clientY : e.clientX) - start.at;
        onChange(fit(start.size + moved * direction, start.bounds));
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onDoubleClick={() => {
        if (onReset) onReset();
        else onChange(fit(limits.initial, boundsNow(size)));
      }}
      onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
        const [less, more] = vertical ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
        const step = e.key === more ? KEY_STEP : e.key === less ? -KEY_STEP : null;
        if (step === null) return;
        e.preventDefault();
        const from = current();
        onChange(fit(from + step * direction, boundsNow(from)));
      }}
    />
  );
}
