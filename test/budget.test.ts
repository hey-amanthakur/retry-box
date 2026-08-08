import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RetryBudget } from '../src/budget/retry-budget.js';
import { makeContext } from './helpers.js';

test('no limits means always allowed', () => {
  const budget = new RetryBudget();
  const check = budget.permitsRetry(makeContext({ attempt: 100 }), 1e9);
  assert.equal(check.allowed, true);
});

test('maxAttempts stops retries once the cap would be exceeded', () => {
  const budget = new RetryBudget({ maxAttempts: 5 });
  assert.equal(budget.permitsRetry(makeContext({ attempt: 4 }), 0).allowed, true);
  assert.equal(budget.permitsRetry(makeContext({ attempt: 5 }), 0).allowed, false);
  assert.equal(budget.permitsRetry(makeContext({ attempt: 5 }), 0).reason, 'max-attempts');
});

test('maxDuration accounts for the next delay', () => {
  const budget = new RetryBudget({ maxDuration: 100 });
  assert.equal(budget.permitsRetry(makeContext({ elapsedTime: 50 }), 40).allowed, true);
  assert.equal(budget.permitsRetry(makeContext({ elapsedTime: 50 }), 60).allowed, false);
  assert.equal(budget.permitsRetry(makeContext({ elapsedTime: 50 }), 60).reason, 'max-duration');
});

test('maxTotalDelay caps the sum of delays', () => {
  const budget = new RetryBudget({ maxTotalDelay: 100 });
  assert.equal(budget.permitsRetry(makeContext({ totalDelay: 60 }), 40).allowed, true);
  assert.equal(budget.permitsRetry(makeContext({ totalDelay: 60 }), 41).allowed, false);
  assert.equal(
    budget.permitsRetry(makeContext({ totalDelay: 60 }), 41).reason,
    'max-total-delay',
  );
});

test('the same budget instance is safe across executions (no shared state)', () => {
  const budget = new RetryBudget({ maxTotalDelay: 10 });
  const a = budget.permitsRetry(makeContext({ totalDelay: 0 }), 5);
  const b = budget.permitsRetry(makeContext({ totalDelay: 0 }), 5);
  assert.equal(a.allowed, true);
  assert.equal(b.allowed, true);
});

test('rejects invalid configuration', () => {
  assert.throws(() => new RetryBudget({ maxAttempts: -1 }), RangeError);
  assert.throws(() => new RetryBudget({ maxAttempts: 1.5 }), RangeError);
  assert.throws(() => new RetryBudget({ maxDuration: Number.NaN }), RangeError);
  assert.throws(() => new RetryBudget({ maxTotalDelay: -5 }), RangeError);
});
