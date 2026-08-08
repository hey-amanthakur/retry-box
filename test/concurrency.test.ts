import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RetryEngine } from '../src/engine/retry-engine.js';
import { fixed } from '../src/strategy/index.js';
import { alwaysRetryClassifier } from '../src/classifier/default-classifier.js';
import { CircuitBreaker } from '../src/circuit-breaker/circuit-breaker.js';
import type { RetryContext } from '../src/types/retry-context.js';

function makeFlaky(attemptsToFail: number) {
  let calls = 0;
  return {
    fn: () => {
      calls++;
      if (calls <= attemptsToFail) throw new Error('flaky');
      return calls;
    },
    get calls() {
      return calls;
    },
  };
}

test('concurrent executions are fully isolated', async () => {
  const engine = new RetryEngine({
    maxAttempts: 5,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });

  const ops = Array.from({ length: 10 }, (_, i) => {
    const op = makeFlaky(i % 3);
    return { op, index: i };
  });

  const results = await Promise.all(
    ops.map(({ op, index }) => engine.run(op.fn).then((value) => ({ index, value }))),
  );
  results.sort((a, b) => a.index - b.index);
  for (const { index, value } of results) {
    assert.equal(value, index % 3 === 0 ? 1 : index % 3 + 1);
  }
});

test('execution metadata does not leak between runs', async () => {
  const seen: Array<Record<string, unknown>> = [];
  const engine = new RetryEngine({
    hooks: {
      onAttempt: (context) => seen.push({ id: context.executionId, meta: { ...context.metadata } }),
    },
  });
  await Promise.all([
    engine.run(async () => 1, { metadata: { tenant: 'a' } }),
    engine.run(async () => 2, { metadata: { tenant: 'b' } }),
    engine.run(async () => 3, { metadata: { tenant: 'c' } }),
  ]);
  assert.equal(seen.length, 3);
  assert.deepEqual(new Set(seen.map((s) => (s.meta as { tenant: string }).tenant)), new Set(['a', 'b', 'c']));
  assert.equal(new Set(seen.map((s) => s.id)).size, 3);
});

test('concurrent runs share a circuit breaker safely', async () => {
  const breaker = new CircuitBreaker({ failureThreshold: 3, resetTimeout: 20, halfOpenMaxAttempts: 1 });
  const engine = new RetryEngine({
    maxAttempts: 3,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
    circuitBreaker: breaker,
  });

  const runs = await Promise.allSettled(
    Array.from({ length: 6 }, () =>
      engine.run(() => {
        throw new Error('boom');
      }),
    ),
  );
  const failures = runs.filter((r) => r.status === 'rejected');
  assert.equal(failures.length, 6);
  assert.equal(breaker.state, 'open');
});

test('a shared strategy sees isolated per-execution contexts', async () => {
  const executionIds: string[] = [];
  const strategy = {
    getDelay: (context: RetryContext) => {
      executionIds.push(context.executionId);
      return 1;
    },
  };
  const engine = new RetryEngine({
    maxAttempts: 2,
    strategy,
    classifier: alwaysRetryClassifier,
  });
  await Promise.all(
    Array.from({ length: 5 }, () =>
      engine.run(() => {
        throw new Error('boom');
      }).catch(() => undefined),
    ),
  );
  assert.equal(executionIds.length, 5);
  assert.equal(new Set(executionIds).size, 5);
});

test('many runs complete without leaking the event loop', async () => {
  const engine = new RetryEngine({
    maxAttempts: 3,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });
  for (let i = 0; i < 200; i++) {
    const op = makeFlaky(1);
    const value = await engine.run(op.fn);
    assert.equal(value, 2);
  }
});
