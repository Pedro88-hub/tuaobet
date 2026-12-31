import { io, type Socket } from 'socket.io-client';
import type { TrucoGameMode, TrucoPublicRoom, TrucoStakeTier } from './trucoApi';

export type TrucoAckOk<T> = { ok: true; seq: number } & T;
export type TrucoAckFail = { ok: false; code: string; message: string };
export type TrucoAck<T> = TrucoAckOk<T> | TrucoAckFail;

export type TrucoSeatIndex = 0 | 1 | 2 | 3;

export type TrucoRoomSeatView = {
  seat: TrucoSeatIndex;
  userId: string | null;
  displayName: string | null;
  avatarKey: string | null;
  ready: boolean;
  connected: boolean;
  isHost: boolean;
};

export type TrucoRoomJoinRequestView = {
  userId: string;
  displayName: string;
  requestedAt: number;
};

export type TrucoRoomView = {
  roomId: string;
  code: string | null;
  invitePath: string | null;
  mode: TrucoGameMode;
  status: string;
  requiresApproval: boolean;
  listed: boolean;
  stakeTier: TrucoStakeTier;
  stakeAmount: number;
  hostUserId: string;
  matchId: string | null;
  youAreHost: boolean;
  yourSeat: TrucoSeatIndex | null;
  pendingApproval: boolean;
  seats: TrucoRoomSeatView[];
  pendingRequests: TrucoRoomJoinRequestView[];
};

export type TrucoVisibleCard =
  | { hidden: true; covered: true }
  | { hidden: true }
  | { hidden: false; card: { id: string; rank: string; suit: string }; covered: boolean };

export type TrucoHandCard = { id: string; rank: string; suit: string };

export type TrucoPlayerMatchView = {
  matchId: string;
  seq: number;
  mode: TrucoGameMode;
  seat: TrucoSeatIndex;
  team: 0 | 1;
  scores: readonly [number, number];
  phase: string;
  deadlineAt: number | null;
  winnerTeam: 0 | 1 | null;
  endReason: string | null;
  hand: {
    index: number;
    kind: string;
    peSeat: number;
    maoSeat: number;
    vira: { id: string; rank: string; suit: string };
    roundIndex: number;
    currentSeat: number | null;
    handValue: number;
    pendingRaise: {
      requestedBySeat: number;
      requestedByTeam: number;
      proposedValue: number;
      previousValue: number;
    } | null;
    ownHand: readonly TrucoHandCard[];
    partnerHand: readonly TrucoHandCard[] | null;
    otherCardCounts: Readonly<Record<number, number>>;
    rounds: readonly {
      index: number;
      openerSeat: number;
      tiebreak: boolean;
      outcome: string | null;
      plays: readonly {
        seat: number;
        covered: boolean;
        card: { id: string; rank: string; suit: string } | null;
      }[];
    }[];
  } | null;
};

export type TrucoMatchTimerEvent = {
  matchId: string;
  seq: number;
  currentSeat: number | null;
  deadlineAt: number | null;
  serverNow: number;
};

export type TrucoMatchEndedEvent = {
  matchId: string;
  seq: number;
  scores: readonly [number, number];
  winnerTeam: 0 | 1 | null;
  endReason: string | null;
};

export type TrucoPresenceEvent = {
  roomId: string;
  userId: string;
  seat: TrucoSeatIndex | null;
  connected: boolean;
};

export type TrucoChatKind = 'text' | 'emoji' | 'quick';

export type TrucoChatMessage = {
  id: string;
  roomId: string;
  senderId: string;
  displayName: string;
  avatarKey: string;
  kind: TrucoChatKind;
  body: string;
  createdAt: number;
};

export type TrucoRoomAck = TrucoAck<{ room: TrucoRoomView }>;
export type TrucoRoomListAck = TrucoAck<{ rooms: TrucoPublicRoom[] }>;
export type TrucoMatchAck = TrucoAck<{ view?: TrucoPlayerMatchView }>;
export type TrucoChatSendAck = TrucoAck<{ message: TrucoChatMessage }>;
export type TrucoChatHistoryAck = TrucoAck<{ messages: TrucoChatMessage[] }>;

let socket: Socket | null = null;

export function getTrucoSocketUrl(): string {
  return import.meta.env.VITE_TRUCO_SOCKET_URL || 'http://localhost:3011';
}

export function newTrucoActionId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export function getTrucoSocket(): Socket {
  const token = localStorage.getItem('tuaobet_token') || '';
  if (!token) {
    throw new Error('UNAUTHENTICATED');
  }
  if (!socket) {
    socket = io(`${getTrucoSocketUrl()}/game`, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });
  }
  return socket;
}

/** Atualiza o JWT só se já houver socket e token. Sem token, desconecta. */
export function refreshTrucoSocketAuth(): void {
  const token = localStorage.getItem('tuaobet_token') || '';
  if (!token) {
    disconnectTrucoSocket();
    return;
  }
  if (!socket) return;
  socket.auth = { token };
  socket.disconnect();
  socket.connect();
}

export function disconnectTrucoSocket(): void {
  if (!socket) return;
  socket.disconnect();
  socket = null;
}

export function emitTrucoAck<T>(event: string, payload: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const client = getTrucoSocket();
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('Sem resposta do servidor'));
    }, 10_000);
    client.emit(event, payload, (response: T) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (response === undefined) {
        reject(new Error('Sem resposta do servidor'));
        return;
      }
      resolve(response);
    });
  });
}

export function trucoAckMessage(code: string, fallback: string): string {
  if (code === 'INSUFFICIENT_BALANCE') return 'Saldo insuficiente para esta entrada.';
  if (code === 'UNAUTHENTICATED') return 'Faça login para continuar.';
  if (code === 'ROOM_NOT_FOUND') return 'Sala não encontrada.';
  if (code === 'ROOM_FULL') return 'Essa sala está cheia.';
  if (code === 'ROOM_CLOSED') return 'A sala foi encerrada.';
  if (code === 'ROOM_IN_MATCH') return 'A partida já começou.';
  if (code === 'ALREADY_IN_ROOM') return 'Você já está em uma sala.';
  if (code === 'NOT_IN_ROOM') return 'Você não está nesta sala.';
  if (code === 'NOT_HOST') return 'Só o anfitrião pode fazer isso.';
  if (code === 'NOT_READY') return 'Todos precisam estar prontos.';
  if (code === 'TABLE_INCOMPLETE') return 'A mesa ainda não está completa.';
  if (code === 'SEAT_TAKEN') return 'Esse assento já está ocupado.';
  if (code === 'INVALID_SEAT') return 'Assento inválido.';
  if (code === 'NOT_YOUR_TURN') return 'Não é a sua vez.';
  if (code === 'NOT_IN_MATCH') return 'Você não está nesta partida.';
  if (code === 'MATCH_NOT_FOUND') return 'Partida não encontrada.';
  if (code === 'CARD_NOT_IN_HAND') return 'Essa carta não está na sua mão.';
  if (code === 'CHAT_REJECTED') return 'Mensagem recusada.';
  if (code === 'NOT_PARTICIPANT') return 'Só quem está na mesa pode usar o chat.';
  if (code === 'RATE_LIMITED') return 'Calma — aguarde um instante para enviar de novo.';
  if (code === 'TUAOBET_UNAVAILABLE') return 'ViraTruco indisponível';
  return fallback || 'Não foi possível concluir a ação.';
}
