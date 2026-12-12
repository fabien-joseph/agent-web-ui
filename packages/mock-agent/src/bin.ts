#!/usr/bin/env node
// Placeholder: the ACP agent side will be implemented with @agentclientprotocol/sdk.
// stdout is reserved for JSON-RPC; log to stderr only.
import { describeScenarios } from './scenarios.js';

process.stderr.write(`mock-agent: available scenarios: ${describeScenarios()}\n`);
process.stdin.resume();
