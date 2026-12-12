import type { ConversationSummary } from '@agent-web-ui/shared';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialChatState, type ChatItem, type ChatState } from './state.ts';
import { requestNotificationPermission, useAttention } from './useAttention.ts';

const created: { title: string; body: string | undefined }[] = [];

class FakeNotification {
  static permission: NotificationPermission = 'granted';
  static requestPermission = vi.fn(() => Promise.resolve<NotificationPermission>('granted'));
  onclick: (() => void) | null = null;
  constructor(title: string, options?: NotificationOptions) {
    created.push({ title, body: options?.body });
  }
  close() {
    // nothing to close
  }
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
}

const session: NonNullable<ChatState['session']> = {
  agent: { name: 'Copilot', version: '1.0.0' },
  cwd: '/home/me/dev/project',
  imagesSupported: false,
};

function stateWith(items: ChatItem[], turnActive: boolean): ChatState {
  return { ...initialChatState, session, items, turnActive };
}

const answer: ChatItem = { kind: 'agent', id: '2', text: 'All done:\n the file is created.' };
const permission: ChatItem = {
  kind: 'permission',
  id: '3',
  requestId: 'p1',
  request: { toolCall: { id: 't1', title: 'Create file' }, options: [] },
  status: 'pending',
  chosenOptionId: null,
};

beforeEach(() => {
  created.length = 0;
  FakeNotification.permission = 'granted';
  vi.stubGlobal('Notification', FakeNotification);
});

afterEach(() => {
  vi.unstubAllGlobals();
  setHidden(false);
});

describe('useAttention', () => {
  it('notifies when a turn ends while the tab is hidden, and marks the title', () => {
    setHidden(true);
    const { rerender } = renderHook(
      (state: ChatState) => {
        useAttention(state);
      },
      { initialProps: stateWith([], true) },
    );
    rerender(stateWith([answer], false));

    expect(created).toEqual([
      { title: 'Copilot has finished', body: 'All done: the file is created.' },
    ]);
    expect(document.title).toBe('● project · agent-web-ui');

    setHidden(false);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(document.title).toBe('project · agent-web-ui');
  });

  it('notifies once per new permission request', () => {
    setHidden(true);
    const { rerender } = renderHook(
      (state: ChatState) => {
        useAttention(state);
      },
      { initialProps: stateWith([], true) },
    );
    rerender(stateWith([permission], true));
    rerender(stateWith([permission], true));
    expect(created).toEqual([{ title: 'Copilot needs your permission', body: 'Create file' }]);
  });

  it('stays quiet while the tab is visible', () => {
    setHidden(false);
    const { rerender } = renderHook(
      (state: ChatState) => {
        useAttention(state);
      },
      { initialProps: stateWith([], true) },
    );
    rerender(stateWith([answer, permission], false));
    expect(created).toEqual([]);
    expect(document.title).toBe('project · agent-web-ui');
  });

  it('only marks the title when notifications are not allowed', () => {
    setHidden(true);
    FakeNotification.permission = 'denied';
    const { rerender } = renderHook(
      (state: ChatState) => {
        useAttention(state);
      },
      { initialProps: stateWith([], true) },
    );
    rerender(stateWith([answer], false));
    expect(created).toEqual([]);
    expect(document.title).toBe('● project · agent-web-ui');
  });
});

describe('useAttention, other conversations', () => {
  const summary = (id: string, state: ConversationSummary['state']): ConversationSummary => ({
    id,
    title: `Title ${id}`,
    cwd: '/w',
    createdAt: 1,
    lastActivity: 1,
    state,
  });
  const withList = (items: ConversationSummary[]): ChatState => ({
    ...stateWith([], false),
    currentConversationId: 'a',
    conversations: items,
  });

  function setup() {
    setHidden(true);
    return renderHook(
      (state: ChatState) => {
        useAttention(state);
      },
      { initialProps: withList([summary('a', 'idle'), summary('b', 'working')]) },
    );
  }

  it('notifies when a background conversation finishes or waits for permission', () => {
    const { rerender } = setup();
    rerender(withList([summary('a', 'idle'), summary('b', 'idle')]));
    expect(created).toEqual([{ title: 'Copilot has finished', body: 'Title b' }]);
    rerender(withList([summary('a', 'idle'), summary('b', 'waiting_permission')]));
    expect(created.at(-1)).toEqual({ title: 'Copilot needs your permission', body: 'Title b' });
    expect(document.title).toBe('● project · agent-web-ui');
  });

  it('leaves the shown conversation to the regular logic', () => {
    const { rerender } = renderHook(
      (state: ChatState) => {
        useAttention(state);
      },
      { initialProps: withList([summary('a', 'working')]) },
    );
    setHidden(true);
    rerender(withList([summary('a', 'waiting_permission')]));
    expect(created).toEqual([]);
  });

  it('does not notify for the first list received', () => {
    setHidden(true);
    const { rerender } = renderHook(
      (state: ChatState) => {
        useAttention(state);
      },
      { initialProps: stateWith([], false) },
    );
    rerender(withList([summary('b', 'waiting_permission')]));
    expect(created).toEqual([]);
  });
});

describe('requestNotificationPermission', () => {
  it('asks only when the user has not decided yet', () => {
    FakeNotification.permission = 'default';
    requestNotificationPermission();
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
    FakeNotification.permission = 'denied';
    requestNotificationPermission();
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
  });
});
