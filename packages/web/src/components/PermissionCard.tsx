import type { PermissionOption, PermissionRequest, ToolCallPatch } from '@agent-web-ui/shared';
import type { PermissionStatus } from '../chat/state.ts';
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
  return option.kind.startsWith('allow') ? 'btn btn-allow' : 'btn btn-reject';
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
    <div className="item permission" data-testid="permission-request">
      <div className="permission-title">Permission requested</div>
      <div className="tool-header">
        <span className="tool-title">{tool.title ?? tool.id}</span>
        {tool.kind ? <span className="tool-kind">{tool.kind}</span> : null}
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
      ) : status === 'answered' ? (
        <div className="permission-result">Answered: {chosen?.label ?? chosenOptionId}</div>
      ) : (
        <div className="permission-result">No longer needed</div>
      )}
    </div>
  );
}
