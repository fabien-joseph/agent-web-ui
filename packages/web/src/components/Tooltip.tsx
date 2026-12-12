import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type {
  FocusEvent,
  HTMLAttributes,
  MouseEvent,
  PointerEvent,
  ReactElement,
  ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

const SHOW_DELAY_MS = 400;
const GAP = 8;
const MARGIN = 8;

interface TooltipProps {
  /** The hint. Nothing is shown (and the child is left untouched) when empty. */
  content: ReactNode;
  /** One element that can receive mouse and focus events. */
  children: ReactElement<HTMLAttributes<HTMLElement>>;
}

/** Themed hover/focus hint, rendered in a portal so no parent can clip it. */
export function Tooltip({ content, children }: TooltipProps) {
  const id = useId();
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [pending, setPending] = useState<HTMLElement | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const empty = content === null || content === undefined || content === false || content === '';

  const hide = useCallback(() => {
    setPending(null);
    setTarget(null);
  }, []);
  useEffect(() => {
    if (pending === null) return;
    const timer = setTimeout(() => {
      setTarget(pending);
    }, SHOW_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [pending]);

  const visible = target !== null && !empty;
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [visible, hide]);

  useLayoutEffect(() => {
    const el = bubble.current;
    if (!visible || !el) return;
    const rect = target.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = el;
    const above = rect.top - h - GAP >= MARGIN;
    const top = above ? rect.top - h - GAP : rect.bottom + GAP;
    const left = Math.max(
      MARGIN,
      Math.min(rect.left + rect.width / 2 - w / 2, window.innerWidth - w - MARGIN),
    );
    el.style.top = `${String(top)}px`;
    el.style.left = `${String(left)}px`;
    el.dataset.placement = above ? 'top' : 'bottom';
    el.style.visibility = 'visible';
  }, [visible, target, content]);

  if (empty) return children;
  const props = children.props;
  return (
    <>
      {cloneElement(children, {
        'aria-describedby': visible ? id : props['aria-describedby'],
        onMouseEnter: (e: MouseEvent<HTMLElement>) => {
          props.onMouseEnter?.(e);
          setPending(e.currentTarget);
        },
        onMouseLeave: (e: MouseEvent<HTMLElement>) => {
          props.onMouseLeave?.(e);
          hide();
        },
        onPointerDown: (e: PointerEvent<HTMLElement>) => {
          props.onPointerDown?.(e);
          hide();
        },
        onFocus: (e: FocusEvent<HTMLElement>) => {
          props.onFocus?.(e);
          if (isFocusVisible()) setTarget(e.currentTarget);
        },
        onBlur: (e: FocusEvent<HTMLElement>) => {
          props.onBlur?.(e);
          hide();
        },
      })}
      {visible
        ? createPortal(
            <div
              ref={bubble}
              id={id}
              role="tooltip"
              className="tooltip"
              style={{ visibility: 'hidden' }}
            >
              {content}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

let lastInputWasPointer = false;
if (typeof document !== 'undefined') {
  document.addEventListener(
    'pointerdown',
    () => {
      lastInputWasPointer = true;
    },
    true,
  );
  document.addEventListener(
    'keydown',
    () => {
      lastInputWasPointer = false;
    },
    true,
  );
}

/** Keyboard focus only: a mouse click focuses buttons too, and must not pop a hint. */
function isFocusVisible(): boolean {
  return !lastInputWasPointer;
}
