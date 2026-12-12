import { WS_PATH } from '@agent-web-ui/shared';
import type { ClientMessage, ServerMessage } from '@agent-web-ui/shared';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { chatReducer, initialChatState } from './state.ts';
import type { ChatState } from './state.ts';

export interface UseChat {
  state: ChatState;
  sendPrompt: (text: string) => void;
  cancel: () => void;
  answerPermission: (requestId: string, optionId: string) => void;
  setSetting: (settingId: string, value: string) => void;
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
    const socket = new WebSocket(`${scheme}://${location.host}${WS_PATH}`);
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
      if (message) dispatch({ type: 'server', message });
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
    (text: string) => {
      if (send({ type: 'prompt', text })) dispatch({ type: 'user_prompt', text });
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

  return { state, sendPrompt, cancel, answerPermission, setSetting };
}
