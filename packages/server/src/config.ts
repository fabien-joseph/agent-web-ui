import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface AgentCommand {
  command: string;
  args: string[];
}

export interface Config {
  host: '127.0.0.1';
  port: number;
  agent: AgentCommand;
  /** Working directory for the agent and its sessions. */
  cwd: string;
  webRoot: string;
  /** Origins allowed to open the WebSocket, besides the server's own. */
  extraOrigins: string[];
}

export const DEFAULT_PORT = 7420;
export const DEFAULT_AGENT_COMMAND = 'copilot --acp --stdio';

const defaultWebRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');

/**
 * Builds the configuration from CLI arguments and environment variables.
 * The agent command is taken from the arguments (after `--` if present),
 * otherwise from AGENT_COMMAND (split on whitespace), otherwise the Copilot CLI default.
 */
export function loadConfig(argv: readonly string[], env: NodeJS.ProcessEnv): Config {
  const separator = argv.indexOf('--');
  const cliAgent = separator >= 0 ? argv.slice(separator + 1) : argv;
  const agentParts =
    cliAgent.length > 0
      ? cliAgent
      : (env.AGENT_COMMAND ?? DEFAULT_AGENT_COMMAND).trim().split(/\s+/);

  const [command, ...args] = agentParts;
  if (!command) {
    throw new Error('Agent command is empty');
  }

  return {
    host: '127.0.0.1',
    port: parsePort(env.PORT),
    agent: { command, args },
    cwd: path.resolve(env.AGENT_CWD ?? process.cwd()),
    webRoot: env.WEB_ROOT ?? defaultWebRoot,
    extraOrigins: (env.EXTRA_ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin !== ''),
  };
}

function parsePort(value: string | undefined): number {
  if (value === undefined || value === '') {
    return DEFAULT_PORT;
  }
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT: ${value}`);
  }
  return port;
}
