import type { ImageAttachment } from '@agent-web-ui/shared';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { parseMentions } from '../chat/mentions.ts';
import type { ChatItem } from '../chat/state.ts';
import { Collapsible } from './Collapsible.tsx';
import { CopyButton } from './CopyButton.tsx';
import { ChevronIcon, CrossIcon, FileIcon } from './icons.tsx';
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

const imageSrc = (image: ImageAttachment) => `data:${image.mimeType};base64,${image.data}`;

function Lightbox({
  images,
  start,
  onClose,
}: {
  images: ImageAttachment[];
  start: number;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(start);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    dialog.current?.focus();
  }, []);
  const go = (delta: number) => {
    setIndex((i) => Math.min(images.length - 1, Math.max(0, i + delta)));
  };
  const image = images[index];
  if (!image) return null;
  return createPortal(
    <div
      className="lightbox"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        } else if (e.key === 'ArrowLeft') go(-1);
        else if (e.key === 'ArrowRight') go(1);
      }}
    >
      <div
        ref={dialog}
        className="lightbox-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Image preview"
        tabIndex={-1}
      >
        <img
          src={imageSrc(image)}
          alt={`Image ${String(index + 1)} of ${String(images.length)}`}
          onClick={(e) => {
            e.stopPropagation();
          }}
        />
        <button
          type="button"
          className="lightbox-close"
          aria-label="Close"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
        >
          <CrossIcon size={16} />
        </button>
      </div>
    </div>,
    document.body,
  );
}

function UserImages({ images }: { images: ImageAttachment[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const close = () => {
    const index = open;
    setOpen(null);
    if (index !== null) buttons.current[index]?.focus();
  };
  return (
    <div className="user-images">
      {images.map((image, i) => (
        <button
          key={i}
          type="button"
          className="user-image-btn"
          aria-label={`Open image ${String(i + 1)}`}
          ref={(el) => {
            buttons.current[i] = el;
          }}
          onClick={() => {
            setOpen(i);
          }}
        >
          <img
            src={imageSrc(image)}
            alt={`Attached image ${String(i + 1)}`}
            data-testid="user-image"
          />
        </button>
      ))}
      {open !== null ? <Lightbox images={images} start={open} onClose={close} /> : null}
    </div>
  );
}

/** A user message, with the mentioned files (`@path`) shown as chips. */
function UserText({ text, files }: { text: string; files: string[] | undefined }) {
  if (!files || files.length === 0) return <>{text}</>;
  const parts: ReactNode[] = [];
  let at = 0;
  for (const token of parseMentions(text)) {
    if (!files.includes(token.path)) continue;
    if (token.start > at) parts.push(text.slice(at, token.start));
    parts.push(
      <span key={token.start} className="file-mention" data-testid="file-mention">
        <FileIcon size={12} />
        {token.path}
      </span>,
    );
    at = token.end;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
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
        <div className="item user-wrap">
          {item.images && item.images.length > 0 ? <UserImages images={item.images} /> : null}
          {item.text === '' ? null : (
            <div className="user" data-testid="user-message">
              <UserText text={item.text} files={item.files} />
            </div>
          )}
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
      const known = items.findLast(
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
