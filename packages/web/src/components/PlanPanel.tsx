import type { PlanEntry } from '@agent-web-ui/shared';
import { useId, useState } from 'react';
import { Collapsible } from './Collapsible.tsx';
import { CheckIcon, ChevronIcon, CircleIcon, ListCheckIcon, SpinnerIcon } from './icons.tsx';

function EntryIcon({ status }: { status: PlanEntry['status'] }) {
  switch (status) {
    case 'completed':
      return <CheckIcon size={13} />;
    case 'in_progress':
      return <SpinnerIcon size={13} />;
    default:
      return <CircleIcon size={11} />;
  }
}

const STATUS_LABEL: Record<PlanEntry['status'], string> = {
  completed: 'done',
  in_progress: 'in progress',
  pending: 'to do',
};

/**
 * The agent's plan, docked above the composer: progress on one line,
 * expandable to the list of steps. Open while work remains, unless the user
 * closed it; folds by itself once every step is done.
 */
export function PlanPanel({ entries }: { entries: PlanEntry[] }) {
  const [override, setOverride] = useState<boolean | null>(null);
  const bodyId = useId();
  const done = entries.filter((e) => e.status === 'completed').length;
  const allDone = done === entries.length;
  const open = override ?? !allDone;
  const current = entries.find((e) => e.status === 'in_progress');
  return (
    <section className={`plan${allDone ? ' plan-done' : ''}`} data-testid="plan" aria-label="Plan">
      <button
        type="button"
        className="plan-header"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => {
          setOverride(!open);
        }}
      >
        <span className="plan-icon">
          <ListCheckIcon size={14} />
        </span>
        <span className="plan-title">{allDone ? 'Plan completed' : 'Plan'}</span>
        <span className="plan-count">
          {done}/{entries.length}
        </span>
        <span className="plan-bar" aria-hidden="true">
          <span style={{ width: `${String((done / entries.length) * 100)}%` }} />
        </span>
        {!open && current ? <span className="plan-current">{current.content}</span> : null}
        <ChevronIcon className="chevron" size={13} />
      </button>
      <Collapsible open={open} id={bodyId}>
        <ol className="plan-list">
          {entries.map((entry, i) => (
            <li key={i} className={`plan-entry plan-entry-${entry.status}`}>
              <span className="plan-entry-icon">
                <EntryIcon status={entry.status} />
              </span>
              <span className="plan-entry-text">{entry.content}</span>
              <span className="sr-only"> ({STATUS_LABEL[entry.status]})</span>
            </li>
          ))}
        </ol>
      </Collapsible>
    </section>
  );
}
