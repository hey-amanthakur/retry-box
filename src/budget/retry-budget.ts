import type { RetryContext } from '../types/retry-context.js';

export type BudgetExhaustReason = 'max-attempts' | 'max-duration' | 'max-total-delay';

export interface BudgetCheck {
  readonly allowed: boolean;
  readonly reason?: BudgetExhaustReason;
}

export interface RetryBudgetConfig {
  /**
   * Hard cap on total attempts (including the first). Applies in addition to
   * the engine's own `maxAttempts`; the stricter limit wins.
   */
  readonly maxAttempts?: number;
  /**
   * Hard cap on total wall-clock time in ms, including execution time and
   * retry delays. The next attempt is only started if
   * `elapsedTime + nextDelay <= maxDuration`.
   */
  readonly maxDuration?: number;
  /**
   * Hard cap on the sum of all retry delays in ms. The next delay is only
   * scheduled if `totalDelay + nextDelay <= maxTotalDelay`.
   */
  readonly maxTotalDelay?: number;
}

function assertNonNegative(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`budget.${name} must be a non-negative finite number, got ${value}`);
  }
}

function assertAttemptCap(value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`budget.maxAttempts must be an integer >= 0, got ${value}`);
  }
}

/**
 * Per-execution retry budget. Enforced uniformly by the engine for every
 * strategy and classifier. Budget state is derived from the caller-provided
 * context, so a single `RetryBudget` instance is safe to share across many
 * concurrent executions.
 */
export class RetryBudget {
  readonly maxAttempts?: number;
  readonly maxDuration?: number;
  readonly maxTotalDelay?: number;

  constructor(config: RetryBudgetConfig = {}) {
    if (config.maxAttempts !== undefined) assertAttemptCap(config.maxAttempts);
    if (config.maxDuration !== undefined) assertNonNegative('maxDuration', config.maxDuration);
    if (config.maxTotalDelay !== undefined) assertNonNegative('maxTotalDelay', config.maxTotalDelay);
    this.maxAttempts = config.maxAttempts;
    this.maxDuration = config.maxDuration;
    this.maxTotalDelay = config.maxTotalDelay;
  }

  permitsRetry(context: RetryContext, nextDelay: number): BudgetCheck {
    if (this.maxAttempts !== undefined && context.attempt + 1 > this.maxAttempts) {
      return { allowed: false, reason: 'max-attempts' };
    }
    if (this.maxDuration !== undefined && context.elapsedTime + nextDelay > this.maxDuration) {
      return { allowed: false, reason: 'max-duration' };
    }
    if (this.maxTotalDelay !== undefined && context.totalDelay + nextDelay > this.maxTotalDelay) {
      return { allowed: false, reason: 'max-total-delay' };
    }
    return { allowed: true };
  }
}
