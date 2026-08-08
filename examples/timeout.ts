import { RetryEngine, TimeoutError, alwaysRetryClassifier } from '../src/index.js';

// Per-attempt timeout: every attempt gets a fresh window. A TimeoutError is
// produced and, by default, treated as retryable.

// Engine-wide default timeout.
const withDefault = new RetryEngine({
  maxAttempts: 3,
  timeout: 1_000,
});

// Per-call timeout overrides the engine default; 0 disables it.
const engine = new RetryEngine({ maxAttempts: 3 });

const hang = () => new Promise<never>(() => {});

try {
  await engine.run(hang, { timeout: 500 });
} catch (error) {
  if (error instanceof TimeoutError) {
    console.log(`attempt ${error.attempt} timed out after ${error.timeoutMs}ms`);
  }
}

// Cooperative operations receive an AbortSignal so they can stop early and
// save the timeout penalty.
const cooperative = (signal: AbortSignal) =>
  new Promise<never>((_resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('slow')), 5_000);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });

try {
  await engine.run(cooperative, { timeout: 500 });
} catch (error) {
  console.log('cooperative operation aborted with:', (error as Error).name);
}

// Timeout + retries with alwaysRetryClassifier will keep retrying until
// maxAttempts, giving a slow dependency every attempt a fresh window.
const resilient = new RetryEngine({
  maxAttempts: 4,
  timeout: 200,
  classifier: alwaysRetryClassifier,
});
try {
  await resilient.run(hang);
} catch {
  console.log('gave up after 4 timed-out attempts');
}
