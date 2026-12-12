import { createLowlight } from 'lowlight';
import type { LanguageFn } from 'lowlight';

/*
 * Minimal replacement for `rehype-highlight`: that package statically imports
 * lowlight's full `common` language set, which defeats tree-shaking and adds
 * ~250 kB to the bundle. Only explicitly registered languages are bundled here.
 */

interface HastNode {
  type: string;
  value?: string;
  tagName?: string;
  properties?: { className?: unknown };
  children?: HastNode[];
}

function textOf(node: HastNode): string {
  if (node.type === 'text') return node.value ?? '';
  return (node.children ?? []).map(textOf).join('');
}

function languageOf(node: HastNode): string | undefined {
  const list = node.properties?.className;
  if (!Array.isArray(list)) return undefined;
  for (const value of list as unknown[]) {
    const name = String(value);
    if (name.startsWith('language-')) return name.slice('language-'.length);
    if (name.startsWith('lang-')) return name.slice('lang-'.length);
  }
  return undefined;
}

function walk(node: HastNode, parent: HastNode | null, visit: (n: HastNode, p: HastNode) => void) {
  if (parent && node.type === 'element') visit(node, parent);
  for (const child of node.children ?? []) walk(child, node, visit);
}

export function rehypeHighlightLite(options: { languages: Record<string, LanguageFn> }) {
  const lowlight = createLowlight(options.languages);
  return (tree: HastNode): undefined => {
    walk(tree, null, (node, parent) => {
      if (node.tagName !== 'code' || parent.tagName !== 'pre') return;
      const lang = languageOf(node);
      if (lang === undefined || !lowlight.registered(lang)) return;
      const className = Array.isArray(node.properties?.className)
        ? (node.properties.className as unknown[])
        : [];
      if (!className.includes('hljs')) className.unshift('hljs');
      node.properties = { ...node.properties, className };
      const result = lowlight.highlight(lang, textOf(node));
      if (result.children.length > 0) node.children = result.children;
    });
  };
}
