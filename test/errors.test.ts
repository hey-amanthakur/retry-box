import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AbortError,
  CircuitOpenError,
  RetryExhaustedError,
  TimeoutError,
} from '../src/errors/errors.js';

test('AbortError has the standard name and is an Error', () => {
  const err = new AbortError();
  assert.ok(err instanceof Error);
  assert.equal(err.name, 'AbortError');
  assert.equal(err.message, 'The operation was aborted');
  const custom = new AbortError('custom message');
  assert.equal(custom.message, 'custom message');
});

test('TimeoutError carries timeout metadata', () => {
  const err = new TimeoutError('slow', { timeoutMs: 500, attempt: 2 });
  assert.ok(err instanceof Error);
  assert.equal(err.name, 'TimeoutError');
  assert.equal(err.timeoutMs, 500);
  assert.equal(err.attempt, 2);
});

test('CircuitOpenError carries the state', () => {
  const err = new CircuitOpenError('open');
  assert.ok(err instanceof Error);
  assert.equal(err.name, 'CircuitOpenError');
  assert.equal(err.state, 'open');
});

test('RetryExhaustedError carries metadata and preserves the cause', () => {
  const cause = new Error('root cause');
  const err = new RetryExhaustedError('gave up', {
    executionId: 'exec-1',
    attempts: 4,
    lastError: cause,
    elapsedTime: 123,
    totalDelay: 456,
    reason: 'max-attempts',
  });
  assert.ok(err instanceof Error);
  assert.equal(err.name, 'RetryExhaustedError');
  assert.equal(err.executionId, 'exec-1');
  assert.equal(err.attempts, 4);
  assert.equal(err.lastError, cause);
  assert.equal(err.cause, cause);
  assert.equal(err.elapsedTime, 123);
  assert.equal(err.totalDelay, 456);
  assert.equal(err.reason, 'max-attempts');
});
