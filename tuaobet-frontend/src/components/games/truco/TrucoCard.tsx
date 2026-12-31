import { isManilhaRank, trucoCardFaceUrl, trucoCardName, TRUCO_CARD_BACK_URL } from './trucoAssets';

export function TrucoCard({
  rank,
  suit,
  covered = false,
  hidden = false,
  selected = false,
  manilhaViraRank,
  dealing = false,
  played = false,
  reveal = false,
  manilhaPulse = false,
  compact = false,
  delayMs = 0,
  onClick,
  disabled,
}: {
  rank?: string;
  suit?: string;
  covered?: boolean;
  hidden?: boolean;
  selected?: boolean;
  manilhaViraRank?: string;
  dealing?: boolean;
  played?: boolean;
  reveal?: boolean;
  manilhaPulse?: boolean;
  compact?: boolean;
  delayMs?: number;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const faceDown = Boolean(hidden || covered || !rank || !suit);
  const label = faceDown || !rank || !suit ? 'Carta coberta' : trucoCardName(rank, suit);
  const manilha = Boolean(!faceDown && rank && manilhaViraRank && isManilhaRank(rank, manilhaViraRank));
  const src = faceDown || !rank || !suit ? TRUCO_CARD_BACK_URL : trucoCardFaceUrl(rank, suit);
  const className = [
    'truco-card',
    compact ? 'truco-card-compact' : '',
    dealing ? 'truco-deal' : '',
    played ? 'truco-play' : '',
    reveal ? 'truco-reveal' : '',
    manilha && manilhaPulse ? 'truco-manilha' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const style = delayMs ? { animationDelay: `${delayMs}ms` } : undefined;

  if (!onClick) {
    return (
      <span className={className} data-manilha={manilha} data-selected={selected} aria-label={label} style={style}>
        <img src={src} alt={label} />
      </span>
    );
  }

  return (
    <button
      type="button"
      className={className}
      data-manilha={manilha}
      data-selected={selected}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={label}
      style={style}
    >
      <img src={src} alt="" />
    </button>
  );
}
