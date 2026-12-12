#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { createApp } from './app.js';
import { CliError, parseCli, USAGE, type Cli } from './config.js';

let cli: Cli;
try {
  cli = parseCli(process.argv.slice(2), process.env);
} catch (error) {
  if (error instanceof CliError) {
    console.error(`agent-web-ui: ${error.message}\n\n${USAGE}`);
    process.exit(2);
  }
  throw error;
}

if (cli.action === 'help') {
  console.log(USAGE);
  process.exit(0);
}
if (cli.action === 'version') {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    version: string;
  };
  console.log(pkg.version);
  process.exit(0);
}

const { config } = cli;
const app = createApp(config, { debug: config.debug });

try {
  await app.listen();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
    console.error(
      `agent-web-ui: port ${String(config.port)} is already in use (another agent-web-ui?). Use --port.`,
    );
    process.exit(1);
  }
  throw error;
}

console.log(`agent-web-ui is running: http://localhost:${String(config.port)}`);
console.log(`agent: ${[config.agent.command, ...config.agent.args].join(' ')}`);
console.log(`working directory: ${config.cwd}`);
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
