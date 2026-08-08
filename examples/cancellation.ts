import { RetryEngine, AbortError, fixed, alwaysRetryClassifier } from '../src/index.js';

const engine = new RetryEngine({
  maxAttempts: 10,
  strategy: fixed({ delay: 1_000 }),
  classifier: alwaysRetryClassifier,
});

// A single AbortSignal cancels the whole execution — including pending retry
// delays. AbortError is never retried.
const controller = new AbortController();

const job = engine
  .run(
    async (signal) => {
      if (signal.aborted) throw new AbortError();
      throw new Error('flaky');
    },
    { signal: controller.signal },
  )
  .catch((error) => console.log('job stopped with:', (error as Error).name));

setTimeout(() => controller.abort(), 300); // cancel after 300ms
await job;

// Custom abort reasons are preserved when they are Errors.
const custom = new AbortController();
custom.abort(new Error('shutting down'));
try {
  await engine.run(async () => 'cancelled-before-start', { signal: custom.signal });
} catch (error) {
  console.log('custom reason:', (error as Error).message);
}

// An already-aborted signal fails immediately without running the operation.
const preAborted = new AbortController();
preAborted.abort();
let calls = 0;
try {
  await engine.run(() => {
    calls++;
    return 1;
  }, { signal: preAborted.signal });
} catch (error) {
  console.log('operation never ran, calls =', calls, ', error:', (error as Error).name);
}
