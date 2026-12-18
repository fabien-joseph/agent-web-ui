import type { QuestionAnswer } from '@agent-web-ui/shared';
import {
  alertItems,
  pendingAlerts,
  permissionContext,
  type AlertItem,
} from '../chat/permissions.ts';
import type { ChatItem } from '../chat/state.ts';
import { allTools } from '../chat/subagents.ts';
import type { CSSProperties } from 'react';
import { useResizableWidth, type WidthLimits } from '../chat/useResizableWidth.ts';
import { AlertContext } from './AlertContext.tsx';
import { ResizeHandle } from './ResizeHandle.tsx';
import { ArrowDownIcon, PanelRightIcon, ShieldIcon } from './icons.tsx';
import { PermissionCard } from './PermissionCard.tsx';
import { QuestionCard } from './QuestionCard.tsx';
import { Tooltip } from './Tooltip.tsx';

const PANEL_WIDTH: WidthLimits = {
  storageKey: 'agent-web-ui.alerts-width',
  initial: 360,
  min: 280,
  max: 720,
};

export interface PanelToggleProps {
  open: boolean;
  /** Requests waiting for an answer: shown as a colored count. */
  pending: number;
  onToggle: () => void;
}

/** The button that shows or hides the panel, with the number of waiting requests. */
export function PanelToggle({ open, pending, onToggle }: PanelToggleProps) {
  const label = open
    ? 'Hide requests'
    : pending > 0
      ? `Show requests (${String(pending)} waiting)`
      : 'Show requests';
  return (
    <Tooltip content={label}>
      <button
        type="button"
        className="icon-btn alerts-toggle"
        aria-label={label}
        aria-expanded={open}
        aria-controls="alerts-panel"
        data-testid={open ? 'hide-alerts' : 'show-alerts'}
        onClick={onToggle}
      >
        <PanelRightIcon size={16} />
        {pending > 0 && !open ? (
          <span className="alerts-badge" data-testid="alerts-badge" aria-hidden="true">
            {pending > 9 ? '9+' : pending}
          </span>
        ) : null}
      </button>
    </Tooltip>
  );
}

interface AlertsPanelProps {
  items: ChatItem[];
  open: boolean;
  onToggle: () => void;
  onAnswer: (requestId: string, optionId: string) => void;
  onAnswerQuestion: (requestId: string, answer: QuestionAnswer) => void;
  /** Scrolls the chat to the request. */
  onShow: (requestId: string) => void;
}

/**
 * The conversation's permission requests and questions on the right: the
 * waiting ones with what the agent said before asking and everything the
 * card in the chat shows, then the answered ones. Answering here is the same
 * as in the chat.
 */
export function AlertsPanel({
  items,
  open,
  onToggle,
  onAnswer,
  onAnswerQuestion,
  onShow,
}: AlertsPanelProps) {
  const [width, setWidth] = useResizableWidth(PANEL_WIDTH);
  const pending = pendingAlerts(items);
  const earlier = alertItems(items)
    .filter((i) => i.status !== 'pending')
    .reverse();
  const tools = allTools(items);
  const card = (item: AlertItem) =>
    item.kind === 'question' ? (
      <QuestionCard
        requestId={item.requestId}
        request={item.request}
        status={item.status}
        answer={item.answer}
        onAnswer={onAnswerQuestion}
      />
    ) : (
      <PermissionCard
        requestId={item.requestId}
        request={item.request}
        knownToolCall={tools.findLast((t) => t.toolCall.id === item.request.toolCall.id)?.toolCall}
        status={item.status}
        chosenOptionId={item.chosenOptionId}
        onAnswer={onAnswer}
      />
    );
  return (
    <>
      <div
        className="alerts-backdrop"
        data-open={open}
        onClick={() => {
          if (open) onToggle();
        }}
      />
      <aside
        id="alerts-panel"
        className="alerts-panel"
        aria-label="Requests"
        data-open={open}
        data-testid="alerts-panel"
        inert={!open}
        style={{ '--alerts-width': `${String(width)}px` } as CSSProperties}
      >
        {open ? (
          <ResizeHandle
            label="Resize the requests panel"
            size={width}
            limits={PANEL_WIDTH}
            edge="left"
            onChange={setWidth}
          />
        ) : null}
        <div className="alerts-inner">
          <div className="alerts-top">
            <ShieldIcon size={16} />
            <span className="alerts-heading">Requests</span>
            {pending.length > 0 ? (
              <span className="alerts-count" data-testid="alerts-count">
                {pending.length} waiting
              </span>
            ) : null}
            <PanelToggle open pending={pending.length} onToggle={onToggle} />
          </div>
          {/* Only while open: a closed panel holds no second copy of the cards. */}
          {open ? (
            <div className="alerts-scroll">
              {pending.length === 0 && earlier.length === 0 ? (
                <p className="alerts-empty">
                  When the agent asks to run a command, to change a file or a question, it shows
                  here with its details, and you can answer it without scrolling the chat.
                </p>
              ) : null}
              {pending.length > 0 ? (
                <section aria-label="Waiting for you" className="alerts-section">
                  {pending.map((item) => {
                    const context = permissionContext(items, item.requestId);
                    return (
                      <div key={item.id} className="alert-entry" data-testid="alert-entry">
                        {context !== null ? <AlertContext text={context} /> : null}
                        {card(item)}
                        <button
                          type="button"
                          className="alert-show"
                          onClick={() => {
                            onShow(item.requestId);
                          }}
                        >
                          <ArrowDownIcon size={13} />
                          Show in chat
                        </button>
                      </div>
                    );
                  })}
                </section>
              ) : null}
              {earlier.length > 0 ? (
                <section aria-label="Answered" className="alerts-section">
                  <h3 className="alerts-subheading">Answered</h3>
                  {earlier.map((item) => (
                    <div key={item.id} className="alert-entry alert-entry-done">
                      {card(item)}
                    </div>
                  ))}
                </section>
              ) : null}
            </div>
          ) : null}
        </div>
      </aside>
    </>
  );
}
