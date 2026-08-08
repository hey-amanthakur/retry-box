import {
  CircuitBreaker,
  CircuitOpenError,
  RetryEngine,
  exponential,
} from '../src/index.js';

// Standalone circuit breaker: protects a call site directly.
const breaker = new CircuitBreaker({
  failureThreshold: 5,
  resetTimeout: 30_000,
  halfOpenMaxAttempts: 1,
  hooks: {
    onOpen: (info) => console.log(`circuit opened after ${info.failureCount} failures`),
    onHalfOpen: () => console.log('circuit half-open, allowing a trial'),
    onClose: () => console.log('circuit closed'),
    onReject: () => console.log('call rejected: circuit open'),
  },
});

async function withBreaker(): Promise<string> {
  return breaker.execute(async () => {
    if (Math.random() < 0.5) throw new Error('downstream is flaky');
    return 'ok';
  });
}

try {
  await withBreaker();
} catch (error) {
  if (error instanceof CircuitOpenError) {
    console.log('fast-failed, breaker is', error.state);
  }
}

// Engine integration: the breaker gates every attempt of every execution.
const engine = new RetryEngine({
  maxAttempts: 5,
  strategy: exponential({ initialDelay: 100, multiplier: 2, maxDelay: 2_000 }),
  circuitBreaker: new CircuitBreaker({
    failureThreshold: 3,
    resetTimeout: 10_000,
  }),
});

for (let i = 0; i < 10; i++) {
  try {
    await engine.run(async () => {
      throw new Error('down');
    });
  } catch {
    // Once the breaker opens, remaining calls reject fast with
    // CircuitOpenError instead of burning retry attempts.
  }
}
console.log('final state:', engine.policy.circuitBreaker?.state);
