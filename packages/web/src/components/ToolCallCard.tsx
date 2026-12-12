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
  if (lines.length === 0) {
    return <div className="diff-empty">Empty file</div>;
  }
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

/** `locations` already shown by the card: diff paths among them are not repeated. */
export function ToolContent({
  content,
  locations = [],
}: {
  content: ToolCallContent[];
  locations?: readonly string[];
}) {
  return (
    <>
      {content.map((c, i) =>
        c.type === 'text' ? (
          <pre key={i} className="tool-text">
            {c.text}
          </pre>
        ) : (
          <div key={i} className="tool-diff">
            {locations.includes(c.path) ? null : <div className="tool-path">{c.path}</div>}
            <DiffView oldText={c.oldText} newText={c.newText} />
          </div>
        ),
      )}
    </>
  );
}

export function ToolCallCard({
  toolCall,
  interrupted,
}: {
  toolCall: ToolCallView;
  interrupted?: string | undefined;
}) {
  const { kind, locations = [], content = [] } = toolCall;
  const status = interrupted
    ? interrupted === 'cancelled'
      ? 'cancelled'
      : 'interrupted'
    : toolCall.status;
  return (
    <div className="item tool-call" data-testid="tool-call">
      <div className="tool-header">
        <span className="tool-title">{toolCall.title}</span>
        {kind ? <span className="tool-kind">{kind}</span> : null}
        {status ? <span className={`badge badge-${status}`}>{status}</span> : null}
      </div>
      {locations.length > 0 ? <div className="tool-locations">{locations.join(', ')}</div> : null}
      <ToolContent content={content} locations={locations} />
    </div>
  );
}
