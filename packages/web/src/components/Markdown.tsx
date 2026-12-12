import typescript from 'highlight.js/lib/languages/typescript';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import shell from 'highlight.js/lib/languages/shell';
import diff from 'highlight.js/lib/languages/diff';
import java from 'highlight.js/lib/languages/java';
import kotlin from 'highlight.js/lib/languages/kotlin';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import sql from 'highlight.js/lib/languages/sql';
import python from 'highlight.js/lib/languages/python';
import css from 'highlight.js/lib/languages/css';
import markdown from 'highlight.js/lib/languages/markdown';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import ini from 'highlight.js/lib/languages/ini';
import plaintext from 'highlight.js/lib/languages/plaintext';
import go from 'highlight.js/lib/languages/go';
import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import type { Options } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CopyButton } from './CopyButton.tsx';
import { rehypeHighlightLite } from './rehypeHighlightLite.ts';

const remarkPlugins = [remarkGfm];
const languages = {
  typescript,
  javascript,
  json,
  bash,
  shell,
  diff,
  java,
  kotlin,
  xml,
  yaml,
  sql,
  python,
  css,
  markdown,
  dockerfile,
  ini,
  plaintext,
  go,
};
const rehypePlugins: NonNullable<Options['rehypePlugins']> = [[rehypeHighlightLite, { languages }]];

interface HastLike {
  type: string;
  value?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastLike[];
}

function textOf(node: HastLike): string {
  if (node.type === 'text') return node.value ?? '';
  return (node.children ?? []).map(textOf).join('');
}

function languageOf(node: HastLike): string | undefined {
  const list = node.properties?.className;
  if (!Array.isArray(list)) return undefined;
  for (const value of list as unknown[]) {
    const name = String(value);
    if (name.startsWith('language-')) return name.slice('language-'.length);
  }
  return undefined;
}

/** Fenced code block: header with the language and a Copy button. */
function CodeBlock({ node, children }: { node?: HastLike | undefined; children?: ReactNode }) {
  const code = node?.children?.find((c) => c.tagName === 'code');
  const language = code ? languageOf(code) : undefined;
  // The trailing newline of a fence is not part of what users want to paste.
  const text = code ? textOf(code).replace(/\n$/, '') : '';
  return (
    <div className="code-block">
      <div className="code-header">
        <span className="code-lang">{language ?? 'text'}</span>
        <CopyButton text={text} label="Copy code" />
      </div>
      <pre>{children}</pre>
    </div>
  );
}

const EXTERNAL = /^(https?:|mailto:)/i;

/**
 * Web links open in a new tab, without access to this page. Other targets
 * (relative paths, file:, anchors) would leave the app or go nowhere: they are
 * shown as plain text, with the target as a tooltip.
 */
function Link({ href, children }: { href?: string | undefined; children?: ReactNode }) {
  if (href && EXTERNAL.test(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  }
  return (
    <span className="markdown-link-inert" title={href}>
      {children}
    </span>
  );
}

/**
 * Images in agent replies are not loaded: a remote image could carry data to
 * another site in its URL (the server's Content-Security-Policy blocks it
 * anyway). Shown as text with the address as a tooltip.
 */
function InertImage({ src, alt }: { src?: string | undefined; alt?: string | undefined }) {
  return (
    <span className="markdown-link-inert" title={src}>
      [image{alt ? `: ${alt}` : ''}]
    </span>
  );
}

const components: Options['components'] = {
  pre: CodeBlock,
  img: ({ src, alt }) => <InertImage src={typeof src === 'string' ? src : undefined} alt={alt} />,
  a: ({ href, children }) => <Link href={href}>{children}</Link>,
};

/** Renders agent-provided Markdown. Raw HTML is never interpreted. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={remarkPlugins}
        rehypePlugins={rehypePlugins}
        components={components}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
