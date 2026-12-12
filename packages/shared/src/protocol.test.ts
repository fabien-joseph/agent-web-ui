import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, type ClientMessage } from './index.js';

describe('protocol', () => {
  it('exposes a protocol version', () => {
    expect(PROTOCOL_VERSION).toBe(1);
  });

  it('round-trips a client message through JSON', () => {
    const message: ClientMessage = { type: 'prompt', text: 'hello' };
    expect(JSON.parse(JSON.stringify(message))).toEqual(message);
  });
});
