import { useState } from 'react';

export interface WidthLimits {
  /** localStorage key that remembers the width. */
  storageKey: string;
  initial: number;
  min: number;
  max: number;
}

/** Room always left to the conversation when a panel grows. */
export const MIN_CHAT_WIDTH = 520;

function readWidth(limits: WidthLimits): number {
  try {
    const stored = Number(localStorage.getItem(limits.storageKey));
    if (Number.isFinite(stored) && stored > 0) {
      return Math.max(limits.min, Math.min(stored, limits.max));
    }
  } catch {
    // storage unavailable: use the default
  }
  return limits.initial;
}

function storeWidth(key: string, width: number): void {
  try {
    localStorage.setItem(key, String(width));
  } catch {
    // the width just won't be remembered
  }
}

/** A panel's width, set by dragging its edge and remembered across reloads. */
export function useResizableWidth(limits: WidthLimits): [number, (width: number) => void] {
  const [width, setWidthState] = useState(() => readWidth(limits));
  const setWidth = (value: number) => {
    const next = Math.max(limits.min, Math.min(Math.round(value), limits.max));
    setWidthState(next);
    storeWidth(limits.storageKey, next);
  };
  return [width, setWidth];
}
