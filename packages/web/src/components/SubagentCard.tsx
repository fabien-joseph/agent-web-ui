import type { ReactNode } from 'react';
import { useId, useState } from 'react';
import type { ChatItem } from '../chat/state.ts';
import {
  subagentActivity,
  subagentStatus,
  type SubagentItem,
  type ToolItem,
} from '../chat/subagents.ts';
import { Collapsible } from './Collapsible.tsx';
import { AgentIcon, ChevronIcon } from './icons.tsx';
import { StatusIcon, ToolContent } from './ToolCallCard.tsx';
import { STATUS_LABELS } from './toolStatus.ts';
import { Tooltip } from './Tooltip.tsx';

export interface SubagentCardProps {
  /** What the sub-agent did; several when one call started several. */
  groups: readonly SubagentItem[];
  /** The tool call that started it, if known: the card takes its place. */
  parent?: ToolItem | undefined;
  turnActive: boolean;
  /** The whole conversation, to know whether the main agent went on after it. */
  conversation: readonly ChatItem[];
  /** Renders one of the sub-agent's items (message, thought, tool call…). */
  renderItem: (item: ChatItem) => ReactNode;
}

/**
 * One sub-agent: a collapsed card with its task, status and current step;
 * opening it shows its messages and tool calls in their own order, apart
 * from what other sub-agents do at the same time.
 */
export function SubagentCard({
  groups,
  parent,
  turnActive,
  conversation,
  renderItem,
}: SubagentCardProps) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const status = subagentStatus(groups, parent, turnActive, conversation);
  const running = status === 'in_progress';
  const activity = subagentActivity(groups, running);
  const title = parent?.toolCall.title ?? 'Sub-agent';
  // The call's own output, unless it only says that the sub-agent started.
  const result =
    parent && parent.toolCall.startedAgentId === undefined ? parent.toolCall.content : [];
  return (
    <div className="item tool-call subagent" data-testid="subagent" data-status={status}>
      <button
        type="button"
        className="tool-header"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <Tooltip content="Sub-agent">
          <span className="tool-kind-icon subagent-icon">
            <AgentIcon />
          </span>
        </Tooltip>
        <span className="tool-title">{title}</span>
        <Tooltip content={activity}>
          <span
            className={`tool-locations subagent-activity${running ? ' shimmer' : ''}`}
            data-testid="subagent-activity"
          >
            {activity}
          </span>
        </Tooltip>
        <span className={`tool-status tool-status-${status}`}>
          <StatusIcon status={status} />
          <span className={`badge badge-${status}`}>{STATUS_LABELS[status] ?? status}</span>
        </span>
        <ChevronIcon className="chevron" size={14} />
      </button>
      <Collapsible open={open} id={bodyId}>
        <div className="tool-body subagent-body">
          {groups
            .flatMap((g) => g.items)
            .map((item) => (
              <div key={item.id} className="subagent-entry">
                {renderItem(item)}
              </div>
            ))}
          {result.length > 0 ? <ToolContent content={result} /> : null}
        </div>
      </Collapsible>
    </div>
  );
}
