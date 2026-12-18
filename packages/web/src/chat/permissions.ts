import type { PermissionOption } from '@agent-web-ui/shared';
import { isNotice } from './activity.ts';
import type { ChatItem } from './state.ts';

export type PermissionItem = Extract<ChatItem, { kind: 'permission' }>;
export type QuestionItem = Extract<ChatItem, { kind: 'question' }>;
/** What waits for the user: a permission request or a question. */
export type AlertItem = PermissionItem | QuestionItem;

/** Permission requests and questions of the shown conversation, oldest first. */
export function alertItems(items: readonly ChatItem[]): AlertItem[] {
  return items.filter((i): i is AlertItem => i.kind === 'permission' || i.kind === 'question');
}

/** Requests and questions still waiting for the user, oldest first. */
export function pendingAlerts(items: readonly ChatItem[]): AlertItem[] {
  return alertItems(items).filter((i) => i.status === 'pending');
}

/** Permission requests of the shown conversation, oldest first. */
export function permissionItems(items: readonly ChatItem[]): PermissionItem[] {
  return items.filter((i): i is PermissionItem => i.kind === 'permission');
}

/** Requests still waiting for the user, oldest first. */
export function pendingPermissions(items: readonly ChatItem[]): PermissionItem[] {
  return permissionItems(items).filter((i) => i.status === 'pending');
}

/**
 * What the agent last said before asking: why it wants to do this. Only the
 * main agent's messages count (sub-agents talk to the main agent, not to the
 * user); status notices do not.
 */
export function permissionContext(items: readonly ChatItem[], requestId: string): string | null {
  const index = items.findIndex(
    (i) => (i.kind === 'permission' || i.kind === 'question') && i.requestId === requestId,
  );
  if (index === -1) return null;
  for (let i = index - 1; i >= 0; i--) {
    const item = items[i];
    if (item?.kind === 'user') return null;
    if (item?.kind === 'agent' && !isNotice(item) && item.text.trim() !== '') {
      return item.text.trim();
    }
  }
  return null;
}

/**
 * The answers offered where there is little room: allow once and reject once
 * (or their "always" form when the agent offers only that). "Always allow"
 * needs to be read with what it covers: it stays in the chat and the panel.
 */
export function quickOptions(options: readonly PermissionOption[]): PermissionOption[] {
  const allow =
    options.find((o) => o.kind === 'allow_once') ?? options.find((o) => o.kind === 'allow_always');
  const reject =
    options.find((o) => o.kind === 'reject_once') ??
    options.find((o) => o.kind === 'reject_always');
  return [allow, reject].filter((o) => o !== undefined);
}

/** The card of a request in the chat (PermissionCard sets `data-request-id`), not in the panel. */
export function findPermissionCard(requestId: string): HTMLElement | null {
  for (const element of document.querySelectorAll<HTMLElement>('.messages [data-request-id]')) {
    if (element.dataset.requestId === requestId) return element;
  }
  return null;
}

/**
 * Brings a request's card into view in the chat, highlights it briefly and
 * focuses its first answer, so that the keyboard follows.
 */
export function showPermissionInChat(requestId: string): boolean {
  const card = findPermissionCard(requestId);
  if (!card) return false;
  const reduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  card.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  card.classList.remove('permission-flash');
  // Restart the animation when it is asked again: a layout in between.
  card.getBoundingClientRect();
  card.classList.add('permission-flash');
  card
    .querySelector<HTMLElement>(
      '.permission-actions button, .question-form input, .question-form button',
    )
    ?.focus({ preventScroll: true });
  return true;
}
