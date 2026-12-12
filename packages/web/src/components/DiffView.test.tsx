import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DiffView } from './ToolCallCard.tsx';

describe('DiffView', () => {
  it('renders removed and added lines without a trailing empty line', () => {
    const { container } = render(
      <DiffView oldText={'const a = 1;\n'} newText={'const a = 2;\nconst b = 3;\n'} />,
    );
    const lines = [...container.querySelectorAll('span')].map((span) => span.textContent);
    expect(lines).toEqual(['-const a = 1;\n', '+const a = 2;\n', '+const b = 3;\n']);
  });

  it('renders a new file as added lines only', () => {
    const { container } = render(<DiffView oldText={null} newText="hello" />);
    expect(container.querySelectorAll('.diff-del')).toHaveLength(0);
    expect(container.querySelectorAll('.diff-add')).toHaveLength(1);
  });

  it('labels an empty file instead of an empty block (Copilot sends oldText "")', () => {
    for (const oldText of [null, '']) {
      const { container, getByText, unmount } = render(<DiffView oldText={oldText} newText="" />);
      expect(getByText('Empty file')).toBeInTheDocument();
      expect(container.querySelector('pre')).toBeNull();
      unmount();
    }
  });
});
