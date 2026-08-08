import { test } from 'node:test';
import assert from 'node:assert/strict';
import { from, lastValueFrom } from 'rxjs';
import { createRetryInterceptor, RetryInterceptor } from '../src/adapters/nest.js';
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

function makeNext() {
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    handle: () =>
      from(
        (async () => {
          calls++;
          if (calls < 3) throw new Error('flaky');
          return 'ok';
        })(),
      ),
  };
}

test('createRetryInterceptor retries handler failures', async () => {
  const engine = makeEngine();
  const interceptor = createRetryInterceptor({ engine });
  const next = makeNext();
  const observable = interceptor.intercept({} as never, next as never);
  const result = await lastValueFrom(observable as never);
  assert.equal(result, 'ok');
  assert.equal(next.calls, 3);
});

test('RetryInterceptor class behaves identically', async () => {
  const engine = makeEngine();
  const interceptor = new RetryInterceptor({ engine });
  const next = makeNext();
  const observable = interceptor.intercept({} as never, next as never);
  const result = await lastValueFrom(observable as never);
  assert.equal(result, 'ok');
  assert.equal(next.calls, 3);
});

test('the interceptor rejects with the final error when exhausted', async () => {
  const engine = new RetryEngine({
    maxAttempts: 2,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });
  const interceptor = createRetryInterceptor({ engine });
  const next = {
    handle: () => from(Promise.reject(new Error('always-fails'))),
  };
  const observable = interceptor.intercept({} as never, next as never);
  await assert.rejects(() => lastValueFrom(observable as never), (err: unknown) => {
    assert.equal((err as Error).message, 'always-fails');
    return true;
  });
});
