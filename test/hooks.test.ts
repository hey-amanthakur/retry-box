import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RetryEngine } from '../src/engine/retry-engine.js';
import { fixed } from '../src/strategy/index.js';
import { alwaysRetryClassifier } from '../src/classifier/default-classifier.js';

test('hooks fire in lifecycle order for an exhausted run', async () => {
  const events: string[] = [];
  const engine = new RetryEngine({
    maxAttempts: 3,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
    hooks: {
      onAttempt: () => events.push('attempt'),
      onRetry: () => events.push('retry'),
      onFailure: () => events.push('failure'),
      onExhausted: () => events.push('exhausted'),
    },
  });
  await assert.rejects(() =>
    engine.run(() => {
      throw new Error('boom');
    }),
  );
  assert.deepEqual(events, [
    'attempt',
    'failure',
    'retry',
    'attempt',
    'failure',
    'retry',
    'attempt',
    'failure',
    'exhausted',
  ]);
});

test('onSuccess fires once with the value and attempt context', async () => {
  const attempts: number[] = [];
  const values: unknown[] = [];
  const engine = new RetryEngine({
    maxAttempts: 3,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
    hooks: {
      onSuccess: (context, value) => {
        attempts.push(context.attempt);
        values.push(value);
      },
    },
  });
  let calls = 0;
  await engine.run(() => {
    calls++;
    if (calls < 3) throw new Error('retry-me');
    return 'ok';
  });
  assert.deepEqual(attempts, [3]);
  assert.deepEqual(values, ['ok']);
});

test('onAttempt reports increasing attempt numbers', async () => {
  const attempts: number[] = [];
  const engine = new RetryEngine({
    maxAttempts: 3,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
    hooks: {
      onAttempt: (context) => attempts.push(context.attempt),
    },
  });
  await assert.rejects(() =>
    engine.run(() => {
      throw new Error('boom');
    }),
  );
  assert.deepEqual(attempts, [1, 2, 3]);
});

test('onRetry exposes delay, executionId and timestamp', async () => {
  const infos: Array<Record<string, unknown>> = [];
  let executionId = '';
  const engine = new RetryEngine({
    maxAttempts: 2,
    strategy: fixed({ delay: 5 }),
    classifier: alwaysRetryClassifier,
    hooks: {
      onRetry: (context, info) => {
        executionId = context.executionId;
        infos.push({ ...info, attempt: context.attempt, elapsedTime: context.elapsedTime, timestamp: context.timestamp });
      },
    },
  });
  await assert.rejects(() =>
    engine.run(() => {
      throw new Error('boom');
    }),
  );
  assert.equal(infos.length, 1);
  assert.equal(infos[0].delay, 5);
  assert.equal(infos[0].attempt, 1);
  assert.equal(infos[0].retryAfter, undefined);
  assert.ok(executionId.length > 0);
  assert.ok((infos[0].timestamp as number) > 0);
  assert.ok((infos[0].elapsedTime as number) >= 0);
});

test('onExhausted receives the final error and reason', async () => {
  let seenError: unknown;
  let seenReason = '';
  const boom = new Error('final');
  const engine = new RetryEngine({
    maxAttempts: 2,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
    hooks: {
      onExhausted: (_context, error, info) => {
        seenError = error;
        seenReason = info.reason;
      },
    },
  });
  await assert.rejects(() =>
    engine.run(() => {
      throw boom;
    }),
  );
  assert.equal(seenError, boom);
  assert.equal(seenReason, 'max-attempts');
});

test('onExhausted fires for permanent failures too', async () => {
  let seenReason = '';
  const engine = new RetryEngine({
    maxAttempts: 5,
    hooks: {
      onExhausted: (_context, _error, info) => {
        seenReason = info.reason;
      },
    },
  });
  await assert.rejects(() =>
    engine.run(() => {
      throw new Error('permanent');
    }),
  );
  assert.equal(seenReason, 'permanent');
});

test('a throwing hook is isolated and does not break execution', async () => {
  const engine = new RetryEngine({
    maxAttempts: 3,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
    hooks: {
      onAttempt: () => {
        throw new Error('hook bug');
      },
      onRetry: () => {
        throw new Error('hook bug too');
      },
      onSuccess: () => {
        throw new Error('success hook bug');
      },
    },
  });
  let calls = 0;
  const result = await engine.run(() => {
    calls++;
    if (calls < 2) throw new Error('transient');
    return 'survived';
  });
  assert.equal(result, 'survived');
  assert.equal(calls, 2);
});

test('hooks observe the last error on failure', async () => {
  const errors: unknown[] = [];
  const boom = new Error('observed');
  const engine = new RetryEngine({
    maxAttempts: 2,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
    hooks: {
      onFailure: (_context, error) => errors.push(error),
    },
  });
  await assert.rejects(() =>
    engine.run(() => {
      throw boom;
    }),
  );
  assert.deepEqual(errors, [boom, boom]);
});

test('onSuccess is not called when the run fails', async () => {
  let successes = 0;
  const engine = new RetryEngine({
    maxAttempts: 2,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
    hooks: {
      onSuccess: () => successes++,
    },
  });
  await assert.rejects(() =>
    engine.run(() => {
      throw new Error('boom');
    }),
  );
  assert.equal(successes, 0);
});
