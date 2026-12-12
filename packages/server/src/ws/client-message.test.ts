import { describe, expect, it } from 'vitest';
import { parseClientMessage } from './client-message.js';

describe('parseClientMessage', () => {
  it('accepts valid messages', () => {
    expect(parseClientMessage('{"type":"prompt","text":"hi"}')).toEqual({
      type: 'prompt',
      text: 'hi',
    });
    expect(parseClientMessage('{"type":"cancel"}')).toEqual({ type: 'cancel' });
    expect(parseClientMessage('{"type":"new_conversation"}')).toEqual({
      type: 'new_conversation',
    });
    expect(
      parseClientMessage('{"type":"permission_response","requestId":"p1","optionId":null}'),
    ).toEqual({ type: 'permission_response', requestId: 'p1', optionId: null });
    expect(parseClientMessage('{"type":"set_setting","settingId":"model","value":"m"}')).toEqual({
      type: 'set_setting',
      settingId: 'model',
      value: 'm',
    });
  });

  it('strips unknown fields', () => {
    expect(parseClientMessage('{"type":"cancel","extra":1}')).toEqual({ type: 'cancel' });
  });

  it('rejects invalid JSON, unknown types and wrong shapes', () => {
    expect(parseClientMessage('not json')).toBeNull();
    expect(parseClientMessage('{"type":"shutdown"}')).toBeNull();
    expect(parseClientMessage('{"type":"prompt"}')).toBeNull();
    expect(parseClientMessage('{"type":"prompt","text":""}')).toBeNull();
    expect(parseClientMessage('{"type":"permission_response","requestId":"p1"}')).toBeNull();
    expect(parseClientMessage('[]')).toBeNull();
    expect(parseClientMessage('{"type":"set_setting","settingId":"model"}')).toBeNull();
  });
});
