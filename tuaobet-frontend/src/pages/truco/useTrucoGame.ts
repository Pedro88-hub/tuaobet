import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  deriveTableCues,
  soundsForCues,
  readTrucoSession,
  writeTrucoSession,
  clearTrucoSession,
  type TrucoTableCue,
} from '../../components/games/truco/trucoLogic';
import { playTrucoSound, unlockTrucoSounds } from '../../components/games/truco/trucoAssets';
import {
  emitTrucoAck,
  getTrucoSocket,
  newTrucoActionId,
  trucoAckMessage,
  type TrucoMatchAck,
  type TrucoMatchEndedEvent,
  type TrucoMatchTimerEvent,
  type TrucoPlayerMatchView,
  type TrucoPresenceEvent,
  type TrucoRoomAck,
  type TrucoRoomView,
  type TrucoSeatIndex,
} from '../../services/trucoSocket';

export function useTrucoGame(opts: { code?: string; matchId?: string }) {
  const { code, matchId } = opts;
  const navigate = useNavigate();
  const { authReady, isAuthenticated, openLoginModal, refreshUser, user } = useAuth();
  const [room, setRoom] = useState<TrucoRoomView | null>(null);
  const [view, setView] = useState<TrucoPlayerMatchView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('Conectando…');
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [timer, setTimer] = useState({ deadlineAt: null as number | null, skewMs: 0 });
  const [cues, setCues] = useState<TrucoTableCue[]>([]);
  const [closingMatch, setClosingMatch] = useState(false);
  const [session, setSession] = useState(() => readTrucoSession());
  const roomRef = useRef<TrucoRoomView | null>(null);
  const previousView = useRef<TrucoPlayerMatchView | null>(null);
  const closingRef = useRef(false);

  const persistRoom = useCallback((next: TrucoRoomView) => {
    const normalized: TrucoRoomView = {
      ...next,
      seats: next.seats ?? [],
      pendingRequests: next.pendingRequests ?? [],
    };
    roomRef.current = normalized;
    setRoom(normalized);
    const stored = {
      roomId: normalized.roomId,
      code: normalized.code,
      matchId: normalized.matchId,
      mode: normalized.mode,
      stakeAmount: normalized.stakeAmount,
      yourSeat: normalized.yourSeat,
    };
    writeTrucoSession(stored);
    setSession(stored);
  }, []);

  const dropSession = useCallback(() => {
    clearTrucoSession();
    setSession(null);
    roomRef.current = null;
  }, []);

  const applyView = useCallback((next: TrucoPlayerMatchView) => {
    const nextCues = deriveTableCues(previousView.current, next);
    previousView.current = next;
    setView(next);
    if (nextCues.length > 0) {
      setCues(nextCues);
      for (const sound of soundsForCues(nextCues)) {
        playTrucoSound(sound);
      }
    }
  }, []);

  const fail = useCallback((codeName: string, fallback: string) => {
    setError(trucoAckMessage(codeName, fallback));
    playTrucoSound('notify');
  }, []);

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    if (cues.length === 0) return;
    const hold = cues.some((cue) => cue.kind === 'match_end' || cue.kind === 'victory' || cue.kind === 'defeat')
      ? 1600
      : 1100;
    const timeout = window.setTimeout(() => setCues([]), hold);
    return () => window.clearTimeout(timeout);
  }, [cues]);

  useEffect(() => {
    if (!authReady) return;
    if (!isAuthenticated) {
      openLoginModal();
      navigate('/truco', { replace: true });
    }
  }, [authReady, isAuthenticated, navigate, openLoginModal]);

  useEffect(() => {
    if (!authReady || !isAuthenticated) return;

    let cancelled = false;
    let client;
    try {
      client = getTrucoSocket();
    } catch {
      openLoginModal();
      navigate('/truco', { replace: true });
      return;
    }

    const matchAlreadyEnded = () =>
      closingRef.current || previousView.current?.phase === 'match_complete';

    const applyRoomAck = (ack: TrucoRoomAck, refreshBalance: boolean) => {
      if (cancelled) return;
      if (!ack.ok) {
        if (matchAlreadyEnded() && (ack.code === 'ROOM_NOT_FOUND' || ack.code === 'ROOM_CLOSED')) {
          return;
        }
        fail(ack.code, ack.message);
        return;
      }
      persistRoom(ack.room);
      setError(null);
      setMessage('Conectado');
      if (refreshBalance) {
        void refreshUser();
      }
      if (ack.room.matchId && ack.room.status === 'in_match') {
        void emitTrucoAck<TrucoMatchAck>('match:sync', {
          clientActionId: newTrucoActionId('msync'),
          matchId: ack.room.matchId,
        }).then((sync) => {
          if (cancelled) return;
          if (sync.ok && sync.view) applyView(sync.view);
        });
      }
    };

    const joinByCode = () => {
      if (!code) return;
      void emitTrucoAck<TrucoRoomAck>('room:join', {
        clientActionId: newTrucoActionId('join'),
        code,
      })
        .then((ack) => applyRoomAck(ack, Boolean(ack.ok && ack.room.yourSeat !== null)))
        .catch(() => setError('ViraTruco indisponível'));
    };

    const syncRoomById = (roomId: string, fallbackJoin: boolean) => {
      void emitTrucoAck<TrucoRoomAck>('room:sync', {
        clientActionId: newTrucoActionId('rsync'),
        roomId,
      })
        .then((ack) => {
          if (!ack.ok && fallbackJoin && !matchAlreadyEnded()) {
            joinByCode();
            return;
          }
          applyRoomAck(ack, false);
        })
        .catch(() => {
          if (fallbackJoin && !matchAlreadyEnded()) {
            joinByCode();
            return;
          }
          if (!matchAlreadyEnded()) {
            setError('Sem resposta do servidor');
          }
        });
    };

    const syncFromServer = () => {
      if (cancelled) return;
      setConnected(true);
      setMessage('Conectado');
      const stored = readTrucoSession();
      const roomId = roomRef.current?.roomId ?? stored?.roomId;
      const alreadyInCodedRoom =
        Boolean(code) &&
        (roomRef.current?.code === code || stored?.code === code) &&
        Boolean(roomId);

      if (alreadyInCodedRoom && roomId) {
        // Reconnect: sync. Failed sync falls back to join by code.
        syncRoomById(roomId, true);
      } else if (code) {
        joinByCode();
      } else if (roomId) {
        syncRoomById(roomId, false);
      }

      if (matchId) {
        void emitTrucoAck<TrucoMatchAck>('match:sync', {
          clientActionId: newTrucoActionId('msync'),
          matchId,
        })
          .then((sync) => {
            if (cancelled) return;
            if (!sync.ok) {
              if (matchAlreadyEnded()) {
                return;
              }
              fail(sync.code, sync.message);
              return;
            }
            if (sync.view) applyView(sync.view);
            const hydrateId = roomRef.current?.roomId ?? stored?.roomId;
            if (hydrateId && !roomRef.current) {
              syncRoomById(hydrateId, Boolean(code));
            }
          })
          .catch(() => setError('Sem resposta do servidor'));
      }
    };

    const onDisconnect = () => {
      setConnected(false);
      setMessage('Reconectando…');
    };
    const onConnectError = () => {
      setMessage('Falha ao autenticar o socket');
      playTrucoSound('notify');
    };
    const onRoomUpdated = (next: TrucoRoomView) => persistRoom(next);
    const onMatchStarted = (next: TrucoPlayerMatchView) => applyView(next);
    const onMatchView = (next: TrucoPlayerMatchView) => applyView(next);
    const onMatchTimer = (payload: TrucoMatchTimerEvent) => {
      if (matchId && payload.matchId !== matchId) return;
      setTimer({
        deadlineAt: payload.deadlineAt,
        skewMs: payload.serverNow - Date.now(),
      });
    };
    const onMatchEnded = (payload: TrucoMatchEndedEvent) => {
      if (matchId && payload.matchId !== matchId) return;
      closingRef.current = true;
      setClosingMatch(true);
      setMessage('Partida encerrada');
      void refreshUser();
    };
    const onDisconnected = (_payload: TrucoPresenceEvent) => {
      setMessage('Um jogador caiu. Aguardando reconexão.');
      playTrucoSound('notify');
    };
    const onReconnected = () => {
      setMessage('Conectado');
      playTrucoSound('notify');
    };
    const onKicked = () => {
      dropSession();
      setError('Você foi removido da sala.');
      playTrucoSound('notify');
      void refreshUser();
      navigate('/truco', { replace: true });
    };
    const onClosed = () => {
      void refreshUser();
      if (matchAlreadyEnded() || Boolean(matchId)) {
        closingRef.current = true;
        setClosingMatch(true);
        setMessage('Partida encerrada');
        return;
      }
      dropSession();
      setMessage('Sala encerrada');
      navigate('/truco', { replace: true });
    };
    const onRejected = () => {
      dropSession();
      playTrucoSound('notify');
      void refreshUser();
      navigate('/truco', { replace: true });
    };

    client.on('connect', syncFromServer);
    client.on('disconnect', onDisconnect);
    client.on('connect_error', onConnectError);
    client.on('room:updated', onRoomUpdated);
    client.on('match:started', onMatchStarted);
    client.on('match:view', onMatchView);
    client.on('match:timer', onMatchTimer);
    client.on('match:ended', onMatchEnded);
    client.on('player:disconnected', onDisconnected);
    client.on('player:reconnected', onReconnected);
    client.on('room:kicked', onKicked);
    client.on('room:closed', onClosed);
    client.on('room:join_rejected', onRejected);

    if (client.connected) {
      syncFromServer();
    }

    return () => {
      cancelled = true;
      client.off('connect', syncFromServer);
      client.off('disconnect', onDisconnect);
      client.off('connect_error', onConnectError);
      client.off('room:updated', onRoomUpdated);
      client.off('match:started', onMatchStarted);
      client.off('match:view', onMatchView);
      client.off('match:timer', onMatchTimer);
      client.off('match:ended', onMatchEnded);
      client.off('player:disconnected', onDisconnected);
      client.off('player:reconnected', onReconnected);
      client.off('room:kicked', onKicked);
      client.off('room:closed', onClosed);
      client.off('room:join_rejected', onRejected);
    };
  }, [applyView, authReady, code, dropSession, fail, isAuthenticated, matchId, navigate, openLoginModal, persistRoom, refreshUser]);

  const runRoom = useCallback(
    async (
      event:
        | 'room:ready'
        | 'room:start'
        | 'room:leave'
        | 'room:close'
        | 'room:kick'
        | 'room:move_seat'
        | 'room:approve'
        | 'room:reject',
      extra: Record<string, unknown> = {},
    ) => {
      const current = roomRef.current;
      if (!current) return;
      setBusy(true);
      try {
        const ack = await emitTrucoAck<TrucoRoomAck>(event, {
          clientActionId: newTrucoActionId(event.replace('room:', '')),
          roomId: current.roomId,
          ...extra,
        });
        if (!ack.ok) {
          fail(ack.code, ack.message);
          return;
        }
        if (ack.room) {
          persistRoom(ack.room);
        }
        if (event === 'room:leave' || event === 'room:close') {
          dropSession();
          void refreshUser();
          navigate('/truco');
        }
      } catch {
        setError('Sem resposta do servidor');
      } finally {
        setBusy(false);
      }
    },
    [dropSession, fail, navigate, persistRoom, refreshUser],
  );

  const runMatch = useCallback(
    async (event: string, extra: Record<string, unknown> = {}) => {
      const current = previousView.current ?? view;
      if (!current) return;
      setBusy(true);
      try {
        const ack = await emitTrucoAck<TrucoMatchAck>(event, {
          clientActionId: newTrucoActionId(event.replace('match:', '')),
          matchId: current.matchId,
          ...extra,
        });
        if (!ack.ok) {
          fail(ack.code, ack.message);
          return;
        }
        if (ack.view) applyView(ack.view);
      } catch {
        setError('Sem resposta do servidor');
      } finally {
        setBusy(false);
      }
    },
    [applyView, fail, view],
  );

  const cancelPending = useCallback(async () => {
    const current = roomRef.current;
    if (current) {
      try {
        await emitTrucoAck<TrucoRoomAck>('room:leave', {
          clientActionId: newTrucoActionId('leave'),
          roomId: current.roomId,
        });
      } catch {
        /* pedido pendente pode não aceitar leave; saímos mesmo assim */
      }
    }
    dropSession();
    void refreshUser();
    navigate('/truco');
  }, [dropSession, navigate, refreshUser]);

  const mySeat = room?.seats.find((seat) => seat.seat === room.yourSeat);
  const ready = Boolean(mySeat?.ready);
  const roomId = room?.roomId ?? session?.roomId ?? null;

  return {
    authReady,
    isAuthenticated,
    user,
    room,
    roomId,
    session,
    view,
    error,
    message,
    connected,
    busy,
    now,
    timer,
    cues,
    closingMatch,
    ready,
    unlockAudio: unlockTrucoSounds,
    toggleReady: () => runRoom('room:ready', { ready: !ready }),
    start: () => runRoom('room:start'),
    leave: () => runRoom('room:leave'),
    cancelPending,
    closeRoom: () => runRoom('room:close'),
    moveSeat: (seat: TrucoSeatIndex) => runRoom('room:move_seat', { seat }),
    kick: (userId: string) => runRoom('room:kick', { userId }),
    approve: (userId: string, accept: boolean) =>
      runRoom(accept ? 'room:approve' : 'room:reject', { userId }),
    playCard: (cardId: string) => runMatch('match:play_card', { cardId }),
    coverCard: (cardId: string) => runMatch('match:cover_card', { cardId }),
    callRaise: () => runMatch('match:call_raise'),
    respondRaise: (response: 'accept' | 'run' | 'raise') => runMatch('match:respond_raise', { response }),
    decideEleven: (decision: 'play' | 'run') => runMatch('match:decide_mao_de_onze', { decision }),
  };
}
