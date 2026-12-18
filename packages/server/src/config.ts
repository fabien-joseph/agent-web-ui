import { statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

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
  /** Log a summary of every ACP message. */
  debug: boolean;
}

export type Cli = { action: 'help' } | { action: 'version' } | { action: 'run'; config: Config };

/** A user mistake on the command line: show the message and the usage. */
export class CliError extends Error {}

export const DEFAULT_PORT = 7420;
export const DEFAULT_AGENT_COMMAND = 'copilot --acp --stdio';

export const USAGE = `Usage: omniscient [options] [-- <agent command>...]

Local web chat UI for ACP agents. Serves http://localhost:<port> and starts
the agent (default: ${DEFAULT_AGENT_COMMAND}) when the page opens.

Options:
  -C, --cwd <dir>    Working directory of the agent (default: current directory)
  -p, --port <port>  HTTP port, always bound to 127.0.0.1 (default: ${String(DEFAULT_PORT)})
      --debug        Log a summary of every ACP message
  -h, --help         Show this help
  -v, --version      Show the version

Environment: AGENT_CWD, PORT, AGENT_COMMAND, OMNISCIENT_DEBUG=1 (options win).

Examples:
  omniscient
  omniscient --cwd ~/dev/my-project --port 8080
  omniscient -- copilot --acp --stdio --model gpt-5`;

const defaultWebRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');

/**
 * Parses CLI arguments and environment variables. The agent command comes
 * from the arguments after `--`, otherwise AGENT_COMMAND (split on
 * whitespace), otherwise the Copilot CLI default.
 */
export function parseCli(argv: readonly string[], env: NodeJS.ProcessEnv): Cli {
  const separator = argv.indexOf('--');
  const ownArgs = separator >= 0 ? argv.slice(0, separator) : argv;
  const agentArgs = separator >= 0 ? argv.slice(separator + 1) : [];

  let values: { cwd?: string; port?: string; debug?: boolean; help?: boolean; version?: boolean };
  try {
    ({ values } = parseArgs({
      args: [...ownArgs],
      options: {
        cwd: { type: 'string', short: 'C' },
        port: { type: 'string', short: 'p' },
        debug: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(
      /positional/i.test(message)
        ? `${message}. Put the agent command after --, e.g. omniscient -- my-agent --acp`
        : message,
    );
  }

  if (values.help) return { action: 'help' };
  if (values.version) return { action: 'version' };

  const agentParts =
    agentArgs.length > 0
      ? agentArgs
      : (env.AGENT_COMMAND ?? DEFAULT_AGENT_COMMAND).trim().split(/\s+/);
  const [command, ...args] = agentParts;
  if (!command) {
    throw new CliError('The agent command is empty');
  }

  return {
    action: 'run',
    config: {
      host: '127.0.0.1',
      port: parsePort(values.port ?? env.PORT),
      agent: { command, args },
      cwd: parseCwd(values.cwd ?? env.AGENT_CWD ?? process.cwd()),
      webRoot: env.WEB_ROOT ?? defaultWebRoot,
      extraOrigins: (env.EXTRA_ALLOWED_ORIGINS ?? '')
        .split(',')
        // Compared with the browser's Origin header: lowercase, no trailing slash.
        .map((origin) => origin.trim().toLowerCase().replace(/\/+$/, ''))
        .filter((origin) => origin !== ''),
      // AGENT_WEB_UI_DEBUG: the name before the app was renamed Omniscient.
      debug:
        values.debug === true || env.OMNISCIENT_DEBUG === '1' || env.AGENT_WEB_UI_DEBUG === '1',
    },
  };
}

function parsePort(value: string | undefined): number {
  if (value === undefined || value === '') {
    return DEFAULT_PORT;
  }
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new CliError(`Invalid port: ${value}`);
  }
  return port;
}

function parseCwd(value: string): string {
  const resolved = path.resolve(value);
  let isDirectory = false;
  try {
    isDirectory = statSync(resolved).isDirectory();
  } catch {
    // reported below
  }
  if (!isDirectory) {
    throw new CliError(`Working directory not found: ${resolved}`);
  }
  return resolved;
}
