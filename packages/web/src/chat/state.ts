import type {
  ConversationSummary,
  ImageAttachment,
  PastSession,
  PermissionRequest,
  PlanEntry,
  SessionGrant,
  SessionSetting,
  SlashCommand,
  StopReason,
  ToolCall,
  ToolCallPatch,
  Usage,
} from '@agent-web-ui/shared';
import type { ServerMessage } from '@agent-web-ui/shared';

export type ConnectionStatus = 'connecting' | 'open' | 'closed';

export type PermissionStatus = 'pending' | 'answered' | 'dismissed';

export type ChatItem =
  | { kind: 'user'; id: string; text: string; images?: ImageAttachment[]; files?: string[] }
  | { kind: 'agent'; id: string; text: string; messageId?: string }
  | { kind: 'thought'; id: string; text: string; messageId?: string }
  | {
      kind: 'tool';
      id: string;
      toolCall: ToolCall;
      /** UI-only: the turn ended while the call was still pending/in progress. */
      interrupted?: StopReason | 'error';
    }
  | {
      kind: 'permission';
      id: string;
      requestId: string;
      request: PermissionRequest;
      status: PermissionStatus;
      chosenOptionId: string | null;
    }
  | { kind: 'notice'; id: string; level: 'info' | 'error'; text: string };

export interface SessionInfo {
  agent: { name: string; version: string } | null;
  cwd: string;
  /** The agent accepts image attachments. */
  imagesSupported: boolean;
}

export interface DirectoryListing {
  /** The path as resolved by the server. */
  path: string;
  entries: string[];
  error?: string;
}

export interface PastSessions {
  /** False when the agent cannot list or load sessions. */
  supported: boolean;
  items: PastSession[];
}

export interface ChatState {
  items: ChatItem[];
  nextId: number;
  connection: ConnectionStatus;
  session: SessionInfo | null;
  turnActive: boolean;
  fatalError: string | null;
  settings: SessionSetting[];
  settingError: string | null;
  /** A `set_setting` was sent and not answered yet. */
  settingPending: boolean;
  /** The agent's latest plan, if it published one. */
  plan: PlanEntry[] | null;
  /** Latest context usage reported by the agent. */
  usage: Usage | null;
  /** Slash commands the agent offers (each update replaces the list). */
  commands: SlashCommand[];
  /** Latest `files` answer (for `@` mentions); null until the first one. */
  fileSearch: { query: string; entries: string[] } | null;
  /** Every conversation, most recent activity first. */
  conversations: ConversationSummary[];
  /** The conversation shown in this tab, null when none is open. */
  currentConversationId: string | null;
  /** Why the shown conversation went away; null while one is open. */
  closedReason: string | null;
  /** Latest `past_sessions` answer; null until the first one. */
  pastSessions: PastSessions | null;
  /** Latest `list_directories` answers, keyed by the path that was requested. */
  directories: Record<string, DirectoryListing>;
  /** The latest `turn_error` (n counts them); cleared when a conversation is shown. */
  lastTurnError: { n: number; text: string } | null;
  turnErrorCount: number;
  /** How many `session_ready` were received: a conversation was (re)shown. */
  readyCount: number;
  /** Counters the composer watches to know if its last message was taken or refused. */
  promptEchoCount: number;
  promptRefusedCount: number;
  /** What the user allowed with "Always allow" in the shown conversation. */
  grants: SessionGrant[];
}

export type ChatAction =
  | { type: 'server'; message: ServerMessage }
  | { type: 'connection'; status: ConnectionStatus }
  | { type: 'permission_answered'; requestId: string; optionId: string }
  | { type: 'setting_requested' };

export const initialChatState: ChatState = {
  items: [],
  nextId: 1,
  connection: 'connecting',
  session: null,
  turnActive: false,
  fatalError: null,
  settings: [],
  settingError: null,
  settingPending: false,
  plan: null,
  usage: null,
  commands: [],
  fileSearch: null,
  conversations: [],
  currentConversationId: null,
  closedReason: null,
  pastSessions: null,
  directories: {},
  lastTurnError: null,
  turnErrorCount: 0,
  readyCount: 0,
  promptEchoCount: 0,
  promptRefusedCount: 0,
  grants: [],
};

const STOP_NOTICES: Record<StopReason, string | null> = {
  end_turn: null,
  cancelled: 'Cancelled',
  refusal: 'Refused by the agent',
  max_tokens: 'Stopped: maximum tokens reached',
  max_turn_requests: 'Stopped: maximum number of model requests reached',
};

function push(state: ChatState, build: (id: string) => ChatItem): ChatState {
  const id = `item-${String(state.nextId)}`;
  return { ...state, items: [...state.items, build(id)], nextId: state.nextId + 1 };
}

/**
 * Appends a chunk to the last item of the same kind and the same `messageId`
 * (both absent counts as the same); otherwise a new item starts. Copilot sends
 * its "Info: …" notices without a messageId, between messages that have one.
 */
function appendText(
  state: ChatState,
  kind: 'agent' | 'thought',
  text: string,
  messageId: string | undefined,
): ChatState {
  const last = state.items.at(-1);
  if (last?.kind === kind && last.messageId === messageId) {
    const items = [...state.items.slice(0, -1), { ...last, text: last.text + text }];
    return { ...state, items };
  }
  return push(state, (id) =>
    messageId === undefined ? { kind, id, text } : { kind, id, text, messageId },
  );
}

function definedOnly(patch: ToolCallPatch): ToolCallPatch {
  return Object.fromEntries(
    Object.entries(patch).filter(([, value]: [string, unknown]) => value !== undefined),
  ) as ToolCallPatch;
}

function mergeToolCall(state: ChatState, patch: ToolCallPatch): ChatState {
  const clean = definedOnly(patch);
  // The latest card with that id (an agent may reuse ids across turns).
  const index = state.items.findLastIndex((i) => i.kind === 'tool' && i.toolCall.id === patch.id);
  if (index === -1) {
    const base: ToolCall = {
      title: patch.id,
      kind: 'other',
      status: 'pending',
      content: [],
      locations: [],
      ...clean,
    };
    return push(state, (id) => ({ kind: 'tool', id, toolCall: base }));
  }
  const items = state.items.map((item, i) =>
    i === index && item.kind === 'tool'
      ? { ...item, toolCall: { ...item.toolCall, ...clean } }
      : item,
  );
  return { ...state, items };
}

/** Tool calls still active when a turn ends will never get a final update. */
function interruptTools(state: ChatState, reason: StopReason | 'error'): ChatState {
  const items = state.items.map((item) =>
    item.kind === 'tool' &&
    (item.toolCall.status === 'pending' || item.toolCall.status === 'in_progress')
      ? { ...item, interrupted: reason }
      : item,
  );
  return { ...state, items };
}

function updatePermission(
  state: ChatState,
  requestId: string,
  update: { status: PermissionStatus; chosenOptionId: string | null },
): ChatState {
  const items = state.items.map((item) =>
    item.kind === 'permission' && item.requestId === requestId && item.status === 'pending'
      ? { ...item, ...update }
      : item,
  );
  return { ...state, items };
}

function reduceServer(state: ChatState, message: ServerMessage): ChatState {
  switch (message.type) {
    case 'session_ready':
      // The conversation history (if any) follows: start from a clean slate.
      return {
        ...state,
        items: [],
        nextId: 1,
        turnActive: false,
        fatalError: null,
        settingError: null,
        settingPending: false,
        plan: null,
        usage: null,
        commands: [],
        fileSearch: null,
        currentConversationId: message.conversationId,
        readyCount: state.readyCount + 1,
        closedReason: null,
        lastTurnError: null,
        grants: [],
        session: {
          agent: message.agent,
          cwd: message.cwd,
          imagesSupported: message.capabilities.images,
        },
        settings: message.settings,
      };
    case 'user_prompt':
      return push(
        {
          ...state,
          turnActive: true,
          promptEchoCount: state.promptEchoCount + 1,
          // A finished plan goes away with the next request.
          plan: state.plan?.every((e) => e.status === 'completed') === true ? null : state.plan,
        },
        (id) => ({
          kind: 'user',
          id,
          text: message.text,
          ...(message.images && message.images.length > 0 ? { images: message.images } : {}),
          ...(message.files && message.files.length > 0 ? { files: message.files } : {}),
        }),
      );
    case 'permission_answered':
      return updatePermission(
        state,
        message.requestId,
        message.optionId === null
          ? { status: 'dismissed', chosenOptionId: null }
          : { status: 'answered', chosenOptionId: message.optionId },
      );
    case 'agent_event': {
      const event = message.event;
      switch (event.type) {
        case 'message_chunk':
          return appendText(state, 'agent', event.text, event.messageId);
        case 'thought_chunk':
          return appendText(state, 'thought', event.text, event.messageId);
        case 'tool_call': {
          const { toolCall } = event;
          return push(state, (id) => ({ kind: 'tool', id, toolCall }));
        }
        case 'tool_call_update':
          return mergeToolCall(state, event.toolCall);
        case 'settings_update':
          return {
            ...state,
            settings: event.settings,
            settingError: null,
            settingPending: false,
          };
        case 'commands_update':
          return { ...state, commands: event.commands };
        case 'usage_update':
          return { ...state, usage: event.usage };
        case 'plan':
          return { ...state, plan: event.entries.length > 0 ? event.entries : null };
        case 'user_message_chunk':
          // The server turns these into `user_prompt`; nothing to do here.
          return state;
      }
      return state;
    }
    case 'permission_request':
      return push(state, (id) => ({
        kind: 'permission',
        id,
        requestId: message.requestId,
        request: message.request,
        status: 'pending',
        chosenOptionId: null,
      }));
    case 'permission_dismissed':
      return updatePermission(state, message.requestId, {
        status: 'dismissed',
        chosenOptionId: null,
      });
    case 'turn_end': {
      const text = STOP_NOTICES[message.stopReason];
      const next = interruptTools({ ...state, turnActive: false }, message.stopReason);
      return text === null
        ? next
        : push(next, (id) => ({ kind: 'notice', id, level: 'info', text }));
    }
    case 'turn_error':
      return push(
        {
          ...interruptTools({ ...state, turnActive: false }, 'error'),
          turnErrorCount: state.turnErrorCount + 1,
          lastTurnError: { n: state.turnErrorCount + 1, text: message.message },
        },
        (id) => ({
          kind: 'notice',
          id,
          level: 'error',
          text: message.message,
        }),
      );
    case 'prompt_refused': {
      const refused = { ...state, promptRefusedCount: state.promptRefusedCount + 1 };
      if (message.message === undefined) return refused;
      return push(
        {
          ...refused,
          turnErrorCount: state.turnErrorCount + 1,
          lastTurnError: { n: state.turnErrorCount + 1, text: message.message },
        },
        (id) => ({ kind: 'notice', id, level: 'error', text: message.message ?? '' }),
      );
    }
    case 'request_error':
      // A refused request: shown like an error, but a running turn goes on.
      return push(
        {
          ...state,
          turnErrorCount: state.turnErrorCount + 1,
          lastTurnError: { n: state.turnErrorCount + 1, text: message.message },
        },
        (id) => ({ kind: 'notice', id, level: 'error', text: message.message }),
      );
    case 'setting_error':
      return { ...state, settingError: message.message, settingPending: false };
    case 'fatal_error':
      return { ...state, turnActive: false, fatalError: message.message };
    case 'directories': {
      const { request, path, entries, error } = message;
      const listing: DirectoryListing =
        error === undefined ? { path, entries } : { path, entries, error };
      return { ...state, directories: { ...state.directories, [request]: listing } };
    }
    case 'files':
      return { ...state, fileSearch: { query: message.query, entries: message.entries } };
    case 'grants':
      return { ...state, grants: message.items };
    case 'conversations':
      return { ...state, conversations: message.items };
    case 'past_sessions':
      return { ...state, pastSessions: { supported: message.supported, items: message.items } };
    case 'conversation_closed':
      return {
        ...state,
        items: [],
        nextId: 1,
        turnActive: false,
        plan: null,
        usage: null,
        commands: [],
        session: null,
        currentConversationId: null,
        settingError: null,
        settingPending: false,
        closedReason: message.reason,
        lastTurnError: null,
        grants: [],
      };
  }
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'server':
      return reduceServer(state, action.message);
    case 'connection':
      return {
        ...state,
        connection: action.status,
        turnActive: action.status === 'closed' ? false : state.turnActive,
      };
    case 'permission_answered':
      return updatePermission(state, action.requestId, {
        status: 'answered',
        chosenOptionId: action.optionId,
      });
    case 'setting_requested':
      return { ...state, settingPending: true, settingError: null };
  }
}
