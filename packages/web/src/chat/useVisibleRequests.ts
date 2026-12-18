import { useEffect, useState } from 'react';
import { findPermissionCard } from './permissions.ts';

/** Seen enough to be read: half of the card, or half of the screen for a tall one. */
const VISIBLE_RATIO = 0.5;

function isShown(entry: IntersectionObserverEntry): boolean {
  if (!entry.isIntersecting) return false;
  if (entry.intersectionRatio >= VISIBLE_RATIO) return true;
  const screen = entry.rootBounds?.height ?? window.innerHeight;
  return entry.intersectionRect.height >= screen * VISIBLE_RATIO;
}

/**
 * The requests (permissions, questions) whose card in the chat is on screen
 * now: the floating bubble leaves them out, it would only repeat them. A
 * card scrolled out of view counts again.
 */
export function useVisibleRequests(requestIds: readonly string[]): ReadonlySet<string> {
  const [visible, setVisible] = useState<ReadonlySet<string>>(() => new Set());
  const key = requestIds.join('\n');

  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') return;
    const ids = key === '' ? [] : key.split('\n');
    const shown = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.requestId;
          if (id === undefined) continue;
          if (isShown(entry)) shown.add(id);
          else shown.delete(id);
        }
        setVisible(new Set(shown));
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    for (const id of ids) {
      const card = findPermissionCard(id);
      if (card) observer.observe(card);
    }
    return () => {
      observer.disconnect();
      setVisible(new Set());
    };
  }, [key]);

  return visible;
}
