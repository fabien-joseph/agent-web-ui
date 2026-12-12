import { describe, expect, it } from 'vitest';
import { isAllowedHost, isAllowedOrigin } from './request-guard.js';

describe('isAllowedHost', () => {
  it('accepts loopback names with the server port', () => {
    expect(isAllowedHost('127.0.0.1:7420', 7420)).toBe(true);
    expect(isAllowedHost('LOCALHOST:7420', 7420)).toBe(true);
  });

  it('rejects other hosts, ports or a missing header (DNS rebinding)', () => {
    expect(isAllowedHost('evil.example:7420', 7420)).toBe(false);
    expect(isAllowedHost('127.0.0.1:8080', 7420)).toBe(false);
    expect(isAllowedHost('127.0.0.1', 7420)).toBe(false);
    expect(isAllowedHost(undefined, 7420)).toBe(false);
  });
});

describe('isAllowedOrigin', () => {
  it("accepts the server's own origins and configured extras", () => {
    expect(isAllowedOrigin('http://localhost:7420', 7420, [])).toBe(true);
    expect(isAllowedOrigin('http://127.0.0.1:7420', 7420, [])).toBe(true);
    expect(isAllowedOrigin('http://127.0.0.1:5173', 7420, ['http://127.0.0.1:5173'])).toBe(true);
  });

  it('rejects foreign or missing origins (cross-site WebSocket hijacking)', () => {
    expect(isAllowedOrigin('https://evil.example', 7420, [])).toBe(false);
    expect(isAllowedOrigin('http://127.0.0.1:5173', 7420, [])).toBe(false);
    expect(isAllowedOrigin('null', 7420, [])).toBe(false);
    expect(isAllowedOrigin(undefined, 7420, [])).toBe(false);
  });
});
