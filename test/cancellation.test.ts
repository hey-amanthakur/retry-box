import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RetryEngine } from '../src/engine/retry-engine.js';
import { fixed } from '../src/strategy/index.js';
import { alwaysRetryClassifier } from '../src/classifier/default-classifier.js';
import { CircuitBreaker } from '../src/circuit-breaker/circuit-breaker.js';
import { AbortError } from '../src/errors/errors.js';

function transientError(): NodeJS.ErrnoException {
  const err = new Error('network') as NodeJS.ErrnoException;
  err.code = 'ECONNRESET';
  return err;
}

test('an already aborted signal fails immediately without running the operation', async () => {
  const controller = new AbortController();
  controller.abort();
  const engine = new RetryEngine({ classifier: alwaysRetryClassifier });
  let calls = 0;
  await assert.rejects(
    () =>
      engine.run(() => {
        calls++;
        return 1;
      }, { signal: controller.signal }),
    (err: unknown) => {
      assert.equal((err as Error).name, 'AbortError');
      return true;
    },
  );
  assert.equal(calls, 0);
});

test('aborting during the operation rejects with AbortError and stops retries', async () => {
  const controller = new AbortController();
  const engine = new RetryEngine({
    maxAttempts: 5,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });
  let calls = 0;
  const cooperative = (signal: AbortSignal) =>
    new Promise<never>((_resolve, reject) => {
      calls++;
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  setTimeout(() => controller.abort(), 20);
  await assert.rejects(() => engine.run(cooperative, { signal: controller.signal }), (err: unknown) => {
    assert.equal((err as Error).name, 'AbortError');
    return true;
  });
  assert.equal(calls, 1);
});

test('aborting during a retry delay interrupts the wait', async () => {
  const controller = new AbortController();
  const engine = new RetryEngine({
    maxAttempts: 5,
    strategy: fixed({ delay: 60_000 }),
    classifier: alwaysRetryClassifier,
  });
  let calls = 0;
  const started = Date.now();
  const promise = engine.run(() => {
    calls++;
    throw transientError();
  }, { signal: controller.signal });
  setTimeout(() => controller.abort(), 20);
  await assert.rejects(promise, (err: unknown) => {
    assert.equal((err as Error).name, 'AbortError');
    return true;
  });
  assert.equal(calls, 1);
  assert.ok(Date.now() - started < 2000, 'delay was not interrupted');
});

test('a custom abort reason is preserved', async () => {
  const controller = new AbortController();
  const engine = new RetryEngine({ classifier: alwaysRetryClassifier });
  const stop = new Error('manual stop');
  setTimeout(() => controller.abort(stop), 10);
  await assert.rejects(
    () =>
      engine.run(() => {
        throw new Error('never-reached');
      }, { signal: controller.signal }),
    (err: unknown) => err === stop,
  );
});

test('cancellation during a retry delay is not swallowed', async () => {
  const controller = new AbortController();
  const engine = new RetryEngine({
    maxAttempts: 3,
    strategy: fixed({ delay: 50_000 }),
    classifier: alwaysRetryClassifier,
  });
  const promise = engine.run(() => {
    throw transientError();
  }, { signal: controller.signal });
  setTimeout(() => controller.abort(), 10);
  await assert.rejects(promise, (err: unknown) => (err as Error).name === 'AbortError');
});

test('an operation that aborts itself is not retried', async () => {
  const engine = new RetryEngine({
    maxAttempts: 5,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });
  let calls = 0;
  await assert.rejects(
    () =>
      engine.run(() => {
        calls++;
        throw new AbortError('self-abort');
      }),
    (err: unknown) => err instanceof AbortError,
  );
  assert.equal(calls, 1);
});

test('a cancelled attempt is not recorded as a circuit-breaker failure', async () => {
  const breaker = new CircuitBreaker({ failureThreshold: 1 });
  const engine = new RetryEngine({
    maxAttempts: 5,
    classifier: alwaysRetryClassifier,
    circuitBreaker: breaker,
  });
  const controller = new AbortController();
  const cooperative = (signal: AbortSignal) =>
    new Promise<never>((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  setTimeout(() => controller.abort(), 20);
  await assert.rejects(() => engine.run(cooperative, { signal: controller.signal }), (err: unknown) => {
    assert.equal((err as Error).name, 'AbortError');
    return true;
  });
  assert.equal(breaker.state, 'closed', 'cancellation must not trip the breaker');
});

test('a cancelled attempt does not fire failure or exhausted hooks', async () => {
  const events: string[] = [];
  const engine = new RetryEngine({
    maxAttempts: 5,
    classifier: alwaysRetryClassifier,
    hooks: {
      onFailure: () => events.push('onFailure'),
      onExhausted: () => events.push('onExhausted'),
    },
  });
  const controller = new AbortController();
  const cooperative = (signal: AbortSignal) =>
    new Promise<never>((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  setTimeout(() => controller.abort(), 20);
  await assert.rejects(() => engine.run(cooperative, { signal: controller.signal }), (err: unknown) => {
    assert.equal((err as Error).name, 'AbortError');
    return true;
  });
  assert.deepEqual(events, [], 'cancellation must not be reported as a failure');
});
