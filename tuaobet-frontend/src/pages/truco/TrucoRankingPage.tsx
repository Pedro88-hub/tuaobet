import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../../components/layout/Layout';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../lib/utils';
import {
  TrucoHttpError,
  fetchTrucoRanking,
  type TrucoGameMode,
  type TrucoRankingIndividualRow,
  type TrucoRankingTeamRow,
} from '../../services/trucoApi';

function isTeamRow(row: TrucoRankingIndividualRow | TrucoRankingTeamRow): row is TrucoRankingTeamRow {
  return 'teamId' in row;
}

function rankingError(err: unknown): string {
  if (err instanceof TrucoHttpError) {
    if (err.code === 'UNAUTHENTICATED') return 'Faça login para continuar.';
    if (err.code === 'TUAOBET_UNAVAILABLE') return 'ViraTruco indisponível';
    return err.message;
  }
  return 'Não foi possível carregar o ranking.';
}

export function TrucoRankingPage() {
  const { isAuthenticated, openLoginModal } = useAuth();
  const [mode, setMode] = useState<TrucoGameMode>('1v1');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [rows, setRows] = useState<Array<TrucoRankingIndividualRow | TrucoRankingTeamRow>>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (nextMode: TrucoGameMode, nextPage: number) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchTrucoRanking(nextMode, nextPage);
      setRows(data.ranking);
      setTotalPages(data.totalPages);
      setPage(data.page);
    } catch (err) {
      setError(rankingError(err));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setRows([]);
      return;
    }
    void load(mode, page);
  }, [isAuthenticated, mode, page, load]);

  const switchMode = (next: TrucoGameMode) => {
    setMode(next);
    setPage(1);
  };

  return (
    <Layout>
      <div className="mx-auto w-full min-w-0 max-w-[900px] space-y-6 text-white">
        <header className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-tuao-primary">Truco</p>
          <h1 className="text-3xl font-black tracking-tight">Ranking</h1>
          <p className="text-sm text-tuao-text-secondary">
            Elo separado por modalidade. O ranking 1x1 não mistura resultados de duplas.
          </p>
          <Link to="/truco" className="inline-block text-sm font-semibold text-tuao-primary hover:underline">
            Voltar ao lobby
          </Link>
        </header>

        {!isAuthenticated ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 px-4 py-3">
            <p className="text-sm text-tuao-text-secondary">Entre para ver o ranking.</p>
            <button
              type="button"
              onClick={openLoginModal}
              className="rounded-lg bg-tuao-primary px-4 py-2 text-sm font-black text-tuao-dark-950"
            >
              Entrar
            </button>
          </div>
        ) : (
          <>
            <section className="space-y-4 rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { value: '1v1' as const, label: '1x1' },
                    { value: '2v2' as const, label: '2x2' },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => switchMode(option.value)}
                    className={cn(
                      'rounded-lg border px-4 py-2 text-sm font-bold',
                      mode === option.value
                        ? 'border-tuao-primary bg-tuao-primary/15 text-white'
                        : 'border-tuao-dark-700 text-tuao-text-secondary hover:text-white',
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </section>

            {error ? <p className="text-sm text-red-400">{error}</p> : null}
            {loading ? <p className="text-sm text-tuao-text-secondary">Carregando ranking…</p> : null}

            {!loading && rows.length === 0 && !error ? (
              <p className="rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 px-4 py-6 text-sm text-tuao-text-secondary">
                Ainda não há partidas ranqueadas nesta modalidade.
              </p>
            ) : null}

            <ol className="flex flex-col gap-3">
              {rows.map((row) => (
                <li
                  key={isTeamRow(row) ? row.teamId : row.userId}
                  className="flex flex-col gap-3 rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4 min-[360px]:flex-row min-[360px]:items-center"
                >
                  <span className="w-8 text-lg font-black text-tuao-primary">{row.position}</span>
                  {isTeamRow(row) ? (
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-bold">
                        {row.members.map((member) => `@${member.username}`).join(' · ')}
                      </p>
                      <p className="text-2xl font-black">{row.rating}</p>
                      <p className="text-sm text-tuao-text-secondary">
                        {row.wins} vitórias · {row.losses} derrotas · {row.matchesPlayed} partidas
                      </p>
                    </div>
                  ) : (
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-bold">@{row.username}</p>
                      <p className="text-2xl font-black">{row.rating}</p>
                      <p className="text-sm text-tuao-text-secondary">
                        {row.wins} vitórias · {row.losses} derrotas · {row.matchesPlayed} partidas
                      </p>
                    </div>
                  )}
                </li>
              ))}
            </ol>

            {totalPages > 1 ? (
              <div className="flex items-center justify-between gap-3 text-sm">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  className="rounded-lg border border-tuao-dark-700 px-3 py-2 font-bold disabled:opacity-40"
                >
                  Anterior
                </button>
                <span className="text-tuao-text-secondary">
                  Página {page} de {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((current) => current + 1)}
                  className="rounded-lg border border-tuao-dark-700 px-3 py-2 font-bold disabled:opacity-40"
                >
                  Próxima
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </Layout>
  );
}
