import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RetryEngine } from '../src/engine/retry-engine.js';
import { fixed, linear, exponential } from '../src/strategy/index.js';
import { alwaysRetryClassifier } from '../src/classifier/default-classifier.js';
import type { RetryClassifier } from '../src/classifier/retry-classifier.js';
import { RetryBudget } from '../src/budget/retry-budget.js';
import { CircuitBreaker } from '../src/circuit-breaker/circuit-breaker.js';
import {
  AbortError,
  CircuitOpenError,
  RetryExhaustedError,
} from '../src/errors/errors.js';
import type { RetryStrategy } from '../src/strategy/retry-strategy.js';

function failingThen(successAfter: number, error = new Error('boom')) {
  let calls = 0;
  return {
    fn: () => {
      calls++;
      if (calls < successAfter) throw error;
      return calls;
    },
    get calls() {
      return calls;
    },
  };
}

test('returns the value on first-attempt success', async () => {
  const engine = new RetryEngine({ maxAttempts: 5 });
  const result = await engine.run(async () => 'ok');
  assert.equal(result, 'ok');
});

test('returns a non-promise value', async () => {
  const engine = new RetryEngine();
  assert.equal(await engine.run(() => 42), 42);
});

test('a non-numeric delay from the strategy is treated as zero instead of a 24.8-day sleep', async () => {
  const engine = new RetryEngine({
    maxAttempts: 3,
    classifier: alwaysRetryClassifier,
    strategy: { getDelay: () => 'oops' as unknown as number },
  });
  const started = Date.now();
  await assert.rejects(() => engine.run(() => {
    throw new Error('boom');
  }), (err: unknown) => (err as Error).message === 'boom');
  assert.ok(Date.now() - started < 2000, 'non-numeric delay must not hang');
});

test('a non-numeric retryAfter is treated as zero', async () => {
  const engine = new RetryEngine({
    maxAttempts: 2,
    classifier: { classify: () => ({ retry: true, retryAfter: 'oops' as unknown as number }) },
    strategy: { getDelay: () => 1000 },
  });
  const started = Date.now();
  await assert.rejects(() => engine.run(() => {
    throw new Error('boom');
  }));
  assert.ok(Date.now() - started < 2000, 'non-numeric retryAfter must not hang');
});

test('retries until success', async () => {
  const engine = new RetryEngine({
    maxAttempts: 5,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });
  const op = failingThen(3);
  const result = await engine.run(op.fn);
  assert.equal(result, 3);
  assert.equal(op.calls, 3);
});

test('retries a rejected promise', async () => {
  const engine = new RetryEngine({
    maxAttempts: 3,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });
  let calls = 0;
  const result = await engine.run(async () => {
    calls++;
    if (calls < 2) throw new Error('transient');
    return 'done';
  });
  assert.equal(result, 'done');
  assert.equal(calls, 2);
});

test('retries a synchronous throw', async () => {
  const engine = new RetryEngine({
    maxAttempts: 3,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });
  let calls = 0;
  const result = await engine.run(() => {
    calls++;
    if (calls === 1) throw new Error('sync-fail');
    return calls;
  });
  assert.equal(result, 2);
});

test('throws the final error when retries are exhausted', async () => {
  const engine = new RetryEngine({
    maxAttempts: 3,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });
  let calls = 0;
  const boom = new Error('final-boom');
  await assert.rejects(
    () =>
      engine.run(() => {
        calls++;
        throw boom;
      }),
    (err: unknown) => err === boom,
  );
  assert.equal(calls, 3);
});

test('throws immediately on a permanent failure', async () => {
  const engine = new RetryEngine({
    maxAttempts: 5,
    strategy: fixed({ delay: 100 }),
  });
  let calls = 0;
  const boom = new Error('permanent');
  await assert.rejects(
    () =>
      engine.run(() => {
        calls++;
        throw boom;
      }),
    (err: unknown) => err === boom,
  );
  assert.equal(calls, 1);
});

test('maxAttempts = 1 runs the operation exactly once', async () => {
  const engine = new RetryEngine({
    maxAttempts: 1,
    classifier: alwaysRetryClassifier,
  });
  let calls = 0;
  await assert.rejects(() =>
    engine.run(() => {
      calls++;
      throw new Error('nope');
    }),
  );
  assert.equal(calls, 1);
});

test('maxAttempts = 0 is rejected at construction', () => {
  assert.throws(() => new RetryEngine({ maxAttempts: 0 }), RangeError);
  assert.throws(() => new RetryEngine({ maxAttempts: -3 }), RangeError);
  assert.throws(() => new RetryEngine({ maxAttempts: 2.5 }), RangeError);
});

test('invalid strategy and classifier shapes are rejected', () => {
  assert.throws(
    () => new RetryEngine({ strategy: {} as never }),
    (err: unknown) => err instanceof TypeError && /strategy/.test((err as Error).message),
  );
  assert.throws(
    () => new RetryEngine({ classifier: {} as never }),
    (err: unknown) => err instanceof TypeError && /classifier/.test((err as Error).message),
  );
});

test('an invalid engine timeout is rejected at construction', () => {
  assert.throws(() => new RetryEngine({ timeout: -1 }), RangeError);
  assert.throws(() => new RetryEngine({ timeout: Number.NaN }), RangeError);
});

test('a RetryBudget instance is used directly without re-normalization', async () => {
  const budget = new RetryBudget({ maxAttempts: 2 });
  const engine = new RetryEngine({
    maxAttempts: 5,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
    budget,
  });
  assert.equal(engine.policy.budget, budget);
  let calls = 0;
  await assert.rejects(() =>
    engine.run(() => {
      calls++;
      throw new Error('nope');
    }),
  );
  assert.equal(calls, 2);
});

test('runWithResult returns execution metadata', async () => {
  const engine = new RetryEngine({
    maxAttempts: 3,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });
  const result = await engine.runWithResult(failingThen(2).fn);
  assert.equal(result.value, 2);
  assert.equal(result.attempts, 2);
  assert.ok(result.duration >= 0);
  assert.ok(result.executionId.length > 0);
  assert.ok(result.totalDelay >= 0);
});

test('runWithResult rejects when exhausted', async () => {
  const engine = new RetryEngine({
    maxAttempts: 2,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });
  await assert.rejects(() =>
    engine.runWithResult(() => {
      throw new Error('boom');
    }),
  );
});

test('execution ids are unique across runs', async () => {
  const engine = new RetryEngine();
  const a = await engine.runWithResult(async () => 1);
  const b = await engine.runWithResult(async () => 2);
  assert.notEqual(a.executionId, b.executionId);
});

test('a custom executionId is honored', async () => {
  const engine = new RetryEngine();
  const result = await engine.runWithResult(async () => 1, { executionId: 'custom-id' });
  assert.equal(result.executionId, 'custom-id');
});

test('the default engine works without any configuration', async () => {
  const engine = new RetryEngine();
  assert.equal(await engine.run(async () => 'works'), 'works');
  assert.equal(engine.policy.maxAttempts, 3);
});

test('strategy getDelay receives the failed attempt number', async () => {
  const seen: number[] = [];
  const engine = new RetryEngine({
    maxAttempts: 4,
    classifier: alwaysRetryClassifier,
    strategy: {
      getDelay: (context) => {
        seen.push(context.attempt);
        return 1;
      },
    },
  });
  await assert.rejects(() =>
    engine.run(() => {
      throw new Error('boom');
    }),
  );
  assert.deepEqual(seen, [1, 2, 3]);
});

test('retryAfter from the classifier overrides the strategy delay', async () => {
  const delays: number[] = [];
  const classifier: RetryClassifier = {
    classify: () => ({ retry: true, reason: 'rate-limit', retryAfter: 5 }),
  };
  const engine = new RetryEngine({
    maxAttempts: 3,
    classifier,
    strategy: fixed({ delay: 1 }),
    hooks: {
      onRetry: (_context, info) => delays.push(info.delay),
    },
  });
  await assert.rejects(() =>
    engine.run(() => {
      throw new Error('rate-limited');
    }),
  );
  assert.deepEqual(delays, [5, 5]);
});

test('the classifier reason is exposed via onRetry', async () => {
  const reasons: (string | undefined)[] = [];
  const engine = new RetryEngine({
    maxAttempts: 3,
    classifier: alwaysRetryClassifier,
    strategy: fixed({ delay: 1 }),
    hooks: {
      onRetry: (_context, info) => reasons.push(info.reason),
    },
  });
  await assert.rejects(() =>
    engine.run(() => {
      throw new Error('boom');
    }),
  );
  assert.deepEqual(reasons, [undefined, undefined]);
});

test('a throwing classifier stops retries and throws the original error', async () => {
  const engine = new RetryEngine({
    maxAttempts: 5,
    strategy: fixed({ delay: 1 }),
    classifier: {
      classify: () => {
        throw new Error('classifier bug');
      },
    },
  });
  let calls = 0;
  const boom = new Error('operation failure');
  await assert.rejects(
    () =>
      engine.run(() => {
        calls++;
        throw boom;
      }),
    (err: unknown) => err === boom,
  );
  assert.equal(calls, 1);
});

test('a throwing strategy stops retries and throws the original error', async () => {
  const engine = new RetryEngine({
    maxAttempts: 5,
    classifier: alwaysRetryClassifier,
    strategy: {
      getDelay: () => {
        throw new Error('strategy bug');
      },
    },
  });
  let calls = 0;
  const boom = new Error('operation failure');
  await assert.rejects(
    () =>
      engine.run(() => {
        calls++;
        throw boom;
      }),
    (err: unknown) => err === boom,
  );
  assert.equal(calls, 1);
});

test('wrapFinalError throws a RetryExhaustedError with the original as cause', async () => {
  const engine = new RetryEngine({
    maxAttempts: 2,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
    wrapFinalError: true,
  });
  const boom = new Error('the-real-error');
  await assert.rejects(
    () =>
      engine.run(() => {
        throw boom;
      }),
    (err: unknown) => {
      assert.ok(err instanceof RetryExhaustedError);
      assert.equal((err as RetryExhaustedError).lastError, boom);
      assert.equal((err as RetryExhaustedError).cause, boom);
      assert.equal((err as RetryExhaustedError).attempts, 2);
      assert.equal((err as RetryExhaustedError).reason, 'max-attempts');
      assert.ok((err as RetryExhaustedError).executionId.length > 0);
      return true;
    },
  );
});

test('the default classifier respects the transient code set', async () => {
  const engine = new RetryEngine({
    maxAttempts: 3,
    strategy: fixed({ delay: 1 }),
  });
  let calls = 0;
  const err = new Error('network down') as NodeJS.ErrnoException;
  err.code = 'ECONNREFUSED';
  const result = await engine.run(() => {
    calls++;
    if (calls === 1) throw err;
    return 'recovered';
  });
  assert.equal(result, 'recovered');
});

test('budget caps attempts via the engine', async () => {
  const engine = new RetryEngine({
    maxAttempts: 10,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
    budget: { maxAttempts: 4 },
  });
  let calls = 0;
  await assert.rejects(() =>
    engine.run(() => {
      calls++;
      throw new Error('boom');
    }),
  );
  assert.equal(calls, 4);
});

test('budget maxTotalDelay stops retries cleanly', async () => {
  const engine = new RetryEngine({
    maxAttempts: 10,
    strategy: fixed({ delay: 50 }),
    classifier: alwaysRetryClassifier,
    budget: { maxTotalDelay: 60 },
  });
  let calls = 0;
  await assert.rejects(() =>
    engine.run(() => {
      calls++;
      throw new Error('boom');
    }),
  );
  assert.equal(calls, 2);
});

test('a shared circuit breaker stops the engine when open', async () => {
  const breaker = new CircuitBreaker({ failureThreshold: 2, resetTimeout: 30_000 });
  const engine = new RetryEngine({
    maxAttempts: 5,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
    circuitBreaker: breaker,
  });
  const boom = new Error('boom');
  await assert.rejects(
    () =>
      engine.run(() => {
        throw boom;
      }),
    (err: unknown) => err === boom,
  );
  assert.equal(breaker.state, 'open');
  await assert.rejects(
    () => engine.run(async () => 1),
    (err: unknown) => err instanceof CircuitOpenError,
  );
});

test('the operation receives the attempt signal', async () => {
  const engine = new RetryEngine();
  const signal = await new Promise<AbortSignal>((resolve) => {
    void engine.run((attemptSignal) => {
      resolve(attemptSignal);
      return 1;
    });
  });
  assert.ok(signal instanceof AbortSignal);
});

test('context metadata is visible to hooks', async () => {
  const seen: Record<string, unknown>[] = [];
  const engine = new RetryEngine({
    hooks: {
      onAttempt: (context) => seen.push({ ...context.metadata }),
    },
  });
  await engine.run(async () => 1, { metadata: { operation: 'payment', customerId: '123' } });
  assert.deepEqual(seen, [{ operation: 'payment', customerId: '123' }]);
});

test('different strategies produce their documented delay sequences', async () => {
  const delaysFor = async (strategy: RetryStrategy): Promise<number[]> => {
    const seen: number[] = [];
    const engine = new RetryEngine({
      maxAttempts: 4,
      classifier: alwaysRetryClassifier,
      strategy,
      hooks: { onRetry: (_c, info) => seen.push(info.delay) },
    });
    await assert.rejects(() =>
      engine.run(() => {
        throw new Error('boom');
      }),
    );
    return seen;
  };
  assert.deepEqual(await delaysFor(fixed({ delay: 5 })), [5, 5, 5]);
  assert.deepEqual(await delaysFor(linear({ initialDelay: 10 })), [10, 20, 30]);
  assert.deepEqual(await delaysFor(exponential({ initialDelay: 10, multiplier: 2, maxDelay: 100 })), [10, 20, 40]);
});

test('AbortError is never retried even by alwaysRetryClassifier', async () => {
  const engine = new RetryEngine({
    maxAttempts: 3,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });
  let calls = 0;
  await assert.rejects(
    () =>
      engine.run(() => {
        calls++;
        throw new AbortError('cancelled');
      }),
    (err: unknown) => err instanceof AbortError,
  );
  assert.equal(calls, 1);
});
