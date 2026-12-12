import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CliError, DEFAULT_PORT, parseCli, type Config } from './config.js';

const dir = mkdtempSync(path.join(tmpdir(), 'agent-web-ui-config-'));

function run(argv: string[], env: NodeJS.ProcessEnv = {}): Config {
  const cli = parseCli(argv, env);
  if (cli.action !== 'run') throw new Error(`unexpected action ${cli.action}`);
  return cli.config;
}

describe('parseCli', () => {
  it('defaults to Copilot CLI, the default port and the current directory, on loopback', () => {
    const config = run([]);
    expect(config.host).toBe('127.0.0.1');
    expect(config.port).toBe(DEFAULT_PORT);
    expect(config.agent).toEqual({ command: 'copilot', args: ['--acp', '--stdio'] });
    expect(config.cwd).toBe(process.cwd());
    expect(config.debug).toBe(false);
  });

  it('reads options', () => {
    const config = run(['--cwd', dir, '-p', '8080', '--debug']);
    expect(config.cwd).toBe(dir);
    expect(config.port).toBe(8080);
    expect(config.debug).toBe(true);
  });

  it('reads environment variables, options taking precedence', () => {
    const env = { PORT: '9000', AGENT_CWD: dir, AGENT_WEB_UI_DEBUG: '1' };
    expect(run([], env)).toMatchObject({ port: 9000, cwd: dir, debug: true });
    expect(run(['--port', '9001'], env).port).toBe(9001);
  });

  it('takes the agent command after --, otherwise from AGENT_COMMAND', () => {
    expect(run([], { AGENT_COMMAND: ' mock-agent  --fast ' }).agent).toEqual({
      command: 'mock-agent',
      args: ['--fast'],
    });
    expect(run(['-p', '8080', '--', 'node', 'agent.js', '--port', '1'], {}).agent).toEqual({
      command: 'node',
      args: ['agent.js', '--port', '1'],
    });
  });

  it('reads extra allowed origins', () => {
    const config = run([], {
      EXTRA_ALLOWED_ORIGINS: 'http://127.0.0.1:5173, http://LocalHost:5173/,',
    });
    expect(config.extraOrigins).toEqual(['http://127.0.0.1:5173', 'http://localhost:5173']);
  });

  it('handles --help and --version', () => {
    expect(parseCli(['--help'], {})).toEqual({ action: 'help' });
    expect(parseCli(['-v'], {})).toEqual({ action: 'version' });
  });

  it('rejects mistakes with a CliError', () => {
    expect(() => parseCli(['--nope'], {})).toThrow(CliError);
    expect(() => parseCli(['copilot'], {})).toThrow('Put the agent command after --');
    expect(() => parseCli(['--port', 'abc'], {})).toThrow('Invalid port: abc');
    expect(() => parseCli(['--cwd', path.join(dir, 'missing')], {})).toThrow(
      'Working directory not found',
    );
    expect(() => parseCli(['--', ''], {})).toThrow(CliError);
  });
});
