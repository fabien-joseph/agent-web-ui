import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ToolCallCard, type ToolCallView } from './ToolCallCard.tsx';

function call(status: string, text: string, extra: Partial<ToolCallView> = {}): ToolCallView {
  return {
    title: 'Run tests',
    kind: 'execute',
    status,
    content: [{ type: 'text', text }],
    ...extra,
  };
}

const header = () => screen.getByRole('button', { expanded: undefined });

describe('ToolCallCard (execute)', () => {
  it('shows the command and expands a running call with output', () => {
    render(
      <ToolCallCard toolCall={call('in_progress', 'line 1\nline 2', { command: 'npm test' })} />,
    );
    expect(screen.getByText('npm test')).toBeTruthy();
    expect(screen.queryByText('Run tests')).toBeNull();
    expect(header().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('command-output').textContent).toBe('line 1\nline 2');
  });

  it('falls back to the title without a command', () => {
    render(<ToolCallCard toolCall={call('in_progress', 'x')} />);
    expect(screen.getByText('Run tests')).toBeTruthy();
  });

  it('stays collapsed while running without output', () => {
    render(<ToolCallCard toolCall={{ title: 'Run', kind: 'execute', status: 'in_progress' }} />);
    expect(screen.queryByTestId('command-output')).toBeNull();
  });

  it('collapses on completion and shows the exit code, marker stripped', () => {
    const { rerender } = render(<ToolCallCard toolCall={call('in_progress', 'ok')} />);
    expect(header().getAttribute('aria-expanded')).toBe('true');
    rerender(<ToolCallCard toolCall={call('completed', 'ok\n<exited with code 0>')} />);
    expect(header().getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByTestId('exit-code').textContent).toBe('exit code 0');
    expect(screen.getByTestId('command-output').textContent).toBe('ok');
  });

  it('strips the shell marker format', () => {
    render(
      <ToolCallCard
        toolCall={call('completed', 'done\n<shellId: 0 completed with exit code 0>')}
      />,
    );
    expect(screen.getByTestId('exit-code').textContent).toBe('exit code 0');
    expect(screen.getByTestId('command-output').textContent).toBe('done');
  });

  it('stays expanded when failed, with a non-zero exit code flagged', () => {
    render(<ToolCallCard toolCall={call('failed', 'FAILED\n<exited with code 1>')} />);
    expect(header().getAttribute('aria-expanded')).toBe('true');
    const badge = screen.getByTestId('exit-code');
    expect(badge.textContent).toBe('exit code 1');
    expect(badge.className).toContain('exit-code-error');
  });

  it('lets a manual toggle win over the automatic state', () => {
    const { rerender } = render(<ToolCallCard toolCall={call('in_progress', 'ok')} />);
    fireEvent.click(header());
    expect(header().getAttribute('aria-expanded')).toBe('false');
    rerender(<ToolCallCard toolCall={call('in_progress', 'ok more')} />);
    expect(header().getAttribute('aria-expanded')).toBe('false');
    rerender(<ToolCallCard toolCall={call('failed', 'ok more\n<exited with code 2>')} />);
    expect(header().getAttribute('aria-expanded')).toBe('false');
  });

  it('strips ANSI escape codes', () => {
    render(
      <ToolCallCard toolCall={call('in_progress', '\u001b[32mgreen\u001b[0m text\u001b[2K')} />,
    );
    expect(screen.getByTestId('command-output').textContent).toBe('green text');
  });
});

describe('ToolCallCard (other kinds)', () => {
  it('starts collapsed', () => {
    render(<ToolCallCard toolCall={{ ...call('in_progress', 'x'), kind: 'read' }} />);
    expect(header().getAttribute('aria-expanded')).toBe('false');
  });
});
