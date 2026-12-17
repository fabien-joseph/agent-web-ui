import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useAutoScroll } from './useAutoScroll.ts';

/** A scroll container with a fake layout (jsdom computes none). */
function fakeScroller(contentHeight: number, viewHeight = 500) {
  const el = document.createElement('div');
  const box = { content: contentHeight, top: 0 };
  Object.defineProperty(el, 'scrollHeight', { get: () => box.content });
  Object.defineProperty(el, 'clientHeight', { get: () => viewHeight });
  Object.defineProperty(el, 'scrollTop', {
    get: () => box.top,
    set: (value: number) => {
      box.top = Math.max(0, Math.min(value, box.content - viewHeight));
    },
  });
  return { el, box };
}

function setup(contentHeight = 2000) {
  const { el, box } = fakeScroller(contentHeight);
  const ref = { current: el };
  const hook = renderHook(
    ({ version, force, key }: { version: number; force: boolean; key: number }) =>
      useAutoScroll(ref, version, force, key),
    { initialProps: { version: 0, force: false, key: 1 } },
  );
  return { el, box, hook };
}

describe('useAutoScroll', () => {
  it('follows the bottom as the content grows', () => {
    const { box, hook } = setup();
    expect(box.top).toBe(1500);
    box.content = 2600;
    hook.rerender({ version: 1, force: false, key: 1 });
    expect(box.top).toBe(2100);
    expect(hook.result.current.atBottom).toBe(true);
  });

  it('does not take content added before a scroll event for the user scrolling up', () => {
    const { box, hook } = setup();
    // Pinned at 1500; more content arrives before the scroll event fires.
    box.content = 3000;
    act(() => {
      hook.result.current.onScroll();
    });
    expect(hook.result.current.atBottom).toBe(true);
    hook.rerender({ version: 1, force: false, key: 1 });
    expect(box.top).toBe(2500);
  });

  it('stays put once the user scrolled up, until asked to go down', () => {
    const { box, hook } = setup();
    box.top = 900;
    act(() => {
      hook.result.current.onScroll();
    });
    expect(hook.result.current.atBottom).toBe(false);
    box.content = 2600;
    hook.rerender({ version: 1, force: false, key: 1 });
    expect(box.top).toBe(900);

    act(() => {
      hook.result.current.scrollToBottom();
    });
    expect(box.top).toBe(2100);
    expect(hook.result.current.atBottom).toBe(true);
  });

  it('goes down when the user sends a message, or another conversation is shown', () => {
    const { box, hook } = setup();
    box.top = 100;
    act(() => {
      hook.result.current.onScroll();
    });
    hook.rerender({ version: 1, force: true, key: 1 });
    expect(box.top).toBe(1500);

    box.top = 100;
    act(() => {
      hook.result.current.onScroll();
    });
    expect(hook.result.current.atBottom).toBe(false);
    box.content = 4000;
    hook.rerender({ version: 2, force: false, key: 2 });
    expect(box.top).toBe(3500);
    expect(hook.result.current.atBottom).toBe(true);
  });
});
