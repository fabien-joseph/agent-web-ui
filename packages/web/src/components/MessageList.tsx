import { useEffect, useRef } from 'react';
import type { ChatItem } from '../chat/state.ts';
import { Markdown } from './Markdown.tsx';
import { PermissionCard } from './PermissionCard.tsx';
import { ToolCallCard } from './ToolCallCard.tsx';

export interface MessageListProps {
  items: ChatItem[];
  onAnswer: (requestId: string, optionId: string) => void;
}

function Item({ item, items, onAnswer }: { item: ChatItem } & MessageListProps) {
  switch (item.kind) {
    case 'user':
      return (
        <div className="item user" data-testid="user-message">
          {item.text}
        </div>
      );
    case 'agent':
      return (
        <div className="item agent" data-testid="agent-message">
          <Markdown>{item.text}</Markdown>
        </div>
      );
    case 'thought':
      return (
        <details className="item thought" data-testid="thought">
          <summary>Thinking</summary>
          <Markdown>{item.text}</Markdown>
        </details>
      );
    case 'tool':
      return <ToolCallCard toolCall={item.toolCall} />;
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

export function MessageList({ items, onAnswer }: MessageListProps) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // scrollIntoView is missing in some environments (jsdom)
    (endRef.current as { scrollIntoView?: () => void } | null)?.scrollIntoView?.();
  }, [items]);
  return (
    <div className="messages">
      {items.map((item) => (
        <Item key={item.id} item={item} items={items} onAnswer={onAnswer} />
      ))}
      <div ref={endRef} />
    </div>
  );
}
