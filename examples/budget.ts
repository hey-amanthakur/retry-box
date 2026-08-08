import { RetryBudget, RetryEngine, fixed } from '../src/index.js';

// A budget caps a single execution regardless of strategy or classifier.
// It is per-execution and stateless, so one instance can be shared across
// many concurrent runs safely.

// Cap total attempts (including the first).
const attemptBudget = new RetryEngine({
  maxAttempts: 10,
  strategy: fixed({ delay: 200 }),
  classifier: { classify: () => ({ retry: true }) },
  budget: { maxAttempts: 4 },
});

// Cap total wall-clock time: the next attempt only runs if
// elapsedTime + nextDelay <= maxDuration.
const timeBudget = new RetryEngine({
  maxAttempts: 10,
  strategy: fixed({ delay: 500 }),
  classifier: { classify: () => ({ retry: true }) },
  budget: { maxDuration: 1_500 },
});

// Cap the sum of all retry delays.
const delayBudget = new RetryEngine({
  maxAttempts: 10,
  strategy: fixed({ delay: 400 }),
  classifier: { classify: () => ({ retry: true }) },
  budget: { maxTotalDelay: 800 },
});

// A RetryBudget instance can also be passed directly and reused.
const shared = new RetryBudget({ maxAttempts: 3 });
const sharedEngine = new RetryEngine({
  maxAttempts: 10,
  budget: shared,
  classifier: { classify: () => ({ retry: true }) },
});

async function neverSucceeds(): Promise<never> {
  throw new Error('still failing');
}

for (const [name, engine] of [
  ['maxAttempts', attemptBudget],
  ['maxDuration', timeBudget],
  ['maxTotalDelay', delayBudget],
  ['shared budget', sharedEngine],
] as const) {
  const startedAt = Date.now();
  try {
    await engine.run(neverSucceeds);
  } catch {
    console.log(`${name}: stopped after ${Date.now() - startedAt}ms`);
  }
}
