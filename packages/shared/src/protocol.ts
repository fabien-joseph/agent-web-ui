/**
 * WebSocket protocol between the browser and the server, at path `/ws`.
 * One WebSocket connection = one agent session. Messages are JSON objects
 * discriminated by `type`.
 */
import type { AgentEvent, PermissionRequest, StopReason } from './domain.js';

export const PROTOCOL_VERSION = 1;

export const WS_PATH = '/ws';

/** Messages sent by the browser. */
export type ClientMessage =
  | { type: 'prompt'; text: string }
  | { type: 'cancel' }
  /** `optionId: null` dismisses the request (treated as a refusal by the agent). */
  | { type: 'permission_response'; requestId: string; optionId: string | null };

/** Messages sent by the server. */
export type ServerMessage =
  | {
      type: 'session_ready';
      protocolVersion: number;
      sessionId: string;
      agent: { name: string; version: string } | null;
      cwd: string;
    }
  | { type: 'agent_event'; event: AgentEvent }
  | { type: 'permission_request'; requestId: string; request: PermissionRequest }
  /** The agent no longer waits for this request (turn cancelled, agent gone…). */
  | { type: 'permission_dismissed'; requestId: string }
  | { type: 'turn_end'; stopReason: StopReason }
  /** The current turn failed; the session can still be used. */
  | { type: 'turn_error'; message: string }
  /** The session is unusable (agent failed to start or exited). */
  | { type: 'fatal_error'; message: string };
