import type { PermissionOption } from '@agent-web-ui/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  pendingPermissions,
  permissionContext,
  quickOptions,
  showPermissionInChat,
} from './permissions.ts';
import type { ChatItem } from './state.ts';

const request = (title: string) => ({
  toolCall: { id: title, title },
  options: [{ id: 'a', label: 'Allow', kind: 'allow_once' as const }],
});

const items: ChatItem[] = [
  { kind: 'user', id: 'item-1', text: 'fix it' },
  { kind: 'agent', id: 'item-2', text: 'I will edit the file.', messageId: 'm1' },
  { kind: 'agent', id: 'item-3', text: 'Info: compacting' },
  {
    kind: 'permission',
    id: 'item-4',
    requestId: 'p1',
    request: request('Edit a'),
    status: 'answered',
    chosenOptionId: 'a',
  },
  {
    kind: 'permission',
    id: 'item-5',
    requestId: 'p2',
    request: request('Edit b'),
    status: 'pending',
    chosenOptionId: null,
  },
  { kind: 'user', id: 'item-6', text: 'and this' },
  {
    kind: 'permission',
    id: 'item-7',
    requestId: 'p3',
    request: request('Edit c'),
    status: 'pending',
    chosenOptionId: null,
  },
];

describe('pendingPermissions', () => {
  it('lists the requests still waiting, oldest first', () => {
    expect(pendingPermissions(items).map((i) => i.requestId)).toEqual(['p2', 'p3']);
  });
});

describe('permissionContext', () => {
  it('is what the agent last said before asking, without notices', () => {
    expect(permissionContext(items, 'p2')).toBe('I will edit the file.');
  });

  it('does not look past the user message that started the turn', () => {
    expect(permissionContext(items, 'p3')).toBeNull();
    expect(permissionContext(items, 'unknown')).toBeNull();
  });
});

describe('quickOptions', () => {
  const option = (id: string, kind: PermissionOption['kind']): PermissionOption => ({
    id,
    label: id,
    kind,
  });

  it('keeps allow once and reject once, not always allow', () => {
    expect(
      quickOptions([
        option('always', 'allow_always'),
        option('once', 'allow_once'),
        option('no', 'reject_once'),
      ]).map((o) => o.id),
    ).toEqual(['once', 'no']);
  });

  it('falls back to the "always" forms when the agent offers only them', () => {
    expect(
      quickOptions([option('always', 'allow_always'), option('never', 'reject_always')]).map(
        (o) => o.id,
      ),
    ).toEqual(['always', 'never']);
  });
});

describe('showPermissionInChat', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('scrolls to the card in the chat, highlights it and focuses its first answer', () => {
    document.body.innerHTML = `
      <aside><div data-request-id="p1"><div class="permission-actions"><button>Panel</button></div></div></aside>
      <div class="messages"><div data-request-id="p1"><div class="permission-actions"><button>Allow</button></div></div></div>`;
    const card = document.querySelector<HTMLElement>('.messages [data-request-id]');
    if (!card) throw new Error('missing card');
    const scroll = vi.fn();
    card.scrollIntoView = scroll;
    expect(showPermissionInChat('p1')).toBe(true);
    expect(scroll).toHaveBeenCalledOnce();
    expect(card).toHaveClass('permission-flash');
    expect(document.activeElement).toHaveTextContent('Allow');
    expect(showPermissionInChat('p9')).toBe(false);
  });
});
