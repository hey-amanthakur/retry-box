import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retryMiddleware } from '../src/adapters/koa.js';
import { RetryEngine } from '../src/engine/retry-engine.js';
import { fixed } from '../src/strategy/index.js';
import { alwaysRetryClassifier } from '../src/classifier/default-classifier.js';

function makeEngine(): RetryEngine {
  return new RetryEngine({
    maxAttempts: 4,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });
}

test('wraps a handler and retries failures', async () => {
  const engine = makeEngine();
  const wrapped = retryMiddleware({ engine })(async (ctx) => {
    ctx.calls = (ctx.calls ?? 0) + 1;
    if ((ctx.calls as number) < 3) throw new Error('flaky');
    ctx.body = 'ok';
  });
  const ctx: Record<string, unknown> = {};
  await wrapped(ctx as never, async () => undefined);
  assert.equal(ctx.body, 'ok');
  assert.equal(ctx.calls, 3);
});

test('propagates the final error after retries are exhausted', async () => {
  const engine = makeEngine();
  const wrapped = retryMiddleware({ engine })(async () => {
    throw new Error('always-fails');
  });
  await assert.rejects(() => wrapped({} as never, async () => undefined), (err: unknown) => {
    assert.equal((err as Error).message, 'always-fails');
    return true;
  });
});
