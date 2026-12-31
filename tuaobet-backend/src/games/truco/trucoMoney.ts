export const TRUCO_STAKE_CENTS = [100, 250, 500, 1000, 2500, 5000] as const;
export type TrucoMode = '1v1' | '2v2';

export function isTrucoStakeCents(value: number): boolean {
  return (TRUCO_STAKE_CENTS as readonly number[]).includes(value);
}

export function potCents(stakeCents: number, mode: TrucoMode): number {
  if (!isTrucoStakeCents(stakeCents)) throw new Error('INVALID');
  return stakeCents * (mode === '1v1' ? 2 : 4);
}

export function rakeCents(pot: number): number {
  if (!Number.isInteger(pot) || pot <= 0 || pot % 20 !== 0) throw new Error('INVALID');
  return pot / 20;
}

export function prizeEachCents(pot: number, rake: number, mode: TrucoMode): number {
  const winners = mode === '1v1' ? 1 : 2;
  const rest = pot - rake;
  if (rest % winners !== 0) throw new Error('INVALID');
  return rest / winners;
}

export function reaisFromCents(cents: number): number {
  return cents / 100;
}

export function centsFromReais(reais: number): number {
  return Math.round(reais * 100);
}