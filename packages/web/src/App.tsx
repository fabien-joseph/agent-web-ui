import { useChat } from './chat/useChat.ts';
import { Composer } from './components/Composer.tsx';
import { SettingsBar } from './components/SettingsBar.tsx';
import { MessageList } from './components/MessageList.tsx';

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
  const agent = session?.agent;
  const onNewConversation = () => {
    if (
      (turnActive || permissionPending) &&
      !window.confirm('Start a new conversation? The current turn will be stopped.')
    ) {
      return;
    }
    newConversation();
  };
  return (
    <main className="app">
      <header className="header">
        <h1>agent-web-ui</h1>
        {session ? (
          <div className="session-info">
            {agent ? `${agent.name} ${agent.version}` : 'Unknown agent'} · {session.cwd}
          </div>
        ) : null}
        <div className="status" data-testid="status">
          {status}
        </div>
        <button
          type="button"
          className="new-conversation"
          data-testid="new-conversation"
          disabled={connection !== 'open' || session === null}
          onClick={onNewConversation}
        >
          New conversation
        </button>
      </header>
      <SettingsBar
        settings={settings}
        error={settingError}
        disabled={
          connection !== 'open' ||
          session === null ||
          turnActive ||
          permissionPending ||
          settingPending
        }
        onChange={setSetting}
      />
      {connection === 'closed' ? (
        <div className="banner">Disconnected — reload the page</div>
      ) : null}
      {fatalError ? (
        <div className="banner banner-error" data-testid="fatal-error" role="alert">
          {fatalError}
        </div>
      ) : null}
      <MessageList items={state.items} onAnswer={answerPermission} />
      <Composer
        onSend={sendPrompt}
        onStop={cancel}
        busy={turnActive}
        disabled={connection !== 'open' || session === null || fatalError !== null}
      />
    </main>
  );
}
