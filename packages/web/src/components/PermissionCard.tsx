import type { PermissionOption, PermissionRequest, ToolCallPatch } from '@agent-web-ui/shared';
import type { PermissionStatus } from '../chat/state.ts';
import { CheckIcon, MinusIcon, ShieldIcon } from './icons.tsx';
import { KindIcon, ToolContent } from './ToolCallCard.tsx';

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
  return (
    <div className={`item permission permission-${status}`} data-testid="permission-request">
      <div className="permission-head">
        <span className="permission-icon">
          {status === 'pending' ? <ShieldIcon size={16} /> : <KindIcon kind={tool.kind} />}
        </span>
        <span className="permission-title">Permission requested</span>
        {tool.kind ? <span className="tool-kind">{tool.kind}</span> : null}
      </div>
      <div className="permission-tool">
        <span className={`tool-title${tool.kind === 'execute' ? ' mono' : ''}`}>
          {tool.title ?? tool.id}
        </span>
      </div>
      {tool.locations && tool.locations.length > 0 ? (
        <div className="tool-locations">{tool.locations.join(', ')}</div>
      ) : null}
      {tool.content ? <ToolContent content={tool.content} locations={tool.locations} /> : null}
      {status === 'pending' ? (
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
      ) : (
        <div className="permission-result">
          {status === 'answered' ? <CheckIcon size={14} /> : <MinusIcon size={14} />}
          <span>
            {status === 'answered'
              ? `Answered: ${chosen?.label ?? String(chosenOptionId)}`
              : 'No longer needed'}
          </span>
        </div>
      )}
    </div>
  );
}
