import {
  AbortError,
  CircuitOpenError,
  RetryEngine,
  RetryExhaustedError,
  TimeoutError,
  fixed,
} from '../src/index.js';

// By default the engine throws the ORIGINAL last error when retries are
// exhausted, so existing catch blocks keep working unchanged.
const plain = new RetryEngine({ maxAttempts: 3, strategy: fixed({ delay: 10 }) });

try {
  await plain.run(() => {
    throw new Error('original failure');
  });
} catch (error) {
  console.log('default: original error preserved ->', (error as Error).message);
}

// Opt in to a RetryExhaustedError wrapper with the original error as `cause`.
const wrapped = new RetryEngine({
  maxAttempts: 3,
  strategy: fixed({ delay: 10 }),
  wrapFinalError: true,
});

try {
  await wrapped.run(() => {
    throw new Error('original failure');
  });
} catch (error) {
  if (error instanceof RetryExhaustedError) {
    console.log({
      name: error.name,
      reason: error.reason,
      attempts: error.attempts,
      cause: (error.cause as Error).message,
      executionId: error.executionId,
    });
  }
}

// Distinguishable error types:
//  - TimeoutError: an attempt exceeded its per-attempt timeout.
//  - AbortError:  the execution was cancelled via AbortSignal.
//  - CircuitOpenError: a circuit breaker rejected the call before it started.
console.log('error types:', {
  timeout: new TimeoutError('took too long', { timeoutMs: 100, attempt: 1 }).name,
  abort: new AbortError().name,
  circuit: new CircuitOpenError('open').name,
});
