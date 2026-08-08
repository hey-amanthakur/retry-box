import { RetryEngine, fixed } from '../src/index.js';

const engine = new RetryEngine({
  maxAttempts: 4,
  strategy: fixed({ delay: 20 }),
  classifier: { classify: () => ({ retry: true }) },
});

// run() resolves with just the value. When you need execution metadata, use
// runWithResult() — it still rejects with the final error when exhausted.
let calls = 0;
const result = await engine.runWithResult(() => {
  calls++;
  if (calls < 3) throw new Error('flaky');
  return { id: 42 };
});

console.log({
  value: result.value,
  attempts: result.attempts,
  durationMs: result.duration,
  totalDelayMs: result.totalDelay,
  executionId: result.executionId,
});

// Provide your own executionId — stable ids make deterministic jitter
// reproducible and correlate with your own tracing.
const reproducible = await engine.runWithResult(async () => 1, {
  executionId: 'op-payment-2026-08-08',
});
console.log('executionId:', reproducible.executionId);
