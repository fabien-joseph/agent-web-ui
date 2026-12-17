import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

const NEAR_BOTTOM_PX = 80;

/**
 * Keeps a scroll container pinned to its bottom while its content grows,
 * unless the user scrolled up: then nothing moves, and `atBottom` is false
 * (for a "scroll to bottom" button).
 *
 * - `version` changes with the content (e.g. the message list); `force`
 *   re-pins (e.g. when the user sends a message).
 * - `resetKey` changes when other content is shown (another conversation):
 *   it starts at the bottom, wherever the previous one was.
 * - The content is also watched for size changes that come later (code
 *   highlighting, a Copy button once a reply ends, cards opening).
 *
 * Only a move up counts as the user leaving the bottom: content added below
 * between a programmatic scroll and its (asynchronous) scroll event must not
 * read as "the user scrolled up".
 */
export function useAutoScroll(
  ref: RefObject<HTMLElement | null>,
  version: unknown,
  force: boolean,
  resetKey?: unknown,
): { atBottom: boolean; onScroll: () => void; scrollToBottom: () => void } {
  const stuck = useRef(true);
  /** The scroll position last seen or set, to tell which way a scroll went. */
  const lastTop = useRef(0);
  const [atBottom, setAtBottom] = useState(true);

  const pin = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    lastTop.current = el.scrollTop;
  }, [ref]);

  const scrollToBottom = useCallback(() => {
    stuck.current = true;
    setAtBottom(true);
    pin();
  }, [pin]);

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const top = el.scrollTop;
    const near = el.scrollHeight - top - el.clientHeight < NEAR_BOTTOM_PX;
    if (near) stuck.current = true;
    else if (top < lastTop.current - 1) stuck.current = false;
    lastTop.current = top;
    setAtBottom(stuck.current);
  }, [ref]);

  // Another conversation: from its bottom.
  const [shownKey, setShownKey] = useState(resetKey);
  if (shownKey !== resetKey) {
    setShownKey(resetKey);
    setAtBottom(true);
  }
  useLayoutEffect(() => {
    stuck.current = true;
    pin();
  }, [resetKey, pin]);

  useLayoutEffect(() => {
    if (force) stuck.current = true;
    if (stuck.current) pin();
    else setAtBottom(false);
  }, [version, force, pin]);

  // Later growth, without a new version.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (stuck.current) pin();
    });
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    return () => {
      observer.disconnect();
    };
  }, [ref, pin]);

  return { atBottom, onScroll, scrollToBottom };
}
