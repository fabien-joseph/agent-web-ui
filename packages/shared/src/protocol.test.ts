import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, WS_PATH, type ClientMessage } from './index.js';

describe('protocol', () => {
  it('exposes the protocol version and WebSocket path', () => {
    expect(PROTOCOL_VERSION).toBe(1);
    expect(WS_PATH).toBe('/ws');
  });

  it('round-trips a client message through JSON', () => {
    const message: ClientMessage = { type: 'permission_response', requestId: 'r1', optionId: null };
    expect(JSON.parse(JSON.stringify(message))).toEqual(message);
  });
});
