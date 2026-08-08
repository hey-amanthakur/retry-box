import { RetryEngine, fixed, linear, exponential } from '../src/index.js';

// Fixed: constant delay between attempts [200, 200, 200, ...]
const fixedRetry = new RetryEngine({
  maxAttempts: 5,
  strategy: fixed({ delay: 200 }),
});

// Linear: delay grows by `increment` each attempt [200, 400, 600, ...]
const linearRetry = new RetryEngine({
  maxAttempts: 5,
  strategy: linear({ initialDelay: 200, increment: 200, maxDelay: 5000 }),
});

// Exponential: doubles each attempt, capped [200, 400, 800, ...]
const expRetry = new RetryEngine({
  maxAttempts: 6,
  strategy: exponential({ initialDelay: 200, multiplier: 2, maxDelay: 10_000 }),
});

// The default is exponential with full jitter — ideal for avoiding retry
// thundering herds across many clients.
const jittered = new RetryEngine({
  strategy: exponential({
    initialDelay: 200,
    multiplier: 2,
    maxDelay: 10_000,
    jitter: { type: 'full' },
  }),
});

// Deterministic jitter: the same executionId always produces the same delay
// sequence, which makes tests reproducible.
const deterministic = new RetryEngine({
  strategy: exponential({
    initialDelay: 200,
    multiplier: 2,
    maxDelay: 10_000,
    jitter: { type: 'equal', deterministic: true },
  }),
});

async function flakyCall(): Promise<number> {
  throw new Error('boom');
}

for (const [name, engine] of [
  ['fixed', fixedRetry],
  ['linear', linearRetry],
  ['exponential', expRetry],
  ['jittered', jittered],
  ['deterministic', deterministic],
] as const) {
  try {
    await engine.run(flakyCall);
  } catch {
    console.log(`${name}: retries exhausted`);
  }
}

// Decorrelated jitter avoids the classic retry wave entirely:
// delays grow from the previous delay instead of the attempt index.
const decorrelated = exponential({
  initialDelay: 200,
  multiplier: 2,
  maxDelay: 10_000,
  jitter: { type: 'decorrelated' },
});
console.log('decorrelated strategy ready:', typeof decorrelated.getDelay === 'function');
