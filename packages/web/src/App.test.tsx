import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.tsx';

class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

const live = () => FakeWebSocket.instances.filter((s) => s.readyState !== 3).at(-1);

describe('App', () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeWebSocket);
  });
  afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('announces the connecting status without a visible top bar', () => {
    render(<App />);
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Connecting…');
    expect(screen.getByTestId('status')).toHaveTextContent('Connecting…');
  });

  it('runs a prompt round trip', async () => {
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    const ws = live();
    expect(ws?.url).toMatch(/^ws:\/\/.+\/ws$/);
    act(() => {
      ws?.open();
      ws?.receive({
        type: 'session_ready',
        protocolVersion: 1,
        conversationId: 'c1',
        sessionId: 's',
        agent: { name: 'Copilot', version: '2' },
        cwd: '/work',
        settings: [],
        capabilities: { images: false },
      });
    });
    expect(screen.getByTestId('status')).toHaveTextContent('Ready');
    expect(screen.getByText(/Copilot 2/)).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Message'), 'hi{Enter}');
    expect(ws?.sent.map((s) => JSON.parse(s) as unknown)).toEqual([{ type: 'prompt', text: 'hi' }]);
    act(() => {
      ws?.receive({ type: 'user_prompt', text: 'hi' });
    });
    expect(screen.getByTestId('user-message')).toHaveTextContent('hi');
    expect(screen.getByTestId('status')).toHaveTextContent('Agent is working…');

    act(() => {
      ws?.receive({ type: 'agent_event', event: { type: 'message_chunk', text: 'Hello **you**' } });
      ws?.receive({ type: 'turn_end', stopReason: 'end_turn' });
    });
    expect(screen.getByTestId('agent-message')).toHaveTextContent('Hello you');
    expect(screen.getByTestId('status')).toHaveTextContent('Ready');
  });

  it('shows the usage indicator once the agent reports it, and the empty state before', async () => {
    render(<App />);
    const ws = live();
    act(() => {
      ws?.open();
      ws?.receive({
        type: 'session_ready',
        protocolVersion: 1,
        conversationId: 'c1',
        sessionId: 's',
        agent: null,
        cwd: '/work',
        settings: [],
        capabilities: { images: false },
      });
    });
    expect(screen.getByText('What should we work on?')).toBeInTheDocument();
    expect(screen.queryByTestId('usage')).toBeNull();
    act(() => {
      ws?.receive({
        type: 'agent_event',
        event: {
          type: 'usage_update',
          usage: {
            usedTokens: 76_800,
            contextSize: 128_000,
            cost: { amount: 0.02, currency: 'USD' },
          },
        },
      });
    });
    expect(screen.getByTestId('usage')).toHaveTextContent('60% · 77k/128k · $0.02');
    await userEvent.hover(screen.getByTestId('usage'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('76,800');
  });

  it('does not render raw HTML from the agent', () => {
    render(<App />);
    const ws = live();
    act(() => {
      ws?.open();
      ws?.receive({
        type: 'agent_event',
        event: { type: 'message_chunk', text: '<img src=x onerror=alert(1)>' },
      });
    });
    expect(screen.getByTestId('agent-message').querySelector('img')).toBeNull();
  });

  it('shows disconnected state and disables the composer', () => {
    render(<App />);
    const ws = live();
    act(() => {
      ws?.open();
      ws?.close();
    });
    expect(screen.getByTestId('status')).toHaveTextContent('Disconnected');
    expect(screen.getByText('Disconnected — reload the page')).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toBeDisabled();
  });

  it('shows fatal errors', () => {
    render(<App />);
    const ws = live();
    act(() => {
      ws?.open();
      ws?.receive({ type: 'fatal_error', message: 'agent died' });
    });
    expect(screen.getByTestId('fatal-error')).toHaveTextContent('agent died');
    expect(screen.getByLabelText('Message')).toBeDisabled();
  });

  const ready = (conversationId: string) => ({
    type: 'session_ready',
    protocolVersion: 1,
    conversationId,
    sessionId: 's',
    agent: null,
    cwd: '/work',
    settings: [],
    capabilities: { images: false },
  });

  it('connects without a conversation parameter on a fresh tab and stores the id', () => {
    render(<App />);
    const ws = live();
    expect(ws?.url).not.toContain('conversation=');
    act(() => {
      ws?.open();
      ws?.receive(ready('abc'));
    });
    expect(sessionStorage.getItem('agent-web-ui.conversation')).toBe('abc');
  });

  it('resumes the stored conversation', () => {
    sessionStorage.setItem('agent-web-ui.conversation', 'a b/1');
    render(<App />);
    expect(live()?.url).toMatch(/\/ws\?conversation=a%20b%2F1$/);
  });

  it('still works when sessionStorage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    render(<App />);
    const ws = live();
    act(() => {
      ws?.open();
      ws?.receive(ready('abc'));
    });
    expect(screen.getByTestId('status')).toHaveTextContent('Ready');
  });

  it('starts a new conversation, confirming first when a turn is running', async () => {
    render(<App />);
    const ws = live();
    const button = screen.getByTestId('new-conversation');
    expect(button).toBeDisabled();
    act(() => {
      ws?.open();
      ws?.receive(ready('c1'));
      ws?.receive({ type: 'user_prompt', text: 'hi' });
    });
    expect(button).toBeEnabled();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    await userEvent.click(button);
    expect(confirm).toHaveBeenCalledWith(
      'Start a new conversation? The current turn will be stopped.',
    );
    expect(ws?.sent).toEqual([]);
    await userEvent.click(button);
    expect(ws?.sent.map((s) => JSON.parse(s) as unknown)).toEqual([{ type: 'new_conversation' }]);

    act(() => {
      ws?.receive(ready('c2'));
    });
    expect(screen.queryByTestId('user-message')).toBeNull();
    expect(sessionStorage.getItem('agent-web-ui.conversation')).toBe('c2');
    await userEvent.click(button);
    expect(confirm).toHaveBeenCalledTimes(2);
  });
});
