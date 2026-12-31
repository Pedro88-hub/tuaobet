import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trucoServiceAuth } from './trucoServiceAuth';

test('recusa sem segredo', () => {
  process.env.TRUCO_SERVICE_SECRET = 'test-secret';
  let status = 0;
  const req = { header: () => undefined } as never;
  const res = {
    status(code: number) {
      status = code;
      return this;
    },
    json() {
      return this;
    },
  } as never;
  trucoServiceAuth(req, res, () => {
    status = 200;
  });
  assert.equal(status, 401);
});

test('aceita segredo correto', () => {
  process.env.TRUCO_SERVICE_SECRET = 'test-secret';
  let nextCalled = false;
  const req = { header: (name: string) => (name === 'x-truco-service-secret' ? 'test-secret' : undefined) } as never;
  const res = {
    status() {
      return this;
    },
    json() {
      return this;
    },
  } as never;
  trucoServiceAuth(req, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
});