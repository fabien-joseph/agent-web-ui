import { IMAGE_MIME_TYPES, MAX_IMAGE_BYTES, MAX_IMAGES_PER_PROMPT } from '@agent-web-ui/shared';
import type { ImageAttachment, ImageMimeType, Usage } from '@agent-web-ui/shared';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ClipboardEvent, DragEvent, KeyboardEvent, ReactNode } from 'react';
import { ArrowUpIcon, CrossIcon, PaperclipIcon, StopIcon } from './icons.tsx';
import { Tooltip } from './Tooltip.tsx';
import { PromptHistory } from '../chat/promptHistory.ts';
import { UsageIndicator } from './UsageIndicator.tsx';

export interface ComposerProps {
  onSend: (text: string, images: ImageAttachment[]) => void;
  onStop: () => void;
  /** A turn is running: input disabled, Stop shown. */
  busy: boolean;
  /** Composer unusable (disconnected, fatal error). */
  disabled: boolean;
  /** Context usage, shown next to the send button. */
  usage?: Usage | null;
  /** Left side of the bottom row: the session settings. */
  toolbar?: ReactNode;
  /** The agent accepts images: shows the attach button and takes pasted/dropped images. */
  imagesSupported?: boolean;
}

interface Pending {
  key: number;
  image: ImageAttachment;
  previewUrl: string;
}

const NOTICE_MS = 4000;
const UNSUPPORTED_NOTICE = 'This agent does not accept images';
const ACCEPT = IMAGE_MIME_TYPES.join(',');
const MAX_MB = MAX_IMAGE_BYTES / (1024 * 1024);

const isImageType = (type: string): type is ImageMimeType =>
  (IMAGE_MIME_TYPES as readonly string[]).includes(type);

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => {
      reject(new Error('read failed'));
    };
    reader.readAsDataURL(file);
  });
}

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer.types).includes('Files');
}

const MAX_HEIGHT_RATIO = 0.4;

export function Composer({
  onSend,
  onStop,
  busy,
  disabled,
  usage = null,
  toolbar,
  imagesSupported = false,
}: ComposerProps) {
  const [text, setText] = useState('');
  const [history] = useState(() => new PromptHistory());
  const [pending, setPending] = useState<Pending[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const nextKey = useRef(1);
  // Mirrors `pending` (updated with it) so async adds see the latest count and unmount can revoke.
  const pendingRef = useRef<Pending[]>([]);
  const input = useRef<HTMLTextAreaElement>(null);
  const locked = busy || disabled;

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${String(Math.min(el.scrollHeight, window.innerHeight * MAX_HEIGHT_RATIO))}px`;
  }, [text]);

  // Give the focus back once the turn is over, unless the user went elsewhere.
  useEffect(() => {
    if (!locked && (document.activeElement === document.body || document.activeElement === null)) {
      input.current?.focus();
    }
  }, [locked]);

  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(() => {
      setNotice(null);
    }, NOTICE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [notice]);

  useEffect(
    () => () => {
      for (const p of pendingRef.current) URL.revokeObjectURL(p.previewUrl);
    },
    [],
  );

  const addFiles = async (files: File[]) => {
    if (files.length === 0) return;
    if (!imagesSupported) {
      setNotice(UNSUPPORTED_NOTICE);
      return;
    }
    let count = pendingRef.current.length;
    let problem: string | null = null;
    const added: Pending[] = [];
    for (const file of files) {
      const name = file.name || 'image';
      if (!isImageType(file.type)) {
        problem = `${name}: unsupported type`;
      } else if (file.size > MAX_IMAGE_BYTES) {
        problem = `${name} is larger than ${String(MAX_MB)} MB`;
      } else if (count >= MAX_IMAGES_PER_PROMPT) {
        problem = `At most ${String(MAX_IMAGES_PER_PROMPT)} images per message`;
      } else {
        try {
          const data = await readBase64(file);
          count += 1;
          added.push({
            key: nextKey.current++,
            image: { mimeType: file.type, data },
            previewUrl: URL.createObjectURL(file),
          });
        } catch {
          problem = `${name}: could not be read`;
        }
      }
    }
    if (added.length > 0) {
      pendingRef.current = [...pendingRef.current, ...added];
      setPending(pendingRef.current);
    }
    setNotice(problem);
  };

  const remove = (key: number) => {
    const target = pendingRef.current.find((p) => p.key === key);
    if (target) URL.revokeObjectURL(target.previewUrl);
    pendingRef.current = pendingRef.current.filter((p) => p.key !== key);
    setPending(pendingRef.current);
    input.current?.focus();
  };

  const canSend = text.trim() !== '' || pending.length > 0;

  const submit = () => {
    if (locked || !canSend) return;
    history.add(text);
    onSend(
      text.trim(),
      pending.map((p) => p.image),
    );
    for (const p of pending) URL.revokeObjectURL(p.previewUrl);
    pendingRef.current = [];
    setPending([]);
    setNotice(null);
    setText('');
  };

  const onPaste = (e: ClipboardEvent) => {
    const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    e.preventDefault();
    void addFiles(files);
  };

  const onDrop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    void addFiles(Array.from(e.dataTransfer.files));
  };

  /** Shows a history entry, caret at the end. */
  const recall = (entry: string) => {
    setText(entry);
    requestAnimationFrame(() => {
      const el = input.current;
      if (el) el.setSelectionRange(entry.length, entry.length);
    });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
      return;
    }
    if (
      (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') ||
      e.shiftKey ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.nativeEvent.isComposing
    ) {
      return;
    }
    // Only from the first line (↑) or the last line (↓), so that moving the
    // caret inside a multi-line message still works.
    const el = e.currentTarget;
    if (el.selectionStart !== el.selectionEnd) return;
    const before = el.value.slice(0, el.selectionStart);
    const after = el.value.slice(el.selectionEnd);
    const entry =
      e.key === 'ArrowUp'
        ? before.includes('\n')
          ? null
          : history.previous(el.value)
        : after.includes('\n')
          ? null
          : history.next();
    if (entry === null) return;
    e.preventDefault();
    recall(entry);
  };

  return (
    <form
      className="composer"
      data-dragging={dragging || undefined}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onDragEnter={(e) => {
        if (hasFiles(e)) setDragging(true);
      }}
      onDragOver={(e) => {
        if (hasFiles(e)) e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      {dragging ? (
        <div className="drop-overlay" aria-hidden="true">
          Drop images here
        </div>
      ) : null}
      {notice !== null ? (
        <div className="composer-notice" role="alert">
          {notice}
        </div>
      ) : null}
      {pending.length > 0 ? (
        <ul className="attachments" aria-label="Attached images">
          {pending.map((p, i) => (
            <li key={p.key} className="attachment" data-testid="attachment">
              <img src={p.previewUrl} alt={`Attached image ${String(i + 1)}`} />
              <button
                type="button"
                className="attachment-remove"
                aria-label={`Remove image ${String(i + 1)}`}
                onClick={() => {
                  remove(p.key);
                }}
              >
                <CrossIcon size={10} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <textarea
        ref={input}
        aria-label="Message"
        rows={1}
        value={text}
        disabled={locked}
        placeholder="Message the agent (Enter to send, Shift+Enter for a newline)"
        onChange={(e) => {
          setText(e.target.value);
          history.edited();
        }}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
      />
      <div className="composer-row">
        <div className="composer-tools">
          {imagesSupported ? (
            <>
              <input
                ref={fileInput}
                type="file"
                className="sr-only"
                data-testid="attach-input"
                accept={ACCEPT}
                multiple
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  void addFiles(files);
                }}
              />
              <Tooltip content="Attach images">
                <button
                  type="button"
                  className="icon-btn new-conversation-btn"
                  data-testid="attach-button"
                  aria-label="Attach images"
                  disabled={disabled}
                  onClick={() => fileInput.current?.click()}
                >
                  <PaperclipIcon size={14} />
                </button>
              </Tooltip>
            </>
          ) : null}
          {toolbar}
        </div>
        <UsageIndicator usage={usage} />
        {busy && !disabled ? (
          <Tooltip content="Stop">
            <button
              type="button"
              className="send-btn send-btn-stop"
              aria-label="Stop"
              onClick={onStop}
            >
              <StopIcon size={12} />
            </button>
          </Tooltip>
        ) : (
          <Tooltip content="Send">
            <button
              type="submit"
              className="send-btn"
              aria-label="Send"
              disabled={locked || !canSend}
            >
              <ArrowUpIcon size={14} />
            </button>
          </Tooltip>
        )}
      </div>
    </form>
  );
}
