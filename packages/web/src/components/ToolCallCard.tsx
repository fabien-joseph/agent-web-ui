import type { ToolCallContent } from '@agent-web-ui/shared';

export interface ToolCallView {
  title?: string;
  kind?: string;
  status?: string;
  content?: ToolCallContent[];
  locations?: string[];
}

/** Splits file content into lines, ignoring the final newline. */
function toLines(text: string | null): string[] {
  if (text === null || text === '') return [];
  return text.replace(/\r?\n$/, '').split(/\r?\n/);
}

export function DiffView({ oldText, newText }: { oldText: string | null; newText: string }) {
  const lines = [...toLines(oldText).map((l) => `-${l}`), ...toLines(newText).map((l) => `+${l}`)];
  return (
    <pre className="diff">
      {lines.map((line, i) => (
        <span key={i} className={line.startsWith('-') ? 'diff-del' : 'diff-add'}>
          {line + '\n'}
        </span>
      ))}
    </pre>
  );
}

export function ToolContent({ content }: { content: ToolCallContent[] }) {
  return (
    <>
      {content.map((c, i) =>
        c.type === 'text' ? (
          <pre key={i} className="tool-text">
            {c.text}
          </pre>
        ) : (
          <div key={i} className="tool-diff">
            <div className="tool-path">{c.path}</div>
            <DiffView oldText={c.oldText} newText={c.newText} />
          </div>
        ),
      )}
    </>
  );
}

export function ToolCallCard({ toolCall }: { toolCall: ToolCallView }) {
  const { status, kind, locations = [], content = [] } = toolCall;
  return (
    <div className="item tool-call" data-testid="tool-call">
      <div className="tool-header">
        <span className="tool-title">{toolCall.title}</span>
        {kind ? <span className="tool-kind">{kind}</span> : null}
        {status ? <span className={`badge badge-${status}`}>{status}</span> : null}
      </div>
      {locations.length > 0 ? <div className="tool-locations">{locations.join(', ')}</div> : null}
      <ToolContent content={content} />
    </div>
  );
}
