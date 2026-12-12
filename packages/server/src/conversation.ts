import { randomUUID } from 'node:crypto';
import {
  MAX_TITLE_LENGTH,
  type ClientMessage,
  type ConversationSummary,
  type ImageAttachment,
  type PermissionDecision,
  type PermissionRequest,
  type SessionGrant,
  type ServerMessage,
  type SessionSetting,
} from '@agent-web-ui/shared';
import { resolveFileInside } from './files.js';
import { offeredCommands, refusedCommand } from './slash-commands.js';
import { SettingNotAllowedError, type AgentSession, type SessionHandlers } from './acp/index.js';

/** A browser tab showing the conversation. */
export interface ConversationView {
  send(message: ServerMessage): void;
  /** The conversation is no longer shown by this view (opened elsewhere, ended). */
  close(reason: string): void;
}

type ReadyMessage = Extract<ServerMessage, { type: 'session_ready' }>;

/** The client messages a conversation handles; the app handles the others. */
export type ConversationMessage = Extract<
  ClientMessage,
  { type: 'prompt' | 'cancel' | 'permission_response' | 'set_setting' }
>;

/** Messages after which the conversation's summary may differ. */
const SUMMARY_CHANGES = new Set<ServerMessage['type']>([
  'user_prompt',
  'turn_end',
  'turn_error',
  'permission_request',
  'permission_answered',
  'permission_dismissed',
]);

const TITLE_LENGTH = 60;

function titleOf(text: string, images: number): string {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line === '') return images > 1 ? `${String(images)} images` : 'Image';
  return line.length > TITLE_LENGTH ? `${line.slice(0, TITLE_LENGTH - 1)}…` : line;
}

/**
 * One agent session and its history. It outlives browser connections: a tab
 * attaches to it, and a reloaded tab attaches again and receives the history.
 * Nothing is decided while no tab is attached: a running turn goes on, and a
 * permission request waits for an answer.
 *
 * Create it, pass `handlers` to `newSession`, then call `start`.
 */
export class Conversation {
  readonly id = randomUUID();
  readonly createdAt = Date.now();
  private lastActivity = this.createdAt;
  private title: string | null = null;
  /** The user named the conversation: messages no longer change its title. */
  private named = false;
  /** Called when the summary (title, state, activity) may have changed. */
  onChange: () => void = () => undefined;
  private session: AgentSession | null = null;
  private ready: ReadyMessage | null = null;
  private view: ConversationView | null = null;
  private readonly history: ServerMessage[] = [];
  private turnRunning = false;
  /** Number of the last prompt sent: only its end ends the turn (ADR 0011). */
  private lastPrompt = 0;
  /** Prompts received, including those still being checked. */
  private promptCount = 0;
  private ended = false;
  private nextPermissionId = 1;
  /** True while a past session's history is being replayed. */
  private replaying = false;
  private readonly pendingPermissions = new Map<string, (decision: PermissionDecision) => void>();
  /** The requests behind `pendingPermissions`, to know what an answer grants. */
  private readonly permissionRequests = new Map<string, PermissionRequest>();
  private readonly grants: SessionGrant[] = [];

  readonly handlers: SessionHandlers = {
    onEvent: (event) => {
      if (event.type === 'user_message_chunk') {
        this.replayUserMessage(event.text ?? '', event.image);
      } else {
        this.emit({ type: 'agent_event', event });
      }
    },
    onPermissionRequest: (request, signal) => this.askPermission(request, signal),
  };

  /** `decorate` adds information to the settings before they are sent (e.g. model prices). */
  constructor(
    private readonly decorate: (settings: SessionSetting[]) => SessionSetting[] = (settings) =>
      settings,
  ) {}

  /** Sends the settings again, e.g. once model prices are known. */
  refreshSettings(): void {
    if (this.session) {
      this.emit({
        type: 'agent_event',
        event: { type: 'settings_update', settings: this.session.settings },
      });
    }
  }

  start(session: AgentSession, ready: Omit<ReadyMessage, 'type' | 'conversationId'>): void {
    this.session = session;
    this.ready = { type: 'session_ready', conversationId: this.id, ...ready };
    this.replaying = false;
  }

  /**
   * Call before loading a past session: its replayed history is recorded
   * without counting as activity, and it keeps the agent's title.
   */
  prepareResume(past: { title: string | null; updatedAt: string | null }): void {
    this.replaying = true;
    if (past.title) this.title = titleOf(past.title, 0);
    const updatedAt = past.updatedAt ? Date.parse(past.updatedAt) : NaN;
    if (!Number.isNaN(updatedAt)) this.lastActivity = updatedAt;
  }

  /** A replayed user message arrives in chunks: consecutive ones form one prompt. */
  private replayUserMessage(text: string, image: ImageAttachment | undefined): void {
    const last = this.history.at(-1);
    if (last?.type === 'user_prompt') {
      last.text += text;
      if (image) last.images = [...(last.images ?? []), image];
      return;
    }
    this.emit({ type: 'user_prompt', text, ...(image ? { images: [image] } : {}) });
  }

  get summary(): ConversationSummary {
    return {
      id: this.id,
      title: this.title,
      cwd: this.ready?.cwd ?? '',
      createdAt: this.createdAt,
      lastActivity: this.lastActivity,
      state: !this.turnRunning
        ? 'idle'
        : this.pendingPermissions.size > 0
          ? 'waiting_permission'
          : 'working',
    };
  }

  /**
   * Renames the conversation (and the agent's session, if it can). An empty
   * title goes back to the automatic one.
   */
  rename(title: string): void {
    const name = title.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH);
    if (name === '') {
      this.named = false;
      const first = this.history.find((m) => m.type === 'user_prompt');
      this.title = first ? titleOf(first.text, first.images?.length ?? 0) : null;
    } else {
      this.named = true;
      this.title = name;
      void this.session?.setTitle(name).catch(() => undefined);
    }
    this.onChange();
  }

  /** The agent's session id, once started. */
  get sessionId(): string | null {
    return this.ready?.sessionId ?? null;
  }

  get attached(): boolean {
    return this.view !== null;
  }

  /** Shows the conversation in a tab: sends `session_ready`, then the history. */
  attach(view: ConversationView): void {
    if (this.view && this.view !== view) {
      this.view.close('This conversation was opened in another tab.');
    }
    this.view = view;
    if (this.ready) {
      view.send({
        ...this.ready,
        settings: this.decorate(this.session?.settings ?? this.ready.settings),
      });
    }
    for (const message of this.history) view.send(message);
  }

  detach(view: ConversationView): void {
    if (this.view === view) {
      this.view = null;
    }
  }

  handle(message: ConversationMessage): void {
    switch (message.type) {
      case 'prompt':
        void this.prompt(message.text, message.images ?? [], message.files ?? []);
        break;
      case 'cancel':
        if (this.turnRunning) {
          void this.session?.cancel().catch(() => undefined);
        }
        break;
      case 'permission_response': {
        const resolve = this.pendingPermissions.get(message.requestId);
        if (resolve) {
          this.pendingPermissions.delete(message.requestId);
          this.emit({
            type: 'permission_answered',
            requestId: message.requestId,
            optionId: message.optionId,
          });
          this.noteGrant(message.requestId, message.optionId);
          resolve(message.optionId === null ? null : { optionId: message.optionId });
        }
        break;
      }
      case 'set_setting':
        this.setSetting(message.settingId, message.value);
        break;
    }
  }

  /** Ends the conversation: dismisses pending requests and stops the turn. */
  end(reason?: string): void {
    if (this.ended) return;
    this.ended = true;
    for (const resolve of this.pendingPermissions.values()) resolve(null);
    this.pendingPermissions.clear();
    const session = this.session;
    if (session) {
      const cancelled = this.turnRunning ? session.cancel() : Promise.resolve();
      void cancelled.then(() => session.close()).catch(() => undefined);
    }
    this.view?.close(reason ?? 'This conversation was closed.');
    this.view = null;
  }

  /** Sends to the attached tab, if any, without recording. */
  private sendNow(message: ServerMessage): void {
    this.view?.send(message);
  }

  /** Records a message in the history and sends it to the attached tab. */
  private emit(message: ServerMessage): void {
    if (this.ended) return;
    if (SUMMARY_CHANGES.has(message.type)) {
      if (message.type === 'user_prompt' && !this.replaying) {
        this.lastActivity = Date.now();
        if (!this.named) this.title ??= titleOf(message.text, message.images?.length ?? 0);
      }
      queueMicrotask(() => {
        this.onChange();
      });
    }
    if (message.type === 'agent_event' && message.event.type === 'commands_update') {
      message = {
        ...message,
        event: { ...message.event, commands: offeredCommands(message.event.commands) },
      };
    }
    if (message.type === 'agent_event' && message.event.type === 'settings_update') {
      message = {
        ...message,
        event: { ...message.event, settings: this.decorate(message.event.settings) },
      };
    }
    this.record(message);
    this.sendNow(message);
  }

  /** Consecutive chunks of one message, and consecutive usage updates, are merged. */
  private record(message: ServerMessage): void {
    // Only the latest list of grants matters.
    if (message.type === 'grants') {
      const previous = this.history.findIndex((m) => m.type === 'grants');
      if (previous >= 0) this.history.splice(previous, 1);
      this.history.push(message);
      return;
    }
    // Only the latest plan and command list matter: each update replaces the whole list.
    if (
      message.type === 'agent_event' &&
      (message.event.type === 'plan' || message.event.type === 'commands_update')
    ) {
      const kind = message.event.type;
      const previous = this.history.findIndex(
        (m) => m.type === 'agent_event' && m.event.type === kind,
      );
      if (previous >= 0) this.history.splice(previous, 1);
      this.history.push(message);
      return;
    }
    const last = this.history.at(-1);
    if (
      message.type === 'agent_event' &&
      message.event.type === 'usage_update' &&
      last?.type === 'agent_event' &&
      last.event.type === 'usage_update'
    ) {
      this.history[this.history.length - 1] = message;
      return;
    }
    if (
      message.type === 'agent_event' &&
      (message.event.type === 'message_chunk' || message.event.type === 'thought_chunk') &&
      last?.type === 'agent_event' &&
      last.event.type === message.event.type &&
      last.event.messageId === message.event.messageId
    ) {
      this.history[this.history.length - 1] = {
        ...last,
        event: { ...last.event, text: last.event.text + message.event.text },
      };
      return;
    }
    this.history.push(message);
  }

  private async prompt(text: string, images: ImageAttachment[], files: string[]): Promise<void> {
    const session = this.session;
    if (!session || this.ended) {
      this.sendNow({ type: 'turn_error', message: 'The session is not ready yet' });
      return;
    }
    const refused = refusedCommand(text);
    if (refused !== null) {
      this.sendNow({ type: 'turn_error', message: refused });
      return;
    }
    if (images.length > 0 && this.ready?.capabilities.images !== true) {
      this.sendNow({ type: 'turn_error', message: 'This agent does not accept images' });
      return;
    }
    const number = ++this.promptCount;
    // Busy from now on (settings cannot change while the files are checked).
    const wasRunning = this.turnRunning;
    this.turnRunning = true;
    const cwd = this.ready?.cwd ?? '';
    const resolved = await Promise.all(files.map((file) => resolveFileInside(cwd, file)));
    const missing = files.filter((_, i) => resolved[i] === null);
    if (missing.length > 0) {
      // Unless another prompt started meanwhile.
      if (this.promptCount === number) this.turnRunning = wasRunning;
      this.sendNow({ type: 'turn_error', message: `File not found: ${missing.join(', ')}` });
      return;
    }
    // The conversation may have ended while the files were checked.
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    if (this.ended) return;
    // Sent during a turn, it redirects the agent: the running turn is
    // cancelled by the agent, and its pending permission requests refused.
    if (wasRunning) this.dismissPermissions();
    this.lastPrompt = number;
    this.emit({
      type: 'user_prompt',
      text,
      ...(images.length > 0 ? { images } : {}),
      ...(files.length > 0 ? { files } : {}),
    });
    const links = files.map((name, i) => ({ path: resolved[i] ?? '', name }));
    session.prompt(text, images, links).then(
      (stopReason) => {
        if (number !== this.lastPrompt) return;
        this.turnRunning = false;
        this.emit({ type: 'turn_end', stopReason });
      },
      (error: unknown) => {
        if (number !== this.lastPrompt) return;
        this.turnRunning = false;
        this.emit({
          type: 'turn_error',
          message: error instanceof Error ? error.message : String(error),
        });
      },
    );
  }

  /** Records an "Always allow" answer, so the user can see what was granted. */
  private noteGrant(requestId: string, optionId: string | null): void {
    const request = this.permissionRequests.get(requestId);
    this.permissionRequests.delete(requestId);
    const option = request?.options.find((o) => o.id === optionId);
    if (!request || option?.kind !== 'allow_always') return;
    const label = request.commands?.join(', ') ?? request.toolCall.title ?? 'Permission';
    if (this.grants.some((g) => g.label === label)) return;
    this.grants.push({
      label,
      ...(request.toolCall.kind ? { kind: request.toolCall.kind } : {}),
      at: Date.now(),
    });
    this.emit({ type: 'grants', items: [...this.grants] });
  }

  /** Refuses every pending permission request and removes it from the tabs. */
  private dismissPermissions(): void {
    for (const [requestId, resolve] of this.pendingPermissions) {
      this.pendingPermissions.delete(requestId);
      this.permissionRequests.delete(requestId);
      this.emit({ type: 'permission_dismissed', requestId });
      resolve(null);
    }
  }

  private setSetting(settingId: string, value: string): void {
    const session = this.session;
    if (!session) {
      this.sendNow({ type: 'setting_error', message: 'The session is not ready yet' });
      return;
    }
    if (this.turnRunning) {
      this.sendNow({ type: 'setting_error', message: 'Settings cannot change during a turn' });
      return;
    }
    session
      .setSetting(settingId, value)
      .then((settings) => {
        this.emit({ type: 'agent_event', event: { type: 'settings_update', settings } });
      })
      .catch((error: unknown) => {
        this.sendNow({
          type: 'setting_error',
          message:
            error instanceof SettingNotAllowedError
              ? error.message
              : `The agent refused the change: ${error instanceof Error ? error.message : String(error)}`,
        });
      });
  }

  private askPermission(
    request: PermissionRequest,
    signal: AbortSignal,
  ): Promise<PermissionDecision> {
    if (this.ended) return Promise.resolve(null);
    const requestId = `permission-${String(this.nextPermissionId++)}`;
    return new Promise((resolve) => {
      const onAbort = () => {
        this.permissionRequests.delete(requestId);
        if (this.pendingPermissions.delete(requestId)) {
          this.emit({ type: 'permission_dismissed', requestId });
          resolve(null);
        }
      };
      this.permissionRequests.set(requestId, request);
      this.pendingPermissions.set(requestId, (decision) => {
        signal.removeEventListener('abort', onAbort);
        resolve(decision);
      });
      signal.addEventListener('abort', onAbort, { once: true });
      this.emit({ type: 'permission_request', requestId, request });
    });
  }
}
