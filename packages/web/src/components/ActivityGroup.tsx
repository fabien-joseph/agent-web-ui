import type { ReactNode } from 'react';
import { useId, useState } from 'react';
import type { ActivitySummary } from '../chat/activity.ts';
import type { ChatItem } from '../chat/state.ts';
import { Collapsible } from './Collapsible.tsx';
import { ChevronIcon, ListCheckIcon } from './icons.tsx';
import { StatusIcon } from './ToolCallCard.tsx';
import { STATUS_LABELS } from './toolStatus.ts';
import { Tooltip } from './Tooltip.tsx';

export interface ActivityGroupProps {
  items: readonly ChatItem[];
  summary: ActivitySummary;
  /** Renders one of the grouped items (tool call, sub-agent, thought…). */
  renderItem: (item: ChatItem) => ReactNode;
}

/**
 * Several things the agent did in a row, on one folded line: what they are,
 * what runs now, and whether something failed. Opening it shows each one as
 * usual.
 */
export function ActivityGroup({ items, summary, renderItem }: ActivityGroupProps) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const { status, label, current, failed } = summary;
  return (
    <div className="item tool-call activity" data-testid="activity" data-status={status}>
      <button
        type="button"
        className="tool-header"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <span className="tool-kind-icon">
          <ListCheckIcon />
        </span>
        <span className="tool-title" data-testid="activity-label">
          {label}
        </span>
        {current !== null ? (
          <Tooltip content={current}>
            <span
              className="tool-locations activity-current shimmer"
              data-testid="activity-current"
            >
              {current}
            </span>
          </Tooltip>
        ) : failed > 0 ? (
          <span className="tool-locations activity-failed">{failed} failed</span>
        ) : null}
        <span className={`tool-status tool-status-${status}`}>
          <StatusIcon status={status} />
          <span className={`badge badge-${status}`}>{STATUS_LABELS[status] ?? status}</span>
        </span>
        <ChevronIcon className="chevron" size={14} />
      </button>
      <Collapsible open={open} id={bodyId}>
        <div className="tool-body activity-body">
          {items.map((item) => (
            <div key={item.id} className="activity-entry">
              {renderItem(item)}
            </div>
          ))}
        </div>
      </Collapsible>
    </div>
  );
}
