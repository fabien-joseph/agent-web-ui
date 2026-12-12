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
    vi.unstubAllGlobals();
  });

  it('renders the title and connecting status', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'agent-web-ui' })).toBeInTheDocument();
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
        sessionId: 's',
        agent: { name: 'Copilot', version: '2' },
        cwd: '/work',
        settings: [],
      });
    });
    expect(screen.getByTestId('status')).toHaveTextContent('Ready');
    expect(screen.getByText(/Copilot 2/)).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Message'), 'hi{Enter}');
    expect(ws?.sent.map((s) => JSON.parse(s) as unknown)).toEqual([{ type: 'prompt', text: 'hi' }]);
    expect(screen.getByTestId('user-message')).toHaveTextContent('hi');
    expect(screen.getByTestId('status')).toHaveTextContent('Agent is working…');

    act(() => {
      ws?.receive({ type: 'agent_event', event: { type: 'message_chunk', text: 'Hello **you**' } });
      ws?.receive({ type: 'turn_end', stopReason: 'end_turn' });
    });
    expect(screen.getByTestId('agent-message')).toHaveTextContent('Hello you');
    expect(screen.getByTestId('status')).toHaveTextContent('Ready');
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
});
