import { useChat } from './chat/useChat.ts';
import { Composer } from './components/Composer.tsx';
import { MessageList } from './components/MessageList.tsx';

export function App() {
  const { state, sendPrompt, cancel, answerPermission } = useChat();
  const { connection, session, turnActive, fatalError } = state;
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
      </header>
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
