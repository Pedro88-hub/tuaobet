import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Layout } from '../../components/layout/Layout';
import { readTrucoSession } from '../../components/games/truco/trucoLogic';
import { useAuth } from '../../context/AuthContext';
import {
  TrucoHttpError,
  acceptTrucoFriendRequest,
  acceptTrucoInvite,
  declineTrucoFriendRequest,
  declineTrucoInvite,
  fetchTrucoFriendRequests,
  fetchTrucoFriends,
  fetchTrucoInvites,
  removeTrucoFriend,
  searchTrucoUsers,
  sendTrucoFriendRequest,
  sendTrucoInvite,
  type TrucoFriend,
  type TrucoFriendRequest,
  type TrucoFriendRelationship,
  type TrucoInvite,
  type TrucoPresence,
  type TrucoSearchHit,
} from '../../services/trucoApi';

const PRESENCE_LABEL: Record<TrucoPresence, string> = {
  online: 'Online',
  in_match: 'Em partida',
  in_room: 'Em sala',
  offline: 'Offline',
};

const RELATIONSHIP_LABEL: Record<TrucoFriendRelationship, string> = {
  none: 'Nenhum',
  outgoing: 'Pedido enviado',
  incoming: 'Pedido recebido',
  friends: 'Amigos',
  blocked: 'Bloqueado',
};

function actionError(err: unknown): string {
  if (err instanceof TrucoHttpError) {
    if (err.code === 'UNAUTHENTICATED') return 'Faça login para continuar.';
    if (err.code === 'TUAOBET_UNAVAILABLE') return 'ViraTruco indisponível';
    return err.message;
  }
  return 'Não foi possível concluir a ação.';
}

function presenceOf(value: string | undefined): TrucoPresence {
  if (value === 'online' || value === 'in_match' || value === 'in_room' || value === 'offline') {
    return value;
  }
  return 'offline';
}

export function TrucoFriendsPage() {
  const navigate = useNavigate();
  const { isAuthenticated, openLoginModal } = useAuth();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TrucoSearchHit[]>([]);
  const [friends, setFriends] = useState<TrucoFriend[]>([]);
  const [requests, setRequests] = useState<TrucoFriendRequest[]>([]);
  const [invites, setInvites] = useState<TrucoInvite[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const [friendsRes, requestsRes, invitesRes] = await Promise.all([
      fetchTrucoFriends(),
      fetchTrucoFriendRequests(),
      fetchTrucoInvites(),
    ]);
    setFriends(friendsRes);
    setRequests(requestsRes);
    setInvites(invitesRes);
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setFriends([]);
      setRequests([]);
      setInvites([]);
      setResults([]);
      return;
    }
    let cancelled = false;
    setError(null);
    void reload()
      .catch((err) => {
        if (!cancelled) setError(actionError(err));
      });
    const timer = window.setInterval(() => {
      void reload().catch(() => undefined);
    }, 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isAuthenticated, reload]);

  const run = async (fn: () => Promise<void>, okMessage: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(okMessage);
      await reload();
      if (query.trim().length >= 2) {
        setResults(await searchTrucoUsers(query));
      }
    } catch (err) {
      setError(actionError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSearch = () => {
    if (!isAuthenticated) {
      openLoginModal();
      return;
    }
    const term = query.trim();
    if (term.length < 2 || term.length > 20) {
      setError('A pesquisa precisa ter entre 2 e 20 caracteres.');
      return;
    }
    setBusy(true);
    setError(null);
    void searchTrucoUsers(term)
      .then(setResults)
      .catch((err) => setError(actionError(err)))
      .finally(() => setBusy(false));
  };

  const handleInvite = (userId: string) => {
    const session = readTrucoSession();
    if (!session?.roomId) {
      setError('Entre em uma sala primeiro para convidar um amigo.');
      setNotice(null);
      return;
    }
    void run(() => sendTrucoInvite(session.roomId, userId), 'Convite enviado.');
  };

  const handleAcceptInvite = (inviteId: string) => {
    void (async () => {
      setBusy(true);
      setError(null);
      try {
        const result = await acceptTrucoInvite(inviteId);
        if (!result.code) {
          setError('Convite aceito, mas o código da sala não está disponível.');
          return;
        }
        navigate(`/truco/sala/${result.code}`);
      } catch (err) {
        setError(actionError(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <Layout>
      <div className="mx-auto w-full min-w-0 max-w-[900px] space-y-6 text-white">
        <header className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-tuao-primary">Truco</p>
          <h1 className="text-3xl font-black tracking-tight">Amigos</h1>
          <p className="text-sm text-tuao-text-secondary">
            Busque pelo username da TuãoBet. Pedidos, presença e convites para sala.
          </p>
          <Link to="/truco" className="inline-block text-sm font-semibold text-tuao-primary hover:underline">
            Voltar ao lobby
          </Link>
        </header>

        {!isAuthenticated ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 px-4 py-3">
            <p className="text-sm text-tuao-text-secondary">Entre para ver amigos, pedidos e convites.</p>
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
            {error ? <p className="text-sm text-red-400">{error}</p> : null}
            {notice ? <p className="text-sm text-tuao-primary">{notice}</p> : null}

            <section className="space-y-4 rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4">
              <h2 className="text-lg font-black">Convites de sala</h2>
              {invites.length === 0 ? (
                <p className="text-sm text-tuao-text-secondary">Nenhum convite pendente.</p>
              ) : (
                <ul className="grid gap-3">
                  {invites.map((invite) => (
                    <li
                      key={invite.id}
                      className="flex flex-col gap-3 rounded-lg border border-tuao-dark-700 bg-tuao-dark-950 p-3 text-sm min-[360px]:flex-row min-[360px]:items-center"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold">{invite.inviter.username}</span>
                        {' '}convidou você para uma sala {invite.mode === '2v2' ? '2x2' : '1x1'}.
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAcceptInvite(invite.id)}
                          className="rounded-lg bg-tuao-primary px-3 py-2 text-sm font-black text-tuao-dark-950 disabled:opacity-50"
                        >
                          Aceitar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void run(() => declineTrucoInvite(invite.id), 'Convite recusado.')
                          }
                          className="rounded-lg border border-tuao-dark-700 px-3 py-2 text-sm font-bold text-tuao-text-secondary hover:text-white disabled:opacity-50"
                        >
                          Recusar
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-4 rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4">
              <h2 className="text-lg font-black">Pesquisar jogadores</h2>
              <div className="flex flex-col gap-3 min-[360px]:flex-row min-[360px]:items-end">
                <label className="min-w-0 flex-1 text-sm">
                  <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-tuao-text-secondary">
                    Username TuãoBet
                  </span>
                  <input
                    className="w-full rounded-lg border border-tuao-dark-700 bg-tuao-dark-950 px-3 py-2 text-sm text-white outline-none placeholder:text-tuao-text-secondary/70"
                    value={query}
                    maxLength={20}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="username"
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') handleSearch();
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSearch}
                  className="shrink-0 rounded-lg bg-tuao-primary px-4 py-2 text-sm font-black text-tuao-dark-950 disabled:opacity-50"
                >
                  Buscar
                </button>
              </div>
              <ul className="grid gap-3">
                {results.map((hit) => (
                  <li
                    key={hit.id}
                    className="flex flex-col gap-3 rounded-lg border border-tuao-dark-700 bg-tuao-dark-950 p-3 text-sm min-[360px]:flex-row min-[360px]:items-center"
                  >
                    <span className="min-w-0 flex-1 font-semibold">@{hit.username}</span>
                    {hit.relationship === 'none' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void run(() => sendTrucoFriendRequest(hit.username), 'Pedido enviado.')
                        }
                        className="rounded-lg border border-tuao-dark-700 px-3 py-2 text-sm font-bold hover:text-white disabled:opacity-50"
                      >
                        Adicionar
                      </button>
                    ) : (
                      <span className="text-tuao-text-secondary">{RELATIONSHIP_LABEL[hit.relationship]}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            <section className="space-y-4 rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4">
              <h2 className="text-lg font-black">Pedidos</h2>
              {requests.length === 0 ? (
                <p className="text-sm text-tuao-text-secondary">Nenhum pedido pendente.</p>
              ) : (
                <ul className="grid gap-3">
                  {requests.map((request) => (
                    <li
                      key={request.id}
                      className="flex flex-col gap-3 rounded-lg border border-tuao-dark-700 bg-tuao-dark-950 p-3 text-sm min-[360px]:flex-row min-[360px]:items-center"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold">@{request.person.username}</span>
                        <span className="text-tuao-text-secondary">
                          {' '}
                          · {request.direction === 'incoming' ? 'recebido' : 'enviado'}
                        </span>
                      </span>
                      {request.direction === 'incoming' ? (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void run(
                                () => acceptTrucoFriendRequest(request.id),
                                'Amizade aceita.',
                              )
                            }
                            className="rounded-lg bg-tuao-primary px-3 py-2 text-sm font-black text-tuao-dark-950 disabled:opacity-50"
                          >
                            Aceitar
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void run(
                                () => declineTrucoFriendRequest(request.id),
                                'Pedido recusado.',
                              )
                            }
                            className="rounded-lg border border-tuao-dark-700 px-3 py-2 text-sm font-bold text-tuao-text-secondary hover:text-white disabled:opacity-50"
                          >
                            Recusar
                          </button>
                        </div>
                      ) : (
                        <span className="text-tuao-text-secondary">Aguardando resposta</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-4 rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4">
              <h2 className="text-lg font-black">Amigos</h2>
              {friends.length === 0 ? (
                <p className="text-sm text-tuao-text-secondary">Sua lista ainda está vazia.</p>
              ) : (
                <ul className="grid gap-3">
                  {friends.map((friend) => {
                    const presence = presenceOf(friend.presence);
                    return (
                      <li
                        key={friend.id}
                        className="flex flex-col gap-3 rounded-lg border border-tuao-dark-700 bg-tuao-dark-950 p-3 text-sm min-[360px]:flex-row min-[360px]:items-center"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="font-semibold">@{friend.username}</span>
                          <span className="mt-1 block text-tuao-text-secondary">
                            {PRESENCE_LABEL[presence]}
                            {friend.connections > 1 ? ` · ${friend.connections} dispositivos` : ''}
                          </span>
                        </span>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleInvite(friend.id)}
                            className="rounded-lg border border-tuao-dark-700 px-3 py-2 text-sm font-bold hover:text-white disabled:opacity-50"
                          >
                            Convidar
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void run(() => removeTrucoFriend(friend.id), 'Amizade removida.')
                            }
                            className="rounded-lg border border-tuao-dark-700 px-3 py-2 text-sm font-bold text-red-300 hover:text-red-200 disabled:opacity-50"
                          >
                            Remover
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </Layout>
  );
}
