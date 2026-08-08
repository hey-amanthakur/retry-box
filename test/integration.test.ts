import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RetryEngine } from '../src/engine/retry-engine.js';
import { exponential, fixed } from '../src/strategy/index.js';
import { CircuitBreaker } from '../src/circuit-breaker/circuit-breaker.js';
import { CircuitOpenError } from '../src/errors/errors.js';

function transient(code: string): NodeJS.ErrnoException {
  const err = new Error(`network (${code})`) as NodeJS.ErrnoException;
  err.code = code;
  return err;
}

test('full pipeline: transient failures recover via backoff with budget', async () => {
  const events: string[] = [];
  const engine = new RetryEngine({
    maxAttempts: 5,
    strategy: exponential({ initialDelay: 5, multiplier: 2, maxDelay: 40, jitter: { type: 'equal' } }),
    budget: { maxDuration: 500 },
    hooks: {
      onRetry: () => events.push('retry'),
      onSuccess: () => events.push('success'),
    },
  });

  let calls = 0;
  const result = await engine.run(() => {
    calls++;
    if (calls < 3) throw transient('ECONNRESET');
    return { ok: true };
  });

  assert.deepEqual(result, { ok: true });
  assert.equal(calls, 3);
  assert.deepEqual(events, ['retry', 'retry', 'success']);
});

test('default classifier only retries transient failures across the loop', async () => {
  const engine = new RetryEngine({
    maxAttempts: 4,
    strategy: fixed({ delay: 1 }),
  });
  let calls = 0;
  await assert.rejects(() =>
    engine.run(() => {
      calls++;
      if (calls === 1) throw transient('ETIMEDOUT');
      throw new Error('now permanent');
    }),
  );
  assert.equal(calls, 2);
});

test('circuit breaker integration: opens, rejects, then recovers', async () => {
  const breaker = new CircuitBreaker({
    failureThreshold: 2,
    resetTimeout: 30,
    halfOpenMaxAttempts: 1,
  });
  const engine = new RetryEngine({
    maxAttempts: 5,
    strategy: fixed({ delay: 1 }),
    classifier: { classify: () => ({ retry: true }) },
    circuitBreaker: breaker,
  });

  const boom = new Error('down');
  await assert.rejects(
    () =>
      engine.run(() => {
        throw boom;
      }),
    (err: unknown) => err === boom,
  );
  assert.equal(breaker.state, 'open');

  await assert.rejects(
    () => engine.run(async () => 'no'),
    (err: unknown) => err instanceof CircuitOpenError,
  );

  await new Promise((resolve) => setTimeout(resolve, 45));
  const result = await engine.run(async () => 'back');
  assert.equal(result, 'back');
  assert.equal(breaker.state, 'closed');
});

test('deterministic jitter produces identical delays for the same executionId', async () => {
  const delays = async () => {
    const seen: number[] = [];
    const engine = new RetryEngine({
      maxAttempts: 4,
      strategy: exponential({ initialDelay: 100, multiplier: 2, maxDelay: 1000, jitter: { type: 'full', deterministic: true } }),
      classifier: { classify: () => ({ retry: true }) },
      hooks: { onRetry: (_c, info) => seen.push(info.delay) },
    });
    await assert.rejects(() =>
      engine.run(() => {
        throw new Error('boom');
      }, { executionId: 'deterministic-exec' }),
    );
    return seen;
  };
  const a = await delays();
  const b = await delays();
  assert.deepEqual(a, b);
});

test('budget maxDuration stops a slow recovery', async () => {
  const engine = new RetryEngine({
    maxAttempts: 10,
    strategy: fixed({ delay: 40 }),
    classifier: { classify: () => ({ retry: true }) },
    budget: { maxDuration: 50 },
  });
  let calls = 0;
  await assert.rejects(() =>
    engine.run(() => {
      calls++;
      throw new Error('slow');
    }),
  );
  assert.ok(calls >= 2 && calls <= 3, `unexpected attempt count ${calls}`);
});

test('execution with a retryAfter hint stops retrying once the hint is permanent', async () => {
  const engine = new RetryEngine({
    maxAttempts: 5,
    strategy: fixed({ delay: 1 }),
    classifier: {
      classify: (error) => {
        if ((error as { code?: string }).code === 'EBUSY') {
          return { retry: true, retryAfter: 2 };
        }
        return { retry: false };
      },
    },
  });
  let calls = 0;
  const err = new Error('busy') as NodeJS.ErrnoException;
  err.code = 'EBUSY';
  await assert.rejects(
    () =>
      engine.run(() => {
        calls++;
        if (calls === 1) throw err;
        throw new Error('changed my mind');
      }),
  );
  assert.equal(calls, 2);
});
