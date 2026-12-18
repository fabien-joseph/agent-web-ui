import {
  splitTemplatePrompt,
  type ImageAttachment,
  type QuestionAnswer,
} from '@agent-web-ui/shared';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { parseMentions } from '../chat/mentions.ts';
import { formatBytes } from '../format.ts';
import { isNotice, segmentItems, summarizeActivity } from '../chat/activity.ts';
import type { ChatItem } from '../chat/state.ts';
import { allTools, indexSubagents, type SubagentIndex } from '../chat/subagents.ts';
import { ActivityGroup } from './ActivityGroup.tsx';
import { Collapsible } from './Collapsible.tsx';
import { CopyButton } from './CopyButton.tsx';
import { ChevronIcon, CrossIcon, FileIcon, TemplateIcon } from './icons.tsx';
import { Markdown } from './Markdown.tsx';
import { PermissionCard } from './PermissionCard.tsx';
import { QuestionCard } from './QuestionCard.tsx';
import { SubagentCard } from './SubagentCard.tsx';
import { ToolCallCard } from './ToolCallCard.tsx';

export interface MessageListProps {
  items: ChatItem[];
  onAnswer: (requestId: string, optionId: string) => void;
  onAnswerQuestion?: (requestId: string, answer: QuestionAnswer) => void;
  /** A turn is running: the last message streams and the working indicator may show. */
  turnActive?: boolean;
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

interface ItemProps extends Pick<MessageListProps, 'onAnswer'> {
  onAnswerQuestion: (requestId: string, answer: QuestionAnswer) => void;
  item: ChatItem;
  items: ChatItem[];
  subagents: SubagentIndex;
  turnActive: boolean;
  streaming: boolean;
}

function Item({
  item,
  items,
  subagents,
  turnActive,
  onAnswer,
  onAnswerQuestion,
  streaming,
}: ItemProps) {
  const renderItem = (inner: ChatItem) => (
    <Item
      item={inner}
      items={items}
      subagents={subagents}
      turnActive={turnActive}
      onAnswer={onAnswer}
      onAnswerQuestion={onAnswerQuestion}
      streaming={false}
    />
  );
  switch (item.kind) {
    case 'user': {
      const fromTemplate = splitTemplatePrompt(item.text);
      const text = fromTemplate ? fromTemplate.text : item.text;
      return (
        <div className="item user-wrap">
          {fromTemplate ? (
            <TemplatePrompt name={fromTemplate.name} prompt={fromTemplate.prompt} />
          ) : null}
          {item.images && item.images.length > 0 ? <UserImages images={item.images} /> : null}
          {item.attachments && item.attachments.length > 0 ? (
            <ul className="file-chips" aria-label="Attached files">
              {item.attachments.map((a) => (
                <li key={a.id} className="file-chip" data-testid="user-attachment">
                  <FileIcon size={13} />
                  <span className="file-chip-name">{a.name}</span>
                  <span className="file-chip-size">{formatBytes(a.size)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {text === '' ? null : (
            <div className="user" data-testid="user-message">
              <UserText text={text} files={item.files} />
            </div>
          )}
        </div>
      );
    }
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
    case 'tool': {
      // A call that started sub-agents shows as their card.
      const groups = subagents.byParent.get(item.id);
      return groups ? (
        <SubagentCard
          groups={groups}
          parent={item}
          turnActive={turnActive}
          conversation={items}
          renderItem={renderItem}
        />
      ) : (
        <ToolCallCard toolCall={item.toolCall} interrupted={item.interrupted} />
      );
    }
    case 'subagent':
      // Shown with the call that started it; on its own when that is unknown.
      return subagents.parentOf.has(item.id) ? null : (
        <SubagentCard
          groups={[item]}
          turnActive={turnActive}
          conversation={items}
          renderItem={renderItem}
        />
      );
    case 'permission': {
      const known = allTools(items).findLast((i) => i.toolCall.id === item.request.toolCall.id);
      return (
        <PermissionCard
          requestId={item.requestId}
          request={item.request}
          knownToolCall={known?.toolCall}
          status={item.status}
          chosenOptionId={item.chosenOptionId}
          onAnswer={onAnswer}
        />
      );
    }
    case 'question':
      return (
        <QuestionCard
          requestId={item.requestId}
          request={item.request}
          status={item.status}
          answer={item.answer}
          onAnswer={onAnswerQuestion}
        />
      );
    case 'notice':
      return (
        <div className={`item notice notice-${item.level}`} data-testid="notice">
          {item.text}
        </div>
      );
  }
}

export function MessageList({
  items,
  onAnswer,
  onAnswerQuestion = () => undefined,
  turnActive = false,
}: MessageListProps) {
  const last = items.at(-1);
  const lastStreams =
    turnActive &&
    last !== undefined &&
    (last.kind === 'thought' || (last.kind === 'agent' && !isNotice(last)));
  const waitingForUser = items.some(
    (i) => (i.kind === 'permission' || i.kind === 'question') && i.status === 'pending',
  );
  const subagents = indexSubagents(items);
  const segments = segmentItems(items, subagents);
  // A folded activity line at the end already says what runs.
  const showWorking =
    turnActive && !lastStreams && !waitingForUser && segments.at(-1)?.kind !== 'activity';
  const label = last?.kind === 'thought' ? 'Thinking' : 'Working';
  const renderItem = (item: ChatItem) => (
    <Item
      key={item.id}
      item={item}
      items={items}
      subagents={subagents}
      turnActive={turnActive}
      onAnswer={onAnswer}
      onAnswerQuestion={onAnswerQuestion}
      streaming={lastStreams && item === last}
    />
  );
  return (
    <div className="messages">
      {segments.map((segment, i) =>
        segment.kind === 'item' ? (
          renderItem(segment.item)
        ) : (
          <ActivityGroup
            key={segment.id}
            items={segment.items}
            summary={summarizeActivity(
              segment.items,
              subagents,
              turnActive,
              i === segments.length - 1,
              items,
            )}
            renderItem={renderItem}
          />
        ),
      )}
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

/** A template's pre-prompt, sent in front of the first message: folded, unfolds on click. */
function TemplatePrompt({ name, prompt }: { name: string; prompt: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="template-note" data-testid="template-prompt">
      <button
        type="button"
        className="template-note-toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <TemplateIcon size={13} />
        <span>Template: {name}</span>
        <ChevronIcon size={12} className={`template-note-chevron${open ? ' open' : ''}`} />
      </button>
      <Collapsible open={open} id={id}>
        <div className="template-note-text">{prompt}</div>
      </Collapsible>
    </div>
  );
}
