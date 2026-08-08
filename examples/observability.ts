import { RetryEngine, exponential } from '../src/index.js';

// Combine hooks + metadata + runWithResult to emit structured logs, metrics
// and traces with zero external dependencies. Swap the console calls for your
// logging/telemetry client.

const log = (event: string, fields: Record<string, unknown>): void => {
  console.log(JSON.stringify({ ts: new Date().toISOString(), event, ...fields }));
};

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function counter() {
  let count = 0;
  return { inc: () => count++, get count(): number { return count; } };
}

const metrics = {
  attempts: counter(),
  retries: counter(),
  successes: counter(),
  exhaustions: counter(),
  latencyMs: {
    observe: (_ms: number): void => {
      /* histogram hook */
    },
  },
  snapshot(): Record<string, number> {
    return {
      attempts: metrics.attempts.count,
      retries: metrics.retries.count,
      successes: metrics.successes.count,
      exhaustions: metrics.exhaustions.count,
    };
  },
};

const engine = new RetryEngine({
  maxAttempts: 5,
  strategy: exponential({ initialDelay: 100, multiplier: 2, maxDelay: 2_000 }),
  hooks: {
    onAttempt: (context) => {
      metrics.attempts.inc();
      log('attempt', { executionId: context.executionId, attempt: context.attempt });
    },
    onRetry: (context, info) => {
      metrics.retries.inc();
      log('retry', {
        executionId: context.executionId,
        attempt: info.attempt,
        delayMs: info.delay,
        reason: info.reason,
        error: messageOf(context.lastError),
      });
    },
    onSuccess: (context, value) => {
      metrics.successes.inc();
      log('success', {
        executionId: context.executionId,
        attempts: context.attempt,
        elapsedMs: context.elapsedTime,
      });
      void value;
    },
    onExhausted: (context, error, info) => {
      metrics.exhaustions.inc();
      log('exhausted', {
        executionId: context.executionId,
        attempts: context.attempt,
        reason: info.reason,
        error: messageOf(error),
      });
    },
  },
});

async function flakyCall(): Promise<string> {
  if (Math.random() < 0.5) throw new Error('transient');
  return 'ok';
}

for (let i = 0; i < 10; i++) {
  try {
    const result = await engine.runWithResult(flakyCall, {
      executionId: `payment-${i}`,
      metadata: { customerId: `cust_${i % 3}`, region: 'us-east' },
    });
    metrics.latencyMs.observe(result.duration);
  } catch {
    // onExhausted already recorded it.
  }
}

console.log('metrics snapshot:', metrics.snapshot());
