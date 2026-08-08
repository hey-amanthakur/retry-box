/**
 * Decision produced by a `RetryClassifier` for a single failed attempt.
 *
 * - `retry: true` schedules another attempt.
 * - `retry: false` stops immediately and the last error is thrown.
 * - `retryAfter` (ms) overrides the strategy's computed delay. Useful for
 *   server-provided hints such as `Retry-After`.
 */
export interface RetryDecision {
  readonly retry: boolean;
  readonly reason?: string;
  readonly retryAfter?: number;
}
