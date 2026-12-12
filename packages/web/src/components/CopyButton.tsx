import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckIcon, CopyIcon } from './icons.tsx';

const COPIED_MS = 1500;

/** Copies `text` to the clipboard; `copied` stays true for a moment. Failures are silent. */
function useCopy(text: string): { copied: boolean; copy: () => Promise<void> } {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return; // clipboard unavailable (insecure context, permission denied)
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setCopied(false);
    }, COPIED_MS);
  }, [text]);
  return { copied, copy };
}

export function CopyButton({
  text,
  label,
  className = '',
}: {
  text: string;
  /** Accessible name of the button. */
  label: string;
  className?: string;
}) {
  const { copied, copy } = useCopy(text);
  return (
    <button
      type="button"
      className={`copy-btn ${className}`.trim()}
      aria-label={label}
      onClick={() => void copy()}
    >
      {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
      <span>{copied ? 'Copied' : 'Copy'}</span>
    </button>
  );
}
