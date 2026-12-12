import 'highlight.js/styles/github-dark.css';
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
import ReactMarkdown from 'react-markdown';
import type { Options } from 'react-markdown';
import remarkGfm from 'remark-gfm';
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

/** Renders agent-provided Markdown. Raw HTML is never interpreted. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
