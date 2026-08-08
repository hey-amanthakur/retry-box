import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retryHandler, retryPlugin } from '../src/adapters/fastify.js';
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

test('wraps a route handler and retries rejections', async () => {
  const engine = makeEngine();
  const wrap = retryHandler<{ ok: boolean }>({ engine });
  let calls = 0;
  const handler = wrap(async () => {
    calls++;
    if (calls < 3) throw new Error('flaky');
    return { ok: true };
  });
  const result = await handler({} as never, {} as never);
  assert.deepEqual(result, { ok: true });
  assert.equal(calls, 3);
});

test('propagates the final error once retries are exhausted', async () => {
  const engine = makeEngine();
  const wrap = retryHandler({ engine });
  const handler = wrap(async () => {
    throw new Error('always-fails');
  });
  await assert.rejects(() => handler({} as never, {} as never), (err: unknown) => {
    assert.equal((err as Error).message, 'always-fails');
    return true;
  });
});

test('retryPlugin registers the retry decorator', () => {
  let decorated: unknown;
  const instance = {
    decorate: (name: string, value: unknown) => {
      decorated = { name, value };
    },
  };
  retryPlugin({ engine: makeEngine() })(instance as never);
  assert.equal((decorated as { name: string }).name, 'retry');
  assert.equal(typeof (decorated as { value: unknown }).value, 'function');
});

test('retryPlugin tolerates instances without decorate', () => {
  const instance = {};
  retryPlugin({ engine: makeEngine() })(instance as never);
});
