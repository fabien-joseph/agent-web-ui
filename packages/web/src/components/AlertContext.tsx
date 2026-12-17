import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Markdown } from './Markdown.tsx';

/**
 * What the agent said before asking. A long message shows its end, the part
 * that leads to the request, faded at the top, and unfolds in full on demand.
 */
export function AlertContext({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const bodyId = useId();
  useLayoutEffect(() => {
    const measure = () => {
      if (expanded) return;
      const outer = box.current;
      const inner = content.current;
      if (outer && inner) setOverflows(inner.scrollHeight > outer.clientHeight + 1);
    };
    measure();
    // The panel's width changes how many lines the text takes.
    if (typeof ResizeObserver === 'undefined' || !box.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(box.current);
    return () => {
      observer.disconnect();
    };
  }, [text, expanded]);
  const folded = overflows && !expanded;
  return (
    <div className="alert-context" data-testid="alert-context">
      <span className="alert-context-label">The agent said</span>
      <div
        ref={box}
        id={bodyId}
        className="alert-context-text"
        data-expanded={expanded}
        data-folded={folded}
      >
        <div ref={content}>
          <Markdown>{text}</Markdown>
        </div>
      </div>
      {overflows || expanded ? (
        <button
          type="button"
          className="alert-context-more"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => {
            setExpanded(!expanded);
          }}
        >
          {expanded ? 'Show less' : 'Show all'}
        </button>
      ) : null}
    </div>
  );
}
