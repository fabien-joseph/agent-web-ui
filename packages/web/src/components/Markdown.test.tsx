import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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
});
