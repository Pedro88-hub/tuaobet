import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Layout } from '../../components/layout/Layout';
import { TrucoChat } from '../../components/games/truco/TrucoChat';
import { TrucoPrizeStrip } from '../../components/games/truco/TrucoTable';
import { formatStakeReais } from '../../services/trucoApi';
import type { TrucoRoomSeatView, TrucoRoomView, TrucoSeatIndex } from '../../services/trucoSocket';
import { useTrucoGame } from './useTrucoGame';

export function TrucoRoomPage() {
  const { code: rawCode } = useParams();
  const code = (rawCode ?? '').toUpperCase();
  const navigate = useNavigate();
  const game = useTrucoGame({ code });
  const [confirmClose, setConfirmClose] = useState(false);
  const [kickUserId, setKickUserId] = useState<string | null>(null);

  useEffect(() => {
    if (game.room?.status === 'in_match' && game.room.matchId) {
      navigate(`/truco/mesa/${game.room.matchId}`, { replace: true });
    }
  }, [game.room, navigate]);

  const inviteUrl = useMemo(() => {
    if (!game.room?.code || typeof window === 'undefined') return null;
    return `${window.location.origin}/truco/sala/${game.room.code}`;
  }, [game.room]);

  const room = game.room;
  const seats = room?.seats ?? [];
  const seatsTaken = seats.filter((seat) => seat.userId).length;
  const seatsTotal = room?.mode === '2v2' ? 4 : 2;
  const allReady = seats.filter((seat) => seat.userId).every((seat) => seat.ready);
  const canStart = Boolean(room?.youAreHost && seatsTaken === seatsTotal && allReady);

  if (!game.authReady) {
    return (
      <Layout>
        <p className="text-sm text-tuao-text-secondary">Carregando…</p>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="truco-page mx-auto w-full max-w-[900px] space-y-5 text-white" onPointerDown={game.unlockAudio}>
        <p className="flex items-center gap-2 text-sm text-tuao-text-secondary">
          <span className={`h-2.5 w-2.5 rounded-full ${game.connected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          {game.message}
        </p>
        {game.error ? <p className="text-sm text-red-400">{game.error}</p> : null}

        {!room ? (
          <div className="rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4">
            <h1 className="text-2xl font-black">Sala {code || '—'}</h1>
            <p className="mt-2 text-sm text-tuao-text-secondary">Entrando na sala…</p>
            <Link to="/truco" className="mt-4 inline-block text-sm font-semibold text-tuao-primary">
              Voltar ao lobby
            </Link>
          </div>
        ) : (
          <WaitingRoomBody
            room={room}
            seats={seats}
            inviteUrl={inviteUrl}
            canStart={canStart}
            ready={game.ready}
            busy={game.busy}
            selfId={game.user?.id ?? null}
            balance={game.user?.balance}
            onMoveSeat={game.moveSeat}
            onToggleReady={game.toggleReady}
            onStart={game.start}
            onLeave={game.leave}
            onCancelPending={game.cancelPending}
            onApprove={game.approve}
            onAskKick={setKickUserId}
            onAskClose={() => setConfirmClose(true)}
          />
        )}

        {confirmClose ? (
          <ConfirmBox
            title="Encerrar sala?"
            description="A sala será fechada para todos os jogadores."
            confirmLabel="Encerrar sala"
            onConfirm={() => {
              setConfirmClose(false);
              game.closeRoom();
            }}
            onCancel={() => setConfirmClose(false)}
          />
        ) : null}
        {kickUserId ? (
          <ConfirmBox
            title="Remover jogador?"
            description="O jogador sai da sala e o assento fica livre."
            confirmLabel="Remover"
            onConfirm={() => {
              game.kick(kickUserId);
              setKickUserId(null);
            }}
            onCancel={() => setKickUserId(null)}
          />
        ) : null}
      </div>
    </Layout>
  );
}

function WaitingRoomBody({
  room,
  seats,
  inviteUrl,
  canStart,
  ready,
  busy,
  selfId,
  balance,
  onMoveSeat,
  onToggleReady,
  onStart,
  onLeave,
  onCancelPending,
  onApprove,
  onAskKick,
  onAskClose,
}: {
  room: TrucoRoomView;
  seats: TrucoRoomSeatView[];
  inviteUrl: string | null;
  canStart: boolean;
  ready: boolean;
  busy: boolean;
  selfId: string | null;
  balance?: number;
  onMoveSeat: (seat: TrucoSeatIndex) => void;
  onToggleReady: () => void;
  onStart: () => void;
  onLeave: () => void;
  onCancelPending: () => void;
  onApprove: (userId: string, accept: boolean) => void;
  onAskKick: (userId: string) => void;
  onAskClose: () => void;
}) {
  return (
    <>
      <section className="rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4">
        <p className="text-xs font-bold uppercase tracking-wider text-tuao-primary">Sala de espera</p>
        <h1 className="mt-2 text-3xl font-black">Sala {room.code}</h1>
        <p className="mt-2 text-sm text-tuao-text-secondary">
          Modo {room.mode === '1v1' ? '1x1' : '2x2'} · {formatStakeReais(room.stakeAmount)}
          {room.pendingApproval ? ' · aguardando aprovação' : ''}
        </p>
        {inviteUrl ? <p className="mt-3 break-all text-sm font-bold text-tuao-primary">{inviteUrl}</p> : null}
      </section>

      <TrucoPrizeStrip mode={room.mode} stakeAmount={room.stakeAmount} balance={balance} />

      <ul className="grid gap-3 min-[360px]:grid-cols-1 sm:grid-cols-2">
        {seats.map((seat) => (
          <li key={seat.seat} className="flex flex-col gap-3 rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4 sm:flex-row sm:items-center">
            {seat.userId ? (
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-tuao-dark-800 text-sm font-black">
                {(seat.displayName ?? 'Jogador').slice(0, 2).toUpperCase()}
              </span>
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-full border border-dashed border-tuao-dark-600 text-xs text-tuao-text-secondary">
                {seat.seat}
              </span>
            )}
            <div className="min-w-0 flex-1 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                Assento {seat.seat}
                {room.mode === '2v2' ? (
                  <span className="rounded-full bg-tuao-dark-800 px-2 py-0.5 text-[10px]">
                    {seat.seat % 2 === 0 ? 'dupla A' : 'dupla B'}
                  </span>
                ) : null}
              </p>
              <p className="font-bold">{seat.displayName ?? 'Livre'}</p>
              {seat.userId ? (
                <p className="text-tuao-text-secondary">
                  {seat.ready ? 'Pronto' : 'Aguardando'} · {seat.connected ? 'online' : 'ausente'}
                </p>
              ) : null}
              {room.status === 'open' && seat.userId === null && room.yourSeat !== null ? (
                <button
                  type="button"
                  className="mt-2 text-sm font-semibold text-tuao-primary"
                  onClick={() => onMoveSeat(seat.seat)}
                  disabled={busy}
                >
                  Sentar aqui
                </button>
              ) : null}
              {room.youAreHost && seat.userId && !seat.isHost && room.status === 'open' ? (
                <button
                  type="button"
                  className="mt-2 text-sm font-semibold text-red-400"
                  onClick={() => onAskKick(seat.userId!)}
                >
                  Remover
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      {room.youAreHost && room.pendingRequests.length > 0 ? (
        <section className="rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4">
          <h2 className="text-lg font-black">Pedidos de entrada</h2>
          {room.pendingRequests.map((request) => (
            <p key={request.userId} className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              {request.displayName}
              <button
                type="button"
                className="rounded-lg bg-tuao-primary px-3 py-1 text-xs font-black text-tuao-dark-950"
                onClick={() => onApprove(request.userId, true)}
              >
                Aprovar
              </button>
              <button
                type="button"
                className="rounded-lg border border-tuao-dark-700 px-3 py-1 text-xs font-bold"
                onClick={() => onApprove(request.userId, false)}
              >
                Recusar
              </button>
            </p>
          ))}
        </section>
      ) : null}

      {room.yourSeat === null ? (
        <section className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
          <p className="font-bold">Aguardando aprovação do anfitrião.</p>
          <p className="text-sm text-tuao-text-secondary">
            Você ainda não está sentado. Quando o anfitrião aceitar, os controles da sala aparecem aqui.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={onCancelPending}
            className="rounded-lg border border-tuao-dark-700 bg-tuao-dark-900 px-4 py-2 text-sm font-bold"
          >
            Voltar ao lobby
          </button>
        </section>
      ) : null}

      {room.status === 'open' && room.yourSeat !== null ? (
        <div className="sticky bottom-[6.75rem] z-40 flex flex-wrap gap-3 bg-tuao-dark-950/95 py-2 lg:static lg:bg-transparent lg:py-0">
          <button
            type="button"
            disabled={busy}
            onClick={onToggleReady}
            className="rounded-lg bg-tuao-primary px-4 py-2 text-sm font-black text-tuao-dark-950 disabled:opacity-50"
          >
            {ready ? 'Cancelar pronto' : 'Estou pronto'}
          </button>
          {room.youAreHost ? (
            <button
              type="button"
              disabled={busy || !canStart}
              onClick={onStart}
              className="rounded-lg border border-tuao-primary px-4 py-2 text-sm font-bold text-tuao-primary disabled:opacity-50"
            >
              Iniciar partida
            </button>
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={onLeave}
            className="rounded-lg border border-tuao-dark-700 px-4 py-2 text-sm font-bold"
          >
            Sair
          </button>
          {room.youAreHost ? (
            <button
              type="button"
              className="rounded-lg border border-red-500/50 px-4 py-2 text-sm font-bold text-red-400"
              onClick={onAskClose}
            >
              Encerrar sala
            </button>
          ) : null}
        </div>
      ) : null}

      {room.yourSeat !== null ? <TrucoChat roomId={room.roomId} selfId={selfId} /> : null}
    </>
  );
}

function ConfirmBox({
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-sm space-y-4 rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-5">
        <h2 className="text-lg font-black">{title}</h2>
        <p className="text-sm text-tuao-text-secondary">{description}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-lg bg-tuao-primary px-4 py-2 text-sm font-black text-tuao-dark-950"
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
          <button type="button" className="rounded-lg border border-tuao-dark-700 px-4 py-2 text-sm font-bold" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
