import path from 'node:path';
import {
  agent,
  methods,
  PROTOCOL_VERSION,
  RequestError,
  type AgentApp,
  type AgentContext,
  type PromptRequest,
  type SessionConfigOption,
  type StopReason,
  type ToolCallUpdate,
} from '@agentclientprotocol/sdk';
import {
  chunkText,
  markdownAnswer,
  PERMISSION_FILE,
  PERMISSION_NEW_TEXT,
  PERMISSION_OLD_TEXT,
  pickScenario,
} from './scenarios.js';

export interface MockAgentOptions {
  /** Delay between streamed chunks, in milliseconds. */
  chunkDelayMs?: number;
  /** Called by the `crash` scenario. Defaults to exiting the process. */
  onCrash?: () => void;
  /** Advertise image support in prompts (default true). */
  images?: boolean;
  /** `session/list` always returns a next cursor (a misbehaving agent). */
  endlessList?: boolean;
}

/** Mirrors the config options of GitHub Copilot CLI, including the unsafe ones. */
const MODES = [
  { value: 'mock-mode#agent', name: 'Agent', description: 'Default conversational mode' },
  { value: 'mock-mode#plan', name: 'Plan', description: 'Plans multi-step work' },
  {
    value: 'mock-mode#autopilot',
    name: 'Autopilot',
    description: 'Autonomous mode that enables allow-all (never offered by agent-web-ui)',
  },
];
const MODELS = [
  {
    value: 'mock-fast',
    name: 'Mock Fast',
    description: 'A quick model',
    _meta: { copilotUsage: '0.33x' },
  },
  {
    value: 'mock-smart',
    name: 'Mock Smart',
    description: 'A careful model',
    _meta: { copilotUsage: '3x' },
  },
];
/** A few of Copilot CLI's commands, including those the UI must not offer. */
const COMMANDS = [
  { name: 'usage', description: 'Display session usage metrics' },
  {
    name: 'review',
    description: 'Run code review agent',
    input: { hint: 'additional instructions' },
  },
  {
    name: 'compact',
    description: 'Summarize conversation history',
    input: { hint: 'focus instructions' },
  },
  { name: 'model', description: 'Select the AI model', input: { hint: 'model' } },
  { name: 'allow-all', description: 'Enable all permissions', input: { hint: '[on|off|show]' } },
  { name: 'autopilot', description: 'Toggle autopilot mode', input: { hint: '[on|off]' } },
  {
    name: 'permissions',
    description: 'Switch between permission modes',
    input: { hint: '[default|allow-all|show]' },
  },
];

const PERMISSIONS = [
  { value: 'off', name: 'Manual', description: 'Require approval' },
  { value: 'on', name: 'Allow All', description: 'Approve everything automatically' },
];

interface Settings {
  mode: string;
  model: string;
  allow_all: string;
}

/** Context window reported in `usage_update` (tokens). */
const MOCK_CONTEXT_SIZE = 128_000;

interface SessionState {
  turn: AbortController | null;
  cwd: string;
  /** First prompt, for `session/list`. */
  title: string | null;
  updatedAt: string;
  /** Programs allowed with "Always allow" (like Copilot: per session). */
  alwaysAllowed: Set<string>;
  /** Messages, replayed by `session/load`. */
  history: { role: 'user' | 'agent'; text: string }[];
  /** Grows with each prompt, for `usage_update`. */
  usedTokens: number;
  settings: Settings;
}

function configOptions(settings: Settings): SessionConfigOption[] {
  return [
    {
      type: 'select',
      id: 'mode',
      name: 'Mode',
      category: 'mode',
      currentValue: settings.mode,
      options: MODES,
    },
    {
      type: 'select',
      id: 'model',
      name: 'Model',
      category: 'model',
      currentValue: settings.model,
      options: MODELS,
    },
    {
      type: 'select',
      id: 'allow_all',
      name: 'Permissions',
      category: 'permissions',
      currentValue: settings.allow_all,
      options: PERMISSIONS,
    },
  ];
}

function nameOf(choices: readonly { value: string; name: string }[], value: string): string {
  return choices.find((choice) => choice.value === value)?.name ?? value;
}

/** Thrown inside a turn when the client cancels it. */
class TurnCancelled extends Error {}

export function createMockAgent(options: MockAgentOptions = {}): AgentApp {
  const chunkDelayMs = options.chunkDelayMs ?? 0;
  let nextListPage = 1;
  const onCrash =
    options.onCrash ??
    (() => {
      process.exit(1);
    });
  const sessions = new Map<string, SessionState>();
  let nextSessionId = 1;

  return agent({ name: 'mock-agent' })
    .onRequest(methods.agent.initialize, () => ({
      protocolVersion: PROTOCOL_VERSION,
      agentCapabilities: {
        loadSession: true,
        promptCapabilities: { image: options.images ?? true },
        sessionCapabilities: { list: {}, close: {} },
      },
      agentInfo: { name: 'mock-agent', version: '0.0.0' },
      authMethods: [],
    }))
    .onRequest(methods.agent.session.list, ({ params }) => ({
      sessions: [...sessions.entries()]
        .filter(([, s]) => s.title !== null && (params.cwd == null || s.cwd === params.cwd))
        .map(([sessionId, s]) => ({
          sessionId,
          cwd: s.cwd,
          title: s.title,
          updatedAt: s.updatedAt,
        })),
      ...(options.endlessList ? { nextCursor: `page-${String(nextListPage++)}` } : {}),
    }))
    .onRequest(methods.agent.session.close, ({ params }) => {
      // Like Copilot: the session stays listed and can be loaded again.
      sessions.get(params.sessionId)?.turn?.abort();
      return {};
    })
    .onRequest(methods.agent.session.load, async ({ params, client }) => {
      const session = sessions.get(params.sessionId);
      if (!session) {
        throw RequestError.invalidParams(undefined, `Unknown session: ${params.sessionId}`);
      }
      // Like Copilot: the history is replayed before the answer.
      for (const message of session.history) {
        await client.notify(methods.client.session.update, {
          sessionId: params.sessionId,
          update: {
            sessionUpdate: message.role === 'user' ? 'user_message_chunk' : 'agent_message_chunk',
            content: { type: 'text', text: message.text },
          },
        });
      }
      return { configOptions: configOptions(session.settings) };
    })
    .onRequest(methods.agent.session.new, ({ params, client }) => {
      // Like an agent that refuses a folder (e.g. not trusted).
      if (path.basename(params.cwd).startsWith('refused-')) {
        throw RequestError.invalidParams(undefined, `Folder refused: ${params.cwd}`);
      }
      const sessionId = `mock-session-${String(nextSessionId++)}`;
      const settings: Settings = { mode: 'mock-mode#agent', model: 'mock-fast', allow_all: 'off' };
      sessions.set(sessionId, {
        turn: null,
        settings,
        usedTokens: 0,
        cwd: params.cwd,
        title: null,
        updatedAt: new Date().toISOString(),
        history: [],
        alwaysAllowed: new Set(),
      });
      // Like Copilot: the command list follows the session creation.
      setTimeout(() => {
        void client
          .notify(methods.client.session.update, {
            sessionId,
            update: { sessionUpdate: 'available_commands_update', availableCommands: COMMANDS },
          })
          .catch(() => undefined);
      }, 0);
      return { sessionId, configOptions: configOptions(settings) };
    })
    .onRequest(methods.agent.session.setConfigOption, ({ params }) => {
      const session = sessions.get(params.sessionId);
      if (!session) {
        throw RequestError.invalidParams(undefined, `Unknown session: ${params.sessionId}`);
      }
      const allChoices: Record<string, typeof MODES | undefined> = {
        mode: MODES,
        model: MODELS,
        allow_all: PERMISSIONS,
      };
      const choices = allChoices[params.configId];
      const value = 'type' in params ? undefined : params.value;
      if (!choices || !choices.some((choice) => choice.value === value) || value === undefined) {
        throw RequestError.invalidParams(undefined, `Invalid value for ${params.configId}`);
      }
      session.settings[params.configId as keyof Settings] = value;
      if (params.configId === 'mode' && value === 'mock-mode#autopilot') {
        session.settings.allow_all = 'on';
      }
      return { configOptions: configOptions(session.settings) };
    })
    .onNotification(methods.agent.session.cancel, ({ params }) => {
      sessions.get(params.sessionId)?.turn?.abort();
    })
    .onRequest(methods.agent.session.prompt, async ({ params, client }) => {
      const session = sessions.get(params.sessionId);
      if (!session) {
        throw RequestError.invalidParams(undefined, `Unknown session: ${params.sessionId}`);
      }
      // Like Copilot: a prompt during a turn cancels it, and takes over.
      session.turn?.abort();
      const turn = new AbortController();
      session.turn = turn;
      try {
        session.usedTokens += 1200 + promptText(params).length;
        await client.notify(methods.client.session.update, {
          sessionId: params.sessionId,
          update: {
            sessionUpdate: 'usage_update',
            used: session.usedTokens,
            size: MOCK_CONTEXT_SIZE,
            cost: { amount: session.usedTokens / 1_000_000, currency: 'USD' },
          },
        });
        const asked = promptText(params);
        session.title ??= asked.slice(0, 80);
        session.updatedAt = new Date().toISOString();
        session.history.push({ role: 'user', text: asked });
        const stopReason = await runTurn({
          client,
          params,
          settings: session.settings,
          signal: turn.signal,
          chunkDelayMs,
          onCrash,
          onText: (text) => {
            session.history.push({ role: 'agent', text });
          },
          alwaysAllowed: session.alwaysAllowed,
        });
        return { stopReason };
      } catch (error) {
        if (error instanceof TurnCancelled) {
          return { stopReason: 'cancelled' as const };
        }
        throw error;
      } finally {
        if (session.turn === turn) session.turn = null;
      }
    });
}

interface TurnContext {
  client: AgentContext;
  params: PromptRequest;
  settings: Settings;
  signal: AbortSignal;
  chunkDelayMs: number;
  onCrash: () => void;
  /** A whole agent message, for the history. */
  onText: (text: string) => void;
  alwaysAllowed: Set<string>;
}

async function runTurn(turn: TurnContext): Promise<StopReason> {
  const text = promptText(turn.params);
  switch (pickScenario(text)) {
    case 'markdown': {
      const command = /^\/([\w-]+)/.exec(text.trim());
      if (command) {
        await streamText(turn, `Ran command /${command[1] ?? ''}.`);
        return 'end_turn';
      }
      const images = turn.params.prompt.flatMap((block) => (block.type === 'image' ? [block] : []));
      const seen =
        images.length === 0
          ? ''
          : `I received ${String(images.length)} image(s): ${images
              .map((i) => `${i.mimeType}, ${String(Math.floor((i.data.length * 3) / 4))} bytes`)
              .join('; ')}.\n\n`;
      const links = turn.params.prompt.flatMap((block) =>
        block.type === 'resource_link' ? [block] : [],
      );
      const linked =
        links.length === 0
          ? ''
          : `I received ${String(links.length)} file link(s): ${links
              .map((l) => `${l.name} (${l.uri})`)
              .join('; ')}.\n\n`;
      await streamText(turn, seen + linked + markdownAnswer(text));
      return 'end_turn';
    }
    case 'permission':
      return runPermission(turn);
    case 'error':
      throw RequestError.internalError(undefined, 'Mock agent error (scenario "error")');
    case 'crash':
      turn.onCrash();
      throw new Error('Mock agent crashed');
    case 'slow':
      await streamText(
        turn,
        Array.from({ length: 1000 }, (_, i) => `Slow chunk ${String(i + 1)}. `).join(''),
        Math.max(turn.chunkDelayMs, 50),
      );
      return 'end_turn';
    case 'settings':
      await streamText(
        turn,
        `Mode: ${nameOf(MODES, turn.settings.mode)}. Model: ${nameOf(MODELS, turn.settings.model)}.`,
      );
      return 'end_turn';
    case 'plan':
      turn.settings.mode = 'mock-mode#plan';
      await turn.client.notify(methods.client.session.update, {
        sessionId: turn.params.sessionId,
        update: {
          sessionUpdate: 'config_option_update',
          configOptions: configOptions(turn.settings),
        },
      });
      await streamText(turn, 'Switched to Plan mode.');
      return 'end_turn';
    case 'todo':
      return runTodo(turn);
    case 'run':
      return runCommand(turn, /\bfail\b/i.test(promptText(turn.params)));
  }
}

const RUN_LINES = 6;

/**
 * Like Copilot: a command's output arrives as `tool_call_update`s whose text
 * is the whole output so far, then a final one with the exit status.
 */
async function runCommand(turn: TurnContext, fail: boolean): Promise<StopReason> {
  const toolCallId = `mock-run-${String(nextMessageId++)}`;
  const update = (fields: Omit<ToolCallUpdate, 'toolCallId'>) =>
    turn.client.notify(methods.client.session.update, {
      sessionId: turn.params.sessionId,
      update: { sessionUpdate: 'tool_call_update', toolCallId, ...fields },
    });
  const text = (output: string) => [
    { type: 'content' as const, content: { type: 'text' as const, text: output } },
  ];
  await turn.client.notify(methods.client.session.update, {
    sessionId: turn.params.sessionId,
    update: {
      sessionUpdate: 'tool_call',
      toolCallId,
      title: 'Run npm test',
      kind: 'execute',
      status: 'pending',
      rawInput: { command: 'npm test' },
    },
  });
  // Like Copilot: asks unless "Always allow" was chosen for `npm` before.
  if (!turn.alwaysAllowed.has('npm')) {
    const response = await turn.client.request(methods.client.session.requestPermission, {
      sessionId: turn.params.sessionId,
      toolCall: {
        toolCallId,
        title: 'npm test',
        kind: 'execute',
        rawInput: { command: 'npm test', commands: ['npm'] },
      },
      options: [
        { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
        { optionId: 'allow_always', name: 'Always allow', kind: 'allow_always' },
        { optionId: 'reject_once', name: 'Deny', kind: 'reject_once' },
      ],
    });
    throwIfCancelled(turn.signal);
    if (response.outcome.outcome === 'cancelled') return 'cancelled';
    if (response.outcome.optionId === 'reject_once') {
      await update({ status: 'failed' });
      await streamText(turn, 'Understood, I did not run the tests.');
      return 'end_turn';
    }
    if (response.outcome.optionId === 'allow_always') turn.alwaysAllowed.add('npm');
  }
  await update({ status: 'in_progress' });
  let output = '';
  for (let i = 1; i <= RUN_LINES; i++) {
    // Slow enough (2.4 s) for the live output to show in the browser.
    await sleep(Math.max(turn.chunkDelayMs * 10, 400), turn.signal);
    output += `test ${String(i)} of ${String(RUN_LINES)} ${fail && i === RUN_LINES ? 'FAILED' : 'passed'}\n`;
    await update({ content: text(output) });
  }
  const code = fail ? 1 : 0;
  await update({
    status: fail ? 'failed' : 'completed',
    content: text(`${output}<exited with code ${String(code)}>`),
  });
  await streamText(turn, fail ? 'The tests failed.' : 'All tests passed.');
  return 'end_turn';
}

const TODO_STEPS = ['Read the project files', 'Write the change', 'Run the tests'];

/** Like Copilot: each `plan` update carries the whole list. */
async function runTodo(turn: TurnContext): Promise<StopReason> {
  for (let done = 0; done <= TODO_STEPS.length; done++) {
    throwIfCancelled(turn.signal);
    await turn.client.notify(methods.client.session.update, {
      sessionId: turn.params.sessionId,
      update: {
        sessionUpdate: 'plan',
        entries: TODO_STEPS.map((content, i) => ({
          content,
          priority: 'medium' as const,
          status:
            i < done
              ? ('completed' as const)
              : i === done
                ? ('in_progress' as const)
                : ('pending' as const),
        })),
      },
    });
    const step = TODO_STEPS[done];
    await streamText(turn, step === undefined ? 'All steps are done.' : `${step}… `);
  }
  return 'end_turn';
}

async function runPermission(turn: TurnContext): Promise<StopReason> {
  const { client, params } = turn;
  const toolCallId = `mock-tool-${String(nextMessageId++)}`;

  await streamText(turn, 'I need to edit a file.\n\n');
  await client.notify(methods.client.session.update, {
    sessionId: params.sessionId,
    update: {
      sessionUpdate: 'tool_call',
      toolCallId,
      title: `Edit ${PERMISSION_FILE}`,
      kind: 'edit',
      status: 'pending',
      locations: [{ path: PERMISSION_FILE }],
      content: [
        {
          type: 'diff',
          path: PERMISSION_FILE,
          oldText: PERMISSION_OLD_TEXT,
          newText: PERMISSION_NEW_TEXT,
        },
      ],
    },
  });

  const response = await client.request(methods.client.session.requestPermission, {
    sessionId: params.sessionId,
    toolCall: { toolCallId, title: `Edit ${PERMISSION_FILE}`, kind: 'edit' },
    options: [
      { optionId: 'allow-once', name: 'Allow', kind: 'allow_once' },
      { optionId: 'allow-always', name: 'Always allow', kind: 'allow_always' },
      { optionId: 'reject-once', name: 'Reject', kind: 'reject_once' },
    ],
  });
  throwIfCancelled(turn.signal);

  const { outcome } = response;
  if (outcome.outcome === 'cancelled') {
    return 'cancelled';
  }

  const allowed = outcome.optionId.startsWith('allow');
  await client.notify(methods.client.session.update, {
    sessionId: params.sessionId,
    update: {
      sessionUpdate: 'tool_call_update',
      toolCallId,
      status: allowed ? 'completed' : 'failed',
    },
  });
  await streamText(
    turn,
    allowed ? `Done: ${PERMISSION_FILE} updated.` : 'Understood, I did not change the file.',
  );
  return 'end_turn';
}

let nextMessageId = 1;

/** Streams one message: all its chunks share a messageId, like Copilot CLI. */
async function streamText(turn: TurnContext, text: string, delayMs = turn.chunkDelayMs) {
  const messageId = `mock-message-${String(nextMessageId++)}`;
  turn.onText(text);
  for (const chunk of chunkText(text)) {
    throwIfCancelled(turn.signal);
    await turn.client.notify(methods.client.session.update, {
      sessionId: turn.params.sessionId,
      update: {
        sessionUpdate: 'agent_message_chunk',
        messageId,
        content: { type: 'text', text: chunk },
      },
    });
    await sleep(delayMs, turn.signal);
  }
}

function promptText(params: PromptRequest): string {
  return params.prompt.map((block) => (block.type === 'text' ? block.text : '')).join('\n');
}

function throwIfCancelled(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new TurnCancelled();
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
  });
}
