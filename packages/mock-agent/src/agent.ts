import {
  agent,
  methods,
  PROTOCOL_VERSION,
  RequestError,
  type AgentApp,
  type AgentContext,
  type PromptRequest,
  type StopReason,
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
}

interface SessionState {
  turn: AbortController | null;
}

/** Thrown inside a turn when the client cancels it. */
class TurnCancelled extends Error {}

export function createMockAgent(options: MockAgentOptions = {}): AgentApp {
  const chunkDelayMs = options.chunkDelayMs ?? 0;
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
      agentCapabilities: { loadSession: false },
      agentInfo: { name: 'mock-agent', version: '0.0.0' },
      authMethods: [],
    }))
    .onRequest(methods.agent.session.new, () => {
      const sessionId = `mock-session-${String(nextSessionId++)}`;
      sessions.set(sessionId, { turn: null });
      return { sessionId };
    })
    .onNotification(methods.agent.session.cancel, ({ params }) => {
      sessions.get(params.sessionId)?.turn?.abort();
    })
    .onRequest(methods.agent.session.prompt, async ({ params, client }) => {
      const session = sessions.get(params.sessionId);
      if (!session) {
        throw RequestError.invalidParams(undefined, `Unknown session: ${params.sessionId}`);
      }
      if (session.turn) {
        throw RequestError.invalidRequest(undefined, 'A prompt is already running');
      }
      const turn = new AbortController();
      session.turn = turn;
      try {
        const stopReason = await runTurn({
          client,
          params,
          signal: turn.signal,
          chunkDelayMs,
          onCrash,
        });
        return { stopReason };
      } catch (error) {
        if (error instanceof TurnCancelled) {
          return { stopReason: 'cancelled' as const };
        }
        throw error;
      } finally {
        session.turn = null;
      }
    });
}

interface TurnContext {
  client: AgentContext;
  params: PromptRequest;
  signal: AbortSignal;
  chunkDelayMs: number;
  onCrash: () => void;
}

async function runTurn(turn: TurnContext): Promise<StopReason> {
  const text = promptText(turn.params);
  switch (pickScenario(text)) {
    case 'markdown':
      await streamText(turn, markdownAnswer(text));
      return 'end_turn';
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
  }
}

async function runPermission(turn: TurnContext): Promise<StopReason> {
  const { client, params } = turn;
  const toolCallId = 'mock-tool-1';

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
    toolCall: { toolCallId },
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
