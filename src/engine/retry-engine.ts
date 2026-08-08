import { Execution } from './execution.js';
import type { RetryOperation } from './execution.js';
import { resolvePolicy } from '../policy/retry-policy.js';
import type { EngineOptions, RetryPolicy } from '../policy/retry-policy.js';
import type { RunOptions } from '../types/run-options.js';
import type { RetryResult } from '../types/retry-result.js';

/**
 * Framework-agnostic retry and resilience engine.
 *
 * ```ts
 * const retry = new RetryEngine({
 *   maxAttempts: 5,
 *   strategy: exponential({ initialDelay: 1000, multiplier: 2, maxDelay: 30000 }),
 * });
 *
 * const result = await retry.run(() => operation());
 * ```
 *
 * The engine owns retry semantics only. Persistence, queues, databases and
 * distributed coordination are intentionally out of scope.
 */
export class RetryEngine {
  readonly policy: RetryPolicy;

  constructor(options: EngineOptions = {}) {
    this.policy = resolvePolicy(options);
  }

  /**
   * Run an operation with the configured retry policy. Resolves with the
   * operation's value or rejects with the final error once retries are
   * exhausted. No metadata by default — see `runWithResult()` for the opt-in
   * mode.
   */
  run<T>(operation: RetryOperation<T>, options: RunOptions = {}): Promise<T> {
    return new Execution(this.policy, options).execute(operation).then((result) => result.value);
  }

  /**
   * Like `run()` but resolves with a `RetryResult` that also carries
   * `attempts`, `duration`, `executionId` and `totalDelay`. Still rejects
   * with the final error when retries are exhausted.
   */
  runWithResult<T>(operation: RetryOperation<T>, options: RunOptions = {}): Promise<RetryResult<T>> {
    return new Execution(this.policy, options).execute(operation);
  }
}
