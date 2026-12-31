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