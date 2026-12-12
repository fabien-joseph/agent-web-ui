import type {
  ClientMessage,
  PermissionDecision,
  PermissionRequest,
  ServerMessage,
} from '@agent-web-ui/shared';
import { SettingNotAllowedError, type AgentSession, type SessionHandlers } from './acp/index.js';

/**
 * Bridges one browser connection and one agent session.
 * Create it, pass `handlers` to `newSession`, then `attach` the session.
 */
export class ChatSession {
  private session: AgentSession | null = null;
  private turnRunning = false;
  private closed = false;
  private nextPermissionId = 1;
  private readonly pendingPermissions = new Map<string, (decision: PermissionDecision) => void>();

  readonly handlers: SessionHandlers = {
    onEvent: (event) => {
      this.send({ type: 'agent_event', event });
    },
    onPermissionRequest: (request, signal) => this.askPermission(request, signal),
  };

  constructor(private readonly send: (message: ServerMessage) => void) {}

  attach(session: AgentSession): void {
    this.session = session;
  }

  handle(message: ClientMessage): void {
    switch (message.type) {
      case 'prompt':
        this.prompt(message.text);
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
          resolve(message.optionId === null ? null : { optionId: message.optionId });
        }
        break;
      }
      case 'set_setting':
        this.setSetting(message.settingId, message.value);
        break;
    }
  }

  /** The browser went away: dismiss pending requests and stop the turn. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    for (const resolve of this.pendingPermissions.values()) resolve(null);
    this.pendingPermissions.clear();
    if (this.turnRunning) {
      void this.session?.cancel().catch(() => undefined);
    }
  }

  private prompt(text: string): void {
    const session = this.session;
    if (!session) {
      this.send({ type: 'turn_error', message: 'The session is not ready yet' });
      return;
    }
    if (this.turnRunning) {
      this.send({ type: 'turn_error', message: 'A turn is already running' });
      return;
    }
    this.turnRunning = true;
    session
      .prompt(text)
      .then((stopReason) => {
        this.send({ type: 'turn_end', stopReason });
      })
      .catch((error: unknown) => {
        this.send({
          type: 'turn_error',
          message: error instanceof Error ? error.message : String(error),
        });
      })
      .finally(() => {
        this.turnRunning = false;
      });
  }

  private setSetting(settingId: string, value: string): void {
    const session = this.session;
    if (!session) {
      this.send({ type: 'setting_error', message: 'The session is not ready yet' });
      return;
    }
    if (this.turnRunning) {
      this.send({ type: 'setting_error', message: 'Settings cannot change during a turn' });
      return;
    }
    session
      .setSetting(settingId, value)
      .then((settings) => {
        this.send({ type: 'agent_event', event: { type: 'settings_update', settings } });
      })
      .catch((error: unknown) => {
        this.send({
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
    if (this.closed) return Promise.resolve(null);
    const requestId = `permission-${String(this.nextPermissionId++)}`;
    return new Promise((resolve) => {
      const onAbort = () => {
        if (this.pendingPermissions.delete(requestId)) {
          this.send({ type: 'permission_dismissed', requestId });
          resolve(null);
        }
      };
      this.pendingPermissions.set(requestId, (decision) => {
        signal.removeEventListener('abort', onAbort);
        resolve(decision);
      });
      signal.addEventListener('abort', onAbort, { once: true });
      this.send({ type: 'permission_request', requestId, request });
    });
  }
}
