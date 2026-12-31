import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';

import { PrismaClient, UserStatus } from '@prisma/client';
import dotenv from 'dotenv';

import type { TrucoWalletError as TrucoWalletErrorType } from './trucoWallet';

dotenv.config();

let TrucoWalletError: typeof TrucoWalletErrorType;
let reserveStake: typeof import('./trucoWallet').reserveStake;
let releaseStake: typeof import('./trucoWallet').releaseStake;
let captureRoom: typeof import('./trucoWallet').captureRoom;
let settleMatch: typeof import('./trucoWallet').settleMatch;
let refundMatch: typeof import('./trucoWallet').refundMatch;

const testDatabaseUrl = process.env.TRUCO_TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error('Wallet tests require TRUCO_TEST_DATABASE_URL or DATABASE_URL');
}
const prisma = new PrismaClient({ datasources: { db: { url: testDatabaseUrl } } });

const testMatchIds: string[] = [];

before(async () => {
  if (testDatabaseUrl) process.env.DATABASE_URL = testDatabaseUrl;
  const mod = await import('./trucoWallet');
  TrucoWalletError = mod.TrucoWalletError;
  reserveStake = mod.reserveStake;
  releaseStake = mod.releaseStake;
  captureRoom = mod.captureRoom;
  settleMatch = mod.settleMatch;
  refundMatch = mod.refundMatch;
});

after(async () => {
  if (!prisma) return;
  if (testMatchIds.length > 0) {
    await prisma.trucoSettlement.deleteMany({ where: { matchId: { in: testMatchIds } } });
    await prisma.trucoHold.deleteMany({ where: { matchId: { in: testMatchIds } } });
  }
  await prisma.$disconnect();
});

function trackMatch(matchId: string): string {
  testMatchIds.push(matchId);
  return matchId;
}

function assertWalletError(
  fn: () => Promise<unknown>,
  code: TrucoWalletErrorType['code'],
): Promise<void> {
  return assert.rejects(fn, (err: unknown) => {
    assert.ok(err instanceof TrucoWalletError);
    assert.equal(err.code, code);
    return true;
  });
}

async function seedUser(input: { balance: number; status?: UserStatus }): Promise<{ id: string }> {
  const suffix = randomUUID();
  const user = await prisma!.user.create({
    data: {
      email: `truco-${suffix}@example.test`,
      username: `truco-${suffix}`,
      password: 'test-only',
      balance: input.balance,
      status: input.status ?? 'ACTIVE',
    },
    select: { id: true },
  });
  return user;
}

async function deleteUsers(...ids: string[]): Promise<void> {
  await prisma!.user.deleteMany({ where: { id: { in: ids } } });
}

describe('truco wallet', () => {
  test('reserve reduz saldo e impede segundo jogo com o mesmo real', async () => {
    const user = await seedUser({ balance: 10, status: 'ACTIVE' });
    try {
      await reserveStake({ userId: user.id, amountCents: 1000, roomId: 'room-a', idempotencyKey: 'r1' });
      const after = await prisma!.user.findUniqueOrThrow({ where: { id: user.id } });
      assert.equal(after.balance, 0);
      const reserveTx = await prisma!.transaction.findMany({ where: { userId: user.id } });
      assert.equal(reserveTx.length, 1);
      assert.equal(reserveTx[0]?.type, 'truco_reserve');
      assert.equal(reserveTx[0]?.amount, 10);
      await assertWalletError(
        () => reserveStake({ userId: user.id, amountCents: 100, roomId: 'room-b', idempotencyKey: 'r2' }),
        'INSUFFICIENT_BALANCE',
      );
    } finally {
      await deleteUsers(user.id);
    }
  });

  test('release devolve a reserva', async () => {
    const user = await seedUser({ balance: 10, status: 'ACTIVE' });
    try {
      await reserveStake({ userId: user.id, amountCents: 1000, roomId: 'room-a', idempotencyKey: 'r1' });
      await releaseStake({ userId: user.id, roomId: 'room-a', idempotencyKey: 'rel1' });
      const after = await prisma!.user.findUniqueOrThrow({ where: { id: user.id } });
      assert.equal(after.balance, 10);
      const releaseTx = await prisma!.transaction.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'asc' },
      });
      assert.equal(releaseTx.at(-1)?.type, 'truco_release');
      assert.notEqual(releaseTx.at(-1)?.type, 'win');
    } finally {
      await deleteUsers(user.id);
    }
  });

  test('settle 1x1 paga 19 e nao paga duas vezes', async () => {
    const a = await seedUser({ balance: 10, status: 'ACTIVE' });
    const b = await seedUser({ balance: 10, status: 'ACTIVE' });
    const matchId = trackMatch(`match-1-${randomUUID()}`);
    const roomId = `room-a-${randomUUID()}`;
    try {
      await reserveStake({ userId: a.id, amountCents: 1000, roomId, idempotencyKey: `ra-${randomUUID()}` });
      await reserveStake({ userId: b.id, amountCents: 1000, roomId, idempotencyKey: `rb-${randomUUID()}` });
      await captureRoom({ matchId, roomId, idempotencyKey: `cap1-${randomUUID()}` });
      await settleMatch({ matchId, winners: [a.id], potCents: 2000, rakeCents: 100, idempotencyKey: 'set1' });
      await settleMatch({ matchId, winners: [a.id], potCents: 2000, rakeCents: 100, idempotencyKey: 'set1' });
      const winner = await prisma!.user.findUniqueOrThrow({ where: { id: a.id } });
      const loser = await prisma!.user.findUniqueOrThrow({ where: { id: b.id } });
      assert.equal(winner.balance, 19);
      assert.equal(loser.balance, 0);
      const winnerTx = await prisma!.transaction.findMany({ where: { userId: a.id } });
      assert.ok(winnerTx.some((row) => row.type === 'truco_capture' && row.amount === 10));
      assert.ok(winnerTx.some((row) => row.type === 'win' && row.amount === 19));
      assert.ok(winnerTx.some((row) => row.type === 'truco_rake' && row.amount === 1));
    } finally {
      await deleteUsers(a.id, b.id);
    }
  });

  test('conta suspensa nao reserva', async () => {
    const user = await seedUser({ balance: 10, status: 'SUSPENDED' });
    try {
      await assertWalletError(
        () => reserveStake({ userId: user.id, amountCents: 100, roomId: 'room-a', idempotencyKey: 'r1' }),
        'ACCOUNT_BLOCKED',
      );
    } finally {
      await deleteUsers(user.id);
    }
  });

  test('conta banida nao reserva', async () => {
    const user = await seedUser({ balance: 10, status: 'BANNED' });
    try {
      await assertWalletError(
        () => reserveStake({ userId: user.id, amountCents: 100, roomId: 'room-a', idempotencyKey: 'r1' }),
        'ACCOUNT_BLOCKED',
      );
    } finally {
      await deleteUsers(user.id);
    }
  });

  test('mesma idempotencyKey na reserva devolve o mesmo saldo sem debitar de novo', async () => {
    const user = await seedUser({ balance: 10, status: 'ACTIVE' });
    const key = `idem-${randomUUID()}`;
    try {
      const first = await reserveStake({
        userId: user.id,
        amountCents: 1000,
        roomId: `room-${randomUUID()}`,
        idempotencyKey: key,
      });
      const second = await reserveStake({
        userId: user.id,
        amountCents: 1000,
        roomId: `room-${randomUUID()}`,
        idempotencyKey: key,
      });
      assert.equal(first.balance, 0);
      assert.equal(second.balance, 0);
      const after = await prisma!.user.findUniqueOrThrow({ where: { id: user.id } });
      assert.equal(after.balance, 0);
      assert.equal(await prisma!.trucoHold.count({ where: { idempotencyKey: key } }), 1);
    } finally {
      await deleteUsers(user.id);
    }
  });

  test('capture sem holds held falha NOT_RESERVED', async () => {
    const user = await seedUser({ balance: 10, status: 'ACTIVE' });
    const roomId = `room-${randomUUID()}`;
    const matchId = trackMatch(`match-empty-${randomUUID()}`);
    try {
      await reserveStake({ userId: user.id, amountCents: 1000, roomId, idempotencyKey: `r-${randomUUID()}` });
      await releaseStake({ userId: user.id, roomId, idempotencyKey: `rel-${randomUUID()}` });
      await assertWalletError(
        () => captureRoom({ matchId, roomId, idempotencyKey: `cap-${randomUUID()}` }),
        'NOT_RESERVED',
      );
    } finally {
      await deleteUsers(user.id);
    }
  });

  test('refundMatch restaura os dois saldos', async () => {
    const a = await seedUser({ balance: 10, status: 'ACTIVE' });
    const b = await seedUser({ balance: 10, status: 'ACTIVE' });
    const roomId = `room-${randomUUID()}`;
    const matchId = trackMatch(`match-refund-${randomUUID()}`);
    try {
      await reserveStake({ userId: a.id, amountCents: 1000, roomId, idempotencyKey: `ra-${randomUUID()}` });
      await reserveStake({ userId: b.id, amountCents: 1000, roomId, idempotencyKey: `rb-${randomUUID()}` });
      await captureRoom({ matchId, roomId, idempotencyKey: `cap-${randomUUID()}` });
      await refundMatch({ matchId, idempotencyKey: `ref-${randomUUID()}` });
      const wa = await prisma!.user.findUniqueOrThrow({ where: { id: a.id } });
      const wb = await prisma!.user.findUniqueOrThrow({ where: { id: b.id } });
      assert.equal(wa.balance, 10);
      assert.equal(wb.balance, 10);
      const bets = await prisma!.bet.findMany({ where: { userId: { in: [a.id, b.id] }, game: 'truco' } });
      assert.equal(bets.length, 2);
      assert.ok(bets.every((bet) => bet.result === 'cancelled'));
      const refundTx = await prisma!.transaction.findMany({ where: { userId: a.id } });
      assert.ok(refundTx.some((row) => row.type === 'truco_refund' && row.amount === 10));
      assert.equal(refundTx.some((row) => row.type === 'win'), false);
    } finally {
      await deleteUsers(a.id, b.id);
    }
  });

  test('reserve release reserve release na mesma sala restaura saldo inicial', async () => {
    const user = await seedUser({ balance: 10, status: 'ACTIVE' });
    const roomId = `room-${randomUUID()}`;
    try {
      await reserveStake({ userId: user.id, amountCents: 1000, roomId, idempotencyKey: `r1-${randomUUID()}` });
      await releaseStake({ userId: user.id, roomId, idempotencyKey: `rel1-${randomUUID()}` });
      await reserveStake({ userId: user.id, amountCents: 1000, roomId, idempotencyKey: `r2-${randomUUID()}` });
      await releaseStake({ userId: user.id, roomId, idempotencyKey: `rel2-${randomUUID()}` });
      const after = await prisma!.user.findUniqueOrThrow({ where: { id: user.id } });
      assert.equal(after.balance, 10);
    } finally {
      await deleteUsers(user.id);
    }
  });

  test('idempotencyKey de reserva ja liberada nao pode reservar de novo', async () => {
    const user = await seedUser({ balance: 10, status: 'ACTIVE' });
    const roomId = `room-${randomUUID()}`;
    const key = `key-${randomUUID()}`;
    try {
      await reserveStake({ userId: user.id, amountCents: 1000, roomId, idempotencyKey: key });
      await releaseStake({ userId: user.id, roomId, idempotencyKey: `rel-${randomUUID()}` });
      await assertWalletError(
        () => reserveStake({ userId: user.id, amountCents: 1000, roomId, idempotencyKey: key }),
        'ALREADY_RESERVED',
      );
    } finally {
      await deleteUsers(user.id);
    }
  });

  test('release nao altera idempotencyKey da reserva', async () => {
    const user = await seedUser({ balance: 10, status: 'ACTIVE' });
    const roomId = `room-${randomUUID()}`;
    const reserveKey = `reserve-key-${randomUUID()}`;
    const releaseKey = `release-key-${randomUUID()}`;
    try {
      await reserveStake({ userId: user.id, amountCents: 1000, roomId, idempotencyKey: reserveKey });
      await releaseStake({ userId: user.id, roomId, idempotencyKey: releaseKey });
      const hold = await prisma!.trucoHold.findFirstOrThrow({
        where: { userId: user.id, roomId, idempotencyKey: reserveKey },
      });
      assert.equal(hold.idempotencyKey, reserveKey);
      assert.equal(hold.status, 'released');
      assert.equal(hold.releaseIdempotencyKey, releaseKey);
      await releaseStake({ userId: user.id, roomId, idempotencyKey: releaseKey });
      const after = await prisma!.user.findUniqueOrThrow({ where: { id: user.id } });
      assert.equal(after.balance, 10);
    } finally {
      await deleteUsers(user.id);
    }
  });

  test('capture apos settle no mesmo roomId inicia nova partida', async () => {
    const a = await seedUser({ balance: 20, status: 'ACTIVE' });
    const b = await seedUser({ balance: 20, status: 'ACTIVE' });
    const roomId = `room-reuse-${randomUUID()}`;
    const match1 = trackMatch(`match-r1-${randomUUID()}`);
    const match2 = trackMatch(`match-r2-${randomUUID()}`);
    try {
      await reserveStake({ userId: a.id, amountCents: 1000, roomId, idempotencyKey: `a1-${randomUUID()}` });
      await reserveStake({ userId: b.id, amountCents: 1000, roomId, idempotencyKey: `b1-${randomUUID()}` });
      await captureRoom({ matchId: match1, roomId, idempotencyKey: `cap1-${randomUUID()}` });
      await settleMatch({
        matchId: match1,
        winners: [a.id],
        potCents: 2000,
        rakeCents: 100,
        idempotencyKey: `set1-${randomUUID()}`,
      });

      await reserveStake({ userId: a.id, amountCents: 1000, roomId, idempotencyKey: `a2-${randomUUID()}` });
      await reserveStake({ userId: b.id, amountCents: 1000, roomId, idempotencyKey: `b2-${randomUUID()}` });
      await captureRoom({ matchId: match2, roomId, idempotencyKey: `cap2-${randomUUID()}` });

      const held = await prisma!.trucoHold.count({ where: { matchId: match2, status: 'captured' } });
      assert.equal(held, 2);
    } finally {
      await deleteUsers(a.id, b.id);
    }
  });

  test('retry de leave com release key antiga apos rejoin nao reembolsa hold novo', async () => {
    const user = await seedUser({ balance: 10, status: 'ACTIVE' });
    const roomId = `room-${randomUUID()}`;
    const oldReleaseKey = `rel-old-${randomUUID()}`;
    try {
      await reserveStake({ userId: user.id, amountCents: 1000, roomId, idempotencyKey: `r1-${randomUUID()}` });
      await releaseStake({ userId: user.id, roomId, idempotencyKey: oldReleaseKey });
      await reserveStake({ userId: user.id, amountCents: 1000, roomId, idempotencyKey: `r2-${randomUUID()}` });
      await releaseStake({ userId: user.id, roomId, idempotencyKey: oldReleaseKey });
      const after = await prisma!.user.findUniqueOrThrow({ where: { id: user.id } });
      assert.equal(after.balance, 0);
      const activeHeld = await prisma!.trucoHold.findFirst({
        where: { userId: user.id, roomId, status: 'held' },
      });
      assert.ok(activeHeld);
    } finally {
      await deleteUsers(user.id);
    }
  });

  test('release concorrente nao credita saldo duas vezes', async () => {
    const user = await seedUser({ balance: 10, status: 'ACTIVE' });
    const roomId = `room-${randomUUID()}`;
    try {
      await reserveStake({ userId: user.id, amountCents: 1000, roomId, idempotencyKey: `r-${randomUUID()}` });
      const [r1, r2] = await Promise.allSettled([
        releaseStake({ userId: user.id, roomId, idempotencyKey: `rel-a-${randomUUID()}` }),
        releaseStake({ userId: user.id, roomId, idempotencyKey: `rel-b-${randomUUID()}` }),
      ]);
      assert.equal(r1.status, 'fulfilled');
      assert.equal(r2.status, 'fulfilled');
      const after = await prisma!.user.findUniqueOrThrow({ where: { id: user.id } });
      assert.equal(after.balance, 10);
    } finally {
      await deleteUsers(user.id);
    }
  });

  test('settle rejeita vencedores duplicados', async () => {
    const a = await seedUser({ balance: 10, status: 'ACTIVE' });
    const b = await seedUser({ balance: 10, status: 'ACTIVE' });
    const c = await seedUser({ balance: 10, status: 'ACTIVE' });
    const d = await seedUser({ balance: 10, status: 'ACTIVE' });
    const roomId = `room-${randomUUID()}`;
    const matchId = trackMatch(`match-dup-winners-${randomUUID()}`);
    try {
      for (const u of [a, b, c, d]) {
        await reserveStake({
          userId: u.id,
          amountCents: 1000,
          roomId,
          idempotencyKey: `r-${u.id}-${randomUUID()}`,
        });
      }
      await captureRoom({ matchId, roomId, idempotencyKey: `cap-${randomUUID()}` });
      await assertWalletError(
        () =>
          settleMatch({
            matchId,
            winners: [a.id, a.id],
            potCents: 4000,
            rakeCents: 200,
            idempotencyKey: `set-${randomUUID()}`,
          }),
        'INVALID',
      );
    } finally {
      await deleteUsers(a.id, b.id, c.id, d.id);
    }
  });

  test('capture com apenas 1 hold falha NOT_RESERVED', async () => {
    const user = await seedUser({ balance: 10, status: 'ACTIVE' });
    const roomId = `room-${randomUUID()}`;
    const matchId = trackMatch(`match-one-${randomUUID()}`);
    try {
      await reserveStake({ userId: user.id, amountCents: 1000, roomId, idempotencyKey: `r-${randomUUID()}` });
      await assertWalletError(
        () => captureRoom({ matchId, roomId, idempotencyKey: `cap-${randomUUID()}` }),
        'NOT_RESERVED',
      );
    } finally {
      await deleteUsers(user.id);
    }
  });

  test('settle rejeita vencedor fora dos holds capturados', async () => {
    const a = await seedUser({ balance: 10, status: 'ACTIVE' });
    const b = await seedUser({ balance: 10, status: 'ACTIVE' });
    const outsider = await seedUser({ balance: 10, status: 'ACTIVE' });
    const roomId = `room-${randomUUID()}`;
    const matchId = trackMatch(`match-invalid-winner-${randomUUID()}`);
    try {
      await reserveStake({ userId: a.id, amountCents: 1000, roomId, idempotencyKey: `ra-${randomUUID()}` });
      await reserveStake({ userId: b.id, amountCents: 1000, roomId, idempotencyKey: `rb-${randomUUID()}` });
      await captureRoom({ matchId, roomId, idempotencyKey: `cap-${randomUUID()}` });
      await assertWalletError(
        () =>
          settleMatch({
            matchId,
            winners: [outsider.id],
            potCents: 2000,
            rakeCents: 100,
            idempotencyKey: `set-${randomUUID()}`,
          }),
        'INVALID',
      );
    } finally {
      await deleteUsers(a.id, b.id, outsider.id);
    }
  });

  test('duas partidas sequenciais para o mesmo usuario liquidam a aposta correta', async () => {
    const u = await seedUser({ balance: 20, status: 'ACTIVE' });
    const o1 = await seedUser({ balance: 10, status: 'ACTIVE' });
    const o2 = await seedUser({ balance: 10, status: 'ACTIVE' });
    const room1 = `room-m1-${randomUUID()}`;
    const room2 = `room-m2-${randomUUID()}`;
    const match1 = trackMatch(`match-seq-1-${randomUUID()}`);
    const match2 = trackMatch(`match-seq-2-${randomUUID()}`);
    try {
      await reserveStake({ userId: u.id, amountCents: 1000, roomId: room1, idempotencyKey: `u1-${randomUUID()}` });
      await reserveStake({ userId: o1.id, amountCents: 1000, roomId: room1, idempotencyKey: `o1-${randomUUID()}` });
      await captureRoom({ matchId: match1, roomId: room1, idempotencyKey: `cap1-${randomUUID()}` });
      await settleMatch({
        matchId: match1,
        winners: [u.id],
        potCents: 2000,
        rakeCents: 100,
        idempotencyKey: `set1-${randomUUID()}`,
      });

      await reserveStake({ userId: u.id, amountCents: 1000, roomId: room2, idempotencyKey: `u2-${randomUUID()}` });
      await reserveStake({ userId: o2.id, amountCents: 1000, roomId: room2, idempotencyKey: `o2-${randomUUID()}` });
      await captureRoom({ matchId: match2, roomId: room2, idempotencyKey: `cap2-${randomUUID()}` });
      await settleMatch({
        matchId: match2,
        winners: [o2.id],
        potCents: 2000,
        rakeCents: 100,
        idempotencyKey: `set2-${randomUUID()}`,
      });

      const holdsM1 = await prisma!.trucoHold.findMany({
        where: { matchId: match1 },
        include: { bet: true },
      });
      const holdsM2 = await prisma!.trucoHold.findMany({
        where: { matchId: match2 },
        include: { bet: true },
      });
      assert.equal(holdsM1.length, 2);
      assert.equal(holdsM2.length, 2);

      const uHoldM1 = holdsM1.find((h) => h.userId === u.id)!;
      const o1HoldM1 = holdsM1.find((h) => h.userId === o1.id)!;
      const uHoldM2 = holdsM2.find((h) => h.userId === u.id)!;
      const o2HoldM2 = holdsM2.find((h) => h.userId === o2.id)!;

      assert.equal(uHoldM1.bet!.result, 'win');
      assert.equal(o1HoldM1.bet!.result, 'loss');
      assert.equal(uHoldM2.bet!.result, 'loss');
      assert.equal(o2HoldM2.bet!.result, 'win');
      assert.notEqual(uHoldM1.betId, uHoldM2.betId);

      const walletU = await prisma!.user.findUniqueOrThrow({ where: { id: u.id } });
      const walletO2 = await prisma!.user.findUniqueOrThrow({ where: { id: o2.id } });
      assert.equal(walletU.balance, 19);
      assert.equal(walletO2.balance, 19);
    } finally {
      await deleteUsers(u.id, o1.id, o2.id);
    }
  });

  test('settle 2x2 com stake 1000 credita 19 a cada vencedor', async () => {
    const users = await Promise.all([
      seedUser({ balance: 10, status: 'ACTIVE' }),
      seedUser({ balance: 10, status: 'ACTIVE' }),
      seedUser({ balance: 10, status: 'ACTIVE' }),
      seedUser({ balance: 10, status: 'ACTIVE' }),
    ]);
    const roomId = `room-2x2-${randomUUID()}`;
    const matchId = trackMatch(`match-2x2-${randomUUID()}`);
    const [w1, w2, l1, l2] = users;
    try {
      for (const u of users) {
        await reserveStake({
          userId: u.id,
          amountCents: 1000,
          roomId,
          idempotencyKey: `r-${u.id}-${randomUUID()}`,
        });
      }
      await captureRoom({ matchId, roomId, idempotencyKey: `cap-${randomUUID()}` });
      await settleMatch({
        matchId,
        winners: [w1.id, w2.id],
        potCents: 4000,
        rakeCents: 200,
        idempotencyKey: `set-${randomUUID()}`,
      });
      const bw1 = await prisma!.user.findUniqueOrThrow({ where: { id: w1.id } });
      const bw2 = await prisma!.user.findUniqueOrThrow({ where: { id: w2.id } });
      const bl1 = await prisma!.user.findUniqueOrThrow({ where: { id: l1.id } });
      const bl2 = await prisma!.user.findUniqueOrThrow({ where: { id: l2.id } });
      assert.equal(bw1.balance, 19);
      assert.equal(bw2.balance, 19);
      assert.equal(bl1.balance, 0);
      assert.equal(bl2.balance, 0);
    } finally {
      await deleteUsers(...users.map((u) => u.id));
    }
  });

  test('capture apos settle recusa o mesmo matchId e nao captura holds novos', async () => {
    const a = await seedUser({ balance: 20, status: 'ACTIVE' });
    const b = await seedUser({ balance: 20, status: 'ACTIVE' });
    const roomId = `room-recap-${randomUUID()}`;
    const matchId = trackMatch(`match-recap-${randomUUID()}`);
    try {
      await reserveStake({ userId: a.id, amountCents: 1000, roomId, idempotencyKey: `a1-${randomUUID()}` });
      await reserveStake({ userId: b.id, amountCents: 1000, roomId, idempotencyKey: `b1-${randomUUID()}` });
      await captureRoom({ matchId, roomId, idempotencyKey: `cap-${randomUUID()}` });
      await settleMatch({
        matchId,
        winners: [a.id],
        potCents: 2000,
        rakeCents: 100,
        idempotencyKey: `set-${randomUUID()}`,
      });
      await reserveStake({ userId: a.id, amountCents: 1000, roomId, idempotencyKey: `a2-${randomUUID()}` });
      await reserveStake({ userId: b.id, amountCents: 1000, roomId, idempotencyKey: `b2-${randomUUID()}` });
      await assertWalletError(
        () => captureRoom({ matchId, roomId, idempotencyKey: `cap-retry-${randomUUID()}` }),
        'ALREADY_SETTLED',
      );
      const stillHeld = await prisma!.trucoHold.count({ where: { roomId, status: 'held' } });
      assert.equal(stillHeld, 2);
    } finally {
      await deleteUsers(a.id, b.id);
    }
  });

  test('settle existente so e sucesso se os vencedores forem os mesmos', async () => {
    const a = await seedUser({ balance: 10, status: 'ACTIVE' });
    const b = await seedUser({ balance: 10, status: 'ACTIVE' });
    const roomId = `room-win-${randomUUID()}`;
    const matchId = trackMatch(`match-win-${randomUUID()}`);
    try {
      await reserveStake({ userId: a.id, amountCents: 1000, roomId, idempotencyKey: `ra-${randomUUID()}` });
      await reserveStake({ userId: b.id, amountCents: 1000, roomId, idempotencyKey: `rb-${randomUUID()}` });
      await captureRoom({ matchId, roomId, idempotencyKey: `cap-${randomUUID()}` });
      await settleMatch({ matchId, winners: [a.id], potCents: 2000, rakeCents: 100, idempotencyKey: 'set-same' });
      await settleMatch({ matchId, winners: [a.id], potCents: 2000, rakeCents: 100, idempotencyKey: 'set-same' });
      await assertWalletError(
        () => settleMatch({ matchId, winners: [b.id], potCents: 2000, rakeCents: 100, idempotencyKey: 'set-same' }),
        'ALREADY_SETTLED',
      );
      const winner = await prisma!.user.findUniqueOrThrow({ where: { id: a.id } });
      const loser = await prisma!.user.findUniqueOrThrow({ where: { id: b.id } });
      assert.equal(winner.balance, 19);
      assert.equal(loser.balance, 0);
    } finally {
      await deleteUsers(a.id, b.id);
    }
  });
});