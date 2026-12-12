import type { SessionGrant } from '@agent-web-ui/shared';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatRelativeTime } from '../format.ts';
import { ShieldIcon } from './icons.tsx';
import { Tooltip } from './Tooltip.tsx';

const GAP = 6;
const MARGIN = 8;

/** Pill listing what "Always allow" covers in this conversation; hidden when nothing. */
export function GrantsIndicator({ grants }: { grants: readonly SessionGrant[] }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const empty = grants.length === 0;

  useLayoutEffect(() => {
    const el = pop.current;
    const btn = trigger.current;
    if (!open || !el || !btn) return;
    const rect = btn.getBoundingClientRect();
    const width = el.offsetWidth;
    const height = Math.min(el.scrollHeight, 360);
    const above = rect.top - GAP - MARGIN >= height || rect.top >= window.innerHeight - rect.bottom;
    const { style } = el;
    style.left = `${String(Math.max(MARGIN, Math.min(rect.left, window.innerWidth - width - MARGIN)))}px`;
    style.top = above ? 'auto' : `${String(rect.bottom + GAP)}px`;
    style.bottom = above ? `${String(window.innerHeight - rect.top + GAP)}px` : 'auto';
    style.visibility = 'visible';
    el.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const node = e.target as Node;
      if (trigger.current?.contains(node) !== true && pop.current?.contains(node) !== true) {
        setOpen(false);
      }
    };
    const onResize = () => {
      setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  if (empty) return null;
  const titleId = `${uid}-title`;
  return (
    <>
      <Tooltip content={open ? null : 'What you allowed with “Always allow”'}>
        <button
          ref={trigger}
          type="button"
          className="pill grants-pill"
          data-testid="grants"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => {
            setNow(Date.now());
            setOpen(!open);
          }}
        >
          <ShieldIcon size={12} />
          <span>{String(grants.length)} always allowed</span>
        </button>
      </Tooltip>
      {open
        ? createPortal(
            <div
              ref={pop}
              className="grants-pop"
              role="dialog"
              aria-labelledby={titleId}
              data-testid="grants-popover"
              tabIndex={-1}
              style={{ visibility: 'hidden' }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(false);
                  trigger.current?.focus();
                }
              }}
            >
              <h3 id={titleId} className="grants-title">
                Always allowed in this conversation
              </h3>
              <ul className="grants-list">
                {grants.map((g, i) => (
                  <li key={`${String(g.at)}-${String(i)}`} className="grants-item">
                    <span className={`grants-label${g.kind === 'execute' ? ' mono' : ''}`}>
                      {g.label}
                    </span>
                    {g.kind ? <span className="grants-kind">{g.kind}</span> : null}
                    <span className="grants-time">{formatRelativeTime(g.at, now)}</span>
                  </li>
                ))}
              </ul>
              <p className="grants-note">
                These stay allowed until the conversation ends: start a new one to revoke them.
              </p>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
