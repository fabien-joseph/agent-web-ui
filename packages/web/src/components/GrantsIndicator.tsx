import type { SessionGrant } from '@agent-web-ui/shared';
import { useCallback, useId, useRef, useState } from 'react';
import { formatRelativeTime } from '../format.ts';
import { ShieldIcon } from './icons.tsx';
import { Popover } from './Popover.tsx';
import { Tooltip } from './Tooltip.tsx';

/** Pill listing what "Always allow" covers in this conversation; hidden when nothing. */
export function GrantsIndicator({ grants }: { grants: readonly SessionGrant[] }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
  }, []);

  if (grants.length === 0) return null;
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
      {open ? (
        <Popover
          anchor={trigger}
          onClose={close}
          labelledBy={titleId}
          className="grants-pop"
          testId="grants-popover"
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
        </Popover>
      ) : null}
    </>
  );
}
