import { statSync } from 'node:fs';
import { homedir } from 'node:os';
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
  /** Where `cwd` comes from, so the start-up message can say why. */
  cwdOrigin: CwdOrigin;
  /** The knowledge base folder looked for, whether it exists or not. */
  knowledgeDir: string;
  webRoot: string;
  /** Origins allowed to open the WebSocket, besides the server's own. */
  extraOrigins: string[];
  /** Log a summary of every ACP message. */
  debug: boolean;
}

/**
 * option: --cwd; env: AGENT_CWD; here: --here; knowledge: the knowledge base (the default);
 * current: the current directory, because the knowledge base does not exist.
 */
export type CwdOrigin = 'option' | 'env' | 'here' | 'knowledge' | 'current';

/** Folder name of the knowledge base, in the home directory (ADR 0043). */
export const KNOWLEDGE_DIR_NAME = 'omniscient-knowledge';

export type Cli =
  | { action: 'help' }
  | { action: 'version' }
  | { action: 'run'; config: Config }
  /** `omniscient init [dir]`: create a knowledge base from the kit. */
  | { action: 'init'; dir: string }
  /** `omniscient upgrade [dir]`: bring a knowledge base's kit files up to date. */
  | { action: 'upgrade'; dir: string };

/** A user mistake on the command line: show the message and the usage. */
export class CliError extends Error {}

export const DEFAULT_PORT = 7420;
export const DEFAULT_AGENT_COMMAND = 'copilot --acp --stdio';

export const USAGE = `Usage: omniscient [options] [-- <agent command>...]
       omniscient init [dir]
       omniscient upgrade [dir]

Local web chat UI for ACP agents. Serves http://localhost:<port> and starts
the agent (default: ${DEFAULT_AGENT_COMMAND}) when the page opens.

Options:
  -C, --cwd <dir>    Working directory of the agent (default: ~/omniscient-knowledge if it
                     exists, otherwise the current directory)
      --here         Use the current directory instead of the knowledge base
  -p, --port <port>  HTTP port, always bound to 127.0.0.1 (default: ${String(DEFAULT_PORT)})
      --debug        Log a summary of every ACP message
  -h, --help         Show this help
  -v, --version      Show the version

init creates a knowledge base from the kit in [dir] (default: ~/omniscient-knowledge), with
a first git commit; it never touches a folder that already has files. upgrade brings the base's
kit files (rules, skills, templates) up to date and commits; it never touches the sheets.

Environment: AGENT_CWD, OMNISCIENT_KNOWLEDGE (knowledge base folder), PORT, AGENT_COMMAND,
OMNISCIENT_DEBUG=1 (options win).

Examples:
  omniscient init
  omniscient
  omniscient --here
  omniscient --cwd ~/dev/my-project --port 8080
  omniscient -- copilot --acp --stdio --model gpt-5`;

const defaultWebRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');

/**
 * Parses CLI arguments and environment variables. The agent command comes
 * from the arguments after `--`, otherwise AGENT_COMMAND (split on
 * whitespace), otherwise the Copilot CLI default.
 */
export function parseCli(argv: readonly string[], env: NodeJS.ProcessEnv): Cli {
  if (argv[0] === 'init' || argv[0] === 'upgrade') {
    return parseKnowledgeCommand(argv[0], argv.slice(1), env);
  }
  const separator = argv.indexOf('--');
  const ownArgs = separator >= 0 ? argv.slice(0, separator) : argv;
  const agentArgs = separator >= 0 ? argv.slice(separator + 1) : [];

  let values: {
    cwd?: string;
    here?: boolean;
    port?: string;
    debug?: boolean;
    help?: boolean;
    version?: boolean;
  };
  try {
    ({ values } = parseArgs({
      args: [...ownArgs],
      options: {
        cwd: { type: 'string', short: 'C' },
        here: { type: 'boolean' },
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
  if (values.here && values.cwd !== undefined) {
    throw new CliError('Use either --here or --cwd, not both');
  }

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
      ...workingDirectory(values, env),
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

/**
 * The agent's working directory: --cwd, --here, AGENT_CWD, then the knowledge base when it exists,
 * whatever folder Omniscient is started from, so its AGENTS.md is loaded in every conversation.
 */
function workingDirectory(
  values: { cwd?: string; here?: boolean },
  env: NodeJS.ProcessEnv,
): Pick<Config, 'cwd' | 'cwdOrigin' | 'knowledgeDir'> {
  const knowledgeDir = knowledgeDirectory(env);
  if (values.cwd !== undefined) {
    return { cwd: parseCwd(values.cwd), cwdOrigin: 'option', knowledgeDir };
  }
  if (values.here) return { cwd: parseCwd(process.cwd()), cwdOrigin: 'here', knowledgeDir };
  if (env.AGENT_CWD) return { cwd: parseCwd(env.AGENT_CWD), cwdOrigin: 'env', knowledgeDir };
  if (isDirectory(knowledgeDir)) return { cwd: knowledgeDir, cwdOrigin: 'knowledge', knowledgeDir };
  return { cwd: parseCwd(process.cwd()), cwdOrigin: 'current', knowledgeDir };
}

/** The knowledge base folder: OMNISCIENT_KNOWLEDGE (`~` expanded), else ~/omniscient-knowledge. */
export function knowledgeDirectory(env: NodeJS.ProcessEnv): string {
  const home = homeDirectory(env);
  const knowledge = env.OMNISCIENT_KNOWLEDGE?.trim();
  return knowledge
    ? path.resolve(knowledge.replace(/^~(?=$|\/)/, home))
    : path.join(home, KNOWLEDGE_DIR_NAME);
}

/** `init [dir]` and `upgrade [dir]`: the folder defaults to the knowledge base's. */
function parseKnowledgeCommand(
  action: 'init' | 'upgrade',
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
): Cli {
  let positionals: string[];
  let help: boolean | undefined;
  try {
    ({
      positionals,
      values: { help },
    } = parseArgs({
      args: [...argv],
      options: { help: { type: 'boolean', short: 'h' } },
      strict: true,
      allowPositionals: true,
    }));
  } catch (error) {
    throw new CliError(error instanceof Error ? error.message : String(error));
  }
  if (help) return { action: 'help' };
  if (positionals.length > 1) throw new CliError(`${action} takes at most one folder`);
  const [dir] = positionals;
  const home = homeDirectory(env);
  return {
    action,
    dir:
      dir === undefined ? knowledgeDirectory(env) : path.resolve(dir.replace(/^~(?=$|\/)/, home)),
  };
}

/** HOME, or the account's home directory when HOME is unset or empty. */
export function homeDirectory(env: NodeJS.ProcessEnv): string {
  return env.HOME !== undefined && env.HOME !== '' ? env.HOME : homedir();
}

function isDirectory(dir: string): boolean {
  try {
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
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
  if (!isDirectory(resolved)) {
    throw new CliError(`Working directory not found: ${resolved}`);
  }
  return resolved;
}
