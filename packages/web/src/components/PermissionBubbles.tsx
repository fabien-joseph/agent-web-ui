import { quickChoices, type QuestionAnswer } from '@omniscient/shared';
import { useId, useState } from 'react';
import { quickOptions, type AlertItem, type QuestionItem } from '../chat/permissions.ts';
import { Collapsible } from './Collapsible.tsx';
import { ArrowDownIcon, ChevronIcon, CrossIcon, QuestionIcon, ShieldIcon } from './icons.tsx';
import { Tooltip } from './Tooltip.tsx';

interface PermissionBubblesProps {
  /** Waiting requests and questions the user has not seen in the panel nor put away, oldest first. */
  requests: AlertItem[];
  onAnswer: (requestId: string, optionId: string) => void;
  onAnswerQuestion: (requestId: string, answer: QuestionAnswer) => void;
  /** Scrolls the chat to the request. */
  onShow: (requestId: string) => void;
  /** Puts the bubble away; the panel button still counts the requests. */
  onDismiss: () => void;
}

/** What a request or question is about, in one line. */
function alertTitle(item: AlertItem): string {
  return item.kind === 'question'
    ? item.request.message
    : (item.request.toolCall.title ?? item.request.toolCall.id);
}

type RowProps = Pick<PermissionBubblesProps, 'onAnswer' | 'onAnswerQuestion' | 'onShow'>;

/**
 * A question: one click answers a single choice (or yes/no) here; anything
 * else is answered in the chat, where its form is.
 */
function QuestionRow({ item, onAnswerQuestion, onShow }: { item: QuestionItem } & RowProps) {
  const quick = quickChoices(item.request);
  return (
    <li className="bubble-request" data-testid="bubble-request">
      <span className="bubble-title bubble-question">{item.request.message}</span>
      <div className="bubble-actions">
        {quick?.options.map((option) => (
          <button
            key={String(option.value)}
            type="button"
            className="btn btn-sm btn-allow-soft"
            onClick={() => {
              onAnswerQuestion(item.requestId, {
                action: 'accept',
                values: { [quick.field]: option.value },
              });
            }}
          >
            {option.label}
          </button>
        ))}
        {quick?.other ? (
          <button
            type="button"
            className="btn btn-sm btn-allow-soft"
            onClick={() => {
              onShow(item.requestId);
            }}
          >
            Other…
          </button>
        ) : null}
        <button
          type="button"
          className={quick ? 'bubble-show' : 'btn btn-sm btn-allow'}
          onClick={() => {
            onShow(item.requestId);
          }}
        >
          {quick ? <ArrowDownIcon size={12} /> : null}
          {quick ? 'Show in chat' : 'Answer'}
        </button>
      </div>
    </li>
  );
}

function RequestRow({ item, ...props }: { item: AlertItem } & RowProps) {
  if (item.kind === 'question') return <QuestionRow item={item} {...props} />;
  const { onAnswer, onShow } = props;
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
  onAnswerQuestion,
  onShow,
  onDismiss,
}: PermissionBubblesProps) {
  const [unfolded, setUnfolded] = useState(false);
  const listId = useId();
  const first = requests[0];
  if (!first) return null;
  const several = requests.length > 1;
  const questions = requests.filter((r) => r.kind === 'question').length;
  const heading = several
    ? questions === 0
      ? `${String(requests.length)} permission requests`
      : questions === requests.length
        ? `${String(requests.length)} questions`
        : `${String(requests.length)} requests waiting`
    : first.kind === 'question'
      ? 'The agent asks'
      : 'Permission requested';
  return (
    <div
      className="permission-bubble"
      role="region"
      aria-label="Requests waiting"
      data-testid="permission-bubble"
    >
      <div className="bubble-head">
        <span className="bubble-icon">
          {questions === requests.length ? <QuestionIcon size={15} /> : <ShieldIcon size={15} />}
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
              {alertTitle(first)}
              {` and ${String(requests.length - 1)} more`}
            </div>
          )}
          <Collapsible open={unfolded} id={listId}>
            <ul className="bubble-list">
              {requests.map((item) => (
                <RequestRow
                  key={item.id}
                  item={item}
                  onAnswer={onAnswer}
                  onAnswerQuestion={onAnswerQuestion}
                  onShow={onShow}
                />
              ))}
            </ul>
          </Collapsible>
        </>
      ) : (
        <ul className="bubble-list">
          <RequestRow
            item={first}
            onAnswer={onAnswer}
            onAnswerQuestion={onAnswerQuestion}
            onShow={onShow}
          />
        </ul>
      )}
    </div>
  );
}
