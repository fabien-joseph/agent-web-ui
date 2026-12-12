import { useState } from 'react';
import type { KeyboardEvent } from 'react';

export interface ComposerProps {
  onSend: (text: string) => void;
  onStop: () => void;
  /** A turn is running: input disabled, Stop shown. */
  busy: boolean;
  /** Composer unusable (disconnected, fatal error). */
  disabled: boolean;
}

export function Composer({ onSend, onStop, busy, disabled }: ComposerProps) {
  const [text, setText] = useState('');
  const locked = busy || disabled;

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
        aria-label="Message"
        rows={2}
        value={text}
        disabled={locked}
        placeholder="Message the agent (Enter to send, Shift+Enter for a newline)"
        onChange={(e) => {
          setText(e.target.value);
        }}
        onKeyDown={onKeyDown}
      />
      {busy && !disabled ? (
        <button type="button" className="btn btn-reject" onClick={onStop}>
          Stop
        </button>
      ) : (
        <button type="submit" className="btn btn-allow" disabled={locked}>
          Send
        </button>
      )}
    </form>
  );
}
