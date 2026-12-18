import type { ConversationSummary } from '@agent-web-ui/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatState } from './state.ts';

const APP_NAME = 'agent-web-ui';
const BODY_MAX = 140;

function folderOf(cwd: string | undefined): string | undefined {
  return cwd?.split('/').filter(Boolean).at(-1);
}

function excerpt(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > BODY_MAX ? `${flat.slice(0, BODY_MAX - 1)}…` : flat;
}

function notificationsSupported(): boolean {
  return typeof Notification !== 'undefined';
}

/** Asks for notification permission; call it from a user gesture (e.g. sending a message). */
export function requestNotificationPermission(): void {
  if (notificationsSupported() && Notification.permission === 'default') {
    void Notification.requestPermission().catch(() => undefined);
  }
}

function notify(title: string, body: string, tag: string): void {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  try {
    const notification = new Notification(title, { body, tag });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  } catch {
    // Some browsers only allow notifications from a service worker.
  }
}

/**
 * While the tab is hidden, tells the user when the agent finishes a turn or
 * asks for a permission or asks a question: a system notification and a "●" in the tab title.
 */
export function useAttention(state: ChatState): void {
  const [attention, setAttention] = useState(false);
  const previous = useRef({ turnActive: state.turnActive, pending: new Set<string>() });
  const folder = folderOf(state.session?.cwd);
  const agentName = state.session?.agent?.name ?? 'The agent';

  const call = useCallback((title: string, body: string, tag: string) => {
    if (!document.hidden) return;
    setAttention(true);
    notify(title, body, `${APP_NAME}-${tag}`);
  }, []);

  useEffect(() => {
    const pending = new Set<string>();
    for (const item of state.items) {
      if ((item.kind !== 'permission' && item.kind !== 'question') || item.status !== 'pending')
        continue;
      pending.add(item.requestId);
      if (!previous.current.pending.has(item.requestId)) {
        const question = item.kind === 'question';
        call(
          question ? `${agentName} asks you` : `${agentName} needs your permission`,
          question
            ? excerpt(item.request.message)
            : (item.request.toolCall.title ?? 'Permission requested'),
          item.kind,
        );
      }
    }
    if (previous.current.turnActive && !state.turnActive) {
      const last = state.items.at(-1);
      const body = last?.kind === 'agent' ? excerpt(last.text) : 'The turn has ended.';
      call(`${agentName} has finished`, body, 'turn');
    }
    previous.current = { turnActive: state.turnActive, pending };
  }, [state.items, state.turnActive, agentName, call]);

  // Other conversations: the list's state transitions stand in for the events.
  const knownStates = useRef<Map<string, ConversationSummary['state']> | null>(null);
  useEffect(() => {
    const before = knownStates.current;
    const next = new Map(state.conversations.map((c) => [c.id, c.state]));
    knownStates.current = next;
    if (before === null || before.size === 0) return;
    for (const conversation of state.conversations) {
      if (conversation.id === state.currentConversationId) continue;
      const was = before.get(conversation.id) ?? 'idle';
      const body = conversation.title ?? 'New conversation';
      if (conversation.state === 'waiting_permission' && was !== 'waiting_permission') {
        call(`${agentName} needs you`, body, `permission-${conversation.id}`);
      } else if (conversation.state === 'idle' && was === 'working') {
        call(`${agentName} has finished`, body, `turn-${conversation.id}`);
      }
    }
  }, [state.conversations, state.currentConversationId, agentName, call]);

  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) setAttention(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  useEffect(() => {
    const base = folder ? `${folder} · ${APP_NAME}` : APP_NAME;
    document.title = attention ? `● ${base}` : base;
  }, [folder, attention]);
}
