import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyJitter,
  normalizeJitter,
  seededRandom,
} from '../src/strategy/jitter.js';
import type { RetryContext } from '../src/types/retry-context.js';
import { makeContext } from './helpers.js';

function context(overrides: Partial<RetryContext> = {}): RetryContext {
  return makeContext(overrides);
}

test('normalizeJitter maps true to full random jitter', () => {
  assert.deepEqual(normalizeJitter(true), { type: 'full', deterministic: false });
});

test('normalizeJitter returns null when disabled', () => {
  assert.equal(normalizeJitter(false), null);
  assert.equal(normalizeJitter(undefined), null);
  assert.equal(normalizeJitter(null), null);
});

test('normalizeJitter applies defaults to a config object', () => {
  assert.deepEqual(normalizeJitter({}), { type: 'full', deterministic: false });
  assert.deepEqual(normalizeJitter({ type: 'equal' }), {
    type: 'equal',
    deterministic: false,
  });
});

test('applyJitter returns the base unchanged when disabled', () => {
  assert.equal(applyJitter(1000, context(), false), 1000);
  assert.equal(applyJitter(1000, context(), undefined), 1000);
});

test('deterministic full jitter is reproducible and bounded', () => {
  const a = applyJitter(1000, context({ executionId: 'abc', attempt: 2 }), {
    type: 'full',
    deterministic: true,
  });
  const b = applyJitter(1000, context({ executionId: 'abc', attempt: 2 }), {
    type: 'full',
    deterministic: true,
  });
  assert.equal(a, b);
  assert.ok(a >= 0 && a <= 1000, `delay ${a} out of range`);
});

test('deterministic jitter differs per attempt for the same execution', () => {
  const d1 = applyJitter(1000, context({ executionId: 'abc', attempt: 1 }), {
    type: 'full',
    deterministic: true,
  });
  const d2 = applyJitter(1000, context({ executionId: 'abc', attempt: 2 }), {
    type: 'full',
    deterministic: true,
  });
  assert.notEqual(d1, d2);
});

test('deterministic jitter differs across execution ids', () => {
  const a = applyJitter(1000, context({ executionId: 'one', attempt: 1 }), {
    type: 'full',
    deterministic: true,
  });
  const b = applyJitter(1000, context({ executionId: 'two', attempt: 1 }), {
    type: 'full',
    deterministic: true,
  });
  assert.notEqual(a, b);
});

test('a custom seed overrides the execution id', () => {
  const a = applyJitter(1000, context({ executionId: 'ignored', attempt: 1 }), {
    type: 'full',
    deterministic: true,
    seed: 'fixed-seed',
  });
  const b = applyJitter(1000, context({ executionId: 'also-ignored', attempt: 1 }), {
    type: 'full',
    deterministic: true,
    seed: 'fixed-seed',
  });
  assert.equal(a, b);
});

test('equal jitter stays within [base/2, base]', () => {
  for (let i = 0; i < 50; i++) {
    const value = applyJitter(1000, context({ attempt: i + 1 }), { type: 'equal' });
    assert.ok(value >= 500 && value <= 1000, `value ${value} out of range`);
  }
});

test('decorrelated jitter uses the previous delay and stays capped', () => {
  const cap = 5000;
  const base = 1000;
  const jitter = { type: 'decorrelated' } as const;
  const first = applyJitter(base, context({ attempt: 1, lastDelay: 0 }), jitter, cap);
  assert.ok(first >= base && first <= cap, `first ${first} out of range`);

  const second = applyJitter(base, context({ attempt: 2, lastDelay: first }), jitter, cap);
  assert.ok(second >= first && second <= cap, `second ${second} out of range`);
});

test('seededRandom is deterministic for the same seed', () => {
  const a = seededRandom('seed-a');
  const b = seededRandom('seed-a');
  assert.equal(a(), b());
  assert.equal(a(), b());
});

test('seededRandom produces values in [0, 1)', () => {
  const rng = seededRandom('another');
  for (let i = 0; i < 100; i++) {
    const value = rng();
    assert.ok(value >= 0 && value < 1, `value ${value} out of range`);
  }
});
