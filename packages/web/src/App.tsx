import type { ImageAttachment } from '@agent-web-ui/shared';
import { useRef } from 'react';
import { requestNotificationPermission, useAttention } from './chat/useAttention.ts';
import { useAutoScroll } from './chat/useAutoScroll.ts';
import { useChat } from './chat/useChat.ts';
import { Composer } from './components/Composer.tsx';
import { ArrowDownIcon, PenIcon } from './components/icons.tsx';
import { MessageList } from './components/MessageList.tsx';
import { PlanPanel } from './components/PlanPanel.tsx';
import { SettingsBar, SettingsNotices } from './components/SettingsBar.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { Tooltip } from './components/Tooltip.tsx';

export function App() {
  const {
    state,
    sendPrompt,
    cancel,
    answerPermission,
    setSetting,
    newConversation,
    openConversation,
    closeConversation,
  } = useChat();
  const { connection, session, turnActive, fatalError, settings, settingError, settingPending } =
    state;
  const closedReason = state.closedReason;
  const permissionPending = state.items.some(
    (i) => i.kind === 'permission' && i.status === 'pending',
  );
  const status =
    connection === 'connecting'
      ? 'Connecting…'
      : connection === 'closed'
        ? 'Disconnected'
        : !session
          ? closedReason !== null
            ? 'No conversation open'
            : 'Starting agent…'
          : turnActive
            ? 'Agent is working…'
            : 'Ready';
  const statusState =
    connection === 'closed'
      ? 'error'
      : connection === 'open' && session
        ? turnActive
          ? 'busy'
          : 'ready'
        : 'wait';
  const agent = session?.agent;
  useAttention(state);
  const onSend = (text: string, images: ImageAttachment[]) => {
    requestNotificationPermission();
    sendPrompt(text, images);
  };
  const scrollRef = useRef<HTMLDivElement>(null);
  const { atBottom, onScroll, scrollToBottom } = useAutoScroll(
    scrollRef,
    state.items,
    state.items.at(-1)?.kind === 'user',
  );
  const settingsDisabled =
    connection !== 'open' || session === null || turnActive || permissionPending || settingPending;
  return (
    <div className="shell">
      <Sidebar
        conversations={state.conversations}
        currentId={state.currentConversationId}
        disabled={connection !== 'open'}
        onNew={newConversation}
        onOpen={openConversation}
        onClose={closeConversation}
      />
      <main className="app">
        {/* No visible top bar: the state shows through the composer; kept for screen readers and tests. */}
        <div className="sr-only" role="status" aria-live="polite" data-state={statusState}>
          <span data-testid="status">{status}</span>
        </div>
        <div className="scroll" ref={scrollRef} onScroll={onScroll}>
          <div className="column">
            {closedReason !== null && connection === 'open' ? (
              <div className="empty-state closed-notice" data-testid="conversation-closed">
                <div className="empty-title">{closedReason}</div>
                <div className="closed-actions">
                  <button
                    type="button"
                    className="btn btn-allow-soft"
                    disabled={state.conversations.length === 0}
                    onClick={() => {
                      const latest = state.conversations[0];
                      if (latest) openConversation(latest.id);
                    }}
                  >
                    Open the latest conversation
                  </button>
                  <button type="button" className="btn btn-allow" onClick={newConversation}>
                    New conversation
                  </button>
                </div>
              </div>
            ) : state.items.length === 0 && session && connection === 'open' && !fatalError ? (
              <div className="empty-state">
                <div className="empty-title">What should we work on?</div>
                <div className="empty-agent">
                  {agent ? `${agent.name} ${agent.version}` : 'Unknown agent'}
                </div>
                <Tooltip content={session.cwd}>
                  <div className="empty-cwd">{session.cwd}</div>
                </Tooltip>
              </div>
            ) : (
              <MessageList
                items={state.items}
                onAnswer={answerPermission}
                turnActive={turnActive}
              />
            )}
            <div className="dock">
              {atBottom ? null : (
                <Tooltip content="Scroll to bottom">
                  <button
                    type="button"
                    className="jump-btn"
                    aria-label="Scroll to bottom"
                    onClick={scrollToBottom}
                  >
                    <ArrowDownIcon size={16} />
                  </button>
                </Tooltip>
              )}
              {connection === 'closed' ? (
                <div className="banner">Disconnected — reload the page</div>
              ) : null}
              {fatalError ? (
                <div className="banner banner-error" data-testid="fatal-error" role="alert">
                  {fatalError}
                </div>
              ) : null}
              {state.plan ? <PlanPanel entries={state.plan} /> : null}
              <SettingsNotices settings={settings} error={settingError} />
              <Composer
                onSend={onSend}
                onStop={cancel}
                busy={turnActive}
                disabled={connection !== 'open' || session === null || fatalError !== null}
                usage={state.usage}
                commands={state.commands}
                imagesSupported={session?.imagesSupported ?? false}
                toolbar={
                  <>
                    <Tooltip content="New conversation">
                      <button
                        type="button"
                        className="icon-btn new-conversation-btn"
                        data-testid="new-conversation"
                        aria-label="New conversation"
                        disabled={connection !== 'open' || session === null}
                        onClick={newConversation}
                      >
                        <PenIcon size={14} />
                      </button>
                    </Tooltip>
                    <SettingsBar
                      settings={settings}
                      disabled={settingsDisabled}
                      onChange={setSetting}
                    />
                  </>
                }
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
