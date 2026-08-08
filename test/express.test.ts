import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retryMiddleware } from '../src/adapters/express.js';
import { RetryEngine } from '../src/engine/retry-engine.js';
import { fixed } from '../src/strategy/index.js';
import { alwaysRetryClassifier } from '../src/classifier/default-classifier.js';

function fakeRes() {
  let resolveDone: (value: unknown) => void = () => {};
  const done = new Promise<unknown>((resolve) => {
    resolveDone = resolve;
  });
  const res = {
    json: (body: unknown) => {
      resolveDone(body);
      return res;
    },
    status: () => res,
    writableEnded: false,
  };
  return { res, done };
}

test('wraps a handler that succeeds after retries', async () => {
  const engine = new RetryEngine({
    maxAttempts: 4,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });
  const wrapped = retryMiddleware({ engine })((req: any, res: any, _next: any) => {
    req.calls = (req.calls ?? 0) + 1;
    if ((req.calls as number) < 3) throw new Error('flaky');
    res.json({ ok: true });
  });

  const { res, done } = fakeRes();
  const req = { calls: 0 };
  wrapped(req as never, res as never, () => {});
  const body = await done;
  assert.deepEqual(body, { ok: true });
  assert.equal(req.calls, 3);
});

test('forwards the final error to next after retries are exhausted', async () => {
  const engine = new RetryEngine({
    maxAttempts: 2,
    strategy: fixed({ delay: 1 }),
    classifier: alwaysRetryClassifier,
  });
  const wrapped = retryMiddleware({ engine })(() => {
    throw new Error('always-fails');
  });

  let forwarded: unknown;
  const next = (err?: unknown) => {
    forwarded = err;
  };
  await new Promise<void>((resolve) => {
    const done = () => {
      resolve();
    };
    wrapped({} as never, { json: () => undefined, status: () => undefined } as never, (err?: unknown) => {
      next(err);
      done();
    });
  });
  assert.ok(forwarded instanceof Error);
  assert.equal((forwarded as Error).message, 'always-fails');
});
