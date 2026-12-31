import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Layout } from '../../components/layout/Layout';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../lib/utils';
import {
  STAKE_TIER_OPTIONS,
  fetchTrucoRooms,
  formatStakeReais,
  type TrucoGameMode,
  type TrucoPublicRoom,
  type TrucoStakeTier,
} from '../../services/trucoApi';
import {
  emitTrucoAck,
  getTrucoSocket,
  newTrucoActionId,
  refreshTrucoSocketAuth,
  type TrucoRoomAck,
  type TrucoRoomListAck,
} from '../../services/trucoSocket';

function ackErrorMessage(code: string, fallback: string): string {
  if (code === 'INSUFFICIENT_BALANCE') return 'Saldo insuficiente para esta entrada.';
  if (code === 'UNAUTHENTICATED') return 'Faça login para continuar.';
  if (code === 'ROOM_NOT_FOUND') return 'Sala não encontrada.';
  if (code === 'ROOM_FULL') return 'Essa sala está cheia.';
  if (code === 'ALREADY_IN_ROOM') return 'Você já está em uma sala.';
  if (code === 'TUAOBET_UNAVAILABLE') return 'ViraTruco indisponível';
  return fallback || 'Não foi possível concluir a ação.';
}

function modeLabel(mode: TrucoGameMode): string {
  return mode === '2v2' ? '2x2' : '1x1';
}

export function TrucoLobbyPage() {
  const navigate = useNavigate();
  const { isAuthenticated, user, openLoginModal } = useAuth();
  const balance = typeof user?.balance === 'number' ? user.balance : 0;

  const [unavailable, setUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [rooms, setRooms] = useState<TrucoPublicRoom[]>([]);
  const [mode, setMode] = useState<TrucoGameMode>('1v1');
  const [stakeTier, setStakeTier] = useState<TrucoStakeTier>('casual');
  const [listed, setListed] = useState(true);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const socketListAppliedRef = useRef(false);
  const authenticatedRef = useRef(isAuthenticated);
  authenticatedRef.current = isAuthenticated;

  const loadHttpRooms = useCallback(async () => {
    const listedRooms = await fetchTrucoRooms();
    if (authenticatedRef.current || socketListAppliedRef.current) return;
    setRooms(listedRooms);
  }, []);

  const loadSocketRooms = useCallback(() => {
    void emitTrucoAck<TrucoRoomListAck>('room:list', {})
      .then((ack) => {
        if (!ack.ok) {
          setError(ackErrorMessage(ack.code, ack.message));
          return;
        }
        socketListAppliedRef.current = true;
        setRooms(ack.rooms);
        setError(null);
      })
      .catch(() => {
        setError('Não foi possível atualizar a lista de salas.');
      });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setUnavailable(false);

    void fetchTrucoRooms()
      .then((listedRooms) => {
        if (cancelled) return;
        if (!authenticatedRef.current && !socketListAppliedRef.current) {
          setRooms(listedRooms);
        }
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setUnavailable(true);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      socketListAppliedRef.current = false;
      if (!unavailable) {
        void loadHttpRooms();
      }
      return;
    }
    if (unavailable) return;

    refreshTrucoSocketAuth();
    const socket = getTrucoSocket();
    const onChanged = () => loadSocketRooms();
    socket.on('connect', loadSocketRooms);
    socket.on('room:list_changed', onChanged);
    if (socket.connected) {
      loadSocketRooms();
    }

    return () => {
      socket.off('connect', loadSocketRooms);
      socket.off('room:list_changed', onChanged);
    };
  }, [isAuthenticated, unavailable, loadSocketRooms, loadHttpRooms]);

  const goToRoom = (ack: TrucoRoomAck) => {
    if (!ack.ok) {
      setError(ackErrorMessage(ack.code, ack.message));
      return;
    }
    if (ack.room.code) {
      navigate(`/truco/sala/${ack.room.code}`);
      return;
    }
    if (ack.room.pendingApproval) {
      setError('Pedido enviado. Aguarde a aprovação do anfitrião.');
      return;
    }
    setError('Sala criada, mas o código ainda não está disponível.');
  };

  const handleCreate = () => {
    if (!isAuthenticated) {
      openLoginModal();
      return;
    }
    setBusy(true);
    setError(null);
    void emitTrucoAck<TrucoRoomAck>('room:create', {
      clientActionId: newTrucoActionId('create'),
      mode,
      listed,
      stakeTier,
    })
      .then(goToRoom)
      .catch(() => setError('ViraTruco indisponível'))
      .finally(() => setBusy(false));
  };

  const handleJoinCode = () => {
    if (!isAuthenticated) {
      openLoginModal();
      return;
    }
    const trimmed = code.trim().toUpperCase();
    if (trimmed.length < 6) {
      setError('Informe o código de 6 caracteres.');
      return;
    }
    setBusy(true);
    setError(null);
    void emitTrucoAck<TrucoRoomAck>('room:join', {
      clientActionId: newTrucoActionId('join'),
      code: trimmed,
    })
      .then(goToRoom)
      .catch(() => setError('ViraTruco indisponível'))
      .finally(() => setBusy(false));
  };

  const handleJoinRoom = (room: TrucoPublicRoom) => {
    if (!isAuthenticated) {
      openLoginModal();
      return;
    }
    setBusy(true);
    setError(null);
    void emitTrucoAck<TrucoRoomAck>('room:join', {
      clientActionId: newTrucoActionId('join'),
      roomId: room.roomId,
    })
      .then(goToRoom)
      .catch(() => setError('ViraTruco indisponível'))
      .finally(() => setBusy(false));
  };

  return (
    <Layout>
      <div className="mx-auto w-full max-w-[900px] space-y-6 text-white">
        <header className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-tuao-primary">Original TuãoBet</p>
          <h1 className="text-3xl font-black tracking-tight">Truco</h1>
          <p className="text-sm text-tuao-text-secondary">
            Salas 1x1 e 2x2 com entrada em reais. Visitantes veem a lista; para jogar, entre na sua conta.
          </p>
          <nav className="flex flex-wrap gap-3 text-sm">
            <Link to="/truco/amigos" className="text-tuao-primary hover:underline">
              Amigos
            </Link>
            <Link to="/truco/ranking" className="text-tuao-primary hover:underline">
              Ranking
            </Link>
          </nav>
        </header>

        {unavailable ? (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-6 text-center">
            <p className="text-lg font-black text-amber-200">ViraTruco indisponível</p>
            <p className="mt-2 text-sm text-tuao-text-secondary">
              O cassino continua no ar. Tente o lobby de novo em instantes.
            </p>
          </div>
        ) : (
          <>
            {isAuthenticated ? (
              <p className="rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 px-4 py-3 text-sm">
                Saldo:{' '}
                <span className="font-black text-tuao-primary">
                  {balance.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                </span>
              </p>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 px-4 py-3">
                <p className="text-sm text-tuao-text-secondary">Entre para criar ou entrar em uma sala.</p>
                <button
                  type="button"
                  onClick={openLoginModal}
                  className="rounded-lg bg-tuao-primary px-4 py-2 text-sm font-black text-tuao-dark-950"
                >
                  Entrar
                </button>
              </div>
            )}

            {error ? <p className="text-sm text-red-400">{error}</p> : null}

            {isAuthenticated && (
              <section className="space-y-4 rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4">
                <h2 className="text-lg font-black">Criar sala</h2>
                <fieldset className="space-y-2">
                  <legend className="text-xs font-bold uppercase tracking-wider text-tuao-text-secondary">
                    Modo
                  </legend>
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
                        onClick={() => setMode(option.value)}
                        className={cn(
                          'rounded-lg border px-4 py-2 text-sm font-bold',
                          mode === option.value
                            ? 'border-tuao-primary bg-tuao-primary/15 text-white'
                            : 'border-tuao-dark-700 text-tuao-text-secondary hover:text-white'
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <fieldset className="space-y-2">
                  <legend className="text-xs font-bold uppercase tracking-wider text-tuao-text-secondary">
                    Entrada
                  </legend>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {STAKE_TIER_OPTIONS.map((tier) => (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => setStakeTier(tier.id)}
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm',
                          stakeTier === tier.id
                            ? 'border-tuao-primary bg-tuao-primary/15'
                            : 'border-tuao-dark-700 hover:border-tuao-dark-600'
                        )}
                      >
                        <span className="min-w-0 font-semibold">{tier.label}</span>
                        <span className="shrink-0 text-tuao-text-secondary">{formatStakeReais(tier.cents)}</span>
                      </button>
                    ))}
                  </div>
                </fieldset>
                <label className="flex items-center gap-2 text-sm text-tuao-text-secondary">
                  <input
                    type="checkbox"
                    checked={listed}
                    onChange={(e) => setListed(e.target.checked)}
                    className="h-4 w-4 accent-tuao-primary"
                  />
                  Aparecer na lista de salas
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCreate}
                  className="w-full rounded-lg bg-tuao-primary px-4 py-2.5 text-sm font-black text-tuao-dark-950 disabled:opacity-50 sm:w-auto"
                >
                  Criar sala
                </button>
              </section>
            )}

            <section className="space-y-3 rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4">
              <h2 className="text-lg font-black">Entrar com código</h2>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  maxLength={6}
                  placeholder="ABC123"
                  className="min-w-0 flex-1 rounded-lg border border-tuao-dark-700 bg-tuao-dark-950 px-3 py-2 font-mono uppercase text-white outline-none focus:border-tuao-primary"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleJoinCode}
                  className="rounded-lg bg-tuao-primary px-4 py-2 text-sm font-black text-tuao-dark-950 disabled:opacity-50"
                >
                  Entrar
                </button>
              </div>
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-black">Salas abertas</h2>
                {isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => {
                      loadSocketRooms();
                    }}
                    className="text-xs font-semibold text-tuao-text-secondary hover:text-white"
                  >
                    Atualizar
                  </button>
                )}
              </div>
              {loading ? (
                <p className="text-sm text-tuao-text-secondary">Carregando salas…</p>
              ) : rooms.length === 0 ? (
                <p className="rounded-xl border border-dashed border-tuao-dark-700 px-4 py-8 text-center text-sm text-tuao-text-secondary">
                  Nenhuma sala listada no momento.
                </p>
              ) : (
                <ul className="space-y-2">
                  {rooms.map((room) => (
                    <li
                      key={room.roomId}
                      className="flex flex-col gap-3 rounded-xl border border-tuao-dark-700 bg-tuao-dark-900 p-4 min-[480px]:flex-row min-[480px]:items-center min-[480px]:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="font-bold">{room.hostDisplayName}</p>
                        <p className="text-sm text-tuao-text-secondary">
                          {modeLabel(room.mode)} · {formatStakeReais(room.stakeAmount)} · {room.seatsTaken}/
                          {room.seatsTotal} lugares
                          {room.requiresApproval ? ' · aprovação' : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleJoinRoom(room)}
                        className="rounded-lg border border-tuao-primary px-4 py-2 text-sm font-bold text-tuao-primary hover:bg-tuao-primary/10 disabled:opacity-50"
                      >
                        Entrar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </Layout>
  );
}
