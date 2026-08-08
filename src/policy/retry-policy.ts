import type { RetryStrategy } from '../strategy/retry-strategy.js';
import type { RetryClassifier } from '../classifier/retry-classifier.js';
import { RetryBudget } from '../budget/retry-budget.js';
import type { RetryBudgetConfig } from '../budget/retry-budget.js';
import type { CircuitBreaker } from '../circuit-breaker/circuit-breaker.js';
import type { RetryHooks } from '../events/events.js';
import {
  DEFAULT_MAX_ATTEMPTS,
  DEFAULT_WRAP_FINAL_ERROR,
  defaultClassifier,
  defaultStrategy,
} from './defaults.js';

/**
 * Input to `new RetryEngine(...)`. All fields are optional.
 */
export interface EngineOptions {
  /** Total attempts including the first. Must be an integer `>= 1`. Default `3`. */
  readonly maxAttempts?: number;
  /** Backoff strategy. Default: exponential with full jitter. */
  readonly strategy?: RetryStrategy;
  /** Failure classifier. Default: retries only well-known transient failures. */
  readonly classifier?: RetryClassifier;
  /** Per-execution retry budget. Optional. */
  readonly budget?: RetryBudgetConfig | RetryBudget;
  /** Circuit breaker. Optional. */
  readonly circuitBreaker?: CircuitBreaker;
  /** Lifecycle hooks. Optional. */
  readonly hooks?: RetryHooks;
  /** Default per-attempt timeout in ms. Can be overridden per call. */
  readonly timeout?: number;
  /**
   * When `true`, throw a `RetryExhaustedError` (with the original error as
   * `cause`) once retries are exhausted. Default `false`: the original last
   * error is thrown directly.
   */
  readonly wrapFinalError?: boolean;
}

/**
 * Resolved, immutable engine configuration. Obtained from `resolvePolicy` and
 * exposed via `engine.policy`.
 */
export interface RetryPolicy {
  readonly maxAttempts: number;
  readonly strategy: RetryStrategy;
  readonly classifier: RetryClassifier;
  readonly budget?: RetryBudget;
  readonly circuitBreaker?: CircuitBreaker;
  readonly hooks: RetryHooks;
  readonly timeout?: number;
  readonly wrapFinalError: boolean;
}

function assertMaxAttempts(maxAttempts: number): void {
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new RangeError(`maxAttempts must be an integer >= 1, got ${maxAttempts}`);
  }
}

function assertTimeout(timeout: number): void {
  if (!Number.isFinite(timeout) || timeout < 0) {
    throw new RangeError(`timeout must be a non-negative finite number, got ${timeout}`);
  }
}

export function resolvePolicy(options: EngineOptions = {}): RetryPolicy {
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  assertMaxAttempts(maxAttempts);

  const strategy = options.strategy ?? defaultStrategy;
  if (typeof strategy.getDelay !== 'function') {
    throw new TypeError('strategy must be a RetryStrategy with a getDelay(context) method');
  }

  const classifier = options.classifier ?? defaultClassifier;
  if (typeof classifier.classify !== 'function') {
    throw new TypeError('classifier must be a RetryClassifier with a classify(error, context) method');
  }

  let budget: RetryBudget | undefined;
  if (options.budget instanceof RetryBudget) {
    budget = options.budget;
  } else if (options.budget !== undefined) {
    budget = new RetryBudget(options.budget);
  }

  if (options.timeout !== undefined) assertTimeout(options.timeout);

  return {
    maxAttempts,
    strategy,
    classifier,
    budget,
    circuitBreaker: options.circuitBreaker,
    hooks: options.hooks ?? {},
    timeout: options.timeout,
    wrapFinalError: options.wrapFinalError ?? DEFAULT_WRAP_FINAL_ERROR,
  };
}
