/**
 * WebSocket protocol between the browser and the server, at path `/ws`.
 * Messages are JSON objects discriminated by `type`.
 *
 * A conversation (one agent session) outlives the WebSocket: the browser
 * reconnects with `/ws?conversation=<id>` to resume it, for example after a
 * page reload. The server then sends `session_ready` followed by the
 * conversation's history, as the same messages that were sent live.
 */
import type {
  AgentEvent,
  ImageAttachment,
  PermissionRequest,
  SessionSetting,
  StopReason,
} from './domain.js';

export const PROTOCOL_VERSION = 1;

export const WS_PATH = '/ws';

/** Query parameter of the WebSocket URL naming the conversation to resume. */
export const CONVERSATION_PARAM = 'conversation';

/** Messages sent by the browser. */
export type ClientMessage =
  /** `text` may be empty when images are attached. */
  | { type: 'prompt'; text: string; images?: ImageAttachment[] }
  | { type: 'cancel' }
  /** `optionId: null` dismisses the request (treated as a refusal by the agent). */
  | { type: 'permission_response'; requestId: string; optionId: string | null }
  /** Changes a session setting; answered with a `settings_update` event or `setting_error`. */
  | { type: 'set_setting'; settingId: string; value: string }
  /** Ends the current conversation (cancelling its turn) and starts a new one. */
  | { type: 'new_conversation' };

/** Messages sent by the server. */
export type ServerMessage =
  | {
      type: 'session_ready';
      protocolVersion: number;
      /** Pass it back as the `conversation` query parameter to resume this conversation. */
      conversationId: string;
      sessionId: string;
      agent: { name: string; version: string } | null;
      cwd: string;
      settings: SessionSetting[];
      /** What the agent accepts in a message besides text. */
      capabilities: { images: boolean };
    }
  /** The user's message, echoed so that every view of the conversation shows it. */
  | { type: 'user_prompt'; text: string; images?: ImageAttachment[] }
  | { type: 'agent_event'; event: AgentEvent }
  | { type: 'permission_request'; requestId: string; request: PermissionRequest }
  /** The user answered this request (`optionId: null`: dismissed). */
  | { type: 'permission_answered'; requestId: string; optionId: string | null }
  /** The agent no longer waits for this request (turn cancelled, agent gone…). */
  | { type: 'permission_dismissed'; requestId: string }
  | { type: 'turn_end'; stopReason: StopReason }
  /** A `set_setting` request failed; the settings are unchanged. */
  | { type: 'setting_error'; message: string }
  /** The current turn failed; the session can still be used. */
  | { type: 'turn_error'; message: string }
  /** The session is unusable (agent failed to start or exited). */
  | { type: 'fatal_error'; message: string };
