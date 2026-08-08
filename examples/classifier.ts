import {
  RetryEngine,
  alwaysRetryClassifier,
  defaultClassifier,
  exponential,
  type RetryClassifier,
} from '../src/index.js';

// Default: retries only well-known transient failures (ECONNRESET, ETIMEDOUT,
// EAI_AGAIN, ...). Permanent failures throw immediately.
const conservative = new RetryEngine({ classifier: defaultClassifier });

// Everything is retried except cancellation.
const aggressive = new RetryEngine({
  maxAttempts: 6,
  classifier: alwaysRetryClassifier,
});

// Custom classifier: fine-grained control, including server-provided
// Retry-After hints that override the strategy delay.
const politeClassifier: RetryClassifier = {
  classify(error, context) {
    if (error instanceof TypeError) return { retry: false, reason: 'bug' };
    const status = (error as { status?: number }).status;
    if (status === 429) {
      return {
        retry: true,
        reason: 'rate-limited',
        retryAfter: Number((error as { retryAfterMs?: number }).retryAfterMs ?? 1_000),
      };
    }
    if (status && status >= 500) return { retry: true, reason: 'server' };
    if (context.attempt >= 2) return { retry: false, reason: 'giving-up' };
    return { retry: true, reason: 'transient' };
  },
};

const polite = new RetryEngine({
  maxAttempts: 5,
  strategy: exponential({ initialDelay: 100, multiplier: 2, maxDelay: 5_000 }),
  classifier: politeClassifier,
});

async function run(engine: RetryEngine, label: string): Promise<void> {
  const boom = new Error('HTTP 500') as Error & { status: number };
  boom.status = 500;
  try {
    await engine.run(() => {
      throw boom;
    });
  } catch {
    console.log(`${label}: gave up after retries`);
  }
}

await run(conservative, 'conservative');
await run(aggressive, 'aggressive');
await run(polite, 'polite');
