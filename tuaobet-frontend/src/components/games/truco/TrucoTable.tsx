import { useEffect, useMemo, useState } from 'react';
import { formatStakeReais } from '../../../services/trucoApi';
import type { TrucoPlayerMatchView, TrucoRoomView } from '../../../services/trucoSocket';
import { TRUCO_CARD_BACK_URL, manilhaRankFromVira, trucoSuitLabel } from './trucoAssets';
import {
  RAISE_BANNER,
  contextualActions,
  isLowTime,
  phaseLabel,
  playerScoreLine,
  privateHandFromView,
  publicTableFromView,
  trucoPrizePreview,
  turnLabel,
  type TrucoTableCue,
} from './trucoLogic';
import { TrucoCard } from './TrucoCard';
import './truco.css';

export function TrucoPrizeStrip({
  mode,
  stakeAmount,
  balance,
}: {
  mode: '1v1' | '2v2';
  stakeAmount: number;
  balance?: number;
}) {
  const prize = trucoPrizePreview(stakeAmount, mode);
  const winnerCopy = mode === '1v1' ? 'vencedor leva' : 'cada vencedor leva';
  return (
    <div className="rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 px-4 py-3 text-sm">
      <p>
        Pote {prize.potLabel} · Taxa 5% {prize.rakeLabel} · {winnerCopy} {prize.prizeLabel}
      </p>
      <p className="mt-1 text-tuao-text-secondary">
        Entrada {formatStakeReais(stakeAmount)}
        {typeof balance === 'number' ? (
          <>
            {' '}
            · Saldo{' '}
            <span className="font-black text-tuao-primary">
              {balance.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
            </span>
          </>
        ) : null}
      </p>
    </div>
  );
}

export function TrucoTable({
  room,
  view,
  timer,
  now,
  cues = [],
  onPlay,
  onCover,
  onRaise,
  onDecide,
}: {
  room: TrucoRoomView | null;
  view: TrucoPlayerMatchView;
  timer: { deadlineAt: number | null; skewMs: number };
  now: number;
  cues?: readonly TrucoTableCue[];
  onPlay: (cardId: string) => void;
  onCover: (cardId: string) => void;
  onRaise: (kind: 'call' | 'accept' | 'run' | 'raise') => void;
  onDecide: (decision: 'play' | 'run') => void;
}) {
  const table = publicTableFromView(view);
  const privateHand = privateHandFromView(view);
  const actions = contextualActions(view);
  const [selected, setSelected] = useState<string | null>(null);
  const reducedMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const handKey = privateHand.ownHand.map((card) => card.id).join('|');

  useEffect(() => {
    setSelected((current) => (current && privateHand.ownHand.some((card) => card.id === current) ? current : null));
  }, [handKey, privateHand.ownHand]);

  const remaining = useMemo(() => {
    const deadline = timer.deadlineAt ?? table.deadlineAt;
    if (!deadline) return null;
    return Math.max(0, Math.ceil((deadline - (now + timer.skewMs)) / 1000));
  }, [now, table.deadlineAt, timer.deadlineAt, timer.skewMs]);

  const seatCount = table.mode === '1v1' ? 2 : 4;
  const counts = table.hand?.otherCardCounts ?? {};
  const seats = Array.from({ length: seatCount }, (_, seat) => {
    const fromRoom = room?.seats.find((item) => item.seat === seat);
    return {
      seat,
      displayName: fromRoom?.displayName ?? (seat === table.seat ? 'Você' : `Assento ${seat}`),
      connected: fromRoom?.connected ?? true,
    };
  });
  const vira = table.hand?.vira;
  const manilha = vira ? manilhaRankFromVira(vira.rank) : null;
  const currentRound = table.hand?.rounds[table.hand.rounds.length - 1];
  const cueKinds = new Set(cues.map((cue) => cue.kind));
  const raiseCue = cues.find((cue) => cue.kind === 'raise');
  const dealing = !reducedMotion && (cueKinds.has('deal') || table.phase === 'start_delay');
  const handEnter = !reducedMotion && cueKinds.has('hand_enter');
  const revealing = !reducedMotion && cueKinds.has('card_reveal');
  const manilhaPulse = !reducedMotion && cueKinds.has('manilha');
  const shuffling = !reducedMotion && (cueKinds.has('shuffle') || table.phase === 'start_delay');
  const scorePulse = !reducedMotion && cueKinds.has('score');
  const roundPulse = !reducedMotion && cueKinds.has('round_transition');
  const flying = !reducedMotion && cueKinds.has('card_play');
  const currentTurn = turnLabel(table.hand?.currentSeat, table.seat, seats);

  const banner = raiseCue?.raise
    ? RAISE_BANNER[raiseCue.raise]
    : cueKinds.has('victory')
      ? 'VITÓRIA'
      : cueKinds.has('defeat')
        ? 'DERROTA'
        : cueKinds.has('match_end')
          ? 'PARTIDA ENCERRADA'
          : cueKinds.has('accept')
            ? 'ACEITOU'
            : cueKinds.has('refuse')
              ? 'CORREU'
              : roundPulse
                ? 'PRÓXIMA RODADA'
                : null;

  function seatStyle(seat: number) {
    const count = table.mode === '1v1' ? 2 : 4;
    const relative = (seat - table.seat + count) % count;
    if (relative === 0) return 'bottom-2 left-1/2 -translate-x-1/2';
    if (count === 2) return 'top-2 left-1/2 -translate-x-1/2';
    if (relative === 1) return 'right-0 top-[30%] -translate-y-1/2 md:right-3 md:top-[42%]';
    if (relative === 2) return 'top-1 left-1/2 -translate-x-1/2';
    return 'left-0 top-[30%] -translate-y-1/2 md:left-3 md:top-[42%]';
  }

  function seatAlign(seat: number) {
    const count = table.mode === '1v1' ? 2 : 4;
    const relative = (seat - table.seat + count) % count;
    if (count === 4 && relative === 1) return 'items-end md:items-center';
    if (count === 4 && relative === 3) return 'items-start md:items-center';
    return 'items-center';
  }

  function seatBadge(seat: number) {
    const count = table.mode === '1v1' ? 2 : 4;
    const relative = (seat - table.seat + count) % count;
    if (relative === 0) return 'Você';
    if (count === 4 && relative === 2) return 'Parceiro';
    return 'Adversário';
  }

  return (
    <div
      className="truco-page flex flex-col gap-4"
      style={{ ['--truco-back' as string]: `url(${TRUCO_CARD_BACK_URL})` }}
    >
      <p className="text-xs text-tuao-text-secondary">
        Sala {room?.code ?? '—'} · {table.mode === '1v1' ? '1x1' : '2x2'}
      </p>

      <div className={`rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 px-4 py-3 ${scorePulse ? 'truco-score' : ''}`}>
        <p className="text-3xl font-extrabold tracking-tight">{playerScoreLine(table.scores, table.team)}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-tuao-text-secondary">
          {table.hand ? <span>vale {table.hand.handValue}</span> : null}
          <span>{phaseLabel(table.phase)}</span>
          {remaining !== null ? (
            <span className={isLowTime(remaining) ? 'text-amber-300' : undefined}>{remaining}s</span>
          ) : null}
          <span className={currentTurn === 'Sua vez' ? 'font-bold text-tuao-primary' : 'text-white'}>{currentTurn}</span>
        </div>
      </div>

      <div className="xl:grid xl:grid-cols-[1fr_280px] xl:items-start xl:gap-4">
        <div className="flex flex-col gap-4">
          <div className="rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-3 sm:p-4">
            <div
              className={`truco-table-board relative overflow-hidden rounded-xl ${
                table.mode === '2v2' ? 'min-h-[480px] sm:min-h-[560px] md:min-h-[560px]' : 'min-h-[240px] sm:min-h-[340px] md:min-h-[520px]'
              } ${roundPulse ? 'truco-round' : ''} ${cueKinds.has('match_end') ? 'truco-end' : ''}`}
            >
              {shuffling ? (
                <div className="truco-shuffle pointer-events-none absolute top-[28%] left-1/2 z-30 -translate-x-1/2" aria-hidden>
                  <span className="truco-shuffle-card" />
                  <span className="truco-shuffle-card" />
                  <span className="truco-shuffle-card" />
                </div>
              ) : null}

              {banner ? (
                <div className="truco-banner pointer-events-none absolute inset-x-4 top-[18%] z-40 text-center" aria-live="polite">
                  <p
                    className={`text-3xl font-extrabold sm:text-4xl ${
                      cueKinds.has('defeat') || cueKinds.has('refuse') ? 'text-white' : 'text-tuao-primary'
                    }`}
                  >
                    {banner}
                  </p>
                </div>
              ) : null}

              {seats.map((seat) => (
                <div
                  key={seat.seat}
                  className={`absolute z-10 flex flex-col ${seatAlign(seat.seat)} ${
                    table.mode === '2v2' ? 'gap-0.5 sm:gap-1' : 'gap-1'
                  } ${seatStyle(seat.seat)}`}
                >
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-full bg-tuao-dark-800 text-xs font-bold ${
                      table.hand?.currentSeat === seat.seat ? 'ring-2 ring-tuao-primary' : ''
                    }`}
                  >
                    {(seat.displayName ?? 'Jogador').slice(0, 2).toUpperCase()}
                  </span>
                  <p className="max-w-24 truncate text-xs">{seat.displayName}</p>
                  {table.mode === '2v2' ? (
                    <span className="rounded-full bg-tuao-dark-800 px-2 py-0 text-[10px] leading-4">{seatBadge(seat.seat)}</span>
                  ) : null}
                  {seat.seat !== table.seat ? (
                    <div className={`flex ${table.mode === '2v2' ? '-space-x-9 sm:-space-x-5' : '-space-x-7 sm:-space-x-5'}`}>
                      {Array.from({ length: counts[seat.seat] ?? 0 }).map((_, index) => (
                        <TrucoCard
                          key={`${seat.seat}-${index}`}
                          hidden
                          compact
                          dealing={dealing}
                          delayMs={dealing ? 80 + index * 70 + seat.seat * 40 : 0}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}

              <div
                className={`absolute left-1/2 z-20 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 sm:gap-3 ${
                  table.mode === '2v2'
                    ? 'top-[70%] w-[min(100%,12rem)] md:top-[56%] md:w-[min(100%,18rem)]'
                    : 'top-[46%] w-[min(100%,18rem)]'
                }`}
              >
                {vira ? (
                  <div className="flex items-end gap-2 sm:gap-3">
                    <div className="text-center">
                      <p className="mb-1 text-[11px] uppercase tracking-widest text-tuao-text-secondary">Vira</p>
                      <TrucoCard rank={vira.rank} suit={vira.suit} compact reveal={revealing} />
                    </div>
                    <div className={`max-w-24 text-center text-[11px] sm:max-w-28 sm:text-xs ${manilhaPulse ? 'truco-manilha-label' : ''}`}>
                      <p className="text-tuao-primary">Manilhas</p>
                      <p>{manilha} em todos os naipes</p>
                    </div>
                  </div>
                ) : null}
                <div className={`flex flex-wrap justify-center ${table.mode === '2v2' ? 'gap-1 md:gap-2' : 'gap-2'}`}>
                  {currentRound?.plays.map((play, index) => (
                    <TrucoCard
                      key={`${play.seat}-${play.card?.id ?? 'coberta'}-${index}`}
                      rank={play.card?.rank}
                      suit={play.card?.suit}
                      covered={play.covered || !play.card}
                      hidden={!play.card}
                      played={!reducedMotion}
                      reveal={revealing && Boolean(play.card) && !play.covered}
                      compact
                      delayMs={flying ? index * 40 : 0}
                      manilhaViraRank={vira?.rank}
                      manilhaPulse={manilhaPulse}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {privateHand.partnerHand ? (
            <div className="rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-3">
              <p className="text-sm text-tuao-primary">Cartas do parceiro nesta decisão</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {privateHand.partnerHand.map((card) => (
                  <TrucoCard
                    key={card.id}
                    rank={card.rank}
                    suit={card.suit}
                    manilhaViraRank={vira?.rank}
                    manilhaPulse={manilhaPulse}
                  />
                ))}
              </div>
            </div>
          ) : null}

          <div className="sticky bottom-[6.75rem] z-40 flex flex-col gap-3 bg-tuao-dark-950/95 py-2 lg:bottom-4">
            <div className="flex flex-wrap justify-center gap-2">
              {privateHand.ownHand.map((card, index) => (
                <TrucoCard
                  key={card.id}
                  rank={card.rank}
                  suit={card.suit}
                  selected={selected === card.id}
                  dealing={handEnter}
                  delayMs={handEnter ? index * 70 : 0}
                  manilhaViraRank={vira?.rank}
                  manilhaPulse={manilhaPulse}
                  onClick={() => setSelected(card.id)}
                />
              ))}
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {actions.canPlay ? (
                <button
                  type="button"
                  disabled={!selected}
                  onClick={() => selected && onPlay(selected)}
                  className="rounded-lg bg-tuao-primary px-4 py-2 text-sm font-black text-tuao-dark-950 disabled:opacity-50"
                >
                  Jogar
                </button>
              ) : null}
              {actions.canCover ? (
                <button
                  type="button"
                  disabled={!selected}
                  onClick={() => selected && onCover(selected)}
                  className="rounded-lg border border-tuao-primary px-4 py-2 text-sm font-bold text-tuao-primary disabled:opacity-50"
                >
                  Cobrir
                </button>
              ) : null}
              {actions.canCallRaise ? (
                <button
                  type="button"
                  onClick={() => onRaise('call')}
                  className="rounded-lg border border-tuao-dark-700 px-4 py-2 text-sm font-bold hover:border-tuao-primary"
                >
                  {table.hand?.handValue === 1 ? 'Truco' : 'Aumentar'}
                </button>
              ) : null}
              {actions.canRespondRaise ? (
                <>
                  <button
                    type="button"
                    onClick={() => onRaise('accept')}
                    className="rounded-lg bg-tuao-primary px-4 py-2 text-sm font-black text-tuao-dark-950"
                  >
                    Aceitar
                  </button>
                  <button
                    type="button"
                    onClick={() => onRaise('run')}
                    className="rounded-lg border border-tuao-dark-700 px-4 py-2 text-sm font-bold"
                  >
                    Correr
                  </button>
                  <button
                    type="button"
                    onClick={() => onRaise('raise')}
                    className="rounded-lg border border-tuao-primary px-4 py-2 text-sm font-bold text-tuao-primary"
                  >
                    Aumentar
                  </button>
                </>
              ) : null}
              {actions.canDecideEleven ? (
                <>
                  <button
                    type="button"
                    onClick={() => onDecide('play')}
                    className="rounded-lg bg-tuao-primary px-4 py-2 text-sm font-black text-tuao-dark-950"
                  >
                    Jogar mão de onze
                  </button>
                  <button
                    type="button"
                    onClick={() => onDecide('run')}
                    className="rounded-lg border border-tuao-dark-700 px-4 py-2 text-sm font-bold"
                  >
                    Correr
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>

        <section className="rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4">
          <h2 className="text-base font-black">Histórico da mão</h2>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {(table.hand?.rounds ?? []).map((round) => (
              <li key={round.index}>
                Rodada {round.index + 1}
                {round.tiebreak ? ' · desempate' : ''}
                {round.outcome ? ` · ${round.outcome === 'tie' ? 'empate' : `lado ${round.outcome}`}` : ''}
                {': '}
                {round.plays
                  .map((play) => (play.card ? `${play.card.rank} de ${trucoSuitLabel(play.card.suit)}` : 'carta coberta'))
                  .join(', ') || 'aguardando'}
              </li>
            ))}
          </ul>
          {table.phase === 'start_delay' ? (
            <p className="mt-2 text-xs text-tuao-text-secondary">distribuição em andamento</p>
          ) : null}
          {table.phase === 'match_complete' ? (
            <p className="mt-3 text-sm">
              {table.winnerTeam === table.team
                ? 'Você venceu.'
                : table.winnerTeam === null
                  ? 'Partida encerrada.'
                  : 'Você perdeu.'}
              {table.endReason ? ` ${table.endReason}` : ''}
            </p>
          ) : null}
        </section>
      </div>
    </div>
  );
}
