import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RetryEngine } from '../src/engine/retry-engine.js';
import { TimeoutError } from '../src/errors/errors.js';
import { sleep } from '../src/timeout/timeout.js';

function never(): Promise<never> {
  return new Promise<never>(() => {});
}

test('a per-attempt timeout rejects with TimeoutError', async () => {
  const engine = new RetryEngine({ maxAttempts: 1 });
  await assert.rejects(
    () => engine.run(never, { timeout: 20 }),
    (err: unknown) => {
      assert.ok(err instanceof TimeoutError);
      assert.equal((err as TimeoutError).name, 'TimeoutError');
      assert.equal((err as TimeoutError).timeoutMs, 20);
      assert.equal((err as TimeoutError).attempt, 1);
      return true;
    },
  );
});

test('a cooperative operation can stop itself on timeout', async () => {
  const engine = new RetryEngine({ maxAttempts: 1 });
  const slow = (signal: AbortSignal) =>
    new Promise<never>((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  await assert.rejects(() => engine.run(slow, { timeout: 20 }), (err: unknown) => {
    assert.ok(err instanceof TimeoutError);
    return true;
  });
});

test('a quick operation succeeds within the timeout', async () => {
  const engine = new RetryEngine({ maxAttempts: 1 });
  const result = await engine.run(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return 'fast';
  }, { timeout: 200 });
  assert.equal(result, 'fast');
});

test('timeout 0 disables the per-attempt timeout', async () => {
  const engine = new RetryEngine({ maxAttempts: 1 });
  const result = await engine.run(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return 'slow-but-ok';
  }, { timeout: 0 });
  assert.equal(result, 'slow-but-ok');
});

test('each attempt gets a fresh timeout window', async () => {
  const engine = new RetryEngine({
    maxAttempts: 3,
    strategy: { getDelay: () => 1 },
    classifier: { classify: () => ({ retry: true }) },
  });
  let calls = 0;
  const result = await engine.run(async () => {
    calls++;
    if (calls < 3) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      throw new Error('slow-fail');
    }
    return 'done';
  }, { timeout: 100 });
  assert.equal(result, 'done');
  assert.equal(calls, 3);
});

test('the engine-level timeout default applies per attempt', async () => {
  const engine = new RetryEngine({ maxAttempts: 1, timeout: 15 });
  await assert.rejects(() => engine.run(never), (err: unknown) => {
    assert.ok(err instanceof TimeoutError);
    assert.equal((err as TimeoutError).timeoutMs, 15);
    return true;
  });
});

test('per-call timeout overrides the engine default', async () => {
  const engine = new RetryEngine({ maxAttempts: 1, timeout: 200 });
  await assert.rejects(() => engine.run(never, { timeout: 15 }), (err: unknown) => {
    assert.ok(err instanceof TimeoutError);
    assert.equal((err as TimeoutError).timeoutMs, 15);
    return true;
  });
});

test('sleep rejects immediately on an already-aborted signal', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(() => sleep(1000, controller.signal), (err: unknown) => {
    assert.ok(err instanceof Error);
    assert.equal((err as Error).name, 'AbortError');
    return true;
  });
});
