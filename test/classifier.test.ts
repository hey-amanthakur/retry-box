import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TRANSIENT_ERROR_CODES,
  alwaysRetryClassifier,
  defaultClassifier,
} from '../src/classifier/default-classifier.js';
import {
  AbortError,
  CircuitOpenError,
  TimeoutError,
} from '../src/errors/errors.js';
import { makeContext } from './helpers.js';

function nodeError(code: string): NodeJS.ErrnoException {
  const err = new Error(`boom (${code})`);
  (err as NodeJS.ErrnoException).code = code;
  return err as NodeJS.ErrnoException;
}

test('default classifier retries known transient node error codes', () => {
  for (const code of ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN', 'EPIPE']) {
    const decision = defaultClassifier.classify(nodeError(code), makeContext());
    assert.equal(decision.retry, true, `${code} should be retryable`);
  }
});

test('default classifier treats unclassified errors as permanent', () => {
  const decision = defaultClassifier.classify(new Error('boom'), makeContext());
  assert.equal(decision.retry, false);
  assert.equal(decision.reason, 'unclassified');
});

test('default classifier never retries cancellation', () => {
  assert.equal(defaultClassifier.classify(new AbortError(), makeContext()).retry, false);
  assert.equal(defaultClassifier.classify(new DOMException('x', 'AbortError'), makeContext()).retry, false);
  const fake = new Error('aborted');
  fake.name = 'AbortError';
  assert.equal(defaultClassifier.classify(fake, makeContext()).retry, false);
});

test('default classifier retries TimeoutError', () => {
  const timeout = new TimeoutError('took too long', { timeoutMs: 100, attempt: 1 });
  assert.equal(defaultClassifier.classify(timeout, makeContext()).retry, true);
});

test('default classifier never retries a circuit open error', () => {
  const decision = defaultClassifier.classify(new CircuitOpenError('open'), makeContext());
  assert.equal(decision.retry, false);
});

test('default classifier retries a non-Error with a transient code', () => {
  const decision = defaultClassifier.classify({ code: 'ECONNRESET' }, makeContext());
  assert.equal(decision.retry, true);
});

test('default classifier treats primitive throws as unclassified', () => {
  assert.equal(defaultClassifier.classify('just a string', makeContext()).retry, false);
  assert.equal(defaultClassifier.classify(42, makeContext()).retry, false);
  assert.equal(defaultClassifier.classify(undefined, makeContext()).retry, false);
});

test('TRANSIENT_ERROR_CODES is a set of known codes', () => {
  assert.ok(TRANSIENT_ERROR_CODES.has('ECONNRESET'));
  assert.ok(TRANSIENT_ERROR_CODES.has('EAI_AGAIN'));
  assert.ok(!TRANSIENT_ERROR_CODES.has('ENOENT'));
});

test('alwaysRetryClassifier retries any error except cancellation', () => {
  assert.equal(alwaysRetryClassifier.classify(new Error('anything'), makeContext()).retry, true);
  assert.equal(alwaysRetryClassifier.classify(new Error('also'), makeContext()).retry, true);
  assert.equal(alwaysRetryClassifier.classify(new AbortError(), makeContext()).retry, false);
});
