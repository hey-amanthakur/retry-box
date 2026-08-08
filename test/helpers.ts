import type { RetryContext } from '../src/types/retry-context.js';

export function makeContext(overrides: Partial<RetryContext> = {}): RetryContext {
  return {
    executionId: 'test-execution',
    attempt: 1,
    maxAttempts: 3,
    startedAt: 0,
    elapsedTime: 0,
    totalDelay: 0,
    lastDelay: 0,
    lastError: undefined,
    metadata: {},
    timestamp: 0,
    ...overrides,
  };
}
