import { useId, useState } from 'react';
import { quickOptions, type PermissionItem } from '../chat/permissions.ts';
import { Collapsible } from './Collapsible.tsx';
import { ArrowDownIcon, ChevronIcon, CrossIcon, ShieldIcon } from './icons.tsx';
import { Tooltip } from './Tooltip.tsx';

interface PermissionBubblesProps {
  /** Waiting requests the user has not seen in the panel nor put away, oldest first. */
  requests: PermissionItem[];
  onAnswer: (requestId: string, optionId: string) => void;
  /** Scrolls the chat to the request. */
  onShow: (requestId: string) => void;
  /** Puts the bubble away; the panel button still counts the requests. */
  onDismiss: () => void;
}

function RequestRow({
  item,
  onAnswer,
  onShow,
}: { item: PermissionItem } & Pick<PermissionBubblesProps, 'onAnswer' | 'onShow'>) {
  const { request } = item;
  return (
    <li className="bubble-request" data-testid="bubble-request">
      <span className={`bubble-title${request.toolCall.kind === 'execute' ? ' mono' : ''}`}>
        {request.toolCall.title ?? request.toolCall.id}
      </span>
      <div className="bubble-actions">
        {quickOptions(request.options).map((option) => (
          <button
            key={option.id}
            type="button"
            className={`btn btn-sm ${option.kind.startsWith('allow') ? 'btn-allow' : 'btn-reject'}`}
            onClick={() => {
              onAnswer(item.requestId, option.id);
            }}
          >
            {option.label}
          </button>
        ))}
        <button
          type="button"
          className="bubble-show"
          onClick={() => {
            onShow(item.requestId);
          }}
        >
          <ArrowDownIcon size={12} />
          Show in chat
        </button>
      </div>
    </li>
  );
}

/**
 * A floating reminder, top right, while the panel is closed: what waits, with
 * quick answers and a way to its place in the chat. Several requests fold
 * into one bubble that unfolds.
 */
export function PermissionBubbles({
  requests,
  onAnswer,
  onShow,
  onDismiss,
}: PermissionBubblesProps) {
  const [unfolded, setUnfolded] = useState(false);
  const listId = useId();
  const first = requests[0];
  if (!first) return null;
  const several = requests.length > 1;
  const heading = several
    ? `${String(requests.length)} permission requests`
    : 'Permission requested';
  return (
    <div
      className="permission-bubble"
      role="region"
      aria-label="Permission requests waiting"
      data-testid="permission-bubble"
    >
      <div className="bubble-head">
        <span className="bubble-icon">
          <ShieldIcon size={15} />
        </span>
        {several ? (
          <button
            type="button"
            className="bubble-heading bubble-unfold"
            aria-expanded={unfolded}
            aria-controls={listId}
            onClick={() => {
              setUnfolded(!unfolded);
            }}
          >
            {heading}
            <ChevronIcon className="chevron" size={14} />
          </button>
        ) : (
          <span className="bubble-heading">{heading}</span>
        )}
        <Tooltip content="Dismiss">
          <button
            type="button"
            className="icon-btn bubble-dismiss"
            aria-label="Dismiss"
            onClick={onDismiss}
          >
            <CrossIcon size={14} />
          </button>
        </Tooltip>
      </div>
      {several ? (
        <>
          {unfolded ? null : (
            <div className="bubble-summary">
              {first.request.toolCall.title ?? first.request.toolCall.id}
              {` and ${String(requests.length - 1)} more`}
            </div>
          )}
          <Collapsible open={unfolded} id={listId}>
            <ul className="bubble-list">
              {requests.map((item) => (
                <RequestRow key={item.id} item={item} onAnswer={onAnswer} onShow={onShow} />
              ))}
            </ul>
          </Collapsible>
        </>
      ) : (
        <ul className="bubble-list">
          <RequestRow item={first} onAnswer={onAnswer} onShow={onShow} />
        </ul>
      )}
    </div>
  );
}
