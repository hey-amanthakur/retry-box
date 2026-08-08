import { RetryEngine, fixed } from '../src/index.js';

// Hooks are observability points, not part of the retry decision. A throwing
// hook never breaks the retry loop or hides the operation's error.
const engine = new RetryEngine({
  maxAttempts: 4,
  strategy: fixed({ delay: 50 }),
  classifier: { classify: () => ({ retry: true }) },
  hooks: {
    onAttempt: (context) => {
      console.log(`attempt ${context.attempt}/${context.maxAttempts} starting`);
    },
    onRetry: (context, info) => {
      console.log(
        `attempt ${info.attempt} failed${info.reason ? ` (${info.reason})` : ''}; ` +
          `retrying in ${info.delay}ms`,
      );
    },
    onFailure: (context, error) => {
      console.log(`attempt ${context.attempt} error:`, (error as Error).message);
    },
    onSuccess: (_context, value) => {
      console.log('succeeded with', value);
    },
    onExhausted: (context, error, info) => {
      console.log(`gave up after ${context.attempt} attempts (reason: ${info.reason})`, error);
    },
  },
});

let calls = 0;
await engine.run(() => {
  calls++;
  if (calls < 3) throw new Error('transient');
  return 'done';
});

// Pass per-call metadata so hooks can log meaningful context.
const withMeta = new RetryEngine({
  maxAttempts: 2,
  hooks: {
    onAttempt: (context) => {
      console.log(
        `operation=${context.metadata.operation} customer=${context.metadata.customerId} ` +
          `executionId=${context.executionId}`,
      );
    },
  },
});
await withMeta.run(async () => 'ok', {
  metadata: { operation: 'payment', customerId: 'cust_123' },
});
