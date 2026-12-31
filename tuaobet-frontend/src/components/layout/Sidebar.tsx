import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Rocket,
  Disc,
  Bomb,
  Dices,
  LayoutGrid,
  X,
  ChevronDown,
  ChevronUp,
  Search,
  Spade,
  Club,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { TuaoLogoMark } from '../brand/TuaoLogoMark';

interface SidebarProps {
  isExpanded: boolean;
  isMobileOpen: boolean;
  closeMobile: () => void;
}

type SidebarGame = {
  name: string;
  icon: React.ElementType;
  path: string;
  maintenance?: boolean;
};

const games: SidebarGame[] = [
  { name: 'Baccarat', icon: Spade, path: '/baccarat' },
  { name: 'Truco', icon: Club, path: '/truco' },
  { name: 'Crash', icon: Rocket, path: '/crash' },
  { name: 'Double', icon: Disc, path: '/double' },
  { name: 'Mines', icon: Bomb, path: '/mines' },
  { name: 'Dice', icon: Dices, path: '/dice' },
  { name: 'Plinko', icon: LayoutGrid, path: '/plinko' },
];

export const Sidebar: React.FC<SidebarProps> = ({ isExpanded, isMobileOpen, closeMobile }) => {
  const location = useLocation();
  const [originalsOpen, setOriginalsOpen] = useState(true);
  const [drawerQuery, setDrawerQuery] = useState('');

  const filteredGames = useMemo(() => {
    const q = drawerQuery.trim().toLowerCase();
    if (!q) return games;
    return games.filter((g) => g.name.toLowerCase().includes(q) || g.path.includes(q));
  }, [drawerQuery]);

  return (
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-40 flex flex-col border-r border-tuao-dark-800 bg-[#0f1419] transition-all duration-300 lg:static',
        isExpanded ? 'w-64' : 'w-20',
        isMobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0',
        isMobileOpen && 'w-[min(100vw,360px)] sm:max-w-sm'
      )}
    >
      {/* ——— Drawer mobile (Blaze-style) ——— */}
      <div className="flex min-h-0 flex-1 flex-col lg:hidden">
        <div className="flex h-14 shrink-0 items-center justify-between px-4 pt-2">
          <Link to="/" onClick={closeMobile} className="flex items-center gap-2">
            <TuaoLogoMark className="h-8 w-8" />
            <span className="text-lg font-black lowercase tracking-tight text-white">
              tuão<span className="text-tuao-primary">bet</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={closeMobile}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-tuao-dark-800 text-tuao-text-secondary transition-colors hover:bg-tuao-dark-700 hover:text-white"
            aria-label="Fechar menu"
          >
            <X size={18} strokeWidth={2.5} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 pt-3 custom-scrollbar">
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-tuao-dark-700/80 bg-tuao-dark-950 px-3 py-2.5">
            <Search size={16} className="shrink-0 text-tuao-text-secondary" strokeWidth={2.2} />
            <input
              type="search"
              value={drawerQuery}
              onChange={(e) => setDrawerQuery(e.target.value)}
              placeholder="Procure Jogos ou Provedores"
              className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-tuao-text-secondary/80"
            />
          </div>

          <button
            type="button"
            onClick={() => setOriginalsOpen((o) => !o)}
            className="mb-2 flex w-full items-center justify-between py-2 text-left"
          >
            <span className="text-[11px] font-black uppercase tracking-wider text-tuao-text-secondary">
              Originais TuãoBet
            </span>
            {originalsOpen ? (
              <ChevronUp size={16} className="text-tuao-text-secondary" />
            ) : (
              <ChevronDown size={16} className="text-tuao-text-secondary" />
            )}
          </button>

          {originalsOpen && (
            <nav className="space-y-0.5 border-t border-tuao-dark-800/80 pt-2">
              {filteredGames.length === 0 ? (
                <p className="py-4 text-center text-xs text-tuao-text-secondary">Nenhum jogo encontrado.</p>
              ) : (
                filteredGames.map((game) => {
                  const isActive =
                    game.path === '/truco'
                      ? location.pathname === '/truco' || location.pathname.startsWith('/truco/')
                      : location.pathname === game.path;
                  return (
                    <Link
                      key={game.path}
                      to={game.path}
                      onClick={closeMobile}
                      className={cn(
                        'flex items-center gap-3 rounded-lg px-2 py-3 transition-colors',
                        isActive ? 'bg-white/[0.06] text-white' : 'text-tuao-text-secondary hover:bg-white/[0.04] hover:text-white'
                      )}
                    >
                      <game.icon size={20} className="shrink-0 text-tuao-text-secondary" strokeWidth={2} />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{game.name}</span>
                      {game.maintenance && (
                        <span className="shrink-0 rounded-full border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300">
                          Manutenção
                        </span>
                      )}
                    </Link>
                  );
                })
              )}
            </nav>
          )}
        </div>
      </div>

      {/* ——— Sidebar desktop ——— */}
      <div className="hidden min-h-0 flex-1 flex-col lg:flex">
        <div className="flex-1 overflow-y-auto py-4 custom-scrollbar">
          <div className="mb-2 px-4">
            <p
              className={cn(
                'text-xs font-bold uppercase tracking-wider text-tuao-text-secondary transition-opacity',
                !isExpanded && !isMobileOpen && 'opacity-0'
              )}
            >
              Jogos Originais
            </p>
          </div>

          <nav className="space-y-1 px-2">
            {games.map((game) => {
              const isActive =
                game.path === '/truco'
                  ? location.pathname === '/truco' || location.pathname.startsWith('/truco/')
                  : location.pathname === game.path;
              return (
                <Link
                  key={game.path}
                  to={game.path}
                  onClick={closeMobile}
                  className={cn(
                    'group relative flex items-center gap-3 rounded-lg px-3 py-3 transition-all',
                    isActive
                      ? 'border border-tuao-dark-700 bg-tuao-dark-800 text-white shadow-sm'
                      : 'text-tuao-text-secondary hover:bg-tuao-dark-800 hover:text-white'
                  )}
                >
                  <game.icon
                    size={20}
                    className={cn(
                      'transition-colors',
                      isActive ? 'text-tuao-primary' : 'group-hover:text-white'
                    )}
                  />

                  <span
                    className={cn(
                      'whitespace-nowrap font-medium transition-all duration-200',
                      !isExpanded && !isMobileOpen ? 'w-0 overflow-hidden opacity-0' : 'opacity-100'
                    )}
                  >
                    {game.name}
                  </span>

                  {game.maintenance && (isExpanded || isMobileOpen) && (
                    <span className="ml-auto shrink-0 rounded-full border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300">
                      Manutenção
                    </span>
                  )}

                  {!isExpanded && !isMobileOpen && (
                    <div className="pointer-events-none absolute left-full z-50 ml-2 whitespace-nowrap rounded border border-tuao-dark-700 bg-tuao-dark-800 px-2 py-1 text-xs text-white opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
                      {game.maintenance ? `${game.name} · manutenção` : game.name}
                    </div>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
    </aside>
  );
};
