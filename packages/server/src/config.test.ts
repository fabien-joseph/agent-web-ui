import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CliError, DEFAULT_PORT, parseCli, type Config } from './config.js';

const dir = mkdtempSync(path.join(tmpdir(), 'omniscient-config-'));
/** A home without a knowledge base, so the machine's own never changes a test. */
const emptyHome = mkdtempSync(path.join(tmpdir(), 'omniscient-home-'));

function run(argv: string[], env: NodeJS.ProcessEnv = {}): Config {
  const cli = parseCli(argv, { HOME: emptyHome, ...env });
  if (cli.action !== 'run') throw new Error(`unexpected action ${cli.action}`);
  return cli.config;
}

describe('parseCli', () => {
  it('defaults to Copilot CLI and the default port, on loopback', () => {
    const config = run([]);
    expect(config.host).toBe('127.0.0.1');
    expect(config.port).toBe(DEFAULT_PORT);
    expect(config.agent).toEqual({ command: 'copilot', args: ['--acp', '--stdio'] });
    expect(config.debug).toBe(false);
  });

  it('works in the knowledge base by default, wherever it is started from', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'omniscient-home-'));
    const knowledge = path.join(home, 'omniscient-knowledge');
    mkdirSync(knowledge);
    expect(run([], { HOME: home })).toMatchObject({ cwd: knowledge, cwdOrigin: 'knowledge' });
  });

  it('falls back to the current directory when there is no knowledge base', () => {
    expect(run([])).toMatchObject({
      cwd: process.cwd(),
      cwdOrigin: 'current',
      knowledgeDir: path.join(emptyHome, 'omniscient-knowledge'),
    });
  });

  it('finds the knowledge base in OMNISCIENT_KNOWLEDGE, ~ expanded', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'omniscient-home-'));
    mkdirSync(path.join(home, 'kb'));
    expect(run([], { HOME: home, OMNISCIENT_KNOWLEDGE: '~/kb' }).cwd).toBe(path.join(home, 'kb'));
  });

  it('works in the current directory with --here, or in the one given', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'omniscient-home-'));
    mkdirSync(path.join(home, 'omniscient-knowledge'));
    expect(run(['--here'], { HOME: home })).toMatchObject({
      cwd: process.cwd(),
      cwdOrigin: 'here',
    });
    expect(run(['-C', dir], { HOME: home })).toMatchObject({ cwd: dir, cwdOrigin: 'option' });
    expect(run([], { HOME: home, AGENT_CWD: dir })).toMatchObject({ cwd: dir, cwdOrigin: 'env' });
    expect(run(['--here'], { HOME: home, AGENT_CWD: dir }).cwd).toBe(process.cwd());
  });

  it('reads options', () => {
    const config = run(['--cwd', dir, '-p', '8080', '--debug']);
    expect(config.cwd).toBe(dir);
    expect(config.port).toBe(8080);
    expect(config.debug).toBe(true);
  });

  it('reads environment variables, options taking precedence', () => {
    const env = { PORT: '9000', AGENT_CWD: dir, OMNISCIENT_DEBUG: '1' };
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

  it('reads init, with the knowledge base folder as default', () => {
    expect(parseCli(['init'], { HOME: emptyHome })).toEqual({
      action: 'init',
      dir: path.join(emptyHome, 'omniscient-knowledge'),
    });
    expect(parseCli(['init'], { HOME: emptyHome, OMNISCIENT_KNOWLEDGE: '~/kb' })).toEqual({
      action: 'init',
      dir: path.join(emptyHome, 'kb'),
    });
    expect(parseCli(['init', '~/other'], { HOME: emptyHome })).toEqual({
      action: 'init',
      dir: path.join(emptyHome, 'other'),
    });
    expect(parseCli(['init', '--help'], {})).toEqual({ action: 'help' });
    expect(() => parseCli(['init', 'a', 'b'], {})).toThrow('at most one folder');
    expect(() => parseCli(['init', '--port', '1'], {})).toThrow(CliError);
    expect(parseCli(['upgrade'], { HOME: emptyHome })).toEqual({
      action: 'upgrade',
      dir: path.join(emptyHome, 'omniscient-knowledge'),
    });
  });

  it('rejects mistakes with a CliError', () => {
    expect(() => parseCli(['--nope'], {})).toThrow(CliError);
    expect(() => parseCli(['copilot'], {})).toThrow('Put the agent command after --');
    expect(() => parseCli(['--port', 'abc'], {})).toThrow('Invalid port: abc');
    expect(() => parseCli(['--cwd', path.join(dir, 'missing')], {})).toThrow(
      'Working directory not found',
    );
    expect(() => parseCli(['--', ''], {})).toThrow(CliError);
    expect(() => parseCli(['--here', '--cwd', dir], {})).toThrow('either --here or --cwd');
  });
});
