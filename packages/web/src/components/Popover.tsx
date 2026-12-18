import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

const GAP = 6;
const MARGIN = 8;
const MAX_HEIGHT = 360;

interface PopoverProps {
  /** The button that opens it: the popover sits above or below it, and focus returns to it. */
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** Id of the element naming the dialog. */
  labelledBy: string;
  className: string;
  testId: string;
  /** Default `dialog`; a list of choices is a `menu`. */
  role?: 'dialog' | 'menu';
  children: ReactNode;
}

/**
 * A small dialog anchored to a button (render it only while open): placed
 * above the button when there is room (else below), focused when shown, closed
 * by Escape (focus back on the button), an outside click, or a window resize.
 */
export function Popover({
  anchor,
  onClose,
  labelledBy,
  className,
  testId,
  role = 'dialog',
  children,
}: PopoverProps) {
  const pop = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = pop.current;
    const btn = anchor.current;
    if (!el || !btn) return;
    const rect = btn.getBoundingClientRect();
    const width = el.offsetWidth;
    const height = Math.min(el.scrollHeight, MAX_HEIGHT);
    const above = rect.top - GAP - MARGIN >= height || rect.top >= window.innerHeight - rect.bottom;
    const { style } = el;
    style.left = `${String(Math.max(MARGIN, Math.min(rect.left, window.innerWidth - width - MARGIN)))}px`;
    style.top = above ? 'auto' : `${String(rect.bottom + GAP)}px`;
    style.bottom = above ? `${String(window.innerHeight - rect.top + GAP)}px` : 'auto';
    style.visibility = 'visible';
    el.focus({ preventScroll: true });
  }, [anchor]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const node = e.target as Node;
      if (anchor.current?.contains(node) !== true && pop.current?.contains(node) !== true) {
        onClose();
      }
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', onClose);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={pop}
      className={`popover ${className}`}
      role={role}
      aria-labelledby={labelledBy}
      data-testid={testId}
      tabIndex={-1}
      style={{ visibility: 'hidden' }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
          anchor.current?.focus();
        }
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
