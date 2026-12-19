#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { createApp } from './app.js';
import { CliError, homeDirectory, parseCli, USAGE, type Cli, type Config } from './config.js';
import { knowledgeAccess } from './knowledge/agent-access.js';
import { initKnowledgeBase, InitError } from './knowledge/init.js';
import { kitStatus, upgradeKnowledgeBase, UpgradeError } from './knowledge/upgrade.js';
import { migrateOldFolders } from './legacy.js';

let cli: Cli;
try {
  cli = parseCli(process.argv.slice(2), process.env);
} catch (error) {
  if (error instanceof CliError) {
    console.error(`omniscient: ${error.message}\n\n${USAGE}`);
    process.exit(2);
  }
  throw error;
}

if (cli.action === 'help') {
  console.log(USAGE);
  process.exit(0);
}
if (cli.action === 'init') {
  try {
    for (const line of initKnowledgeBase(cli.dir, { home: homeDirectory(process.env) })) {
      console.log(line);
    }
  } catch (error) {
    if (error instanceof InitError) {
      console.error(`omniscient init: ${error.message}`);
      process.exit(1);
    }
    throw error;
  }
  process.exit(0);
}
if (cli.action === 'upgrade') {
  try {
    for (const line of upgradeKnowledgeBase(cli.dir)) console.log(line);
  } catch (error) {
    if (error instanceof UpgradeError) {
      console.error(`omniscient upgrade: ${error.message}`);
      process.exit(1);
    }
    throw error;
  }
  process.exit(0);
}
if (cli.action === 'version') {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    version: string;
  };
  console.log(pkg.version);
  process.exit(0);
}

const access = knowledgeAccess(
  cli.config.agent,
  cli.config.knowledgeDir,
  process.env,
  homeDirectory(process.env),
);
// Agent processes inherit this process's environment.
Object.assign(process.env, access.env);
const config: Config = {
  ...cli.config,
  agent: { ...cli.config.agent, args: [...cli.config.agent.args, ...access.args] },
};
for (const line of migrateOldFolders()) console.log(`omniscient: ${line}`);
const app = createApp(config, { debug: config.debug });

try {
  await app.listen();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
    console.error(
      `omniscient: port ${String(config.port)} is already in use (another Omniscient?). Use --port.`,
    );
    process.exit(1);
  }
  throw error;
}

console.log(`Omniscient is running: http://localhost:${String(config.port)}`);
console.log(`agent: ${[config.agent.command, ...config.agent.args].join(' ')}`);
console.log(`working directory: ${config.cwd}${cwdNote(config)}`);
for (const note of [...access.notes, ...kitNotes(config)]) console.log(`knowledge base: ${note}`);
if (config.debug) console.log('debug: ACP messages are logged with the [acp] prefix');
console.log('Press Ctrl+C to stop.');

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (stopping) process.exit(1);
    stopping = true;
    void app.close().finally(() => process.exit(0));
  });
}

/** Says why the agent works in this folder, and how to choose another. */
function cwdNote(config: Config): string {
  switch (config.cwdOrigin) {
    case 'knowledge':
      return ' (the knowledge base; --here for the current folder, --cwd <dir> for another)';
    case 'current':
      return ` (no knowledge base in ${config.knowledgeDir}: current folder; create one with \`omniscient init\`)`;
    default:
      return '';
  }
}

/** How the base's kit compares with this Omniscient's, when it calls for something to do. */
function kitNotes(config: Config): string[] {
  if (config.cwdOrigin !== 'knowledge') return [];
  switch (kitStatus(config.knowledgeDir)) {
    case 'outdated':
    case 'unknown':
      return ['kit updates available, run `omniscient upgrade`'];
    case 'newer':
      return ['upgraded by a newer Omniscient: update this one (git pull, npm ci, npm run build)'];
    case 'current':
      return [];
  }
}
