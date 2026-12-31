export type TrucoGameMode = '1v1' | '2v2';
export type TrucoRoomStatus = 'open' | 'in_match' | 'closed';
export type TrucoStakeTier =
  | 'casual'
  | 'intermediate'
  | 'competitive'
  | 'advanced'
  | 'high'
  | 'premium';

export type TrucoPublicRoom = {
  roomId: string;
  mode: TrucoGameMode;
  hostDisplayName: string;
  seatsTaken: number;
  seatsTotal: number;
  requiresApproval: boolean;
  status: TrucoRoomStatus;
  stakeTier: TrucoStakeTier;
  stakeAmount: number;
};

export function getTrucoHttpUrl(): string {
  return import.meta.env.VITE_TRUCO_HTTP_URL || 'http://localhost:3011';
}

export function formatStakeReais(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export const STAKE_TIER_OPTIONS: Array<{ id: TrucoStakeTier; label: string; cents: number }> = [
  { id: 'casual', label: 'Casual', cents: 100 },
  { id: 'intermediate', label: 'Intermediária', cents: 250 },
  { id: 'competitive', label: 'Competitiva', cents: 500 },
  { id: 'advanced', label: 'Avançada', cents: 1000 },
  { id: 'high', label: 'Alta', cents: 2500 },
  { id: 'premium', label: 'Premium', cents: 5000 },
];

export async function fetchTrucoRooms(): Promise<TrucoPublicRoom[]> {
  const res = await fetch(`${getTrucoHttpUrl()}/truco/rooms`);
  if (!res.ok) {
    throw new Error('TRUCO_UNAVAILABLE');
  }
  const body = (await res.json()) as { rooms?: TrucoPublicRoom[] };
  return Array.isArray(body.rooms) ? body.rooms : [];
}

const TOKEN_KEY = 'tuaobet_token';

export type TrucoPresence = 'online' | 'in_match' | 'in_room' | 'offline';
export type TrucoFriendRelationship = 'none' | 'outgoing' | 'incoming' | 'friends' | 'blocked';

export type TrucoPerson = {
  id: string;
  username: string;
  displayName: string;
  avatarKey: string;
};

export type TrucoFriend = TrucoPerson & {
  presence: TrucoPresence;
  connections: number;
};

export type TrucoSearchHit = TrucoPerson & {
  relationship: TrucoFriendRelationship;
};

export type TrucoFriendRequest = {
  id: string;
  direction: 'incoming' | 'outgoing';
  person: TrucoPerson;
};

export type TrucoInvite = {
  id: string;
  roomId: string;
  roomCode: string | null;
  mode: TrucoGameMode;
  inviter: TrucoPerson;
  expiresAt: string;
  status: string;
};

export type TrucoRankingIndividualRow = {
  position: number;
  userId: string;
  username: string;
  displayName: string;
  avatarKey: string;
  rating: number;
  wins: number;
  losses: number;
  matchesPlayed: number;
};

export type TrucoRankingTeamRow = {
  position: number;
  teamId: string;
  rating: number;
  wins: number;
  losses: number;
  matchesPlayed: number;
  members: Array<{ userId: string; username: string; displayName: string; avatarKey: string }>;
};

export type TrucoRankingResponse = {
  mode: TrucoGameMode;
  formula: string;
  ranking: Array<TrucoRankingIndividualRow | TrucoRankingTeamRow>;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export class TrucoHttpError extends Error {
  code: string;
  status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'TrucoHttpError';
    this.code = code;
    this.status = status;
  }
}

function getTrucoToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

async function parseTrucoJson<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => null)) as
    | (T & { error?: string; code?: string })
    | null;
  if (!res.ok) {
    const code = body?.code || (res.status === 401 ? 'UNAUTHENTICATED' : 'HTTP_ERROR');
    const message =
      body?.error ||
      (code === 'UNAUTHENTICATED'
        ? 'Faça login para continuar.'
        : code === 'TUAOBET_UNAVAILABLE'
          ? 'ViraTruco indisponível'
          : 'Não foi possível concluir a ação.');
    throw new TrucoHttpError(message, code, res.status);
  }
  return (body ?? {}) as T;
}

async function trucoAuthRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getTrucoToken();
  if (!token) {
    throw new TrucoHttpError('Faça login para continuar.', 'UNAUTHENTICATED', 401);
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(`${getTrucoHttpUrl()}${path}`, { ...init, headers });
  return parseTrucoJson<T>(res);
}

export async function fetchTrucoFriends(): Promise<TrucoFriend[]> {
  const body = await trucoAuthRequest<{ friends?: TrucoFriend[] }>('/truco/friends');
  return Array.isArray(body.friends) ? body.friends : [];
}

export async function fetchTrucoFriendRequests(): Promise<TrucoFriendRequest[]> {
  const body = await trucoAuthRequest<{ requests?: TrucoFriendRequest[] }>('/truco/friends/requests');
  return Array.isArray(body.requests) ? body.requests : [];
}

export async function sendTrucoFriendRequest(username: string): Promise<void> {
  await trucoAuthRequest('/truco/friends/requests', {
    method: 'POST',
    body: JSON.stringify({ username }),
  });
}

export async function acceptTrucoFriendRequest(requestId: string): Promise<void> {
  await trucoAuthRequest(`/truco/friends/requests/${encodeURIComponent(requestId)}/accept`, {
    method: 'POST',
  });
}

export async function declineTrucoFriendRequest(requestId: string): Promise<void> {
  await trucoAuthRequest(`/truco/friends/requests/${encodeURIComponent(requestId)}/decline`, {
    method: 'POST',
  });
}

export async function removeTrucoFriend(userId: string): Promise<void> {
  await trucoAuthRequest(`/truco/friends/${encodeURIComponent(userId)}`, { method: 'DELETE' });
}

export async function searchTrucoUsers(query: string): Promise<TrucoSearchHit[]> {
  const q = query.trim();
  const body = await trucoAuthRequest<{ results?: TrucoSearchHit[] }>(
    `/truco/users/search?q=${encodeURIComponent(q)}`,
  );
  return Array.isArray(body.results) ? body.results : [];
}

export async function fetchTrucoRanking(
  mode: TrucoGameMode,
  page = 1,
): Promise<TrucoRankingResponse> {
  const body = await trucoAuthRequest<TrucoRankingResponse>(
    `/truco/ranking?mode=${mode}&page=${page}`,
  );
  return {
    mode: body.mode === '2v2' ? '2v2' : '1v1',
    formula: body.formula ?? 'elo',
    ranking: Array.isArray(body.ranking) ? body.ranking : [],
    page: body.page ?? page,
    pageSize: body.pageSize ?? 20,
    total: body.total ?? 0,
    totalPages: Math.max(1, body.totalPages ?? 1),
  };
}

export async function fetchTrucoInvites(): Promise<TrucoInvite[]> {
  const body = await trucoAuthRequest<{ invites?: TrucoInvite[] }>('/truco/invites');
  return Array.isArray(body.invites) ? body.invites : [];
}

export async function sendTrucoInvite(roomId: string, userId: string): Promise<void> {
  await trucoAuthRequest('/truco/invites', {
    method: 'POST',
    body: JSON.stringify({ roomId, userId }),
  });
}

export async function acceptTrucoInvite(
  inviteId: string,
): Promise<{ roomId: string; code: string | null; invitePath?: string }> {
  return trucoAuthRequest(`/truco/invites/${encodeURIComponent(inviteId)}/accept`, {
    method: 'POST',
  });
}

export async function declineTrucoInvite(inviteId: string): Promise<void> {
  await trucoAuthRequest(`/truco/invites/${encodeURIComponent(inviteId)}/decline`, {
    method: 'POST',
  });
}
