import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

const NEAR_BOTTOM_PX = 80;

/**
 * Keeps a scroll container pinned to its bottom while `version` changes, unless
 * the user scrolled up. `force` re-pins (e.g. when the user sends a message).
 */
export function useAutoScroll(
  ref: RefObject<HTMLElement | null>,
  version: unknown,
  force: boolean,
): { atBottom: boolean; onScroll: () => void; scrollToBottom: () => void } {
  const stuck = useRef(true);
  const [atBottom, setAtBottom] = useState(true);

  const scrollToBottom = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    stuck.current = true;
    setAtBottom(true);
    el.scrollTop = el.scrollHeight;
  }, [ref]);

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    stuck.current = near;
    setAtBottom(near);
  }, [ref]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (force) stuck.current = true;
    if (stuck.current) el.scrollTop = el.scrollHeight;
    else setAtBottom(false);
  }, [ref, version, force]);

  return { atBottom, onScroll, scrollToBottom };
}
