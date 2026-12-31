# ViraTruco na TuaoBet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Colocar o truco paulista do ViraTruco dentro da TuaoBet com a mesma conta, saldo em reais, entrada de mesa e taxa de 5%.

**Architecture:** A TuaoBet continua identidade, JWT e carteira. O ViraTruco continua motor, salas, mesa, chat, amigos e Elo. O game-server autentica o JWT da TuaoBet, reserva/liquida reais pela API interna e o frontend Vite ganha as rotas `/truco*`.

**Tech Stack:** TuaoBet: React 18, Vite, Express, Prisma 5, Socket.IO, Node test runner. ViraTruco: pnpm/Turborepo, Socket.IO 4.8, Prisma 7, Redis, Vitest. Dois repositórios: `c:\Users\pedro\Documents\tuaobet` e `c:\Users\pedro\Desktop\viratruco`.

**Spec:** `docs/superpowers/specs/2026-12-30-viratruco-tuaobet-design.md`

## Global Constraints

- Conta e saldo: TuaoBet.
- Dinheiro: entrada de mesa com taxa de 5%.
- Entradas: R$ 1, R$ 2,50, R$ 5, R$ 10, R$ 25 e R$ 50.
- Escopo: lobby, salas 1x1 e 2x2, mesa, chat da mesa, amigos e ranking.
- Motor ViraTruco-Paulista-1 sem alteração de regra.
- Valores internos em centavos; o navegador nunca envia saldo, prêmio nem taxa.
- Liquidação idempotente por `matchId`.
- Reserva reduz o disponível na hora; o mesmo real não entra em outro jogo.
- Game-server local na porta **3011** (`VITE_API_URL` da TuaoBet já usa 3001).
- Site Next.js do ViraTruco fora do cliente de produção.
- Commits só quando o usuário pedir.
- Não alterar saldos reais em teste automatizado.
- Layout a partir de 360 px, chrome da TuaoBet.

## File map

TuaoBet backend:
- Create: `tuaobet-backend/src/games/truco/trucoMoney.ts`, `trucoMoney.test.ts`
- Create: `tuaobet-backend/src/games/truco/trucoWallet.ts`, `trucoWallet.test.ts`
- Create: `tuaobet-backend/src/middlewares/trucoServiceAuth.ts`
- Create: `tuaobet-backend/src/controllers/trucoInternalController.ts`
- Create: `tuaobet-backend/src/routes/trucoInternalRoutes.ts`
- Create: `tuaobet-backend/prisma/migrations/20261230120000_truco_holds/migration.sql`
- Modify: `tuaobet-backend/prisma/schema.prisma`, `tuaobet-backend/src/server.ts`, `tuaobet-backend/package.json`, `tuaobet-backend/.env.example`

TuaoBet frontend:
- Create: `tuaobet-frontend/src/services/trucoSocket.ts`, `trucoApi.ts`
- Create: `tuaobet-frontend/src/pages/truco/TrucoLobbyPage.tsx`, `TrucoRoomPage.tsx`, `TrucoMatchPage.tsx`, `TrucoFriendsPage.tsx`, `TrucoRankingPage.tsx`
- Create: `tuaobet-frontend/src/components/games/truco/` (mesa, cartas, chat, espera)
- Create: `tuaobet-frontend/src/assets/truco/` (cartas, verso, sons copiados do ViraTruco)
- Create: `tuaobet-frontend/src/assets/originals/truco.svg`
- Modify: `App.tsx`, `OriginalGamesGrid.tsx`, `Sidebar.tsx`, `SiteFooter.tsx`, `Navbar.tsx`, `MobileBottomNav.tsx`, `vite-env.d.ts`, `.env`

ViraTruco:
- Create: `apps/game-server/src/tuaobet/jwt.ts`, `walletClient.ts`, `userDirectory.ts`, `http.ts`
- Create: `apps/game-server/tests/tuaobet-auth.test.ts`, `tuaobet-wallet.test.ts`
- Modify: `packages/protocol/src/events.ts`, `parse.ts`
- Modify: `packages/db/src/economy.ts`, `wallet.ts`
- Modify: `apps/game-server/src/socket/server.ts`, `runtime.ts`, `persistence.ts`, `app.ts`
- Modify: `.env.example`

---

### Task 1: Matemática de pote e taxa

**Files:**
- Create: `tuaobet-backend/src/games/truco/trucoMoney.ts`
- Create: `tuaobet-backend/src/games/truco/trucoMoney.test.ts`
- Modify: `tuaobet-backend/package.json`

**Interfaces:**
- Produces:
```ts
export const TRUCO_STAKE_CENTS = [100, 250, 500, 1000, 2500, 5000] as const;
export type TrucoMode = '1v1' | '2v2';
export function isTrucoStakeCents(value: number): boolean;
export function potCents(stakeCents: number, mode: TrucoMode): number;
export function rakeCents(pot: number): number; // 5% exato nestas entradas
export function prizeEachCents(pot: number, rake: number, mode: TrucoMode): number;
export function reaisFromCents(cents: number): number;
export function centsFromReais(reais: number): number;
```

- [ ] **Step 1: Write the failing test**

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isTrucoStakeCents,
  potCents,
  prizeEachCents,
  rakeCents,
} from './trucoMoney';

test('1x1 R$10: pote 2000, taxa 100, vencedor 1900', () => {
  const pot = potCents(1000, '1v1');
  const rake = rakeCents(pot);
  assert.equal(pot, 2000);
  assert.equal(rake, 100);
  assert.equal(prizeEachCents(pot, rake, '1v1'), 1900);
});

test('2x2 R$10: pote 4000, taxa 200, cada vencedor 1900', () => {
  const pot = potCents(1000, '2v2');
  const rake = rakeCents(pot);
  assert.equal(pot, 4000);
  assert.equal(rake, 200);
  assert.equal(prizeEachCents(pot, rake, '2v2'), 1900);
});

test('todas as entradas fecham em centavos', () => {
  for (const stake of [100, 250, 500, 1000, 2500, 5000]) {
    assert.equal(isTrucoStakeCents(stake), true);
    for (const mode of ['1v1', '2v2'] as const) {
      const pot = potCents(stake, mode);
      const rake = rakeCents(pot);
      const prize = prizeEachCents(pot, rake, mode);
      const winners = mode === '1v1' ? 1 : 2;
      assert.equal(prize * winners + rake, pot);
    }
  }
  assert.equal(isTrucoStakeCents(300), false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tuaobet-backend && node --require ts-node/register/transpile-only --test src/games/truco/trucoMoney.test.ts`  
Expected: FAIL with cannot find module `./trucoMoney`

- [ ] **Step 3: Write minimal implementation**

```ts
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
```

`pot % 20 === 0` vale porque toda entrada listada vezes 2 ou 4 é múltiplo de 20.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tuaobet-backend && node --require ts-node/register/transpile-only --test src/games/truco/trucoMoney.test.ts`  
Expected: PASS  
Add the file to the `test` script in `tuaobet-backend/package.json`.

- [ ] **Step 5: Commit only if the user asks**

```bash
git add tuaobet-backend/src/games/truco/trucoMoney.ts tuaobet-backend/src/games/truco/trucoMoney.test.ts tuaobet-backend/package.json
git commit -m "feat: add truco pot and 5 percent rake math"
```

---

### Task 2: Reserva, captura, liquidação e reembolso em reais

**Files:**
- Modify: `tuaobet-backend/prisma/schema.prisma`
- Create: `tuaobet-backend/prisma/migrations/20261230120000_truco_holds/migration.sql`
- Create: `tuaobet-backend/src/games/truco/trucoWallet.ts`
- Create: `tuaobet-backend/src/games/truco/trucoWallet.test.ts`

**Interfaces:**
- Consumes: Task 1 `isTrucoStakeCents`, `potCents`, `rakeCents`, `prizeEachCents`, `reaisFromCents`
- Produces:
```ts
export class TrucoWalletError extends Error {
  code: 'INSUFFICIENT_BALANCE' | 'ACCOUNT_BLOCKED' | 'ALREADY_RESERVED' | 'NOT_RESERVED' | 'ALREADY_SETTLED' | 'INVALID';
}
export async function reserveStake(input: { userId: string; amountCents: number; roomId: string; idempotencyKey: string }): Promise<{ balance: number }>;
export async function releaseStake(input: { userId: string; roomId: string; idempotencyKey: string }): Promise<{ balance: number }>;
export async function captureRoom(input: { matchId: string; roomId: string; idempotencyKey: string }): Promise<void>;
export async function settleMatch(input: { matchId: string; winners: string[]; potCents: number; rakeCents: number; idempotencyKey: string }): Promise<void>;
export async function refundMatch(input: { matchId: string; idempotencyKey: string }): Promise<void>;
```

Schema aditivo:

```prisma
enum TrucoHoldStatus {
  held
  captured
  released
  settled
  refunded
}

model TrucoHold {
  id             String          @id @default(uuid())
  userId         String
  user           User            @relation(fields: [userId], references: [id], onDelete: Cascade)
  roomId         String
  matchId        String?
  amountCents    Int
  status         TrucoHoldStatus
  idempotencyKey String          @unique
  createdAt      DateTime        @default(now())
  updatedAt      DateTime        @updatedAt

  @@index([roomId, status])
  @@index([matchId])
  @@index([userId, status])
}

model TrucoSettlement {
  id             String   @id @default(uuid())
  matchId        String   @unique
  roomId         String
  potCents       Int
  rakeCents      Int
  payload        Json
  createdAt      DateTime @default(now())
}
```

Add `trucoHolds TrucoHold[]` on `User`.

Regra de saldo: `reserve` faz `balance: { decrement: reais }` com `balance >= reais` e `status === ACTIVE`. Isso impede Crash/Mines de gastar o mesmo valor, porque esses jogos já leem `user.balance`. `capture` **não** debita de novo; só marca holds `captured`, grava `Bet` `game=truco` `result=pending` e chama `applyWager`. `release` devolve o valor. `settle` credita prêmio, atualiza `Bet` win/loss. `refundMatch` devolve entradas capturadas e marca `Bet` cancelled via `refundStake`.

Não use `debitStake` na reserva: essa função aplica wager/XP cedo demais.

- [ ] **Step 1: Write the failing test**

Guardar o suite com `TRUCO_TEST_DATABASE_URL`. Sem a variável, `test.skip`. Criar PrismaClient só nessa URL. Casos:

```ts
test('reserve reduz saldo e impede segundo jogo com o mesmo real', async () => {
  const user = await seedUser({ balance: 10, status: 'ACTIVE' });
  await reserveStake({ userId: user.id, amountCents: 1000, roomId: 'room-a', idempotencyKey: 'r1' });
  const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  assert.equal(after.balance, 0);
  await assert.rejects(
    () => reserveStake({ userId: user.id, amountCents: 100, roomId: 'room-b', idempotencyKey: 'r2' }),
    (err: TrucoWalletError) => err.code === 'INSUFFICIENT_BALANCE',
  );
});

test('release devolve a reserva', async () => {
  const user = await seedUser({ balance: 10, status: 'ACTIVE' });
  await reserveStake({ userId: user.id, amountCents: 1000, roomId: 'room-a', idempotencyKey: 'r1' });
  await releaseStake({ userId: user.id, roomId: 'room-a', idempotencyKey: 'rel1' });
  const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  assert.equal(after.balance, 10);
});

test('settle 1x1 paga 19 e nao paga duas vezes', async () => {
  const a = await seedUser({ balance: 10, status: 'ACTIVE' });
  const b = await seedUser({ balance: 10, status: 'ACTIVE' });
  await reserveStake({ userId: a.id, amountCents: 1000, roomId: 'room-a', idempotencyKey: 'ra' });
  await reserveStake({ userId: b.id, amountCents: 1000, roomId: 'room-a', idempotencyKey: 'rb' });
  await captureRoom({ matchId: 'match-1', roomId: 'room-a', idempotencyKey: 'cap1' });
  await settleMatch({ matchId: 'match-1', winners: [a.id], potCents: 2000, rakeCents: 100, idempotencyKey: 'set1' });
  await settleMatch({ matchId: 'match-1', winners: [a.id], potCents: 2000, rakeCents: 100, idempotencyKey: 'set1' });
  const winner = await prisma.user.findUniqueOrThrow({ where: { id: a.id } });
  const loser = await prisma.user.findUniqueOrThrow({ where: { id: b.id } });
  assert.equal(winner.balance, 19);
  assert.equal(loser.balance, 0);
});

test('conta suspensa nao reserva', async () => {
  const user = await seedUser({ balance: 10, status: 'SUSPENDED' });
  await assert.rejects(
    () => reserveStake({ userId: user.id, amountCents: 100, roomId: 'room-a', idempotencyKey: 'r1' }),
    (err: TrucoWalletError) => err.code === 'ACCOUNT_BLOCKED',
  );
});
```

Incluir também: mesma `idempotencyKey` devolve o mesmo resultado; `capture` sem todos os holds `held` falha `NOT_RESERVED`; `refundMatch` restaura os dois saldos; 2x2 com stake 1000 credita 19 a cada vencedor.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tuaobet-backend && node --require ts-node/register/transpile-only --test src/games/truco/trucoWallet.test.ts`  
Expected: FAIL (`trucoWallet` missing) or skip if `TRUCO_TEST_DATABASE_URL` ausente. Para o ciclo RED/GREEN, definir a URL de um Postgres de teste vazio.

- [ ] **Step 3: Write migration, generate client, implement wallet**

`reserveStake`: transação; se já existe hold `held` do mesmo user+room, devolver saldo atual; senão debitar `amountCents/100` e criar hold.  
`captureRoom`: todos os holds `held` da sala viram `captured` com o `matchId`; criar um `Bet` por jogador.  
`settleMatch`: validar `potCents`/`rakeCents` contra a soma dos holds; creditar `prizeEachCents` a cada winner; gravar `TrucoSettlement`; repetir a mesma key é no-op.  
Usar `prisma.$transaction` e `updateMany` condicional como `ledger.ts`.

- [ ] **Step 4: Run tests**

Run: `npx prisma migrate deploy` no banco de teste, depois o mesmo comando do Step 2.  
Expected: PASS  
Run: `npx prisma generate && npx tsc --noEmit`

- [ ] **Step 5: Commit only if the user asks**

---

### Task 3: API interna da TuaoBet

**Files:**
- Create: `tuaobet-backend/src/middlewares/trucoServiceAuth.ts`
- Create: `tuaobet-backend/src/controllers/trucoInternalController.ts`
- Create: `tuaobet-backend/src/routes/trucoInternalRoutes.ts`
- Modify: `tuaobet-backend/src/server.ts`
- Modify: `tuaobet-backend/.env.example`

**Interfaces:**
- Consumes: Task 2 wallet functions
- Produces HTTP, header `x-truco-service-secret: ${TRUCO_SERVICE_SECRET}`:
  - `POST /api/internal/truco/reserve`
  - `POST /api/internal/truco/release`
  - `POST /api/internal/truco/capture`
  - `POST /api/internal/truco/settle`
  - `POST /api/internal/truco/refund-match`
  - `GET /api/internal/truco/users/:id` → `{ id, username, status }`
  - `GET /api/internal/truco/users?username=` → lista `{ id, username, status }` (máx. 10, `status=ACTIVE`)

Cabeçalho: `x-truco-service-secret: ${TRUCO_SERVICE_SECRET}` (o spec pede o segredo compartilhado; este é o nome do cabeçalho). Sem o segredo: `401 { code: 'INVALID' }`. Erros de carteira: `409` com `{ code }`.

- [ ] **Step 1: Write the failing test**

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trucoServiceAuth } from '../middlewares/trucoServiceAuth';

test('recusa sem segredo', () => {
  process.env.TRUCO_SERVICE_SECRET = 'test-secret';
  let status = 0;
  const req = { header: () => undefined } as never;
  const res = { status(code: number) { status = code; return this; }, json() { return this; } } as never;
  trucoServiceAuth(req, res, () => { status = 200; });
  assert.equal(status, 401);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tuaobet-backend && node --require ts-node/register/transpile-only --test src/middlewares/trucoServiceAuth.test.ts`  
Expected: FAIL module missing

- [ ] **Step 3: Implement middleware, controller, routes**

```ts
export function trucoServiceAuth(req: Request, res: Response, next: NextFunction) {
  const expected = process.env.TRUCO_SERVICE_SECRET;
  const got = req.header('x-truco-service-secret');
  if (!expected || got !== expected) {
    return res.status(401).json({ code: 'INVALID' });
  }
  next();
}
```

Montar em `server.ts`: `app.use('/api/internal/truco', trucoInternalRoutes);`  
Não expor essas rotas no frontend.  
Acrescentar `TRUCO_SERVICE_SECRET=` em `.env.example`.

- [ ] **Step 4: Run tests and typecheck**

Expected: PASS

- [ ] **Step 5: Commit only if the user asks**

---

### Task 4: JWT da TuaoBet no game-server

**Files:**
- Create: `c:\Users\pedro\Desktop\viratruco\apps\game-server\src\tuaobet\jwt.ts`
- Create: `c:\Users\pedro\Desktop\viratruco\apps\game-server\src\tuaobet\userDirectory.ts`
- Create: `c:\Users\pedro\Desktop\viratruco\apps\game-server\tests\tuaobet-auth.test.ts`
- Modify: `c:\Users\pedro\Desktop\viratruco\apps\game-server\src\socket\server.ts`
- Modify: `c:\Users\pedro\Desktop\viratruco\apps\game-server\package.json` (adicionar `jsonwebtoken` e `@types/jsonwebtoken` nas mesmas versões usadas se o lock permitir; senão `jose` já disponível no ecossistema Node)
- Modify: `c:\Users\pedro\Desktop\viratruco\.env.example`

**Interfaces:**
- Produces:
```ts
export function verifyTuaobetToken(token: unknown, secret: string): string | null; // userId
export async function ensureTrucoUser(userId: string): Promise<{ userId: string; displayName: string; avatarKey: string }>;
```

`ensureTrucoUser` chama `GET ${TUAOBET_API_URL}/api/internal/truco/users/${userId}` com o segredo. Se `status !== 'ACTIVE'`, recusa. Faz upsert no banco do truco:

- `users.id` = UUID da TuaoBet
- `email` = `${userId}@tuaobet.local` (único, sem vazar e-mail real)
- `username` = username da TuaoBet
- `passwordHash` = `!tuaobet`
- `termsAcceptedAt` / `privacyAcceptedAt` = now
- `profiles.displayName` = username

Handshake deixa de ler cookie `vt_session`. Lê `socket.handshake.auth.token`. Sem token: visitante só no namespace se o evento for lista pública; sentar exige userId.

Variáveis: `JWT_SECRET`, `TUAOBET_API_URL`, `TRUCO_SERVICE_SECRET`, `GAME_SERVER_PORT=3011`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import { verifyTuaobetToken } from '../src/tuaobet/jwt.js';

describe('verifyTuaobetToken', () => {
  it('aceita JWT da TuaoBet', () => {
    const token = jwt.sign({ id: 'user-1' }, 'secret');
    expect(verifyTuaobetToken(token, 'secret')).toBe('user-1');
  });
  it('recusa token ruim', () => {
    expect(verifyTuaobetToken('nope', 'secret')).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd c:\Users\pedro\Desktop\viratruco && pnpm --filter @viratruco/game-server test tests/tuaobet-auth.test.ts`  
Expected: FAIL

- [ ] **Step 3: Implement jwt helper, directory upsert, socket auth**

Substituir `authenticateSocket` em `server.ts`. CORS: incluir origens da TuaoBet (`http://localhost:5173`, `https://bet.tuao.dev.br`).

- [ ] **Step 4: Run tests**

Expected: PASS  
Run: `pnpm --filter @viratruco/game-server typecheck`

- [ ] **Step 5: Commit only if the user asks** (no repo viratruco)

---

### Task 5: Trocar moeda virtual por reais

**Files:**
- Create: `c:\Users\pedro\Desktop\viratruco\apps\game-server\src\tuaobet\walletClient.ts`
- Create: `c:\Users\pedro\Desktop\viratruco\apps\game-server\tests\tuaobet-wallet.test.ts`
- Modify: `packages/db/src/economy.ts`, `packages/protocol/src/events.ts`, `packages/protocol/src/parse.ts`
- Modify: `apps/game-server/src/runtime.ts`, `persistence.ts`
- Modify: `packages/db/src/wallet.ts` (`prizeForWinner` deixa de ser a fonte da verdade em produção)

**Interfaces:**
- Consumes: Task 3 HTTP
- Produces:
```ts
export async function reserveReais(userId: string, amountCents: number, roomId: string): Promise<void>;
export async function releaseReais(userId: string, roomId: string): Promise<void>;
export async function captureReais(matchId: string, roomId: string): Promise<void>;
export async function settleReais(matchId: string, winners: string[], potCents: number, rakeCents: number): Promise<void>;
export async function refundReais(matchId: string): Promise<void>;
```

Mapa de tiers (centavos):
- casual 100 → R$ 1
- intermediate 250 → R$ 2,50
- competitive 500 → R$ 5
- advanced 1000 → R$ 10
- high 2500 → R$ 25  (**novo**)
- premium 5000 → R$ 50

`STAKE_TIERS` e `StakeTier` ganham `'high'`. Labels em reais na UI.

`runtime.ts`: todo `holdStake` vira `reserveReais` com `room.stakeAmount` em centavos. Falha `INSUFFICIENT_BALANCE` impede sentar. `releaseHold` vira `releaseReais`.  
`persistence.ts`: `captureMatchStakesInTransaction` vira `captureReais` **depois** de persistir a partida, e o start aborta se capture falhar. Fim com vencedor: calcular pote/taxa com a mesma fórmula da Task 1 e chamar `settleReais` **antes** de emitir resultado pago. Sem vencedor: `refundReais`.

Não liquidar moedas virtuais neste fluxo (`economyStatus` local pode continuar como espelho, mas o dinheiro mora na TuaoBet).

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it, vi } from 'vitest';
import { settlePayload } from '../src/tuaobet/walletClient.js';

describe('settlePayload', () => {
  it('1x1 1000 cents', () => {
    expect(settlePayload({ mode: '1v1', stakeCents: 1000, winnerIds: ['a'] })).toEqual({
      potCents: 2000,
      rakeCents: 100,
      winners: ['a'],
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Expected: FAIL

- [ ] **Step 3: Implement client HTTP and swap runtime/persistence**

`fetch(`${TUAOBET_API_URL}/api/internal/truco/reserve`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-truco-service-secret': secret }, body })`.  
Idempotency keys: `reserve:${roomId}:${userId}`, `release:${roomId}:${userId}`, `capture:${matchId}`, `settle:${matchId}`, `refund:${matchId}`.

- [ ] **Step 4: Run game-server tests and protocol tests**

Run: `pnpm --filter @viratruco/game-server test && pnpm --filter @viratruco/protocol test`  
Expected: PASS after atualizar fixtures de `premium`/tiers.

- [ ] **Step 5: Commit only if the user asks**

---

### Task 6: HTTP de amigos e ranking no game-server

**Files:**
- Create: `c:\Users\pedro\Desktop\viratruco\apps\game-server\src\tuaobet\http.ts`
- Modify: `c:\Users\pedro\Desktop\viratruco\apps\game-server\src\app.ts`
- Reuse: handlers already in `apps/web/src/server/http/social.ts` and `records.ts` where they do not depend on Next cookies

**Interfaces:**
- Produces, JWT `Authorization: Bearer`:
  - `GET /truco/friends`
  - `POST /truco/friends/requests` `{ username }`
  - `POST /truco/friends/requests/:id/accept`
  - `POST /truco/friends/requests/:id/decline`
  - `DELETE /truco/friends/:userId`
  - `GET /truco/users/search?q=`
  - `GET /truco/ranking?mode=1v1|2v2`
  - `GET /truco/rooms` lista pública (visitante ok)

Busca por username consulta a TuaoBet (`GET /api/internal/truco/users?username=`), faz `ensureTrucoUser` e só então cria pedido de amizade. Ranking devolve username da TuaoBet.

Visitante em `/truco/rooms` não recebe código de sala.

- [ ] **Step 1: Write the failing test** — request sem JWT em `GET /truco/friends` espera 401.
- [ ] **Step 2: Run to confirm FAIL**
- [ ] **Step 3: Implement HTTP no mesmo `httpServer` do game-server, porta 3011**
- [ ] **Step 4: Test PASS + typecheck**
- [ ] **Step 5: Commit only if the user asks**

---

### Task 7: Navegação e lobby na TuaoBet

**Files:**
- Modify: `tuaobet-frontend/src/App.tsx`, `OriginalGamesGrid.tsx`, `Sidebar.tsx`, `SiteFooter.tsx`, `Navbar.tsx`, `MobileBottomNav.tsx`, `vite-env.d.ts`, `.env`
- Create: `tuaobet-frontend/src/assets/originals/truco.svg`
- Create: `tuaobet-frontend/src/pages/truco/TrucoLobbyPage.tsx`
- Create: `tuaobet-frontend/src/services/trucoSocket.ts`, `trucoApi.ts`

**Interfaces:**
- `VITE_TRUCO_SOCKET_URL=http://localhost:3011`
- `VITE_TRUCO_HTTP_URL=http://localhost:3011`
- Socket: `io(`${VITE_TRUCO_SOCKET_URL}/game`, { auth: { token: localStorage.tuaobet_token } })`

Lobby: visitante vê lista e botão Entrar (`openLoginModal`). Autenticado: saldo, criar sala (1x1/2x2, entrada, listada), código, lista. Rotas `/truco`, `/truco/sala/:code`, `/truco/mesa/:id`, `/truco/amigos`, `/truco/ranking`. Incluir `/truco` em `isCasino` e `CASINO_PATHS`. Se `GET ${VITE_TRUCO_HTTP_URL}/truco/rooms` falhar, a página mostra “ViraTruco indisponível” e o restante do cassino segue.

- [ ] **Step 1: Add routes that render “Truco” placeholder pages so navigation can be clicked**
- [ ] **Step 2: Run frontend** `cd tuaobet-frontend && npm run dev` and confirm `/truco` opens
- [ ] **Step 3: Implement lobby against socket `room:list` / `room:create` / `room:join`**
- [ ] **Step 4: `npx tsc --noEmit` no frontend**
- [ ] **Step 5: Commit only if the user asks**

---

### Task 8: Espera, mesa e chat

**Files:**
- Create: `tuaobet-frontend/src/pages/truco/TrucoRoomPage.tsx`, `TrucoMatchPage.tsx`
- Create: `tuaobet-frontend/src/components/games/truco/TrucoTable.tsx`, `TrucoCard.tsx`, `TrucoChat.tsx`, `truco.css`
- Copy assets from `c:\Users\pedro\Desktop\viratruco\apps\web\public` (cartas, verso, `audio/*.wav`) into `tuaobet-frontend/src/assets/truco/`
- Reference UI: `apps/web/src/components/game-table.tsx`, `waiting-room.tsx`, `room-chat.tsx`

A UI só renderiza a visão do servidor. Comandos: `match:play_card`, `match:cover_card`, `match:call_raise`, `match:respond_raise`, `match:decide_mao_de_onze`, `match:sync`, `room:ready`, `room:start`, `room:leave`, `room:move_seat`. Cada comando leva `clientActionId`. Chat da mesa usa os eventos já documentados em `docs/CHAT.md` e `docs/SOCKET_EVENTS.md` do ViraTruco.

No fim: mostrar prêmio, taxa 5% e saldo (`wallet:balance` da TuaoBet após settle).

- [ ] **Step 1: Waiting room ligada a `room:sync`**
- [ ] **Step 2: Table ligada a `match:sync` e estado visível; cartas alheias nunca no estado público**
- [ ] **Step 3: Chat da mesa**
- [ ] **Step 4: Typecheck**
- [ ] **Step 5: Commit only if the user asks**

---

### Task 9: Amigos e ranking

**Files:**
- Create: `tuaobet-frontend/src/pages/truco/TrucoFriendsPage.tsx`, `TrucoRankingPage.tsx`

Amigos: busca username TuaoBet, pedido, aceite, recusa, remover, presença, convite para sala (`/api/invites` equivalente no HTTP do game-server). Ranking: abas 1x1 e 2x2.

- [ ] **Step 1: Friends page contra `/truco/friends`**
- [ ] **Step 2: Ranking page contra `/truco/ranking`**
- [ ] **Step 3: Typecheck**
- [ ] **Step 4: Commit only if the user asks**

---

### Task 10: Subida local e verificação no navegador

**Files:**
- Modify: `tuaobet-backend/.env.example`, `tuaobet-frontend/.env` (não commitar segredo), `DEPLOY-RENDER.md` só com um parágrafo apontando que o truco exige game-server + Redis contínuos
- Modify: `c:\Users\pedro\Desktop\viratruco\.env.example`

Subida:
1. TuaoBet API `:3000`, frontend `:5173`
2. `pnpm docker:up` no ViraTruco (Postgres 5432 + Redis)
3. Game-server `:3011` com `JWT_SECRET` igual ao da TuaoBet e `TUAOBET_API_URL=http://localhost:3000`

Verificação no navegador (obrigatória):
- Visitante abre `/truco` e vê login
- Login, criar sala R$ 1, segundo usuário entra, reserva reduz saldo
- Jogar uma mão, chat da mesa
- Terminar partida de teste ou abandonar conforme regra; conferir pote, taxa e saldo
- Amigos e ranking
- Viewport 360 px e desktop
- Crash ainda não gasta saldo reservado

Testes:
- `tuaobet-backend`: `npm test` incluindo trucoMoney e trucoWallet
- ViraTruco: `pnpm --filter @viratruco/game-engine test` e testes novos do game-server
- Builds: backend `npm run build`, frontend `npm run build`

- [ ] **Step 1: Document env vars**
- [ ] **Step 2: Run automated tests and builds**
- [ ] **Step 3: Browser pass described above**
- [ ] **Step 4: Fix anything the pass finds, then re-verify**
- [ ] **Step 5: Commit only if the user asks**

## Spec coverage

- Arquitetura serviço separado + JWT + API interna: Tasks 3–5
- Dinheiro 5%, 1x1, 2x2, reserva, 45 s, reembolso: Tasks 1–2 e 5 (reconexão 45 s já existe no runtime)
- Telas lobby/sala/mesa/chat/amigos/ranking: Tasks 7–9
- Visitante sem sentar: Tasks 4, 6, 7
- Erros e indisponível: Tasks 3, 5, 7
- Hospedagem/portas/env: Task 10
- Fora de escopo: nenhuma task reabre Next.js, moedas, chat privado, replay, bots, mineiro, iframe

## Execution note

O motor de regras já existe. Não reimplementar truco. Não ligar carteira virtual do ViraTruco a PIX ou saldo TuaoBet por conversão: o fluxo novo é só a API interna em reais.
