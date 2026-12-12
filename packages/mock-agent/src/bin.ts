#!/usr/bin/env node
// Fake ACP agent over stdio. stdout carries JSON-RPC only: log to stderr.
import { Readable, Writable } from 'node:stream';
import { ndJsonStream } from '@agentclientprotocol/sdk';
import { createMockAgent } from './agent.js';

const chunkDelayMs = Number(process.env.MOCK_AGENT_DELAY_MS ?? 20);

const stream = ndJsonStream(
  Writable.toWeb(process.stdout) as WritableStream<Uint8Array>,
  Readable.toWeb(process.stdin) as ReadableStream<Uint8Array>,
);

const images = process.env.MOCK_AGENT_IMAGES !== '0';

const endlessList = process.env.MOCK_AGENT_ENDLESS_LIST === '1';

const connection = createMockAgent({ chunkDelayMs, images, endlessList }).connect(stream);
process.stderr.write('mock-agent: ready\n');

// Like Copilot CLI in stdio mode: exit when stdin closes.
void connection.closed.finally(() => process.exit(0));
