import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixed } from '../src/strategy/fixed.js';
import { makeContext } from './helpers.js';

test('fixed returns a constant delay across attempts', () => {
  const strategy = fixed({ delay: 5000 });
  for (const attempt of [1, 2, 3, 4]) {
    assert.equal(strategy.getDelay(makeContext({ attempt })), 5000);
  }
});

test('fixed supports zero delay', () => {
  const strategy = fixed({ delay: 0 });
  assert.equal(strategy.getDelay(makeContext()), 0);
});

test('fixed with deterministic jitter stays within [0, delay]', () => {
  const strategy = fixed({ delay: 5000, jitter: { type: 'full', deterministic: true, seed: 'x' } });
  for (let attempt = 1; attempt <= 20; attempt++) {
    const value = strategy.getDelay(makeContext({ attempt }));
    assert.ok(value >= 0 && value <= 5000, `delay ${value} out of range`);
  }
});

test('fixed with equal jitter stays within [delay/2, delay]', () => {
  const strategy = fixed({ delay: 1000, jitter: { type: 'equal', deterministic: true, seed: 'x' } });
  for (let attempt = 1; attempt <= 20; attempt++) {
    const value = strategy.getDelay(makeContext({ attempt }));
    assert.ok(value >= 500 && value <= 1000, `delay ${value} out of range`);
  }
});

test('fixed rejects a negative delay', () => {
  assert.throws(() => fixed({ delay: -1 }), RangeError);
});

test('fixed rejects a NaN delay', () => {
  assert.throws(() => fixed({ delay: Number.NaN }), RangeError);
});

test('fixed rejects an infinite delay', () => {
  assert.throws(() => fixed({ delay: Number.POSITIVE_INFINITY }), RangeError);
});
