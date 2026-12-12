import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Markdown } from './Markdown.tsx';

describe('Markdown', () => {
  it('highlights fenced code blocks', () => {
    const { container } = render(<Markdown>{'```ts\nconst a: number = 1;\n```'}</Markdown>);
    expect(container.querySelector('.hljs-keyword')).not.toBeNull();
  });

  it.each(['ts', 'sh', 'yml', 'html'])('highlights the %s alias', (lang) => {
    const code = {
      ts: 'const a = 1;',
      sh: 'if true; then echo hi; fi',
      yml: 'a: true',
      html: '<a href="x">y</a>',
    }[lang];
    const { container } = render(<Markdown>{`\`\`\`${lang}\n${code ?? ''}\n\`\`\``}</Markdown>);
    expect(container.querySelector('code [class^="hljs-"]')).not.toBeNull();
  });

  describe('code blocks', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('shows the language and copies the code', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      const { container } = render(<Markdown>{'```ts\nconst a = 1;\n```'}</Markdown>);
      expect(container.querySelector('.code-lang')).toHaveTextContent('ts');
      expect(container.querySelector('pre code.language-ts')).not.toBeNull();
      await userEvent.click(screen.getByRole('button', { name: 'Copy code' }));
      expect(writeText).toHaveBeenCalledWith('const a = 1;');
      expect(await screen.findByText('Copied')).toBeInTheDocument();
    });

    it('goes back to Copy after a moment', async () => {
      vi.stubGlobal('navigator', {
        clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
      });
      render(<Markdown>{'```\nplain\n```'}</Markdown>);
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        await userEvent.click(screen.getByRole('button', { name: 'Copy code' }));
        expect(screen.getByText('Copied')).toBeInTheDocument();
        await act(async () => {
          await vi.advanceTimersByTimeAsync(1600);
        });
        expect(screen.getByText('Copy')).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('opens web links in a new tab, without opener', () => {
    render(<Markdown>{'See [the docs](https://example.com/docs).'}</Markdown>);
    const link = screen.getByRole('link', { name: 'the docs' });
    expect(link).toHaveAttribute('href', 'https://example.com/docs');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('does not make links out of relative paths, files or scripts', () => {
    render(
      <Markdown>
        {'[a](src/app.ts) [b](file:///etc/hosts) [c](javascript:alert(1)) [d](#top)'}
      </Markdown>,
    );
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.getByText('a')).toHaveAttribute('title', 'src/app.ts');
  });

  it('does not load images from replies', () => {
    render(<Markdown>{'![chart](https://example.com/leak?d=secret)'}</Markdown>);
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('[image: chart]')).toHaveAttribute(
      'title',
      'https://example.com/leak?d=secret',
    );
  });
});
