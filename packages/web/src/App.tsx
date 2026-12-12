import { useRef } from 'react';
import { useAutoScroll } from './chat/useAutoScroll.ts';
import { useChat } from './chat/useChat.ts';
import { Composer } from './components/Composer.tsx';
import { ArrowDownIcon, PenIcon } from './components/icons.tsx';
import { MessageList } from './components/MessageList.tsx';
import { SettingsBar, SettingsNotices } from './components/SettingsBar.tsx';

export function App() {
  const { state, sendPrompt, cancel, answerPermission, setSetting, newConversation } = useChat();
  const { connection, session, turnActive, fatalError, settings, settingError, settingPending } =
    state;
  const permissionPending = state.items.some(
    (i) => i.kind === 'permission' && i.status === 'pending',
  );
  const status =
    connection === 'connecting'
      ? 'Connecting…'
      : connection === 'closed'
        ? 'Disconnected'
        : !session
          ? 'Starting agent…'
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
  const scrollRef = useRef<HTMLDivElement>(null);
  const { atBottom, onScroll, scrollToBottom } = useAutoScroll(
    scrollRef,
    state.items,
    state.items.at(-1)?.kind === 'user',
  );
  const onNewConversation = () => {
    if (
      (turnActive || permissionPending) &&
      !window.confirm('Start a new conversation? The current turn will be stopped.')
    ) {
      return;
    }
    newConversation();
  };
  const settingsDisabled =
    connection !== 'open' || session === null || turnActive || permissionPending || settingPending;
  return (
    <main className="app">
      <header className="topbar">
        <h1>agent-web-ui</h1>
        {session ? (
          <div className="session-info">
            <span className="agent-name">
              {agent ? `${agent.name} ${agent.version}` : 'Unknown agent'}
            </span>
            <span className="cwd" title={session.cwd}>
              {session.cwd}
            </span>
          </div>
        ) : null}
        <div className="topbar-right">
          <div className="status-wrap" data-state={statusState}>
            <span className="status-dot" aria-hidden="true" />
            <span className="status" data-testid="status">
              {status}
            </span>
          </div>
          <button
            type="button"
            className="icon-btn"
            data-testid="new-conversation"
            aria-label="New conversation"
            title="New conversation"
            disabled={connection !== 'open' || session === null}
            onClick={onNewConversation}
          >
            <PenIcon size={17} />
          </button>
        </div>
      </header>
      <div className="scroll" ref={scrollRef} onScroll={onScroll}>
        <div className="column">
          {state.items.length === 0 && session && connection === 'open' && !fatalError ? (
            <div className="empty-state">
              <div className="empty-title">What should we work on?</div>
              <div className="empty-cwd" title={session.cwd}>
                {session.cwd}
              </div>
            </div>
          ) : (
            <MessageList items={state.items} onAnswer={answerPermission} turnActive={turnActive} />
          )}
          <div className="dock">
            {atBottom ? null : (
              <button
                type="button"
                className="jump-btn"
                aria-label="Scroll to bottom"
                title="Scroll to bottom"
                onClick={scrollToBottom}
              >
                <ArrowDownIcon size={16} />
              </button>
            )}
            {connection === 'closed' ? (
              <div className="banner">Disconnected — reload the page</div>
            ) : null}
            {fatalError ? (
              <div className="banner banner-error" data-testid="fatal-error" role="alert">
                {fatalError}
              </div>
            ) : null}
            <SettingsNotices settings={settings} error={settingError} />
            <Composer
              onSend={sendPrompt}
              onStop={cancel}
              busy={turnActive}
              disabled={connection !== 'open' || session === null || fatalError !== null}
              usage={state.usage}
              toolbar={
                <SettingsBar
                  settings={settings}
                  disabled={settingsDisabled}
                  onChange={setSetting}
                />
              }
            />
          </div>
        </div>
      </div>
    </main>
  );
}
