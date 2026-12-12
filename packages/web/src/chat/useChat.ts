import { CONVERSATION_PARAM, WS_PATH } from '@agent-web-ui/shared';
import type { ClientMessage, ImageAttachment, ServerMessage } from '@agent-web-ui/shared';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { addRecentFolder } from './recentFolders.ts';
import { chatReducer, initialChatState } from './state.ts';
import type { ChatState } from './state.ts';

export interface UseChat {
  state: ChatState;
  sendPrompt: (text: string, images?: ImageAttachment[], files?: string[]) => void;
  searchFiles: (query: string) => void;
  cancel: () => void;
  answerPermission: (requestId: string, optionId: string) => void;
  setSetting: (settingId: string, value: string) => void;
  newConversation: (cwd?: string) => void;
  listDirectories: (path: string, hidden: boolean) => void;
  openConversation: (conversationId: string) => void;
  closeConversation: (conversationId: string) => void;
  renameConversation: (conversationId: string, title: string) => void;
  listPastSessions: () => void;
  resumeSession: (sessionId: string) => void;
}

export const CONVERSATION_STORAGE_KEY = 'agent-web-ui.conversation';

function readStoredConversation(): string | null {
  try {
    return sessionStorage.getItem(CONVERSATION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeConversation(id: string): void {
  try {
    sessionStorage.setItem(CONVERSATION_STORAGE_KEY, id);
  } catch {
    // storage unavailable: the conversation just won't survive a reload
  }
}

function parseServerMessage(data: unknown): ServerMessage | null {
  if (typeof data !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(data);
    if (typeof parsed === 'object' && parsed !== null && 'type' in parsed) {
      return parsed as ServerMessage;
    }
  } catch {
    // ignore non-JSON frames
  }
  return null;
}

export function useChat(): UseChat {
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    const stored = readStoredConversation();
    const query = stored ? `?${CONVERSATION_PARAM}=${encodeURIComponent(stored)}` : '';
    const socket = new WebSocket(`${scheme}://${location.host}${WS_PATH}${query}`);
    socketRef.current = socket;
    let disposed = false;
    dispatch({ type: 'connection', status: 'connecting' });
    socket.onopen = () => {
      if (!disposed) dispatch({ type: 'connection', status: 'open' });
    };
    socket.onclose = () => {
      if (!disposed) dispatch({ type: 'connection', status: 'closed' });
    };
    socket.onmessage = (event: MessageEvent) => {
      if (disposed) return;
      const message = parseServerMessage(event.data);
      if (!message) return;
      if (message.type === 'session_ready' && typeof message.conversationId === 'string') {
        storeConversation(message.conversationId);
        if (message.cwd) addRecentFolder(message.cwd);
      }
      dispatch({ type: 'server', message });
    };
    return () => {
      disposed = true;
      if (socketRef.current === socket) socketRef.current = null;
      socket.close();
    };
  }, []);

  const send = useCallback((message: ClientMessage): boolean => {
    const socket = socketRef.current;
    if (socket?.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  }, []);

  const sendPrompt = useCallback(
    (text: string, images: ImageAttachment[] = [], files: string[] = []) => {
      // The server echoes the prompt as `user_prompt`; the item is added then.
      send({
        type: 'prompt',
        text,
        ...(images.length > 0 ? { images } : {}),
        ...(files.length > 0 ? { files } : {}),
      });
    },
    [send],
  );
  const searchFiles = useCallback(
    (query: string) => {
      send({ type: 'search_files', query });
    },
    [send],
  );
  const newConversation = useCallback(
    (cwd?: string) => {
      send(cwd ? { type: 'new_conversation', cwd } : { type: 'new_conversation' });
    },
    [send],
  );
  const listDirectories = useCallback(
    (path: string, hidden: boolean) => {
      send(
        hidden ? { type: 'list_directories', path, hidden } : { type: 'list_directories', path },
      );
    },
    [send],
  );
  const openConversation = useCallback(
    (conversationId: string) => {
      send({ type: 'open_conversation', conversationId });
    },
    [send],
  );
  const closeConversation = useCallback(
    (conversationId: string) => {
      send({ type: 'close_conversation', conversationId });
    },
    [send],
  );
  const renameConversation = useCallback(
    (conversationId: string, title: string) => {
      send({ type: 'rename_conversation', conversationId, title });
    },
    [send],
  );
  const listPastSessions = useCallback(() => {
    send({ type: 'list_past_sessions' });
  }, [send]);
  const resumeSession = useCallback(
    (sessionId: string) => {
      send({ type: 'resume_session', sessionId });
    },
    [send],
  );
  const cancel = useCallback(() => {
    send({ type: 'cancel' });
  }, [send]);
  const answerPermission = useCallback(
    (requestId: string, optionId: string) => {
      if (send({ type: 'permission_response', requestId, optionId })) {
        dispatch({ type: 'permission_answered', requestId, optionId });
      }
    },
    [send],
  );

  const setSetting = useCallback(
    (settingId: string, value: string) => {
      if (send({ type: 'set_setting', settingId, value })) dispatch({ type: 'setting_requested' });
    },
    [send],
  );

  return {
    state,
    sendPrompt,
    searchFiles,
    cancel,
    answerPermission,
    setSetting,
    newConversation,
    listDirectories,
    openConversation,
    closeConversation,
    renameConversation,
    listPastSessions,
    resumeSession,
  };
}
