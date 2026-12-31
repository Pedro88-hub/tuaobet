import { Request, Response } from 'express';
import { UserStatus } from '@prisma/client';

import { prisma } from '../lib/prisma';
import {
  TrucoWalletError,
  captureRoom,
  refundMatch,
  releaseStake,
  reserveStake,
  settleMatch,
} from '../games/truco/trucoWallet';

const userSelect = { id: true, username: true, status: true } as const;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function invalidBody(res: Response) {
  return res.status(409).json({ code: 'INVALID' });
}

async function handleWallet(res: Response, fn: () => Promise<unknown>) {
  try {
    const result = await fn();
    if (result !== undefined && result !== null && typeof result === 'object') {
      return res.status(200).json(result);
    }
    return res.status(200).json({ ok: true });
  } catch (error) {
    if (error instanceof TrucoWalletError) {
      return res.status(409).json({ code: error.code });
    }
    throw error;
  }
}

export async function reserve(req: Request, res: Response) {
  const { userId, amountCents, roomId, idempotencyKey } = req.body ?? {};
  if (
    !isNonEmptyString(userId) ||
    !isNonEmptyString(roomId) ||
    !isNonEmptyString(idempotencyKey) ||
    typeof amountCents !== 'number' ||
    !Number.isInteger(amountCents)
  ) {
    return invalidBody(res);
  }
  return handleWallet(res, () => reserveStake({ userId, amountCents, roomId, idempotencyKey }));
}

export async function release(req: Request, res: Response) {
  const { userId, roomId, idempotencyKey } = req.body ?? {};
  if (!isNonEmptyString(userId) || !isNonEmptyString(roomId) || !isNonEmptyString(idempotencyKey)) {
    return invalidBody(res);
  }
  return handleWallet(res, () => releaseStake({ userId, roomId, idempotencyKey }));
}

export async function capture(req: Request, res: Response) {
  const { matchId, roomId, idempotencyKey } = req.body ?? {};
  if (!isNonEmptyString(matchId) || !isNonEmptyString(roomId) || !isNonEmptyString(idempotencyKey)) {
    return invalidBody(res);
  }
  return handleWallet(res, () => captureRoom({ matchId, roomId, idempotencyKey }));
}

export async function settle(req: Request, res: Response) {
  const { matchId, winners, potCents, rakeCents, idempotencyKey } = req.body ?? {};
  if (
    !isNonEmptyString(matchId) ||
    !isNonEmptyString(idempotencyKey) ||
    !Array.isArray(winners) ||
    winners.length === 0 ||
    !winners.every(isNonEmptyString) ||
    typeof potCents !== 'number' ||
    !Number.isInteger(potCents) ||
    typeof rakeCents !== 'number' ||
    !Number.isInteger(rakeCents)
  ) {
    return invalidBody(res);
  }
  return handleWallet(res, () =>
    settleMatch({ matchId, winners, potCents, rakeCents, idempotencyKey }),
  );
}

export async function refundMatchHandler(req: Request, res: Response) {
  const { matchId, idempotencyKey } = req.body ?? {};
  if (!isNonEmptyString(matchId) || !isNonEmptyString(idempotencyKey)) {
    return invalidBody(res);
  }
  return handleWallet(res, () => refundMatch({ matchId, idempotencyKey }));
}

export async function getUserById(req: Request, res: Response) {
  const { id } = req.params;
  if (!isNonEmptyString(id)) {
    return invalidBody(res);
  }
  const user = await prisma.user.findUnique({
    where: { id },
    select: userSelect,
  });
  if (!user) {
    return res.status(404).json({ code: 'INVALID' });
  }
  return res.status(200).json(user);
}

export async function searchUsersByUsername(req: Request, res: Response) {
  const username = req.query.username;
  if (typeof username !== 'string' || username.trim().length === 0) {
    return invalidBody(res);
  }
  const users = await prisma.user.findMany({
    where: {
      status: UserStatus.ACTIVE,
      username: { contains: username.trim(), mode: 'insensitive' },
    },
    select: userSelect,
    take: 10,
    orderBy: { username: 'asc' },
  });
  return res.status(200).json(users);
}