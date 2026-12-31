import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Layout } from '../../components/layout/Layout';
import { TrucoChat } from '../../components/games/truco/TrucoChat';
import { TrucoPrizeStrip, TrucoTable } from '../../components/games/truco/TrucoTable';
import { useTrucoGame } from './useTrucoGame';

export function TrucoMatchPage() {
  const { id } = useParams();
  const matchId = id ?? '';
  const navigate = useNavigate();
  const game = useTrucoGame({ matchId });

  useEffect(() => {
    if (!game.room) return;
    if (game.room.status === 'open' && game.room.code && (game.closingMatch || game.view?.phase === 'match_complete')) {
      navigate(`/truco/sala/${game.room.code}`, { replace: true });
    }
  }, [game.closingMatch, game.room, game.view?.phase, navigate]);

  const mode = game.room?.mode ?? game.view?.mode ?? game.session?.mode;
  const stakeAmount = game.room?.stakeAmount ?? game.session?.stakeAmount;
  const roomId = game.roomId;

  if (!game.authReady) {
    return (
      <Layout>
        <p className="text-sm text-tuao-text-secondary">Carregando…</p>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="truco-page mx-auto w-full max-w-[1100px] space-y-4 text-white" onPointerDown={game.unlockAudio}>
        <p className="flex items-center gap-2 text-sm text-tuao-text-secondary">
          <span className={`h-2.5 w-2.5 rounded-full ${game.connected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          {game.message}
        </p>
        {game.error && game.view?.phase !== 'match_complete' && !game.closingMatch ? (
          <p className="text-sm text-red-400">{game.error}</p>
        ) : null}

        {mode && typeof stakeAmount === 'number' ? (
          <TrucoPrizeStrip mode={mode} stakeAmount={stakeAmount} balance={game.user?.balance} />
        ) : null}

        {game.view ? (
          <>
            <TrucoTable
              room={game.room}
              view={game.view}
              timer={game.timer}
              now={game.now}
              cues={game.cues}
              onPlay={game.playCard}
              onCover={game.coverCard}
              onRaise={(kind) => {
                if (kind === 'call') game.callRaise();
                else game.respondRaise(kind);
              }}
              onDecide={game.decideEleven}
            />
            {game.view.phase === 'match_complete' || game.closingMatch ? (
              <Link to="/truco" className="inline-block text-sm font-semibold text-tuao-primary">
                Voltar ao lobby
              </Link>
            ) : null}
          </>
        ) : (
          <div className="rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4">
            <h1 className="text-2xl font-black">Mesa</h1>
            <p className="mt-2 text-sm text-tuao-text-secondary">
              {game.closingMatch ? 'Partida encerrada.' : 'Sincronizando a partida…'}
            </p>
            <Link to="/truco" className="mt-4 inline-block text-sm font-semibold text-tuao-primary">
              Voltar ao lobby
            </Link>
          </div>
        )}

        {roomId ? <TrucoChat roomId={roomId} selfId={game.user?.id ?? null} /> : null}
      </div>
    </Layout>
  );
}
