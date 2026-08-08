import { randomUUID } from 'node:crypto';
import type { RetryPolicy } from '../policy/retry-policy.js';
import type { RunOptions } from '../types/run-options.js';
import type { RetryContext } from '../types/retry-context.js';
import type { RetryDecision } from '../types/retry-decision.js';
import type { RetryResult } from '../types/retry-result.js';
import type { ExhaustedInfo, RetryHooks, RetryInfo } from '../events/events.js';
import { RetryExhaustedError, CircuitOpenError, abortErrorFromSignal, isAbortError } from '../errors/errors.js';
import type { ExhaustionReason } from '../errors/errors.js';
import type { BudgetExhaustReason } from '../budget/retry-budget.js';
import { sleep, runWithTimeout } from '../timeout/timeout.js';

export type RetryOperation<T> = (signal: AbortSignal) => T | Promise<T>;

/** Largest value `setTimeout` accepts (~24.8 days). */
const MAX_DELAY_MS = 0x7fffffff;

function sanitizeDelay(delay: number): number {
  if (typeof delay !== 'number' || Number.isNaN(delay)) return 0;
  if (!Number.isFinite(delay)) return MAX_DELAY_MS;
  if (delay < 0) return 0;
  return Math.min(delay, MAX_DELAY_MS);
}

/**
 * Hooks are observability points, not part of the retry decision. A throwing
 * hook must never break the retry loop or swallow the operation's error.
 */
function safeCall<TArgs extends unknown[]>(
  fn: ((...args: TArgs) => void) | undefined,
  args: TArgs,
): void {
  if (!fn) return;
  try {
    fn(...args);
  } catch {
    // Hook failures are isolated by design.
  }
}

/**
 * One execution of a retry loop. Every `run()` call instantiates its own
 * `Execution`, so concurrent executions share no mutable state.
 */
export class Execution {
  private readonly policy: RetryPolicy;
  private readonly options: RunOptions;
  private readonly executionId: string;
  private readonly startedAt: number;
  private readonly hooks: RetryHooks;
  private attempt = 0;
  private totalDelay = 0;
  private lastDelay = 0;
  private lastError: unknown;

  constructor(policy: RetryPolicy, options: RunOptions = {}) {
    this.policy = policy;
    this.options = options;
    this.executionId = options.executionId ?? randomUUID();
    this.startedAt = Date.now();
    this.hooks = policy.hooks;
  }

  async execute<T>(operation: RetryOperation<T>): Promise<RetryResult<T>> {
    const { signal } = this.options;
    const { circuitBreaker } = this.policy;

    if (signal?.aborted) throw abortErrorFromSignal(signal);
    if (circuitBreaker && !circuitBreaker.allowAttempt()) {
      throw new CircuitOpenError(circuitBreaker.state);
    }

    for (;;) {
      if (signal?.aborted) throw abortErrorFromSignal(signal);
      this.attempt++;
      safeCall(this.hooks.onAttempt, [this.snapshot()]);

      let value: T;
      try {
        value = await runWithTimeout(operation, this.options.timeout ?? this.policy.timeout, this.attempt, signal);
      } catch (error) {
        if (isAbortError(error)) throw error;
        this.lastError = error;
        const context = this.snapshot();
        safeCall(this.hooks.onFailure, [context, error]);

        if (circuitBreaker) {
          circuitBreaker.recordFailure();
          if (circuitBreaker.isOpen()) {
            this.exhaust(context, error, 'circuit-open');
          }
        }

        const decision = this.classify(error, context);
        if (!decision.retry) this.exhaust(context, error, 'permanent');
        if (this.attempt >= this.policy.maxAttempts) this.exhaust(context, error, 'max-attempts');

        const delay = this.computeDelay(decision, context);

        if (this.policy.budget) {
          const check = this.policy.budget.permitsRetry(context, delay);
          if (!check.allowed) {
            this.exhaust(context, error, this.budgetReason(check.reason ?? 'max-attempts'));
          }
        }

        const info: RetryInfo = {
          attempt: this.attempt,
          delay,
          reason: decision.reason,
          retryAfter: decision.retryAfter,
        };
        safeCall(this.hooks.onRetry, [context, info]);

        await sleep(delay, signal);
        this.totalDelay += delay;
        this.lastDelay = delay;
        continue;
      }

      circuitBreaker?.recordSuccess();
      safeCall(this.hooks.onSuccess, [this.snapshot(), value]);
      return {
        value,
        attempts: this.attempt,
        duration: Date.now() - this.startedAt,
        executionId: this.executionId,
        totalDelay: this.totalDelay,
      };
    }
  }

  private classify(error: unknown, context: RetryContext): RetryDecision {
    try {
      return this.policy.classifier.classify(error, context);
    } catch {
      this.exhaust(context, error, 'classifier-error');
    }
  }

  private computeDelay(decision: RetryDecision, context: RetryContext): number {
    if (decision.retryAfter !== undefined) {
      return sanitizeDelay(decision.retryAfter);
    }
    let delay: number;
    try {
      delay = this.policy.strategy.getDelay(context);
    } catch {
      this.exhaust(context, this.lastError, 'strategy-error');
    }
    return sanitizeDelay(delay);
  }

  private budgetReason(reason: BudgetExhaustReason): ExhaustionReason {
    switch (reason) {
      case 'max-attempts':
        return 'budget-max-attempts';
      case 'max-duration':
        return 'budget-max-duration';
      case 'max-total-delay':
        return 'budget-max-total-delay';
    }
  }

  private exhaust(context: RetryContext, error: unknown, reason: ExhaustionReason): never {
    const info: ExhaustedInfo = { reason };
    safeCall(this.hooks.onExhausted, [context, error, info]);
    if (this.policy.wrapFinalError) {
      throw new RetryExhaustedError(
        `Retries exhausted after ${this.attempt} attempt(s) (reason: ${reason})`,
        {
          executionId: this.executionId,
          attempts: this.attempt,
          lastError: error,
          elapsedTime: Date.now() - this.startedAt,
          totalDelay: this.totalDelay,
          reason,
        },
      );
    }
    throw error;
  }

  private snapshot(): RetryContext {
    return {
      executionId: this.executionId,
      attempt: this.attempt,
      maxAttempts: this.policy.maxAttempts,
      startedAt: this.startedAt,
      elapsedTime: Date.now() - this.startedAt,
      totalDelay: this.totalDelay,
      lastDelay: this.lastDelay,
      lastError: this.lastError,
      metadata: this.options.metadata ?? {},
      timestamp: Date.now(),
    };
  }
}
