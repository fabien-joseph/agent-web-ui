import { useId, useState } from 'react';
import type { ChatItem } from '../chat/state.ts';
import { Collapsible } from './Collapsible.tsx';
import { CopyButton } from './CopyButton.tsx';
import { ChevronIcon } from './icons.tsx';
import { Markdown } from './Markdown.tsx';
import { PermissionCard } from './PermissionCard.tsx';
import { ToolCallCard } from './ToolCallCard.tsx';

export interface MessageListProps {
  items: ChatItem[];
  onAnswer: (requestId: string, optionId: string) => void;
  /** A turn is running: the last message streams and the working indicator may show. */
  turnActive?: boolean;
}

/** Copilot sends short status notices as message chunks without a messageId. */
const NOTICE_PATTERN = /^(Info|Warning|Error):\s/;

function isNotice(item: ChatItem): boolean {
  return item.kind === 'agent' && item.messageId === undefined && NOTICE_PATTERN.test(item.text);
}

function Thought({ text, active }: { text: string; active: boolean }) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  return (
    <div className="item thought" data-testid="thought">
      <button
        type="button"
        className="thought-toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <ChevronIcon className="chevron" size={14} />
        <span className={active ? 'shimmer' : undefined}>{active ? 'Thinking…' : 'Thinking'}</span>
      </button>
      <Collapsible open={open} id={bodyId}>
        <div className="thought-body">
          <Markdown>{text}</Markdown>
        </div>
      </Collapsible>
    </div>
  );
}

function Item({
  item,
  items,
  onAnswer,
  streaming,
}: { item: ChatItem; items: ChatItem[]; streaming: boolean } & Pick<MessageListProps, 'onAnswer'>) {
  switch (item.kind) {
    case 'user':
      return (
        <div className="item user" data-testid="user-message">
          {item.text}
        </div>
      );
    case 'agent':
      if (isNotice(item)) {
        const isError = item.text.startsWith('Error:');
        return (
          <div
            className={`item agent-notice${isError ? ' agent-notice-error' : ''}`}
            data-testid="agent-message"
            data-variant="notice"
          >
            {item.text}
          </div>
        );
      }
      return (
        <div className={`item agent${streaming ? ' streaming' : ''}`} data-testid="agent-message">
          <Markdown>{item.text}</Markdown>
          {streaming ? null : (
            <div className="message-actions">
              <CopyButton text={item.text} label="Copy response" />
            </div>
          )}
        </div>
      );
    case 'thought':
      return <Thought text={item.text} active={streaming} />;
    case 'tool':
      return <ToolCallCard toolCall={item.toolCall} interrupted={item.interrupted} />;
    case 'permission': {
      const known = items.find(
        (i) => i.kind === 'tool' && i.toolCall.id === item.request.toolCall.id,
      );
      return (
        <PermissionCard
          requestId={item.requestId}
          request={item.request}
          knownToolCall={known?.kind === 'tool' ? known.toolCall : undefined}
          status={item.status}
          chosenOptionId={item.chosenOptionId}
          onAnswer={onAnswer}
        />
      );
    }
    case 'notice':
      return (
        <div className={`item notice notice-${item.level}`} data-testid="notice">
          {item.text}
        </div>
      );
  }
}

export function MessageList({ items, onAnswer, turnActive = false }: MessageListProps) {
  const last = items.at(-1);
  const lastStreams =
    turnActive &&
    last !== undefined &&
    (last.kind === 'thought' || (last.kind === 'agent' && !isNotice(last)));
  const waitingForUser = items.some((i) => i.kind === 'permission' && i.status === 'pending');
  const showWorking = turnActive && !lastStreams && !waitingForUser;
  const label = last?.kind === 'thought' ? 'Thinking' : 'Working';
  return (
    <div className="messages">
      {items.map((item) => (
        <Item
          key={item.id}
          item={item}
          items={items}
          onAnswer={onAnswer}
          streaming={lastStreams && item === last}
        />
      ))}
      {showWorking ? (
        <div className="working" data-testid="working" role="status" aria-label={label}>
          <svg
            className="working-orb"
            width="18"
            height="18"
            viewBox="0 0 18 18"
            aria-hidden="true"
          >
            <circle className="working-ring" cx="9" cy="9" r="6.5" />
            <circle className="working-dot" cx="9" cy="9" r="2" />
          </svg>
          <span className="working-text" aria-hidden="true">
            {label}…
          </span>
        </div>
      ) : null}
    </div>
  );
}
