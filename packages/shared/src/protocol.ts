/**
 * WebSocket protocol between the browser and the server.
 * Draft: messages will be added as features land.
 */

export const PROTOCOL_VERSION = 1;

/** Messages sent by the browser. */
export type ClientMessage = { type: 'prompt'; text: string } | { type: 'cancel' };

/** Messages sent by the server. */
export type ServerMessage =
  | { type: 'session_ready'; sessionId: string }
  | { type: 'message_chunk'; text: string }
  | { type: 'turn_end'; stopReason: string }
  | { type: 'error'; message: string };
