import { useEffect, useState } from 'react';
import {
  emitTrucoAck,
  getTrucoSocket,
  newTrucoActionId,
  trucoAckMessage,
  type TrucoAck,
  type TrucoChatHistoryAck,
  type TrucoChatMessage,
  type TrucoChatSendAck,
} from '../../../services/trucoSocket';
import {
  CHAT_EMOJIS,
  CHAT_MAX_LENGTH,
  QUICK_MESSAGES,
  isChatEmoji,
  isQuickMessageKey,
  type TrucoQuickKey,
} from './trucoLogic';

export function TrucoChat({
  roomId,
  selfId,
}: {
  roomId: string;
  selfId: string | null;
}) {
  const [messages, setMessages] = useState<TrucoChatMessage[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    let socket;
    try {
      socket = getTrucoSocket();
    } catch {
      return;
    }

    void emitTrucoAck<TrucoChatHistoryAck>('chat:history', {
      clientActionId: newTrucoActionId('chist'),
      roomId,
    }).then((response) => {
      if (response.ok) {
        setMessages(response.messages);
      }
    });

    const onMessage = (message: TrucoChatMessage) => {
      if (message.roomId !== roomId) return;
      setMessages((current) => (current.some((item) => item.id === message.id) ? current : [...current, message]));
    };
    socket.on('chat:message', onMessage);
    return () => {
      socket.off('chat:message', onMessage);
    };
  }, [roomId]);

  function send(payload: { kind: 'text' | 'emoji' | 'quick'; body?: string; quickKey?: TrucoQuickKey }) {
    if (payload.kind === 'text') {
      const body = (payload.body ?? '').trim();
      if (!body || [...body].length > CHAT_MAX_LENGTH) return;
      payload = { ...payload, body };
    } else if (payload.kind === 'emoji' && !isChatEmoji(payload.body ?? '')) {
      return;
    } else if (payload.kind === 'quick' && !isQuickMessageKey(payload.quickKey ?? '')) {
      return;
    }
    void emitTrucoAck<TrucoChatSendAck>('chat:send', {
      clientActionId: newTrucoActionId('chat'),
      roomId,
      ...payload,
    }).then((response) => {
      if (!response.ok) {
        setError(trucoAckMessage(response.code, response.message));
        return;
      }
      setError(null);
      setText('');
    });
  }

  function mute(userId: string) {
    void emitTrucoAck<TrucoAck<object>>('chat:mute', {
      clientActionId: newTrucoActionId('mute'),
      userId,
      muted: true,
    });
    setMessages((current) => current.filter((item) => item.senderId !== userId));
  }

  function report(message: TrucoChatMessage) {
    void emitTrucoAck<TrucoAck<object>>('chat:report', {
      clientActionId: newTrucoActionId('report'),
      roomId,
      messageId: message.id,
      userId: message.senderId,
      reason: 'Mensagem inadequada na sala',
    }).then((response) => {
      setError(response.ok ? null : trucoAckMessage(response.code, response.message));
    });
  }

  return (
    <section className="rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-black">Chat da mesa</h2>
        <button
          type="button"
          className="text-xs font-semibold text-tuao-text-secondary hover:text-white md:hidden"
          onClick={() => setMobileOpen((open) => !open)}
        >
          {mobileOpen ? 'Ocultar chat' : 'Mostrar chat'}
        </button>
      </div>
      <div className={mobileOpen ? 'block' : 'hidden md:block'}>
        {error ? <p className="mt-2 text-sm text-red-400">{error}</p> : null}
        <ul className="mt-3 flex max-h-56 flex-col gap-2 overflow-y-auto text-sm">
          {messages.map((message) => (
            <li key={message.id} className="rounded-xl border border-tuao-dark-700 bg-tuao-dark-950 px-3 py-2">
              <p>
                <strong>{message.displayName}</strong>
                {': '}
                <span>{message.body}</span>
              </p>
              {selfId && message.senderId !== selfId ? (
                <p className="mt-2 flex flex-wrap gap-2 text-xs">
                  <button type="button" className="text-tuao-text-secondary hover:text-white" onClick={() => mute(message.senderId)}>
                    Silenciar
                  </button>
                  <button type="button" className="text-tuao-text-secondary hover:text-white" onClick={() => report(message)}>
                    Denunciar
                  </button>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          {CHAT_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="rounded-lg border border-tuao-dark-700 px-2 py-1 text-lg hover:border-tuao-primary"
              onClick={() => send({ kind: 'emoji', body: emoji })}
            >
              {emoji}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {(Object.keys(QUICK_MESSAGES) as TrucoQuickKey[]).map((key) => (
            <button
              key={key}
              type="button"
              className="rounded-lg border border-tuao-dark-700 px-2 py-1 text-xs font-semibold text-tuao-text-secondary hover:text-white"
              onClick={() => send({ kind: 'quick', quickKey: key })}
            >
              {QUICK_MESSAGES[key]}
            </button>
          ))}
        </div>
        <form
          className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            send({ kind: 'text', body: text });
          }}
        >
          <label className="min-w-0 flex-1 text-xs text-tuao-text-secondary">
            Mensagem
            <input
              value={text}
              maxLength={CHAT_MAX_LENGTH}
              onChange={(event) => setText(event.target.value)}
              placeholder="Digite sua mensagem"
              className="mt-1 w-full rounded-lg border border-tuao-dark-700 bg-tuao-dark-950 px-3 py-2 text-sm text-white outline-none focus:border-tuao-primary"
            />
          </label>
          <button
            type="submit"
            className="rounded-lg bg-tuao-primary px-4 py-2 text-sm font-black text-tuao-dark-950"
          >
            Enviar
          </button>
        </form>
      </div>
    </section>
  );
}
