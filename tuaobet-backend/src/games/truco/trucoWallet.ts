import { Prisma, UserStatus } from '@prisma/client';

import { prisma } from '../../lib/prisma';
import { creditPayout } from '../../services/ledger';
import { applyLoss, applyWin, applyWager, reverseWager } from '../../services/userProgress';
import {
  isTrucoStakeCents,
  prizeEachCents,
  rakeCents as expectedRakeCents,
  reaisFromCents,
  type TrucoMode,
} from './trucoMoney';

export class TrucoWalletError extends Error {
  code: 'INSUFFICIENT_BALANCE' | 'ACCOUNT_BLOCKED' | 'ALREADY_RESERVED' | 'NOT_RESERVED' | 'ALREADY_SETTLED' | 'INVALID';

  constructor(code: TrucoWalletError['code'], message?: string) {
    super(message ?? code);
    this.name = 'TrucoWalletError';
    this.code = code;
  }
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function modeFromHoldCount(count: number): TrucoMode {
  if (count === 2) return '1v1';
  if (count === 4) return '2v2';
  throw new TrucoWalletError('NOT_RESERVED');
}

function modeFromWinners(count: number): TrucoMode {
  if (count === 1) return '1v1';
  if (count === 2) return '2v2';
  throw new TrucoWalletError('INVALID');
}

async function userBalance(userId: string, tx: Prisma.TransactionClient = prisma): Promise<number> {
  const u = await tx.user.findUnique({ where: { id: userId }, select: { balance: true } });
  return u?.balance ?? 0;
}

function validateHeldRoom(heldHolds: { amountCents: number }[]): void {
  if (heldHolds.length !== 2 && heldHolds.length !== 4) {
    throw new TrucoWalletError('NOT_RESERVED');
  }
  const stake = heldHolds[0]!.amountCents;
  if (!heldHolds.every((h) => h.amountCents === stake)) {
    throw new TrucoWalletError('INVALID');
  }
}

function assertWinnersUnique(winners: string[]): void {
  if (new Set(winners).size !== winners.length) {
    throw new TrucoWalletError('INVALID');
  }
}

function sameWinners(left: unknown, right: string[]): boolean {
  if (!Array.isArray(left) || left.length !== right.length) {
    return false;
  }
  const a = [...left].map(String).sort();
  const b = [...right].sort();
  return a.every((id, index) => id === b[index]);
}

async function writeLedger(
  tx: Prisma.TransactionClient,
  userId: string,
  type: string,
  amount: number,
  description: string,
): Promise<void> {
  await tx.transaction.create({
    data: { userId, type, amount, description },
  });
}

export async function reserveStake(input: {
  userId: string;
  amountCents: number;
  roomId: string;
  idempotencyKey: string;
}): Promise<{ balance: number }> {
  const { userId, amountCents, roomId, idempotencyKey } = input;
  if (!userId || !roomId || !idempotencyKey || !isTrucoStakeCents(amountCents)) {
    throw new TrucoWalletError('INVALID');
  }

  const reais = reaisFromCents(amountCents);

  return prisma.$transaction(async (tx) => {
    const byKey = await tx.trucoHold.findUnique({ where: { idempotencyKey } });
    if (byKey) {
      if (byKey.userId !== userId || byKey.amountCents !== amountCents) {
        throw new TrucoWalletError('ALREADY_RESERVED');
      }
      if (byKey.status === 'released' || byKey.status === 'settled' || byKey.status === 'refunded') {
        throw new TrucoWalletError('ALREADY_RESERVED');
      }
      if (byKey.status === 'held' || byKey.status === 'captured') {
        return { balance: await userBalance(userId, tx) };
      }
      throw new TrucoWalletError('INVALID');
    }

    const existingHeld = await tx.trucoHold.findFirst({
      where: { userId, roomId, status: 'held' },
    });
    if (existingHeld) {
      return { balance: await userBalance(userId, tx) };
    }

    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { status: true, balance: true },
    });
    if (!user) throw new TrucoWalletError('INVALID');
    if (user.status !== UserStatus.ACTIVE) {
      throw new TrucoWalletError('ACCOUNT_BLOCKED');
    }

    const updated = await tx.user.updateMany({
      where: { id: userId, status: UserStatus.ACTIVE, balance: { gte: reais } },
      data: { balance: { decrement: reais } },
    });
    if (updated.count !== 1) {
      throw new TrucoWalletError('INSUFFICIENT_BALANCE');
    }

    try {
      await tx.trucoHold.create({
        data: {
          userId,
          roomId,
          amountCents,
          status: 'held',
          idempotencyKey,
        },
      });
      await writeLedger(tx, userId, 'truco_reserve', reais, `Truco — reserva sala ${roomId}`);
    } catch (error) {
      if (isUniqueViolation(error)) {
        await tx.user.update({
          where: { id: userId },
          data: { balance: { increment: reais } },
        });
        const racedHeld = await tx.trucoHold.findFirst({
          where: { userId, roomId, status: 'held' },
        });
        if (racedHeld) {
          return { balance: await userBalance(userId, tx) };
        }
        throw new TrucoWalletError('ALREADY_RESERVED');
      }
      throw error;
    }

    return { balance: await userBalance(userId, tx) };
  });
}

export async function releaseStake(input: {
  userId: string;
  roomId: string;
  idempotencyKey: string;
}): Promise<{ balance: number }> {
  const { userId, roomId, idempotencyKey } = input;
  if (!userId || !roomId || !idempotencyKey) {
    throw new TrucoWalletError('INVALID');
  }

  return prisma.$transaction(async (tx) => {
    const byReleaseKey = await tx.trucoHold.findUnique({
      where: { releaseIdempotencyKey: idempotencyKey },
    });
    if (byReleaseKey) {
      if (byReleaseKey.userId !== userId || byReleaseKey.roomId !== roomId) {
        throw new TrucoWalletError('INVALID');
      }
      return { balance: await userBalance(userId, tx) };
    }

    const claimed = await tx.trucoHold.updateMany({
      where: { userId, roomId, status: 'held' },
      data: { status: 'released', releaseIdempotencyKey: idempotencyKey },
    });
    if (claimed.count === 0) {
      const racedRelease = await tx.trucoHold.findUnique({
        where: { releaseIdempotencyKey: idempotencyKey },
      });
      if (racedRelease) {
        return { balance: await userBalance(userId, tx) };
      }
      const stillHeld = await tx.trucoHold.findFirst({
        where: { userId, roomId, status: 'held' },
      });
      if (!stillHeld) {
        return { balance: await userBalance(userId, tx) };
      }
      throw new TrucoWalletError('NOT_RESERVED');
    }

    const releasedHold = await tx.trucoHold.findUniqueOrThrow({
      where: { releaseIdempotencyKey: idempotencyKey },
    });
    const reais = reaisFromCents(releasedHold.amountCents);

    await tx.user.update({
      where: { id: userId },
      data: { balance: { increment: reais } },
    });
    await writeLedger(tx, userId, 'truco_release', reais, `Truco — liberação reserva sala ${roomId}`);

    return { balance: await userBalance(userId, tx) };
  });
}

export async function captureRoom(input: {
  matchId: string;
  roomId: string;
  idempotencyKey: string;
}): Promise<void> {
  const { matchId, roomId, idempotencyKey } = input;
  if (!matchId || !roomId || !idempotencyKey) {
    throw new TrucoWalletError('INVALID');
  }

  await prisma.$transaction(async (tx) => {
    const settlement = await tx.trucoSettlement.findUnique({ where: { matchId } });
    if (settlement) {
      throw new TrucoWalletError('ALREADY_SETTLED');
    }

    const matchHolds = await tx.trucoHold.findMany({ where: { matchId } });
    if (matchHolds.some((hold) => hold.status === 'settled' || hold.status === 'refunded')) {
      throw new TrucoWalletError('ALREADY_SETTLED');
    }
    if (matchHolds.length > 0 && matchHolds.every((hold) => hold.status === 'captured')) {
      return;
    }
    if (matchHolds.length > 0) {
      throw new TrucoWalletError('ALREADY_SETTLED');
    }

    const heldHolds = await tx.trucoHold.findMany({
      where: { roomId, status: 'held' },
    });
    validateHeldRoom(heldHolds);

    for (const hold of heldHolds) {
      const amount = reaisFromCents(hold.amountCents);
      const bet = await tx.bet.create({
        data: {
          game: 'truco',
          amount,
          result: 'pending',
          userId: hold.userId,
        },
      });
      await applyWager(tx, hold.userId, amount);
      const updated = await tx.trucoHold.updateMany({
        where: { id: hold.id, status: 'held' },
        data: { status: 'captured', matchId, betId: bet.id },
      });
      if (updated.count !== 1) {
        throw new TrucoWalletError('NOT_RESERVED');
      }
      await writeLedger(tx, hold.userId, 'truco_capture', amount, `Truco — captura ${matchId}`);
    }
  });
}

async function runSettleTransaction(
  matchId: string,
  winners: string[],
  potCents: number,
  rakeCents: number,
  idempotencyKey: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.trucoSettlement.findUnique({ where: { matchId } });
    if (existing) {
      const payload = existing.payload as { idempotencyKey?: string; winners?: unknown; refunded?: boolean };
      if (payload.refunded) {
        throw new TrucoWalletError('ALREADY_SETTLED');
      }
      if (sameWinners(payload.winners, winners)) {
        return;
      }
      throw new TrucoWalletError('ALREADY_SETTLED');
    }

    const holds = await tx.trucoHold.findMany({
      where: { matchId, status: 'captured' },
    });
    if (holds.length === 0) {
      throw new TrucoWalletError('NOT_RESERVED');
    }

    assertWinnersUnique(winners);

    const participantIds = new Set(holds.map((h) => h.userId));
    for (const winnerId of winners) {
      if (!participantIds.has(winnerId)) {
        throw new TrucoWalletError('INVALID');
      }
    }

    const modeFromHolds = modeFromHoldCount(holds.length);
    const modeFromWinnerCount = modeFromWinners(winners.length);
    if (modeFromHolds !== modeFromWinnerCount) {
      throw new TrucoWalletError('INVALID');
    }

    const sumCents = holds.reduce((s, h) => s + h.amountCents, 0);
    if (sumCents !== potCents) {
      throw new TrucoWalletError('INVALID');
    }
    if (rakeCents !== expectedRakeCents(potCents)) {
      throw new TrucoWalletError('INVALID');
    }

    const prizeCents = prizeEachCents(potCents, rakeCents, modeFromHolds);
    const prizeReais = reaisFromCents(prizeCents);
    const roomId = holds[0]!.roomId;
    const winnerSet = new Set(winners);

    for (const hold of holds) {
      if (!hold.betId) {
        throw new TrucoWalletError('INVALID');
      }
      const stake = reaisFromCents(hold.amountCents);
      const bet = await tx.bet.findUnique({ where: { id: hold.betId } });
      if (!bet || bet.userId !== hold.userId || bet.result !== 'pending') {
        throw new TrucoWalletError('INVALID');
      }

      if (winnerSet.has(hold.userId)) {
        await creditPayout(hold.userId, prizeReais, `Truco — vitória ${matchId}`, tx);
        await tx.bet.update({
          where: { id: bet.id },
          data: { result: 'win', payout: prizeReais, multiplier: prizeReais / stake },
        });
        await applyWin(tx, hold.userId, stake, prizeReais);
        await writeLedger(
          tx,
          hold.userId,
          'truco_rake',
          reaisFromCents(rakeCents / winners.length),
          `Truco — taxa ${matchId}`,
        );
      } else {
        await tx.bet.update({
          where: { id: bet.id },
          data: { result: 'loss', payout: 0, multiplier: 0 },
        });
        await applyLoss(tx, hold.userId, stake);
      }
    }

    await tx.trucoHold.updateMany({
      where: { matchId, status: 'captured' },
      data: { status: 'settled' },
    });

    await tx.trucoSettlement.create({
      data: {
        matchId,
        roomId,
        potCents,
        rakeCents,
        payload: { idempotencyKey, winners },
      },
    });
  });
}

export async function settleMatch(input: {
  matchId: string;
  winners: string[];
  potCents: number;
  rakeCents: number;
  idempotencyKey: string;
}): Promise<void> {
  const { matchId, winners, potCents, rakeCents, idempotencyKey } = input;
  if (!matchId || !idempotencyKey || winners.length === 0) {
    throw new TrucoWalletError('INVALID');
  }
  assertWinnersUnique(winners);

  try {
    await runSettleTransaction(matchId, winners, potCents, rakeCents, idempotencyKey);
  } catch (error) {
    if (error instanceof TrucoWalletError) throw error;
    if (isUniqueViolation(error)) {
      const existing = await prisma.trucoSettlement.findUnique({ where: { matchId } });
      const payload = existing?.payload as { winners?: unknown; refunded?: boolean } | undefined;
      if (existing && !payload?.refunded && sameWinners(payload?.winners, winners)) {
        return;
      }
      throw new TrucoWalletError('ALREADY_SETTLED');
    }
    throw error;
  }
}

async function runRefundTransaction(matchId: string, idempotencyKey: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const settlement = await tx.trucoSettlement.findUnique({ where: { matchId } });
    if (settlement) {
      const payload = settlement.payload as { idempotencyKey?: string; refunded?: boolean };
      if (payload.idempotencyKey === idempotencyKey && payload.refunded) {
        return;
      }
      if (payload.refunded) {
        throw new TrucoWalletError('ALREADY_SETTLED');
      }
    }

    const holds = await tx.trucoHold.findMany({
      where: { matchId, status: { in: ['captured', 'settled'] } },
    });
    if (holds.length === 0) {
      throw new TrucoWalletError('NOT_RESERVED');
    }
    if (holds.some((h) => h.status === 'settled')) {
      throw new TrucoWalletError('ALREADY_SETTLED');
    }

    for (const hold of holds) {
      const stake = reaisFromCents(hold.amountCents);
      await tx.user.update({
        where: { id: hold.userId },
        data: { balance: { increment: stake } },
      });
      await writeLedger(tx, hold.userId, 'truco_refund', stake, `Truco — reembolso ${matchId}`);
      await reverseWager(tx, hold.userId, stake);
      if (hold.betId) {
        await tx.bet.updateMany({
          where: { id: hold.betId, userId: hold.userId, result: 'pending' },
          data: { result: 'cancelled', payout: 0, multiplier: null },
        });
      }
    }

    await tx.trucoHold.updateMany({
      where: { matchId },
      data: { status: 'refunded' },
    });

    if (settlement) {
      await tx.trucoSettlement.update({
        where: { matchId },
        data: {
          payload: {
            ...(settlement.payload as object),
            idempotencyKey,
            refunded: true,
          },
        },
      });
    } else {
      const roomId = holds[0]!.roomId;
      const potCents = holds.reduce((s, h) => s + h.amountCents, 0);
      await tx.trucoSettlement.create({
        data: {
          matchId,
          roomId,
          potCents,
          rakeCents: 0,
          payload: { idempotencyKey, refunded: true },
        },
      });
    }
  });
}

export async function refundMatch(input: { matchId: string; idempotencyKey: string }): Promise<void> {
  const { matchId, idempotencyKey } = input;
  if (!matchId || !idempotencyKey) {
    throw new TrucoWalletError('INVALID');
  }

  try {
    await runRefundTransaction(matchId, idempotencyKey);
  } catch (error) {
    if (error instanceof TrucoWalletError) throw error;
    if (isUniqueViolation(error)) {
      throw new TrucoWalletError('ALREADY_SETTLED');
    }
    throw error;
  }
}