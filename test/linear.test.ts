import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linear } from '../src/strategy/linear.js';
import { makeContext } from './helpers.js';

test('linear uses initialDelay as increment by default', () => {
  const strategy = linear({ initialDelay: 1000 });
  assert.equal(strategy.getDelay(makeContext({ attempt: 1 })), 1000);
  assert.equal(strategy.getDelay(makeContext({ attempt: 2 })), 2000);
  assert.equal(strategy.getDelay(makeContext({ attempt: 3 })), 3000);
  assert.equal(strategy.getDelay(makeContext({ attempt: 4 })), 4000);
});

test('linear supports a custom increment', () => {
  const strategy = linear({ initialDelay: 1000, increment: 500 });
  assert.equal(strategy.getDelay(makeContext({ attempt: 1 })), 1000);
  assert.equal(strategy.getDelay(makeContext({ attempt: 2 })), 1500);
  assert.equal(strategy.getDelay(makeContext({ attempt: 3 })), 2000);
});

test('linear caps at maxDelay', () => {
  const strategy = linear({ initialDelay: 1000, increment: 1000, maxDelay: 3500 });
  assert.equal(strategy.getDelay(makeContext({ attempt: 1 })), 1000);
  assert.equal(strategy.getDelay(makeContext({ attempt: 2 })), 2000);
  assert.equal(strategy.getDelay(makeContext({ attempt: 3 })), 3000);
  assert.equal(strategy.getDelay(makeContext({ attempt: 4 })), 3500);
  assert.equal(strategy.getDelay(makeContext({ attempt: 10 })), 3500);
});

test('linear survives a huge attempt count without overflow', () => {
  const strategy = linear({ initialDelay: 10, maxDelay: 50 });
  assert.equal(strategy.getDelay(makeContext({ attempt: 1e9 })), 50);
});

test('linear rejects an invalid initialDelay', () => {
  assert.throws(() => linear({ initialDelay: -1 }), RangeError);
  assert.throws(() => linear({ initialDelay: Number.NaN }), RangeError);
});

test('linear rejects an invalid increment', () => {
  assert.throws(() => linear({ initialDelay: 100, increment: -5 }), RangeError);
});

test('linear rejects an invalid maxDelay', () => {
  assert.throws(() => linear({ initialDelay: 100, maxDelay: -1 }), RangeError);
});
