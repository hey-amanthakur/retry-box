import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exponential } from '../src/strategy/exponential.js';
import { makeContext } from './helpers.js';

test('exponential grows by the multiplier', () => {
  const strategy = exponential({ initialDelay: 1000, multiplier: 2, maxDelay: 100000 });
  assert.equal(strategy.getDelay(makeContext({ attempt: 1 })), 1000);
  assert.equal(strategy.getDelay(makeContext({ attempt: 2 })), 2000);
  assert.equal(strategy.getDelay(makeContext({ attempt: 3 })), 4000);
  assert.equal(strategy.getDelay(makeContext({ attempt: 4 })), 8000);
  assert.equal(strategy.getDelay(makeContext({ attempt: 5 })), 16000);
});

test('exponential caps at maxDelay', () => {
  const strategy = exponential({ initialDelay: 1000, multiplier: 2, maxDelay: 3000 });
  assert.equal(strategy.getDelay(makeContext({ attempt: 1 })), 1000);
  assert.equal(strategy.getDelay(makeContext({ attempt: 2 })), 2000);
  assert.equal(strategy.getDelay(makeContext({ attempt: 3 })), 3000);
  assert.equal(strategy.getDelay(makeContext({ attempt: 100 })), 3000);
});

test('exponential survives overflow for very large attempt counts', () => {
  const strategy = exponential({ initialDelay: 1000, multiplier: 2, maxDelay: 30000 });
  assert.equal(strategy.getDelay(makeContext({ attempt: 1e9 })), 30000);
});

test('exponential uses defaults when options are omitted', () => {
  const strategy = exponential();
  assert.equal(strategy.getDelay(makeContext({ attempt: 1 })), 200);
  assert.equal(strategy.getDelay(makeContext({ attempt: 2 })), 400);
  assert.equal(strategy.getDelay(makeContext({ attempt: 20 })), 10000);
});

test('exponential with multiplier 1 behaves like fixed', () => {
  const strategy = exponential({ initialDelay: 500, multiplier: 1, maxDelay: 10000 });
  assert.equal(strategy.getDelay(makeContext({ attempt: 1 })), 500);
  assert.equal(strategy.getDelay(makeContext({ attempt: 5 })), 500);
});

test('exponential rejects an invalid multiplier', () => {
  assert.throws(() => exponential({ multiplier: 0 }), RangeError);
  assert.throws(() => exponential({ multiplier: -2 }), RangeError);
  assert.throws(() => exponential({ multiplier: Number.NaN }), RangeError);
});

test('exponential rejects an invalid initialDelay', () => {
  assert.throws(() => exponential({ initialDelay: -1 }), RangeError);
});

test('exponential rejects an invalid maxDelay', () => {
  assert.throws(() => exponential({ maxDelay: -1 }), RangeError);
});
