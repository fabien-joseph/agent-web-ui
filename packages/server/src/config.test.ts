import { describe, expect, it } from 'vitest';
import { DEFAULT_PORT, loadConfig } from './config.js';

describe('loadConfig', () => {
  it('defaults to Copilot CLI on the default port, bound to loopback', () => {
    const config = loadConfig([], {});
    expect(config.host).toBe('127.0.0.1');
    expect(config.port).toBe(DEFAULT_PORT);
    expect(config.agent).toEqual({ command: 'copilot', args: ['--acp', '--stdio'] });
  });

  it('reads the agent command from AGENT_COMMAND', () => {
    const config = loadConfig([], { AGENT_COMMAND: ' mock-agent  --fast ' });
    expect(config.agent).toEqual({ command: 'mock-agent', args: ['--fast'] });
  });

  it('prefers the agent command given after --', () => {
    const config = loadConfig(['--', 'node', 'agent.js'], { AGENT_COMMAND: 'ignored' });
    expect(config.agent).toEqual({ command: 'node', args: ['agent.js'] });
  });

  it('accepts the agent command as plain arguments', () => {
    const config = loadConfig(['node', 'agent.js'], {});
    expect(config.agent).toEqual({ command: 'node', args: ['agent.js'] });
  });

  it('rejects an invalid port', () => {
    expect(() => loadConfig([], { PORT: 'abc' })).toThrow('Invalid PORT');
  });
});
