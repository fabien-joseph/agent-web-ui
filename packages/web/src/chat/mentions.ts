/** `@file` mentions in a prompt: detection while typing, quoting and parsing. */

export interface MentionQuery {
  /** Index of the `@`. */
  start: number;
  /** Text after the `@` (and its opening quote) up to the caret. */
  query: string;
  /** The mention is written `@"..."`. */
  quoted: boolean;
}

/** The mention being typed at `caret`, if any. The `@` must start the text or follow whitespace. */
export function findMention(text: string, caret: number): MentionQuery | null {
  const head = text.slice(0, caret);
  const quoted = /(^|\s)@"([^"\n]*)$/.exec(head)?.[2];
  if (quoted !== undefined)
    return { start: caret - quoted.length - 2, query: quoted, quoted: true };
  const plain = /(^|\s)@(\S*)$/.exec(head)?.[2];
  if (plain !== undefined) return { start: caret - plain.length - 1, query: plain, quoted: false };
  return null;
}

/**
 * How a path is written in the text: `@path`, or `@"path"` when it contains
 * whitespace or a quote (quotes and backslashes then escaped with `\`).
 */
export function formatMention(path: string): string {
  return /[\s"]/.test(path) ? `@"${path.replace(/["\\]/g, '\\$&')}"` : `@${path}`;
}

/** Replaces the mention being typed (up to the caret) with the chosen path. */
export function insertMention(
  text: string,
  mention: MentionQuery,
  caret: number,
  path: string,
): { text: string; caret: number } {
  const head = `${text.slice(0, mention.start)}${formatMention(path)} `;
  return { text: head + text.slice(caret).replace(/^ /, ''), caret: head.length };
}

export interface MentionToken {
  start: number;
  end: number;
  path: string;
}

/** Every `@path` / `@"path"` token of a text. */
export function parseMentions(text: string): MentionToken[] {
  const tokens: MentionToken[] = [];
  const re = /(^|\s)@(?:"((?:[^"\\\n]|\\.)+)"|(\S+))/g;
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    const start = m.index + (m[1]?.length ?? 0);
    let end = m.index + m[0].length;
    let path: string;
    if (m[2] !== undefined) {
      path = m[2].replace(/\\(.)/g, '$1');
    } else {
      path = m[3] ?? '';
      // "see @a.ts, then": the punctuation ends the sentence, not the path.
      const trimmed = path.replace(/[,;:!?.)\]}'"]+$/, '');
      if (trimmed !== '') {
        end -= path.length - trimmed.length;
        path = trimmed;
      }
    }
    tokens.push({ start, end, path });
  }
  return tokens;
}

/** The distinct mentioned paths that are in `known`, in order, at most `max`. */
export function collectFiles(text: string, known: ReadonlySet<string>, max: number): string[] {
  const seen = new Set<string>();
  for (const { path } of parseMentions(text)) {
    if (known.has(path)) seen.add(path);
  }
  return [...seen].slice(0, max);
}
