import type { TrucoGameMode } from '../../../services/trucoApi';
import type { TrucoPlayerMatchView } from '../../../services/trucoSocket';
import { formatStakeReais } from '../../../services/trucoApi';
import type { TrucoSoundId } from './trucoAssets';

export const CHAT_MAX_LENGTH = 180;
export const CHAT_HISTORY_LIMIT = 80;

export const QUICK_MESSAGES = {
  gg: 'Bom jogo!',
  luck: 'Boa sorte!',
  thanks: 'Valeu!',
  sorry: 'Foi mal!',
  hurry: 'Sua vez!',
  truco: 'Truco!',
} as const;

export type TrucoQuickKey = keyof typeof QUICK_MESSAGES;

export const CHAT_EMOJIS = ['👍', '👏', '😂', '😮', '❤️', '🔥', '😎', '🤝'] as const;

export type TrucoChatEmoji = (typeof CHAT_EMOJIS)[number];

export function isQuickMessageKey(value: string): value is TrucoQuickKey {
  return value in QUICK_MESSAGES;
}

export function isChatEmoji(value: string): value is TrucoChatEmoji {
  return (CHAT_EMOJIS as readonly string[]).includes(value);
}

export type TrucoPrizePreview = {
  potCents: number;
  rakeCents: number;
  prizeEachCents: number;
  potLabel: string;
  rakeLabel: string;
  prizeLabel: string;
};

export function trucoPrizePreview(stakeCents: number, mode: TrucoGameMode): TrucoPrizePreview {
  const potCents = stakeCents * (mode === '1v1' ? 2 : 4);
  const rakeCents = potCents / 20;
  const prizeEachCents = (potCents - rakeCents) / (mode === '1v1' ? 1 : 2);
  return {
    potCents,
    rakeCents,
    prizeEachCents,
    potLabel: formatStakeReais(potCents),
    rakeLabel: formatStakeReais(rakeCents),
    prizeLabel: formatStakeReais(prizeEachCents),
  };
}

export type PublicTableHand = Omit<NonNullable<TrucoPlayerMatchView['hand']>, 'ownHand' | 'partnerHand'>;

export type PublicTableView = Omit<TrucoPlayerMatchView, 'hand'> & {
  hand: PublicTableHand | null;
};

export type PrivateHandView = {
  ownHand: readonly { id: string; rank: string; suit: string }[];
  partnerHand: readonly { id: string; rank: string; suit: string }[] | null;
};

export function publicTableFromView(view: TrucoPlayerMatchView): PublicTableView {
  if (!view.hand) {
    return { ...view, hand: null };
  }
  const { ownHand: _ownHand, partnerHand: _partnerHand, ...publicHand } = view.hand;
  return { ...view, hand: publicHand };
}

export function privateHandFromView(view: TrucoPlayerMatchView): PrivateHandView {
  return {
    ownHand: view.hand?.ownHand ?? [],
    partnerHand: view.hand?.partnerHand ?? null,
  };
}

export type ContextualActions = {
  canPlay: boolean;
  canCover: boolean;
  canCallRaise: boolean;
  canRespondRaise: boolean;
  canDecideEleven: boolean;
};

export function contextualActions(view: TrucoPlayerMatchView): ContextualActions {
  const hand = view.hand;
  const yourTurn = hand?.currentSeat === view.seat;
  const pending = hand?.pendingRaise ?? null;
  const challenged = pending !== null && pending.requestedByTeam !== view.team;
  const eleven =
    view.phase === 'mao_de_onze_decision' &&
    view.scores[view.team] === 11 &&
    view.scores[view.team === 0 ? 1 : 0] !== 11;

  const playingPhase = view.phase === 'awaiting_play' || view.phase === 'tiebreak_play';
  const canPlay = Boolean(hand && playingPhase && yourTurn && pending === null);
  const canCover =
    canPlay &&
    view.phase !== 'tiebreak_play' &&
    (hand?.roundIndex ?? 0) > 0 &&
    hand?.kind !== 'mao_de_ferro';

  const raiseBlocked =
    hand?.kind === 'mao_de_onze' ||
    hand?.kind === 'mao_de_ferro' ||
    view.phase === 'mao_de_onze_decision' ||
    view.phase === 'start_delay' ||
    view.phase === 'match_complete';

  return {
    canPlay,
    canCover,
    canCallRaise: Boolean(canPlay && !raiseBlocked && hand && hand.handValue < 12),
    canRespondRaise: Boolean(view.phase === 'awaiting_raise_response' && challenged),
    canDecideEleven: Boolean(eleven),
  };
}

const PHASE_LABEL: Record<string, string> = {
  start_delay: 'Distribuição',
  awaiting_play: 'Jogada',
  tiebreak_play: 'Desempate',
  awaiting_raise_response: 'Resposta ao aumento',
  mao_de_onze_decision: 'Mão de onze',
  match_complete: 'Encerrada',
};

export function isLowTime(remaining: number | null): boolean {
  return remaining !== null && remaining <= 5;
}

export function playerScoreLine(scores: readonly [number, number], team: 0 | 1): string {
  const opponent = team === 0 ? 1 : 0;
  return `Você ${scores[team]} x ${scores[opponent]}`;
}

export function phaseLabel(phase: string): string {
  return PHASE_LABEL[phase] ?? phase;
}

export function turnLabel(
  currentSeat: number | null | undefined,
  yourSeat: number,
  seats: Array<{ seat: number; displayName?: string | null }>,
): string {
  if (currentSeat === null || currentSeat === undefined) {
    return 'Mesa em decisão';
  }
  if (currentSeat === yourSeat) {
    return 'Sua vez';
  }
  return seats.find((seat) => seat.seat === currentSeat)?.displayName ?? `Assento ${currentSeat}`;
}

export type TrucoTableCueKind =
  | 'shuffle'
  | 'deal'
  | 'hand_enter'
  | 'card_play'
  | 'card_reveal'
  | 'manilha'
  | 'round_transition'
  | 'score'
  | 'raise'
  | 'accept'
  | 'refuse'
  | 'victory'
  | 'defeat'
  | 'match_end'
  | 'notify';

export type TrucoTableCue = {
  seq: number;
  kind: TrucoTableCueKind;
  raise?: 'truco' | 'seis' | 'nove' | 'doze';
  seat?: number;
  covered?: boolean;
};

function raiseCallFromValue(value: number): TrucoTableCue['raise'] | null {
  if (value === 3) return 'truco';
  if (value === 6) return 'seis';
  if (value === 9) return 'nove';
  if (value === 12) return 'doze';
  return null;
}

function flattenPlays(view: TrucoPlayerMatchView) {
  return view.hand?.rounds.flatMap((round) => round.plays) ?? [];
}

function roundJustClosed(
  previous: NonNullable<TrucoPlayerMatchView['hand']>,
  next: NonNullable<TrucoPlayerMatchView['hand']>,
): boolean {
  const previousRound = previous.rounds[previous.rounds.length - 1];
  const nextRound = next.rounds.find((round) => round.index === previousRound?.index);
  return Boolean(previousRound && !previousRound.outcome && nextRound?.outcome);
}

function pushDealSequence(cues: TrucoTableCue[], seq: number) {
  cues.push(
    { seq, kind: 'shuffle' },
    { seq, kind: 'deal' },
    { seq, kind: 'hand_enter' },
    { seq, kind: 'card_reveal' },
    { seq, kind: 'manilha' },
  );
}

function pushMatchEnd(cues: TrucoTableCue[], next: TrucoPlayerMatchView) {
  if (next.winnerTeam === next.team) {
    cues.push({ seq: next.seq, kind: 'victory' });
  } else if (next.winnerTeam !== null) {
    cues.push({ seq: next.seq, kind: 'defeat' });
  }
  cues.push({ seq: next.seq, kind: 'match_end' });
}

export function deriveTableCues(
  previous: TrucoPlayerMatchView | null,
  next: TrucoPlayerMatchView,
): TrucoTableCue[] {
  if (previous && previous.matchId === next.matchId && next.seq <= previous.seq) {
    return [];
  }

  const baseline = previous && previous.matchId === next.matchId ? previous : null;
  const cues: TrucoTableCue[] = [];
  const seq = next.seq;

  if (!baseline) {
    if (next.phase === 'start_delay') {
      pushDealSequence(cues, seq);
    } else if (next.phase === 'match_complete') {
      pushMatchEnd(cues, next);
    }
    return cues;
  }

  const previousHand = baseline.hand;
  const nextHand = next.hand;
  const newHand = Boolean(nextHand) && (!previousHand || nextHand!.index !== previousHand.index);

  if (newHand && next.phase !== 'match_complete') {
    pushDealSequence(cues, seq);
  }

  const previousPlays = flattenPlays(baseline).length;
  const nextPlays = flattenPlays(next);
  if (!newHand && nextPlays.length > previousPlays) {
    for (const play of nextPlays.slice(previousPlays)) {
      cues.push({
        seq,
        kind: 'card_play',
        seat: play.seat,
        covered: play.covered || !play.card,
      });
      if (!play.covered && play.card) {
        cues.push({ seq, kind: 'card_reveal', seat: play.seat, covered: false });
      }
    }
  }

  if (
    nextHand?.pendingRaise &&
    nextHand.pendingRaise.proposedValue !== previousHand?.pendingRaise?.proposedValue
  ) {
    const raise = raiseCallFromValue(nextHand.pendingRaise.proposedValue);
    if (raise) {
      cues.push({ seq, kind: 'raise', raise, seat: nextHand.pendingRaise.requestedBySeat });
    }
  }

  if (previousHand?.pendingRaise && !nextHand?.pendingRaise) {
    if (nextHand && nextHand.handValue === previousHand.pendingRaise.proposedValue) {
      cues.push({ seq, kind: 'accept' });
    } else {
      cues.push({ seq, kind: 'refuse' });
    }
  }

  if (
    previousHand &&
    nextHand &&
    !newHand &&
    (nextHand.roundIndex > previousHand.roundIndex || roundJustClosed(previousHand, nextHand))
  ) {
    cues.push({ seq, kind: 'round_transition' });
  }

  if (baseline.scores[0] !== next.scores[0] || baseline.scores[1] !== next.scores[1]) {
    cues.push({ seq, kind: 'score' });
  }

  if (next.phase === 'match_complete' && baseline.phase !== 'match_complete') {
    pushMatchEnd(cues, next);
  }

  return cues;
}

export function soundsForCues(cues: readonly TrucoTableCue[]): TrucoSoundId[] {
  const sounds: TrucoSoundId[] = [];
  for (const cue of cues) {
    if (cue.kind === 'shuffle') sounds.push('shuffle');
    else if (cue.kind === 'deal') sounds.push('deal');
    else if (cue.kind === 'card_play') sounds.push('play');
    else if (cue.kind === 'raise' && cue.raise) sounds.push(cue.raise);
    else if (cue.kind === 'accept') sounds.push('accept');
    else if (cue.kind === 'refuse') sounds.push('refuse');
    else if (cue.kind === 'victory') sounds.push('victory');
    else if (cue.kind === 'defeat') sounds.push('defeat');
    else if (cue.kind === 'notify') sounds.push('notify');
  }
  return sounds;
}

export const RAISE_BANNER: Record<string, string> = {
  truco: 'TRUCO!',
  seis: 'SEIS!',
  nove: 'NOVE!',
  doze: 'DOZE!',
};

export const SESSION_KEY = 'tuaobet_truco_session';

export type TrucoStoredSession = {
  roomId: string;
  code: string | null;
  matchId: string | null;
  mode?: TrucoGameMode;
  stakeAmount?: number;
  yourSeat?: number | null;
};

export function readTrucoSession(): TrucoStoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TrucoStoredSession;
    if (!parsed?.roomId || typeof parsed.roomId !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeTrucoSession(session: TrucoStoredSession): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearTrucoSession(): void {
  localStorage.removeItem(SESSION_KEY);
}
