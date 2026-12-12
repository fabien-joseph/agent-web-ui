import type { Usage } from '@agent-web-ui/shared';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { ArrowUpIcon, StopIcon } from './icons.tsx';
import { Tooltip } from './Tooltip.tsx';
import { UsageIndicator } from './UsageIndicator.tsx';

export interface ComposerProps {
  onSend: (text: string) => void;
  onStop: () => void;
  /** A turn is running: input disabled, Stop shown. */
  busy: boolean;
  /** Composer unusable (disconnected, fatal error). */
  disabled: boolean;
  /** Context usage, shown next to the send button. */
  usage?: Usage | null;
  /** Left side of the bottom row: the session settings. */
  toolbar?: ReactNode;
}

const MAX_HEIGHT_RATIO = 0.4;

export function Composer({ onSend, onStop, busy, disabled, usage = null, toolbar }: ComposerProps) {
  const [text, setText] = useState('');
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

  const submit = () => {
    const trimmed = text.trim();
    if (locked || trimmed === '') return;
    onSend(trimmed);
    setText('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <textarea
        ref={input}
        aria-label="Message"
        rows={1}
        value={text}
        disabled={locked}
        placeholder="Message the agent (Enter to send, Shift+Enter for a newline)"
        onChange={(e) => {
          setText(e.target.value);
        }}
        onKeyDown={onKeyDown}
      />
      <div className="composer-row">
        <div className="composer-tools">{toolbar}</div>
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
              disabled={locked || text.trim() === ''}
            >
              <ArrowUpIcon size={14} />
            </button>
          </Tooltip>
        )}
      </div>
    </form>
  );
}
