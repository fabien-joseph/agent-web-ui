import type { PermissionOption, PermissionRequest, ToolCallPatch } from '@agent-web-ui/shared';
import { useId, useState } from 'react';
import type { PermissionStatus } from '../chat/state.ts';
import { Collapsible } from './Collapsible.tsx';
import { CheckIcon, ChevronIcon, MinusIcon, ShieldIcon } from './icons.tsx';
import { ToolContent } from './ToolCallCard.tsx';

export interface PermissionCardProps {
  requestId: string;
  request: PermissionRequest;
  /** Tool call already received with the same id, if any. */
  knownToolCall?: ToolCallPatch;
  status: PermissionStatus;
  chosenOptionId: string | null;
  onAnswer: (requestId: string, optionId: string) => void;
}

function optionClass(option: PermissionOption): string {
  if (option.kind === 'allow_once') return 'btn btn-allow';
  if (option.kind === 'allow_always') return 'btn btn-allow-soft';
  return 'btn btn-reject';
}

export function PermissionCard({
  requestId,
  request,
  knownToolCall,
  status,
  chosenOptionId,
  onAnswer,
}: PermissionCardProps) {
  const tool: ToolCallPatch = { ...knownToolCall, ...request.toolCall };
  const chosen = request.options.find((o) => o.id === chosenOptionId);
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const commands = request.commands ?? [];
  const hasAlways = request.options.some((o) => o.kind === 'allow_always');
  const details = (
    <>
      {tool.locations && tool.locations.length > 0 ? (
        <div className="tool-locations">{tool.locations.join(', ')}</div>
      ) : null}
      {tool.content ? <ToolContent content={tool.content} locations={tool.locations} /> : null}
    </>
  );
  const title = (
    <span className={`tool-title${tool.kind === 'execute' ? ' mono' : ''}`}>
      {tool.title ?? tool.id}
    </span>
  );

  if (status !== 'pending') {
    // Answered: a one-line summary, expandable to see what was requested.
    const result =
      status === 'answered' ? (chosen?.label ?? String(chosenOptionId)) : 'No longer needed';
    return (
      <div
        className={`item permission permission-${status}`}
        data-testid="permission-request"
        data-request-id={requestId}
      >
        <button
          type="button"
          className="tool-header permission-summary"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => {
            setOpen(!open);
          }}
        >
          <span className="tool-kind-icon">
            {status === 'answered' ? <CheckIcon size={14} /> : <MinusIcon size={14} />}
          </span>
          <span className="permission-result">
            {status === 'answered' ? `Answered: ${result}` : result}
          </span>
          {title}
          <ChevronIcon className="chevron" size={14} />
        </button>
        <Collapsible open={open} id={bodyId}>
          <div className="tool-body">{details}</div>
        </Collapsible>
      </div>
    );
  }

  return (
    <div
      className={`item permission permission-${status}`}
      data-testid="permission-request"
      data-request-id={requestId}
    >
      <div className="permission-head">
        <span className="permission-icon">
          <ShieldIcon size={16} />
        </span>
        <span className="permission-title">Permission requested</span>
        {tool.kind ? <span className="tool-kind">{tool.kind}</span> : null}
      </div>
      <div className="permission-tool">{title}</div>
      {commands.length > 0 ? (
        <div className="permission-commands" data-testid="permission-commands">
          <span className="permission-commands-label">Runs</span>
          {commands.map((c) => (
            <code key={c} className="command-chip">
              {c}
            </code>
          ))}
        </div>
      ) : null}
      {details}
      <div className="permission-actions">
        {request.options.map((option) => (
          <button
            key={option.id}
            type="button"
            className={optionClass(option)}
            onClick={() => {
              onAnswer(requestId, option.id);
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
      {hasAlways && commands.length > 0 ? (
        <p className="permission-hint" data-testid="permission-hint">
          Always allow covers every <code>{commands.join(', ')}</code> command for this
          conversation.
        </p>
      ) : null}
    </div>
  );
}
