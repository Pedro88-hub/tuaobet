import acceptWav from '../../../assets/truco/audio/accept.wav';
import dealWav from '../../../assets/truco/audio/deal.wav';
import defeatWav from '../../../assets/truco/audio/defeat.wav';
import dozeWav from '../../../assets/truco/audio/doze.wav';
import notifyWav from '../../../assets/truco/audio/notify.wav';
import noveWav from '../../../assets/truco/audio/nove.wav';
import playWav from '../../../assets/truco/audio/play.wav';
import refuseWav from '../../../assets/truco/audio/refuse.wav';
import seisWav from '../../../assets/truco/audio/seis.wav';
import shuffleWav from '../../../assets/truco/audio/shuffle.wav';
import trucoWav from '../../../assets/truco/audio/truco.wav';
import victoryWav from '../../../assets/truco/audio/victory.wav';

const cardModules = import.meta.glob<string>('../../../assets/truco/cards/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
});

const RANKS = ['4', '5', '6', '7', 'Q', 'J', 'K', 'A', '2', '3'] as const;
const SUIT_LABELS: Record<string, string> = {
  diamonds: 'ouros',
  spades: 'espadas',
  hearts: 'copas',
  clubs: 'paus',
};

function fileUrl(fileName: string): string {
  const needle = `/${fileName}`;
  for (const [path, url] of Object.entries(cardModules)) {
    if (path.replace(/\\/g, '/').endsWith(needle)) return url;
  }
  return '';
}

export const TRUCO_CARD_BACK_URL = fileUrl('back.svg');

export function trucoCardFaceUrl(rank: string, suit: string): string {
  return fileUrl(`${rank}-${suit}.svg`) || TRUCO_CARD_BACK_URL;
}

export function trucoSuitLabel(suit: string): string {
  return SUIT_LABELS[suit] ?? suit;
}

export function trucoCardName(rank: string, suit: string, covered = false): string {
  if (covered) return 'Carta coberta';
  return `${rank} de ${trucoSuitLabel(suit)}`;
}

export function manilhaRankFromVira(viraRank: string): string | null {
  const index = RANKS.indexOf(viraRank as (typeof RANKS)[number]);
  if (index < 0) return null;
  return RANKS[(index + 1) % RANKS.length] ?? null;
}

export function isManilhaRank(rank: string, viraRank: string): boolean {
  return manilhaRankFromVira(viraRank) === rank;
}

export type TrucoSoundId =
  | 'shuffle'
  | 'deal'
  | 'play'
  | 'truco'
  | 'seis'
  | 'nove'
  | 'doze'
  | 'accept'
  | 'refuse'
  | 'victory'
  | 'defeat'
  | 'notify';

const SOUND_URLS: Record<TrucoSoundId, string> = {
  shuffle: shuffleWav,
  deal: dealWav,
  play: playWav,
  truco: trucoWav,
  seis: seisWav,
  nove: noveWav,
  doze: dozeWav,
  accept: acceptWav,
  refuse: refuseWav,
  victory: victoryWav,
  defeat: defeatWav,
  notify: notifyWav,
};

let soundsUnlocked = false;

export function unlockTrucoSounds(): void {
  soundsUnlocked = true;
}

export function playTrucoSound(id: TrucoSoundId): void {
  if (!soundsUnlocked) return;
  const url = SOUND_URLS[id];
  if (!url) return;
  const audio = new Audio(url);
  audio.volume = 0.4;
  void audio.play().catch(() => undefined);
}
