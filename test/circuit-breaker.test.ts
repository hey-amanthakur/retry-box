import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CircuitBreaker } from '../src/circuit-breaker/circuit-breaker.js';
import { CircuitOpenError } from '../src/errors/errors.js';

test('starts closed', () => {
  const breaker = new CircuitBreaker();
  assert.equal(breaker.state, 'closed');
  assert.equal(breaker.isOpen(), false);
});

test('a successful execute leaves the circuit closed', async () => {
  const breaker = new CircuitBreaker();
  assert.equal(await breaker.execute(async () => 42), 42);
  assert.equal(breaker.state, 'closed');
});

test('opens after failureThreshold consecutive failures', async () => {
  const breaker = new CircuitBreaker({ failureThreshold: 3 });
  const op = async () => {
    throw new Error('boom');
  };
  await assert.rejects(() => breaker.execute(op));
  await assert.rejects(() => breaker.execute(op));
  assert.equal(breaker.state, 'closed');
  await assert.rejects(() => breaker.execute(op));
  assert.equal(breaker.state, 'open');
  assert.equal(breaker.isOpen(), true);
  assert.equal(breaker.failureCount, 0);
});

test('a success resets the failure counter', async () => {
  const breaker = new CircuitBreaker({ failureThreshold: 3 });
  for (let i = 0; i < 2; i++) {
    await assert.rejects(() => breaker.execute(async () => { throw new Error('x'); }));
  }
  assert.equal(breaker.failureCount, 2);
  await breaker.execute(async () => 1);
  assert.equal(breaker.failureCount, 0);
  assert.equal(breaker.state, 'closed');
});

test('an open breaker rejects calls with CircuitOpenError', async () => {
  const breaker = new CircuitBreaker({ failureThreshold: 1 });
  await assert.rejects(() => breaker.execute(async () => { throw new Error('boom'); }));
  assert.equal(breaker.state, 'open');
  await assert.rejects(() => breaker.execute(async () => 1), (err: unknown) => {
    assert.ok(err instanceof CircuitOpenError);
    assert.equal((err as CircuitOpenError).state, 'open');
    return true;
  });
});

test('moves to half-open lazily after resetTimeout', async () => {
  const breaker = new CircuitBreaker({
    failureThreshold: 1,
    resetTimeout: 20,
  });
  await assert.rejects(() => breaker.execute(async () => { throw new Error('boom'); }));
  assert.equal(breaker.state, 'open');
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(breaker.state, 'half-open');
});

test('a half-open success closes the circuit', async () => {
  const breaker = new CircuitBreaker({ failureThreshold: 1, resetTimeout: 10 });
  await assert.rejects(() => breaker.execute(async () => { throw new Error('boom'); }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(breaker.state, 'half-open');
  assert.equal(await breaker.execute(async () => 'ok'), 'ok');
  assert.equal(breaker.state, 'closed');
});

test('a half-open failure reopens the circuit', async () => {
  const breaker = new CircuitBreaker({ failureThreshold: 1, resetTimeout: 10 });
  await assert.rejects(() => breaker.execute(async () => { throw new Error('boom'); }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  await assert.rejects(() => breaker.execute(async () => { throw new Error('still-bad'); }));
  assert.equal(breaker.state, 'open');
});

test('halfOpenMaxAttempts allows exactly one concurrent trial', async () => {
  let rejections = 0;
  const breaker = new CircuitBreaker({
    failureThreshold: 1,
    resetTimeout: 5,
    halfOpenMaxAttempts: 1,
    hooks: {
      onReject: () => {
        rejections++;
      },
    },
  });
  await assert.rejects(() => breaker.execute(async () => { throw new Error('boom'); }));
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(breaker.state, 'half-open');

  let allowed = 0;
  let rejected = 0;
  await Promise.all(
    Array.from({ length: 10 }, () =>
      breaker
        .execute(async () => {
          allowed++;
          return 1;
        })
        .catch(() => {
          rejected++;
        }),
    ),
  );
  assert.equal(allowed, 1);
  assert.equal(rejected, 9);
  assert.equal(rejections, 9);
});

test('reset() forces the circuit closed', async () => {
  const breaker = new CircuitBreaker({ failureThreshold: 1 });
  await assert.rejects(() => breaker.execute(async () => { throw new Error('boom'); }));
  assert.equal(breaker.state, 'open');
  breaker.reset();
  assert.equal(breaker.state, 'closed');
  assert.equal(await breaker.execute(async () => 7), 7);
});

test('hooks fire on state transitions', async () => {
  const events: string[] = [];
  const breaker = new CircuitBreaker({
    failureThreshold: 1,
    resetTimeout: 5,
    hooks: {
      onOpen: () => events.push('open'),
      onHalfOpen: () => events.push('half-open'),
      onClose: () => events.push('close'),
      onReject: () => events.push('reject'),
    },
  });
  await assert.rejects(() => breaker.execute(async () => { throw new Error('boom'); }));
  assert.deepEqual(events, ['open']);
  await assert.rejects(() => breaker.execute(async () => 1));
  assert.deepEqual(events, ['open', 'reject']);
  await new Promise((resolve) => setTimeout(resolve, 15));
  await breaker.execute(async () => 1);
  assert.deepEqual(events, ['open', 'reject', 'half-open', 'close']);
});

test('rejects invalid configuration', () => {
  assert.throws(() => new CircuitBreaker({ failureThreshold: 0 }), RangeError);
  assert.throws(() => new CircuitBreaker({ failureThreshold: 1.5 }), RangeError);
  assert.throws(() => new CircuitBreaker({ halfOpenMaxAttempts: 0 }), RangeError);
  assert.throws(() => new CircuitBreaker({ resetTimeout: -1 }), RangeError);
});
